# -*- coding: utf-8 -*-
"""Bullba Replays' window in the game's Gameface interface: A TRIAL (Settings > Load > window by; 23.12.2026, BACKLOG 244).
The old way (presentation.open_in_game, the client's Flash BrowserWindow) stays and is the default; Bullba Hits always opens there.

What the window is, read in the client's bytecode and scripts (2.4.2.2; outputs/gameface-window-study-2026-12-23.md), not seen
in the game - no window of the client or of a mod was found that holds a web page and does not cover the screen:
  view      gui.impl.common.browser.Browser, which makes the browser itself and tells its states by its model. Not BrowserView,
            its child the full-screen trial uses: that one paints the lobby's background over the hangar
  layout    ours, mod/gameface/bullba_hits/BrowserWindow.* (title, close button, the page's picture), known to the client by
            res/gui/gen_resources/bullba_hits.json as R.mods.bullba_hits.views.BrowserWindow; nothing of openwg Gameface in it
  window    gui.impl.pub.WindowImpl(WindowFlags.WINDOW) on the old window's layer, in the default windows area (move, center),
            the main window its parent - as WG's OfferBannerWindow and the settings windows of Bullba Angles and Countdown
  size      the page gets the pixels the old window gives it at the step of Settings; the layout puts its frame round them and
            sizes the view (viewEnv.resizeViewPx). A step changed while it is open is told to the
            layout, which lays itself out anew; the engine sizes the page by the picture's new address (a guess, as in WG's
            layouts when the game's window changes)
  mouse     the engine passes it to the page by the picture's data-browser-id (a guess: no Python of the client does it); buttons
            and keys go through WebBrowser.handleKeyEvent while the browser has the focus, given and taken as the mouse enters
            and leaves. A button held as it leaves keeps the focus until it is up, else the page would never hear it go up. The
            client's own layouts give the focus at once too; ours does not: they cover the screen, here the hangar is beside
  closing   the close button, the full screen that stands, the other page, a queue, a battle, the end of the connection, the mod's end

Any failure, now or within presentation.FULLSCREEN_WAIT: one line naming the step, all of it away, the old window opens; not tried
again until it is chosen again or the game is restarted. `host` is presentation. Everything on the game thread."""
from __future__ import absolute_import
import json
import logging
import numbers
from .hangar_draw import LEAVING

LOG = logging.getLogger('local.armor_inspector')
WHO = 'Bullba Replays window (new view)'
LAYOUT = ('bullba_hits', 'views', 'BrowserWindow')      # R.mods....: gen_resources
COMMANDS = ('onClose', 'onEnter', 'onLeave', 'onSized', 'onPress', 'onMoved', 'onSay')      # the layout's words (BrowserWindow.js)
CLICKS = 5              # lines on where a click landed: the first one, and the first after each move
CLICK_WAIT = 2.0        # s for the page's word on a click
HOLD = 0.05             # s between two looks at a button held outside the window


def layout_id():
    from gui.impl.gen import R
    node = getattr(R, 'mods', None)
    for name in LAYOUT:
        if node is None: break
        node = node.dyn(name)
    res = node() if node is not None else 0
    if not isinstance(res, numbers.Integral) or isinstance(res, bool) or res <= 0: raise RuntimeError('the client does not know our layout')
    return res


_classes = None


def classes():
    """(view class, window class), made once: the client's modules are imported only when the window is first asked for."""
    global _classes
    if _classes is not None: return _classes
    from frameworks.wulf import ViewFlags, WindowFlags, WindowLayer
    from gui.impl.common.browser import Browser, BrowserSettings
    from gui.impl.gen.view_models.common.browser_model import BrowserModel
    from gui.impl.pub import WindowImpl

    class WindowModel(BrowserModel):
        """The client's browser model (7 properties, 4 commands) and ours behind them."""
        def __init__(self): super(WindowModel, self).__init__(properties=8, commands=4 + len(COMMANDS))

        def _initialize(self):
            super(WindowModel, self)._initialize()
            self._addStringProperty('setup', '')
            for name in COMMANDS: setattr(self, name, self._addCommand(name))

        def setSetup(self, value): self._setString(7, value)

    class BullbaNewWindowView(Browser):
        def __init__(self, owner, layout, url, handlers):
            self.owner, self.heard = owner, None
            super(BullbaNewWindowView, self).__init__(
                url=url, settings=BrowserSettings(layoutID=layout, flags=ViewFlags.VIEW, model=WindowModel()), webHandlersMap=handlers,
                preload=True)

        def begin(self, setup):
            """What may fail once the client has made the view and asked for its browser: by now it is known whose it is."""
            self.getViewModel().setSetup(setup)
            self.onBrowserObtained += self.bullba_browser
            if self.browser is not None: self.bullba_browser()

        def bullba_browser(self, *_): self.owner.browser_came(self)

        def _getEvents(self):
            if self.heard is None:      # asked again to stop listening: the same handlers
                model, owner = self.getViewModel(), self.owner
                self.heard = tuple((getattr(model, name), owner.command(self, name)) for name in COMMANDS)
            return tuple(super(BullbaNewWindowView, self)._getEvents()) + self.heard

        def _finalize(self):
            try: super(BullbaNewWindowView, self)._finalize()
            finally: self.owner.gone(self)

    class BullbaNewWindow(WindowImpl):
        def __init__(self, content, parent):
            super(BullbaNewWindow, self).__init__(WindowFlags.WINDOW, content=content, layer=WindowLayer.WINDOW,
                                                  name='BullbaReplaysWindow', parent=parent)

    _classes = (BullbaNewWindowView, BullbaNewWindow)
    return _classes


def main_window():
    from helpers import dependency
    from skeletons.gui.impl import IGuiLoader
    return dependency.instance(IGuiLoader).windowsManager.getMainWindow()


def button_held():
    import BigWorld
    import Keys
    return any(BigWorld.isKeyDown(key) for key in (Keys.KEY_LEFTMOUSE, Keys.KEY_RIGHTMOUSE, Keys.KEY_MIDDLEMOUSE))


def cursor():
    """The game's mouse in pixels of its screen."""
    import GUI
    (x, y), (width, height) = GUI.mcursor().position, GUI.screenResolution()
    return int((x + 1) * .5 * width), int((1 - y) * .5 * height)


def whole(args, *names):
    """The numbers a command of the layout or the page carries, None for one that is none."""
    out = []
    for name in names:
        value = args.get(name) if args is not None else None
        out.append(int(round(value)) if isinstance(value, numbers.Real) and not isinstance(value, bool) else None)
    return out


def pair(values): return ','.join('-' if v is None else '%d' % v for v in values)


class NewWindow(object):
    def __init__(self, host):
        self.host = host
        self.failed = False     # given up for this session (or until chosen anew)
        self.clear()

    def clear(self):
        self.view = self.window = self.web = None
        self.path = self.fragment = None
        self.shown = False      # the page is on the screen by all the client knows
        self.sized = None       # what the layout says of itself once it has laid itself out
        self.size = (0, 0)      # the page, pixels
        self.step = 0
        self.inside = False
        self.press = self.told = None       # a click as the game and the layout had it; as the page had it
        self.due, self.clicks = True, 0

    # ---- opening
    def wanted(self):
        """The player's window opens here."""
        return self.host.view_window() == 'new' and not self.failed

    def takes(self, path, fragment):
        """An open of the player's window: True when this one shows it. One of the old kind that stands is left to stand."""
        host = self.host
        if self.view is None and (not self.wanted() or host.window_open(host.REPLAYS)): return False
        fragment = 'host=game&by=new' + fragment[len('host=game'):]
        if self.view is None: return self.opens(path, fragment)
        self.path, self.fragment = path, fragment
        browser = self.view.browser
        if browser is None: LOG.info('%s: already opening; it goes to the new address then', WHO)      # browser_came
        else:
            LOG.info('%s: already open; re-navigating', WHO)
            browser.navigate(host.page_url(path, fragment))
        host.close_other(host.REPLAYS)
        return True

    def opens(self, path, fragment):
        host, step = self.host, 'layout'
        try:
            layout = layout_id()
            step = 'client classes'
            view_class, window_class = classes()
            step = 'size'
            setup = self.sizes(host._window_step if host._window_step is not None else host.WINDOW_STEP_DEFAULT)
            step = 'view'
            host.page_loading(True)
            self.path, self.fragment = path, fragment
            url = host.page_url(path, fragment)
            LOG.info('%s: opening %s', WHO, url)
            view = self.view = view_class(self, layout, url, host.web_handlers())
            view.begin(setup)
            if self.view is not view: return True       # its browser failed: given up already, the old window opens
            step = 'window'
            self.window = window_class(view, main_window())
            step = 'leaving events'
            host.hear_leaving(LEAVING, self.leave, True)
            step = 'load'
            self.window.load()
            step = 'wait timer'
            host.look_until(lambda: self.view is view, self.missing, self.stands, self.fails)
            return True
        except Exception as error:
            self.drop(step, '%s: %s' % (type(error).__name__, error))
            return False

    def sizes(self, step):
        """Takes the size of this step; the layout's word on it."""
        host, scale = self.host, self.host.stage_size()[2]
        self.step, self.size = step, tuple(int(round(v * scale)) for v in host.window_size(step))
        return json.dumps({'title': host.window_title(host.REPLAYS), 'width': self.size[0], 'height': self.size[1]})

    def resize(self, step):
        """The open window to the size of this step (presentation.set_window_step); on_sized puts it into the middle again."""
        if self.view is None or step == self.step: return
        try:
            self.view.getViewModel().setSetup(self.sizes(step))
            self.due = self.clicks < CLICKS
            LOG.info('%s: size step %d of %d asked: page %dx%d px', WHO, step + 1, self.host.WINDOW_STEPS, self.size[0], self.size[1])
        except Exception as error:
            LOG.warning('%s, step resize: %s: %s; the new size applies at the next opening', WHO, type(error).__name__, error)

    def missing(self):
        """The first step not reached yet."""
        if self.sized is None: return 'layout script'
        if self.window.isHidden(): return 'window (hidden)'
        return self.host.view_missing(self.view)

    def browser_came(self, view):
        """The view's browser is made. Once per browser."""
        if self.view is not view or self.web is view.browser: return
        host, web = self.host, view.browser
        self.web = web
        try:
            host.let_mouse_through(web)
            web.onLoadEnd += self.loaded
            host.follow_load(web, lambda status, still: host.page_failed(
                host.REPLAYS, status, lambda: still() and self.view is view, lambda: self.fails('page load', 'code %s' % status)))
            if view.url.split('#')[1] != self.fragment: web.navigate(host.page_url(self.path, self.fragment))     # asked elsewhere meanwhile
        except Exception as error:
            self.fails('browser', '%s: %s' % (type(error).__name__, error))

    def loaded(self, url=None, loaded=True, *args): self.host.page_loading(False)

    def stands(self, waited):
        self.shown = True
        LOG.info('%s: the page is shown, %.1f s after it was asked for; %s', WHO, waited, self.words())
        self.host.close_other(self.host.REPLAYS)

    # ---- giving up
    def drop(self, step, why):
        LOG.warning('%s failed at step %s (%s); the old window opens, and does until the new one is chosen again or the game is '
                    'restarted', WHO, step, why)
        self.failed = True
        self.away(False)

    def fails(self, step, why):
        """It failed after it was asked for: the old window opens on the same address."""
        path, fragment = self.path, self.fragment
        self.drop(step, why)
        self.host.open_in_game(path, fragment.replace('&by=new', '', 1), window=self.host.REPLAYS)

    # ---- closing
    def close(self, why, now=False):
        """Away with it. On the next tick unless `now`: its browser is not destroyed from inside its own command."""
        if self.view is None: return
        LOG.info('%s: closed (%s)', WHO, why)
        self.away(not now)

    def away(self, later):
        view = self.over()
        if view is None: return
        def run():
            try: self.host.close_gameface(view)
            except Exception as error: LOG.warning('%s, step close: %s: %s', WHO, type(error).__name__, error)
        if later: self.host.next_tick(run)
        else: run()

    def over(self):
        """Nothing is known of the view any more and nothing listens; the view itself, for whoever has to destroy it."""
        view = self.view
        self.clear()
        self.host.page_loading(None)
        if view is not None:
            try: self.host.hear_leaving(LEAVING, self.leave, False)
            except Exception: LOG.debug('%s: a listener stays', WHO, exc_info=True)
        return view

    def gone(self, view):
        """The view's own end, its browser with it: news only when it was not ours to close."""
        if self.view is not view: return
        LOG.info('%s: closed (the client took it away)', WHO)
        self.over()

    def leave(self, *_):
        self.close('a queue, a battle or the end of the connection', now=True)

    # ---- the layout's words
    def command(self, view, name):
        """The handler of one command of `view`: never raises into the client, and not heard from a view that is given up."""
        run = getattr(self, 'on_' + name[2:].lower())
        def handler(args=None):
            if self.view is not view: return
            try: run(args)
            except Exception: LOG.exception('%s: %s', WHO, name)
        return handler

    def on_close(self, args): self.close('its close button')

    def on_say(self, args): LOG.info('%s: layout: %s', WHO, ('%s' % args.get('text'))[:300])

    def on_enter(self, args):
        self.inside = True
        if self.view.browser is not None: self.view.browser.focus()

    def on_leave(self, args):
        self.inside = False
        self.let_go(self.view, 0)

    def let_go(self, view, looks):
        if self.view is not view or self.inside or view.browser is None: return
        if button_held():
            if not looks: LOG.info('%s: the mouse left with a button held; the page keeps its buttons until it is up', WHO)
            import BigWorld
            BigWorld.callback(HOLD, lambda: self.let_go(view, looks + 1))
            return
        view.browser.unfocus()

    def on_moved(self, args): self.due = self.clicks < CLICKS

    def on_sized(self, args):
        """The layout has its size (again after another size was chosen or the game's window changed): into the middle of the screen."""
        first, self.sized = self.sized is None, dict((key, args.get(key)) for key in ('scale', 'left', 'top', 'laid', 'picture'))
        window = self.window
        if window.isHidden(): window.show()
        window.center()
        width, height = window.size
        room_w, room_h = window.parent.size
        x, y = window.position
        outside = x < 0 or y < 0 or x + width > room_w + 1 or y + height > room_h + 1
        corner = abs(x) < 1 and abs(y) < 1 and (room_w - width > 4 or room_h - height > 4)
        if outside or corner: window.move(int(max(0, (room_w - width) / 2)), int(max(0, (room_h - height) / 2)))
        if not first: LOG.info('%s: laid out again; %s', WHO, self.words())

    # ---- what the log is to answer
    def place(self):
        """(x, y) of the window in pixels of the screen: its own units are its parent's (read in another mod's window)."""
        import GUI
        (x, y), (room_w, room_h), (width, height) = self.window.position, self.window.parent.size, GUI.screenResolution()
        return int(round(x * width / room_w)), int(round(y * height / room_h))

    def words(self):
        """Its sizes and place in one line; a figure that does not read never takes the window with it."""
        try:
            import GUI
            sized, window, screen = self.sized or {}, self.window, GUI.screenResolution()
            return ('page %dx%d px (step %d of %d), its picture asked as %s, laid out %s; window %dx%d at %s px on %dx%d (its units: at '
                    '%s of %s); interface scale %s, the layout\'s %s' % (
                        self.size[0], self.size[1], self.step + 1, self.host.WINDOW_STEPS, sized.get('picture'), sized.get('laid'),
                        window.size[0], window.size[1], pair(self.place()), screen[0], screen[1], pair(window.position),
                        pair(window.parent.size), self.host.interface_scale(), sized.get('scale')))
        except Exception as error:
            return 'its sizes do not read (%s: %s)' % (type(error).__name__, error)

    def on_press(self, args):
        """A mouse button down in the page's area, as the layout got it; the page's own word comes a little later."""
        if not self.inside: self.on_enter(args)     # it opened under a mouse that never moved
        if not self.due: return
        self.press = (cursor(), whole(args, 'x', 'y'))
        self.compare()

    def page_clicked(self, report):
        """The page's word: where in it the button went down (web/playback/playback.js)."""
        if self.view is None or not self.due: return
        self.told = whole(report, 'x', 'y', 'w', 'h')
        self.compare()

    def compare(self):
        view, number = self.view, self.clicks
        def late():
            if self.view is view and self.clicks == number and (self.press or self.told): self.say_click()
        if self.press and self.told: self.say_click()
        elif self.clicks == number:
            import BigWorld
            BigWorld.callback(CLICK_WAIT, late)

    def say_click(self):
        press, told, self.press, self.told = self.press, self.told, None, None
        self.clicks += 1
        self.due = False
        (at, seen), told = press or ((None, None), (None, None)), told or [None] * 4
        area = [None, None]
        try:
            origin = whole(self.sized, 'left', 'top')
            area = [a - p - o for a, p, o in zip(at, self.place(), origin)]
        except Exception: LOG.debug('%s: the click\'s place', WHO, exc_info=True)
        LOG.info('%s, click %d: the game\'s mouse at %s px, by the window\'s place %s in the page\'s area; the layout got %s, the page %s '
                 'of %sx%s', WHO, self.clicks, pair(at), pair(area), pair(seen), pair(told[:2]), told[2], told[3])
