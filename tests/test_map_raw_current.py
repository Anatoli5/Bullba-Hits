"""21.12.2026 (backlog 223): a map's raw set (CFG/mapraw/<arena>) made under an earlier client. It counts as current only
when every file it was copied from is what the game's packages hold now: the mod checks the set once per packages'
signature (map_raw.set_matches on the export thread, the manifest then stamped with that signature), else copies it anew.
And backlog 225: what a map's copy holds, its resources given after all (`need`), its slices and its log line."""
import base64
import json
import os
import re
import tempfile
import time
import unittest
import zipfile
import zlib

from mod.local_armor_inspector import map_raw
from mod.local_armor_inspector.exporter import Exporter

ARENA = '37_caucasus'
SPACE = 'spaces/%s/space.bin' % ARENA
CHUNK = 'spaces/%s/00000000o.cdata_processed' % ARENA


class RawSetFollowsThePackages(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.game = os.path.join(self.temp.name, 'game')
        self.cfg = os.path.join(self.game, 'mods', 'configs', 'local.armor_inspector')
        self.root = os.path.join(self.cfg, 'mapraw')
        os.makedirs(os.path.join(self.game, 'res', 'packages'))
        self.members = {SPACE: b'one', CHUNK: b'heights', 'p/a.dds': b'texture'}
        self.package()
        self.copies = []
        collect, resources = map_raw.collect, map_raw.collect_resources
        self.addCleanup(lambda: (setattr(map_raw, 'collect', collect), setattr(map_raw, 'collect_resources', resources)))
        map_raw.collect, map_raw.collect_resources = self.collect, lambda R, objects, plants: iter([R.add('p/a.dds')])
        self.start()

    def package(self):
        with zipfile.ZipFile(os.path.join(self.game, 'res', 'packages', 'a.pkg'), 'w') as z:
            for name, data in sorted(self.members.items()): z.writestr(name, data)

    def start(self):
        """A game session: the exporter made anew."""
        self.exporter = Exporter(self.game, self.cfg, 'version\n', os.path.join(self.temp.name, 'unused.wotmod'))
        self.exporter.write_store_signature()

    def collect(self, pk, arena, minimap, out, found):
        self.copies.append(arena)
        for path, name in [(SPACE, 'space.bin/BWT2')] + [(p, 'chunk/%s/heights' % p[-25:-17]) for p in pk.chunks(arena)]:
            pkg, e = pk.find(path)
            out(name, pk.read(pkg, e), dict(path=path, pkg=pkg, crc=e[5]))
        out('scenario.json', b'{}', dict(path='scenario.json', crc=1))
        found.update(objects=[], plants=[])
        yield

    def ask(self, **more):
        queued = self.exporter.request_map_raw(dict(more, arena=ARENA))
        while self.exporter.job_index:
            self.exporter.last_job = 0
            self.exporter.run_job()
        return queued

    def manifest(self):
        text = map_raw.read_text(map_raw.manifest_path(self.root, ARENA))
        return json.loads(text[text.index('(') + 1:text.rindex(')')])

    def signature(self):
        with open(os.path.join(self.cfg, 'mapstore', 'packages.js')) as f: text = f.read()
        return json.loads(text[text.index('(') + 1:text.rindex(')')])['sig']

    def test_a_changed_map_is_copied_anew(self):
        self.assertTrue(self.ask())
        self.assertEqual(self.manifest()['sig'], self.signature())
        self.assertFalse(self.ask(), 'made in this session: told at once')
        crc = self.manifest()['files'][0]['crc']
        self.members[SPACE] = b'another space'
        self.package(); self.start()
        self.assertTrue(self.ask(), 'the packages changed: the set is not served at once')
        self.assertEqual(len(self.copies), 2)
        self.assertNotEqual(self.manifest()['files'][0]['crc'], crc)
        self.assertEqual(self.manifest()['sig'], self.signature())

    def test_a_new_terrain_chunk_and_a_changed_resource(self):
        self.ask()
        self.members[CHUNK.replace('00000000o', '00010000o')] = b'more'
        self.package(); self.start(); self.ask()
        self.assertEqual(len(self.copies), 2)
        self.members['p/a.dds'] = b'another texture'
        self.package(); self.start(); self.ask()
        self.assertEqual(len(self.copies), 3)

    def test_an_unchanged_map_is_kept_and_marked(self):
        self.ask()
        path = map_raw.manifest_path(self.root, ARENA)
        before = self.manifest()
        text = map_raw.read_text(path).replace('"sig":"%s",' % before['sig'], '')   # as 1.67 wrote it: no signature
        map_raw.write_text(path, text)
        self.members['spaces/other/space.bin'] = b'another map changed'
        self.package(); self.start()
        self.assertTrue(self.ask())
        self.assertEqual(len(self.copies), 1, 'nothing copied')
        self.assertEqual(self.manifest(), dict(before, sig=self.signature()))
        self.assertFalse(self.ask())
        self.assertTrue(map_raw.manifest_current(self.root, ARENA))
        self.assertTrue(self.ask(whole=True))
        self.assertEqual(len(self.copies), 2, 'a whole request copies')

    # ---- 21.12 (backlog 221): what is stored of a map follows its files; what no longer matches is deleted for good ------
    def store(self, recipe, sig='old', arena=ARENA, pack='aaaaaaaa1'):
        """A built map in the shared store, made from `recipe` under the packages of `sig`; its pack an hour old."""
        keys = {'arena': 'arena|%s|k' % arena, 'map': 'map|%s|ctf|k' % arena, 'fit': None}
        doc = {'v': 1, 'arena': arena, 'gen': 1, 'packs': {pack: {'keys': [keys['arena'], keys['map']], 'size': 9}},
               'recipes': {'r1': sorted(recipe.items())},
               'variants': {'ctf': {'keys': keys, 'kinds': [], 'res': [], 'builder': 'B', 'sig': sig, 'recipe': 'r1'}}}
        for sub, name, text in (('packs', pack, 'pack text'), ('maps', arena, 'MapStore.arena(%s);\n' % json.dumps(doc))):
            path = os.path.join(self.cfg, 'mapstore', sub, name + '.js')
            if not os.path.isdir(os.path.dirname(path)): os.makedirs(os.path.dirname(path))
            with open(path, 'w') as f: f.write(text)
            os.utime(path, (time.time() - 3600, time.time() - 3600))

    def crc(self, path): return zlib.crc32(self.members[path]) & 0xffffffff

    def in_store(self, *parts): return os.path.join(self.cfg, 'mapstore', *parts)

    def info(self):
        with open(self.in_store('packages.js')) as f: text = f.read()
        return json.loads(text[text.index('(') + 1:text.rindex(')')])

    def check(self):
        """The session's check, as setup queues it and the export thread runs it."""
        self.exporter.queue_map_check()
        while self.exporter.job_index:
            self.exporter.last_job = 0
            self.exporter.run_job()

    def test_after_an_update_an_unchanged_stored_map_is_current_with_nothing_opened(self):
        self.store({SPACE: self.crc(SPACE), CHUNK: self.crc(CHUNK), 'p/absent.dds': None})
        self.ask()
        self.members['spaces/other/space.bin'] = b'another map changed'
        self.package(); self.start(); self.check()
        with open(self.in_store('maps', ARENA + '.js')) as f: text = f.read()
        doc = json.loads(text[text.index('(') + 1:text.rindex(')')])
        self.assertEqual(doc['variants']['ctf']['sig'], self.signature())
        self.assertEqual(self.manifest()['sig'], self.signature(), 'the raw set too')
        self.assertTrue(os.path.isfile(self.in_store('packs', 'aaaaaaaa1.js')))
        self.assertEqual((self.info()['maps'], self.info()['checked']), ([ARENA], self.signature()))
        self.assertEqual(len(self.copies), 1)
        self.exporter.write_store_signature(); self.exporter.queue_map_check()
        self.assertFalse(self.exporter.job_index, 'the next start under the same packages has nothing to check')

    def test_a_map_whose_files_changed_is_deleted_for_good(self):
        """Its document, its pack and its raw set; every other file of the folder stays, and nothing goes to recycle."""
        others = [os.path.join(self.cfg, *p) for p in (('battles', 'b.jsonl'), ('data', 'index.js'), ('settings.json',),
                                                      ('recycle', 'mapraw', 'old.js'))]
        for path in others:
            if not os.path.isdir(os.path.dirname(path)): os.makedirs(os.path.dirname(path))
            with open(path, 'w') as f: f.write('x')
        full = {SPACE: self.crc(SPACE), CHUNK: self.crc(CHUNK)}
        for change in ({SPACE: b'another space'}, {CHUNK.replace('00000000o', '00010000o'): b'a new chunk'}, {'p/new.dds': b'now there'}):
            before = dict(self.members)
            self.store(dict(full, **{'p/new.dds': None}))
            self.store({'spaces/other/x': 1, 'p/a.dds': self.crc('p/a.dds')}, arena='other', pack='bbbbbbbb1')
            self.members['spaces/other/x'] = b''   # the other map: made from a file that is not what it was either
            self.ask()
            self.members.update(change)
            self.package(); self.start(); self.check()
            self.assertEqual(os.listdir(self.in_store('maps')), [], change)
            self.assertEqual(os.listdir(self.in_store('packs')), [])
            if 'p/new.dds' not in change: self.assertEqual(os.listdir(self.root), ['index'])
            self.assertEqual(self.info()['maps'], [])
            self.members = before
            self.package(); self.start()
        self.assertTrue(all(os.path.isfile(p) for p in others))
        self.assertEqual(sorted(os.listdir(os.path.join(self.cfg, 'recycle'))), ['mapraw'])

    def test_sets_of_an_older_format_are_deleted_for_good(self):
        """A manifest of another format, and 1.11's leftovers (res/, in index/ the .pkg.idx files and deps.json)."""
        self.ask()
        index = sorted(os.listdir(os.path.join(self.root, 'index')))
        for path in ('02_malinovka/part-000.js', 'res/0027c190-a4df2886-Basket_01.model.js', 'res/0027c190-a4df2886-Basket_01.model.js.size',
                     'index/a.pkg.idx', 'index/deps.json'):
            path = os.path.join(self.root, *path.split('/'))
            if not os.path.isdir(os.path.dirname(path)): os.makedirs(os.path.dirname(path))
            with open(path, 'w') as f: f.write('x')
        with open(map_raw.manifest_path(self.root, '02_malinovka'), 'w') as f:
            f.write('MapRaw.manifest({"arena":"02_malinovka","version":3,"files":[]});\n')
        self.check()
        self.assertEqual(sorted(os.listdir(self.root)), [ARENA, 'index'])
        self.assertEqual(sorted(os.listdir(os.path.join(self.root, 'index'))), index)
        self.assertFalse(os.path.exists(os.path.join(self.cfg, 'recycle')))
        self.assertEqual(map_raw.stale_sets(self.root), [])
        self.assertEqual(map_raw.stale_sets(os.path.join(self.temp.name, 'absent')), [])

    def test_a_document_that_cannot_be_read_stops_the_packs_deletion(self):
        self.store({SPACE: 7})
        with open(self.in_store('maps', 'broken.js'), 'w') as f: f.write('MapStore.arena({not json')
        self.check()
        self.assertEqual(os.listdir(self.in_store('maps')), ['broken.js'])
        self.assertEqual(os.listdir(self.in_store('packs')), ['aaaaaaaa1.js'])

    def test_a_scenarios_prefab_that_changed(self):
        """A file only looked up while copying (the map events' prefabs, files not there) is the map's too."""
        pk = map_raw.Packages(self.game, os.path.join(self.root, 'index'))
        pk.lookups = {}
        pk.find('p/Prefab'); pk.find('P/a.dds')
        self.assertEqual(pk.lookups, {'p/prefab': None, 'p/a.dds': self.crc('p/a.dds')})
        self.ask()
        man = dict(self.manifest(), lookups={'p/a.dds': 1})
        self.assertFalse(map_raw.recipe_matches(pk, ARENA, map_raw.recipe_of(man)))
        self.assertTrue(map_raw.recipe_matches(pk, ARENA, map_raw.recipe_of(self.manifest())))

    def test_one_variant_of_two(self):
        self.store({SPACE: self.crc(SPACE), CHUNK: self.crc(CHUNK)})
        path = self.in_store('maps', ARENA + '.js')
        with open(path) as f: text = f.read()
        doc = json.loads(text[text.index('(') + 1:text.rindex(')')])
        old = {'arena': 'arena|x', 'map': 'map|x', 'fit': None}
        doc['packs']['cccccccc1'] = {'keys': ['arena|x', 'map|x'], 'size': 1}
        doc['recipes']['r2'] = [[SPACE, 7]]
        doc['variants']['comp7'] = dict(doc['variants']['ctf'], keys=old, recipe='r2')
        with open(path, 'w') as f: f.write('MapStore.arena(%s);\n' % json.dumps(doc))
        with open(self.in_store('packs', 'cccccccc1.js'), 'w') as f: f.write('p')
        os.utime(self.in_store('packs', 'cccccccc1.js'), (1, 1))
        self.check()
        with open(path) as f: text = f.read()
        doc = json.loads(text[text.index('(') + 1:text.rindex(')')])
        self.assertEqual((sorted(doc['variants']), sorted(doc['packs']), sorted(doc['recipes'])), (['ctf'], ['aaaaaaaa1'], ['r1']))
        self.assertEqual(os.listdir(self.in_store('packs')), ['aaaaaaaa1.js'])

    def test_a_deletion_never_leaves_the_maps_folders(self):
        outside = os.path.join(self.temp.name, 'elsewhere')
        os.makedirs(outside)
        for name in ('manifest.js', 'part-000.js'):
            with open(os.path.join(outside, name), 'w') as f: f.write('x')
        with open(os.path.join(self.cfg, 'settings.json'), 'w') as f: f.write('x')
        self.ask()
        for root, path in ((self.root, os.path.join(self.root, '..', 'settings.json')), (self.root, os.path.join(self.cfg, 'settings.json')),
                           (self.cfg, os.path.join(self.cfg, 'settings.json')), (self.root, self.root), (self.root, os.path.join(self.root, ARENA))):
            self.assertRaises(ValueError, map_raw.remove_inside, root, path)
        self.assertEqual(map_raw.remove_set(self.root, os.path.join('..', 'absent')), 0)
        try:
            import _winapi
            _winapi.CreateJunction(outside, os.path.join(self.root, 'linked'))
        except (ImportError, AttributeError): os.symlink(outside, os.path.join(self.root, 'linked'))
        self.assertRaises(ValueError, map_raw.remove_set, self.root, 'linked')
        self.assertEqual(sorted(os.listdir(outside)), ['manifest.js', 'part-000.js'])
        self.assertTrue(os.path.isfile(os.path.join(self.cfg, 'settings.json')))

    def test_what_is_not_the_mods_in_a_raw_set_stays(self):
        self.ask()
        note = os.path.join(self.root, ARENA, 'my note.txt')
        with open(note, 'w') as f: f.write('x')
        self.members[SPACE] = b'another space'
        self.package(); self.start(); self.ask()
        self.assertTrue(os.path.isfile(note))
        self.assertTrue(map_raw.manifest_current(self.root, ARENA, self.signature()), 'the set copied anew beside it')
        self.assertEqual(sorted(os.listdir(self.root)), [ARENA, 'index'])

    def test_the_raw_set_goes_once_the_page_says_the_map_is_stored(self):
        self.ask()
        said = {'map': ARENA, 'battleId': 'b', 'mapFrom': 'built'}
        self.assertEqual(self.exporter.playback_report(said), 'kept')
        self.assertEqual(self.exporter.playback_report(dict(said, mapStored=True)), 'kept', 'no such map in the store')
        self.store({SPACE: self.crc(SPACE)})
        self.assertEqual(self.exporter.playback_report(dict(said, mapFrom='IndexedDB', mapBuiltAt=1)), 'kept', 'the page did not say it')
        self.assertEqual(self.exporter.playback_report(dict(said, mapStored=True)), 'removed')
        self.assertEqual(os.listdir(self.root), ['index'])

    # ---- 21.12 (backlog 225): the copy of a map's files made faster; the set it makes is the same ------------------------
    def bytes_of(self):
        """{resource's path: its bytes in the set}"""
        man, put = self.manifest(), {}
        for part in man['parts']:
            with open(os.path.join(self.root, ARENA, part)) as f:
                for name, text in re.findall(r'MapRaw\.put\("([^"]*)","([^"]*)"\);\n', f.read()): put[part, name] = base64.b64decode(text)
        return dict((e['path'], put[man['parts'][e['part']], e['name']]) for e in man['res'] if not e.get('held'))

    def resources(self, walk):
        map_raw.collect_resources = lambda R, objects, plants: iter([None for _ in walk(R)])

    def test_every_resource_is_the_packages_bytes(self):
        big, small = bytes(bytearray(i * 7 % 251 for i in range(300000))), bytes(bytearray(i % 13 for i in range(5000)))
        ranges = [[0, 4], [1000, 20], [299990, 10]]
        self.members.update({'p/big.havok': big, 'p/small.model': small, 'p/big.primitives_processed': big, 'p/small.primitives_processed': small})
        self.package()
        with zipfile.ZipFile(os.path.join(self.game, 'res', 'packages', 'b.pkg'), 'w', zipfile.ZIP_DEFLATED) as z:
            z.writestr('q/deflated.srt', big); z.writestr('q/deflated.primitives_processed', big)
        self.start()

        def walk(R):
            for path in ('p/big.havok', 'P/Small.model', 'q/deflated.srt', 'p/small.model', 'p/big.havok'): yield R.add(path)
            for path in ('p/big.primitives_processed', 'q/deflated.primitives_processed'): yield R.add_sparse(path, ranges)
            yield R.add_sparse('p/small.primitives_processed', [[7, 9], [4990, 10]])
        self.resources(walk)
        self.ask()
        part = b''.join(big[o:o + n] for o, n in ranges)
        self.assertEqual(self.bytes_of(), {'p/big.havok': big, 'p/small.model': small, 'q/deflated.srt': big, 'p/big.primitives_processed': part,
                                           'q/deflated.primitives_processed': part, 'p/small.primitives_processed': small[7:16] + small[4990:]})

    def test_a_resource_copied_for_one_use_stays_copied_when_the_next_is_held(self):
        """The user's Westwall and Murovanka, copied twice: the rocks' atlas, read by the rock shader, then a model's colour
        the page holds - it was held back after all, and the build asked for the whole map again."""
        key = 'tex|p/a.dds|%d|p3' % self.crc('p/a.dds')
        held = base64.b64encode(map_raw.struct.pack('<I', map_raw.fnv(key))).decode('ascii')
        self.resources(lambda R: iter([R.add('p/a.dds', 256), R.add('p/a.dds', 512, [R.key('tex', 'p/a.dds')])]))
        self.ask(held=held, resv='p3')
        self.assertEqual(self.bytes_of(), {'p/a.dds': b'texture'})

    def test_only_what_the_build_needed_is_given_after_all(self):
        self.members['p/b.havok'] = b'collision'
        self.package(); self.start()
        keys = ['tex|p/a.dds|%d|p3' % self.crc('p/a.dds'), 'hav|p/b.havok|%d|p3' % self.crc('p/b.havok')]
        held = base64.b64encode(b''.join(map_raw.struct.pack('<I', map_raw.fnv(k)) for k in keys)).decode('ascii')
        self.resources(lambda R: iter([R.add('p/a.dds', 512, [R.key('tex', 'p/a.dds')]), R.add('p/b.havok', cover=[R.key('hav', 'p/b.havok')])]))
        self.ask(held=held, resv='p3')
        before = self.manifest()
        self.assertEqual([e.get('held') for e in before['res']], [True, True])
        with self.assertLogs('local.armor_inspector', level='INFO') as logs:
            self.assertTrue(self.ask(need=['p/a.dds']), 'the set is there, and still the job is queued')
        after = self.manifest()
        self.assertEqual(self.copies, [ARENA], 'nothing else copied again')
        self.assertEqual(self.bytes_of(), {'p/a.dds': b'texture'})
        self.assertEqual(after['parts'][:-1], before['parts'])
        self.assertEqual((after['files'], after['sig'], after['res'][1]), (before['files'], before['sig'], before['res'][1]))
        self.assertTrue(any('its build needed p/a.dds' in line for line in logs.output), logs.output)
        # a set of other packages, a path it does not name: refused, the page asks for the whole
        for need in (['p/none.dds'], ['p/b.havok']):
            if need == ['p/b.havok']: self.members[SPACE] = b'another'; self.package(); self.start()
            notes = []
            self.exporter.notify_page = notes.append
            self.ask(need=need)
            self.assertEqual(notes[-1]['state'], 'error')
        self.assertFalse(self.exporter.request_map_raw({'arena': '../x', 'need': ['p/a.dds']}))
        self.members[SPACE] = b'one'; self.package(); self.start(); self.ask()
        for need in (['../../x'], [5, None, u'\u0444'], 'p/a.dds', {'a': 1}):
            self.assertFalse(self.exporter.request_map_raw({'arena': ARENA, 'need': need}), need)

    def test_references_are_kept_line_by_line(self):
        index = os.path.join(self.root, 'index')
        os.makedirs(index)
        refs = map_raw.References(index)
        refs.put(u'a|1', ['x', 'y']); refs.put(u'b|2|lod1', {'ntri': 3, 'ranges': [[0, 4]]}); refs.save()
        with open(refs.path, 'ab') as f: f.write(b'c|3\t["cut sho')
        refs = map_raw.References(index)
        self.assertEqual((refs.get('a|1'), refs.get(u'b|2|lod1'), refs.get('c|3')), (['x', 'y'], {'ntri': 3, 'ranges': [[0, 4]]}, None))
        refs.put('c|3', []); refs.save()
        self.assertEqual(map_raw.References(index).get('c|3'), [])

    def test_a_long_step_does_not_leave_one_step_a_slice(self):
        def walk(R):
            for i in range(60):
                if i == 1: time.sleep(0.12)
                yield R.add('p/a.dds')
        self.resources(walk)
        with self.assertLogs('local.armor_inspector', level='INFO') as logs: self.ask()
        line = [x for x in logs.output if 's of work in' in x][-1]
        self.assertLess(int(re.search(r'of work in (\d+) slices', line).group(1)), 20, line)
        # and the line says where the work went and how long the job stood between its slices
        self.assertTrue(re.search(r'the longest [\d.]+ s: package table [\d.]+ s, terrain [\d.]+ s, objects [\d.]+ s, writing [\d.]+ s; '
                                  r'[\d.]+ s between the slices\)', line), line)

    def test_a_pending_retry_of_failed_types_writes_no_progress_file(self):
        """The user's log of 21.12: 10 ms before every slice of the copy - the characteristics' progress file written anew."""
        written = []
        self.exporter.write_sweep = lambda kind, done=False: written.append(kind)
        self.exporter.sweep_states['ttx'] = {}
        self.exporter.sweeps['ttx'] = {'confirmed': True, 'retry': True, 'waitingFor': None}
        self.exporter.queue_job(0, 'mapraw', {'arena': ARENA})
        self.exporter.note_sweep_waits()
        self.assertEqual(written, [])
        self.exporter.sweeps['ttx']['retry'] = False
        self.exporter.note_sweep_waits()
        self.assertEqual(written, ['ttx'], 'a running one says what it waits for')
        self.exporter.sweeps['ttx'] = None


if __name__ == '__main__':
    unittest.main()
