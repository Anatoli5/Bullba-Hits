# -*- coding: utf-8 -*-
"""Bullba Replays' two replay folders in the game (21.12.2026, BACKLOG 209): the game's replays/ and ONE other folder.

The choice is ONE for the desktop program and the game: the program's own file %LOCALAPPDATA%\\Bullba Hits\\replays-folder.txt
(shell/BullbaShell.cs ReplayFolders, its owner and the only place a folder is chosen - the system's folder window, a
replay dropped on the icon or the window). Two lines, UTF-8:

    use=game|other       which folder the list shows
    other=<path>         the other folder ('' when none was chosen)

The mod READS it (the page never sends a path: the mod lists and reads only the game's folder and the folder named
here) and writes back only the `use=` line, when the player switches the list in the game (set_use) - the other folder
stays the program's. Python 2.7 and 3.

    state(path)       {use, path, name, missing}: what the page's menu shows (use 'other' only with a folder that is there)
    set_use(use, path) the `use=` line written, `other=` kept as it is; the new state
"""
from __future__ import absolute_import
import io
import logging
import os
import sys

LOG = logging.getLogger('local.armor_inspector')
NAME = u'replays-folder.txt'
HOME = u'Bullba Hits'


def text(value):
    """A unicode string of an environment value or path (Python 2 gives bytes in the file system's code page)."""
    if value is None: return None
    if isinstance(value, bytes): return value.decode(sys.getfilesystemencoding() or 'mbcs', 'replace')
    return value


def path_of(base=None):
    """The program's file (base: %LOCALAPPDATA%), None when the environment names no such folder."""
    base = text(base if base is not None else os.environ.get('LOCALAPPDATA'))
    return os.path.join(base, HOME, NAME) if base else None


def read(path):
    """{'use': 'game'|'other', 'other': unicode path or None} as the file says; the defaults when it is absent or unreadable."""
    out = {'use': 'game', 'other': None}
    if not path: return out
    try:
        with io.open(path, 'rb') as handle: data = handle.read()
    except (IOError, OSError):
        return out
    for line in data.decode('utf-8-sig', 'replace').splitlines():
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


def set_use(use, path):
    """The player switched the list in the game: the `use=` line written, the other folder kept; the new state. Nothing
    written without a remembered folder to switch to (the program's file is not made by the game)."""
    use = 'other' if use == 'other' else 'game'
    got = read(path)
    if not path or (use == 'other' and not got['other']): return state(path)
    if got['use'] != use:
        body = (u'use=%s\r\nother=%s\r\n' % (use, got['other'] or u'')).encode('utf-8')
        try:
            with io.open(path + u'.tmp', 'wb') as handle: handle.write(body)
            if os.path.exists(path): os.remove(path)
            os.rename(path + u'.tmp', path)
        except (IOError, OSError):
            LOG.warning('Replay folders: the choice was not written to %s', path, exc_info=True)
    return state(path)
