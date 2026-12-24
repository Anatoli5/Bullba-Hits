# -*- coding: utf-8 -*-
"""The replay player's picture drawn smaller and stretched by the game (Settings > Load > picture size; 23.12.2026, BACKLOG
244): the game's cost of a new picture of the page goes by its pixels (outputs/igb-delivery-2026-12-23), so the browser gets
fewer of them. READ in the client's bytecode (2.4.2.2's dumps, work/input-recon/dis, outputs/blue-window-2026-10-03), not run:

  * Flash Browser.draw -> Browser.setBrowserSize(width x appScale, height x appScale, appScale), kept as _Browser__size ->
    WebBrowser.updateSize(that tuple) -> the engine's resize(w, h, scale). With all three x k the page keeps its layout (w /
    scale CSS pixels) and is drawn at k of the pixels a side;
  * the engine's answer onResized(w, h) -> Browser.as_resizeS -> Flash loads the bitmap again when w or h is not the bitmap's
    (= the component's) or a new size of its own was sent before; onBgLoaderCompleteHandler gives it the COMPONENT's size, so
    a smaller one is stretched. Back at 100 % the two are equal and nothing of its own was sent: Flash would keep the old
    bitmap, so as_resizeS is called once more with a size that never fits (on_resized);
  * the mouse: Flash -> Browser -> WebBrowser.browserMove(mouseX x appScale, ..., 0) -> the engine's injectMouseMoveEvent, the
    wheel browserMove(0, 0, delta). browserDown and browserUp send no place of their own: an unfocused browserDown calls
    self.browserUp and self.browserMove with its own arguments. So browserMove ALONE is wrapped - scaling browserDown too would
    scale that move twice.

Only the one WebBrowser object given is touched (instance attributes over its two methods); at 100 % from the start nothing is.
The game's names stay out of here: presentation.py says which browser, when, and what is remembered."""
from __future__ import absolute_import
import logging

LOG = logging.getLogger('local.armor_inspector')
SHARES = (100, 90, 75)      # percent of each side; the page's select (playback.html #sel-picture) has the same
_state = {'broken': False}  # a failure: 100 % for the rest of the session, the warning written once


def scaled(value, k):
    """A number of the client x k, whole, of the type it came in (the engine takes what Flash sent)."""
    return type(value)(round(value * k))


def scaled_size(size, k):
    """updateSize's (width, height, scale) for a picture of k of each side."""
    return (max(1, scaled(size[0], k)), max(1, scaled(size[1], k)), size[2] * k)


class PictureSize(object):
    """One browser's. `component()`: its Browser view (_Browser__size, as_resizeS), None while there is none; `later(fn)`: fn
    on the game's next tick, never inside the page's own command."""
    def __init__(self, web, component, later):
        self.web, self.component, self.later = web, component, later
        self.k = 1          # wanted
        self.sent = 1       # of the last size that went to the engine: the mouse goes by it
        self.size = None    # the last size as Flash sent it
        self.awaited = None # the engine's answer (w, h) after which Flash may need its bitmap loaded again
        self.calls = {}     # name -> (our wrapper, the method under it, whether that one was an instance attribute)
        self.event = None
        self.failed = False

    def set(self, share):
        """The page's share of each side, in percent, from now on. False: it could not be done, 100 % holds."""
        k = 1 if share == 100 else share / 100.0
        if self.failed: return share == 100
        if k == self.k: return True
        try:
            if not self.calls: self.wrap()
            self.k = k
            size = self.size or getattr(self.component(), '_Browser__size', None)
            LOG.info('Bullba Replays picture size: %d %% of each side%s', share, '' if size else ', from the first size on')
            if size: self.later(self.send)
            return True
        except Exception as error:
            self.fail(error)
            return False

    def wrap(self):
        for name, change in (('updateSize', self.resize), ('browserMove', self.move)):
            under = getattr(self.web, name)
            if not callable(under): raise TypeError(name)
            call = self.passing(under, change)
            self.calls[name] = (call, under, name in vars(self.web))
            setattr(self.web, name, call)
        event = self.web.onResized
        event += self.on_resized
        self.event = event

    def passing(self, under, change):
        """The client's call with `change`d arguments; as it came at 100 % and after any failure."""
        def call(*args, **kwargs):
            if not self.failed:
                try: args = change(args)
                except Exception as error: self.fail(error)
            return under(*args, **kwargs)
        return call

    def resize(self, args):
        size = self.size = args[0]
        if self.k == 1:
            self.sent = 1
            return args
        small = scaled_size(size, self.k)
        self.sent = self.k
        return (small,) + args[1:]

    def move(self, args):
        if self.sent == 1: return args
        x, y = args[:2]
        return (scaled(x, self.sent), scaled(y, self.sent)) + args[2:]

    def send(self):
        """The last size again, at the share wanted now."""
        if self.web is None or self.failed: return
        try:
            size = self.size or getattr(self.component(), '_Browser__size', None)
            if not size or self.sent == self.k: return
            self.awaited = scaled_size(size, self.k)[:2]
            self.web.updateSize(size)
        except Exception as error:
            self.fail(error)

    def on_resized(self, width=0, height=0, *args):
        """The engine has the new size (reports of older sizes may come first)."""
        try:
            want = self.awaited
            if want is None or abs(width - want[0]) > 1 or abs(height - want[1]) > 1: return
            self.awaited = None
            size, view = self.size, self.component()
            scale = float(size[2])
            if view is not None and abs(width - size[0] / scale) <= 1 and abs(height - size[1] / scale) <= 1:
                view.as_resizeS(0, 0)
        except Exception as error:
            self.fail(error)

    def fail(self, error):
        """One warning; the client's calls as they were, the picture whole again."""
        if self.failed: return
        self.failed = _state['broken'] = True
        LOG.warning('Bullba Replays picture size could not be changed (%s: %s); 100 %% until the game is started again', type(error).__name__, error)
        size, shrunk = self.size, self.sent != 1
        self.k = self.sent = 1
        web = self.web
        self.close()
        if shrunk and size:
            try: self.later(lambda: web.updateSize(size))
            except Exception: LOG.debug('Bullba Replays picture size: the whole size', exc_info=True)

    def close(self):
        """Everything put on the browser is taken off."""
        web, self.web = self.web, None
        for name, (call, under, own) in self.calls.items():
            try:
                if vars(web).get(name) is not call: continue    # wrapped over since: ours passes the call on
                if own: setattr(web, name, under)
                else: delattr(web, name)
            except Exception: pass
        event, self.event = self.event, None
        if event is not None:
            try: event -= self.on_resized
            except Exception: pass


def fitted(picture, web, component, later, share):
    """The browser's PictureSize at this share: `picture`, or a new one when it is another browser's. None while the share was
    100 % all along: nothing of the client is touched then."""
    if picture is not None and picture.web is not web and not picture.failed:
        picture.close()
        picture = None
    if picture is None:
        if share == 100 or _state['broken']: return None
        picture = PictureSize(web, component, later)
    picture.set(share)
    return picture
