# -*- coding: utf-8 -*-
"""The hangar behind the full-screen view left undrawn (Settings > Load > hangar behind full screen; 23.12.2026, BACKLOG 244):
BigWorld.worldDrawEnabled(False) while the view stands, True again on every way out. Whether it gives the game anything is not
known: a trial, drawn by default. READ in the client's bytecode (2.4.2.2), not seen in the game:

  * the client's own screens over the hangar pair the call the same way - False as they open, True as they go:
    fullscreen_video_view, lootbox_system/states, blueprint_screen (the last True only while still connected);
  * without an argument the call answers the present state (arena_info/listeners);
  * the hangar's space rules it: ClientHangarSpace.create and __destroy say False, __waitLoadingSpace says True every 0.1 s
    while the space loads. So nothing is asked before the space stands (HangarSpace.spaceInited, set after the last of them);
  * HangarSpace.destroy tells onSpaceDestroy BEFORE the space's own False, onSpaceCreate comes once the new space stands: given
    back at the one, taken again at the other. A battle and a lost connection go through destroy too
    (gui.shared.personality.onAccountBecomeNonPlayer); their events are heard besides, and the queue's.

A world the client has off itself is never touched: neither taken nor given back. One it turned off over ours cannot be told
from ours (the answer is the same False); none of its screens that do so opens from under our full screen.
All of it on the game thread; nothing here raises."""
from __future__ import absolute_import
import logging

LOG = logging.getLogger('local.armor_inspector')
LEAVING = ('onEnqueued', 'onArenaCreated', 'onAccountBecomeNonPlayer', 'onDisconnected')      # PlayerEvents


def hangar_space():
    from helpers import dependency
    from skeletons.gui.shared.utils import IHangarSpace
    return dependency.instance(IHangarSpace)


def player_events():
    from PlayerEvents import g_playerEvents
    return g_playerEvents


class HangarDraw(object):
    """`wanted()`: whether the hangar is to stay undrawn behind a full-screen view."""
    def __init__(self, wanted):
        self.wanted = wanted
        self.view = None        # the full-screen view that stands
        self.held = False       # the world is off by our call
        self.left = False       # a queue or a battle came: not taken again for this view
        self.heard = []         # (event, handler) we are on

    def stands(self, view):
        self.view, self.left = view, False
        self.take()

    def gone(self, view, why='the full screen is left'):
        if self.view is None or view is not self.view: return
        self.view = None
        self.give_back(why)
        self.deafen()

    def choose(self):
        """The setting changed, or the page said it again."""
        if self.wanted(): self.take()
        else:
            self.give_back('chosen in Settings')
            self.deafen()

    def close(self):
        """The mod goes."""
        self.gone(self.view, 'the mod is closed')

    def take(self):
        if self.held or self.left or self.view is None or not self.wanted(): return
        try:
            import BigWorld
            switch, space = BigWorld.worldDrawEnabled, hangar_space()
            self.listen(space)
            if not space.spaceInited: return        # it loads: onSpaceCreate asks again
            if not switch():
                LOG.info('Hangar behind the full screen: the game itself does not draw it now; left alone')
                return
            self.held = True
            switch(False)
            LOG.info('Hangar behind the full screen: not drawn')
        except Exception as error:
            LOG.warning('Hangar behind the full screen stays drawn (%s: %s)', type(error).__name__, error)
            self.give_back('it could not be left out')
            self.deafen()

    def give_back(self, why):
        if not self.held: return
        self.held = False
        try:
            import BigWorld
            BigWorld.worldDrawEnabled(True)
            LOG.info('Hangar behind the full screen: drawn again (%s)', why)
        except Exception:
            LOG.exception('Hangar behind the full screen could not be drawn again (%s)', why)

    def listen(self, space):
        if self.heard: return
        events = player_events()
        # all of them found before the first is taken: a missing one leaves the hangar drawn
        for event, handler in [(space.onSpaceDestroy, self.space_goes), (space.onSpaceCreate, self.space_stands)] + [
                (getattr(events, name), self.leave) for name in LEAVING]:
            event += handler
            self.heard.append((event, handler))

    def deafen(self):
        heard, self.heard = self.heard, []
        for event, handler in heard:
            try: event -= handler
            except Exception: LOG.debug('Hangar behind the full screen: a listener stays', exc_info=True)

    def space_goes(self, *_): self.give_back('the hangar is loaded again or goes')

    def space_stands(self, *_): self.take()

    def leave(self, *_):
        self.left = True
        self.give_back('a queue, a battle or the end of the connection')
