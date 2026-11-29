"""The raw map bundle for the replay viewer's far backdrop (BACKLOG 148, 29.11.2026): map_raw copies the forward sky
dome's panorama as sky.dds, the objects / plants to the terrain chunks' end and (format 6) the outland cascades'
height maps as outland/height_0.png and outland/height_1.png with their boxes, in a new manifest format the page reads
(web/playback/mapbuild-page.js RAW_VERSION), so cached bundles of the old format are copied again. The chunk box and
the sky texture's name are checked on synthetic input; the copy itself on the client's own Fjords files, read only
(skipped when the client or the fixture's copy of the mod's package table is absent)."""
import os
import re
import struct
import sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
sys.path.insert(0, os.path.join(ROOT, 'mod'))
from local_armor_inspector import map_raw  # noqa: E402

CLIENT = 'C:/Games/World_of_Tanks_NA'
# the package table as the mod made it, copied into the local fixture (tests/far_backdrop_fixture.py): nothing written
# beside the game
INDEX = os.path.join(ROOT, 'tests', 'fixtures-local', 'far-backdrop-2026-11-29', 'index')


def test_format_version_changed_and_page_reads_it():
    assert map_raw.MANIFEST_VERSION == 6
    with open(os.path.join(ROOT, 'web', 'playback', 'mapbuild-page.js')) as f:
        page = f.read()
    assert int(re.search(r'var RAW_VERSION = (\d+);', page).group(1)) == map_raw.MANIFEST_VERSION


def test_chunk_box_from_names():
    sp = 'spaces/x/'
    names = [sp + '%04x%04xo.cdata_processed' % (x & 0xffff, z & 0xffff) for x in range(-7, 7) for z in range(-7, 7)]
    assert map_raw.chunk_box(names, sp) == (-700.0, -700.0, 700.0, 700.0)
    assert map_raw.chunk_box([], sp) is None


def bwt2(outland, lods=(100.0, 200.0)):
    """A BWT2 section as the client lays it out (spacebin.bwt2): header, two vectors, 128 bytes of settings, the LOD
    distances, a vector, the outland vector (6f3If)."""
    b = struct.pack('<I', 32) + b'\0' * 32 + struct.pack('<II', 8, 0) + struct.pack('<II', 4, 0)
    b += struct.pack('<I', 128) + b'\0' * 128
    b += struct.pack('<II', 4, len(lods)) + struct.pack('<%df' % len(lods), *lods) + struct.pack('<II', 4, 0)
    b += struct.pack('<II', 40, len(outland)) + b''.join(struct.pack('<6f3If', *o) for o in outland)
    return b


def test_outland_cascades_from_bwt2():
    st = {1: 'spaces/x/outland/height_map_cascade_0.png', 2: 'n0.dds', 3: 't0.png', 4: 'h1.png'}
    o = map_raw.outland_cascades(bwt2([(-2800, -15, -2800, 2800, 400, 2800, 1, 2, 3, 90), (-21000, -20, -21000, 21000, 1100, 21000, 4, 5, 6, 900)]), st)
    assert len(o) == 2
    assert o[0]['box'] == [-2800, -15, -2800, 2800, 400, 2800] and o[0]['height'] == st[1] and o[0]['blend'] == 90
    assert o[1]['height'] == 'h1.png' and o[1]['normal'] is None   # a name the table lacks
    assert map_raw.outland_cascades(bwt2([]), st) == []
    assert map_raw.outland_cascades(bwt2([(0,) * 6 + (1, 2, 3, 0)])[:-30], st) == []   # cut short: no outland, no error


def test_sky_texture_named_by_the_dome():
    assert map_raw.sky_texture(b'not packed') is None
    if not os.path.isdir(CLIENT):
        return
    import zipfile
    z = zipfile.ZipFile(os.path.join(CLIENT, 'res', 'packages', '33_fjord.pkg'))
    name = [n for n in z.namelist() if n.lower().endswith('skydome/forward/skybox.visual_processed')][0]
    assert map_raw.sky_texture(z.read(name)) == 'maps/skyboxes/33_Fjord_sky/skydome/33_Fjord_sky_Forward.dds'


def test_collect_lists_the_sky_and_objects_to_the_chunks_end():
    if not (os.path.isdir(CLIENT) and os.path.isfile(os.path.join(INDEX, 'entries.bin'))):
        return
    pk = map_raw.Packages(CLIENT, INDEX, build=False)
    files, found = {}, {}
    try:
        for _ in pk.scan_steps():
            pass
        for _ in map_raw.collect(pk, '33_fjord', False, lambda name, b, src: files.__setitem__(name, (len(b), src)), found):
            pass
    finally:
        pk.close()
    size, src = files['sky.dds']
    assert size == 2621568 and src['path'].endswith('_forward.dds')
    with open(os.path.join(ROOT, 'web', 'playback', 'mapbuild9.js')) as f:
        assert 'sky.dds' not in f.read()     # the builder side reads it in mapbuild.js skyOf only
    # the near outland cascade's height map, whole, with its box (29.11, format 6)
    size, src = files['outland/height_0.png']
    assert size == 3721340 and src['path'] == 'spaces/33_fjord/outland/height_map_cascade_0.png'
    assert src['box'] == [-2800.0, -215.0, -2800.0, 2800.0, 400.0, 2800.0] and src['cascades'] == 2
    # and the far cascade's, whole, with its box (29.11, still format 6: never built)
    size, src = files['outland/height_1.png']
    assert size == 793050 and src['path'] == 'spaces/33_fjord/outland/height_map_cascade_1.png'
    assert src['box'] == [-21000.0, -200.0, -21000.0, 21000.0, 1100.0, 21000.0]
    # objects as far as the chunks reach: the hd_out cliffs of Fjords stand beyond +-560 m
    assert len(found['objects']) > 0 and len(found['plants']) > 0
