"""Makes the local fixture of tests/test_far_backdrop.cjs (BACKLOG 148, 29.11.2026): Fjords' raw map files as the mod
copies them now (map_raw.copy_steps: objects and plants to the terrain chunks' end, the forward sky panorama sky.dds),
from the client in C:/Games/World_of_Tanks_NA (read only). The package table is the mod's own (CFG/mapraw/index),
copied into the fixture first so that nothing is written beside the game.

    python tests/far_backdrop_fixture.py [client folder] [arena ...]

The arenas default to Fjords; the cost figures of the far relief (BACKLOG 148, 29.11) also use 05_prohorovka and
114_czech (each a folder of its own beside 33_fjord).
"""
import json
import os
import shutil
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'mod'))
from local_armor_inspector import map_raw  # noqa: E402

ARENA = '33_fjord'
OUT = os.path.join(ROOT, 'tests', 'fixtures-local', 'far-backdrop-2026-11-29')


def main():
    client = sys.argv[1] if len(sys.argv) > 1 else 'C:/Games/World_of_Tanks_NA'
    for arena in sys.argv[2:] or [ARENA]:
        copy(client, arena)


def copy(client, arena):
    index = os.path.join(OUT, 'index')
    if not os.path.isdir(index):
        src = os.path.join(client, 'mods', 'configs', 'local.armor_inspector', 'mapraw', 'index')
        shutil.copytree(src, index) if os.path.isdir(src) else os.makedirs(index)
    report = {}
    for _ in map_raw.copy_steps(client, OUT, arena, report):
        pass
    with open(os.path.join(OUT, 'README.json' if arena == ARENA else 'README-%s.json' % arena), 'w') as f:
        json.dump(dict(arena=arena, source='copied by tests/far_backdrop_fixture.py from %s (read only)' % client,
                       version=map_raw.MANIFEST_VERSION, report=report), f, indent=1)
    print(arena, json.dumps(dict(resources=report.get('resources'), rawBytes=report.get('rawBytes'), written=report.get('written'))))


if __name__ == '__main__':
    main()
