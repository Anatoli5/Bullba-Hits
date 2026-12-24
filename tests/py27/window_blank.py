# -*- coding: utf-8 -*-
"""The in-game window that opens blank (user, 03.10: "the window opens and there is just some blue background, that is all;
reopening usually makes it work").

His case, as his game.log has it (02.10 20:12:23 and 03.10 00:02:08, both the first open after entering the hangar): the
window was created and shown, the page loaded and ran - its scripts, the scene, 51-54 frames/s of the aim loop, his mouse
over the scene - and 8-11 s later he closed the window and opened it again on the same vehicle. Nothing in the log told
those two opens from a working one: the client reports the same lines, 'onTextureStateChanged isOk: True' twice included.
So the page was alive and its picture was not on the screen: the fault is between the browser's frame and the game's window
(the engine's web texture and the Flash bitmap that shows it), a part of the chain the mod neither saw nor wrote.

The blank picture itself cannot be reproduced without the game (its exe, its Flash, its CEF host). What is checked here is
what the mod does about it (presentation.WindowTrace, 04.10), against fakes that keep the client's contract as read from the
2.4.0.2 bytecode (scripts.pkg: gui/game_control/BrowserController.pyc, WebBrowser.pyc, common/Event.pyc,
gui/Scaleform/daapi/view/lobby/Browser.pyc, view/meta/BrowserMeta.pyc):
  - BrowserController.load(...) creates the WebBrowser, calls back with the browser id, shows the window when the browser
    is READY (isAsync False) and calls showBrowserCallback; getBrowser(id) is a dict lookup; delBrowser destroys the browser
    (its events are cleared) and then calls onBrowserDeleted(id); a disconnect destroys the browsers without that call;
  - Event is a list called over a copy of itself (for delegate in self[:]): a handler may leave the list while it is
    called, but a handler that raises stops the handlers behind it - the exception is logged and raised again;
  - the Browser view: init(browserID, ...) subscribes its own handlers, sends the size it already has and calls
    as_loadBitmapS; setBrowserSize stores the size and sends it through WebBrowser.updateSize; onResized -> as_resizeS;
    invalidateView -> WebBrowser.invalidateView.
Checked:
  1. the path as it was: the address, the size, 'window shown', the 20 s alarm, a re-navigated and a reopened window;
  2. his open, step by step: every step is one 'Bullba Hits window +N ms: ...' line without an address, the Flash-side
     calls among them in the order they were made (both orders of 'the size' and 'the bitmap');
  3. the one thing done: the browser is asked to draw again after the load end and after each texture report - on the
     next tick, never from inside the engine's own report - and twice more later; never more than TRACE_REDRAWS times a
     page, no timers once that bound is reached, never after the window closed; the closing line says how many;
  4. the client is left as it was: its calls pass through with their results, a view of another window is not touched,
     a failure inside the mod never reaches the client's handlers, a browser without these events still opens;
  5. nothing stays on the client when the window closes, when the mod leaves, or when the client drops the browser
     silently; the view class's init is the mod's for 20 s at most;
  6. (BACKLOG 94, 12.11) the window's size by steps: the table of steps, the page's 'windowSize' sizing the open window
     through its own BrowserWindow view (as_setSizeS, on the next tick), the next open at that step, a bad step ignored;
     'follow' - the page says whether it browses vehicles, and a closed or new window follows nothing.
     (13.11, the user's defect on 1.09: "-" shrank only the page inside the old frame, "+" grew it over the frame's edges,
     the whole-screen step stuck out of the screen.) Against a model of the window's Flash (the BrowserWindow fake): after
     each step the frame has the page's size plus its 25 x 79 and sits centred inside the screen, in both orders in which
     Flash may draw the two invalidations. The stand cannot see the real drawing order, the real art's sizes, or the
     picture: those are the game's to show. The first 7 checks of this part were red on the 1.09 code (c11582c).
  7. (19.11, 'one mod, two entries') the replay viewer's own window (presentation.REPLAYS, playback.html): its own
     browser id and trace; opening it, re-navigating it to a battle and closing it leave Hits' window as it was (not
     re-navigated, its trace, its 'follow'), and opening Hits leaves the viewer as it was.
  8. (23.12, BACKLOG 244) the replay viewer's picture drawn smaller (picture_size.py) under the client's Python: the page's
     'pictureSize' resizes the viewer's browser alone, on the next tick; the mouse with it; back at 100 % the bitmap is asked
     for again; closed, nothing of it is left.

The first 16 of these checks were the red test of 03.10 (8 red on 3de626e: nothing listened, nothing written).

    python tests/py27/run27.py tests/py27/window_blank.py
Verdict through BULLBA_PY27_RESULT (see run27.py). Investigation: outputs/blue-window-2026-10-03.md."""
import logging, os, re, sys, tempfile, types
REPO = os.environ.get('BULLBA_REPO') or os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(REPO, 'mod'))
sys.dont_write_bytecode = True
report = []
failures = []


def check(ok, name, extra=''):
    report.append(('ok   ' if ok else 'FAIL ') + name + (' ' + str(extra) if extra and not ok else ''))
    if not ok: failures.append(name)
    return ok


class Collect(logging.Handler):
    def __init__(self):
        logging.Handler.__init__(self)
        self.records = []

    def emit(self, record):
        self.records.append(record)


logs = Collect()
logger = logging.getLogger('local.armor_inspector')
logger.addHandler(logs)
logger.setLevel(logging.INFO)
logger.propagate = False


def lines(level=None):
    out = []
    for record in logs.records:
        if level is not None and record.levelno != level: continue
        try: out.append(record.getMessage())
        except Exception: out.append('UNFORMATTED ' + str(record.msg))
    return out


def logged(*words):
    """How many log lines hold every one of the words, whatever the case."""
    return len([l for l in lines() if all(w.lower() in l.lower() for w in words)])


def steps():
    """The steps of the window's lines, in order, without their times."""
    out = []
    for line in lines():
        match = re.match(r'Bullba Hits window \+(\d+) ms: (.*)$', line)
        if match: out.append(match.group(2))
    return out


class Event(list):
    """common/Event.pyc: a list called over a copy of itself; an exception of a handler goes on to the caller."""
    def __iadd__(self, handler):
        if not callable(handler): raise TypeError('Event listener is not callable.')
        if handler not in self: self.append(handler)
        return self

    def __isub__(self, handler):
        if handler in self: self.remove(handler)
        return self

    def __call__(self, *args, **kwargs):
        for handler in self[:]: handler(*args, **kwargs)

    def clear(self):
        del self[:]


class FakeWebBrowser(object):
    """WebBrowser.pyc: the events of __init__ and the calls made on it."""
    EVENTS = ('onLoadStart', 'onLoadEnd', 'onLoadingStateChange', 'onReadyToShowContent', 'onNavigate', 'onReady',
              'onJsHostQuery', 'onTitleChange', 'onFailedCreation', 'onCanCreateNewBrowser', 'onResized', 'onTextureStateChanged')

    def __init__(self, browser_id, url):
        self.id = browser_id
        self.url = self.baseUrl = url
        self.hasBrowser = True
        self.navigated = []
        self.invalidated = 0
        self.inside = 0          # the engine is calling one of this browser's events right now
        self.reentered = 0       # calls into the engine made from inside such a call
        self.sizes = []
        self.moves = []
        for name in self.EVENTS: setattr(self, name, Event())

    def report(self, name, *args):
        """The engine calls one of the events, as PyWebBrowserProvider does from its own callback."""
        self.inside += 1
        try: getattr(self, name)(*args)
        finally: self.inside -= 1

    def navigate(self, url):
        self.url = self.baseUrl = url
        self.navigated.append(url)

    def changeTitle(self, title): pass

    def invalidateView(self):
        if self.inside: self.reentered += 1
        if self.hasBrowser: self.invalidated += 1

    def updateSize(self, size):
        self.sizes.append(tuple(size))
        return 'engine'

    def browserMove(self, x, y, z): self.moves.append((x, y, z))

    def refresh(self, ignoreCache=True): pass

    def destroy(self):
        for name in self.EVENTS: getattr(self, name).clear()
        self.hasBrowser = False


class BareWebBrowser(object):
    """A browser of some other client: no texture or resize events, no invalidateView, a size it refuses."""
    def __init__(self, browser_id, url):
        self.id = browser_id
        self.url = self.baseUrl = url
        self.hasBrowser = True
        self.navigated = []
        self.onReady = Event()
        self.onLoadEnd = Event()

    def navigate(self, url): self.navigated.append(url)

    def changeTitle(self, title): pass

    def destroy(self):
        self.onReady.clear(); self.onLoadEnd.clear()


class FakeController(object):
    """BrowserController.pyc: load() as the client runs it for isAsync False, getBrowser, delBrowser, the disconnect."""
    def __init__(self):
        self.browsers = {}
        self.calls = []
        self.contexts = {}
        self.next_id = 1
        self.kind = FakeWebBrowser
        self.onBrowserAdded = Event()
        self.onBrowserDeleted = Event()

    def getBrowser(self, browser_id):
        return self.browsers.get(browser_id)

    def load(self, url=None, title=None, showActionBtn=True, showWaiting=True, browserID=None, isAsync=False,
             browserSize=None, isDefault=True, callback=None, showCloseBtn=False, useBrowserWindow=True, isModal=False,
             showCreateWaiting=False, handlers=None, showBrowserCallback=None, isSolidBorder=False):
        self.calls.append(dict(url=url, browserID=browserID, isAsync=isAsync, browserSize=browserSize, showWaiting=showWaiting,
                               title=title))
        controller = self

        def operation(done):
            browser_id = browserID
            if browser_id is None:
                browser_id = controller.next_id
                controller.next_id += 1
            if browser_id in controller.browsers:
                controller.browsers[browser_id].navigate(url)   # 'CTRL: Re-navigating an existing browser'
            else:
                controller.browsers[browser_id] = controller.kind(browser_id, url)
                controller.contexts[browser_id] = showBrowserCallback
                controller.onBrowserAdded(browser_id)
            done(browser_id)
        return operation

    def ready(self, browser_id):
        """The engine reports the browser created: 'READY success: True', 'CTRL: Showing a browser', the callback."""
        web = self.browsers[browser_id]
        web.onReady(web.url, True)
        shown = self.contexts.get(browser_id)
        if shown: shown()

    def delBrowser(self, browser_id):
        """The user closes the window: 'CTRL: Deleting a browser', the browser destroyed, then onBrowserDeleted."""
        web = self.browsers.pop(browser_id)
        web.destroy()
        self.onBrowserDeleted(browser_id)
        return web

    def stop(self):
        """A disconnect (BrowserController.__stop): every browser destroyed, onBrowserDeleted not called."""
        while self.browsers:
            self.browsers.popitem()[1].destroy()


class Browser(object):
    """lobby/Browser.pyc with meta/BrowserMeta.pyc: what the view does with its browser and what it tells Flash."""
    def __init__(self):
        self.__browserID = None
        self.__browser = None
        self.__size = None
        self.flash = []
        self.bitmap = None
        self.holder = None      # the BrowserWindow that holds this component (the stand's link for the Flash event below)
        self.hidden = 0

    def as_hideServiceViewS(self):
        """meta/BrowserMeta.pyc -> Flash Browser.as_hideServiceView: hides the 'data unavailable' view (already hidden on a
        working page) and dispatches SERVICE_VIEW_HIDDEN, which BrowserWindow.onBrowserServiceViewHiddenHandler answers with
        window.invalidate(Window.INVALID_SRC_VIEW) (lobby.swf 2.4.1.1). The client itself calls it on every navigation
        (Browser.__onNavigate)."""
        self.hidden += 1
        if self.holder is not None: self.holder.invalidate('frame')

    def init(self, browserID, webHandlersMap=None, alias=''):
        if self.__browserID == browserID: return
        self.__browserID = browserID
        self.__browser = controller.getBrowser(browserID)
        self.__prepareBrowser()
        return 'inited'

    def __prepareBrowser(self):
        self.__browser.onResized += self.__onResized
        if self.__size is not None: self.__browser.updateSize(self.__size)
        self.bitmap = self.as_loadBitmapS('img://webview/%s' % self.__browserID)

    def setBrowserSize(self, width, height, scale):
        self.__size = (width, height, scale)
        if self.__browser is not None: self.__browser.updateSize(self.__size)

    def invalidateView(self):
        if self.__browser is not None: self.__browser.invalidateView()

    def __onResized(self, width, height):
        self.as_resizeS(width, height)

    def as_loadBitmapS(self, url):
        self.flash.append(('loadBitmap', url))
        return 'flash'

    def as_resizeS(self, width, height): self.flash.append(('resize', width, height))

    def as_loadingStartS(self, show): self.flash.append(('loadingStart', show))

    def as_loadingStopS(self): self.flash.append(('loadingStop',))


class BrowserWindow(object):
    """lobby/BrowserWindow.pyc (2.4.1.1): keeps its ctx's browser id (__browserID); _onRegisterFlashComponent(viewPy, alias)
    calls the Browser view's init with it; meta/BrowserWindowMeta.pyc as_setSizeS(width, height) - the one size call;
    meta/WindowViewMeta.pyc as_getGeometryS() -> [x, y, width, height] of the frame (the client reads it the same way,
    managers/windows_stored_data.pyc).

    The Flash side of the window as lobby.swf 2.4.1.1 has it (net.wg.gui.lobby.window:BrowserWindow, its frame
    net.wg.gui.components.windows:Window, browserWindow.swf art), the part the user's defect of 13.11 is about:
      * as_setSize -> updateSize sizes the CONTENT only - the page, plus the close button's row (ButtonBlack 22 + 5) and
        the action button above it (y -23) - and raises POSITION_INVALID; updatePosition then centres the frame by the
        frame's size AS IT IS;
      * the frame takes the content's size plus its padding (left 12 + right 13, top 35 + bottom -6) only when it is
        invalidated with INVALID_SRC_VIEW: at the open (setWindowContent) and on SERVICE_VIEW_HIDDEN of its Browser
        component (above);
      * invalidations are drawn on the next render, in the order they were raised (`render`; `order` 'late-frame' draws
        the frame last, the other order, which the mod must survive too)."""
    CONTENT = (0, 27 + 23)
    PADDING = (12 + 13, 35 - 6)
    APP = (2560, 1440)

    def __init__(self, browser_id, size=(2355, 1267)):
        self.__browserID = browser_id
        self.sizes = []
        self.pending = []
        self.order = 'raised'
        self.content = (size[0] + self.CONTENT[0], size[1] + self.CONTENT[1])
        self.frame = [0, 0, 0, 0]
        self.invalidate('frame')                       # the open: setWindowContent, then the client's own as_setSize
        self.invalidate('position')
        self.render()

    def _onRegisterFlashComponent(self, viewPy, alias):
        if alias == 'browser':
            viewPy.holder = self
            return viewPy.init(self.__browserID)

    def as_setSizeS(self, width, height):
        self.sizes.append((width, height))
        self.content = (width + self.CONTENT[0], height + self.CONTENT[1])
        self.invalidate('position')

    def as_getGeometryS(self): return list(self.frame)

    def invalidate(self, kind):
        if kind not in self.pending: self.pending.append(kind)

    def render(self):
        pending, self.pending = self.pending, []
        if self.order == 'late-frame': pending.sort(key=lambda kind: kind == 'frame')
        for kind in pending:
            if kind == 'frame':
                self.frame[2:] = [self.content[0] + self.PADDING[0], self.content[1] + self.PADDING[1]]
            else:
                self.frame[:2] = [(self.APP[0] - self.frame[2]) >> 1, (self.APP[1] - self.frame[3]) >> 1]

    def page(self):
        """Where the page's picture is on the screen: the frame's content area (x + left, y + top) at the page's size."""
        x, y = self.frame[0] + 12, self.frame[1] + 35
        width, height = self.content[0] - self.CONTENT[0], self.content[1] - self.CONTENT[1]
        return x, y, width, height


class Command(object):
    """A page command as the client's W2C schema hands it over: its fields as attributes."""
    def __init__(self, **fields):
        for key, value in fields.items(): setattr(self, key, value)


controller = FakeController()
timers = []
messages = []
CLIENT_INIT = Browser.__dict__['init']
CLIENT_REGISTER = BrowserWindow.__dict__['_onRegisterFlashComponent']


def fire(pick, limit=None):
    """Run and drop the timers whose delay `pick` accepts (the first `limit` of them), in the order they were set."""
    due = [t for t in timers if pick(t[0])][:limit]
    for t in due: timers.remove(t)
    for delay, fn in due: fn()
    return len(due)


def install_client():
    """The client modules open_in_game imports, each with the few names it uses."""
    def module(name, **names):
        mod = types.ModuleType(name)
        for key, value in names.items(): setattr(mod, key, value)
        sys.modules[name] = mod
        return mod

    class SM_TYPE(object):
        Error = 'Error'

    system_messages = types.ModuleType('gui.SystemMessages')
    system_messages.SM_TYPE = SM_TYPE
    system_messages.pushMessage = lambda text, type=None: messages.append(text)
    sys.modules['gui.SystemMessages'] = system_messages
    module('gui', SystemMessages=system_messages)
    for name in ('gui.Scaleform', 'gui.Scaleform.daapi', 'gui.Scaleform.daapi.view', 'gui.Scaleform.daapi.view.lobby'): module(name)
    module('gui.Scaleform.daapi.view.lobby.Browser', Browser=Browser)
    module('gui.Scaleform.daapi.view.lobby.BrowserWindow', BrowserWindow=BrowserWindow)

    class IBrowserController(object): pass
    dependency = types.ModuleType('helpers.dependency')
    dependency.instance = lambda cls: controller
    sys.modules['helpers.dependency'] = dependency
    module('helpers', dependency=dependency)
    module('skeletons')
    module('skeletons.gui')
    module('skeletons.gui.game_control', IBrowserController=IBrowserController)
    module('GUI', screenResolution=lambda: (2560.0, 1440.0))
    module('BigWorld', screenSize=lambda: (2560.0, 1440.0),
           callback=lambda delay, fn: timers.append((delay, fn)) or len(timers), cancelCallback=lambda handle: None,
           time=lambda: 0.0)

    class W2CSchema(object): pass
    web_api = types.ModuleType('web.web_client_api')
    web_api.W2CSchema = W2CSchema
    web_api.Field = lambda **kw: None
    web_api.createCommandHandler = lambda name, schema, handler, extra=None: (name, handler)
    sys.modules['web.web_client_api'] = web_api
    module('web', web_client_api=web_api)


def nothing_left(web, view, what):
    """Nothing of the mod on this browser, this view, the view's class or the controller."""
    left = []
    if web is not None:
        own = [n for n in ('updateSize', 'invalidateView', 'browserMove') if n in vars(web)]
        if own: left.append('browser attributes %s' % own)
        for name in ('onReady', 'onLoadStart', 'onLoadEnd', 'onResized', 'onTextureStateChanged'):
            mine = [h for h in getattr(web, name, []) if getattr(h, '__name__', '') == 'handler']
            if mine: left.append('%s handler' % name)
    if view is not None:
        own = [n for n in ('as_loadBitmapS', 'as_resizeS', 'as_loadingStartS', 'as_loadingStopS', 'setBrowserSize') if n in vars(view)]
        if own: left.append('view attributes %s' % own)
    if Browser.__dict__['init'] is not CLIENT_INIT: left.append('the view class init')
    if BrowserWindow.__dict__['_onRegisterFlashComponent'] is not CLIENT_REGISTER: left.append('the window class registration')
    if len(controller.onBrowserDeleted): left.append('%d onBrowserDeleted listener(s)' % len(controller.onBrowserDeleted))
    return check(not left, what, left)


temp = tempfile.mkdtemp(prefix='bullba-window-')
try:
    install_client()
    from local_armor_inspector import presentation
    viewer = os.path.join(temp, 'Viewer.html')
    with open(viewer, 'wb') as stream: stream.write('<!doctype html>')

    # ---- his open: the mods list button, the vehicle of the hangar ----
    presentation.open_in_game(viewer, 'host=game&vehicle=china-Ch67_BZ_79')
    check(len(controller.calls) == 1, 'the window is asked for once', controller.calls)
    call = controller.calls[0] if controller.calls else {}
    url = call.get('url') or ''
    check(url.startswith('file:///') and url.endswith('Viewer.html#host=game&vehicle=china-Ch67_BZ_79'),
          'the address is the local page with host=game and the vehicle', url)
    check(call.get('browserSize') == (2355, 1267), 'the window takes 92 % by 88 % of a 2560x1440 client', call.get('browserSize'))
    check(call.get('isAsync') is False, 'the window is still shown when the browser is ready, not after the page load (isAsync)')
    web = controller.getBrowser(presentation._browser_id) if presentation._browser_id is not None else None
    if check(web is not None, 'the mod knows its browser by the id the controller gave'):
        # The client's order in both of his blank opens (game.log, relative times of 03.10 00:02:08):
        controller.ready(web.id)                       # +0.009 s READY success: True, CTRL: Showing a browser
        check(logged('in-game window shown') == 1, 'the mod writes that the window was shown')
        # The window's Flash file loads: a view of ANOTHER window registers first (the game's own browser), then this one's.
        other = Browser()
        controller.browsers[99] = FakeWebBrowser(99, 'https://example.invalid/')
        other_frame = BrowserWindow(99)
        other_frame._onRegisterFlashComponent(other, 'browser')
        check(not [n for n in vars(other) if n.startswith('as_')] and logged('Flash component registered') == 0,
              'a view of another window is not touched and not written')
        view = Browser()
        frame = BrowserWindow(web.id)
        # BrowserWindow._onRegisterFlashComponent -> Browser.init -> __prepareBrowser -> as_loadBitmapS
        result = frame._onRegisterFlashComponent(view, 'browser')
        view.setBrowserSize(2355, 1267, 1.0)           # Flash draw(): the size, sent on through WebBrowser.updateSize
        view.invalidateView()                          # Flash updatePosition(): the client's one request to draw
        web.report('onLoadStart', web.url)
        web.report('onLoadEnd', web.url, True, 0)      # the page: its scripts run from +0.10 s, the scene at +0.54 s
        web.report('onTextureStateChanged', True)      # +0.63 s onTextureStateChanged isOk: True
        web.report('onResized', 2355, 1267)            # the engine's answer to the size the Flash component sent
        web.report('onTextureStateChanged', True)      # +0.65 s onTextureStateChanged isOk: True

        # ---- the part of the chain between the browser's frame and the game's window is listened to and written ----
        check(len(web.onTextureStateChanged) >= 1, 'the mod listens to the texture state of its browser',
              '%d handlers' % len(web.onTextureStateChanged))
        check(len(web.onResized) >= 1, 'the mod listens to the engine\'s resize report of its browser',
              '%d handlers' % len(web.onResized))
        check(len(web.onLoadEnd) >= 1, 'the mod listens to the end of the page load of its browser',
              '%d handlers' % len(web.onLoadEnd))
        check(logged('Bullba Hits', 'texture') >= 2, 'both texture reports are written, each on its own line',
              '%d lines' % logged('Bullba Hits', 'texture'))
        check(logged('Bullba Hits', 'resize', '2355') >= 1, 'the resize report is written with the size',
              '%d lines' % logged('Bullba Hits', 'resize', '2355'))
        check(logged('Bullba Hits', 'load', 'end') + logged('Bullba Hits', 'loaded') >= 1, 'the end of the page load is written',
              'no line')
        expected = ['browser 1 created', 'ready', 'Flash component registered, no size yet', 'Flash asked to load the bitmap',
                    'size sent 2355x1267', 'client asked redraw', 'load start', 'load end ok; redraw asked',
                    'texture ok; redraw asked', 'resized 2355x1267', 'Flash told the size 2355x1267', 'texture ok; redraw asked']
        check(steps() == expected, 'his open is written step by step, one line a step, in the order of the calls', steps())
        chain = [l for l in lines() if l.startswith('Bullba Hits window +')]
        check(len(chain) == len(expected) and all(re.match(r'Bullba Hits window \+\d+ ms: ', l) for l in chain),
              'every step carries the milliseconds since the open')
        check(not [l for l in chain if 'file:' in l or 'Viewer.html' in l or '://' in l], 'no step carries an address')
        check(re.search(r'in-game window shown \(\+\d+ ms\)', '\n'.join(lines())) is not None, 'the shown line carries them too')
        check(not lines(logging.WARNING) and not lines(logging.ERROR), 'nothing is warned of on a client that has it all',
              lines(logging.WARNING) + lines(logging.ERROR))

        # ---- the client is left as it was ----
        check(result == 'inited' and view.bitmap == 'flash' and web.sizes == [(2355, 1267, 1.0)],
              'the client\'s calls pass through with their arguments and results', (result, view.bitmap, web.sizes))
        check(view.flash == [('loadBitmap', 'img://webview/1'), ('resize', 2355, 1267)], 'Flash is told what it was told before',
              view.flash)
        check(Browser.__dict__['init'] is CLIENT_INIT and BrowserWindow.__dict__['_onRegisterFlashComponent'] is CLIENT_REGISTER,
              'the view class has its own init back once the window\'s view registered, the window class its registration')
        check(presentation._trace is not None and presentation._trace.window is frame and other_frame.sizes == [],
              'the window\'s own view is known (the one that can size it), another window\'s is not', presentation._trace and presentation._trace.window)
        check(other.flash == [('loadBitmap', 'img://webview/99')] and controller.browsers[99].invalidated == 0,
              'the other window got its own calls and no redraw request')

        # ---- the one thing done: the browser is asked to draw again ----
        check(web.invalidated == 1 and web.reentered == 0 and len([t for t in timers if t[0] == 0]) == 3,
              'no redraw is asked from inside the engine\'s own report: each waits for the next tick',
              (web.invalidated, web.reentered, [t[0] for t in timers]))
        check(fire(lambda d: d == 0) == 3 and web.invalidated == 4 and web.reentered == 0,
              'a redraw is asked after the load end and after each texture report (3, and the client\'s 1)', web.invalidated)
        check(len([t for t in timers if t[0] < 20]) == 6 and fire(lambda d: d < 20) == 6 and web.invalidated == 6
              and steps()[-2:] == ['redraw asked again', 'redraw asked again'],
              'and twice more after the last report, the earlier reports\' timers doing nothing', (web.invalidated, steps()[-3:]))
        # A burst of reports with no tick between them: the bound is counted when a redraw is scheduled, not when it runs.
        for _ in range(20): web.report('onTextureStateChanged', True)
        left = presentation.TRACE_REDRAWS - 5
        check(len([t for t in timers if t[0] == 0]) == left and web.invalidated == 6,
              'a burst of reports schedules no more than the bound leaves', [t[0] for t in timers])
        check(len([t for t in timers if 0 < t[0] < 20]) == 2 * (left - 1),
              'no later timers are set once the bound is reached', [t[0] for t in timers])
        fire(lambda d: d < 20)
        check(web.invalidated == 1 + presentation.TRACE_REDRAWS and web.reentered == 0 and logged('redraw asked again') == 2,
              'never more than TRACE_REDRAWS times a page', (web.invalidated, web.reentered, logged('redraw asked again')))
        check(logged('texture ok') == 22 and logged('texture ok; redraw asked') == 5, 'the reports are still written past the bound',
              (logged('texture ok'), logged('texture ok; redraw asked')))
        web.report('onTextureStateChanged', True)
        check(not [t for t in timers if t[0] < 20], 'past the bound a report sets no timer at all', [t[0] for t in timers])

        # ---- a failure inside the mod never reaches the client's handlers ----
        try:
            web.report('onResized', 'wide', None)      # the mod's line cannot be formed; the view's handler stands behind it
            raised = None
        except Exception as error:
            raised = error
        check(raised is None and view.flash[-1] == ('resize', 'wide', None) and len(lines(logging.WARNING)) == 2,
              'a failure of the mod\'s own steps (the report, the call to Flash) is said and the client\'s handler behind still runs',
              (raised, view.flash[-1], lines(logging.WARNING)))
        web.onResized('wide', None)
        check(len(lines(logging.WARNING)) == 2 and view.flash[-2:] == [('resize', 'wide', None)] * 2,
              'said once a step, not on every report', lines(logging.WARNING))

        # ---- the window is open and the hangar menu points it at another vehicle: the same browser, re-navigated ----
        before = (len(web.onTextureStateChanged), len(web.onResized), len(web.onLoadEnd))
        presentation.open_in_game(viewer, 'host=game&vehicle=france-F135_AS_XX_40_t')
        check(controller.getBrowser(presentation._browser_id) is web and len(web.navigated) == 1,
              'an open window is re-navigated, not created again', web.navigated)
        after = (len(web.onTextureStateChanged), len(web.onResized), len(web.onLoadEnd))
        check(after == before and min(after) >= 1, 'a re-navigated window is listened to once, not twice',
              '%r -> %r' % (before, after))
        asked = web.invalidated
        web.report('onLoadEnd', web.url, True, 0)
        check(steps()[-2:] == ['re-navigated', 'load end ok; redraw asked'] and fire(lambda d: d == 0) == 1
              and web.invalidated == asked + 1 and web.reentered == 0,
              'the re-navigation is a step and its page load asks for a redraw again', steps()[-2:])

        # ---- the window's size by steps (BACKLOG 94): the page's +/- -> 'windowSize' -> the open window sized ----
        # The frame around the page, as lobby.swf and browserWindow.swf 2.4.1.1 have it: 25 wide, 79 high (the model above).
        sizes = presentation.window_sizes(2560.0, 1440.0)
        check(presentation.WINDOW_FRAME == (79, 25) and len(sizes) == presentation.WINDOW_STEPS and sizes[1] == (2355, 1267)
              and sizes[0] == (2560 - 25, 1440 - 79)
              and sizes[2] == (2355, 1440 - 2 * 122 - 79 - 16) and sizes[3] == (2355, 1440 - 2 * 234 - 79 - 16)
              and all(sizes[i][0] >= sizes[i + 1][0] and sizes[i][1] >= sizes[i + 1][1] for i in range(len(sizes) - 1))
              and min(w for w, h in sizes) >= 960 and min(h for w, h in sizes) >= 540,
              'the steps on a 2560x1440 screen: the whole screen, the usual 92 % x 88 %, the carousel strips free when centred, then smaller; none larger than the one before',
              sizes)
        handle = presentation._handle_web_command

        # ---- the user's case (13.11, 1.09 on 2560x1440): "-" then "+" twice, to the whole screen. Each time the whole
        # window - its frame and the page in it - must take the new size and sit centred, as if it had opened at that size;
        # on 1.09 only the page's area changed and the frame stayed at its old size and place. ----
        def placed(step, what):
            fire(lambda d: d == 0)                     # the mod's call to the window, on the next tick
            frame.render()                             # Flash draws what that call invalidated
            fire(lambda d: d == presentation.WINDOW_SETTLE)
            frame.render()
            x, y, w, h = frame.frame
            page = frame.page()
            fits = 0 <= x and 0 <= y and x + w <= 2560 and y + h <= 1440
            check(page[2:] == sizes[step] and (w, h) == (sizes[step][0] + 25, sizes[step][1] + 79)
                  and abs(x - (2560 - w) / 2) <= 1 and abs(y - (1440 - h) / 2) <= 1 and fits,
                  what, {'frame': frame.frame, 'page': page, 'step size': sizes[step]})
        open_frame = list(frame.frame)
        handle(Command(action='windowSize', step=2), None)
        placed(2, '"-": the frame takes the smaller size with the page and the window is centred again')
        handle(Command(action='windowSize', step=1), None)
        placed(1, '"+": the frame grows with the page and the window is centred again')
        check(frame.frame == open_frame, 'back at the usual step, the window is where and as large as it opened', (frame.frame, open_frame))
        handle(Command(action='windowSize', step=0), None)
        placed(0, '"+" to the whole screen: the whole window, frame included, fits the screen')
        frame.order = 'late-frame'                     # the other order of drawing: the centring before the frame's new size
        handle(Command(action='windowSize', step=2), None)
        placed(2, 'when Flash centres before the frame takes its size, the mod centres it again')
        frame.order = 'raised'
        view.holder = None                             # a client whose frame does not answer: it keeps its size
        handle(Command(action='windowSize', step=1), None)
        fire(lambda d: d == 0); frame.render(); fire(lambda d: d == presentation.WINDOW_SETTLE); frame.render()
        check(steps()[-1].endswith('the frame did NOT take the size') and presentation.window_frame() == (79, 25),
              'a frame that did not take the size is written so, and is not taken for the frame\'s size', (steps()[-1:], presentation.window_frame()))
        view.holder = frame
        handle(Command(action='windowSize', step=2), None)
        placed(2, 'the next step lays the whole window out again')
        check(view.hidden >= 4 and steps()[-1].startswith('frame '), 'the window\'s frame is asked to take the size (the call the client makes on every navigation) and its place is written',
              (view.hidden, steps()[-2:]))
        check(presentation.window_frame() == (79, 25), 'the frame the window really has is read back and kept for the next steps',
              presentation.window_frame())

        asked = web.invalidated
        before = list(frame.sizes)
        handle(Command(action='windowSize', step=3), None)
        check(frame.sizes == before and steps()[-1] == 'size step 4 of 7 asked: %dx%d' % sizes[3],
              'a new step is a step of the window, and the size goes to the window only on the next tick', (frame.sizes, steps()[-1:]))
        placed(3, 'the carousel step: the whole window takes it, centred')
        check(frame.sizes[len(before):] == [sizes[3]], 'the open window is given the size of that step (as_setSizeS)', frame.sizes)
        web.report('onResized', sizes[3][0], sizes[3][1])
        web.report('onTextureStateChanged', True)
        fire(lambda d: d == 0)
        check(web.invalidated == asked + 1 and steps()[-1] == 'texture ok; redraw asked',
              'the window drawn at its new size gets its redraw requests again', (web.invalidated - asked, steps()[-2:]))
        handle(Command(action='windowSize', step=3), None)
        check(not [t for t in timers if t[0] == 0] and frame.sizes[-1] == sizes[3] and len(frame.sizes) == len(before) + 1,
              'the step it already has is not asked again')
        count = len(lines())
        for bad in (7, -1, True, '2', None):
            handle(Command(action='windowSize', step=bad), None)
        check(not [t for t in timers if t[0] == 0] and len(frame.sizes) == len(before) + 1 and len(lines(logging.WARNING)) == 3,
              'a step that is no step changes nothing and is said once', lines(logging.WARNING)[2:])
        del logs.records[count:]

        # ---- the page says whether it browses vehicles (BACKLOG 94): only then may the hangar point it elsewhere ----
        check(presentation.page_follows() is False, 'a new window does not follow the hangar before its page says so')
        handle(Command(action='follow', on=True), None)
        check(presentation.page_follows() is True and logged('page follows the hangar vehicle') == 1, 'the page browses vehicles: it follows')
        handle(Command(action='follow', on=False), None)
        check(presentation.page_follows() is False, 'a battle on the page: it does not')
        handle(Command(action='follow', on=True), None)

        # ---- the 20 s alarm of the path as it is: silent for a window that was shown ----
        count = len(lines())
        fire(lambda d: d >= 20)
        check(not messages and logged('did not report opening') == 0 and len(lines()) == count,
              'no alarm and no line at 20 s for a window that was shown and whose view registered', messages)

        # ---- he closes the blank window ----
        asked = web.invalidated
        behind = []
        controller.onBrowserDeleted += behind.append       # a listener of the client's own, behind the mod's
        controller.delBrowser(web.id)
        controller.onBrowserDeleted -= behind.append
        # (the bound's worth, the re-navigation's one and the one after the new size)
        check(steps()[-1] == 'destroyed; redraws %d' % (presentation.TRACE_REDRAWS + 2),
              'the closing is the last step and says how many redraws were asked', steps()[-1:])
        check(behind == [web.id], 'the client\'s listener behind the mod\'s is still called', behind)
        nothing_left(web, view, 'a closed window leaves nothing of the mod on the client, at once')
        count = len(lines())
        fire(lambda d: d < 20)
        web.hasBrowser = True
        view.as_resizeS(1, 1)
        check(web.invalidated == asked and len(lines()) == count, 'no redraw request and no line after the window closed',
              (web.invalidated, asked))

        # ---- and opens it again: a new browser under the same id, followed again; the size comes before the bitmap ----
        check(presentation.page_follows() is False, 'a closed window follows nothing')
        presentation.open_in_game(viewer, 'host=game&vehicle=china-Ch67_BZ_79')
        again = controller.getBrowser(presentation._browser_id)
        check(controller.calls[-1].get('browserSize') == sizes[3] and logged('window size step 4 of 7: %dx%d' % sizes[3]) == 1,
              'the next open takes the step the page chose last, and says so', (controller.calls[-1].get('browserSize'), sizes[3]))
        check(presentation._page_follows is False, 'and its page follows nothing until it says it browses vehicles')
        if check(again is not None and again is not web, 'the reopened window is a new browser'):
            controller.ready(again.id)
            check(len(again.onTextureStateChanged) >= 1 and len(again.onResized) >= 1 and len(again.onLoadEnd) >= 1,
                  'the reopened window is listened to as well',
                  '%d/%d/%d handlers' % (len(again.onTextureStateChanged), len(again.onResized), len(again.onLoadEnd)))
            first = len(steps())
            view2 = Browser()
            view2.setBrowserSize(2355, 1267, 1.0)      # Flash draw() before the component registered: the view keeps the size
            view2.init(again.id)
            check(steps()[first:] == ['Flash component registered, its size already set 2355x1267', 'size sent 2355x1267',
                                          'Flash asked to load the bitmap'],
                  'the other order of the size and the bitmap is told apart', steps()[first:])

            # ---- the mod leaves with the window open (fini): the client's own handlers stay, the mod's go ----
            presentation.close_window_trace()
            check(len(again.onResized) == 1, 'the view\'s own handler stays on the browser', len(again.onResized))
            nothing_left(again, view2, 'the mod leaving takes everything of its own off an open window')
            asked = again.invalidated
            again.report('onTextureStateChanged', True)
            fire(lambda d: d < 20)
            check(again.invalidated == asked, 'and asks for nothing after it left')
            controller.delBrowser(again.id)
            fire(lambda d: d >= 20)

        # ---- a disconnect: the client destroys the browser and tells nobody ----
        presentation.open_in_game(viewer, 'host=game')
        lost = controller.getBrowser(presentation._browser_id)
        controller.ready(lost.id)
        view3 = Browser()
        view3.init(lost.id)
        lost.report('onLoadEnd', lost.url, True, 0)
        controller.stop()
        asked = lost.invalidated
        lost.hasBrowser = True
        fire(lambda d: d < 20)
        check(lost.invalidated == asked, 'a browser the client dropped silently is asked for nothing')
        nothing_left(lost, view3, 'and is let go at the next timer')
        fire(lambda d: d >= 20)

        # ---- a view that never registers: the class init is the mod's until the window closes ... ----
        presentation.open_in_game(viewer, 'host=game')
        check(Browser.__dict__['init'] is not CLIENT_INIT, 'while the window\'s view is awaited the class init is the mod\'s')
        controller.delBrowser(presentation._browser_id)
        check(steps()[-1] == 'destroyed before ready; redraws 0', 'a window closed before its browser was ready says so',
              steps()[-1:])
        nothing_left(None, None, 'and it is taken back when the window closes without one')
        # ... and that older open's 20 s timer does not take the hook of a newer window that still waits for its view
        presentation.open_in_game(viewer, 'host=game')
        check(fire(lambda d: d >= 20, limit=1) == 1 and Browser.__dict__['init'] is not CLIENT_INIT,
              'the 20 s timer of an earlier open leaves a newer window\'s wait alone')
        # ... or, when nothing ever says the window is gone, for 20 s at most: no page load, a silent drop, no further open
        quiet = controller.getBrowser(presentation._browser_id)
        controller.ready(quiet.id)
        controller.stop()
        check(not [t for t in timers if t[0] < 20] and Browser.__dict__['init'] is not CLIENT_INIT,
              'with no report and no closing nothing but the 20 s timer is left to take it back')
        fire(lambda d: d >= 20)
        check(Browser.__dict__['init'] is CLIENT_INIT and steps()[-1] == 'no Flash component registered in 20 s',
              'the view class has its own init back after 20 s at most, and the line says why', steps()[-1:])
        presentation.close_window_trace()
        nothing_left(quiet, None, 'that window leaves nothing either')

        # ---- 7. the replay viewer's window beside Hits' (19.11) ----
        presentation._warned.clear()
        presentation.open_in_game(viewer, 'host=game&vehicle=china-Ch67_BZ_79')
        hits = controller.getBrowser(presentation._browser_id)
        controller.ready(hits.id)
        presentation.set_page_follows(True)
        hits_trace, hits_nav, hits_id = presentation._trace, list(hits.navigated), presentation._browser_id
        player = os.path.join(temp, 'playback.html')
        with open(player, 'wb') as stream: stream.write('<!doctype html>')
        presentation.open_in_game(player, 'host=game', window=presentation.REPLAYS)
        rid = presentation.window_id(presentation.REPLAYS)
        rweb = controller.getBrowser(rid)
        last = controller.calls[-1]
        check(rid is not None and rid != hits_id and rweb is not None and rweb is not hits,
              'the viewer\'s window has a browser id of its own', (rid, hits_id))
        check(last['url'].endswith('playback.html#host=game') and last.get('title') == 'Bullba Replays' and last.get('browserID') is None,
              'it opens playback.html under its own title as a new browser', last)
        if rweb is not None: controller.ready(rid)
        rtrace = presentation.window_trace(presentation.REPLAYS)
        check(rtrace is not None and rtrace is not hits_trace and rtrace.web is rweb and logged('Bullba Replays window +') >= 1,
              'its own trace, written under its own name')
        check(hits.navigated == hits_nav and presentation._trace is hits_trace and not hits_trace.closed
              and presentation.page_follows() and presentation._browser_id == hits_id,
              'Hits\' window is left as it was: not re-navigated, its trace and its follow kept', hits.navigated)
        presentation.open_in_game(player, 'host=game&battle=f-0123456789abcdef', window=presentation.REPLAYS)
        check(rweb is not None and rweb.navigated and rweb.navigated[-1].endswith('battle=f-0123456789abcdef') and hits.navigated == hits_nav,
              'the viewer opened on a battle re-navigates the viewer alone', rweb and rweb.navigated)
        rnav = list(rweb.navigated) if rweb is not None else []
        presentation.open_in_game(viewer, 'host=game')
        check(rweb is not None and rweb.navigated == rnav and hits.navigated[-1:] and hits.navigated[-1].endswith('Viewer.html#host=game')
              and presentation.window_trace(presentation.REPLAYS) is rtrace,
              'opening Hits re-navigates Hits alone, the viewer keeps its page and trace')
        if rweb is not None: controller.delBrowser(rid)
        check(not presentation.window_open(presentation.REPLAYS) and presentation.window_open() and not hits_trace.closed
              and presentation.page_follows(), 'closing the viewer leaves Hits\' window open, followed, following')
        presentation.close_window_trace()
        check(presentation.window_trace(presentation.REPLAYS) is None and presentation._trace is None,
              'the mod leaving takes both traces off')
        controller.delBrowser(hits.id)
        presentation.set_page_follows(False)
        nothing_left(None, None, 'and nothing is left of the two windows')

        # ---- (8) the viewer's picture drawn smaller; the file it is remembered in stays in the stand's own folder
        presentation.VIEW_MODE_FILE = os.path.join(temp, 'replays-view.json')
        kept, timers[:] = timers[:], []
        presentation.open_in_game(viewer, 'host=game')
        hits = controller.getBrowser(presentation._browser_id)
        controller.ready(hits.id)
        presentation.open_in_game(player, 'host=game', window=presentation.REPLAYS)
        rid = presentation.window_id(presentation.REPLAYS)
        rweb = controller.getBrowser(rid)
        del timers[:]           # the stand keeps both windows: close_other's timer is not of this part
        rview = Browser()
        rview.init(rid)
        rview.setBrowserSize(2000, 1000, 1)
        hits_sizes = list(hits.sizes)
        def picture(percent):
            presentation._handle_web_command(Command(action='pictureSize', percent=percent), None)
        picture(75)
        check(rweb.sizes[-1] == (2000, 1000, 1), 'nothing from inside the page\'s command', rweb.sizes[-1])
        fire(lambda d: d == 0)
        rweb.browserMove(100, 200, 0)
        rweb.browserMove(0, 0, -3)
        check(rweb.sizes[-1] == (1500, 750, .75) and rweb.moves[-2:] == [(75, 150, 0), (0, 0, -3)] and hits.sizes == hits_sizes
              and 'browserMove' not in vars(hits), 'the viewer\'s browser alone gets the smaller size, its mouse with it',
              (rweb.sizes[-1], rweb.moves[-2:]))
        rweb.report('onResized', 1500, 750)
        picture(100)
        fire(lambda d: d == 0)
        rweb.report('onResized', 2000, 1000)
        rweb.browserMove(100, 200, 0)
        check(rweb.sizes[-1] == (2000, 1000, 1) and rview.flash[-1] == ('resize', 0, 0) and rweb.moves[-1] == (100, 200, 0),
              'back at 100 %: the whole size, the bitmap asked for again', (rweb.sizes[-1], rview.flash[-3:]))
        picture(75)
        fire(lambda d: d == 0)
        controller.delBrowser(rid)
        controller.delBrowser(hits.id)
        nothing_left(rweb, rview, 'nothing of it on the closed viewer\'s browser')
        timers[:] = kept

        # ---- a client without these events and calls: the window still opens, each gap is said once ----
        del logs.records[:]
        del messages[:]        # the alarm of the window above that never became ready was a true one
        controller.kind = BareWebBrowser
        presentation._warned.clear()
        presentation.open_in_game(viewer, 'host=game')
        bare = controller.getBrowser(presentation._browser_id)
        try:
            controller.ready(bare.id)
            bare.onLoadEnd(bare.url, True, 0)
            bare.onLoadEnd(bare.url, False, 404)
            failed = None
        except Exception as error:
            failed = error
        fire(lambda d: d < 20)
        check(failed is None and logged('in-game window shown') == 1 and not messages,
              'a browser without the texture and resize events and without invalidateView still opens', (failed, messages))
        check(steps() == ['browser 1 created', 'ready', 'load end ok', 'load end FAILED (code 404)'],
              'what it does report is written', steps())
        warned = lines(logging.WARNING)
        check(len(warned) == len(set(warned)) and 4 <= len(warned) <= 7 and logged('could not be asked to draw again') == 1,
              'each thing it lacks is said once', warned)
        controller.delBrowser(bare.id)
        nothing_left(None, None, 'and nothing is left of that window either')
except Exception:
    import traceback
    check(False, 'the test ran to its end', traceback.format_exc())
finally:
    import shutil
    shutil.rmtree(temp, ignore_errors=True)
report.append('%d checks, %d failed' % (len(report), len(failures)))
report.append('ALL OK' if not failures else 'FAILED: %d' % len(failures))
text = 'exit %d\n%s\n' % (1 if failures else 0, '\n'.join(report))
RESULT = os.environ.get('BULLBA_PY27_RESULT')
if RESULT:
    with open(RESULT, 'wb') as stream: stream.write(text)
else:
    sys.stdout.write(text)
