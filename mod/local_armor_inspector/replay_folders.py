# -*- coding: utf-8 -*-
"""Bullba Replays' two replay folders in the game (21.12.2026, BACKLOG 209): the game's replays/ and ONE other folder.

The choice is ONE for the desktop program and the game: the program's own file %LOCALAPPDATA%\\Bullba Hits\\replays-folder.txt
(shell/BullbaShell.cs ReplayFolders, its owner). Two lines, UTF-8:

    use=game|other       which folder the list shows
    other=<path>         the other folder ('' when none was chosen)

In the game the folder is chosen in the page's own folder browser (21.12, after 1.66: the user could not find how to change
it): the page sends a folder's path, the mod answers with the names of its subfolders and how many .wotreplay files each
holds. Kept narrow: names are listed and counted, no file is opened, nothing in a folder is written, renamed or deleted;
local drives' absolute paths only (local_path). Python 2.7 and 3.

    state(path)          {use, path, name, missing}: what the page's menu shows (use 'other' only with a folder that is there)
    set_use(use, path)   the `use=` line changed, `other=` kept; the new state
    choose(folder, path, own)  both lines: this folder, listed; (state, None) or (state, why not in the player's words)
    browse_steps(answer, game) fills the answer to one look into a folder (or, with none named, the usual places)
"""
from __future__ import absolute_import
import io
import logging
import ntpath
import os
import re
import sys

LOG = logging.getLogger('local.armor_inspector')
NAME = u'replays-folder.txt'
HOME = u'Bullba Hits'


def text(value):
    """A unicode string of an environment value or path (Python 2 gives bytes in the file system's code page)."""
    if value is None: return None
    if isinstance(value, bytes): return value.decode(sys.getfilesystemencoding() or 'mbcs', 'replace')
    return value


def registry(root, key, name):
    """One value of the Windows registry, None when absent. Unicode, unlike Python 2's os.environ. Only read."""
    try:
        try: import _winreg as reg
        except ImportError: import winreg as reg
        with reg.OpenKey(getattr(reg, root), key) as handle: return text(reg.QueryValueEx(handle, name)[0])
    except (ImportError, OSError):
        return None


def environment(name):
    """An environment value; one Python 2 could not put in the code page ('?' for a letter) from the registry's copy."""
    value = text(os.environ.get(name))
    if value is None or u'?' in value: value = registry('HKEY_CURRENT_USER', 'Volatile Environment', name) or value
    return value


def path_of(base=None):
    """The program's file (base: %LOCALAPPDATA%), None when the environment names no such folder."""
    base = text(base if base is not None else environment('LOCALAPPDATA'))
    return os.path.join(base, HOME, NAME) if base else None


def read(path):
    """{'use': 'game'|'other', 'other': unicode path or None} as the file says; the defaults when it is absent or unreadable."""
    out = {'use': 'game', 'other': None}
    if not path: return out
    data = None
    for name in (path, path + u'.previous'):   # .previous alone: a write cut between its two renames (exporter.atomic_write)
        try:
            with io.open(name, 'rb') as handle: data = handle.read()
            break
        except (IOError, OSError):
            if os.path.exists(name): break
    if data is None: return out
    for line in data.decode('utf-8-sig', 'replace').split(u'\n'):
        if '=' not in line: continue
        key, value = line.split('=', 1)
        key, value = key.strip(), value.strip()
        if key == 'use': out['use'] = 'other' if value == 'other' else 'game'
        elif key == 'other' and value: out['other'] = value
    return out


def name_of(folder):
    """The folder's own name ('Downloads'); a drive's root: its path (as the program names it)."""
    name = os.path.basename(folder.rstrip(u'\\/'))
    return name or folder


def state(path):
    """What the page's menu shows: {use, path, name, missing}. `use` is 'other' only while that folder is there."""
    got = read(path)
    other = got['other']
    missing = bool(other) and not os.path.isdir(other)
    return {'use': 'other' if got['use'] == 'other' and other and not missing else 'game', 'path': other,
            'name': name_of(other) if other else None, 'missing': missing}


def write(use, other, path):
    """Both lines, as the program writes them. True when written. The one safe writer of the mod's files
    (exporter.atomic_write): the new file whole beside it, the old one set aside, the new one renamed in; the old one comes
    back when that fails, and goes only once the new one stands."""
    from .exporter import atomic_write
    try:
        atomic_write(path, (u'use=%s\r\nother=%s\r\n' % (use, other or u'')).encode('utf-8'))
        return True
    except (IOError, OSError):
        LOG.warning('Replay folders: the choice was not written', exc_info=True)
        return False


def set_use(use, path):
    """The player switched the list in the game: the `use=` line written, the other folder kept; the new state. Nothing
    written without a remembered folder to switch to."""
    use = 'other' if use == 'other' else 'game'
    got = read(path)
    if path and got['use'] != use and (use == 'game' or got['other']): write(use, got['other'], path)
    return state(path)


# ---- the folder browser of the game's window -------------------------------------------------------------------------------
EXT = u'.wotreplay'
SKIP_FILES = (u'temp.wotreplay',)     # the game's growing file, as replay_files.listing
ROWS = 1000                           # subfolders of one folder shown
W_PATH = 'Only a folder on a drive of this computer can be opened here.'
W_GONE = 'This folder is not there any more.'
W_READ = 'Windows does not let this folder be read.'
W_OWN = 'This is the game\'s own replays folder: Game replays lists it already.'
W_SAVE = 'The choice could not be saved.'
# Hidden and system folders. The client's Python has no way to read a file's attributes (no _ctypes, no st_file_attributes),
# so they are known by name: anywhere, at a drive's root, in the user's own folder.
HIDDEN = (u'system volume information', u'appdata', u'config.msi', u'msocache')
HIDDEN_ROOT = (u'windows', u'programdata', u'recovery', u'perflogs', u'boot', u'documents and settings', u'onedrivetemp')
HIDDEN_HOME = (u'application data', u'local settings', u'cookies', u'my documents', u'nethood', u'printhood', u'recent',
               u'sendto', u'start menu', u'templates', u'intelgraphicsprofiles')


def local_path(folder):
    """The folder as a plain absolute path of a drive letter, None for anything else: a network name (\\\\server), a device
    path, a relative one, a mapped network drive (a dead one would hold the thread), a name Windows does not allow."""
    folder = text(folder)
    if not folder or len(folder) > 1000 or not re.match(u'^[A-Za-z]:[\\\\/]', folder): return None
    if re.search(u'[\x00-\x1f<>"|?*:]', folder[2:]): return None
    folder = ntpath.normpath(folder)
    if registry('HKEY_CURRENT_USER', 'Network\\' + str(folder[0].upper()), 'RemotePath'): return None
    return folder[0].upper() + folder[1:]


def drives():
    """The local fixed drives that are there ('C:\\'...), from the registry's list of volumes: a removable drive with no disk
    in it is not touched (Windows may put up its own 'no disk' window over the game)."""
    out = []
    try:
        try: import _winreg as reg
        except ImportError: import winreg as reg
        with reg.OpenKey(reg.HKEY_LOCAL_MACHINE, 'SYSTEM\\MountedDevices') as key:
            for index in range(reg.QueryInfoKey(key)[1]):
                name, value, _ = reg.EnumValue(key, index)
                got = re.match(r'^\\DosDevices\\([A-Z]):$', name)
                if got and value and (len(value) == 12 or bytes(value[:5]) == b'DMIO:'): out.append(got.group(1) + u':\\')
    except (ImportError, OSError):
        pass
    return [d for d in sorted(out) if os.path.isdir(d)]


def places(remembered, game):
    """[(name, path)] where the browser starts: the folder remembered now, the user's Downloads, Desktop and Documents, the
    game's folder, the drives; each once, only those that are there."""
    home = environment('USERPROFILE')
    shell = 'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders'
    found = [(name_of(remembered), remembered)] if remembered else []
    for name, value in ((u'Downloads', '{374DE290-123F-4565-9164-39C4925E467B}'), (u'Desktop', 'Desktop'), (u'Documents', 'Personal')):
        where = registry('HKEY_CURRENT_USER', shell, value)
        if home: where = re.sub(u'(?i)%USERPROFILE%', lambda m: home, where) if where else ntpath.join(home, name)
        found.append((name, where))
    if game: found.append((u'The game\'s folder', text(game)))
    found += [(d, d) for d in drives()]
    out, seen = [], set()
    for name, where in found:
        where = local_path(where)
        if where is None or where.lower() in seen or not os.path.isdir(where): continue
        seen.add(where.lower())
        out.append((name, where))
    return out


def replays_in(folder):
    """How many .wotreplay files the folder holds directly (names only, no file opened); None when it cannot be read."""
    try: names = os.listdir(folder)
    except (OSError, UnicodeError): return None
    return sum(1 for n in names if n.lower().endswith(EXT) and n.lower() not in SKIP_FILES)


def hidden(name, parent):
    low = name.lower()
    if low[:1] in (u'.', u'$') or low in HIDDEN: return True
    if len(parent) <= 3: return low in HIDDEN_ROOT
    return low in HIDDEN_HOME and os.path.isdir(ntpath.join(parent, u'AppData'))


def browse_steps(answer, remembered=None, game=None):
    """One look into `answer['folder']` (None: the usual places), a generator (a step between two folders): fills answer
    {ask, folder, name, parent (None: a drive's root), replays, rows [{name, path, replays}], more, error, done}. A row's
    `replays`: None until counted (`done` tells), -1 for a folder that cannot be read. Yields True once the names are in."""
    answer.update(name=None, parent=None, replays=None, rows=[], more=0, error=None, done=False)
    if not answer.get('folder'):
        answer['folder'] = None
        rows = places(remembered, game)
    else:
        folder = local_path(answer['folder'])
        if folder is None:
            answer.update(error=W_PATH, done=True)
            return
        up = ntpath.dirname(folder)
        answer.update(folder=folder, name=name_of(folder), parent=None if up == folder else up)
        try: names = os.listdir(folder)
        except (OSError, UnicodeError):
            answer.update(error=W_READ if os.path.isdir(folder) else W_GONE, done=True)
            return
        answer['replays'] = sum(1 for n in names if n.lower().endswith(EXT) and n.lower() not in SKIP_FILES)
        rows = []
        for name in sorted(names, key=lambda n: n.lower()):
            if name.lower().endswith(EXT) or hidden(name, folder): continue
            where = ntpath.join(folder, name)
            if os.path.isdir(where): rows.append((name, where))
            yield False
        answer['more'], rows = max(0, len(rows) - ROWS), rows[:ROWS]
    answer['rows'] = [{'name': n, 'path': w, 'replays': None} for n, w in rows]
    yield True
    for row in answer['rows']:
        count = replays_in(row['path'])
        row['replays'] = -1 if count is None else count
        yield False
    answer['done'] = True


def choose(folder, path, own=None):
    """'Use this folder': the other folder and the switch to it written into the program's file; (state, None), or (the state
    as it was, why not). `own`: the game's replays folder, listed already."""
    folder = local_path(folder)
    if folder is None: return state(path), W_PATH
    if own and folder.lower() == ntpath.normpath(text(own)).lower(): return state(path), W_OWN
    if not os.path.isdir(folder): return state(path), W_GONE
    try: os.listdir(folder)
    except (OSError, UnicodeError): return state(path), W_READ
    if not path or not write('other', folder, path): return state(path), W_SAVE
    return state(path), None
