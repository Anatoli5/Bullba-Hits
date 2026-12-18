# -*- coding: utf-8 -*-
"""A temporary game mode the client dropped: one review at the client transition (18.12.2026, the owner's brief
outputs/replays-shared-data-brief-2026-12-18.md section 5; design outputs/seasonal-modes-design-2026-12-18.md).

When an update removes a fun mode (an event: Fort Rush, Halloween, New Year), its replays, battle files and prepared maps
become dead weight - its replays no longer even decode. Once per client transition (the client snapshots' order in
<CFG>/data/client/versions.json: the previous client -> the current one) the stored battles and replays are grouped by
the arena bonus type and each group is JUDGED against the two clients' snapshots (client_snapshot.py):

  removed   all four hold: (1) the type is not permanent (Onslaught 43/47/48/49 and the ordinary types of
            replay_files.STANDARD_BONUS); (2) every map geometry the group played had scripts/arena_defs/<geometry>.xml
            in the old client and has none in the new one (and its spaces/<geometry>/space.bin left too where both
            snapshots cover maps); (3) an extension root named as the mode (guiLabel / bonusTypeName lower-cased,
            'fort_rush', 'halloween', 'grinch') that the old client had is gone; (4) the new snapshot is whole - no
            source left out, no package the old client mounted that paths.xml still names but is missing on disk (a patch
            going on), not over a quarter of the arena definitions gone at once. Measured on the owner's snapshots:
            2.4.1.1 -> 2.4.2.0 removes Fort Rush (111) and Halloween (101-103) and keeps Steel Hunter, whose base map
            stayed; 2.4.2.1 -> 2.4.2.2 removes nothing.
  kept      anything short of that (a doubt keeps).
  (none)    guard (4) failed: nothing judged, nothing recorded - the next start judges again.

A removed group's PLAN: its rolling (bh_) replays, their battles' files (battle_store, only battles the hit archive
holds - the statistics stay), the prepared maps exclusive to its geometries (prepared_map_files: the one seam behind
which the prepared-map store lives). Nothing moves by default: only the owner's confirmation (decide 'move'), at the
first question or later by hand from Settings. Starred replays apart (moved only when the owner ticks them), the player's own
replays (unmarked, not the library's) listed and never moved. Each path counted once.

The record, <CFG>/replay/retired.json (FORMAT): {format, transitions: {"<old>><new>": {old, new, judged, groups:
[{key, name, bonusTypes, names, geometries, verdict, why, status, counts, bytes, failed, decided}]}}}; a group's status
'pending' (asked, unanswered: the pages keep their mark), 'kept' (no mark, no message; still offered in Settings - the
owner moves it by hand any time), 'moving', 'done', 'partial' (failed: paths that did not
move, retried alone), 'nothing' (removed, but nothing of it on disk), 'evidence' (kept by the judgement). A transition with
a record is never judged again.

Pure: files and folders only, no client import. One code for the client's Python 2.7 and CPython 3.
"""
from __future__ import absolute_import
import json
import logging
import os
import re
import time

from . import battle_store

LOG = logging.getLogger('local.armor_inspector')

FORMAT = 1
RECORD = 'retired.json'                 # CFG/replay/retired.json
REPLAYS_UNDER = 'game-replays'          # CFG/recycle/game-replays/<path inside replays/>
HANGAR_MESSAGE = True                   # one hangar message at the first start after a real removal (False: none)
ONSLAUGHT = (43, 47, 48, 49)            # COMP7, TOURNAMENT_COMP7, COMP7 training, Onslaught Light: permanent (the owner)
MAX_GONE_SHARE = 0.25                   # over this share of the arena definitions gone at once: a broken read, not an update
ARENA_DEF = re.compile(r'^scripts/arena_defs/([^/]+)\.xml$')
SPACE = re.compile(r'^spaces/([^/]+)/space\.bin$')
ROOT = re.compile(r'^([^/]+)/scripts/')
LAST_BATTLE = 'replay_last_battle.wotreplay'


def permanent(bonus, name=None):
    """True for a type that never retires here: the ordinary ones and Onslaught's."""
    from .replay_files import STANDARD_BONUS
    if bonus in STANDARD_BONUS or bonus in ONSLAUGHT: return True
    return bool(name) and str(name).upper().startswith(('COMP7', 'TOURNAMENT_COMP7'))


# ---------------------------------------------------------------- what a snapshot says about modes
def facts(sources):
    """{'arenas', 'spaces' (None: the snapshot does not cover maps), 'roots', 'packages'} of a client snapshot's
    [(source, {path: (crc, size)})]. Only the client's own packages count (a mod's .wotmod never stands for a mode)."""
    arenas, spaces, roots, packages, covered = set(), set(), set(), set(), False
    for source, members in sources or ():
        if not source.startswith('pkg:'): continue
        packages.add(source[4:])
        for path in members:
            found = ARENA_DEF.match(path)
            if found: arenas.add(found.group(1)); continue
            found = SPACE.match(path)
            if found:
                spaces.add(found.group(1)); covered = True; continue
            found = ROOT.match(path)
            if found and found.group(1) != 'scripts': roots.add(found.group(1))
    return {'arenas': arenas, 'spaces': spaces if covered else None, 'roots': roots, 'packages': packages}


def whole(old, new, failed=(), missing=()):
    """Guard (4): None when the new snapshot can be judged, else the reason it cannot (nothing is judged then)."""
    if failed: return 'sources left out of the snapshot: %s' % ', '.join(sorted(failed)[:3])
    lost = sorted(p for p in (missing or ()) if p in old['packages'])
    if lost: return 'packages named by paths.xml but missing on disk: %s' % ', '.join(lost[:3])
    if not new['arenas']: return 'no arena definitions in the new snapshot'
    gone = old['arenas'] - new['arenas']
    if old['arenas'] and len(gone) > MAX_GONE_SHARE * len(old['arenas']):
        return '%d of %d arena definitions gone at once' % (len(gone), len(old['arenas']))
    return None


def verdict(group, old, new):
    """('removed' | 'kept', why) of one group (groups) between two clients' facts."""
    names = group['names']
    if len(names) > 1:
        return 'kept', 'one battle type, several modes (%s)' % ', '.join(sorted(names))
    name = next(iter(names), None)
    if any(permanent(b, name) for b in group['bonusTypes']): return 'kept', 'permanent mode'
    if not group['geometries']: return 'kept', 'its maps are unknown'
    for geometry in sorted(group['geometries']):
        if geometry not in old['arenas']: return 'kept', '%s: not in the old client' % geometry
        if geometry in new['arenas']: return 'kept', '%s: still in the client' % geometry
        if new['spaces'] is not None and geometry in new['spaces']:
            return 'kept', '%s: its definition left, its map stayed' % geometry
        if old['spaces'] is not None and new['spaces'] is not None and geometry not in old['spaces']:
            return 'kept', '%s: no map in the old client' % geometry
    for label in sorted(group['labels']):
        if label in old['roots'] and label in new['roots']: return 'kept', 'its code (%s) is still in the client' % label
    gone = sorted(l for l in group['labels'] if l in old['roots'])
    return 'removed', 'maps %s left%s' % (', '.join(sorted(group['geometries'])),
                                          ', code %s left' % ', '.join(gone) if gone else '')


# ---------------------------------------------------------------- the stored battles and replays, by mode
def groups(battles, replays):
    """{bonusType: group} of the stored data. `battles` [{id, bonusType (or battleType), bonusTypeName?, guiLabel?, geometry?}] (the Hits
    index rows / published mode blocks; a row without a bonus type is in no group - kept); `replays` [{file (relative
    to replays/), battleType, map (the geometry), battle? (Hits id)}] (the replay files' catalogue). A group: {key,
    bonusTypes, names, labels, geometries, battles: set of ids, replays: set of files}."""
    out = {}

    def group(bonus):
        try: bonus = int(bonus)
        except (TypeError, ValueError): return None
        if bonus not in out:
            out[bonus] = {'key': str(bonus), 'bonusTypes': set([bonus]), 'names': set(), 'labels': set(),
                          'geometries': set(), 'battles': set(), 'replays': set(), 'replayBattles': {}}
        return out[bonus]
    for row in battles or ():
        g = group(row.get('bonusType', row.get('battleType')))      # a live record's mode block / a Hits index row
        if g is None: continue
        g['battles'].add(str(row['id']))
        if row.get('bonusTypeName'):
            g['names'].add(str(row['bonusTypeName']))
            g['labels'].add(str(row['bonusTypeName']).lower())
        if row.get('guiLabel'): g['labels'].add(str(row['guiLabel']).lower())
        if row.get('geometry'): g['geometries'].add(str(row['geometry']))
    for item in replays or ():
        g = group(item.get('battleType'))
        if g is None: continue
        g['replays'].add(str(item['file']))
        if item.get('map'): g['geometries'].add(str(item['map']))
        if item.get('battle'): g['replayBattles'][str(item['file'])] = str(item['battle'])
    return out


def judge(old_sources, new_sources, stored, failed=(), missing=()):
    """(None, why) when the new snapshot cannot be judged (guard 4); else ({key: (verdict, why)}, None) for every group
    of `stored` (groups)."""
    old, new = facts(old_sources), facts(new_sources)
    why = whole(old, new, failed, missing)
    if why: return None, why
    return dict((g['key'], verdict(g, old, new)) for g in stored.values()), None


# ---------------------------------------------------------------- what a removed group would move
def store_document(path):
    """{packs: {...}, ...} of one arena's document of the shared map store (CFG/mapstore/maps/<arena>.js: a script whose
    JSON sits between its first '(' and last ')', page_upload.store_file / sweep), or None when it does not read."""
    try:
        with open(path, 'rb') as stream: text = stream.read().decode('utf-8')
        value = json.loads(text[text.index('(') + 1:text.rindex(')')])
        return value if isinstance(value, dict) else None
    except (IOError, OSError, ValueError):
        return None


def prepared_map_files(cfg, geometry, leaving=None):
    """THE SEAM for prepared maps: [(path, bytes)] of the prepared map files that belong to `geometry` alone, or to the
    geometries `leaving` together (a removed group's maps; default: this one): the raw set CFG/mapraw/<geometry>/ (its
    resources copied into its own parts, map_raw.copy_steps), and of the shared map store (CFG/mapstore, web/map-store.js,
    page_upload.py) the arena's document maps/<geometry>.js and the packs it names that no other arena's document names
    (packs are shared between arenas: a shared one stays and is not counted). An arena document that does not read keeps
    every pack (a doubt keeps); its own pack list unreadable - the document alone."""
    leaving = set(leaving or ()) | set([geometry])
    out = []
    path = os.path.join(cfg, 'mapraw', geometry)
    if os.path.isdir(path): out.append((path, battle_store.size_of(path)))
    store = os.path.join(cfg, 'mapstore')
    doc_path = os.path.join(store, 'maps', geometry + '.js')
    if not os.path.isfile(doc_path): return out
    out.append((doc_path, battle_store.size_of(doc_path)))
    doc = store_document(doc_path)
    own = set((doc or {}).get('packs') or ())
    if not own: return out
    try: names = [n for n in os.listdir(os.path.join(store, 'maps')) if n.endswith('.js')]
    except OSError: return out
    for name in names:
        if name[:-3] in leaving: continue
        other = store_document(os.path.join(store, 'maps', name))
        if other is None: return out
        own -= set(other.get('packs') or ())
    for pack in sorted(own):
        path = os.path.join(store, 'packs', pack + '.js')
        if os.path.isfile(path): out.append((path, battle_store.size_of(path)))
    return out


def plan(cfg, replays_root, group, library_state, surviving=(), archived=None):
    """What a removed group would move, each path once. `library_state` replay_library.Library.read(); `surviving` the
    geometries other groups (or kept data) still use - their prepared maps stay; `archived(id)` True when the hit archive
    holds the battle (only such a battle's files move). Returns {move: [paths], starred: [paths], own: [files],
    battles: [ids] (their files in move), starredBattles: [ids], counts, bytes}."""
    by_file = {}
    for name, entry in (library_state.get('battles') or {}).items():
        if entry.get('file'): by_file[str(entry['file']).lower()] = (name, entry)
    move, starred, own, battles, starred_battles = [], [], [], [], []
    tied = set()
    for file in sorted(group['replays']):
        path = os.path.join(replays_root, *file.split('/'))
        if not os.path.isfile(path): continue
        name, entry = by_file.get(file.lower(), (None, None))
        battle = name or group['replayBattles'].get(file)
        base = os.path.basename(file)
        if entry is not None and entry.get('state') == 'kept':
            starred.append(path)
            if battle: starred_battles.append(battle); tied.add(battle)
        elif '/' not in file and base.lower() != LAST_BATTLE and (entry is None or entry.get('state') == 'rolling') \
                and base.lower().startswith('bh_'):
            move.append(path)
            if battle: battles.append(battle); tied.add(battle)
        else:
            own.append(file)
            if battle: tied.add(battle)      # its replay stays: so do its files
    for name in sorted(group['battles']):
        if name not in tied: battles.append(name)
    battles = sorted(set(b for b in battles if archived is None or archived(b)))
    starred_battles = sorted(set(b for b in starred_battles if archived is None or archived(b)))
    battle_paths = [p for b in battles for p in battle_store.battle_files(cfg, b)]
    leaving = set(g for g in group['geometries'] if g not in set(surviving))
    maps = [item for geometry in sorted(leaving) for item in prepared_map_files(cfg, geometry, leaving)]
    seen = set()

    def once(paths):
        out = []
        for path in paths:
            key = os.path.normcase(os.path.abspath(path))
            if key in seen: continue
            seen.add(key)
            out.append(path)
        return out
    replays, battle_paths = once(move), once(battle_paths)
    map_paths = once(p for p, _ in maps)
    starred = once(starred)
    starred_paths = once(p for b in starred_battles for p in battle_store.battle_files(cfg, b))

    def size(paths): return sum(battle_store.size_of(p) for p in paths)
    return {'move': replays + battle_paths + map_paths, 'starred': starred + starred_paths, 'own': sorted(own),
            'battles': battles, 'starredBattles': starred_battles,
            'counts': {'replays': len(replays), 'battles': len(battles), 'maps': len(map_paths),
                       'starred': len(starred), 'own': len(own)},
            'bytes': {'replays': size(replays), 'battles': size(battle_paths), 'maps': size(map_paths),
                      'starred': size(starred) + size(starred_paths)}}


# ---------------------------------------------------------------- the record: judged once per transition
def transition(cfg):
    """(old identity, new identity) of the last client change the snapshots saw (versions.json), or None."""
    try:
        with open(os.path.join(cfg, 'data', 'client', 'versions.json'), 'rb') as stream:
            index = json.loads(stream.read().decode('utf-8'))
    except (IOError, OSError, ValueError):
        return None
    order = [str(x) for x in index.get('order') or ()]
    if len(order) < 2 or index.get('current') != order[-1]: return None
    return order[-2], order[-1]


def key_of(pair):
    return '%s>%s' % pair


def read(cfg):
    try:
        with open(os.path.join(cfg, 'replay', RECORD), 'rb') as stream:
            value = json.loads(stream.read().decode('utf-8'))
        if isinstance(value, dict) and value.get('format') == FORMAT and isinstance(value.get('transitions'), dict):
            return value
    except (IOError, OSError, ValueError):
        pass
    return {'format': FORMAT, 'transitions': {}}


def write(cfg, record):
    from .client_snapshot import replace_file
    folder = os.path.join(cfg, 'replay')
    if not os.path.isdir(folder): os.makedirs(folder)
    path = os.path.join(folder, RECORD)
    temp = path + '.tmp'
    with open(temp, 'wb') as stream:
        stream.write(json.dumps(record, sort_keys=True, ensure_ascii=True, separators=(',', ':')).encode('ascii'))
    replace_file(temp, path)


def display_name(group):
    """The mode's words: the client's bonus type name made readable ('FORT_RUSH' -> 'Fort Rush'), else its number."""
    name = next(iter(sorted(group['names'])), None)
    if name: return ' '.join(w.capitalize() for w in str(name).split('_'))
    return 'battle type %s' % group['key']


def check(cfg, replays_root, old_sources, new_sources, stored, library_state, failed=(), missing=(), archived=None,
          pair=None, now=None):
    """The transition's judgement, once: (entry, new) - `entry` the transition's record (None: nothing to judge, or guard
    (4) failed - judged again next start), `new` True when it was judged now (the hangar message's once)."""
    pair = pair or transition(cfg)
    if pair is None: return None, False
    record = read(cfg)
    key = key_of(pair)
    if key in record['transitions']: return record['transitions'][key], False
    verdicts, why = judge(old_sources, new_sources, stored, failed, missing)
    if verdicts is None:
        LOG.info('Game modes: the client change %s is not judged this start (%s)', key, why)
        return None, False
    removed = set(k for k, (v, _) in verdicts.items() if v == 'removed')
    surviving = set()
    for g in stored.values():
        if g['key'] not in removed: surviving.update(g['geometries'])
    entry = {'old': pair[0], 'new': pair[1], 'judged': now or time.time(), 'groups': []}
    for g in sorted(stored.values(), key=lambda g: g['key']):
        v, reason = verdicts[g['key']]
        item = {'key': g['key'], 'name': display_name(g), 'bonusTypes': sorted(g['bonusTypes']), 'names': sorted(g['names']),
                'geometries': sorted(g['geometries']), 'verdict': v, 'why': reason, 'failed': [], 'decided': None}
        if v == 'removed':
            p = plan(cfg, replays_root, g, library_state, surviving, archived)
            item['counts'], item['bytes'], item['own'] = p['counts'], p['bytes'], p['own']
            item['status'] = 'pending' if p['move'] or p['starred'] else 'nothing'
        else:
            item['status'] = 'evidence'
        entry['groups'].append(item)
    record['transitions'][key] = entry
    write(cfg, record)
    told = [g for g in entry['groups'] if g['verdict'] == 'removed']
    LOG.info('Game modes: client change %s judged: %s', key, '; '.join(
        '%s removed (%s), %s' % (g['name'], g['why'], g['status']) for g in told) or 'no mode removed')
    return entry, True


def decide(cfg, pair_key, group_key, action, now=None):
    """The owner's answer for one group of a removed mode: 'keep' (the message and the pages' mark stop for it; the
    Settings block still offers it), 'later' (stays pending, marked), 'move' (status 'moving': the export thread then
    moves the plan) - 'move' also from 'kept' and 'partial', at any later time (the owner 18.12: the clean-up can be
    started by hand from Settings). Nothing moves without it. Returns the group's record or None."""
    record = read(cfg)
    entry = record['transitions'].get(pair_key)
    group = next((g for g in (entry or {}).get('groups') or () if g['key'] == group_key), None)
    if action not in ('keep', 'move', 'later'): raise ValueError('action: %r' % (action,))
    if group is None or group['status'] not in ('pending', 'partial', 'kept'): return group
    if action == 'later' or (action == 'keep' and group['status'] != 'pending'): return group
    group['status'] = 'kept' if action == 'keep' else 'moving'
    group['decided'] = now or time.time()
    write(cfg, record)
    return group


def finish(cfg, pair_key, group_key, moved, failed):
    """The move's outcome: 'done', or 'partial' with the paths that did not move (a retry moves those alone)."""
    record = read(cfg)
    entry = record['transitions'].get(pair_key) or {}
    for group in entry.get('groups') or ():
        if group['key'] != group_key: continue
        group['failed'] = sorted(failed)
        group['moved'] = {'files': moved[0], 'bytes': moved[1]}
        group['status'] = 'partial' if failed else 'done'
        write(cfg, record)
        return group
    return None


def pending(cfg):
    """[{transition, key, name, status, mark, counts, bytes, own, failed, moved, geometries}] the Settings block shows:
    every removed mode whose files are not moved yet - pending, kept (offered by hand, no mark), partly moved, moving -
    and, of the newest judged transition only, the groups moved whole ('done', the block's last word on them); `mark`
    True while the pages' top-line mark asks (pending, partial, moving). `own`: the player's own replay files of the mode
    (listed, never moved)."""
    out = []
    transitions = read(cfg)['transitions']
    newest = max(transitions, key=lambda k: transitions[k].get('judged') or 0) if transitions else None
    for key, entry in sorted(transitions.items()):
        for g in entry.get('groups') or ():
            status = g.get('status')
            if status in ('pending', 'partial', 'moving', 'kept') or (status == 'done' and key == newest):
                item = dict((k, g.get(k)) for k in ('key', 'name', 'status', 'counts', 'bytes', 'own', 'failed', 'moved',
                                                    'geometries'))
                item.update(transition=key, client=entry.get('new'), mark=status not in ('kept', 'done'))
                out.append(item)
    return out


def message(entry):
    """The hangar message of a freshly judged transition, or None (no removed group with something to move, or
    HANGAR_MESSAGE off)."""
    if not HANGAR_MESSAGE or not entry: return None
    groups = [g for g in entry['groups'] if g.get('status') == 'pending']
    if not groups: return None
    size = sum(sum((g.get('bytes') or {}).values()) for g in groups) / 1e6
    return (u'Bullba Hits: the game update removed %s. Its replays and battle data (%.0f MB) can go to the recycle '
            u'folder \u2014 Bullba Replays > Settings.' % (', '.join(g['name'] for g in groups), size))


# ---------------------------------------------------------------- the move (the export thread slices it)
def move_steps(cfg, replays_root, library, files, include_kept=False):
    """Moves a confirmed plan's paths to CFG/recycle/ one at a time - a replay through the library (its manifest and the
    catalogue's notes, Library.retire), anything else under CFG (battle files, prepared maps) by battle_store.recycle.
    A generator yielding (path, bytes or None when it did not move); the caller collects the outcome (finish)."""
    root = os.path.normcase(os.path.abspath(replays_root))
    for path in files:
        if os.path.normcase(os.path.abspath(path)).startswith(root + os.sep):
            rel = os.path.relpath(path, replays_root).replace(os.sep, '/')
            moved, failed = library.retire([rel], include_kept=include_kept)
            yield path, (moved[0][1] if moved else None)
            continue
        try:
            yield path, battle_store.recycle(cfg, path)
        except Exception:
            LOG.warning('Game modes: %s not moved to recycle', path, exc_info=True)
            yield path, None
