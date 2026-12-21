# -*- coding: utf-8 -*-
"""The replay viewer's list of replay files (19.11.2026, the user's 'want a replay - go to replays'): every .wotreplay in
the game's replays/ folder (and in replays/bullba_hits/, the keep folder of the replay limit's old layout, if a machine
still has one), by its plain first JSON block - whoever recorded it, whether Bullba Hits has a record of the battle or
not. The cache also keeps each file's arena id from its results block (results_arena; None for a one-block file): the
replay limit finds a battle's file by it (replay_library.Library.find).

    Scan(folder, replays, library).steps()   the export thread's job (Exporter.run_replay_files_job), one file a step:
                                             headers read once per (name, size, mtime) - the rest from CFG/replay/files.json;
                                             changes=: only the names the replay limit touched (after a battle, the
                                             viewer closed), no listing; a rename keeps its entry unread
    entry_of(path, ...)                    one file's entry (None and a log line for a file that is not a replay)
    file_id(block, size)                     the entry's id, from the file's own content (see below)

The id ('f-' + 16 hex) is the hash of the header's own fields - dateTime, playerName, playerID, mapName, gameplayID - and
the file's size as a tie-breaker (coordinator 19.11): never the path or the name, which the replay limit's rename, "keep
forever" and the player's own renames and copies change - so the same battle stays one entry and its battle built in the
page's IndexedDB (keyed by this id) is found again. Two files of one id are one battle listed once: the kept copy first,
then the newest file. A Hits battle id is digits-hex: no clash with 'f-'.
A file the replay limit's manifest (replay_library: battles {id: file}) ties to a battle Bullba Hits recorded - or whose
results block names the arena of such a battle - is listed with that battle's id in `battle`: the page opens it under
that id (its record, roster and part boxes). `kept`: kept forever (the limit's mark removed, or the old keep folder);
`mark`: the name carries the limit's mark (bh_).

data/replay-files.js: ArmorInspectorData.receive(["replayFiles", {format, client, scanned, files: [entry...] newest first,
broken: [name...]}]); entry {id, file (relative to replays/), kept, size, mtime, when ('YYYY-MM-DD HH:MM:SS' from the
header's 'dd.mm.yyyy hh:mm:ss'), map, mapTitle, gameplay, battleType, player, vehicle (type 'nation:name'), client,
vehicles (the header's count), battle (Hits id or absent), special ({name, bonusType, gameplay} of a special battle
mode - special_mode, BACKLOG 112 - or absent), results (results_of: the results block's raw outcome, absent for a
one-block file)}. The header's per-vehicle rows (roster) are kept in the cache
only; the playback job reads them for the battle file (roster_of). Python 2.7 and 3.

The OTHER folder (21.12.2026, BACKLOG 209; replay_folders: the one the Bullba Hits program remembers): Scan(..., aside=True)
lists that folder alone - no keep folder, no replay limit, no ties to Hits battles, never `kept` or `mark` - with its own
cache CFG/replay/files-other.json (it names the folder it was made for: another folder starts empty) and its own data
file data/replay-files-other.js (key replayFilesOther: the same list with `aside` true, each entry `aside`, and
`source` - replay_folders.state). Its files are only read. other_file(CFG, id) finds one of them for the playback job.
"""
from __future__ import absolute_import
import hashlib
import json
import logging
import os
import re
import struct

from .replay_library import first_block, marked, EXT, KEPT, REPLAY_MAGIC

LOG = logging.getLogger('local.armor_inspector')
FORMAT = 1
DATA_KEY = 'replayFiles'
DATA_FILE = 'replay-files'       # CFG/data/replay-files.js
CACHE = 'files.json'             # CFG/replay/files.json
CACHE_OTHER = 'files-other.json' # CFG/replay/files-other.json (the other folder's; names its folder)
DATA_KEY_OTHER = 'replayFilesOther'
DATA_FILE_OTHER = 'replay-files-other'   # CFG/data/replay-files-other.js
CACHE_FORMAT = 3                 # 2 (20.11): each entry's 'arena' from its results block; 3 (23.11): 'results'
PREFIX = 'f-'
SKIP = ('temp.wotreplay',)       # the game's growing in-battle file
WHEN = re.compile(r'(\d{1,2})\.(\d{1,2})\.(\d{4}) (\d{1,2}):(\d{2})(?::(\d{2}))?')


# --- special battle modes (BACKLOG 112, 20.11.2026): the replay viewer marks them in its battle list and warns on opening -
# The viewer draws a battle on the map's standard picture (its bases and spawns for the gameplay, ordinary vehicles); a
# mode with its own maps, rules or vehicles may not look as drawn. The battle type is the authority (the replay header's
# 'battleType' = arena bonus type, the live record's mode.bonusType - outputs/vehicle-classes-modes-2026-09-21.md 1.2;
# measured: the fixture replays carry 1, 14 and 47 there), the gameplay a second test (Grand Battle is a random-range
# type on 30x30 maps, an event map may carry plain 'ctf' under its own type). Standard: the random-like types below
# AND a standard gameplay; a field that is absent decides nothing; both absent: not marked (unknown).
# The owner, 20.11.2026: tournaments and clan battles are played on the same standard maps - not special; Onslaught is
# not treated as special either (its 'comp7' gameplay is a standard one here).
STANDARD_BONUS = {1: 'Random battle', 2: 'Training room', 4: 'Tournament', 5: 'Clan battle', 7: 'Team battle',
                  13: 'Global Map', 14: 'Tournament', 15: 'Clan tournament', 20: 'Stronghold', 21: 'Stronghold',
                  22: 'Ranked battle', 31: 'Tournament', 37: 'Mapbox', 43: 'Onslaught', 44: 'Winback',
                  46: 'Random battle', 47: 'Onslaught tournament', 48: 'Onslaught training', 49: 'Onslaught Light'}
STANDARD_GAMEPLAY = ('ctf', 'domination', 'assault', 'comp7')
# names of the special types this client knows (2.4.1.1 constants, the report above); another type is named by its id
SPECIAL_NAMES = {24: 'Grand Battle', 25: 'Grand Battle training', 27: 'Frontline', 28: 'Frontline training',
                 29: 'Steel Hunter', 30: 'Steel Hunter', 34: 'Steel Hunter tournament', 35: 'Steel Hunter tournament',
                 100: 'Story mode', 104: 'Story mode'}
GAMEPLAY_NAMES = {'ctf30x30': 'Grand Battle', 'domination30x30': 'Grand Battle', 'epic': 'Frontline', 'maps_training': 'Maps training', 'bootcamp': 'Boot camp'}


def special_mode(bonus_type, gameplay):
    """None for a standard battle (or one whose mode is unknown), else {name, bonusType, gameplay} - the mark's words."""
    try: bonus = None if bonus_type is None or bonus_type == '' else int(bonus_type)
    except (TypeError, ValueError): bonus = None
    gameplay = text(gameplay) if gameplay else None
    odd_bonus = bonus is not None and bonus not in STANDARD_BONUS
    odd_gameplay = gameplay is not None and gameplay not in STANDARD_GAMEPLAY
    if not odd_bonus and not odd_gameplay: return None
    name = SPECIAL_NAMES.get(bonus) or GAMEPLAY_NAMES.get(gameplay) or (
        'battle type %d' % bonus if odd_bonus else 'gameplay %s' % gameplay)
    return {'name': name, 'bonusType': bonus, 'gameplay': gameplay}


def summary_mode(mode):
    """The mode fields of a Hits battle's index row (22.11, NOTEBOOK Y15): its battleType and gameplay whenever the record
    names them - an ordinary battle too, so the replay viewer classifies it from the index alone (web/replay-mode.js
    evidence: a battleType decides) - and 'special' for a special one. {} when the record names neither.
    With a battleType also what the removed game modes' judgement groups by (brief 2026-12-18 section 5,
    mode_retirement.groups): the map's geometry and the client's names of the type - its bonusTypeName and guiLabel,
    which only a live record carries."""
    mode = mode if isinstance(mode, dict) else {}
    out = {}
    try: bonus = None if mode.get('bonusType') is None or mode.get('bonusType') == '' else int(mode.get('bonusType'))
    except (TypeError, ValueError): bonus = None
    gameplay = mode.get('gameplayName')
    if bonus is not None:
        out['battleType'] = bonus
        for key, name in (('geometry', 'geometryName'), ('bonusTypeName', 'bonusTypeName'), ('guiLabel', 'guiLabel')):
            if mode.get(name): out[key] = text(mode[name])
    if gameplay: out['gameplay'] = text(gameplay)
    special = special_mode(bonus, gameplay)
    if special: out['special'] = special
    return out


def text(value):
    try: return value if isinstance(value, type(u'')) else str(value).decode('utf-8', 'replace')
    except AttributeError: return str(value)


def file_id(block, size):
    """'f-' + 16 hex of the header's own fields and the file size (module doc)."""
    key = u'|'.join(text(block.get(k) if block.get(k) is not None else u'') for k in
                    ('dateTime', 'playerName', 'playerID', 'mapName', 'gameplayID')) + u'|%d' % int(size)
    return PREFIX + hashlib.sha1(key.encode('utf-8')).hexdigest()[:16]


def when_of(block):
    found = WHEN.match(str(block.get('dateTime') or ''))
    if not found: return None
    d, m, y, hh, mm, ss = found.groups()
    return '%s-%02d-%02d %02d:%s:%02d' % (y, int(m), int(d), int(hh), mm, int(ss or 0))


def roster_of(block):
    """[{id, type, team, maxHealth, player}] of the header's vehicles (the battle file's roster shape)."""
    out = []
    vehicles = block.get('vehicles') if isinstance(block.get('vehicles'), dict) else {}
    for key, row in sorted(vehicles.items()):
        if isinstance(row, list): row = row[0] if row and isinstance(row[0], dict) else {}
        if not isinstance(row, dict): continue
        try: vid = int(key)
        except (TypeError, ValueError): continue
        out.append({'id': vid, 'type': row.get('vehicleType'), 'team': row.get('team'), 'maxHealth': row.get('maxHealth'),
                    'player': row.get('fakeName') or row.get('name')})
    return out


def own_vehicle(block):
    """(vehicle id, type) of the recording player from the header (its vehicles' row named playerName), else (None, None)."""
    name = block.get('playerName')
    for row in roster_of(block):
        if name and row.get('player') == name: return row['id'], row.get('type')
    return None, None


def results_block(path, strict=False):
    """The .wotreplay's second JSON block (the battle's results the game appends at the end; a file written without
    them, e.g. replay_last_battle of a battle left early, has one block): its first part (a dict), or None. strict: a
    file that cannot be read now (in use, no access) raises its IOError / OSError instead (entry_of, 18.12: no entry
    without results is kept of it as final)."""
    try:
        with open(path, 'rb') as handle:
            magic, count = struct.unpack('<II', handle.read(8))
            if magic != REPLAY_MAGIC or count < 2: return None
            size, = struct.unpack('<I', handle.read(4))
            handle.seek(size, 1)
            size, = struct.unpack('<I', handle.read(4))
            if size > (16 << 20): return None
            value = json.loads(handle.read(size).decode('utf-8'))
        return value[0] if isinstance(value, list) and value and isinstance(value[0], dict) else None
    except (IOError, OSError):
        if strict: raise
        return None
    except (ValueError, TypeError, struct.error):
        return None


def results_arena(path, block=None):
    """The arena id of the results block (results_block): a string, or None."""
    block = results_block(path) if block is None else block
    try:
        arena = block.get('arenaUniqueID') if isinstance(block, dict) else None
        return str(int(arena)) if arena is not None else None
    except (TypeError, ValueError):
        return None


def results_of(block):
    """The battle's outcome as the results block records it, raw (23.11; the page's BullbaReplayMode.summary derives the
    result, format and place): {winnerTeam, team (the recording player's), place (brPosInBattle of a place-based mode),
    damageDealt, kills, guiType, teams {team: players}} - players counted from its 'players' (the header lists only the
    own team in Onslaught, the results' vehicles hold Steel Hunter's bots). A field the block lacks is absent; None for
    no block."""
    if not isinstance(block, dict): return None
    common = block.get('common') if isinstance(block.get('common'), dict) else {}
    out = {}
    for key in ('winnerTeam', 'guiType'):
        if isinstance(common.get(key), int): out[key] = common[key]
    personal = block.get('personal') if isinstance(block.get('personal'), dict) else {}
    for row in personal.values():
        if isinstance(row, dict) and 'damageDealt' in row:
            for key, name in (('team', 'team'), ('brPosInBattle', 'place'), ('damageDealt', 'damageDealt'), ('kills', 'kills')):
                if isinstance(row.get(key), int) and not isinstance(row.get(key), bool): out[name] = row[key]
            break
    teams = {}
    players = block.get('players') if isinstance(block.get('players'), dict) else {}
    for row in players.values():
        team = row.get('team') if isinstance(row, dict) else None
        if isinstance(team, int): teams[str(team)] = teams.get(str(team), 0) + 1
    if teams: out['teams'] = teams
    return out


UNREADABLE = 'unreadable: '      # a reason that is no fact about the file (open failed): never cached, read again


def entry_of(path, rel, size, mtime):
    """One file's entry and its roster, or (None, reason) when it is no readable replay. A file that cannot be opened now
    (in use, no access) gives a reason starting with UNREADABLE: the scan keeps no verdict of it (18.12, BACKLOG 189)."""
    block = first_block(path)
    if not block:
        try:
            with open(path, 'rb'): pass
        except (IOError, OSError) as error:
            return None, UNREADABLE + str(error)
        return None, 'no readable first JSON block'
    if not block.get('mapName'): return None, 'the header names no map'
    vid, vtype = own_vehicle(block)
    try:
        results = results_block(path, strict=True)
    except (IOError, OSError) as error:
        return None, UNREADABLE + str(error)
    entry = {'id': file_id(block, size), 'file': rel, 'kept': rel.split('/')[0] == KEPT, 'size': size, 'mtime': mtime,
             'arena': results_arena(path, results) if results is not None else None,
             'when': when_of(block), 'map': block.get('mapName'), 'mapTitle': block.get('mapDisplayName'),
             'gameplay': block.get('gameplayID'), 'battleType': block.get('battleType'), 'player': block.get('playerName'),
             'vehicle': vtype or (str(block.get('playerVehicle') or '').replace('-', ':', 1) or None),
             'playerVehicleId': vid, 'client': block.get('clientVersionFromXml') or block.get('clientVersionFromExe'),
             'vehicles': len(roster_of(block)), 'dateTime': block.get('dateTime')}
    if results is not None: entry['results'] = results_of(results)
    return entry, roster_of(block)


def listing(replays, aside=False):
    """[(relative name, absolute path, size, mtime)] of the replay files: replays/*.wotreplay and replays/bullba_hits/*.
    Raises OSError when replays/ itself cannot be listed: a failed listing is not an empty folder (the caller keeps its
    last good list); the old keep folder is optional."""
    out = []
    for sub in (('',) if aside else ('', KEPT)):   # the other folder: its own files alone
        folder = os.path.join(replays, sub) if sub else replays
        try: names = os.listdir(folder)
        except OSError:
            if not sub: raise
            continue
        for name in names:
            if not name.lower().endswith(EXT) or (not sub and name.lower() in SKIP): continue
            path = os.path.join(folder, name)
            try:
                st = os.stat(path)
                if not os.path.isfile(path): continue
            except OSError:
                continue
            out.append(((sub + '/' + name) if sub else name, path, int(st.st_size), int(st.st_mtime)))
    return out


def stat_of(replays, rel):
    """(absolute path, size, mtime) of one listed name, None when it is no file there (listing's rules)."""
    name = rel.split('/')[-1]
    if not name.lower().endswith(EXT) or ('/' not in rel and name.lower() in SKIP): return None
    path = os.path.join(replays, *rel.split('/'))
    try:
        st = os.stat(path)
        if not os.path.isfile(path): return None
    except OSError:
        return None
    return path, int(st.st_size), int(st.st_mtime)


def renamed_from(size, mtime, gone):
    """The cached item of a file that left under another name with this size and time (a rename: the keep star, the
    player's own) - its entry carried over without reading the file; None when no single one matches."""
    found = [rel for rel, old in gone.items() if old.get('entry') and old.get('size') == size and old.get('mtime') == mtime]
    return found[0] if len(found) == 1 else None


def cache_path(folder, aside=False):
    return os.path.join(folder, 'replay', CACHE_OTHER if aside else CACHE)


def read_cache(folder, aside=False, replays=None):
    """The cached files; the other folder's cache only when it was made for `replays` (None: whichever it names)."""
    try:
        with open(cache_path(folder, aside), 'rb') as handle: value = json.loads(handle.read().decode('utf-8'))
        if isinstance(value, dict) and value.get('format') == CACHE_FORMAT and isinstance(value.get('files'), dict):
            if aside and replays is not None and value.get('folder') != replays: return {}
            return value['files']
    except (IOError, OSError, ValueError):
        pass
    return {}


def write_cache(folder, files, aside=False, replays=None):
    path = cache_path(folder, aside)
    value = {'format': CACHE_FORMAT, 'files': files}
    if aside: value['folder'] = replays
    try:
        if not os.path.isdir(os.path.dirname(path)): os.makedirs(os.path.dirname(path))
        with open(path + '.tmp', 'wb') as handle:
            handle.write(json.dumps(value, sort_keys=True).encode('utf-8'))
        if os.path.exists(path): os.remove(path)
        os.rename(path + '.tmp', path)
    except (IOError, OSError):
        LOG.warning('Replay files: the header cache was not written to %s', path, exc_info=True)


def find(folder, file_id_):
    """(absolute path under replays/, cached item {entry, roster}) of a listed file, None when the last scan did not see it.
    `folder` is CFG; the path is rebuilt from the game's replays folder the cache was made for."""
    for rel, item in read_cache(folder).items():
        entry = (item or {}).get('entry') or {}
        if entry.get('id') == file_id_: return rel, item
    return None


def other_file(folder, file_id_):
    """(absolute path, cached item {entry, roster}) of a file of the OTHER folder's last scan (its cache names the
    folder), None when it did not see it."""
    try:
        with open(cache_path(folder, True), 'rb') as handle: value = json.loads(handle.read().decode('utf-8'))
    except (IOError, OSError, ValueError):
        return None
    replays = value.get('folder') if isinstance(value, dict) else None
    if not replays or value.get('format') != CACHE_FORMAT: return None
    for rel, item in (value.get('files') or {}).items():
        entry = (item or {}).get('entry') or {}
        if entry.get('id') == file_id_: return os.path.join(replays, *rel.split('/')), item
    return None


def aside_value(client, source, files=None, broken=None):
    """The other folder's published list (also with no folder: the menu's word on it, `source`)."""
    return {'format': FORMAT, 'client': client, 'files': files or [], 'broken': broken or [], 'aside': True,
            'source': source}


class Scan(object):
    """One pass over the replay files (module doc): steps() yields after each header read; `value` is the published view,
    `read` / `cached` / `renamed` / `broken` its counts. `library`: the replay limit (bh_ files tied to Hits battles), may
    be None. `changes` (18.12, BACKLOG 189): the names in replays/ the replay limit added, removed or renamed
    (replay_library.take_changes) - only those are looked at, the rest of the cache is the list as it is, no folder
    listing; None (or no cache yet): the whole folder listed. A file whose name changed but whose size and time did not
    keeps its entry unread (renamed_from); a file that cannot be opened now is listed nowhere and cached never (read
    again next time); a folder that cannot be listed keeps the last cache and list (`failed`)."""

    def __init__(self, folder, replays, library=None, client=None, changes=None, aside=False):
        self.folder, self.replays, self.library, self.client = folder, replays, library, client
        self.aside = aside   # the other folder (module doc): only read, no limit, no ties
        if aside: self.library = None
        self.changes = changes
        self.read = self.cached = self.renamed = 0
        self.broken = []
        self.failed = None
        self.value = None
        self.name = 'files'

    def battles_of(self):
        """({file basename (lower case): Hits battle id}, {basename kept forever}) of the replay limit's battles that Bullba
        Hits has a record of (its manifest: the limit's files, kept ones, the game's files tied under `all`)."""
        out, kept = {}, set()
        if self.library is None or self.aside: return out, kept
        try: battles = self.library.read().get('battles') or {}
        except Exception: return out, kept
        for battle, item in battles.items():
            name = os.path.basename(str((item or {}).get('file') or '')).lower()
            if not name: continue
            if (item or {}).get('state') == 'kept': kept.add(name)
            if os.path.isfile(os.path.join(self.folder, 'battles', battle + '.jsonl')): out[name] = battle
        return out, kept

    def arenas(self):
        """{arena id: Hits battle id} of the battles Bullba Hits has a record of (battles/<arena>-<session>.jsonl)."""
        out = {}
        if self.aside: return out
        try: names = os.listdir(os.path.join(self.folder, 'battles'))
        except OSError: return out
        for name in sorted(names):
            if name.endswith('.jsonl'):
                battle = name[:-len('.jsonl')]
                arena = battle.split('-', 1)[0]
                if arena.isdigit(): out[arena] = battle
        return out

    def found(self, old):
        """[(rel, path, size, mtime)] to compare with the cache `old`: the changed names only, or the whole listing."""
        if self.changes is not None and old:
            out = []
            for rel in sorted(set(self.changes)):
                got = stat_of(self.replays, rel)
                if got is not None: out.append((rel,) + got)
            return out, set(self.changes)
        return listing(self.replays, self.aside), None

    def steps(self):
        old = read_cache(self.folder, self.aside, self.replays)
        try: found, only = self.found(old)
        except OSError as error:
            # not an empty folder: the last list stays as it is (nothing written)
            self.failed = str(error)
            LOG.warning('Replay files: the replays folder %s could not be listed (%s); the last list is kept', self.replays, error)
            found, only = None, None
        if found is None: files = dict(old)
        else:
            # an incremental pass keeps every cached name it was not told about
            files = dict((rel, item) for rel, item in old.items() if only is not None and rel not in only)
            here = set(rel for rel, _, _, _ in found)
            gone = dict((rel, item) for rel, item in old.items() if rel not in here and rel not in files)
            for rel, path, size, mtime in found:
                item = old.get(rel)
                if item and item.get('size') == size and item.get('mtime') == mtime:
                    files[rel] = item
                    self.cached += 1
                    continue
                was = renamed_from(size, mtime, gone)
                if was is not None:
                    item = gone.pop(was)
                    files[rel] = dict(item, entry=dict(item['entry'], file=rel))
                    self.renamed += 1
                    continue
                entry, roster = entry_of(path, rel, size, mtime)
                self.read += 1
                if entry is None and roster.startswith(UNREADABLE):
                    LOG.info('Replay files: %s not read now (%s); read again next time', rel, roster)
                elif entry is None:
                    LOG.info('Replay files: %s skipped: %s', rel, roster)
                    files[rel] = {'size': size, 'mtime': mtime, 'broken': roster}
                else:
                    files[rel] = {'size': size, 'mtime': mtime, 'entry': entry, 'roster': roster}
                yield
            if files != old or self.aside: write_cache(self.folder, files, self.aside, self.replays)
        self.broken = sorted(rel for rel, item in files.items() if item.get('broken'))
        self.value = self.view(files)
        yield

    def view(self, files):
        """The published list of the cached files (module doc): ties, kept state, marks, special modes, one entry per id,
        newest first. Reads no replay."""
        tied, kept = self.battles_of()
        arenas = self.arenas()
        chosen = {}
        for rel, item in files.items():
            entry = item.get('entry')
            if not entry: continue
            base = os.path.basename(rel).lower()
            # the other folder: never kept or marked (its names may be any unicode: marked() is for the game's own)
            if self.aside: entry = dict(entry, kept=False, file=rel, mark=False, aside=True)
            else: entry = dict(entry, kept=rel.split('/')[0] == KEPT or base in kept, file=rel, mark=marked(rel))
            entry.pop('arena', None)
            # tied by the limit's manifest, else by the arena id of the file's results block (a file the player renamed)
            if base not in tied and item['entry'].get('arena') in arenas: tied[base] = arenas[item['entry']['arena']]
            # BACKLOG 112: decided at every publish from the cached header fields (no cache format change)
            special = special_mode(entry.get('battleType'), entry.get('gameplay'))
            if special: entry['special'] = special
            else: entry.pop('special', None)
            battle = tied.get(os.path.basename(rel).lower())
            if battle: entry['battle'] = battle
            else: entry.pop('battle', None)
            have = chosen.get(entry['id'])
            if have is None or (entry['kept'], entry['mtime'], rel) > (have['kept'], have['mtime'], have['file']):
                if have is not None and have.get('battle') and not entry.get('battle'): entry['battle'] = have['battle']
                chosen[entry['id']] = entry
            elif entry.get('battle') and not have.get('battle'):
                have['battle'] = entry['battle']
        listed = sorted(chosen.values(), key=lambda e: (e.get('when') or '', e['mtime']), reverse=True)
        value = {'format': FORMAT, 'client': self.client, 'files': listed, 'broken': sorted(self.broken)}
        if self.aside: value['aside'] = True
        return value
