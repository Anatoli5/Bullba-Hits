"""Write web/playback/arenas.js: the game's maps for Bullba Replays' 'Maps' list (21.12.2026) - every arena the client
lists, with its player-facing name and its variations: the gameplay types its definition gives (standard, encounter,
assault, Onslaught...), each with the space's visibility bit for it and its own play-area box where the definition
gives one.

What a variation is, as the client defines it (measured on NA 2.4.2.2 by this tool and the 21.12 helper's scan):
- an ARENA (scripts/arena_defs/_list_.xml) is one space (`geometry` spaces/<name>, its own package): a map's night or
  event copy (28_desert_comp7_nb 'Sand River: Night', 08_ruinberg_sm24 'Lauerberg', ...) is another arena, another
  space - another map to open;
- inside one arena the gameplay types (arena_defs <gameplayTypes>) share the space: they differ by the bases, spawn
  areas and control point of the definition, by the space's objects and plants whose visibility mask lacks the type's
  bit (space.settings spaceVisibilityFlags; Onslaught adds or hides hundreds of objects on some maps), and for Onslaught
  on a few maps by the play area's own box (<boundingBox> under comp7);
- the season (vehicleCamouflageKind) and the sky are the arena's, never a gameplay type's.
A gameplay type the space has no visibility bit for (none in space.settings and none in the builder's default table,
mapbuild.js GAMEPLAY_BIT) cannot be built: it is left out and printed. An arena whose name the mod's map requests refuse
(anything but 0-9 a-z _, presentation.ARENA) is left out and printed. Hangars (no gameplay type) are not maps.

Names: res/text/lc_messages/arenas.mo and every *.arenas.extend.mo ('<arena>/name', 'type/<gameplay>/name'); a type
with no arenas name takes system_messages.mo '<gameplay>/switch/title' (maps_training: 'Topography').

Run after a client update (any Python 3; read-only on the client):
    python tools/build_arena_list.py [client folder]
The default folder is C:/Games/World_of_Tanks_NA. Writes web/playback/arenas.js; prints the counts.
"""
import gettext
import glob
import io
import json
import os
import re
import struct
import sys
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'mod', 'local_armor_inspector'))
import packed_xml  # noqa: E402  (the mod's reader of the client's packed XML, no game import)

TARGET = os.path.join(ROOT, 'web', 'playback', 'arenas.js')
DEFAULT_CLIENT = 'C:/Games/World_of_Tanks_NA'
DEFAULT_BITS = {'ctf': 0, 'domination': 1, 'comp7': 2, 'assault2': 6, 'maps_training': 16}   # mapbuild.js GAMEPLAY_BIT
ARENA_NAME = re.compile(r'^[0-9a-z_]{1,80}\Z')                                                # presentation.ARENA


def texts(client, domain):
    """{msgid: text} of res/text/lc_messages/<domain>.mo and every <package>.<domain>.extend.mo."""
    out = {}
    folder = os.path.join(client, 'res', 'text', 'lc_messages')
    for path in [os.path.join(folder, domain + '.mo')] + sorted(glob.glob(os.path.join(folder, '*.' + domain + '.extend.mo'))):
        if not os.path.exists(path):
            continue
        with open(path, 'rb') as f:
            cat = gettext.GNUTranslations(f)._catalog
        out.update((k, v) for k, v in cat.items() if isinstance(k, str) and v and v != '?empty?')
    return out


def floats(text):
    return [float(x) for x in (text or '').split()]


def box_of(node):
    """<boundingBox><bottomLeft>x z</bottomLeft><upperRight>x z</upperRight></boundingBox> -> [x0, z0, x1, z1] or None."""
    if node is None:
        return None
    a, b = floats(node.findtext('bottomLeft')), floats(node.findtext('upperRight'))
    return [a[0], a[1], b[0], b[1]] if len(a) == 2 and len(b) == 2 else None


class Packages(object):
    """The client's packages by member name (first package wins, as the client's search order is not needed here)."""

    def __init__(self, client):
        self.index = {}
        for path in sorted(glob.glob(os.path.join(client, 'res', 'packages', '*.pkg'))):
            try:
                z = zipfile.ZipFile(path)
            except Exception:
                continue
            for info in z.infolist():
                self.index.setdefault(info.filename, (path, info))

    def read(self, name):
        if name not in self.index:
            return None
        path, info = self.index[name]
        with zipfile.ZipFile(path) as z:
            return z.read(info)


def build(client):
    pk = Packages(client)
    arenas_mo, system_mo = texts(client, 'arenas'), texts(client, 'system_messages')
    version = open(os.path.join(client, 'version.xml'), encoding='utf-8', errors='replace').read()
    m = re.search(r'<version>([^<]*)</version>', version)
    listed = packed_xml.decode(pk.read('scripts/arena_defs/_list_.xml'))
    arenas, left, gameplays, hangars = [], [], {}, 0
    for entry in listed.findall('map'):
        name = (entry.findtext('name') or '').strip()
        if not name:
            continue
        raw = pk.read('scripts/arena_defs/%s.xml' % name)
        if raw is None:
            left.append('%s: no definition' % name)
            continue
        d = packed_xml.decode(raw)
        gts = d.find('gameplayTypes')
        types = [g.tag for g in gts] if gts is not None else []
        if not types:
            hangars += 1
            continue
        if not ARENA_NAME.match(name):
            left.append('%s: a name the map requests refuse' % name)
            continue
        settings = pk.read('spaces/%s/space.settings' % name)
        bits = {}
        if settings is not None:
            for t in packed_xml.decode(settings).findall('spaceVisibilityFlags/type'):
                bits[(t.findtext('tag') or '').strip()] = int(t.findtext('bitIndex'))
        modes = []
        for g in gts:
            bit = bits.get(g.tag, DEFAULT_BITS.get(g.tag))
            if bit is None:
                left.append('%s %s: the space has no visibility bit for it' % (name, g.tag))
                continue
            mode = {'gameplay': g.tag}
            own = box_of(g.find('boundingBox'))
            if own:
                mode['box'] = own
            modes.append(mode)
            if g.tag not in gameplays:
                gameplays[g.tag] = arenas_mo.get('type/%s/name' % g.tag) or system_mo.get('%s/switch/title' % g.tag) or None
        if not modes:
            continue
        a = {'name': name, 'id': int((entry.findtext('id') or '0').strip()), 'title': arenas_mo.get(name + '/name') or None,
             'box': box_of(d.find('boundingBox')), 'season': (d.findtext('vehicleCamouflageKind') or '').strip() or None, 'modes': modes}
        if d.find('explicitRequestOnly') is not None:
            a['event'] = True
        arenas.append(a)
    return {'client': m.group(1).strip() if m else None, 'gameplays': gameplays, 'arenas': arenas}, left, hangars


def main():
    client = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_CLIENT
    table, left, hangars = build(client)
    text = ('/* Bullba Replays\' list of the game\'s maps (the Maps list, 21.12.2026): generated by tools/build_arena_list.py from\n'
            '   the client - do not edit. arenas: the client\'s arena list in its order, each one space; modes: its gameplay types\n'
            '   (a mode\'s box: its own play area where the definition gives one); gameplays: the client\'s names of the types. */\n'
            'var BULLBA_ARENAS = ' + json.dumps(table, ensure_ascii=False, sort_keys=True, indent=0).replace('\n', '') + ';\n'
            'if (typeof module !== \'undefined\' && module.exports) module.exports = BULLBA_ARENAS;\n')
    with io.open(TARGET, 'w', encoding='utf-8', newline='\n') as f:
        f.write(text)
    A = table['arenas']
    print('web/playback/arenas.js: %d arenas (%d event), %d with more than one gameplay type, %d gameplay types; client %s; %d hangars skipped'
          % (len(A), sum(1 for a in A if a.get('event')), sum(1 for a in A if len(a['modes']) > 1), len(table['gameplays']), table['client'], hangars))
    print('  own play-area box: ' + ', '.join('%s %s' % (a['name'], m['gameplay']) for a in A for m in a['modes'] if 'box' in m))
    for line in left:
        print('  left out: ' + line)


if __name__ == '__main__':
    main()
