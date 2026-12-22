"""The shared map store's mod side (18.12.2026, wave 2; web/map-store.js uploadTo): page_upload's 'mapstore' purpose puts
a checked file into CFG/mapstore/ by the name in its last line - packs first, an arena's document only when every pack
it names is there - and prints ONE line a publication; map_raw.store_signature is the page's MapStore.signature."""
import base64
import json
import os
import tempfile
import unittest
import zlib

from mod.local_armor_inspector import map_raw, page_upload


def chunks(payload, upload, chars=4096):
    per = max(3, chars // 4 * 3)
    count = max(1, -(-len(payload) // per))
    digest = 'crc32:%08x' % (zlib.crc32(payload) & 0xffffffff)
    return [{'upload': upload, 'purpose': 'mapstore', 'index': i, 'count': count, 'size': len(payload), 'digest': digest,
             'data': base64.b64encode(payload[i * per:(i + 1) * per]).decode('ascii'), 'sent': None, 'received': None,
             'game_ms': 0.2 + i} for i in range(count)]


def store_file(name, body):
    return body + ('/*mapstore:%s*/\n' % name).encode('ascii')


class MapStoreUploadTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.cfg = self.temp.name
        self.lines = []
        self.now = [100.0]
        self.uploads = page_upload.Uploads(os.path.join(self.cfg, 'uploads'), self.lines.append, clock=lambda: self.now[0])
        self.serial = 0

    def send(self, name, body):
        self.serial += 1
        upload = 'm%d' % self.serial
        for c in chunks(store_file(name, body), upload):
            self.assertIsNone(page_upload.valid_chunk(c))
            self.uploads.chunk(c)
            self.now[0] += 0.5
        return self.uploads.status(upload)

    def store(self, *parts):
        return os.path.join(self.cfg, 'mapstore', *parts)

    def test_a_publication_packs_then_document_one_line(self):
        pack = b'MapStore.pack({"v":1,"keys":["k"],"skel":[1],"bytes":0},"");\n' + b'x' * 9000
        self.assertEqual(self.send('packs/0123abcd2345.js', pack)['state'], 'done')
        doc = {'v': 1, 'arena': '29_el_hallouf', 'gen': 1, 'packs': {'0123abcd2345': {'keys': ['k'], 'size': 1}},
               'variants': {'ctf': {}}}
        body = ('MapStore.arena(%s);\n' % json.dumps(doc)).encode('ascii')
        self.assertEqual(self.send('maps/29_el_hallouf.js', body)['state'], 'done')
        with open(self.store('packs', '0123abcd2345.js'), 'rb') as f: self.assertTrue(f.read().startswith(pack))
        with open(self.store('maps', '29_el_hallouf.js'), 'rb') as f: self.assertTrue(f.read().startswith(body))
        self.assertEqual(len(self.lines), 1, self.lines)
        self.assertIn('29_el_hallouf published', self.lines[0])
        self.assertIn('2 files', self.lines[0])
        self.assertIn('longest chunk', self.lines[0])
        self.uploads.tick()
        self.now[0] += 100
        self.uploads.tick()
        self.assertEqual(len(self.lines), 1, 'the files print no line of their own')
        self.assertEqual(os.listdir(os.path.join(self.cfg, 'uploads')), [])

    def test_a_document_without_its_packs_is_refused_and_the_old_one_stays(self):
        os.makedirs(self.store('maps'))
        with open(self.store('maps', 'a.js'), 'wb') as f: f.write(b'old')
        doc = {'v': 1, 'arena': 'a', 'packs': {'ffffffff1': {'keys': ['k']}}, 'variants': {}}
        state = self.send('maps/a.js', ('MapStore.arena(%s);\n' % json.dumps(doc)).encode('ascii'))
        self.assertEqual(state['state'], 'failed')
        self.assertIn('not in the store', state['error'])
        with open(self.store('maps', 'a.js'), 'rb') as f: self.assertEqual(f.read(), b'old')

    def test_a_pack_already_there_is_dropped_and_a_bad_name_refused(self):
        self.assertEqual(self.send('packs/aaaaaaaa1.js', b'one')['state'], 'done')
        self.assertEqual(self.send('packs/aaaaaaaa1.js', b'two')['state'], 'done')
        with open(self.store('packs', 'aaaaaaaa1.js'), 'rb') as f: self.assertTrue(f.read().startswith(b'one'))
        self.assertEqual(self.send('../../evil.js', b'x')['state'], 'failed')
        self.assertFalse(os.path.exists(os.path.join(self.cfg, 'evil.js')))

    def test_packs_no_document_names_are_deleted(self):
        packs = self.store('packs')
        os.makedirs(packs)
        for pid, age in (('aaaaaaaa1', 3600), ('bbbbbbbb1', 3600), ('cccccccc1', 10)):
            path = os.path.join(packs, pid + '.js')
            with open(path, 'wb') as f: f.write(b'p' * 1000)
            os.utime(path, (self.now[0] - age, self.now[0] - age))
        # another arena's document names a: it stays; b is named by nobody and old: deleted; c is young: left
        os.makedirs(self.store('maps'))
        with open(self.store('maps', 'other.js'), 'w') as f:
            f.write('MapStore.arena(%s);\n' % json.dumps({'v': 1, 'arena': 'other', 'packs': {'aaaaaaaa1': {'keys': ['x']}}}))
        self.assertEqual(self.uploads.sweep(now=self.now[0]), (1, 1000))
        self.assertEqual(sorted(os.listdir(packs)), ['aaaaaaaa1.js', 'cccccccc1.js'])
        self.assertFalse(os.path.exists(os.path.join(self.cfg, 'recycle')))
        self.assertIn('1 packs no map names any more deleted (0.0 MB)', self.lines[-1])
        # a document that cannot be read: nothing deleted
        with open(self.store('maps', 'broken.js'), 'w') as f: f.write('MapStore.arena({not json')
        os.utime(os.path.join(packs, 'cccccccc1.js'), (self.now[0] - 3600, self.now[0] - 3600))
        self.assertEqual(self.uploads.sweep(now=self.now[0]), (0, 0))
        self.assertTrue(os.path.isfile(os.path.join(packs, 'cccccccc1.js')))

    def test_placing_a_document_sweeps(self):
        os.makedirs(self.store('packs'))
        old = self.store('packs', 'dddddddd1.js')
        with open(old, 'wb') as f: f.write(b'old')
        os.utime(old, (1, 1))
        doc = {'v': 1, 'arena': 'b', 'gen': 1, 'packs': {}, 'variants': {}}
        self.assertEqual(self.send('maps/b.js', ('MapStore.arena(%s);\n' % json.dumps(doc)).encode('ascii'))['state'], 'done')
        self.assertFalse(os.path.exists(old))
        self.assertFalse(os.path.exists(os.path.join(self.cfg, 'recycle')))
        with open(self.store('packages.js')) as f: self.assertIn('"maps": ["b"]', f.read(), 'the page is told which maps are stored')

    def test_the_signature_is_the_pages(self):
        game = os.path.join(self.temp.name, 'game')
        os.makedirs(os.path.join(game, 'res', 'packages'))
        for name, size, mtime in (('a.pkg', 5, 1600000000), ('B.pkg', 10, 1700000000)):
            path = os.path.join(game, 'res', 'packages', name)
            with open(path, 'wb') as f: f.write(b'x' * size)
            os.utime(path, (mtime, mtime + 0.75 if name == 'B.pkg' else mtime))
        with open(os.path.join(game, 'res', 'packages', 'note.txt'), 'w') as f: f.write('not a package')
        # tests/test_map_store.cjs: MapStore.signature of the same list
        self.assertEqual(map_raw.store_signature(game), 'a1241a79048fcebb')
        sig = map_raw.write_store_packages(game, self.cfg, '2.4.2.2')
        with open(self.store('packages.js')) as f: text = f.read()
        self.assertTrue(text.startswith('MapStore.packages('))
        self.assertEqual(json.loads(text[text.index('(') + 1:text.rindex(')')])['sig'], sig)


if __name__ == '__main__':
    unittest.main()
