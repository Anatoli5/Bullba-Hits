# -*- coding: utf-8 -*-
"""A page opened outside the game, when the game's own browser cannot show it (the user, 23.12.2026).

Two cases. The client's browser refuses local pages (a client without a modpack: the page's load ends with code 418 about
20 ms after the open and the window stays on its loading screen for ever, seen 22.12): presentation tells refused(), the
window is closed and the player is asked. Or the page loads but has no WebGL: the page itself offers a button
('openOutside', web/host.js no3d).
Where it opens: the installed program (app/BullbaHits.exe beside the pages, shell/BullbaShell.cs: 'hits' or 'replays'; a
second start uses the window that is open), else the page's file in the system's own browser. What Hits is to show (the
vehicle whose menu was used, a battle) goes through a file, ask(): neither the program nor a file opened in the browser
takes an address with it, and so an open page hears of it too."""
from __future__ import absolute_import
import logging
import os
import time

LOG = logging.getLogger('local.armor_inspector')
# The load status with which the client's browser refuses an address it does not allow.
REFUSED = 418
PAGES = {'hits': ('Bullba Hits', 'Viewer.html'), 'replays': ('Bullba Replays', 'Replays.html')}
# refused: the browser refused a page, true until the client restarts (its browser does not change while it runs);
# agreed: the player said yes once this session, later opens go outside unasked; asking: the question is on screen.
_state = {'refused': False, 'agreed': False, 'asking': False}


def refused(status=None):
    """Whether the game's browser refuses our pages; `status` - a failed load's code, to be remembered."""
    if status == REFUSED: _state['refused'] = True
    return _state['refused']


def home(path):
    """The folder of the pages and the program, from either page's file (Viewer.html, web/playback.html)."""
    folder = os.path.dirname(os.path.abspath(path))
    return os.path.dirname(folder) if os.path.basename(folder).lower() == 'web' else folder


def program(path):
    """The installed program's file, None when it is not installed."""
    exe = os.path.join(home(path), 'app', 'BullbaHits.exe')
    return exe if os.path.isfile(exe) else None


def ask(path, state):
    """CFG/data/open.js: what Hits outside the game is to show, in its own address words ('vehicle=..', 'battle=..&at=..').
    The page takes it once and only while it is fresh (web/shot-route.js asked)."""
    try:
        from .exporter import write_data
        write_data(os.path.join(home(path), 'data', 'open.js'), 'open', {'at': int(time.time() * 1000), 'state': state})
    except Exception:
        LOG.exception('What the page is to show could not be written; it opens as its shortcut does')


def start(path, page, state=''):
    """The page opened outside: the program, else (none, or it did not start) the system's browser. True when one was
    started; else the player is told and False comes back. `state`: what Hits is to show (ask)."""
    if state and page == 'hits': ask(path, state)
    exe = program(path)
    if exe is not None:
        try:
            import subprocess
            # close_fds: the program must not inherit the game's open files
            subprocess.Popen([exe, page], cwd=os.path.dirname(exe), close_fds=True)
            LOG.info('%s opened outside the game: the program', PAGES[page][0])
            return True
        except Exception as error:
            LOG.warning('The Bullba Hits program could not be started (%s: %s); the browser instead', type(error).__name__, error)
    try:
        os.startfile(os.path.join(home(path), PAGES[page][1]))
        LOG.info('%s opened outside the game: the system browser', PAGES[page][0])
        return True
    except Exception as error:
        LOG.warning('%s could not be opened outside the game (%s: %s)', PAGES[page][0], type(error).__name__, error)
    tell(u'%s could not be opened outside the game. Use its desktop shortcut.' % PAGES[page][0])
    return False


def tell(text):
    try:
        from gui import SystemMessages
        SystemMessages.pushMessage(text, type=SystemMessages.SM_TYPE.Error)
    except Exception:
        LOG.exception('Hangar message not shown')


def offer(path, page, state=''):
    """The question with two buttons (the client's own simple dialog); yes opens the page outside. One question at a time;
    after a yes the later opens of this session are not asked again."""
    if _state['agreed']:
        start(path, page, state)
        return
    if _state['asking']: return
    name = PAGES[page][0]
    where = 'the Bullba Hits program' if program(path) is not None else 'your web browser'
    def answered(yes):
        _state['asking'] = False
        LOG.info('%s outside the game: the player said %s', name, 'yes' if yes else 'no')
        if yes and start(path, page, state): _state['agreed'] = True
    try:
        from gui import DialogsInterface
        from gui.Scaleform.daapi.view.dialogs import SimpleDialogMeta, ConfirmDialogButtons
        _state['asking'] = True
        DialogsInterface.showDialog(SimpleDialogMeta(
            title=name, message='The game\'s browser does not open this page. Open it in %s?' % where,
            buttons=ConfirmDialogButtons('Open', 'Cancel')), answered)
    except Exception:
        _state['asking'] = False
        LOG.exception('The question about opening outside the game could not be shown')
        tell(u'%s: the game\'s browser does not open this page. Use the desktop shortcut.' % name)
