# -*- coding: utf-8 -*-
"""A temporary game mode the client dropped: one review at the client transition (18.12.2026, the owner's brief
outputs/replays-shared-data-brief-2026-12-18.md section 5; design outputs/seasonal-modes-design-2026-12-18.md).
  removed     a fun mode whose maps and code left: its rolling replays, their battles' files and its own prepared map
              move to CFG/recycle/ on confirmation; a map another (kept) mode still plays stays; each path counted once;
              the hit archive is not touched
  starred     a kept (starred) replay is apart and moves only when ticked; the player's own file and the game's never
  onslaught   Onslaught between seasons (its code and maps gone) is kept: permanent
  doubt       a source left out, a package missing during a patch, too many maps gone: nothing judged; a map's definition
              gone while its code or its geometry stays, one map of two still there: kept
  cancel      'later' leaves it pending, 'keep' stops the mark but Settings still offers it (a move by hand later);
              nothing moves without the owner's word
  again       a second start for the same client judges nothing and says nothing
  partial     a replay that does not move: 'partial' with its path; the retry moves it alone
  snapshot    the client snapshot covers maps (spaces/<arena>/space.bin), retakes a snapshot of the older scope once and
              names the packages paths.xml lists but the disk lacks
  owner       his own snapshots (read from the game folder when present): 24.11 removes Fort Rush and Halloween and keeps
              Steel Hunter; 17.12 (his client now) removes nothing
"""
import glob
import json
import os
import tempfile
import unittest
import zipfile
from unittest import mock

from mod.local_armor_inspector import battle_store as B
from mod.local_armor_inspector import mode_retirement as M
from mod.local_armor_inspector import replay_library as RL
from mod.local_armor_inspector.client_snapshot import ClientSnapshot

GAME = 'C:/Games/World_of_Tanks_NA'
OWN_CLIENT = os.path.join(GAME, 'mods', 'configs', 'local.armor_inspector', 'data', 'client')

EVT, SH, RANDOM, ONSLAUGHT = 120, 29, 1, 43


def put(path, data=b'x' * 100):
    if not os.path.isdir(os.path.dirname(path)): os.makedirs(os.path.dirname(path))
    with open(path, 'wb') as handle: handle.write(data)


def client(arenas, roots=(), spaces=None, packages=()):
    """A snapshot's sources: scripts.pkg with the arena definitions, one package per extension root, one per map."""
    scripts = dict(('scripts/arena_defs/%s.xml' % a, (1, 10)) for a in arenas)
    scripts['scripts/client/game.pyc'] = (2, 10)
    sources = [('pkg:scripts.pkg', scripts)]
    for root in roots: sources.append(('pkg:%s.pkg' % root, {'%s/scripts/client/x.pyc' % root: (3, 10)}))
    for a in (spaces or ()): sources.append(('pkg:%s.pkg' % a, {'spaces/%s/space.bin' % a: (4, 10)}))
    for p in packages: sources.append(('pkg:' + p, {}))
    return sources


OLD = client(['evt_map', 'evt_map2', 'base_map', 'plain', 'a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8', 'comp7_nb'],
             ['evt', 'comp7'], spaces=['evt_map', 'evt_map2', 'base_map', 'plain', 'comp7_nb'])
NEW = client(['base_map', 'plain', 'a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8'], [],
             spaces=['base_map', 'plain'])


class Folder(unittest.TestCase):
    """A CFG and a replays/ folder: an event mode (EVT, maps evt_map + evt_map2, code root 'evt'), Steel Hunter (SH) on
    base_map and evt_map, random battles on plain."""

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.game = os.path.join(self.temp.name, 'game')
        self.cfg = os.path.join(self.game, 'mods', 'configs', 'local.armor_inspector')
        self.replays = os.path.join(self.game, 'replays')
        os.makedirs(self.replays)
        put(os.path.join(self.cfg, 'data', 'client', 'versions.json'),
            json.dumps({'format': 1, 'current': 'new', 'order': ['old', 'new']}).encode())
        self.archive = os.path.join(self.cfg, 'archive', 'hits.bin')
        put(self.archive, b'BHHA' + b'\0' * 60)
        for name in ('E1-1', 'E2-1', 'E3-1', 'E4-1', 'S1-1', 'R1-1'):
            for path in B.battle_files(self.cfg, name, every=True):
                if '.wotstream' not in path: put(path)
        for arena in ('evt_map', 'evt_map2', 'base_map'):
            put(os.path.join(self.cfg, 'mapraw', arena, 'manifest.js'), b'm' * 1000)
        # E1's rolling replay, E4's starred one, the player's own file of the mode, the game's last battle
        self.files = {'E1-1': 'bh_20261212_0031_evt_map.wotreplay', 'E4-1': '20261212_0040_evt_map.wotreplay'}
        for f in list(self.files.values()) + ['my_evt.wotreplay', 'replay_last_battle.wotreplay', 'bh_x_plain.wotreplay']:
            put(os.path.join(self.replays, f), b'r' * 1000)
        self.library = RL.Library(self.replays, self.cfg)
        state = self.library.read()
        state['battles'] = {'E1-1': {'file': self.files['E1-1'], 'state': 'rolling', 'at': 1.0},
                            'E4-1': {'file': self.files['E4-1'], 'state': 'kept', 'at': 2.0},
                            'R1-1': {'file': 'bh_x_plain.wotreplay', 'state': 'rolling', 'at': 3.0}}
        self.library.write(state)
        self.library.publish = lambda: None
        RL.take_changes()

    def tearDown(self):
        self.temp.cleanup()

    def stored(self):
        battles = [{'id': 'E1-1', 'bonusType': EVT, 'bonusTypeName': 'EVT_FUN', 'guiLabel': 'evt', 'geometry': 'evt_map'},
                   {'id': 'E2-1', 'bonusType': EVT, 'bonusTypeName': 'EVT_FUN', 'geometry': 'evt_map2'},
                   {'id': 'E3-1', 'bonusType': EVT},                      # not in the hit archive: stays
                   {'id': 'E4-1', 'bonusType': EVT},
                   {'id': 'S1-1', 'bonusType': SH, 'geometry': 'base_map'},
                   {'id': 'R1-1', 'bonusType': RANDOM, 'geometry': 'plain'},
                   {'id': 'X-1'}]                                         # an old row without a mode: in no group
        replays = [{'file': self.files['E1-1'], 'battleType': EVT, 'map': 'evt_map', 'battle': 'E1-1'},
                   {'file': self.files['E4-1'], 'battleType': EVT, 'map': 'evt_map'},
                   {'file': 'my_evt.wotreplay', 'battleType': EVT, 'map': 'evt_map'},
                   {'file': 'replay_last_battle.wotreplay', 'battleType': EVT, 'map': 'evt_map'},
                   {'file': 'sh.wotreplay', 'battleType': SH, 'map': 'evt_map'},  # SH played evt_map too: shared
                   {'file': 'bh_x_plain.wotreplay', 'battleType': RANDOM, 'map': 'plain'}]
        return M.groups(battles, replays)

    def archived(self, name):
        return name != 'E3-1'

    def check(self, old=OLD, new=NEW, **kw):
        return M.check(self.cfg, self.replays, old, new, self.stored(), self.library.read(), archived=self.archived, **kw)

    def group(self, entry, key):
        return next(g for g in entry['groups'] if g['key'] == key)


class Judgement(Folder):
    def test_removed_mode_with_shared_assets(self):
        entry, new = self.check()
        self.assertTrue(new)
        evt = self.group(entry, str(EVT))
        self.assertEqual((evt['verdict'], evt['status'], evt['name']), ('removed', 'pending', 'Evt Fun'))
        self.assertEqual(self.group(entry, str(SH))['verdict'], 'kept')        # base_map stays
        self.assertEqual(self.group(entry, str(RANDOM))['why'], 'permanent mode')
        p = M.plan(self.cfg, self.replays, self.stored()[EVT], self.library.read(), {'base_map', 'evt_map', 'plain'},
                   self.archived)
        moved = set(os.path.relpath(x, self.game).replace(os.sep, '/') for x in p['move'])
        cfg = 'mods/configs/local.armor_inspector/'
        self.assertIn('replays/' + self.files['E1-1'], moved)
        self.assertIn(cfg + 'data/battles/E1-1.js', moved)
        self.assertIn(cfg + 'data/battles/E2-1.js', moved)
        self.assertIn(cfg + 'mapraw/evt_map2', moved)                          # its own map
        self.assertNotIn(cfg + 'mapraw/evt_map', moved)                        # Steel Hunter still plays it
        self.assertFalse(any('E3-1' in x or 'E4-1' in x for x in moved))       # not archived; starred
        self.assertEqual(len(moved), len(p['move']))                           # each path once
        self.assertEqual(p['battles'], ['E1-1', 'E2-1'])
        self.assertEqual(p['bytes']['replays'] + p['bytes']['battles'] + p['bytes']['maps'],
                         sum(B.size_of(x) for x in p['move']))
        self.assertEqual(p['counts'], {'replays': 1, 'battles': 2, 'maps': 1, 'starred': 1, 'own': 2})
        # confirmed: everything moves, the archive is untouched, the manifest and the catalogue's notes follow
        with open(self.archive, 'rb') as f: before = f.read()
        key = M.key_of(('old', 'new'))
        self.assertEqual(M.decide(self.cfg, key, str(EVT), 'move')['status'], 'moving')
        out = list(M.move_steps(self.cfg, self.replays, self.library, p['move']))
        self.assertTrue(all(size is not None for _, size in out))
        group = M.finish(self.cfg, key, str(EVT), (len(out), sum(s for _, s in out)), [])
        self.assertEqual(group['status'], 'done')
        self.assertTrue(os.path.isfile(os.path.join(self.cfg, 'recycle', 'game-replays', self.files['E1-1'])))
        self.assertTrue(os.path.isfile(os.path.join(self.cfg, 'recycle', 'data', 'battles', 'E2-1.js')))
        self.assertTrue(os.path.isdir(os.path.join(self.cfg, 'recycle', 'mapraw', 'evt_map2')))
        self.assertTrue(os.path.isdir(os.path.join(self.cfg, 'mapraw', 'evt_map')))
        with open(self.archive, 'rb') as f: self.assertEqual(f.read(), before)
        state = self.library.read()
        self.assertEqual(state['removed']['E1-1']['why'], 'mode')
        self.assertNotIn('E1-1', state['battles'])
        self.assertIn(self.files['E1-1'], RL.take_changes())
        self.assertEqual(self.library.status('E1-1'), 'retired')
        self.assertIsNone(self.library.file_of('E1-1'))
        self.assertIn('E1-1', self.library.holdings()['retired'])
        done = M.pending(self.cfg)                              # the block's last word: moved, no mark, no offer
        self.assertEqual([(g['status'], g['mark'], g['moved']['files']) for g in done], [('done', False, len(out))])

    def test_starred_and_own_replays(self):
        p = M.plan(self.cfg, self.replays, self.stored()[EVT], self.library.read(), set(), self.archived)
        self.assertEqual([os.path.basename(x) for x in p['starred'] if x.endswith('.wotreplay')], [self.files['E4-1']])
        self.assertEqual(p['own'], ['my_evt.wotreplay', 'replay_last_battle.wotreplay'])
        self.check()
        self.assertEqual(M.pending(self.cfg)[0]['own'], ['my_evt.wotreplay', 'replay_last_battle.wotreplay'])
        self.assertEqual(p['starredBattles'], ['E4-1'])
        self.assertFalse(any(x.endswith(('my_evt.wotreplay', 'replay_last_battle.wotreplay')) for x in p['move']))
        # the library refuses a starred file unless ticked, and the player's own file always
        moved, failed = self.library.retire([self.files['E4-1'], 'my_evt.wotreplay', 'replay_last_battle.wotreplay'])
        self.assertEqual((moved, sorted(failed)), ([], sorted([self.files['E4-1'], 'my_evt.wotreplay',
                                                                'replay_last_battle.wotreplay'])))
        moved, failed = self.library.retire([self.files['E4-1'], 'my_evt.wotreplay'], include_kept=True)
        self.assertEqual(([m for m, _ in moved], failed), ([self.files['E4-1']], ['my_evt.wotreplay']))
        self.assertTrue(os.path.isfile(os.path.join(self.replays, 'my_evt.wotreplay')))

    def test_onslaught_between_seasons(self):
        stored = M.groups([{'id': 'O-1', 'bonusType': ONSLAUGHT, 'bonusTypeName': 'COMP7', 'guiLabel': 'comp7',
                            'geometry': 'comp7_nb'}], [])
        verdicts, why = M.judge(OLD, NEW, stored)
        self.assertIsNone(why)
        self.assertEqual(verdicts[str(ONSLAUGHT)], ('kept', 'permanent mode'))

    def test_uncertain_evidence(self):
        stored = self.stored()
        self.assertIsNone(M.judge(OLD, NEW, stored, failed={'pkg:evt.pkg'})[0])
        self.assertIsNone(M.judge(OLD, NEW, stored, missing={'evt.pkg'})[0])       # a patch going on
        self.assertIsNotNone(M.judge(OLD, NEW, stored, missing={'x_hd.pkg'})[0])  # an SD install's HD package
        few = client(['base_map', 'plain'], [], spaces=['base_map', 'plain'])
        self.assertIsNone(M.judge(OLD, few, stored)[0])                             # most maps gone at once
        # the definition left but the code stays (a renamed variant), or the map's geometry stays
        code_stays = client(['base_map', 'plain', 'a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8'], ['evt'],
                            spaces=['base_map', 'plain'])
        self.assertEqual(M.judge(OLD, code_stays, stored)[0][str(EVT)][0], 'kept')
        map_stays = client(['base_map', 'plain', 'a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8'], [],
                           spaces=['base_map', 'plain', 'evt_map'])
        self.assertEqual(M.judge(OLD, map_stays, stored)[0][str(EVT)][0], 'kept')
        one_stays = client(['evt_map2', 'base_map', 'plain', 'a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8'], [],
                           spaces=['base_map', 'plain', 'evt_map2'])
        self.assertEqual(M.judge(OLD, one_stays, stored)[0][str(EVT)][0], 'kept')
        # one battle type, two names (an id reused by another event): kept
        mixed = M.groups([{'id': 'a', 'bonusType': EVT, 'bonusTypeName': 'EVT_FUN', 'geometry': 'evt_map'},
                          {'id': 'b', 'bonusType': EVT, 'bonusTypeName': 'OTHER', 'geometry': 'evt_map2'}], [])
        self.assertEqual(M.judge(OLD, NEW, mixed)[0][str(EVT)][0], 'kept')
        # guard (4) failed: nothing recorded, the next start judges again
        self.assertEqual(self.check(failed={'pkg:evt.pkg'}), (None, False))
        self.assertFalse(os.path.isfile(os.path.join(self.cfg, 'replay', M.RECORD)))

    def test_cancellation(self):
        entry, _ = self.check()
        key = M.key_of(('old', 'new'))
        self.assertEqual(M.decide(self.cfg, key, str(EVT), 'later')['status'], 'pending')
        self.assertEqual([g['key'] for g in M.pending(self.cfg)], [str(EVT)])
        self.assertTrue(M.pending(self.cfg)[0]['mark'])
        self.assertEqual(M.decide(self.cfg, key, str(EVT), 'keep')['status'], 'kept')
        self.assertTrue(os.path.isfile(os.path.join(self.replays, self.files['E1-1'])))
        self.assertTrue(os.path.isfile(os.path.join(self.cfg, 'data', 'battles', 'E1-1.js')))
        self.assertFalse(os.path.isdir(os.path.join(self.cfg, 'recycle')))
        # kept: no mark, no message - but Settings still offers it, and the owner can start the move by hand later
        offered = M.pending(self.cfg)
        self.assertEqual([(g['key'], g['status'], g['mark']) for g in offered], [(str(EVT), 'kept', False)])
        self.assertEqual(M.decide(self.cfg, key, str(EVT), 'keep')['status'], 'kept')
        self.assertEqual(M.decide(self.cfg, key, str(EVT), 'move')['status'], 'moving')

    def test_repeated_startup_same_client(self):
        entry, new = self.check(now=100.0)
        self.assertTrue(new)
        self.assertIn('Evt Fun', M.message(entry))
        again, new = self.check(now=200.0)
        self.assertFalse(new)                                   # no second judgement, no second message
        self.assertEqual(again['judged'], 100.0)
        self.assertEqual([g['key'] for g in self.library.view()['review']], [str(EVT)])   # still marked
        with mock.patch.object(M, 'HANGAR_MESSAGE', False):
            self.assertIsNone(M.message(entry))

    def test_partial_move_and_retry(self):
        self.check()
        key = M.key_of(('old', 'new'))
        p = M.plan(self.cfg, self.replays, self.stored()[EVT], self.library.read(), {'evt_map'}, self.archived)
        M.decide(self.cfg, key, str(EVT), 'move')
        real = B.recycle
        locked = os.path.join(self.replays, self.files['E1-1'])

        def recycle(cfg, path, base=None, under=None):
            if os.path.abspath(path) == os.path.abspath(locked): raise OSError(13, 'in use')
            return real(cfg, path, base, under)
        with mock.patch.object(B, 'recycle', recycle):
            out = list(M.move_steps(self.cfg, self.replays, self.library, p['move']))
        failed = [x for x, size in out if size is None]
        self.assertEqual(failed, [locked])
        group = M.finish(self.cfg, key, str(EVT), (len(out) - 1, 0), failed)
        self.assertEqual(group['status'], 'partial')
        self.assertEqual(M.pending(self.cfg)[0]['failed'], [locked])
        self.assertIn('E1-1', self.library.read()['battles'])   # its manifest entry stays with the file
        out = list(M.move_steps(self.cfg, self.replays, self.library, group['failed']))
        self.assertEqual([size is not None for _, size in out], [True])
        self.assertEqual(M.finish(self.cfg, key, str(EVT), (1, out[0][1]), [])['status'], 'done')


class BattleStoreReasons(unittest.TestCase):
    def test_doomed_takes_retired_battles_whatever_the_limit(self):
        holdings = {'active': False, 'names': set(), 'oldest': None, 'removed': set(), 'retired': {'A-1'},
                    'arenas': set(), 'files': set(), 'loose': []}
        battles = {'A-1': 10.0, 'B-1': 20.0, 'C-1': 30.0, 'D-1': 40.0}
        self.assertEqual(B.doomed(battles, holdings, lambda n: n != 'D-1', retired={'B-1', 'D-1'}), ['A-1', 'B-1'])
        holdings['retired'] = set()
        self.assertEqual(B.doomed(battles, holdings, lambda n: True), [])

    def test_recycle_outside_cfg(self):
        with tempfile.TemporaryDirectory() as temp:
            cfg, replays = os.path.join(temp, 'cfg'), os.path.join(temp, 'replays')
            put(os.path.join(replays, 'a.wotreplay'))
            put(os.path.join(cfg, 'recycle', 'game-replays', 'a.wotreplay'), b'old')
            self.assertEqual(B.recycle(cfg, os.path.join(replays, 'a.wotreplay'), base=replays, under='game-replays'), 100)
            self.assertTrue(os.path.isfile(os.path.join(cfg, 'recycle', 'game-replays', 'a.wotreplay.2')))
            put(os.path.join(replays, 'b'))
            with self.assertRaises(ValueError): B.recycle(cfg, os.path.join(replays, 'b'), base=replays)
            put(os.path.join(temp, 'elsewhere'))
            with self.assertRaises(ValueError): B.recycle(cfg, os.path.join(temp, 'elsewhere'))


def package(path, names):
    if not os.path.isdir(os.path.dirname(path)): os.makedirs(os.path.dirname(path))
    with zipfile.ZipFile(path, 'w', zipfile.ZIP_STORED) as z:
        for name in names: z.writestr(name, b'data ' + name.encode())


class SnapshotCoversMaps(unittest.TestCase):
    def test_spaces_retake_and_missing_packages(self):
        with tempfile.TemporaryDirectory() as temp:
            game, folder = os.path.join(temp, 'game'), os.path.join(temp, 'cfg')
            package(os.path.join(game, 'res', 'packages', 'scripts.pkg'), ['scripts/arena_defs/m1.xml', 'scripts/a.pyc'])
            package(os.path.join(game, 'res', 'packages', 'm1.pkg'), ['spaces/m1/space.bin', 'spaces/m1/other.bin'])
            put(os.path.join(game, 'paths.xml'), b'<root><Paths><Packages><Package>./res/packages/scripts.pkg</Package>'
                b'<Package>./res/packages/m1.pkg</Package><Package>./res/packages/m1_hd.pkg</Package></Packages></Paths></root>')
            version = '<version.xml><version> v.9.9 #1 </version></version.xml>'
            s = ClientSnapshot(game, folder, version)
            s.refresh()
            self.assertIn('spaces/m1/space.bin', s.files())
            self.assertNotIn('spaces/m1/other.bin', s.files())
            self.assertEqual(s.missing, {'m1_hd.pkg'})
            stats = s.read_stats()
            self.assertEqual(stats['scope'], 2)
            # a stored snapshot of the older scope (no spaces line, no 'scope'): taken again once, its packages re-read
            name = s.path(s.file_name(s.identity()))
            ident, sources = ClientSnapshot.load(name)
            sources = [(src, dict((p, v) for p, v in members.items() if not p.startswith('spaces/'))) for src, members in sources]
            ClientSnapshot.dump(name, ident, sources, s.label())
            del stats['scope']
            s.write_json('stats.json', stats)
            again = ClientSnapshot(game, folder, version)
            self.assertEqual(sorted(again.refresh()['added']), ['spaces/m1/space.bin'])
            third = ClientSnapshot(game, folder, version)
            self.assertEqual(third.refresh(), {})                         # unchanged now: nothing read again
            self.assertIn('spaces/m1/space.bin', third.files())


@unittest.skipUnless(glob.glob(os.path.join(OWN_CLIENT, 'v.2.4.1.1_992~*.txt.gz')), "the owner's game folder is absent")
class OwnersTransitions(unittest.TestCase):
    """His snapshots (names and CRCs only, read in place) and his client now; the groups are his stored modes as measured
    18.12 (outputs/seasonal-modes-design-2026-12-18.md 2.2)."""

    STORED = M.groups(
        [{'id': 'fr%d' % i, 'bonusType': 111, 'bonusTypeName': 'FORT_RUSH', 'guiLabel': 'fort_rush', 'geometry': g}
         for i, g in enumerate(['114_czech_fortrush_26', '11_murovanka_fortrush_26', '127_japort_fortrush_26'])]
        + [{'id': 'hw%d' % b, 'bonusType': b, 'bonusTypeName': n, 'guiLabel': 'halloween', 'geometry': '251_br_battle_city3_hw25'}
           for b, n in ((101, 'HALLOWEEN'), (102, 'HALLOWEEN_MEDIUM'), (103, 'HALLOWEEN_HARD'))]
        + [{'id': 'sh%d' % i, 'bonusType': 29, 'bonusTypeName': 'BATTLE_ROYALE_SOLO', 'guiLabel': 'battle_royale',
            'geometry': g} for i, g in enumerate(['250_br_battle_city2-1', '251_br_battle_city3', '252_br_battle_city4'])]
        + [{'id': 'gr%d' % i, 'bonusType': 106, 'bonusTypeName': 'GRINCH', 'guiLabel': 'grinch', 'geometry': g}
           for i, g in enumerate(['227_gift_defend', '229_last_gift_standing_improved'])]
        + [{'id': 'ep', 'bonusType': 27, 'bonusTypeName': 'EPIC_BATTLE', 'guiLabel': 'epicbattle', 'geometry': '208_bf_epic_normandy'},
           {'id': 'on', 'bonusType': 43, 'bonusTypeName': 'COMP7', 'guiLabel': 'comp7', 'geometry': '28_desert_comp7_nb'},
           {'id': 'rd', 'bonusType': 1, 'bonusTypeName': 'REGULAR', 'guiLabel': 'random', 'geometry': '05_prohorovka'}], [])

    def sources(self, prefix):
        return ClientSnapshot.load(glob.glob(os.path.join(OWN_CLIENT, prefix + '~*.txt.gz'))[0])[1]

    def removed(self, verdicts):
        return sorted(k for k, (v, _) in verdicts.items() if v == 'removed')

    def test_24_11_removes_fort_rush_and_halloween(self):
        verdicts, why = M.judge(self.sources('v.2.4.1.1_992'), self.sources('v.2.4.2.0_999'), self.STORED)
        self.assertIsNone(why)
        self.assertEqual(self.removed(verdicts), ['101', '102', '103', '111'])
        self.assertEqual(verdicts['29'][0], 'kept')

    @unittest.skipUnless(os.path.isfile(os.path.join(GAME, 'res', 'packages', 'scripts.pkg')), 'no client')
    def test_17_12_removes_nothing(self):
        with tempfile.TemporaryDirectory() as temp:
            with open(os.path.join(GAME, 'version.xml'), 'rb') as f: version = f.read().decode('utf-8', 'replace')
            now = ClientSnapshot(GAME, temp, version)     # his client now, taken into a temporary folder
            now.refresh()
            self.assertTrue(any(p.startswith('spaces/') for p in now.files()))
            verdicts, why = M.judge(self.sources('v.2.4.2.1_1012'), now.sources, self.STORED, now.failed, now.missing)
            now.close()
        self.assertIsNone(why)
        self.assertEqual(self.removed(verdicts), [])


if __name__ == '__main__':
    unittest.main()
