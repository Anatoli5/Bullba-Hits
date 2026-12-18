# -*- coding: utf-8 -*-
"""A battle's files follow its replay (BACKLOG 140; the user 25.11 and 17.12: "apart from the hit statistics, the old
battles are not needed"). The replay limit (replay_library) keeps the replays of the last N battles; every other file the
mod keeps per battle goes with the battle's replay: when the limit has removed it, or the battle never had one and is
older than the oldest replay under the limit (the recorder's battles from before replays, a battle whose replay the player
deleted). A battle goes only once the hit archive holds it (hit_archive.Archive.has: its module-location statistics are
kept for good); a battle whose replay is kept forever (the star), one inside the limit, one the archive lacks, and one
still in work stay.

"Goes" means moved into CFG/recycle/ under its path inside CFG (recycle): the project never deletes irrecoverably; the
user empties recycle/ himself. The export thread moves them a few battles a slice (Exporter.run_battle_files_job).

One code for the client's Python 2.7 and CPython 3. Pure helpers here; the exporter owns when and its in-memory lists.
"""
from __future__ import absolute_import
import os
import re
import shutil

RECYCLE = 'recycle'             # CFG/recycle/: what the mod removed, under its path inside CFG
# A battle id of Bullba Hits: '<arena>-<session>' (the recorder's and the replay's) or a replay file's 'f-<16 hex>'.
BATTLE = re.compile(r'^(?:\d+-[a-zA-Z0-9_]+|f-[0-9a-f]{16})\Z')
# Every per-battle file, as a path under CFG with {} for the battle id (docs/map/mod.md «On disk»). The raw replay copy
# (battles/<id>.wotstream) is transient: a battle that has one is in work and never moved.
FILES = (
    ('battles', '{}.jsonl'),                    # the in-battle recorder's raw record
    ('battles', '{}.jsonl.recovery.json'),      # legacy 0.2.0
    ('battles', '{}.wotstream'),                # the raw replay copy (transient)
    ('data', 'battles', '{}.js'),               # the battle published for Hits
    ('replay', '{}.records.z'),                 # the replay's decoded records (republishes from them)
    ('replay', '{}.stream.z'),                  # an older battle's kept stream
    ('data', 'playback', '{}.js'),              # the 3D replay player's battle file
    ('data', 'playback', '{}.src.js'),          # its source handed to the page
    ('data', 'playback', 'aim-{}.js'),          # its other vehicles' aim
    ('data', 'playback', 'variants-{}.js'),     # its vehicle listing
)
FIT_BEFORE, FIT_AFTER = 120.0, 4 * 3600.0     # replay_library: a file's time that can be a battle's


def battle_files(cfg, name, every=False):
    """The battle's files under `cfg` that exist (every=True: all of FILES, existing or not)."""
    paths = [os.path.join(cfg, *[part.format(name) for part in parts]) for parts in FILES]
    return paths if every else [p for p in paths if os.path.isfile(p)]


def battle_names(cfg):
    """Every battle id some per-battle file names (a battle whose files were half moved included)."""
    names = set()
    for parts in FILES:
        folder = os.path.join(cfg, *parts[:-1])
        head, tail = parts[-1].split('{}')
        try: entries = os.listdir(folder)
        except OSError: continue
        for entry in entries:
            if entry.startswith(head) and entry.endswith(tail) and len(entry) > len(head) + len(tail):
                name = entry[len(head):len(entry) - len(tail)]
                if BATTLE.match(name): names.add(name)
    return names


def size_of(path):
    if os.path.isfile(path): return os.path.getsize(path)
    total = 0
    for root, _, files in os.walk(path):
        for name in files:
            try: total += os.path.getsize(os.path.join(root, name))
            except OSError: pass
    return total


def recycle(cfg, path, base=None, under=None):
    """The file or folder at `path` (inside `cfg`) moved into cfg/recycle/ under its path inside cfg; an earlier one of
    the same name there is kept (the new one gets '.2', '.3' ...). Returns its bytes; 0 when there was nothing. Raises
    OSError when it could not be moved (it then stays where it was).
    A path outside CFG (18.12: a replay of the game's replays/ folder, mode_retirement): `base` the folder it is inside,
    `under` the folder of recycle/ it goes to under its path inside `base` (replays/x.wotreplay ->
    CFG/recycle/game-replays/x.wotreplay)."""
    if not os.path.exists(path): return 0
    inside = cfg if base is None else base
    rel = os.path.relpath(os.path.abspath(path), os.path.abspath(inside))
    if rel.startswith('..') or os.path.isabs(rel) or (base is None and rel.split(os.sep)[0] == RECYCLE):
        raise ValueError('not a path inside %s: %s' % ('CFG' if base is None else base, path))
    if base is not None and not under: raise ValueError('a path outside CFG needs its recycle folder (under)')
    size = size_of(path)
    target = base = os.path.join(cfg, RECYCLE, *([under, rel] if under else [rel]))
    n = 1
    while os.path.exists(target):
        n += 1
        target = '%s.%d' % (base, n)
    if not os.path.isdir(os.path.dirname(target)): os.makedirs(os.path.dirname(target))
    try: os.rename(path, target)
    except OSError: shutil.move(path, target)
    return size


def has_replay(name, started, holdings):
    """The battle has a replay file in the game's replays/: the limit's manifest ties one to it (rolling, kept, the
    game's), the replay files' scan knows one of its arena (or, for a file's battle, that file), or a file the scan could
    not date by an arena was written in its time (not read here: taken as its own - a battle is never moved on a guess)."""
    if name in holdings['names'] or name in holdings['files']: return True
    arena = name.split('-', 1)[0]
    if arena.isdigit() and arena in holdings['arenas']: return True
    for at in holdings['loose']:
        if started is None or started - FIT_BEFORE <= at <= started + 2 * FIT_AFTER: return True
    return False


def doomed(battles, holdings, archived, busy=(), retired=()):
    """The battles whose files go now, oldest first. `battles` {id: start (epoch seconds) or None}; `holdings` the replay
    limit's (replay_library.Library.holdings); `archived(id)` True when the hit archive holds the battle; `busy` ids in
    work. Nothing while the limit is not active (off, the game keeping all replays, an unreadable manifest) - except
    the battles of a game mode the owner confirmed to retire (18.12, mode_retirement): `retired` ids, and battles whose
    replay went that way (holdings 'retired', the manifest's removed with why 'mode'), go whatever the limit's mode,
    still only once archived, not busy and without a replay left."""
    retired = set(retired) | set(holdings.get('retired') or ())
    active = holdings.get('active')
    if not active and not retired: return []
    oldest = holdings.get('oldest')
    out = []
    for name, started in battles.items():
        if name in busy or not archived(name) or has_replay(name, started, holdings): continue
        if name in retired or (active and (name in holdings['removed']
                                           or (oldest is not None and started is not None and started < oldest))):
            out.append((started or 0, name))
    return [name for _, name in sorted(out)]
