# Changelog

All notable changes to Bullba Hits, newest first. Client: World of Tanks PC NA 2.4.2.2 from 1.56 on, 2.4.2.1 from 1.47 on, 2.4.2.0 from 1.35 on, 2.4.1.1 from 1.05 on, 2.4.1.0 from 1.02 on, 2.4.0.2 from 0.9.3 on, 2.4.0.1 #950 from 0.7.6, 2.4.0.0 #945 before.

## 1.77 (2026-12-24)

- Replays: a new fog look, game + near fog: the game's own fog for the distance, with fog of ours just beyond the map's border, where the game's is thin; it fades out farther away and takes the colour of the game's fog.
- Replays: the fog editor has a new switch, game's fog: it lays the game's own fog over any look of yours. The haze on the sky is then the game's too. The look game opens in the editor with this near fog as its start.

## 1.76 (2026-12-24)

- The installer (Setup.exe) no longer stops with an error when a Bullba Hits or Bullba Replays window is open: the window goes on, and the new program is there the next time you open it.
- Replays, in the game: Settings > Load > pictures a second is 30 by default now, it was auto. Auto stays as a choice; a stored auto was the old default and becomes 30 once. A 60 or 40 you chose stays.
- Replays, in the game: the window size buttons in Settings now change the open window in the trial window too (window by: game's new view). Before, a new size was taken only when the window next opened.

## 1.75 (2026-12-24)

- Replays, in the game, a trial: Settings > Load > window by opens the window of Bullba Replays in the game's newer way of showing a web page, to compare the two with Measure. The page has the same size as in the old window. For now it is a plain window: move it by its title bar, close it by its cross; it opens in the middle each time, takes a new size when it next opens, and closes when you enter a queue or a battle. The old way stays the default and opens by itself when the new one does not.

## 1.74 (2026-12-23)

- Replays, in the game: Settings > Load > pictures a second has a new choice, auto, and it is the default now. It starts at 40 and goes by the game's own frames a second: down to 30, 20 or 15 when the game shows fewer frames than that, up to 60 when the game has clear room; a rate that did not work is tried again only after a long wait. A 40 or 30 you chose before stays; a stored 60 was the old default and becomes auto once. The cost readout shows the rate in use.
- Replays, in the game: Settings > Load > hangar behind full screen: "not drawn" makes the game leave out its hangar while the full screen covers it. A trial, drawn by default; how much it gives is not known yet.

## 1.73 (2026-12-23)

- Replays, in the game: Settings > Load > picture size (100, 90 or 75 %) draws the page with fewer pixels and lets the game stretch it to the same place; 100 % is the default.
- Replays, in the game: Settings > Load > pictures a second (60, 40 or 30) sends the game fewer new pictures while something moves; the battle's clock, the camera and the mouse keep their speed.
- Replays, in the game: the cost readout shows the game's own frames a second (game fps), and while it is on game.log gets a line every 3 seconds with the frame rates, the picture's size, the camera and what is drawn.
- Replays, in the game, a trial: Settings > Load > full screen by opens the full screen in the game's newer way of showing a web page instead of the old one, to compare the two with Measure. The old way stays the default and opens by itself when the new one does not; picture size has no effect in the new one.
- Replays: Measure has two more rows, only the lower half of the picture changing and only two thin strips at its top and bottom edges, and says whether it ran in the window, in full screen or in full screen by the new view. The sentence under the table gives the measured times only.
- Replays: a scene in which nothing moves is no longer drawn over and over while the cost readout is on, after a shot view was opened, or when the battle is paused while a tree falls or a shell bounces; the readout then says "still, not drawn" and keeps the figures of the last pictures. In the Bullba Hits program or a web browser, a window you are not working in stops drawing a still scene altogether half a minute after the last change; a playing battle goes on.

## 1.72 (2026-12-23)

- When the game's own browser refuses to open Bullba Hits or Bullba Replays (a game without a modpack), the window no longer stays on "loading content": the mod offers to open the page in the Bullba Hits program, or in your web browser when the program is not installed.
- When the game's browser has no 3D, both pages say so and offer the same.
- Bullba Hits opened outside the game this way shows the vehicle you asked for, also when its window is already open.
- The hangar buttons of Bullba Hits and Bullba Replays no longer need a modpack: the installer adds the two open-source mods they stand on (ModsList 1.8.0, OpenWG Gameface 1.2.2) when the game has none.
- Replays: Settings > Load > Measure plays one moment of the battle over and over for about half a minute, each time with one part left out (shadows, vehicles, trees, the map, half the picture's size, no new picture at all), and shows in a table what each part costs, with the game's own frame rate; the same figures go to game.log.

## 1.71 (2026-12-22)

- Replays: a click on the ground no longer moves the camera: it stays where it stands and turns until that point is in the middle of the view; the point is then what the camera turns around.
- Replays: Settings > Load > far forest is a slider now, 0 to 100 % of the density the game gives the forest round the map (default 100 %).
- Replays: Settings > Load > object detail is off by default.
- Replays: a fog editor. The curve button beside Settings > Surroundings > fog look opens the curves of the fog over the bottom of the scene, which follows every change at once; your own looks are kept as slots of that list, the same in the game and in the program.

## 1.70 (2026-12-22)

- Replays: a new block Load in Settings holds everything that costs the graphics card something - shadows, crowns, object detail, ground decals, how far beyond the border, far relief and far forest - with the cost readout that shows the frame time.
- Replays: the far relief switch works under every fog look (before, it was locked unless the look was custom) and is on by default.
- Replays: houses that lacked their upper floors (Campania) are whole, and models that wore another model's textures on six maps wear their own.
- Replays: brick, plaster and tiled walls are drawn with all their materials mixed as in the game - plaster worn to the brick, dirt, colour shades - instead of one flat texture; roofs, sheets and ruins seen from behind no longer vanish; on the nine maps that have window glass it is drawn dark and see-through.
- Replays: houses and objects near the camera are drawn with finer shapes; Settings > Load > object detail sets how far (default 100 m, 0 = off).
- Replays: the leaves of trees and bushes are twice as sharp, and trees far from the camera keep their crowns instead of thinning out.
- Replays: the edge of every map is drawn as the game has it, with the surroundings on and off: the cliffs, slopes, mountains and houses at the edge and round the map; before, trees hung in the air there and smeared walls showed. Each prepared map is copied and built again once.
- Replays: the land round the map (Settings > Load > far relief) is finer: its hills keep their shape, are shaded and show the game's own ground patterns; 13 maps got the right ground there.
- Replays: the forest and houses the game grows round the map are drawn on that land; Settings > Load > far forest turns them off.
- Replays: the haze uses each map's own numbers from the game; before, nearly all maps had Prokhorovka's. With the surroundings off, where the haze goes into black, it is never denser than before.
- Replays: a new fog look, game: the game's own fog of the map, with the sun's glow in it.
- Replays, first person from a vehicle: the vehicle under the centre mark is outlined, as in the game - red for an enemy, green for an ally.
- Replays: a vehicle's outline is its outer contour alone, without the lines inside it.
- Replays: vehicles the game did not draw are shown muted, like the minimap's ghosts: a spotted one that is out of range moves by its minimap places, one no longer spotted stands faintly at its last known place with how long ago that was. Two switches in Settings > Vehicles; a click on such a vehicle's tile takes the camera to it.
- Replays: the flags on the team tiles have an opacity of their own again, whatever Panel opacity is, and lie at the inner end of the tile beside the state mark; Settings > flag side puts them back at the outer end.
- Replays: the first person button is shown only for a vehicle whose first person works - not on a destroyed vehicle or one out of range.
- Replays: the ground follows the game's own height map exactly and no longer stands in front of rocks and cliffs; its picture is twice as sharp, and it takes fewer triangles than before.
- Replays: the ruts, puddles, paving, rubble, leaves and flowers the game lays on the ground are shown (Settings > Load > ground decals, on by default).
- Replays: Ensk's ground is no longer dark - its light was missing.

## 1.69 (2026-12-22)

- Replays: the menus, the panels, the team tiles and the shot rows are now equally see-through, all set by Panel opacity; Control shading (was Tile shading) is only for the fields and buttons lying on a panel.
- Replays: a destroyed vehicle's tile, and one out of sight, keeps its background and readable names; only its tier, class icon and shots button are dimmed.
- Replays: pointing at a tile in the team lists outlines that vehicle on the map; destroyed vehicles are outlined too.
- Replays: the player's and the vehicle's names stay over a destroyed vehicle, dimmed and without the HP bar.
- Replays: Lakeville shows the game's own mountains round the map with the forest standing on them (with Surroundings on).
- Replays: the far trees on Lakeville, and fences, street lamps, flowers, nets and other objects with see-through textures on every map, are cut out as in the game instead of drawn as solid boards. Each map is prepared again once.
- Replays, first person from a vehicle: the sight's centre mark and the live aim circle are shown - recorded for your own vehicle, an estimate (dashed) for the others; where there is no circle (automatic guns, vehicles with a second mode, artillery) the bar says why.
- Replays: the flags on the team tiles are shaded too, following Panel opacity - names stay readable on light flags.

## 1.68 (2026-12-22)

- Replays: a new map is prepared faster in the game - its files are copied in less time, and some maps (Westwall, Murovanka) are no longer copied twice.
- Replays: a map saved in the shared folder is always opened from there, in the game and in the program.
- Replays, the Maps list: after a game update the "prepared" mark is right at once - a saved map whose files did not change stays prepared without being opened first, a changed one does not.
- Replays: saved maps whose game files have since changed are deleted, so they no longer take up disk space.
- Replays: every prepared map is now saved into the shared folder (before, only Prokhorovka was): a map prepared in the game opens in the Bullba Hits program without being prepared again, and the other way round.
- Replays: after a game update a saved map whose files did not change opens without being built again, and a map whose files changed is prepared anew instead of showing the old one.
- Replays in the game: a map already built by watching a replay is marked as prepared in the Maps list and opens from it at once, without asking the game for its files first.
- Replays, the Maps list: whether a map is prepared is an icon now (a full, half or empty circle) with a tooltip, not words on every tile.

## 1.67 (2026-12-21)

- Bullba Hits: fixed 1.66 showing no vehicle and the message "aimRecorded is not a function".
- Bullba Replays: the other folder of replays can be chosen and changed everywhere - "Choose folder..." ("Change folder..." once there is one) always stands beside the folder's button. In the game's window it opens a folder browser: Downloads, Desktop, Documents, the game's folder and the drives to start from, a click enters a folder, each folder shows how many replays it holds, and "Use this folder" lists it. A remembered folder that is gone says "(not found)" on its button.
- Bullba Replays, the Maps list: every map now says what kind it is. Random battle maps come first (with a note where Onslaught is played too), then the Onslaught-only night maps, then the maps made for special modes, named by their mode: Stories (Westwall, Lauerberg, Omaha Beach...), Steel Hunter, Last Stand, Winter Raid. The special ones can be hidden with one button, and that is remembered.
- Bullba Replays, the Maps list: a map shows whether it is already prepared on this computer (opens at once) or will be prepared on its first opening.
- Bullba Replays, the Maps list: the modes on a map are a selector - one is always lit, and a click on the map opens that one; a click on another mode opens the map in it at once. The mode you opened last for a map stays selected.
- Bullba Replays with nothing open: one list instead of two - the screen shows the replays or the maps with the Game replays / other folder / Maps line above them, and the heading no longer drops a second copy of the same list over it.
- Bullba Replays in the game: a map opened from the Maps list and prepared before opens without asking the game for its files again.

## 1.66 (2026-12-21)

- Bullba Replays in the game's window lists the other folder of replays too: the folder chosen in the Bullba Hits program (for example Downloads) is offered in the battle menu beside Game replays, its replays open and play from where they lie, and switching between the two in the game is remembered for the program as well. With no folder chosen yet, the menu says it is chosen in the Bullba Hits program.
- Bullba Replays: the battle menu has a Maps list beside the replays - open any of the game's maps with no replay and look around it freely. A map with several modes (Standard, Encounter, Assault, Onslaught...) shows them on its row: each draws that mode's bases, spawn areas and the objects the game shows in it, and Onslaught's smaller play area where it has one. Night and event versions of a map are maps of their own. Works in the game and in the Bullba Hits program.
- Outside the game the top line keeps only the full-screen button (the window's own frame sizes and closes it); in the Bullba Hits program that button and F11 now really fill the monitor the window is on, and Esc, F11 or the button bring the window back as it was.
- Bullba Replays: double-click a vehicle - in the scene or its tile in the team lists - to watch the battle in first person from its gun: the camera sits where the game's sniper view does and looks where the gun looks as the battle plays and when you drag the time bar; the wheel zooms. Your own vehicle uses the replay's own camera and zoom while you were in the sniper view; any other vehicle or moment is rebuilt from where its gun pointed, and the sign at the top says so. Esc, Leave, or a drag returns to following the vehicle. While a vehicle is followed, an eye button beside its tile in the team list does the same; it is lit while the first person is on.
- Bullba Replays: a click on the ground turns the camera onto that point - it becomes the point the camera looks at and turns around - and stops following a vehicle. A click on a vehicle still follows it; a drag still turns the camera; a click outside the battle area does nothing.
- Bullba Replays: the vehicle under the mouse pointer is outlined, as the game outlines a target: green for allies and your own vehicle, red for enemies. Wrecks are not outlined.
- Bullba Hits: the vehicle whose armour is shown (the target) now has its own Config too - the Config button in the first line of its characteristics panel - so two vehicles can be compared in the same loadout, for example both at maximum. It is the same Config as the shooter's: presets, equipment, directive, consumables, crew skills, paint, field modification. What the target really had in the battle is not recorded, so its Config says what is assumed (for example five tankmen where the record does not carry its crew).
- Bullba Hits: Config now has an On / Off switch beside its button on each panel. Off is the stock - no equipment, directive, consumables, crew skills, paint or field modification; On counts the loadout you set in Config. The gun and turret are never reset by it. The switch and the Config button light up while Config is on. A vehicle you have never set up opens on On with its real build where the game recorded one - your own vehicle, with the build it had in the garage or in the battle (the switch's tooltip says which) - and on Off, the stock, where no build is recorded (another player's vehicle, a vehicle you never had). Editing its Config or picking a preset turns it on; Off, once you choose it, stays Off.
- Bullba Hits: a vehicle now keeps its own Config and its own gun and turret on either side: swapping the shooter and the target no longer changes its figures (before, a vehicle put on Stock showed other figures after the swap).
- Bullba Hits: the field modification's levels now open in order, as in the game: switching a level on switches on the levels below it, switching one off switches off the levels above it.
- Bullba Hits: the camouflage paint is no longer a fourth box among the consumables (it looked like a fitted consumable while off): it is a "Camouflage paint" switch with On / Off under its own Concealment heading in Config. It adds only the paint's concealment bonus to the concealment figures.
- Bullba Hits: each field modification's choice has a small "i" in its corner: click it to see what that modification changes, without switching it.

- Bullba Replays: a shot of yours that hit no vehicle now shows the vehicle that was under your crosshair when you fired - named in the shot view's title ("no hit · aimed at ..."), outlined, the camera's focus and with its armour painted as for a hit, also when it stood behind an obstacle. It reads as aimed at, never as hit: no hit line, no damage. When the crosshair was on no vehicle (the ground, a wall, the sky) nothing changes. If you hit another vehicle than the one under the crosshair, the title names the one aimed at too. Replay-made battles are prepared again once, the first time you open each.
- Bullba Replays (the Bullba Hits program): switching the battle menu to another folder no longer leaves the open battle in that folder's list as a half-empty row - the list holds only that folder's replays; the heading still shows the open battle with its vehicle and says which folder it is from.
- Bullba Replays: what belongs to the shot under the pointer is now easy to see over a bright scene - its team tiles, its rows in the open shots list and its shot marks take a solid lighter fill, a light frame and an orange bar on the side opposite the team stripe (the same look when you point at a tile, a row or a mark). Before, a faint grey was lost on the see-through panels.
- Bullba Replays: the team tiles are calmer - the HP no longer fills the whole tile; the coloured stripe at the tile's edge now shows it, bright for the HP left and dim for the HP lost (all dim once the vehicle is destroyed), and the destroyed vehicle's cross is a quieter red.
- Bullba Replays: on a team tile the tier and, under it, the vehicle type now stand in a narrow column at the tile's outer end, the name and the player beside them; the nation flag lies at that end, starting after the column, so its emblem no longer meets the tier.
- Bullba Replays: the drop-down fields, buttons and the opened drop-down lists in the game now follow Settings > Panel opacity like the rest of the panels instead of staying solid. New: Settings > Panels > tile shading - how much darker the tiles, fields and buttons are than the panel they lie on (100 % = as before, 0-200 %).
- About 360 MB of disk space freed: leftover map files of the 3D replay's first version (in the mod's mapraw folder: the res folder and the old files of the index folder), never read since 1.12, go once to the mod's recycle folder (mods/configs/local.armor_inspector/recycle/mapraw/); empty it when you like. Maps already prepared are not affected.

## 1.65 (2026-12-21)

- Bullba Replays in the Bullba Hits program (outside the game): it can list replays from another folder, for example Downloads - the battle menu now starts with Game replays / your other folder to switch the list, and Choose folder... to pick that folder. A replay file dropped on the Bullba Replays icon or on its open window plays at once, and its folder becomes the other folder. Replays from another folder are only read: never renamed, moved, kept or removed by the replay limit.
- Bullba Replays: the team tiles, the shot marks and the small buttons beside them now have the same density as the tiles inside the menus and follow Settings > Panel opacity; before, the tiles were more see-through than the menus and the buttons were nearly solid.
- Bullba Replays: on Paris the ground is no longer black over the south part of the map, and its colours sit where they belong on the rest of it. Paris' prepared map is built again once, the first time you open a battle on it; other maps are not affected.
- Bullba Replays: every battle in the battle list now shows its mode's short tag beside the team sizes - for example RB 15×15 for a Random Battle, ON 7×7 for Onslaught; hover the tag for the mode's name.
- Bullba Replays: in Onslaught the enemy vehicles that appear during the battle now show their player's nickname in the team lists and over the vehicle; before, only your own team was named.
- The installer now asks before putting in what is optional: the Bullba Hits program (opens Bullba Hits and Bullba Replays outside the game) and, only with it, a desktop shortcut for each - all ticked by default. The script installer asks the same in its window (Enter means yes) or takes `-Program`, `-HitsShortcut`, `-ReplaysShortcut` yes/no. Unticking something removes nothing already installed; the pages themselves are always installed.

## 1.64 (2026-12-19)

- Bullba Replays: turning Surroundings on now shows a ready look - the game's sky, haze toward the horizon and the far relief - instead of a black sky. Settings > Surroundings > fog look offers "default" (this look) and "custom" (your own sliders, as before). The Surroundings switch itself stays off until you turn it on.

## 1.63 (2026-12-19)

- Outside the game Bullba Hits and Bullba Replays now open in their own program window and are never asked for the game folder again: the installer puts a small program (`app\BullbaHits.exe`, Microsoft Edge WebView2) into the mod's folder and makes two desktop icons, Bullba Hits and Bullba Replays. The program knows where the game is from where it is installed. Saving prepared maps follows the same "allow saving" choice as before. Without the WebView2 Runtime (it is part of Windows 11) the program offers to open the page in the browser, as before.

## 1.62 (2026-12-18)

- Bullba Replays: a map no longer fails to open with "plant kind product missing". Since 1.58, once a map had gone into the shared map store, the trees it shares with other maps were removed from the page's own memory, and those other maps could not be shown. The trees are kept now, and a prepared map that lacks anything is built again instead of stopping on an error.

## 1.61 (2026-12-18)

- Bullba Hits outside the game asks for the game folder, as Bullba Replays does (with a "Not now"); the battles recorded by the mod are listed meanwhile. Once the folder is allowed, the battles that exist only as replays join the list and the newest battle opens - unless you already chose a battle or a hit, or a link named one.

## 1.60 (2026-12-18)

- Bullba Replays shows its own version on the top line, as Bullba Hits does; the version of the mod that wrote the records is added only when it differs.
- Outside the game, before the game folder is allowed, the replay list also holds the replays this browser has already seen: a battle played while the mod was not in the game stays in the list.

## 1.59 (2026-12-18)

- A battle built from its replay alone (the mod was not in the game during it): a shot that hit a vehicle is tied to its hit again - the shot's view in Bullba Replays shows the armour map on the target with the vehicle held where the game had it, and the row's link opens that hit in Bullba Hits. Before, such shots were shown as if they had hit nothing.
- Bullba Replays shows the Bullba Hits icon on its browser tab.

## 1.58 (2026-12-18)

- A battle's stored files now leave together with its replay, under the same limit of 100 replays; starred replays keep theirs. Old battles that have no replay any more are moved once to the mod's recycle folder (disk space is freed when you empty it); the hit statistics collected from them stay.
- Maps prepared once are saved in the mod's folder and reused by the game and by browsers outside it; a new battle mode or surroundings on a known map builds only what is new. Outside the game the folder request has one tick for saving prepared maps; without it the page only reads.
- Replays and Hits outside the game read the game's packages in far fewer reads: one package index per browser, kept between visits, and a map's files read in grouped ranges.
- When a game update removes a temporary mode (an event such as Fort Rush or Halloween), Bullba Hits tells you once in the hangar and offers its replays, battle data and prepared maps in Bullba Replays > Settings > Replays, with their size. Nothing is removed unless you choose Move to recycle: the files go to the mod's recycle folder, and disk space is freed when you empty it. Replays kept forever are moved only if you tick them; your own replays are never moved; hit statistics are kept. Keep all stops the question; the move stays available there any time.
- Replays and Hits outside the game: the replay list opens with every battle's full tile at once. Replays already known - from the game's own list or from your last visit - are not read again; only replays added or changed since are read, once. The list also stays up to date after each battle with both windows closed.
- Replays and Hits outside the game open a battle faster: a battle opened before is not read from its replay file again, a replay already opened in Replays or Hits is decoded once instead of five times when the other page builds it, and a vehicle found later updates the hit points without rebuilding the battle.

## 1.57 (2026-12-17)

- Replays outside the game: a map is no longer read from the game files in full every time. What the browser already keeps of the map's objects, plants and textures is left out - turning Surroundings on for a map opened before, and opening further maps that share objects, reads far less.
- Replays outside the game: each opening now leaves a record of how long every step took (finding the battle, the replay, the map with its reads from the game files, the vehicle models, the scene). Hover the map's name at the top of Settings to see the last one; the browser console has it too. In the game this record was already written to the game's log.

## 1.56 (2026-12-17)

- **Client 2.4.2.2:** the mod is built for World of Tanks PC NA 2.4.2.2 and installs into `mods\2.4.2.2`; your recorded battles are kept. The two vehicles the update added (W-A-F Wheels, Tornrigg) are known by name.

## 1.55 (2026-12-17)

- Hits, shooting emulation: an improved autoreloader (AMX 29 Bélier, Progetto 54 and 66, Bisonte C45, Stone Sentinel, Toro, Rinoceronte) no longer gets its spent shell back within seconds of a single shot. From a full magazine the shell takes its standard time; a shot while a shell is loading cuts the next load, the more the longer that shell has been loading (Bélier: by up to 75 %).
- Hits: Config now stands on the first line of the shooter's characteristics panel, between the mode button and the panel's switch, under the panel's one "?". The switch grows the same panel into all the characteristics and back; with both panels grown they share the room and no longer cover each other (the extended view was drawn across and under the other vehicle's panel). Each panel opens as it was left, short or extended.
- Hits: a shell that went through the gun, a track or another screen no longer ends there on the picture: a dashed line shows its way on - to the main armour behind, or past the vehicle when there is none. The game names only the damaged module as the place of such a hit, so the armour the shell reached next was not shown, even on hits that cost HP.
- Hits: the dashed flight of a shell now always ends at its arrowhead - in the scene rebuilt from the replay the two stood apart, up to tens of centimetres, which looked like two different shots.

## 1.54 (2026-12-17)

- Replays and Hits: in some battles the hits on your own vehicle came out of the replay without their damage direction, critical hits and fire - the replay held them, the reader lost them; they are read now. A shell that ends on a wall or building piece of some maps ends there instead of having no end.
- Hits: a battle without a Bullba Hits record of its own is built from its replay when you open it, and kept by the page; outside the game the battle list also shows every replay of the game folder you gave.
- Replays outside the game: open `Replays.html` in the Bullba Hits folder in Chrome or Edge, choose the World of Tanks folder once (the page shows which one and refuses a wrong one), and any replay of the game's replays folder plays with the game closed - its battle, its map and every vehicle read from the game's own files (a vehicle not read yet stands as a box for a moment and is drawn as soon as it is read; later visits have them at once), and the shot view and the jumps between Hits and Replays work for these battles too. The page only reads the folder.
- Hits: a battle built from a replay of another game version says so - its armor, gun and shell figures come from the installed version's files and may differ from the battle's.

## 1.53 (2026-12-15)

- Hits: right after a battle the mods list button opens that battle's hits again when its vehicle is still selected in the garage (client 2.4.2.1 made it open the vehicle list).

## 1.52 (2026-12-14)

- Hits and Replays: one top line in both pages - the Hits / Replays buttons with the page's name and version, the battle tile with its list, the page's quick settings, Settings, the window buttons and help; the Hits / Replays buttons switch pages.
- Hits: the header strip is gone; its Settings open from the top line in blocks, with a Status block holding the statistics log and the preparation bars, and the preparation's question opens under the Settings button.
- Hits: the button that opened the selected hit in Replays is now the top line's Replays button.
- Replays: the top line's Hits button opens Bullba Hits on your last shot before the moment shown (or your first shot), as the shots list's own link does.
- Hits and Replays: the window buttons are the same in both pages - smaller, larger and full screen - and the window size is one setting for both; Hits can go full screen.
- Hits and Replays: the game window's title shows the page's name with the version.
- Hits: the shooter's row now stands at the top of the scene and the collision model's row at the bottom; the shooter's characteristics panel is in the top right corner, the target's at the bottom right.
- Hits: the shell chips above the scene are gone - the shooter's shell icons choose the shell (all his shells, also without the shooting emulation) and carry the chips' marks; beside them the chosen shell's name and one shell type button that opens the four types; under them penetration, calibre and alpha.

## 1.51 (2026-12-13)

- Replays: in a vehicle's shots list an arrow now leaves its own direction alone - tap ↙ and only incoming stays, tap it again and both are back.
- Replays: a shot's scene in the shot view now pauses with Space and steps with the time bar's wheel while the camera flies along the shot, a shot that hit nothing included; the scene plays on until the shell has landed and the camera has arrived, then stops.
- Replays: an Onslaught battle now shows the mode's capture points on the map - a circle of each point's real place and size with the game's own marker of its action (artillery strike or recon) above it. While a point is captured an arc fills in the capturing team's colour; a recharging point dims and counts down its seconds. An artillery strike shows its circle on the ground in the team's colour from the call until it lands, and a recon use marks the vehicle that called it when the replay names it.
- Replays: in a shot's scene the thick dashed circle (where the server's gun pointed as the shell left) now stands where Bullba Hits draws it: the shell's point lies in it as far from its centre as in Hits, from the shot to the end of the scene and wherever the camera is - a shot into the ground or a wall included, where the circle used to drift far off the shell's end.
- Hits and Replays: the thick dashed circle is now drawn only where the record tells which server aim update the shell left by, and from that update: a burst's later rounds take the update just after the shot (their shells fell outside the old circle). Where the record does not tell - the gun turned between the update before the shot and the one after it, the vehicle moved on in that tick, a salvo, or a dispersion too small to draw - no thick circle is drawn, and the ⚠ beside the circle tile says why (it used to mark such a circle "one tick uncertain").
- Hits: turning the turret or the gun with the mouse now draws one turret where you have turned it - the grid lines of the old position (most visibly a second barrel) no longer stay on screen while you drag.
- Hits: the mods list button now opens on your last battle's hits when the vehicle selected in the hangar is the one you played it in; with another vehicle selected (or no battle yet) it opens on the vehicle list as before.
- Hits: the target's spall-protection switches (liner, field modification, driver skill) now show exactly while an HE shell is drawn in the damage display and stay through any number of picks - they no longer appear for another shell and vanish after one pick. Folded into a button, it now reads "Target" instead of "Modifiers".

## 1.50 (2026-12-10)

- Hits: the characteristics panel now follows the vehicle's mode button: with an ability, stance or mode on (the rocket booster, for one), the figures it changes show their changed values and are marked; off, the plain figures return.
- Replays: the "fog look" row in Settings > Surroundings no longer shows when there is no looks file.

## 1.49 (2026-12-09)

- Hits: a shot that bounces inside the vehicle and stops at a second plate is now drawn as one connected tracer: the second stretch leaves from the first contact and turns at the bounce, instead of a separate dashed line that started beside the first contact.

## 1.48 (2026-12-09)

- Hits: a battle rebuilt from its replay alone now shows each hit's shooter, shells and heat map the way a live-recorded battle does.
- Replays: the fog beyond the map no longer shows creases at the map's corners - it now rounds each corner and lies there as evenly as along the sides.
- Replays: the drawn sky no longer has a grey band of its own above the horizon: the grey there is now only the fog's haze on the sky (Settings > Surroundings > on the sky). This shows with the sky set to drawn, or with the game sky at a picture share below 1.

## 1.47 (2026-12-02)

- **Client 2.4.2.1:** the mod is built for World of Tanks PC NA 2.4.2.1 and installs into `mods\2.4.2.1`; your recorded battles are kept.
- Replays: the camera can fly over the map again with the wheel rolled far out. The limit now holds the camera itself, not the point it looks at: the camera stays within half the map's size beyond the drawn ground, and the point it looks at and turns round is free. At the limit a pan, W A S D, turning or the wheel slide the camera along it instead of stopping. Following a vehicle and the shot view keep their own camera.
- Replays: the map's haze is drawn again. In 1.46 it was not drawn whenever Settings > Surroundings > picture share stood at about 0.55 or more (its default is 1), and with the haze reach "everywhere" the far relief, when on, was faded out at the map's edge.

## 1.46 (2026-11-30)

- Replays: the camera no longer flies off the map. The point it looks at and turns round stays over the drawn ground (the battle area and the strip drawn round it); at the edge a pan slides along it instead of stopping, and the camera itself may still turn and zoom out beyond. R / F keep that point between the ground and 500 m above it. A view saved beyond the edge glides back onto the map.
- Replays: Settings > Surroundings has a slider of its own for how high the fog's haze rises on the sky ("on the sky", in degrees above the horizon: at that height the haze has thinned to a third; 12° by default, from 1° to 45°). The drawn sky's own grey band above the horizon follows it too: at 12° it looks as before, lower presses it down, higher lifts it; the game sky's picture keeps its own. Lower it to see more blue sky above the horizon; the fog on the ground, and where it meets the sky at the horizon, stay as they are. The fog's start, gradient and height no longer change the haze on the sky.
- Replays: the Surroundings sliders start at the fog tuned in the game on 1.45 - density 0.91, start 0 m, gradient 100 m, height 210 m, fog brightness 0.55, sky brightness 0.65. A slider you moved keeps your value. The surroundings switch, the sky and the far relief stay off by default.
- Replays: the map's haze in Settings > Map has two rows under it: reach - map only (the default, as on 1.45) or everywhere (along the whole view from the camera, as before 1.45: far things dimmed more than near ones, but a camera far out past the border sees the map through a thick haze) - and strength (0 to 3 times the map's own haze, 1.0 by default). Both are off while the haze is off.
- Replays: five Map settings - haze, its reach and strength, outside and how far - are kept apart for the surroundings switch off and on, marked ⇄ in Settings. Change one and it is kept for the state the switch is in; a toggle of the switch brings back the other state's. They start as 60 m, dimmed and haze on with the surroundings off, and the map's end, as is and haze on with them on; after the update the state the switch is in keeps what you had. A toggle opens the map again (once) when the two states differ in how far.

## 1.45 (2026-11-29)

- Replays: the team tile's nation flag lies at the tile's inner end, behind the state mark, and fades in toward the name - as on Bullba Hits' vehicle tiles; one flag per tile. Settings > Panels has two sliders for it, flag strength and saturation (0.50 each by default). The tier numeral and the class icon of the team tiles are larger.
- Replays: a destroyed vehicle stays a wreck where it died until the battle's end, as in the game - also when the replay drops it as it falls out of view, and also when it was destroyed out of view and its wreck came into view later. A vehicle whose crew was lost (drowned, crew knocked out) no longer comes back alive or turns into "not spotted": its tile says destroyed from its death on. A vehicle destroyed where the replay never had it in view still has no wreck drawn (its place is not known); its tile says destroyed.
- Replays: one "surroundings" switch on the top line, in place of the sky choice, turns everything drawn round the map on or off at once. Off (the default) is the plain look: no sky, no fog, no far relief, the map fading into black. On shows the Surroundings block of Settings as set there. The sky choice (off / drawn / game) is now the first row of that block. Whoever had a sky on keeps it, with the switch on.
- Replays: the map's own haze (Settings > Map: haze) lies only over the map. A camera pulled back past the map's edge no longer looks at the map through kilometres of haze: it sees the map as from its edge. From above the map nothing changes.
- Replays: the fog beyond the map (experimental) never lies on the map any more, wherever the camera is - also with the camera pulled back past the map's edge. How much fog a place gets depends only on how far beyond the border it lies. The fog lies on the ground: dense low, thin high, so hills rise out of it. Far out it turns into a haze in the sky's horizon colour. Settings > Surroundings: fog (its strength), start (how far beyond the border it begins, 400 m by default), gradient (how wide the passage from clear to full is), height (how thick the layer on the ground is) and brightness (the near fog's, down to black). The fog's strength is set back to its new default once.
- Replays: the far fog and the sky now dim together - the far haze follows the sky's brightness, so a dark sky no longer leaves a bright band at the horizon. The sky's brightness goes down to 0. The horizon haze slider is gone: the fog now veils the sky picture at and under the horizon.
- Replays: pointing at a shot - a shots list row or a shot chip beside a team tile, playing or paused - shows it as one event: both vehicles' team tiles light up whole, shots button included, and the shot's chip stands beside both tiles in its hover look. A chip that is not there at that moment (a row of another time, the other vehicle's chip not yet or no longer shown) appears for as long as the pointer stays, at the far end of the chips, so the others keep their places. A shot with no known vehicle hit lights its shooter alone.
- Replays: the Bullba Hits icon is a small button of its own beside the shots list row under the pointer - outside the list at the row's height - shown when Bullba Hits has that shot; the pointer can move onto it, and one click opens the shot in Bullba Hits. The shots list rows no longer hold the icon, and a shot chip shows none (it covered the chips of the tile above). A click on the row or the chip still plays the shot; its shot view has the Bullba Hits button.
- Replays: in an open shots list, each row whose chip stands beside the tile now is lit as strongly as its chip, and settles into its normal look as the chip fades. When the list opens it scrolls to the newest lit shot, or with none lit to the shot nearest the replay's moment.
- Replays: the help (the "?" on the top line) is one short key - click an element to get its help - followed by the scene's controls, one line each (click a vehicle, drag, right or Shift drag, wheel, W A S D, R / F, Space, team tiles, shots). The controls line under Settings is gone. The help's panel follows the panel opacity, as the other panels do.
- Replays: an explanation pops up on hover only over things that are not clickable (a label, a word, a figure, a tile's state mark). Buttons, switches, sliders, rows, tiles and chips no longer pop one up; help mode explains each of them on a click.
- Replays: a click on the Bullba Hits icon (in the shots list and in the shot view) opens Bullba Hits again; in 1.42-1.44 it only showed the icon's tooltip.

## 1.44 (2026-11-29)

- Replays: Settings is grouped into blocks, each under a heading - Playback, Camera and shot view, Vehicles, Map, Surroundings (experimental: far relief, fog, horizon haze and the sky's sliders), Panels and Replays - laid out in columns, so the pop-up stays compact and a setting is found by its block. Every setting keeps its value. The outline on break tooltip now gives its real time, 1.2 s of replay time.
- Replays: a fading shot chip shows at full strength while the pointer is on it, and goes back to its fade when the pointer leaves.
- Replays: the vehicle tiles of the team lists carry the vehicle's nation flag as a dim backing, as the other tiles do.
- Replays: the shots list is only as wide as its rows - no more empty room in the rows.
- Replays: the shots list's direction filter is two switches, incoming and outgoing, both on at first; turning both off closes the list. The "All" button is gone.
- Replays: the shots list has no close cross; a short click anywhere outside it closes it (a drag that turns the camera does not), and the click still does its own job. The shots button still opens and closes it.
- Replays: pointing at a shots list row shows a small Bullba Hits icon at its right end when Bullba Hits has that shot; a click on it opens the shot there, a click elsewhere on the row plays it as before.
- Replays: every clickable thing has the same four looks - at rest; under the pointer a lighter background and frame; pressed or open the one gold; linked (the tile of the vehicle in the row under the pointer, the rows of the chips standing now) the same lighter background, no longer a gold frame.
- Replays: a fog beyond the map (experimental). It begins at the map's border and thickens with distance and downward, so looking down past the border ends in fog, valleys beyond the map fill first and hills rise out of it; it covers the far relief, the map's rim and the sky below the horizon alike. Settings > Sky: fog (its density; 0 turns it off) and fog brightness (down to black, apart from the sky's brightness). The map's own light haze is part of the same fog.
- Replays: Settings > Sky: the horizon slider goes from -45 to +45 degrees, and a picture slider (experimental) mixes the game's sky picture with the drawn sky, so the picture's mountains and clouds can show through the drawn sky's haze.
- Replays: the far relief is coloured from the game's own ground maps of the land round the map (each kind of ground in its mean colour, finer near the map, coarser far out) instead of one plain colour. Each map is built again once after this update (the game copies its map files again, now with those ground maps: about 0.8-2.1 MB more per map).

## 1.43 (2026-11-29)

- Replays: Settings > outside has a far relief switch (experimental, off by default): the game's own coarse terrain round the map, out to about 2.8 km and then on to the far hills at 16-21 km, drawn where the map's ground ends - low detail and one plain ground colour, fading into the sky's horizon colours toward its end (into black with the sky off). It costs two meshes of about 8 000 triangles together. The far hills' heights are read from the game's files in a way not yet confirmed, so their shape may be off. Each map is built again once after this update (the game copies its map files again, now with the far terrain); on the map's end setting the ground no longer drops in a thin wall at the map's east and north ends.
- Replays: depth is fitted to the distance. The sky and the far relief are drawn in a depth range of their own, then the map in a range fitted to the map; from a raised camera the map's range starts farther out, so its depth is about 40 times finer at the far side of the map. Ground and shallow water seen from above should fight less in depth (a flicker where the water lies within centimetres of the ground).
- Replays: where two of a map's water surfaces overlapped at the same level (Pilsen's rivers where they meet), they are now one surface - two overlapping surfaces flickered against each other.
- Replays: the sky is off by default again; game and drawn stay as choices. A sky left at game only because it was the 1.42 default goes back to off once; a sky you chose as drawn or off stays.
- Replays: the game's sky picture stands higher - its own horizon (where its sea and plains meet the sky) now lies at eye level, so its far land no longer sinks under the map. Settings > Sky (experimental): horizon height to raise or lower the picture, sky brightness (calmer by default, for the drawn sky too) and horizon haze, which covers the picture at and under the horizon in the colour the map's edge fades into.
- Replays: in the shots list the vehicle's nation flag is dimmed to a quiet backing under the vehicle, and the empty space after the vehicle is gone - the result and the time follow it closely.
- Replays: the shots list no longer has a title line with the vehicle and the player (the tile it opens beside already shows them); its close cross is at the end of the line with the direction filter.
- Replays: the arrow and the two small icons on the vehicle tiles (1.42) are gone. Every tile now shows the vehicle's state with a small mark where the arrow was: on the minimap only (spotted, beyond the draw range), not spotted, or destroyed (a red cross); a vehicle drawn in the scene has none. Its tooltip says why.
- Replays: each shot shows as a small chip beside the tiles, on the scene's side: at the shooter when it fires, at the vehicle hit when the shell lands - the direction arrow, then the damage or the result. A chip fades away over 4 s of the replay (it stays while paused and comes back when you go back in time); up to 4 stand side by side, the newest next to the tile. A click on a chip opens that shot in the shot view.
- Replays: the shots button glows when its vehicle fires and cools down over the same 4 s; its gold frame still means its list is open.
- Replays: shots list rows no longer show the other vehicle; pointing at a row frames that vehicle's tile in gold. The time shows tenths of a second. While the list is open, the rows whose chips stand beside the tile now are framed in gold.
- Replays: the way to Bullba Hits for a shot is one button in the shot view's controls, shown when Bullba Hits has that shot.
- Replays: one look for everything clickable - the battle tile, the battle list, the vehicle tiles, the shots button, the shots list rows and filter, the shell tiles and the chips: a frame that gets lighter under the pointer, one gold for pressed or open, a gold frame alone for a linked item, one corner radius. The vehicle tiles now react to the pointer, the filter buttons press in gold, the opened battle tile shows it is open.

## 1.42 (2026-11-29)

- Hits and Replays: the opened battle list no longer scrolls sideways; every row fits inside the list, a long map name is shortened instead.
- Replays: the shots button beside a vehicle's tile tells its two meanings apart: a gold frame while that vehicle's shots list is open, a gold icon while the vehicle takes part in the shot being looked at (both vehicles of an open shot view).
- Replays: while the replay plays, a vehicle that fires is pointed out on its tile for 2 s, or while its shell flies: its shots button's icon lights, an outgoing arrow shows, and two small icons play that shot in the shot view or open it in Bullba Hits (when Bullba Hits has it). The vehicle it hit shows an incoming arrow. The marks stay while paused and come back when you go back in time.
- Replays: with a shot view open, the shooter's tile carries the same two icons for that shot.
- Replays: the Bullba Hits icon under the top line during a shot view is gone; the way to Bullba Hits is the icon on the shooter's tile.
- Replays: the water slider starts at 0.50 (was 0.78).
- Replays: the client delay switch is gone; the delay is always applied, also when an earlier version remembered it as off.
- Replays: the shots list no longer shows the count beside its direction filter, and the list is only as wide as its rows; a long vehicle name with its player's name in the list's title is shortened (the full words are in its tooltip).
- Replays: the sky switch on the top line is a choice - game (default), drawn or off. Game shows the map's own sky picture from the game's standard graphics, with its far surroundings painted in, and the scenery beyond the drawn ground fades into its colours; a map without one shows the drawn sky. The map no longer hangs in black unless the sky is off.
- Replays: Settings > outside can draw the ground, objects and trees up to the end of the map's own terrain (map's end, 200 m past the border on most maps) instead of 60 m; 60 m stays the default. A change opens the map again, built once the first time.
- Replays: each map is built again once after this update (the game copies its map files again, now with the sky picture).

## 1.41 (2026-11-29)

- Replays: the shot view's shell tiles show the shell's name again beside its type's icon, with the fired / assumed / second-mode marks and the penetration.
- Replays: in the shot view's top line each warning sign stands beside what it warns about: the reconstruction and the shooter's-place signs right after the shot's title, the other-shell sign right after the shells.
- Hits and Replays: the battle list and its rows follow the panel opacity setting, as the other menus and panels.
- Hits and Replays: in the battle list the nation flag stands right after the vehicle names (the column is as wide as the longest name in the list), and in Replays the battle format stands right after the map name.
- Replays: the markers over the vehicles are drawn at full strength and no longer fade with distance; the marker opacity setting is gone. The player's nickname on a marker is a little brighter.
- Replays: Settings no longer has the layer switches (terrain, objects, trees, bushes, vehicles, tracers, water, bases/spawns): everything is always drawn, also when an earlier version remembered a layer as off. The hits switch stays, now in the shadows row.
- Replays: Settings > water sets how see-through the water surface is, from 0 (not drawn, the ground under it shows) to 1 (solid); 0.78 by default, the look until now.
- Hits and Replays: the mouse wheel over a drop-down picks the next or previous choice (wheel down: the next one down the list).
- Replays: vehicle colour offers steel grey or by nation (default); khaki, dark green and panzer grey are gone - a remembered one falls back to by nation.
- Replays: the light slider starts at 0.31 (was 0.29).
- Replays: the destruction list and its setting are gone; breaking objects are drawn and outlined as before.
- Replays: a tracer is drawn along the shell's recorded path from the gun's mount, as the game sent it, instead of starting at the end of the drawn barrel; a point-blank shot is now a straight line to the hit, without the bend near the barrel.
- Replays: every vehicle, your own included, is drawn at the moment the server's shots and hits refer to: the hull 0.21 s and the turret and gun 0.11 s behind their packets (were 0.20 s for your vehicle and 0.15 s for the others). Hits land closer to where they are drawn on the hull.
- Replays: at each shot the shooter's barrel turns along the shell's recorded flight and the vehicle slides the few centimetres needed, so the tracer leaves the barrel that fired it, also for twin guns and guns whose shell leaves off the barrel's axis. The move eases in and out around the shot; a larger turn takes a little longer.
- Replays: an autocannon's two shells sent in one server tick get their own moments within it, so each leaves the barrel; a shell first seen already in flight (its shooter revealed by it) is drawn from where it was seen and no longer pulls its shooter onto it.
- Replays: a vehicle that comes into sight with its shot is drawn at its new place at once, no longer for a moment at the place it was last seen.
- Replays: the gun's elevation uses the gun's own limits when the vehicle data carries them.
- Replays: a click on a vehicle in the scene follows it again after a shot view has been opened and left; until now it stopped working for the rest of the session.
- Replays: in the shot view the camera no longer jumps at the moment of the shot: it leaves from where the aiming view stood and travels along the shot, so a point-blank shot no longer ends in an extreme close-up at the end of the barrel.
- Replays: while a shot view is open, the other vehicle of that shot (its target, or the shooter of a hit taken) carries the shot row's direction arrow on its tile in the team lists.
- Replays: while a shot view is open, a click on a vehicle's tile or on another vehicle in the scene moves the camera to that vehicle and follows it; the shot view stays open and its episode goes on. Look back and Replay episode bring the shot's camera back.

## 1.40 (2026-11-28)

- Hits and Replays: the battle list is wider, so the map name has room and reads whole for usual names; the start date and time stand in two short lines.
- Hits: the battle rows no longer carry the Replays icon; the selected hit's Replays link opens the battle there.
- Replays: the battle tile on the top line keeps the vehicle tile and its flag inside its frame; the tile grows with a long map name, and on a narrow window the map name is shortened first.
- Replays: the Foliage slider now says how much of the foliage is drawn: 1 (default) whole, 0 none; your setting keeps its look.
- Replays: Team tint moved to the top line, beside Foliage.
- Replays: the markers over the vehicles are a little more solid (85 %, was 78 %); Settings > marker opacity sets it.
- Replays: play / pause is an icon, and a new start-over button beside it goes back to the very beginning of the replay.
- Replays: before the battle starts, the countdown shows at the top centre of the scene, as in the game.
- Replays: a battle you open starts playing by itself; the full-screen switch and a shot opened from Hits keep their moment.
- Replays: the time bar shows one clock, the time from the start of the replay; the slider takes the freed room.
- Replays: in the shot view, everything between the camera and the target is see-through, also right in front of the target and just past its outline; the amber marking of objects on the shell's path no longer fills them in.
- Replays: the shot view's panel is split in two: its controls (camera, Replay episode, the shell switch, Unpin, Leave) on one backing, the shot's figures on a second one under it, with a gap between them.
- Replays: the shot view's shell switch shows the shells as tiles with their type's icon, the same tiles as Hits' gun panel.
- Replays: the shot view no longer offers the aim circle at the cursor (the cyan ring); the recorded circles are drawn as before.
- Replays: when a wall of a house breaks, the roof piece it held goes with it, as in the game, instead of hanging battered in the air; a roof hit by itself while its walls stand still shows its broken look.

## 1.39 (2026-11-28)

- Hits: the signs of map objects on the hit line are now plain, very light squares (no hole, no rim), grey at 15% by default; Settings > Scene > Map objects on the hit line sets their colour (five swatches) and opacity.
- Replays: the arrow keys no longer move the camera (W/A/S/D and R/F still do); a slider you clicked now steps one step per arrow press.
- Replays: the mouse wheel over a slider moves it one step per notch, as in Hits; the page does not scroll and the view does not zoom under it.
- Replays: the wheel over the time bar moves the battle 0.1 s per notch, to find an exact moment; over the playback speed buttons it picks the next faster (wheel up) or slower speed.
- Replays: Settings > Shot view target - the running gear lines' brightness and opacity now default to 30 % and 30 % (a value you set stays).
- Replays: the shots panel's header, filter row, frame and shadow are now exactly as wide as its rows; nothing sticks out beside or below them.
- Hits: Settings > Scene > Panel opacity sets how solid the Settings menu's background is (100 % by default, the look so far), as Replays' panel opacity does.
- Replays: the value beside each slider has a fixed width and even figures, as in Hits; percentages are written "30 %".
- Replays: tooltip points start with "•", as in Hits.
- Replays: Settings > style switches the colours of the controls between Hits' (default: Hits' gold, gold checkboxes, muted labels, Hits' button colours) and Replays' own; the sliders stay gold either way.
- Replays: sliders are gold, as in Hits.
- Hits: one wheel notch over a slider is now always exactly one step (a fast spin was counted as several steps, and Orbit centre height moved 5 cm a notch; now 1 cm).
- Replays: a house whose walls break no longer leaves its roof standing in the air, and every part of a broken house module falls (some sheds kept parts standing); stored maps are built again once.

## 1.38 (2026-11-28)

- **Replays: map objects on a shot's path.** A fence, post or other map object a shell flew through before hitting a vehicle is now tied to that shot: the shot view draws it see-through and tinted on the shell's path, with a dot where the path enters it, and the Hit line counts it - a "+ 2 map objects 50 mm" chip beside the armour. The loss is 25 mm per object, the value the game client's own file lists; it is not measured, and whether the server applies the same value is not confirmed (the chip's tooltip says so). An object broken while several shells of a burst were in flight over it is not given to any of them - the bar says how many such objects there were.
- Replays: map objects that only a shell's explosion reports as broken (their area's update never reached the replay) now break in the replay too.
- Replays: stored battles are read from their replays once more (the shots now keep what their explosions broke).
- **Hits: map objects on a shot's path.** A hit whose shell flew through map objects before the vehicle shows the same "+ 2 map objects 50 mm" chip on its Hit line, and the line's penetration is lowered by them (25 mm each, the client file's value, not measured). In the 3D view each object is a small amber see-through plate on the incoming shot line, just in front of the vehicle, in the order the shell met them - a sign, not the object's real place, which Hits does not know. An object several shells of a burst could have broken is given to none. Only battles read from their replay from this version on carry this; battles stored before show no chip.
- Replays: trees and bushes are drawn with the textures the game gives each part - pollard willows (Redshire) no longer show as large dark-brown fans, trunks no longer have see-through holes, collision shapes are no longer drawn, hedge bushes on Redshire are drawn again. Stored maps are built again once.
- Hits: the grid lines of the running gear, spaced armour and the gun's outer parts follow the Grid sliders again, as in 1.36 (1.37 drew them solid light grey).
- Hits: the button that opens the selected hit in Bullba Replays now stands in the scene, just left of the Collision model tile, as tall as the tile.
- Replays: the button that opens the shot in Bullba Hits now stands on its own just below the top line, centred, as tall as the battle tile, while a shot view is open (1.37 put a small one beside the shot view's title).
- Replays: Settings has a new "Shot view target" group with three sliders for the target's armour model in the shot view - the brightness and the opacity of the grid lines on its running gear, spaced armour and the gun's outer parts (40% and 50% by default), and the opacity of the running gear and spaced armour themselves (by default Hits' Screen opacity, so nothing changes until you move it). They act at once and leave Hits' own settings as they are.
- Replays: in the shot view, a target whose armour model was saved under another name (an IS-7, FV4005, FV215b (183) and others in battles of an earlier client) is no longer taken for another model: its turret and gun are turned as at the hit, the bar no longer says the viewer's model differs, and the heat map is painted on it.
- Replays: in the shot view, a target drawn from another game version's model (any of its chassis, hull, turret or gun, such as the Vz. 71 Tesak's hull in battles of an earlier client) now says so in the shot's warning: the picture may be inexact, the figures are from the battle's record.
- Replays: the shots panel is only as wide as its rows need (at most as wide as before), and a shot that hit nothing says "No hit".
- Replays: vehicles with two pairs of tracks (the Ares family, the M-II-Y to M-VII-Y, LTC II, AHT-7, Peacekeeper) are drawn with their whole running gear - the outer track pair at the front and rear was missing; the AS-XX 40 t's containers and the CAV mod. 71's crest are drawn too, and wheels are drawn as Hits draws them.
- Replays: Settings > panel opacity now makes everything over the battle scene equally see-through - the top line and Settings, the team lists' rows, the shots panel and its rows, the shot bar, the time bar and the other panels; the shots panel no longer lays its rows over a second background, and its rows now follow the slider too.

## 1.37 (2026-11-28)

- **Mouse smoothing:** the numbered trial modes 32-35 are removed from Hits and Replays; Current, Off and 3 remain, and 3 is now the default. A removed mode you had chosen becomes 3; a choice of Current or Off is kept.
- The link between Hits and Replays has moved off the shot tiles onto the screen and is easier to see: in Hits it stands in the top line beside the battle while a hit is selected, in Replays beside the title of the open shot view, as a small button with a yellow frame.
- Hits: the grid lines of the running gear, spaced armour and the gun's outer parts are now a solid light grey, so these parts no longer seem to vanish from some angles; the Grid sliders set the main armour's lines.
- Replays: the Foliage slider has moved from Settings to the top line, beside the sky switch, and always shows the see-through in force: the shot view's 0.5 no longer hides behind a slider at 0 (as after a restart), and moving the slider there takes effect.
- Replays: the "Free camera" button is gone from the playback bar - dragging the map or moving with the keys frees the camera as before.
- Replays: the HP number now stands on the HP bar of the marker over each vehicle; the vehicle's name has its line to itself.
- Replays: every hit is now paired with its own shell's tracer, one to one and in firing order - the same shooter, the same shell and its speed, the tracer ending at the hit's own point. A hit the replay reports a few ticks after its shell stopped is no longer split into "No hit in the replay" and a separate hit, the shells of fast-firing guns and double shots each keep their own hit, and the shot view follows the shell's own tracer; the 100 m placeholder line remains only for a hit whose tracer is not in the replay, and the row's tooltip says why.

## 1.36 (2026-11-27)

- **Hit archive:** Bullba Hits now keeps a compact archive of every hit that can show where a vehicle's internal modules sit - penetrations, HE hits that did not penetrate, and every hit with a damaged module, injured crew, a fire or an ammo-rack effect - with the module and crew it damaged where the game reported them. It is kept for good in `archive\` beside your recorded battles (about 32 bytes a hit, outside the replay limit). After the update, your battles already recorded are added once in the background, oldest first.
- **Mouse smoothing (experimental):** a new setting in Hits and in Replays chooses how the camera follows the mouse while you drag the scene: Current (as before), Off, or one of five numbered trial modes that trade delay against steadiness. In Replays it replaces the "smooth camera" checkbox; your choice there is kept (on is Current, off is Off).
- Replays: the vehicle brightness is 1.5 by default; a brightness left at the old default 1 takes the new one once.

## 1.35 (2026-11-24)

- **Client 2.4.2.0:** the mod is built for World of Tanks PC NA 2.4.2.0 and installs into `mods\2.4.2.0`; your recorded battles are kept. On this client the recorder writes every battle in full until its replays are checked against the live records.
- Replays: the Halo has new defaults - overall 1.5, shade 1.5, reach 1.5, gradient 0, colour 1.
- Replays: the battle list is the game's replays folder - the replay files there; Bullba Hits battles without a replay file there are no longer listed.
- Replays: a battle the game cannot prepare stops at once with the reason (e.g. "No replay file of this battle is in the game's replays folder") instead of waiting on "Preparing the replay of this battle..."; a battle with no replay names that first, not its map.

## 1.34 (2026-11-23)

- Replays: a map that has to be copied again from the game in full is no longer read from the previous copy while the new one is written; before, its build could fail with "held back as built before".

## 1.33 (2026-11-23)

- Replays: following a vehicle (a click on it or on its row) moves only the view's centre onto it; the camera's distance stays as it was.
- Replays: each battle in the battle list shows its result as the row's left stripe (green victory, red defeat, grey draw, none when the replay recorded no result) and, for a battle of two teams, its players per team as recorded (e.g. 15×15, 14×15); any other battle (every player on their own, squads, places) shows a short tag of its mode's name (e.g. SH for Steel Hunter) with the full name in the tooltip. A battle decided by places counts 1st place as a victory, as the game does.
- Replays: with no battle open, the window lists the battles as larger tiles - map, mode by the game's own name, result or place, damage dealt and kills, vehicle and date; a click opens the battle.

## 1.32 (2026-11-23)

- Replays: destroyed vehicles stay destroyed - every wreck stays drawn where the vehicle died, also when it died out of sight or its wreck came back into view; before, up to half of the wrecks vanished near the battle's end and some stood where the vehicle was last seen alive.
- Replays: a destroyed vehicle's HP in the team list stays empty; before, it could fill up again. A vehicle whose HP the replay does not know yet shows an empty bar, not a full one.
- Replays: a team-list click takes the camera to the vehicle or its wreck when it is drawn; a vehicle out of range (not drawn) leaves the camera where it is, with a short note "Out of range"; the camera follows it once it comes into view.
- Replays: far trees and bushes are drawn as 3D plants by default ("game LOD everywhere"); flat pictures far away stay as a lighter choice in Settings.
- Replays: a click on a vehicle in the 3D view follows it, as a click on its row does.
- Replays: smoother and lighter - the scene is drawn only when something changes (paused and still, it costs almost nothing); trees falling, the camera moving and zooming redraw much less of the shadows; the mod's background work waits while a replay plays or the view is dragged; shaders of hit marks, flashes and later vehicle configurations are prepared when the battle opens.
- Replays: the camera follows the mouse and the wheel faster (the wheel moves half of its step at once).
- Replays: the shadow setting's tooltip names sharp as the default, as it is.
- Replays: switching between full screen and the window no longer prepares vehicle models again; models the game made earlier are drawn at once, also outside the game. A vehicle the game could not make is shown as a box with the reason, without asking again on every opening.
- Replays: the opening messages say what really happens - "Loading the map..." when the stored map is read, "Building the map..." only when it is built - and the page no longer freezes for one long moment while the scene is built.
- Replays: a battle opens without waiting for the game to re-read the replays folder; the list refreshes on its own a moment later.
- Replays: a special-mode warning accepted once is not shown again after switching to full screen or back.
- Replays: hits are placed again on vehicles whose model became available after the battle was first opened.
- Replays: Settings > cost shows the input delay (from a mouse or key event to the frame that drew it); the game's log records it once a minute.

## 1.31 (2026-11-23)

- Replays shot view: the dashed tracer and its glowing shell dot now always fly the whole way into the armour, even after the episode has stopped at the hit and whatever the camera does; before, they could stop short of the target (often with artillery) or not appear at all for close shots.
- Replays: every vehicle is named with its tier and class from the game's vehicle list - in the team lists, the shots panel, the shot view's title, the markers and the battle menu; before, vehicles whose modules differed from the exported model showed a code name such as "G27_VK3001P" with no tier, while a teammate on the same vehicle read "VK 30.01 P".
- Replays: every building on the map now has the same texture sharpness. Before, a house could be drawn with the game's blurred far-distance texture (about 1 pixel per metre) right next to a sharp one (about 30); now all are at the sharp level. The map is rebuilt once on its next opening.
- Replays: destroyed vehicles are neutral near-black again on every map; on maps with a warm sun (e.g. Fisherman's Bay) the sunlight had tinted them brown.
- Replays: light 0.29 and panel opacity 55 % by default (a remembered value of either is reset once).

## 1.30 (2026-11-23)

- Replays: a "?" help button at the right of the top line. Click it, then click anything - a button, a star, a switch, a row, a panel - to read what it does; Esc or the "?" again leaves. Resting the mouse on a control for about 2 seconds shows a short hint beside it, never over it or the middle of the view. Greyed-out keep-forever stars now say why they cannot be used.
- Replays: the cost readout moved out of the Settings menu into its own panel at the bottom right. The Destruction list is now off by default (Settings > destruction list) and sits under the cost readout when both are on; "outline when it breaks" moved into Settings.
- Replays: new setting "panel opacity" makes the backgrounds of all panels (top line, settings, team lists, shots panel, shot bar, time bar, cost readout, destruction list) more see-through; 100% is the previous look.
- Replays shot view: the shot bar is shorter - no note line under the figures, and each figure block takes two lines instead of three, so no empty line sits between two of text. What the view shows (the camera, the heat map, the circles) is in the title's tooltip; the yellow ⚠ beside the title appears only when this shot has something rebuilt rather than recorded, its list in its tooltip.
- Replays shot view: your server aim circle (dashed) is drawn while aiming at every shot. It was missing, with "no server circle is recorded at this shot", where the game had stopped updating the server marker; it now comes from the server's own gun update.
- Replays shot view: the white shot ring of Hits appears when the shell reaches the armour, no longer from the start of the episode.
- Replays shot view: with "aim circle" on, the mouse cursor is the circle's centre (no extra centre mark or gun tag there) and a click no longer pins a second line; the circle just follows the cursor with its figures.
- Replays shot view: the wheel backs the camera out past the gun's muzzle along the shot, far enough to see the whole tank at point-blank range.
- Hits and Replays: a ricochet no longer shows the shell's "pen" figure beside it, and after a ricochet the bounced shell's penetration is named once, in the ricochet chip.
- Replays shot view: one circle per meaning. Nothing stuck to the target moves with it before the hit - another player's shot (artillery too) shows only its reconstructed circle until the shell arrives, then Bullba Hits' circle at the impact. On your own shot the thick ring of the shot takes the dashed server circle's place once the shell is fired; your client circle keeps blooming as in the game.
- Replays team lists: each row is now Bullba Hits' vehicle tile in two lines - tier, class and vehicle on top, the player under it - so the tiers stand in one column and the lists are narrower. The "shots" word is a small crosshair button (same function). Rows use Hits' tile colour. Resting on a row shows the full vehicle and player names.
- Replays team lists: a destroyed vehicle is no longer crossed out; its side stripe is dimmed instead.
- Replays team lists: a greyed row (no position of that vehicle at this moment) has a small grey triangle that says why and when it was last seen. Clicking such a row takes the camera to where the vehicle was last seen and follows it again when it reappears; following from the list now glides smoothly (at once with "smooth camera" off).
- Replays shot view: the shot's dashed tracer now grows from the muzzle with the shell's flight, like the other tracers, instead of appearing all at once, with a small glowing dot at its end for the shell (gone when it lands); it shrinks back when you rewind or replay the episode.

## 1.29 (2026-11-23)

- Replays: your own camera moves (drag to turn or pan, wheel zoom, WASD and arrow keys) now glide smoothly instead of jumping each step; each move still goes exactly as far as before. New setting "smooth camera" (on by default) turns it off.
- Battle menus: Replays' battle list and heading now look like the Hits battle menu (map, vehicle tile, time), with the keep-forever star where Hits shows its Replays link; the heading adds the start time and the player under the map. Hits' battle menu is back to its earlier look. Links between the mods are small mod icons without a frame; Replays no longer has a separate Hits button in its top line.
- Shot replays: an artillery shot with no recorded camera now opens in a rebuilt artillery trajectory view (behind the aim point along the shell's fall; the distance is an estimate) and shows the artillery aiming mark on the ground or the target instead of a direct-fire circle. For every shot the camera following the shell looks along its flight from the moment it is fired, with no turn mid-flight. New experimental setting "camera at the shell's speed": the camera travels where the shell is at each moment instead of the eased glide.
- Replays: an ordinary battle is no longer warned about as "Unidentified mode"; new Hits battles carry their mode in the battle list, and an older one is judged from its prepared replay before anything is decoded. A really unknown mode still asks first.
- Shot replays: map objects standing between the camera and the target are drawn see-through while the shot view is open (as bushes already are), so both the obstacle and the hit show; nothing is hidden.
- Shot replays: a ricochet's shot now ends at the armour - the camera stops in front of the tank and no longer follows the bounced shell, and the hit belongs to its own shot again (replays are read again once on first opening).
- Shot replays: the note under the shot's figures is back to its short form; what the view rebuilds rather than records (simulated zoom, aiming size over time, the shell's arc, artillery view details) is behind a ⚠ with a tooltip.
- Other shooters' estimated aim circle has no aim-point cross any more, in Hits and in the shot view; the circle and the gun marker stay.
- The impact-mark opacity slider is gone from both settings panels: the cross is always fully opaque. The colour choice stays.
- Hits battle list: the Replays icon of the battle on screen opens the selected hit's shot, as before 1.28; otherwise the battle.
- The shot view's tracer no longer curls back at close range; a ricochet tracer with an impossible end is no longer drawn.
- Replays: the special-mode ⚠ is yellow again in the battle list and the heading.
- Replays: a battle opens with the camera on the replay owner's vehicle again, a little farther out for a view of the map around it.
- Replays: the sky is off by default again (a remembered choice is reset once).

## 1.28 (2026-11-22)

- Hits and Replays use their mod icons for cross-links. The selected Hits action opens the exact recorded shot episode; ambiguous links never select a neighbouring shot.
- Replay retention controls live only in Replays, whose battle picker now shares the Hits menu and provides per-battle stars. Saved retention settings are unchanged.

- Replay warnings no longer revive stale Onslaught, ordinary tournament or clan-battle labels from older index/prepared data. Current event-mode classification is shipped with the viewer, including when old files have not been regenerated.

- Replay vehicles follow recorded module upgrades and respawned vehicle types through playback and rewind; hit geometry and historical shot labels use the configuration at that moment.
- Shot episodes follow the recorded velocity/gravity trajectory, with explicit endpoint alignment and simulated elevated artillery framing when no camera is recorded. Buildings are no longer hidden along a straight shot chord.
- Special-mode replays require confirmation before opening; Cancel leaves the current battle or replay list available. “Don't show again” is saved only on acceptance.

- Impact marks: bright blue, light blue and magenta choices plus opacity are available in both settings panels. The cross defaults to fully opaque; inherited 90% settings move to 100% once, while later manual choices are kept.

- Shot view: every gun marker uses the stock sniper chevron regardless of camera zoom; a thin gray outlined chevron is used when that sprite is unavailable. The separate mouse marker keeps its normal behavior.

- Shot view: a confirmed hit has the same thin open-centre cross as Hits, placed at the drawn shot line's endpoint after impact. Recorded impact crosses use a deeper blue in both views.

## 1.27 (2026-11-21)

- Replay shot view: other shooters' estimated dispersion changes while aiming, with simulated optical framing and no invented mouse marker. The camera travels forward from release to a view of the target; wheel distance and alternative aiming remain available. Removed the extra lingering contact spark after the flash.

## 1.26 (2026-11-21)

- Replay viewer: foliage is see-through only inside the shot view (0.5 there) and no longer stays so everywhere; a foliage setting stuck at 0.8 by this is put back to solid once.

## 1.25 (2026-11-21)

- Replay viewer: a map built by an earlier version is built again, so the buildings of map events appear on maps opened before.

## 1.24 (2026-11-21)

- Replay viewer: the map events that change a part of the map during a battle (Lost City's bombed building in the town centre, Himmelsdorf's train and airship crash, Malinovka's mill and the others) are drawn: the building stands, and the objects on its floors no longer hang in the air. When the replay records the event, the building turns into its ruin at the moment the game's standing part goes; without the event it stands to the end. The collapse itself is not played. Each map is copied and built again once, and each kept battle read again once, the first time it is opened.

## 1.23 (2026-11-20)

- Replay viewer: a battle on Lost City opens - the map's files are copied although one of the game's own names in them is not UTF-8.

## 1.22 (2026-11-20)

- Replay viewer: tournaments, clan battles, Strongholds and Onslaught are no longer marked as special modes in the battle list.
- Bullba Hits and the replay viewer never stay open together: opening one from the other (or from the mods list) closes the other once the new one is up. The replay viewer opens in the mode you left it in, window or full screen.
- Bullba Hits: the selected hit has a "Replays" link that opens the replay viewer straight on that hit's shot view; the battle list's "3D ▶" of the battle on screen does the same for the selected hit. The viewer's "Bullba Hits" back button opens that battle, and the hit of an open shot view.
- Shot view: switching between the window and full screen keeps the shot view open on the same shot.
- Shot view: a shot whose shooter the replay does not place (no tracer, the shooter unseen) gets a line arriving at the hit along the hit's own direction, with the camera 30 m out on it. Both distances are a convention, marked by a warning triangle; the shooter's vehicle is named when the replay knows it.
- Shot view: "Look back" turns the camera on the shot's line to face where the shell came from; the wheel forward then flies towards the source. Click again to face the target.
- Shot view: the shooter's other shells as Bullba Hits' shell buttons in the shot bar - the heat map and the figures are read again for the chosen shell. A shell the shot did not fire is marked as an estimate by a warning triangle.
- Replay viewer: hit and muzzle flashes fade in real time also when the replay is paused or stopped at the hit, so a frozen flash no longer hides the armour. In the shot view a small bright dot stays at the contact point while it shows that shot.

## 1.21 (2026-11-20)

- Shot view: the shot's flight is one dashed line from your gun to the hit, the same line the camera stands on and moves along, shown from the shot while the shot view holds it. Bullba Hits' own flight line, which could start metres beside the gun, is no longer drawn there; its hit line through the target stays and meets the flight at a small angle.
- Hits rebuilt from the replay show the target where the server had it when the shell struck: hull and position 0.2 s, turret and gun 0.1 s before the hit. On a turning turret the hit line and the shell's flight now meet within a degree or so instead of several. The shot view holds the target in that pose from the hit on.
- The shell's flight in Bullba Hits is the tracer itself, from the gun: it is no longer turned onto the hit line. On the in-battle snapshot it is shifted onto the hit point and says by how much.
- The hit point is the server's: where the game puts it elsewhere, the reading is taken at the server's point and the armour figures say so ("server contact"). Where the game's model has no armour at the server's point, the reading is on the plate the tracer meets, marked "contact estimated".
- Steel Hunter and Onslaught: a hit on a vehicle upgraded during the battle is rebuilt on the vehicle as it was at that hit, not on its last upgrade.
- Each kept battle made from its replay is rebuilt once, the first time you open it (its old picture shows until then).

## 1.20 (2026-11-20)

- Shot view: the eye reaches the shell's line exactly at the shot, so the tracer is seen end-on from its first frame; very short shots get the same view.
- Shot view: from the shot until the episode plays on past the hit, the shooter is drawn as it was when it fired, so the tracer starts at its muzzle from any angle.
- Shot view: the orbit's centre is never put under the ground: when the target is not in view it is the target's last place, else the hit point.
- Replay viewer: the camera never goes under the ground in any mode, the shot view included, and can come down close to the ground anywhere (it keeps 0.3 m), also below the point it orbits - low enough to follow a tracer passing just over a bump.

## 1.19 (2026-11-20)

- Replay viewer: the floating damage numbers are coloured by the side that lost the hit points: green for an enemy, red for an ally or you.
- Shot view: the shot's figures keep one size whatever the shot - every figure has its own line, nothing moves when a screen, a ricochet or damage parts appear; the note under them is one line, its whole text in its tooltip.
- Shot view: the aim circle at the cursor is now a plain screen tool, switched by "aim circle" in the shot bar (off by default, remembered): a cyan ring as wide as the shot's own circle that follows the cursor in every direction and is drawn over everything, with Bullba Hits' figure for a shot there. It no longer emulates the turret, gun limits or movement.
- Shot view: the target looks as in Bullba Hits - tracks, wheels and spaced screens are see-through at your Screen opacity, and Bullba Hits' Grid is drawn as set there.
- Replay viewer: the ⚠ of special-mode battles in the battle list is yellow.
- Replay limit: 100 replays by default (was 50). A number you changed yourself is kept; a 50 left from the old default becomes 100.

## 1.18 (2026-11-20)

- Replay viewer, shot view: Replay episode keeps the camera where you put it; clicking the shot's row gives the shooter's view again.
- **Shot view: the camera stays on the tracer:** from the moment of the shot the eye leaves the shooter and stands on the shell's line where it left, looking at the hit, while the shooter drives on. After the hit the wheel moves the eye along that line towards the target and back; a drag still turns the camera round the target.
- **Shot view: bushes see-through:** for the shot view the foliage is made mostly transparent (your foliage setting comes back when you leave), and where a bush still covers the target, the target shows through it as a half-transparent silhouette in Bullba Hits' colours. Walls and other solid objects are not touched.
- **Shot view: aim circles while aiming:** the circles move and shrink through the whole aiming before the shot. Your own shot: the client circle (size recorded, centre at the cursor point, approximate) and the server circle (recorded, dashed), and from the shot the circle the shell left from (thick). Another vehicle: Bullba Hits' estimated circle (dashed), its size at the shot. At the hit Bullba Hits' own circles take over.
- **Shot view: the game's own sight:** the centre mark and the gun marker's tag are the game's default ones, read from your game client; if they cannot be read, a plain cross is drawn and the bar says why. Battles already prepared for the 3D viewer are prepared once more when opened.
- **3D replay viewer: filters in the shots panel:** the same All / ↙ / ↗ buttons as over Bullba Hits' hit list - every row, the hits on the vehicle, or its own shots and hits; the count beside them follows the filter, and the choice stays when you open another vehicle's panel or switch to full screen.
- **Shot view: the shot's figures:** the bar shows Bullba Hits' reading of the shot - the chance to penetrate (or the expected damage as a share of the shell's alpha), the shell's penetration at the shot's range, the effective armour with its thickness and angle, screens, the damage parts - and the figure over the shot's aim circle, from the same code as Bullba Hits' own panel. A circle that is an estimate says so.
- **Shot view: where else could the shot go:** stopped at the hit with the eye at the shell's start, move the mouse over the target: an aim circle follows it, and the bar reads that point beside the real shot - the chance under the cursor and the figure over the circle. The circle starts as the shot's own; the vehicle's speed and hull turning stay as they were at the shot, the turret and the gun follow the mouse at the turret's speed, so a fast move widens the circle and it then settles. Click pins the point; dragging into the orbit ends it.
- **Replays: one store in the game's replays folder, the replay limit on by default:** every battle's replay is now an ordinary .wotreplay in the game's replays folder, which the game plays and you can send. With the game set to "last battle", after each battle Bullba Hits saves a copy as bh_date_time_vehicle_map beside the game's own replay_last_battle (which stays as the game wrote it) and keeps the copies of your last 50 battles (Settings, Replay limit; 1 … 100), removing older bh_ copies. With the game set to keep all replays, Bullba Hits saves nothing and removes nothing. Keep forever (★) now removes the bh_ mark from the file name instead of moving the file to replays/bullba_hits. The 3D replay viewer plays your battles from these files; the mod no longer keeps its own copy of each battle's replay, and battles recorded before keep playing as they did. After a game crash the battle's damage log is still made, and its replay is rebuilt from what the game had recorded up to the crash as bh_date_time_vehicle_map_unfinished (with the replay limit on).
- **3D replay viewer opens as you left it:** if you last used full screen, the viewer opens straight in full screen (from the mods list, from Bullba Hits, after a game restart); if you went back to the window, in the window. If full screen cannot open, the window opens.

## 1.17 (2026-11-20)

- **3D replay viewer: damage numbers and hit pieces:** when a vehicle loses hit points, the number lost (as the replay recorded it) flies up from its marker and fades - gold for damage you dealt, red for damage you took, white for the rest. A ricochet now throws one piece off the armour, a non-penetration two small ones, instead of a burst of sparks; a penetration keeps its flash. All under the **hits** switch.
- **3D replay viewer: replay management where you watch replays:** Settings > **Replays** now holds the replay limit (on/off and how many of your last battles' replays are kept) - the same setting as in Bullba Hits, so changing it in either window changes both. Its tooltip says where replays are kept (the game's replays folder, kept-forever ones in replays/bullba_hits), what the limit removes, and whether the mod manages replays right now. A star beside the battle choice keeps the open battle's replay forever (★) or puts it back under the limit (☆); when the open replay is not one the limit saved, the star is greyed out and its tooltip says why. The battle list marks replays kept forever with ★.
- **3D replay viewer: shot view seen by the shooter:** opening a shot now plays its last 2 s at normal speed through the shooter's eyes - your own camera from the replay (including your sniper zoom) for your shots, the view down the gun for anyone else's (the bar says which). At the hit the picture stops as the shooter saw it; drag to turn round the target (the camera now turns round the target itself), the wheel moves closer or farther as everywhere in the viewer. The Fit button and the lens zoom are gone. If you play on, the shot view closes by itself 1 s after the hit.

## 1.16 (2026-11-19)

- **3D replay viewer: cost readout is back in Settings:** tick **cost readout** to see under the top line what drawing the view costs - frames per second, frame interval, the page's CPU time and the graphics card's time per frame (where the browser can measure it), triangles and draw calls, shadow and ground memory. Off by default; remembered with the other settings.

## 1.15 (2026-11-19)

- **3D replay viewer: pan with the right button or Shift + left drag only:** the middle mouse button no longer pans the map; it does nothing in the viewer now. The wheel still zooms.
- **3D replay viewer: shot rows at the team lists' size:** the rows of the shots panel keep their two lines and everything on them (the vehicle, tier, class and role marks, the flag, the damage or result, the time, the **Bullba Hits** link), but their text is now the same size as the team lists' - one line of a row is as tall as a team row - so a row takes 32 px instead of 50. The panel is a little wider so vehicle names fit.
- **3D replay viewer: Bullba Hits' coloured edge:** every row of the shots panel has Bullba Hits' coloured left edge, by the shooter's team as seen by the player whose replay it is - green for an ally's shot, red for an enemy's (so in an enemy's panel his own shots are red); a hit without damage keeps a fainter but clearly coloured edge. The team lists get Bullba Hits' team stripe too: green on your team's rows, red on the enemy's.
- **3D replay viewer: special battle modes are marked:** in the battle list a battle of a special mode (Onslaught, Frontline, Steel Hunter, Grand Battle, events) starts with ⚠, and opening one shows a short warning that the viewer draws the map's standard picture, so the picture may be wrong for that mode, and that such a map may take longer to open and more disk space. **Don't show again** turns the warning off; Settings → **warn on special modes** turns it back on.
- **3D replay viewer: full screen:** a full-screen button in the top line. Outside the game the page fills the screen (Esc or the button returns). In the game the viewer reopens without the window frame over the whole game screen, at the same battle, time, camera, speed and followed vehicle; the button, Esc or ✕ (close) bring you back or close it.

## 1.14 (2026-11-19)

- **3D replay viewer: a shot shown as Bullba Hits shows it:** click a row of the shots panel and the camera goes to where the shot was fired from, looking at the target, and the target is drawn the way Bullba Hits draws a hit - its collision model with Bullba Hits' heat map for that shell from that spot (ricochets included), the line the shell took into the armour, and the aim circles Bullba Hits has for that shot. The battle goes back to 2 s before the shot, plays at 1/4 speed and stops at the hit, with the hit line in the model. Drag, wheel and pan work as in Bullba Hits, around the target; **Replay episode** plays it again without moving the camera, **Leave** (or Esc) returns the normal battle view and your speed. Works for any replay the viewer opens: for another player's replay, which Bullba Hits never recorded, the mod first builds the Bullba Hits battle from that replay (a few seconds; the bar says so), and the battle then also appears in Bullba Hits' own list. For a shot that hit nothing, the episode still plays from the shooter's spot and the bar says why there is no heat map.
- **3D replay viewer: a tidier top line and shots panel:** the **sky** switch no longer covers the Settings button in a narrow window - the battle title and the battle list give way instead. The shots panel is always as tall as a full team list, so a small team (a tournament battle of 2 a side) no longer squeezes it to a row and a half, and its rows use the same type sizes as the team lists. The team-list button that opens it now reads **shots**, and a row's link to Bullba Hits is an arrow-out mark labelled **Bullba Hits**. **Bullba Hits** on a row now opens that shot in the Bullba Hits window inside the game (1.13 refused it).
- **3D replay viewer: wrecks, hit marks and controls look right:** a destroyed vehicle is now a burnt, near-black charcoal with a rusty tinge, darker than any nation's paint, so a wreck can no longer be taken for a grey German vehicle. Hit marks are sized from the shell: a penetration's hole is as wide as the shell's calibre, in a soft, see-through scorch 2.5 calibres across, and a hit that did not penetrate or bounced off leaves a scuff of the same scale - no more holes several times the shell. On a sloped plate the mark is stretched along the shell's path as the shell would be (an oval, at most 10 calibres long for a grazing hit), and each mark lies on the armour itself: near an edge it ends where the plate ends instead of sticking out into the air. The battle list at the top is dark like every other control, closed and open. Each team-list row is a framed tile: the vehicle the camera follows has a gold frame, and only one row can have it. The **shots** button next to the tile is lit while that vehicle's panel is open, and pressing it also moves the camera to that vehicle.

## 1.13 (2026-11-19)

- **3D replay viewer: sky, vehicle colour, one replay list, camera keys:** the **sky** switch moves to the top line, next to the battle list, and is off by default: off, everything around the map is black and nothing fades into a pale sky colour any more, even at the map's edges and behind objects on high ground; on, the sky with grey below the horizon (the separate **grey** switch is gone). Vehicles are no longer light blue: Settings → **vehicle** picks their paint - **by nation** (default: each vehicle in its nation's own base paint, taken from the game), steel grey, khaki, dark green or panzer grey; the running gear and the spaced screens are a greyer steel than the body - with a **brightness** slider, right next to **team tint**. Opened from its own button, the viewer no longer shows a second panel of empty rows: the battle list at the top holds every replay with its date, map, vehicle and player, ★ for a kept one, and no longer calls every replay "older client". Pan works with the right or middle mouse button or Shift + left drag, and the arrow keys are read the way the game's browser may send them. A temporary **input log** switch in Settings shows which keys and clicks reach the page.
- **3D replay viewer: every vehicle's shots, one click to each:** each row of the team lists now has a small **hits** button. It opens a panel beside that list with the vehicle's shots and the hits it took in the battle, in time order, drawn exactly like Bullba Hits' hit list: the other vehicle, the damage or the result, the time. A shot the replay shows hitting nothing reads "No hit in the replay". Click a row and the battle jumps to 2 s before that shot, with the camera on the shooter and the target, at the speed you chose. **Hits** on a row opens that hit in the Bullba Hits window, when Bullba Hits has the battle. Critical damage and HE splash hits are not in the panel yet. The team-list rows now use Bullba Hits' look too: class mark, tier and name in one line, with the player's name beside them.

## 1.12 (2026-11-19)

- **Bullba Replays - the 3D replay viewer has its own button and window:** a second icon in the mods list, next to Bullba Hits, opens the viewer straight away in a window of its own, beside the Bullba Hits window (both can be open; neither changes the other). It lists every replay in the game's `replays` folder and in `replays/bullba_hits`, newest first - date, map, vehicle and player, ★ for a replay kept forever - including other players' replays and battles Bullba Hits never recorded; pick one to play it. Vehicles without a Bullba Hits model file are prepared from the game's files the first time. **3D ▶** on a battle's row in Bullba Hits now opens that battle in the viewer's window, and **◀ Hits** in the viewer opens the Bullba Hits window. With the sky off the background is now black, and with the sky on the space below the horizon is black too; Settings → **grey** brings back the old grey.
- **3D replay viewer: vehicles as in Bullba Hits, a foliage slider, slow motion:** vehicles are no longer painted in their team's colour - each is drawn as its collision model the way Bullba Hits draws it (faceted armour, the parts in their own shades, thin seams, tracks and spaced screens in a greyer shade), lit by the map's sun and standing in its shadows; the team is told by the marker above the vehicle and its row, as in the game. A new **team tint** slider brings the team colour back as strongly as you like (0 by default). The "see-through foliage" switch is now a **foliage** slider: from solid crowns and bushes to none at all, trunks always stay. The speed control gains **1/8**, **1/4** and **1/2** before x1...x8 - tracers, hit flashes and objects breaking slow down with the battle.

## 1.11 (2026-11-19)

- **Replay limit - a third recording mode:** beside the game's "last battle" and "all", Settings → **Replay limit** (off by default) keeps the replays of your last battles in the game's `replays` folder, one file per battle, and removes the older ones: after each battle Bullba Hits renames the game's replay to its own name - `bh_` plus date, time, vehicle and map - and when there are more than the number you set (1 to 100, 50 by default), the oldest `bh_` replay goes. Replays without the `bh_` name - everything already in the folder, and anything you or another mod put there - are never counted or touched; a `bh_` replay you rename is yours from then on. In the battle list, ☆ on a battle's row keeps its replay forever (it moves to `replays/bullba_hits` and is never removed; ★ marks it), and ★ puts it back. A row whose replay the limit removed shows ∅, and its **3D ▶** is dimmed. With the limit on, these replays are also what the 3D replay plays from, so Bullba Hits no longer stores a second copy of those battles' replay data. With it off, everything works as before.
- **3D replay of a battle:** a recorded battle can now be played over its map. In the battle list, **3D ▶** on a battle's row opens the player: the map's ground, relief, buildings, trees and bushes from the game's own files, the bases with their capture circles, every vehicle on its track, the shots, the hits on the armour and the objects that break, with Play, a time slider, speeds and a camera that follows a vehicle from the team lists. The first time a battle is opened the game prepares it and its map (a few seconds); a map is built once and reused for every later battle on it. **◀ Hits** returns to the hits.
- **Characteristics always show your build; Stock and Current head the Config presets:** the ⚙ switch between the stock and "this build" on the characteristics panel is gone. The panel always counts the build in Config - a figure better than the stock in mint, a worse one in red, each row's tooltip naming the stock - and with nothing in Config it shows the stock itself. To compare vehicles on equal terms, pick **Stock** in Config's presets: the bare vehicle as the garage shows it (top modules, a crew at 100 % with no skills, no equipment, directive, consumables, paint or field modification). The preset list now starts with **Stock** and **Current**, then Custom and your own presets, then the other built-in builds. **Current** is the vehicle's real build where Bullba Hits knows it: your own vehicle from the garage opens with the equipment, directive and consumables mounted there; your own vehicle in a battle with the equipment it had in that battle. Another player's equipment is not recorded, so for his vehicle Current is the most common build (rammer, hardening, turbocharger), marked as an estimate; where the battle's own maximum HP shows a hit points device, or none, Current takes that, and its tooltip says it is inferred from the HP. For any other vehicle Current is that common build, and says so. Crew skills are not read: Current counts a crew at 100 % with no skills. A vehicle with no preset chosen opens on Current; a preset you chose for a vehicle stays chosen. A preset of your own named Stock or Current is kept as "My Stock 1" or "My Current 1".
- **The common build fills every slot on vehicles that take no rammer:** the built-in build of rammer, hardening and turbocharger (which Current uses where a vehicle's own build is not known) left its first slot empty on vehicles the game gives no rammer - most magazine and autoloader vehicles. There it now puts Improved Ventilation in the rammer's place, or a Vertical Stabilizer where ventilation is not offered, or an Enhanced Gun Laying Drive where neither is; the Improved and Bounty versions of the build do the same in their own grade. Builds you made or chose yourself are not changed.
- **Equipment changes your vehicle's HP at once:** when the vehicle on screen is also the shooter (a vehicle from the Vehicles list firing its own gun), the HP bar of the shooting emulation (⌖) now takes its hit points from your Config build - the figure the characteristics panel shows: putting Improved Hardening or a Survival Improvement Suite in or taking it out changes the figure right away, and damage already dealt stays dealt. Before, the bar kept the vehicle's stock figure (or the one saved with its export) whatever Config held. Its tooltip names the source as "this build". A battle's own vehicles keep the figure the battle recorded.
- **Respawn modes: each hit names the vehicle of its moment:** in modes where a player comes back in another vehicle (Fort Rush, like Frontline), the battle now remembers every vehicle each player drove and when. Damage rows (rams, fire and the like), hits shown without their own vehicle record, and the target's health figure now take the vehicle he had at that moment instead of the last one he drove; the damage log's check of lost HP uses that vehicle's maximum HP, so far fewer of these battles are marked as incomplete. In the vehicle picker a player keeps one row, with his last vehicle, and its tooltip names the vehicles he drove before. Every saved battle is prepared again when you open it - respawn battles also get their replay read again (some seconds each); other battles come out exactly as before.

## 1.10 (2026-11-13)

- **Window size buttons resize the whole window:** − and + in the page's header now resize the game window itself - its frame together with the page - and centre it on the screen, as if it had opened at that size. Before, only the page's area changed: it shrank inside the old window or spilled over its edges. The largest step now fits the screen entirely, frame included.
- **Lighter return to the hangar:** after a battle, the work on its replay now waits until the hangar has finished loading, and pauses while the Bullba Hits page is loading, instead of competing with them. The battle's replay-based version may therefore appear a few seconds later than before; if the hangar does not report that it has loaded, the work starts after a minute at the latest.
- **Fort Rush battles read in full:** the replay of a Fort Rush battle is now read completely (parts of it were skipped before), and its processing after the battle takes about half the time. The same applies to other special modes whose replays had these gaps; random battles are read exactly as before.
- **Respawn modes: the right tank in the replay scene:** in modes where a player comes back in another vehicle during the battle (Fort Rush, like Frontline), a hit's scene rebuilt from the replay showed the last vehicle that player drove, not the one that was hit - so it could differ from the recorded snapshot of the same hit. It now uses the vehicle he had at that moment. The same fix applies to the estimated aim circles of other vehicles' shots: each is worked out with the gun and movement of the vehicle that fired it. Battles of these modes already processed keep their old scenes until they are processed again.
- **Other vehicles' estimated aim circles no longer blown up by their own shot:** about one estimated circle in six was drawn as it is just after the shot - several times too wide - instead of as it was when the shell left the gun. They are now the size the gun had at the shot. Checked against your own shots, where the true circle is known: the estimate follows the vehicle's movement and turret and hull rotation over the preceding seconds, and after a stop it is not tighter than the real circle.

## 1.09 (2026-11-12)

- **Turning a recorded hit's turret or gun:** the scene now simply stays as you turned it - the hit's row in the list is no longer highlighted, and its shot line becomes a pinned line like one you click on the armour, judged by the page against the vehicle as it now stands ("Pinned point" in the Hit line panel). The note under the pose tile ("The recorded shot's own marks are hidden ...") is gone. Click the hit's row to get the recorded shot back.
- **Armour line easier to read:** the plate and its angle are now joined by the angle sign - "eff 310 mm ← 190 mm ∠ 54°" instead of a dash; the same in the ricochet line.
- **Penetration beside the armour:** the shell's penetration now stands on the armour line, right before the effective armour it is compared with, so the Hit line and Under the cursor panels are one line shorter; the range it is taken at moved into the penetration chip's tooltip.
- **HP bar with ⌖ only again:** the health bar over the scene shows only while the shooting emulation (⌖) is on, as before 1.07; the battle's HP stays in the target's characteristics panel.
- **Opening from a vehicle preview:** while you are looking at a vehicle in the preview (including one you do not own), the Bullba Hits button in the mods list now opens the page on that vehicle instead of the one selected in your hangar - your own configuration if you own it, the top one otherwise. With no preview open it opens on the hangar vehicle as before.
- **Bullba Hits in the Vehicle Comparison menu:** right-clicking a vehicle in the Vehicle Comparison screen now offers "Bullba Hits", like the hangar carousel; it opens the page on that vehicle with the modules (turret, gun, chassis) chosen for it in the comparison.
- **Window size buttons:** − and + at the right end of the page's header make the game's Bullba Hits window one step smaller or larger, from the whole screen through the usual size to two sizes that leave the hangar's vehicle carousel free below the window (one row, then two rows) and three smaller ones. The chosen size is kept with the page's other settings and used the next time the window opens. Outside the game the buttons are greyed out.
- **The page follows the hangar:** while the page shows a vehicle from the Vehicles panel, picking another vehicle in the hangar's carousel shows that vehicle on the page. A recorded battle you are looking at is never replaced this way.

## 1.08 (2026-11-12)

- **Opening the page during a replay's processing:** opening Bullba Hits from the mods list while a battle's replay was still being processed failed to move the hangar vehicle to the front of the queue (an error line in the game's log); it now goes first as intended.
- **Less work right after a battle:** the replay's game definitions are now prepared in the hangar once per game session, before the first battle, instead of right after that battle while the hangar is loading.
- **The hull line last:** in the pose tile under the scene, the hull's angle to the camera now comes after the turret and gun lines.

## 1.07 (2026-11-12)

- **A battle's replay read sooner after the fight:** when the copy the mod made during the battle reaches the end of the fight or the moment you left, the game's final replay file is no longer decrypted - the copy already holds every hit; the final file is read only when the copy cannot be trusted (a crash, a cut copy). On a test battle the replay's processing took about 2 s instead of about 3.9 s, with the same published battle. The first replay of a game session is also built in smaller steps, so it no longer takes one longer pause.

- **Other vehicles' aim circles, estimated from the replay:** in a battle made from its replay, a hit by another vehicle now shows where that vehicle's gun pointed at the shot and how wide its circle was - rebuilt from its gun's movement, its shells and the dispersion formula, drawn as the dashed magenta estimate ring with a dashed cross at its centre instead of the full-aim ring on the hit line. The Circle tile's tooltip says what the estimate can tell: left or right of the aim is meaningful, up or down is not, the size is within about ±25 % (crew and equipment are not in the replay), and what it rests on; the figure over the circle is marked as an estimate. Automatic guns, dual-accuracy guns, the later rounds of a burst and a vehicle in its second mode get no estimate, and the tooltip says why.
- **Each vehicle's data stored once for all battles:** a vehicle's unchanging data - its armour, gun limits, collision parts and shells - is now kept once, in the `definitions` folder beside your battles, and shared by every battle with that vehicle, recorded and published alike; a battle file keeps only what happened. Over 33 recent battles the recorded files shrink from 38 MB to 15 MB and the viewer's files from 43 MB to 20 MB, with 10 MB of shared data. Battles recorded before read and show as they did; a battle's viewer file takes the new form when you open it. A battle whose shared data is missing still opens, with a ⚠ in the battle list and a warning naming what is missing.
- **Smaller battle files, less work in battle:** the recorder now reads and writes the unchanging part of a vehicle - its armour, collision parts, aiming figures and shells - once per battle instead of with every hit; each hit keeps only what happened at that shot. A battle file is about a quarter smaller (51 MB → 38 MB over 33 recent battles). Battles recorded before read and show exactly as before.
- **Your shot's circles from the replay:** in a battle made from its replay, the thick ring of your own shot (where the server's gun pointed as the shell left) is now read from the replay; your reticle and the server's marker still come from the in-game snapshot, and only a shot without a snapshot shows them rebuilt from the replay - the solid one marked approximate, no dashed one when the replay does not hold it. The Circle tile's tooltip says where each circle came from and, when the shot has both, how far the replay's circles stand from the snapshot's. Battles without a replay show their circles as before.
- **A shell's end found by the game's clock:** in a battle made from its replay, a hit is now tied to where its shell stopped by the replay's own clock instead of the moment your client received each message. A shell that stopped one server tick before its hit was linked or not by network jitter; it is now always linked (85 more hits of 2 284 in 33 battles), and a hit inside a rapid burst where two shells stopped a tick apart is no longer given one of them by chance. Battles recorded without a replay keep the old rule.
- **The hull's angle to you:** the pose tile under the scene now also says how the hull is turned to your line of sight - 0° with its front facing you, up to ±180°, with the turret line's sign (+ when you stand to the right of its nose) - and follows the camera as you orbit. It is the figure to copy into Bullba Angles; a click on the line explains it.
- **The target's hit points of the battle:** the target's characteristics panel now shows the hit points the vehicle had in that battle - the HP bar's figure, underlined - where the battle records them; its tooltip gives the stock figure beside it. Without a battle figure the panel shows the stock as before.
- **The Statistics log follows the scene on screen:** viewing a hit's scene rebuilt from the replay now writes its line to the Statistics log too, marked as the rebuilt scene, beside the in-game snapshot's line instead of none.
- **The two hulls compared in the world:** the scene chips' tooltip now compares where the hull stands in the two scenes in the world, where the battle file gives it, instead of how the snapshot's hull sways on its chassis.
- **Less recording in battle:** in random, tournament and training battles that the game records as a replay, the recorder now keeps only the two in-game snapshots the page shows - your own shots and the hits as the game drew them; every other event of the battle (other vehicles' shots, shell ends, damage, fires, rams) comes from the replay after the battle, as it already did. Other modes, and battles without a replay recording, are recorded in full as before.
- **Characteristics of the target too:** the vehicle on the Collision model tile now has its own characteristics panel in the top-right corner of the scene - the same panel as the shooter's, which stays in the bottom-right corner. It shows the target's gun in that battle and its stock figures (the target's equipment and crew are not recorded); a narrow or low scene folds it into its ▤ button.
- **Circle figures by their chances:** the aiming circle's percentages moved from the top-right corner into the Hit line and Under the cursor panels, beside the penetration chance each belongs to.
- **The HP bar stays at the top:** at narrow page widths the Collision model tile and the HP bar no longer drop over the middle of the model; they stay in the top band of the scene, under the target's ▤ when there is no room beside it.
- **Scene icons without words:** a hit of a battle made from its replay always shows both scene icons on the Hit line tile; the scene the hit does not have is a dimmed icon you cannot press, and why it is missing is in its tooltip (click it). The short words beside a single icon are gone.
- **The rebuilt scene is the default:** a hit that has a scene rebuilt from the replay is now shown from it; the in-game snapshot is one click away on the Hit line tile's scene chips. A hit without a rebuilt scene is shown from its snapshot as before, and a scene you picked yourself stays your choice.
- **The target's HP is always on screen:** the HP bar by the Collision model tile now stands without the shooting emulation too, showing the hit points the vehicle had in that battle (the server's figure from the battle or its replay). A stock or exported figure, when the battle did not record one, has a dashed frame and says "Nominal". Its tooltip sums the damage the battle logged against the vehicle and how much of its HP is not in the log.
- **Vehicle filters keep the list you chose:** with "This battle" selected, a filter (a class, tier, nation or the search) now narrows the battle's vehicles instead of switching the list to "All vehicles"; only the two list buttons switch it. A filter that leaves none of the battle's vehicles shows an empty list that says so.
- **The scene switch is on the Hit line tile:** the two scene chips there - the camera for the in-game snapshot, the reel for the scene rebuilt from the replay, each with the page's chance in that scene - are now the switch: click one to see the hit from that scene; the one on screen is framed. The small icon switch in the scene's toolbar is gone (in a narrow window it was folded into More, out of sight).
- **Nothing the recorder saw is lost to the replay:** when a battle's replay lacks a hit, an HP change or a shell's end that the in-game recorder caught (a special mode's replay may not be read in full), the battle now shows it as the recorder had it, and its warnings say how many; before, it was left out.
- **The rebuilt scene at the moment the game drew it:** a scene rebuilt from the replay now poses every vehicle at the moment the game showed it on screen (about two of its network updates behind, so a far vehicle further back) and turns the turret and gun smoothly between the replay's steps instead of taking the last step. Its turret, gun and position now sit closer to the in-game snapshot (another vehicle's turret: 1.4 instead of 2.6 degrees in nine hits of ten), and its verdicts agree with what the server did a little more often. Hits recorded earlier get the new scene when their battle is published again.
- **Wheels and armoured parts in the rebuilt scene:** a scene rebuilt from the replay now has a wheeled vehicle's wheels (at their rest place, as in the in-game snapshot) and the armoured attachments of the CAV mod. 71 (its crest) and the AS-XX 40 t (its containers, shown at their default position: the replay does not say whether they are open). A hit the game saw land on a wheel or on such a part, among them the hits of the death camera, now has its point and verdict in the rebuilt scene instead of none.
- **Why the rebuilt hull sits level, in its own words:** the rebuilt scene's note now says what the replay lacks - the game sets a vehicle's tracks on the ground and sways its hull after shots, neither of which the replay records - instead of "no suspension tilt". For a vehicle that aims with its hull (the Strv 103B, Type 71 and the like) the rebuilt hull already stands as the game drew it; only its tracks may differ.

## 1.06 (2026-11-11)

- **Battle log from the replay:** a battle's hits now come from its replay, so the hits the recorder never saw - the ones in the death camera after you are destroyed - are in the list too, with their damage and both vehicles. Their rows carry a small reel mark: they have no in-game snapshot.
- **Two scenes of a hit:** a hit keeps the in-game snapshot of the target (its pose and armour as the game drew them) and also gets a scene rebuilt from the replay. A small switch in the scene's toolbar - a camera for the snapshot, a reel for the replay - shows the same hit from the other scene without moving the camera; the page remembers your choice, and the snapshot is the default. A hit of the death camera is shown from the rebuilt scene, its only one. When a hit has both, the Hit line tile shows the page's chance in each beside what the server did, in amber where the two disagree, and its tooltip says how far apart the two scenes are. The rebuilt scene puts the hull at rest (the replay has no suspension tilt) and takes another vehicle's turret and gun in steps of about a third of a degree.
- **Ram damage adds up:** a ram is shown from both sides. The HP each vehicle lost in a collision is a row of its own, dealt by the other vehicle, the way the server counts it. Until now one vehicle was called the rammer and the HP it lost stood in no row, so the damage you dealt could add up to less than the HP the enemy lost. Battles recorded earlier show the missing rows as well.
- **⇅ on every scene:** the swap button no longer disappears on a ram or fire row, or after you pick a shooter from the roster there or beside a vehicle from the Vehicles list. Whenever two different vehicles hold the two roles and the other one has a collision model, ⇅ swaps them; on a ram or fire row the same button takes you back to the event.
- **Faster aim figures:** the penetration figure of the aim circle is worked out about 1.5-1.8 times faster, the verdicts of the Statistics log a little faster, and a scene with a turned turret is ready sooner. The figures themselves are exactly the same as before.

## 1.05 (2026-10-30)

- **Client 2.4.1.1:** the mod is built for World of Tanks PC NA 2.4.1.1 and installs into `mods\2.4.1.1`; the recorder itself is unchanged. The event vehicle lists follow the new client (Halloween, Last Stand, Story Mode); your recorded battles are kept.
- **File names:** the installer and the archive name the game client they are for: `BullbaHits-1.05-WoT-2.4.1.1-Setup.exe`.

## 1.02 (2026-10-13)

- **Client 2.4.1.0:** the mod is built for World of Tanks PC NA 2.4.1.0 and installs into `mods\2.4.1.0`. The game's 18 new vehicles are in the Vehicles list; your recorded battles are kept.
- **Installer:** it no longer adds the hangar mods panel (ModsList and OpenWG Gameface): the builds of them it carried do not start on 2.4.1.0. A modpack's own panel lists Bullba Hits as before; without one, open the page by a right-click on a vehicle or with the desktop shortcut.
- **Modules:** the expanded characteristics panel lists the durability of the vehicle’s modules under Survivability - ammo rack, engine, fuel tanks, radio, gun, turret ring, vision devices and tracks, each whole / after the crew’s own repair - and the engine’s chance to catch fire. The mod writes these into each vehicle’s characteristics file; the files already on disk are written anew in the background after the first start, without a question.
- **Tracks:** when the line of a hit, of a pinned point or under the cursor meets a track first, the panel shows what that spot of the track takes - its durability at a driving wheel, three times that between the wheels - beside the damage the shell deals with its spread, and for a recorded hit whether the track was broken. Facts, not a verdict: the target’s equipment (Improved Hardening makes a track 1.5 times as durable) is not in a record.

## 1.01 (2026-10-10)

- **Tier XI vehicles:** a tier XI vehicle picked in the list is shown with its skill tree fully researched - the characteristics panel in both views, the emulated gun and its shells (a Pz.Kpfw. Neu: 42 km/h, not 40; 280 mm of penetration, not 275), and ⚙'s tooltip says so. The mod writes the files of these 28 vehicles again by itself after the update; no model is exported again. Recorded shots keep what the battle recorded.
- **A ricochet looks like a ricochet:** a recorded ricochet whose shell left the vehicle now gets its bounce arrow too - dashed, from the ricochet point, at the angle the shot came in at. It is decorative: it shows the bounce, not where the shell went. Before, the second arrow was drawn only when the bounced shell met the vehicle again. A pinned shot's bounce into the air is that same arrow, with a head.
- **Autoreloader (⌖ with ◔):** a shot fired while a round is loading back now starts that load over, as in the game - before, the emulated magazine kept the part of the load already done, so rounds came back too soon (on a Progetto 65 emptied in one go, the first round after about 3 s instead of 14 s). The magazine's tooltip says so.

## 1.0 (2026-10-05)

Builds 0.9.3 to 0.9.9 were never released; their changes are listed here. From here on the versions go 1.01, 1.02 and so on.

- **Vehicles without a model in the game client:** a vehicle the client lists but has no collision model of (Nameless, Edelweiss) is no longer counted as a failed export. Export all models does not try it and does not ask about it again - the "2 vehicles failed" question is gone - until a game update brings its model. Its row in the Vehicles list is dimmed and says "not in the game client"; a click shows its characteristics and says why there is no model instead of waiting for an export.
- **Shots from point-blank range:** a shot fired from a few metres opens with the hit point in view and the orbit centre - the vehicle's centre or the hit point, whichever is chosen - inside the frame. The view used to be shifted so far that both were off the top of the screen, the floor under the hull stood mid-screen and the camera seemed to turn round a point on the ground. The zoom still does not go below ×1, and the camera stays on the shot's line. Fit on any vehicle brought that close is fixed the same way.
- **⇅:** the camera stays where you put it, in both directions - it no longer jumps to the hit point and back to the shot's view. The shooter's vehicle stands as the record has it at the shot (else as the vehicle on screen stood); a turret or gun you turn on either vehicle is still there when you swap back to it. Clicking the hit's row shows the recorded view and pose again.
- **⇅:** the vehicle that was the shooter is a vehicle like any other now: the pose tile shows its own angles and gun range (it said "from the recorded pose" and let the gun turn ±45°).
- **Shooter row:** the shell icons beside the Shooter tile stay after ⇅ and are the new shooter's own shells, and the ⇅ button and the Shooter tile no longer move when the row's contents change - ⇅ can be pressed again and again without moving the pointer.
- **Pose tile:** the note about the recorded shot's hidden marks shows only on a scene that has a recorded shot.
- **Statistics log:** the check of a battle's hits no longer stops while you rotate the scene, keep the cursor over it or aim with ⌖ on, and takes a hit every 16 ms instead of every 150 ms - a battle of 100 hits is checked in about two seconds.
- **Statistics log:** a battle is checked once. Opening the page or the battle again writes nothing a second time; a battle is checked again when its file changes or the mod is updated. The header shows the points of the open battle.
- **Statistics log (offline):** `tools/verdicts_offline.cjs` runs again (it stopped with "host is not defined" since 0.9.2).
- **Hits / Vehicles:** the switch only changes the list you pick from and never changes the scene. Opened from the game on a vehicle, the first click on Hits lists the battle's hits and leaves the vehicle as you turned it; a vehicle still being exported arrives whichever list is open.
- **View:** every new scene keeps the camera, the turret and the gun of the scene on screen - ram and fire tiles, a hit whose point was not restored, the ⇅ of a hit too. A hit with its recorded shot still opens in the shot's own view.
- **Saved battles:** a hit refreshed on screen (its models arrive, the game prepares the battle again) keeps your camera, turret, gun and pinned point, in either list.
- **⇅:** two browsed vehicles can be swapped from the Hits list too.
- **Window in the game:** the window sometimes opened blank - a blue background and nothing else - although the page in it was running; opening it again helped. The mod now asks the game to draw the window again once the page has loaded and when the game reports the window's picture, and writes the window's steps to game.log (lines `Bullba Hits window +… ms: …`). Whether this removes the blank window is not known yet: the cause is still being looked for, and those lines are what will show it.
- **Game updates:** the mod rebuilds only what the update really changed. A collision model is exported again only when its own file in the game changed; models exported by earlier versions of the mod are kept and reused. A characteristics or vehicle file is rebuilt only when its own game files changed, or when the game code that builds it changed; a change in game code the mod does not run (such as the crew tables of 2.4.0.2) rebuilds nothing. The rebuild runs in the background, and a file is written only when the result differs. After 2.4.0.2 the mod had rebuilt every model, vehicle and characteristics file with the same content.
- **Startup:** no vehicle is exported while the game starts any more (after 2.4.0.2 this took 31 s, and the page could not be used meanwhile), and an ordinary start queues no work.
- **Vehicles list:** a vehicle exported before a game update stays shown as exported.
- **Saved battles:** no battle is rebuilt when the game starts or in the background any more (after 2.4.0.2 the mod rebuilt all 222 in 5 minutes, mostly into the very same files). A battle whose file is out of date opens at once as it is; the game prepares that one battle meanwhile, and the page shows the new file when it is ready. A file that comes out the same is not rewritten.
- **Saved battles:** a battle of the previous game version keeps its outer track pair, its wheels and its armoured parts when it is prepared again, as long as the game files they come from did not change. The battles that lost them after 2.4.0.2 get them back when you open them.
- **Export all models:** it no longer waits behind background work, and it no longer waits for the characteristics to finish. When it has to wait, the button says what for - the battle or the game's other tasks.
- game.log: one line says which game files changed since the last start, and one says what the background check rebuilt and how many files differed. A difference the mod did not expect is logged as "Missed change".
- **Client 2.4.0.2:** the mod is built for World of Tanks PC NA 2.4.0.2 and installs into `mods\2.4.0.2`. The recorder and the viewer are unchanged; your recorded battles are kept.
- **Installer:** it checks the client's version and region, not its build number, so a small game update that keeps the version needs no new installer. A recorder left in the folder of an earlier client is removed.

## 0.9.2 (2026-09-28)

- **Aim emulation:** ↺ starts over the shooter's gun too - cold, reloaded, a full magazine - not only the target's HP and Hitmarks, so an overheated gun is unlocked at once.
- **Smoother rotation and aim circle:** the page now runs one frame loop. Mouse moves are applied once per frame at the frame's own time, spread evenly over the frames instead of in the uneven bursts the game sends them in. Rotating the camera, panning and dragging the turret or gun move by even steps (steadiness on a test bench: 0.37 → 0.04 spread per frame). The aim circle no longer stands still for a frame while the cursor moves.
- game.log: the frame line also gives the mouse input per frame and its cadence, how evenly the camera and the circle moved, and for each frame over 25 ms whether the page or the game held it.
- The Statistics log's background pass waits while you rotate, aim or move the cursor over the scene, instead of loading models in the middle of it.
- **Aim emulation:** the live aiming circle has a centre mark where the gun points, in the Settings → Crosshair shape (cross or dot) - small and thin, so it hides no tracer and stays apart from the mouse pointer while the turret catches up.
- **Aim emulation:** Settings → Pointer: Current (as before) or Chevron (the game's arcade sight) for the mouse pointer over the scene. The game's own window draws its arrow either way.
- **Export all models:** while it runs, the button shows the time left beside the count.

- game.log: while the page is in use, one line every ~5 s of activity gives the real frame rate - frames/s, p95, p99 and the longest frame - for orbiting, the aim emulation and hovering apart; an idle page logs nothing.
- **Aim emulation:** the circle's figure and a shot's figure are computed in a background thread of the page (a Web Worker), no longer between frames: the frame keeps ~0.3 ms of the circle's work instead of ~3 ms, and the fine figure lands sooner. The Statistics log's background pass after a battle opens runs there too. Same figures to the bit; where no worker can start, the page computes as before.
- **Aim emulation:** the rays through the armour no longer leave garbage behind (about 7× less memory churn per ray, rays ~10 % faster), so fewer garbage-collection pauses hit a frame.
- **Aim emulation:** after a new pose or model the circle's figure comes back faster (a heavy model ~0.05 s instead of up to ~0.7 s): the background thread gets the page's ready-made search tree instead of building it again, and drops figures nobody waits for any more. If that thread ever stops answering, the page computes the figures itself within 5 s instead of waiting forever; it holds less memory and frees it when you leave ⌖.
- **Armour map:** a new pose, model or Soft lighting under a still camera draws the exact ricochet trace at once, in one pass instead of two.
- **Armour map:** the ricochet trace ("Always") costs the graphics card up to ~3.5× less while you rotate the camera: the few pixels whose bounced shell would search a long way are cut short until the camera stops, and 0.15 s later the exact map is drawn. The picture at rest is unchanged.
- **Smoother hangar while models are exported:** a collision model is read about 10× faster (median 70 → 7 ms, the slowest 2.9 s → 0.06 s), so Export all models and a vehicle's first open no longer freeze the hangar for up to seconds; the model files are the same bytes, nothing is exported again. game.log names a model that took over 0.1 s and gives the models' times at the end of Export all models.

## 0.8.9 (2026-09-28)

- **Aim emulation:** the aiming circle moves smoothly on heavy models. Its figure is computed a few milliseconds per frame instead of in one go (which froze a frame for ~20 ms every 0.12 s while moving and ~80 ms when it came to rest); it may lag a few frames and lands on the same value. A shot's own figure is computed the same way.
- **Faster page start:** the armour map's shader compiles about 0.9 s faster on the game's graphics path (it had doubled in 0.8.7), with the same map.
- The circle's tiles and the speed and reload figures are only rewritten when they change.
- game.log: the page's frame-rate line also gives the longest frame of its 3-second sample.

- **Fix (game start):** the export no longer rewrites every saved battle before doing anything else (in 0.8.7 that took minutes with the page open, and held back the wheels of wheeled vehicles, the characteristics and every export). Only battles that changed are published again, in the background after the vehicle updates; the first start after an update does them all once. game.log has one line with the start's timings.
- **Fix (game start):** that background work runs in short slices (~0.1 s) with the game getting as much time between them, and stops for a battle, a drag or a click - a clicked vehicle no longer waits for a whole battle. The open battle is no longer read again every few seconds while other battles are published. A new build publishes the saved battles again only when their format changed; a battle whose model file was deleted, or whose model or vehicle file failed to read, is published again at the next start.
- **Vehicles (in the game):** a vehicle whose file is out of date (a wheeled one without its wheels, a CAV mod. 71 or AS-XX 40 t without its armoured parts) is exported again as soon as you open it, in the configuration it had, with the spinner, instead of showing the old model; its row's tooltip says so. Outside the game such a row opens its file as it is.

## 0.8.7 (2026-09-27)

- **CAV mod. 71, AS-XX 40 t:** the gun's armoured crest (30–150 mm) and the armoured ammunition containers (20 mm) are part of the hit model: drawn on the exported vehicles (the crest in its first position, the containers closed), recorded with their pose when a shot lands on them - the details name the crest's position (1–4 of 4) - and counted as the vehicle's armour on the panels, the map and the Statistics log. Existing exports of the two are updated in the background at the next game start.
- **CAV mod. 71, AS-XX 40 t:** a crest or container pose the game cannot have (after a crit, a stale index) is no longer recorded, and a recorded pose far off the game's rule is drawn at the default position, the tooltip saying so. The tooltip and the details read "At the hit: position 2 of 4 · 3.3°" with the fit; the Statistics log carries `prefabPose=` and `prefabFit=`. A part not read yet says "armoured part not read yet" (was `'resource'`); a crest whose model fails leaves the scene incomplete, as any part.
- **Fix:** a page opened on a vehicle from the game could stay on "Preparing the model…" for good (when the vehicle's file was read before the vehicle list).
- **Armour map:** two plates lying in one plane (such as a crest face in the plane of the mantlet) are now taken in the same order as the panels and the log; the map could paint the wrong one of the two.
- **Statistics log:** `partialRay=` tells whether the shell met the part the scene lacks; a line whose shell did not is judged as usual, so a disagreement on the hull is no longer hidden.
- **Wheeled vehicles (battle):** the wheels' game files are no longer read during a battle, nor while a hit is being published in the garage (a background job reads them) - a hit on a wheeled type not seen yet gets its wheel bodies right after the battle; a failed read is not retried on every hit. A shot through a wheel into the hull draws its line and camera from the hull point; the armour map keeps the plate behind several wheels after a ricochet. The Statistics log marks a line computed without a wheel body (`partial=`).
- **Wheeled vehicles:** the wheels are part of the hit model now - each a 5 or 10 mm screen, as in the game. They are drawn on exported vehicles and on new hits, a shot through a wheel loses that thickness before the hull, and a hit on a wheel lands on it ("Wheel 3") instead of having no point. Wheeled vehicles exported earlier are exported again once, in the background after the next game start; hits recorded before stay as they were.
- **Emulation / Manual motion:** a click on the speed tile opens two sliders - hull speed and hull traverse, 0-100 % of the shooter's current top figures - that hold the circle in steady motion, so what a stabiliser, a rotation mechanism or a skill does on the move can be compared without driving. The tile shows the speed and the turn and gets a gold frame; the model stays put, the turret follows the cursor, shots fired use the motion. The shares survive a new shooter, Config and a restart (100 % stays the top); any of W A S D ends it.
- **Config:** the default build is rammer, hardening and turbocharger; built-in presets for it in Standard, Improved and Bounty.
- **Mode button:** one button on the shooter's characteristics panel (it replaces the panel's ◐ and the ⌖ strip's mode button), in a colour of its own, and now in plain view too: siege, turbine, Rapid, salvo, the Szakal's stance, the XM69's gyro, the Black Rock's Burst, the rocket, the Taschenratte's and Ho-Ri's second gun, and the shell switchers (Pz.Kpfw. 55 and the other German switchers, the Gorilla's low charge, on records that carry both shell sets). One press switches the panel's figures, the circle, the aiming, the shells and the penetration together. Plain view and ⌖ with ◔ off switch at once; ⌖ with ◔ takes the game's times and cooldowns. Switching ⌖ or ◔ keeps the mode; a recorded hit starts in its recorded mode. On a small scene the button stays beside ▤. The Settings checkbox "Mode switch time" is gone (◔ decides now).
- **Vehicles (in the game):** clicking a vehicle without a model now shows a spinner on its row and on the scene until the model is on screen, or says why it failed (no channel to the game, nothing within 30 s) instead of seeming to do nothing. The export runs at once, ahead of background work and even while you drag the scene; the page picks the model up within 0.4 s of it being written (was up to ~3 s), and a vehicle's armour data is read several times faster. A second click on the same vehicle is no longer ignored, and ⇅ to a shooter without a model asks the game for it too.
- **Characteristics / Export all models:** the time the question gives is now the real wall-clock time at this PC's measured pace (it said ~9 s for a characteristics sweep that took 74 s), in minutes and seconds ("about 1 min 15 s").
- **Characteristics / Export all models:** while the page is open a sweep now gets about half of the time (it got about a quarter); after a game update the characteristics of your exported vehicles are ready in seconds instead of ~50 s.
- **Config / Consumables:** three slots as in the game - a click opens the list of the game's consumables; no item twice, one food, one fuel. Repair kits, first aid kits, extinguishers and the rest can be fitted too (they change no characteristic). Saved builds keep their food and fuel. Camouflage stays a tile of its own beside the slots.
- **Config / Field modification:** one tile showing what is on; a click opens the levels under it. A pair with no side chosen shows both sides dim, as in the game; the level numerals are muted.
- **Field modification:** a shooter picked from the Vehicles list without an exported model (known only from his characteristics) now gets his field modification and the garage's equipment rules (the characteristics files are rebuilt once at the next game start).

## 0.8.6 (2026-09-26)

- **Shooter:** another shooter picked through the Shooter tile keeps the model on screen - the battle's own record - instead of re-reading the vehicle's export (event vehicles such as the Waffenträger Panther II showed "Complete vehicle model unavailable"); its pose, pinned point, ⌖ shot and health stay.
- **Vehicles:** picking another collision model keeps the view - camera angle, distance, zoom, turret and gun (clamped to the new vehicle's limits) - and the shooter's shell; going back gives the same picture.
- **Shooter:** a model picked without choosing a shooter is shot by the shooter on screen, else by the last shooter used (remembered across restarts) - no longer by itself; opening a vehicle from the game keeps the shooter too.
- **Shooter:** another shooter (Vehicles list or the battle's roster) keeps the camera, the turret and gun pose, a pinned point and the ⌖ shot on the model, and takes his shell of the same type (AP ↔ APCR nearest) instead of his first AP.
- **⇅ of a recorded hit:** the shooter's vehicle opens from the shot itself - looking back from the hit point at the recorded range, his turret and gun as recorded (own shots and incoming hits with the shooter's movement); other hits keep the camera on screen.
- **Vehicles:** switching to the Vehicles panel over an empty scene, or a roster seat's model, keeps the last view instead of the default one.
- **Camera:** the wheel over the Distance and Zoom sliders now glides the camera smoothly like the scene wheel (Distance at half its step, Zoom at the Ctrl + wheel step, no modifier needed); over their boxes one notch is 1 m / 0.1. The Height slider moves 5 cm a notch.
- **Fix:** the armour map no longer paints false "bounced shell penetrates" patches where a track lies flush with a side plate (seen on one side of Obj. 430U).
- **Ricochet:** after a ricochet an AP/APCR shell flies on with 75 % of the penetration it had left, so screens before the ricochet now count (Obj. 430U side: 160 mm instead of 186). The ricochet chip shows both figures, e.g. "pen 214 → 160 mm".
- **Ricochet:** shells the game never lets fly on after a ricochet (AAAC, Charlie 3, Delta 6, JPNh, PG70 autocannons) now stop there, on the panels and on the map - older battles too (filled in from the shooter's vehicle when the game starts).
- **Statistics log:** the point after a recorded ricochet uses the same rule (it used the full penetration).
- **Armour map:** two different plates at exactly the same depth are taken in one fixed order, the same on the panels and on the map.
- **Emulation:** moving the aim up or down no longer widens the circle - only turning the turret does, as in the game (a cursor going up at 10 °/s gave ×1.41, now ×1.0). The gun follows vertically at its own elevation speed.
- **Emulation:** the shell leaves the gun's real firing point (a barrel may sit up to 2 m from the gun's pivot), and twin- and dual-gun barrels alternate; twin autocannons fire from one point, as in the game.

## 0.8.3 (2026-09-26)

- **Vehicles:** Export all models in the Vehicles list (in the game) exports the collision model of every regular vehicle - no event or special-mode vehicles - for viewing outside the game too: about 190 MB and 20 min the first time (it asks first, with the estimate). It runs only while the viewer stays open, never in battle, a vehicle you click still goes first; the bar beside the Statistics log shows it and ■ stops it. After a game update only the vehicles whose game files changed are exported again. Your own vehicles keep your configuration.
- **Vehicles:** outside the game a vehicle without a model says where models come from: the game, by a click on the vehicle there or Export all models.
- **Settings:** `exportAllVehicles` in settings.json is no longer read; Export all models replaces it.
- **Speed:** the first model exported in a session starts about 3 s sooner (the game's model index is read about 30 times faster).
- **Vehicles:** the list of all vehicles shows only the vehicles a player can have in the hangar: no event, Story Mode, onboarding, battle-mode (Onslaught) or internet-cafe copies. "This battle" still lists the battle's own vehicles.
- **Game:** the mods list button opens the viewer in the Vehicles mode on the vehicle selected in the hangar; the battles are one click away (Hits).
- **Hits:** a click on a critical-damage icon of a hit tile shows what it means instead of opening the hit.
- **Hits:** critical-damage and damage-source icons are the game's own 16 px icons: yellow/red modules, a yellow/red track instead of the white picture, and the damage log's crit, fire, ram, fall and strike icons (green for damage dealt, red for damage taken, as in the game).
- **Hits:** the icons sit in a fixed column on every row, so the flags line up.
- **Circles:** the "?" of the circle tiles stands at the right end of the top row (the shell row's own "?" is gone) and no longer jumps with "Under the cursor"; the Cyan and Magenta tiles' tooltips share one short layout, name their colour and show their heading in it.
- **Scene:** Zoom redraws the map at once, like Distance (no blurred scaled picture while it changes).
- **Scene:** Fit and the framing of a newly shown hit never zoom out below ×1 (a wider view than any in battle); the Zoom slider and Ctrl + wheel still can.
- **Scene:** Lock beside Zoom keeps the zoom you set while you switch between hits.
- **Emulation:** a tank destroyer's hull turns by itself towards a cursor past the gun's sector with the ⌖ mode off too, as in the game; the ring no longer stops at an invisible wall.
- **Emulation:** without the ⌖ mode a shot whose circle centre is off the vehicle is not fired: no tracer into empty space (in the ⌖ mode shots still miss).
- **Emulation:** holding the button fires a burst only in the ⌖ mode (target HP); otherwise a held button is a plain click and a hesitant turn of the vehicle no longer fires a shot.
- **Help:** the words "cyan" and "magenta" in tooltips are shown in those colours.
- **Vehicles:** the mod prepares the characteristics of every vehicle of the client (about 9 MB), and after a game update only of the vehicles whose game files changed. It asks first when the viewer is open in the game (Start / Later, with an estimated time), runs only while the viewer stays open, never in battle, and a vehicle you click still goes first. A small bar with "done / total" beside the Statistics log shows the progress, ■ stops it; an unfinished run asks to continue the next time. Models still come on demand.
- **Vehicles:** outside the game the list shows every vehicle. A vehicle without a model opens with its characteristics panel, Config and gun/turret pick; the scene says the model is not exported yet. The "Exported" flag filter narrows the list to vehicles with a model.
- **Characteristics:** the panel is now a compact two-column table. ⚙, ▴ and "?" sit on a row of their own above it; under them the HP and the gun. Firepower: the DPM with the reload beside it (for a magazine or autoloader: the time between rounds beside the DPM, the magazine reload — per shell for an autoloader — and the rounds under them), then dispersion | aiming and the stabilisation figures. Stabilisation, Mobility (speed above specific power, turret traverse above hull traverse) and Concealment (view range; standing above moving) stand as column blocks. The second-mode switch (siege, turbine…) sits at the left of the controls row; specific power has an engine icon.
- **Help:** a tooltip or "?" in the lower half of the window opens upward, so the characteristics panel's help no longer covers the panel.
- **Shells:** a hit whose shell the record does not name (e.g. the White Tiger boss's stun shot) is no longer grey or left on the previous hit's figures: it takes the shooter's own shell of the same type, else calibre, else his first, marked ◌ assumed with the reason.
- **Hits:** the list now holds all damage, not only shots: rams, fires, artillery strikes, falls and event abilities stand among the hits at their time, each with its own glyph, filtered like the hits. A fire is one row at its end with its total; its tooltip names the hit that set it.
- **Hits:** such a row opens the damaged vehicle without the penetration map: after a ram the touched part red with a red cross at the contact, after a fire a burnt look.
- **Hits:** a small ≠ beside the hit count when this vehicle's logged damage does not add up to the HP it lost; a click says where and by how much.
- **Recorder:** records where two vehicles touched around a ram, and the shot that destroys a vehicle. Battles recorded since 0.7.20 get their rams, fires and other damage after the next game start; older ones have none.

## 0.8.1 (2026-09-24)

- **Hit line:** the shot is now drawn along the shell's whole real flight from the tracer: a dashed arc from a dot where it left (the drop of up to a metre at long range included) to an arrowhead at the hit, instead of the short stub; the record view puts the camera at that start. More hits find their tracer (up to 5 m off, when nothing else of that shooter is near).
- **Hit line:** a small mark on the hit-line panel when the game drew the vehicle more than 0.5 m from where the server hit it (the game draws vehicles about 0.2 s late); a click says how far and why.
- **Hit line:** when the shot seems to come from under the ground (0.5 m or more below the tracks), a mark says how far and how much of it is the vehicle's own lean, with a dashed square for the world's level.
- **Circles:** temporary lab (Settings → Shot ring lab): Ring axes draws each recorded ring's axis from a dot where its gun stood; View from puts the record view of your own shot at your gun at the press, the server's gun then, or the shot (default).
- **Scene:** a click on a Circle tile (or the hit-line panel) shows its words instead of firing the emulated gun or pinning a point under it.
- **Scene:** the Circle tiles have their own "?": what each ring is and what the figures mean.
- **Circles:** your own recorded shot now also shows the circle the server really fired it from — a thick, translucent ring of long dashes (99 shells in 100 land inside it) beside the two thin outlines of your reticle and the server marker at the press. The Circle figure is taken over it.
- **Circles:** on the move the two thin rings now stand where your reticle and the server marker really were when you pressed fire (they used to swing aside by the distance the vehicle drove before the shell left).
- **Circles:** Settings → Shot ring switches it on or off and sets its opacity (25 % by default, pale cyan); Settings also has a lab to tune its look (colour, thickness, dashes, placement).
- **Settings:** Screen opacity is 20 % by default.
- **Circles:** a ⚠ beside the Circle tile marks a shot ring that is one server tick uncertain; a click on it says what that means and how far off it may be. Two-gun salvos no longer get a false ⚠.
- **Recorder:** keeps the first two server aim updates after each of your shots (about 0.4 KB a shot; a two-gun salvo shares one record, and a shot at the very end of the battle keeps what came), so the ring of new battles is exact in that case too.
- **Scene:** turning the vehicle with the mouse is half as sensitive: about one full turn per 1500 px of drag, and smoother in the game browser.
- **Scene:** turning the vehicle with the mouse no longer stops after a few degrees when some text on the page is selected.
- **Emulation:** the target's health bar takes a roster row only when it names the same vehicle, and its tooltip says whether the figure is the server's own (equipment included) or the roster's figure from before the vehicle was seen.
- **Emulation:** the gun or turret picked on the characteristics panel (or in Config's Turret row) is now the gun the emulation fires: its circle, aiming time, reload, magazine, heat and mode button, and its shells (marked ⇆). The picked gun starts loaded, cool and fully aimed. The recorded ring and the hit's own shell stay the ones that fired. Picking the gun that fired (●) goes back to the recorded gun.
- **Emulation:** switching to another hit of the same vehicle fired with a different gun also starts the emulation over for that gun.
- **Emulation:** the live aim ring (cyan, with the reload on it) is drawn over the magenta ring of a pinned shot, so the reload no longer hides under it.
- **Scene:** turning Zoom (its slider, its box, Shift + wheel, Fit) scales the picture at once without redrawing the armour map; the map sharpens a moment after the zoom stops. Lines, rings and tracers stay sharp throughout.
- **Scene:** the wheel over the scene redraws a few frames less per notch at no cost to the picture.
- **Distance:** the Distance field and slider are the shot's range, from the camera to the hit point, and penetration is taken at it; switching the orbit centre between the vehicle and the hit no longer changes the range, the penetration or the map. Without a hit point it is the distance to the orbit centre.
- **Scene:** with Auto-frame on, the zoom Fit picks no longer jumps on the next camera move, and panning no longer changes the size of the vehicle.
- **Scene:** while the turret or gun is dragged, the ricochet hatching is off until the pose is set, instead of being drawn for the old turret position.
- **Scene:** hover, pins and the emulated turret find the point under the cursor much faster on heavy models.
- **Settings:** the Soft lighting depth slider no longer redraws the whole map on every step.
- **Controls:** every wheel notch over a slider or a number box moves it by one step of its own (Distance 1 m in its box, Zoom 0.1), whatever the pace of the turn: the wheel is for the fine value, dragging for the coarse one; Distance works out the shell once the turn stops.
- **Controls:** the mouse wheel over a slider no longer stalls or slips: the value moves at once, the page redraws once per frame and saves the settings once the turn is over; the number boxes beside the sliders (Distance, Zoom, Height, Pen., Cal., α) take the wheel too, their arrows still work.
- **Records:** a start of the game on which a saved battle or vehicle file cannot be read (held by an antivirus or a backup, or a battle file copied under another name) no longer deletes collision models; unused ones are cleaned up on the next start that reads everything.
- **Records:** a battle file that lost its first line, or a battle whose export fails the same way five times in a row, no longer stops new battles, models and characteristics from being exported for the rest of the session; that one battle is skipped with a single log line and read again on the next start.
- **Records:** watching a replay or spectating no longer creates an empty "live" battle in the list.
- **Records:** recording no longer stops when you are destroyed in Onslaught (or Steel Hunter): hits, shots and damage between the others are recorded until the battle ends.
- **Records:** in Onslaught the battle's roster follows each player's vehicle choice and names the enemies once they are known, and every vehicle seen in battle carries its real hit points (equipment included), which the health bar uses.
- **Installer:** no backup copies any more; installing removes the backup folder earlier versions filled, the previous recorder build and our own files the page no longer uses. Records, settings and other mods are untouched.
- **Emulation:** the target's health bar shows its figures inside it (left / max); its tooltip says where the figure comes from.
- **Emulation:** ⇅ in an Onslaught battle, or in a battle recorded before 0.7.20, keeps the health bar: a vehicle with no hit points in the roster takes its stock figure from its characteristics file. A browsed vehicle uses its own export, not the battle open beside it.
- **Scene:** every way of showing a scene (a hit, ⇅ and back, another shooter, the vehicle browser, another battle or seat, switching the side panel) now draws the tiles, the ⌖ strip, the health bar, the characteristics panel and the "?" icons the same way; an emptied scene no longer keeps the previous hit's strip or controls.
- **Help:** the "?" icons no longer disappear for good after the toolbar reflows or the scene changes; the help mode ends when its "?" leaves the screen.
- **Scene:** the battle-list refresh no longer puts the recorded hit back over a ⇅ view, a picked shooter or a browsed vehicle; switching the side panel keeps a browsed vehicle and its camera; another hit of the same vehicle from another battle gets its own aiming circle at once; a model still exporting stops writing "Exporting…" once you open something else.

## 0.7.41 (2026-09-23)

- **Camera:** a clinch hit keeps the camera on the shell's line at the recorded range; Fit only zooms and no longer backs the camera off to the side.

## 0.7.40 (2026-09-23)

- **Emulation:** a crosshair switch ⌖ beside the collision-model tile turns on Target HP, the RNG shot and Hitmarks together; it is off each time the page opens, so a hit shows as it was recorded. With it on, an emulated shot lands at a random point inside the aiming circle, by the same distribution the circle's percentage uses, and the shot line and the panel follow it.
- **Emulation:** Target HP gives the vehicle on screen a health bar from the hit points the battle recorded for it (Onslaught health in Onslaught); a shot that gets through takes off its alpha or the reconstructed non-penetration damage ±25 % (±12 % in Onslaught) - the tooltip says the roll's shape is an assumption. The health stays when you pick another shooter; ↺ or another vehicle on screen fills the bar again and clears the marks.
- **Emulation:** Hitmarks are cut into the armour along the shell's line on every plate the shot met, 0.7 calibre across - round square-on, an oval at an angle, never past the plate's edge: a penetration is a black hole with a dark red glow, a stopped shell a grey scrape, a ricochet a lighter grey skid. The last 500 shots are kept; marks on the turret and gun turn with them.
- **Emulation:** with ⌖ on, a strip at the top beside the model tile holds the reload, the magazine as a row of rounds (loaded, spent, the next one lit, the loading one filling up; one bar over 12 rounds), gun heat, the mode button, ◔ real reload, the target's health bar and ↺; with ⌖ off it is gone. On a narrow screen it drops under the tile.
- **Emulation:** real reload ◔ (on by default) loads the gun as in the game: letting go does not reset the reload, a press before the gun is loaded does not fire, a clip keeps its rounds between presses and reloads in full once empty, an autoloader loads its spent rounds back one at a time, and an improved autoloader (Progetto 54/66, Bisonte C45, Stone Sentinel, Toro, Rinoceronte, Bélier) loads the next round faster after a pause. A refused press blinks the blocking indicator and the circle red.
- **Emulation:** one press fires a burst gun's whole burst (Donnola, Char Mle. 75, Durendal, MBT-B, 121-2 Ziqiang, tier I-IV autocannons), the rounds before the last widening the circle by the gun's in-burst factor (Donnola: ×1.41, then ×8.06 after the last); an automatic gun's circle grows round by round (Ares 90: ×1.10 after the first, ×4.6 after the tenth) and settles once you let go.
- **Emulation:** dual-accuracy guns (Type 57, Type 63 HT, Type 68, Type 71, SZDV Vz. 50, Kame, Ashigaru, Headshaker) widen the circle after every shot for their cooling delay (Type 71: ×1.73 for 12 s). An Ares gun heats with every round, widens its circle (×1.25, then ×1.5) and locks when overheated until it has cooled right down; the STK-2 heats too but never locks (×1.227 cold, ×1.91 in steady fire).
- **Emulation:** the mode button switches a second mode with the game's switch times: siege of the hydraulic tank destroyers (Strv 103, UDES 03, Kunze Panzer and others), the turbine (CS-63, CS-52 C, Ogar, Vercingétorix, Char Mle. 75), Rapid of the French wheeled vehicles, the salvo of the British twin guns. The gun does not fire while it switches and the vehicle stops; the second mode brings its own circle, aiming, stabilisation and top speed.
- **Emulation:** the rocket booster (BZ-176, BZ-75, DZT-159, Yong Bing, T 56 G, Schwertwal, Tiger (P) CFE…) on the mode button with its time, recharge and uses - faster forward, slower turning; a hydropneumatic vehicle's automatic siege shows there as an indicator.
- **Emulation:** tier XI modes and abilities on the same button, starting from the state the shot was recorded in: CS-67 Szakal's fight and turbo stances and its fight ability (circle ×0.8, aiming ×0.75, reload ×0.8 for 13 s), XM69 Hacker's gyro (10 s with no dispersion from movement or turning, then a 40 s cooldown), Black Rock's Burst mode (both rounds 1.5 s apart).
- **Emulation:** Ho-Ri Shugo and Taschenratte take up the rocket launcher / support mortar with its own circle, reload and magazine; with the leKpz Borkenkäfer's designator the next round marks the target for 10 s and every hit on it rolls ×1.1; Leopard 120 Verbessert, T803 and CAV mod. 71 run by themselves; Breaker, AS-XX 40 t and AMX 67 Imbattable get the button dimmed, with why they are not emulated yet.
- **Emulation:** Strv 107-12 - a tap switches siege / travel, holding the button 1 s goes into the pillbox or out of it (5 s from travel, 3 s from siege); in the pillbox the siege circle is ×0.85, the reload ×0.925 and the vehicle does not drive.
- **Emulation:** a tank destroyer's or limited turret's gun stops at the edge of its horizontal sector, and beyond it only turning the hull (A/D) brings it round; a fixed gun stays on the hull's axis and past its sector the hull turns by itself towards the aim. A French wheeled vehicle does not turn on the spot and turns slower in Rapid (×0.41 on the EBR 105, our estimate).
- **Characteristics panel:** new, in the bottom-right corner of the scene: the shooter's garage figures in the garage's groups (Firepower, Survivability, Mobility, Concealment, Spotting) - reload, DPM, dispersion, aiming time, turret and hull traverse, top speed, specific power, hit points and the movement dispersion factors - icons and numbers lined up on one grid, the words in the tooltips.
- **Characteristics panel:** the reload line reads as the garage prints it - magazine rounds, the reload, the time between rounds or bursts - for autoloaders, dual-gun salvo preparation, the twin-gun mode switch, automatic and Ares continuous fire.
- **Characteristics panel:** ▴ opens the rest: the gun's shells, weight, engine power, gun elevation and horizontal limits, view range, concealment and the whole Survivability group - hit points, hull and turret armour (front / sides / rear) and suspension repair time.
- **Characteristics panel:** ⚙ switches between the stock vehicle (top modules, a trained crew, nothing fitted) and this shooter's Config build, better figures green, worse red; a switch beside it shows the second mode's figures in colour against the first (under ⌖ it follows the emulator's mode), with switch times and hull-aiming limits (Strv 103B -11/11 and 0/0).
- **Characteristics panel:** the gun chip shows the gun, its calibre and tier; a click lists the current turret's guns (the choice is kept per vehicle; the circle keeps the gun that fired). The turret is picked in Config's Turret row, or in the same list while Config is hidden.
- **Config:** rebuilt on the client's own catalogue: pick a slot, then the real items in the garage's grades (Standard, Bounty, Improved, Experimental), each a tile with the client's icon and grade badge; only what this vehicle may mount is offered. Builds saved by earlier versions are dropped.
- **Config:** every device of the game; the ones that do not shoot count on the characteristics panel (optics, binoculars, camouflage net, exhaust, grousers, hardening, every device's weight). The rotation mechanism also turns the hull faster in the WASD emulation, and a turbocharger raises the speed it accelerates to (a bigger circle).
- **Config:** directives in one slot, Optical Calibration, Fuel Filter Replacement and Exhaust Insulation among them (without its device a directive is shown inactive); consumables - combat rations (+10 crew levels) and Quality / Excellent Fuel, which also speeds the turret up; a camouflage paint tile.
- **Config:** crew by role: all 19 gunnery skills and perks, Concealment for each crew member, Recon, Situational Awareness, Off-Road Driving, Engineer; situational perks start off. Brothers in Arms is one tile per crew member and counts as the client does (each tankman with it adds 5/N crew levels); Mag Mastery reloads the whole magazine 2.5 % faster (not on autoloaders).
- **Config:** field modifications by the vehicle's own tree and level: standard ones on / off, dual ones one of two (click the other side to swap, the lit one to clear), counted by the game's rule on the aiming circle and in the characteristics panel; once anything is on, it replaces the field modification the record carries.
- **Config:** pickers open as a panel under their slot and start with the empty slot; a click beside, × or Esc closes the panel alone. Presets are one list with rename, delete and a Custom entry per vehicle that keeps your changes by hand across launches; the arrow keys step through presets with the circle following.
- **Config:** while it is open, the aiming circle and a crosshair sit in the middle of the target, so each tile's effect on the circle is visible; the Config button's tooltip lists the build.
- **Config:** mode and event vehicles: what the vehicle's own lock fixes is not offered, and an Onslaught battle starts from the modifiers it was fought with; the Config tooltip names the mode and what was applied.
- **Scene and camera:** the aiming circle's figures moved from the info panels to a tile of their own at the top right of the scene - a cyan Circle heading for the live ring, magenta for the standing one - coloured by the chance scale; the toolbar percentage is gone, and the recorded shot's figure no longer blinks or changes with the Distance slider.
- **Scene and camera:** the orbit-centre buttons read ⊙ Vehicle / ⊙ Hit and keep the tank framed; Auto-frame starts off.
- **Scene and camera:** a dragged turret on a tilted ring (Kunze Panzer, Kpz 3 GST Turm, CC 3, CC mod. 64, CC-67 B, Controcarro 1 Mk. 2, Object 168N) turns on that ring as in the game, hit marks with it; a turret and gun the game holds fixed (Strv 103 and other tank destroyers) can no longer be dragged.
- **Scene and camera:** Settings - Soft lighting has a depth slider (0 % flat, 200 % by default, more darkens the faces turned away), Grid its brightness and opacity sliders in its own row; the impact cross is drawn at 90 % by default. Sliders take the mouse wheel (a continuous spin steps further) and the arrow keys while the cursor is over them, without turning the scene.
- **Scene and camera:** the ⇅ swap button is offered wherever the shooter has a model (one still being extracted is waited for) and stays when the side panel shows Vehicles.
- **Scene and camera:** collision models also come from mounted shared and event packages (Waffentrager vehicles included), and an incomplete or unsupported model says so instead of showing loose parts. Ares, M-II-Y ... M-VII-Y, AHT-7 and LTC II have their outer track pair as a part of its own, and a crit on it is named the outer track.
- **Hits and records:** penetration changes with distance as in the client - full up to 50 m, then along the line through the 500 m value, still falling past 500 m, 0 beyond the shell's range; Polish smoothbore APCR (Grom, Kilana, Husarz, Gonkiewicza, Błyskawica, Bzyg) also lose damage with distance (Błyskawica at 300 m: 522, not 800).
- **Hits and records:** hit tiles show the damaged modules and injured crew with the client's icons (one crit icon for anything else), with names and sources in the tooltip and a Critical damage row of the hit details; a crit without damage shows 0.
- **Hits and records:** a shell the record does not name is taken from the shooter's own of that type and marked ◌ assumed; of two it cannot tell apart the deeper-piercing one (or the one the damage fits) is assumed; one the tracer contradicts is shown as assumed; a tracer sped up by the tier XI skill-tree bonus names its shell (Breaker, KR-1, Taschenratte and 14 more). A shell picked by hand carries the shooter's alpha in a new α field.
- **Hits and records:** the gun's state at the shot counts: a charged shot shows the charged alpha (×1.045, ×1.177 or ×1.244), the Gorilla's low charge and the German shell switchers use the second mode's shells (marked ◐), a shot in siege or an alternative mode uses that mode's dispersion, aiming time and reload (Strv 103B, Strv 107-12, the Contriver…), and a hit on a target marked by a Borkenkäfer allows ×1.1-1.15 damage.
- **Hits and records:** battles record their mode (Random, Onslaught, White Tiger …) and each vehicle's hit points, field modifications, real crew, locks and whether it is a bot.
- **Hits and records:** Statistics log lines carry the hit's damage, crit code and items, the ricochet chain and a two-mode shooter's mode, shells and siege state; a guessed line names the shell the page shows. The pass on opening a battle takes about half the time, with the lines grouped by target vehicle.
- **Hits and records:** battle files are much smaller - what a vehicle brings to a battle is written once per battle (62 battles: 161.5 MB to 50.7 MB, the biggest 14.2 MB to 2.1 MB), and publishing a 405-hit battle takes 38 ms instead of 302 ms. Older battles are read exactly as they were.
- **Hits and records:** lighter on the game and the page: recording a hit takes about 1.3 ms less, a collision model about 45 ms less hangar work and new ones are about 40 % smaller, saved vehicles load about eight times faster; the armour map is not recomposed on frames where nothing changed, the live circle no longer rebuilds its shader every frame, and wheel zoom updates once when the glide ends.
- **Hits and records:** on the first game start after installing, older battles are updated - they get the vehicle's real crew and the second mode's circle, and Ares 90 or M-V-Y hits recorded on this client that were shown without a model get the model and the verdict. The mod writes a characteristics file for every vehicle type it exports, once per type and client version, outside battles.
- **Interface and help:** tooltips no longer pop up on hover: click a figure to see its tooltip (a button explains itself in help mode), Escape or a click elsewhere closes it. The page draws them itself, so they work in the game's browser too; they are short and structured - a heading, key points in bold, groups.
- **Interface and help:** help dots (?) by the ⌖ switches, the gun panel, the camera toolbar, the shell block, the hit filter, the characteristics panel, Config, the Statistics log and the vehicle list show one line per control - what it does - and start help mode, where a click on any control explains it instead of pressing it (Escape or the same ? leaves).
- **Fixes:** configuring a shooter no longer counts equipment twice: equipment already in the aim data of your own recorded shots is taken out first (a stabiliser made the circle on the move far too tight); field modifications recorded in battle stay in.
- **Fixes:** the aiming circle shrinks back once the turret catches up with the cursor, and its Circle % follows every Config click; after a click on a hit the roster marks that hit's shooter; dragging the Distance slider inside More no longer closes the menu.

## 0.7.16 (2026-09-20)

- The crosshair shape picked in Settings now shows over the model; the canvas kept the plain cross.
- The circle figure of an emulated shot no longer stays on the panel of the next hit, where it hid that hit's own figure.
- The reticle tile follows the Display switch again instead of keeping the other mode's number.
- W A S D no longer sticks when the key is released while a field has the focus.
- Armour data for vehicles whose type name carries a hyphen (E-100, WZ-111 and 82 more).
- Recording no longer switches itself off for the session when the same mod file sits in two client folders.
- The licence of the packed-XML reader and the vendor manifest ship with the page, as the notices promise; the shipped icons are listed in them.
- Installer and README text brought back in line with the page: no “Refresh” button, expected damage as a share of alpha.
- Target modifiers beside the Collision model tile (spall liner, field modification, driver skill) are back: the script was missing from the package since 0.7.12.
- Equipment, perk and shell icons ship with the page; nothing is unpacked from the client on a game start any more.
- Info panels: the "flies past after the ricochet" chip is gone; the ricochet chip and 0 % say it.
- Info panels: the shell's alpha in HP stands beside the chance figure ("62 % / 390").
- Info panels: the "pen NNN mm / NNN m" chip moves from the title row to its own line under the chance, right above the effective armour line.
- On a narrow page the pose tile steps up above the shooter row instead of sitting under the speed tile.
- Battle tile in the heading: framed like the other clickable tiles instead of a dashed underline.
- Battle list: rows are tall enough for the vehicle tile.
- Aim emulation is on by default and is switched in Settings → Scene ("Aim emulation"); the bottom strip
  with the sliders is gone and the "Config" button sits next to the Shooter tile.
- A gun panel beside the Shooter tile: the shooter's shells as the client's own icons — click one to pick
  it for the whole page, in step with the shell list in the heading — and, like the in-game reticle, the
  reload counting down with the rounds left in the clip while you hold the button, the gun's reload time
  and clip size at rest. The shell icons come out of your client on a game start.
- Settings moved from the scene heading up into the header row: the "Statistics log" status first, the
  Settings button in the corner. The swap button now sits beside the Shooter tile, and the speed tile
  stands clear of it at the other end of the row.
- A tap is one shot; holding the button fires on the gun's cooldown until you let go, and a clip stops
  when it is empty. Moving the mouse aims a burst instead of stopping it, and a new press fires at once.
- W A S D drive from the moment the mode is on, wherever the focus is. S brakes a forward run to a stop
  before it reverses and W does the same the other way; A and D turn the hull, which carries the gun with
  it, and the turret chases the crosshair back with what speed it has left. The speed tile shows the km/h
  beside a W-over-A-S-D key glyph that lights the keys you hold, and an arc that shows which way the hull
  is coming round and how fast.
- Every aiming circle that stands still is magenta — the recorded client and server reticles, the nominal
  full-aim ring and the ring your last shot left — and only the live ring is cyan.
- Each circle prints one figure on an info panel: the live cyan ring on "Under the cursor", the magenta
  ring on the hit-line panel above it — "Circle 25 %", the expected damage of a shot inside that circle as
  a share of the shell's alpha. The hit-line figure is the recorded reticle's (or the nominal ring's) until
  you fire, and your own shot's afterwards. The corner readout is gone.
- While you hold the button the aiming circle is the reload indicator, as in the game: it is drawn from
  nothing and fills clockwise while the gun reloads. Let go and the ring is whole again; only the recoil stays.
- Settings → Scene: "Impact mark opacity" (10–100 %, 50 % by default) dims the cross at the impact point,
  which covered the armour when seen from the shooter's seat.
- The ⓘ help badge is a gold glyph instead of a gold disc in the Vehicles panel, and the colour legend has
  been taken off the scene.
- The circle is drawn over the model now, cyan and dashed; the mouse pointer becomes a crosshair
  (cross or dot, Settings → Scene).
- Configuration: three equipment slots with the game's own icons, each in its standard, improved, trophy or
  upgraded-trophy variant, plus the three perks. Icons are unpacked from your client on the next game start.
- The battle's own reticles and tracers stay on screen when the mode goes on and make way for your FIRST
  shot; switching the mode off brings them back (the ◎ toggle is gone).
- A point pinned elsewhere on the model hides the recorded aim circles: they belong to the recorded shot.
- `tools/verdicts_offline.cjs`: the Statistics log pass runs over the exported records outside the game, so the
  page's estimate can be checked against the server's result without the game client open.

## 0.7.14 (2026-09-19)

- Aim emulation (off by default, Settings → Scene): W A S D drive the shooter, the turret follows the cursor at its
  own speed, a click is a shot with recoil and reload; the circle radius follows the game's own formula.
- Shooter configuration with presets: equipment and perks, built-in presets and your own.
- Shot distribution inside the circle: the published post-9.6 table, checked against your own recorded shots;
  the old Gaussian is still selectable.
- Expected damage is shown as a share of alpha instead of HP.
- Side panel: "Battles" is now "Hits"; the Role/Flags caret sits on the class row.
- The ⇅ swap button works in the Vehicles panel; the Taschenratte ability shell shows a lower bound.
- `tools/verdicts_from_log.py`: log snapshots, version filter, HE rows, disagreement patterns.
- Older battles get the aiming parameters on the next game start.

## 0.7.13 (2026-09-19)

- Release assets: the installer and one archive with the `.wotmod` files, sources, README and licences.
  This changelog ships with the mod.
- Display "Expected damage" (now the default): armour coloured by chance × alpha + (1 − chance) × non-penetration
  damage; the HE law is a reconstruction, SPG HE splash is not modelled.
- Recorder saves the shell damage fields and the target's spall-liner factor; older battles get them on the next
  game start.
- Battle picker in the heading tile: map, vehicle, day and time.
- Both scene tiles choose vehicles in both panel modes; the role swap is its own ⇅ button.
- Target modifiers next to the Collision model tile: spall liner, field modification, Reliable Placement.
- Settings → Scene → Soft lighting (on by default).
- Vehicles panel: battle roster or the whole catalogue; Tier/Nation/Class filters, Role/Flags and search behind
  carets, info badge; 300 px column; no scene reset on a mode switch.
- Two-row legend.
- Ability-gun shells in the shell list (✦); the Taschenratte 8 cm shell: non-penetration not modelled.
- HE stopped by a screen deals nothing.
- Statistics log: HE lines carry the server damage and both candidate laws; every line is stamped with the page
  and records build.
- README: the mod keeps every recorded battle.

## 0.7.12 (2026-09-19)

- Fixed: the HEAT jet loss behind a screen is linear from the first screen along the whole way to the armour;
  a second screen in the same gap (a track behind a side skirt) only subtracts its own plate and no longer
  raises the chance. Same rule on the CPU and in the GPU map.

## 0.7.11 (2026-09-19)

- Hits appear in the viewer right after the battle: the battle file is written on the first hit, the collision
  models follow later.
- Collision models are extracted by priority: the hit you open first, then your own vehicle and the vehicles of
  your hits, then the other hits, then the roster for the catalogue. Never during a battle; paced in the hangar;
  paused while the in-game page is being dragged or zoomed.
- A hit whose model is still pending shows a spinner and refreshes on its own when the model is ready.

## 0.7.10 (2026-09-19)

- The player's own vehicle is found correctly even when the battle record opened before the client knew it.
- The vehicle picker lists allies and enemies as two groups (vehicle on the left, nickname on the right, team
  colours); picking a vehicle opens its first hit, or shows the vehicle's own model with the chance map for its
  own gun when it has no hits.
- Turret and gun angles are absolute (hull forward, the gun's own zero) in a pose tile at the bottom right of the
  scene, with the limits.
- The battle picker sits on the heading tile; the side column keeps the vehicle picker, filters and hits.
- Fit and the orbit-centre switch centre the vehicle the same way.
- Defaults: grid opacity 6 %, screen opacity 12 %, ricochet dots on at 3 px (applied on Reset or a fresh browser).

## 0.7.9 (2026-09-18)

- Settings persist across launches; Reset to defaults at the bottom of the Settings menu.
- Grid, grid brightness, grid opacity and screen opacity moved from the toolbar into Settings.
- Every hit the client shows is recorded, with the battle roster; the side column has a Vehicle picker to read
  the battle from any ally's seat.
- "Verdict log" is now "Statistics log". The Ctrl + Alt + B hotkey is gone.

## 0.7.8 (2026-09-18)

- The hangar mods panel ships with the installer: ModsList 1.7.9 and OpenWG Gameface 1.1.6 (both MIT) are
  installed only when the game folder has no copy and are kept on uninstall. The archive carries them too.

## 0.7.7 (2026-09-18)

- Opening without a mods-list panel: the vehicle context menu in the hangar and a hotkey (removed again in 0.7.9).

## 0.7.6 (2026-09-18)

- First build for World of Tanks 2.4.0.1 #950: the installer checks the new version, installs into
  `mods\2.4.0.1` and moves a build left in `mods\2.4.0.0` to the backups. Client contracts re-read, identical.
- Fit keeps the vehicle centred when the distance changes with Auto-frame; wheel distance, scale and zoom ease
  smoothly; Auto-frame on by default.
- Adaptive layout: the scene gets most of the height; shell panel in the heading row; the Hit line tile under
  the cursor panel; one-row toolbar with a More popover; the legend over the scene; the sidebar at one width.
- Tooltips of the reticle chance, the Hit line and the shell types lead with what the number means.

## 0.7.5 (2026-09-18)

- The Detail and Ricochet trace settings hold while dragging (Always stays live).

## 0.7.4 (2026-09-18)

- Smooth camera on its own frame clock; no engine rebuild while dragging the turret; recovery after sleep;
  frame-rate readout in the status line.

## 0.7.3 (2026-09-16)

- Ricochet tint and ricochet dots as two independent rows in Settings; tint 50 % by default.

## 0.7.2 (2026-09-16)

- Ricochet tint slider, dots instead of lines over the bounced-leg zones, seams between parts, wireframe
  through screens.

## 0.7.1 (2026-09-15)

- Thin hatch lines over the bounced-leg zones, hatch spacing slider, live ricochet trace by default.

## 0.7.0 (2026-09-15)

- Second contact after a ricochet traced on the GPU: the map shows where the bounced shell still penetrates.
