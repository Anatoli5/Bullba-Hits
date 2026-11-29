"""The raw map bundle for the replay viewer's far backdrop (BACKLOG 148, 29.11.2026): map_raw copies the forward sky
dome's panorama as sky.dds and the objects / plants to the terrain chunks' end, in a new manifest format the page reads
(web/playback/mapbuild-page.js RAW_VERSION), so cached bundles of the old format are copied again. The chunk box and
the sky texture's name are checked on synthetic input; the copy itself on the client's own Fjords files, read only
(skipped when the client or the fixture's copy of the mod's package table is absent)."""
import os
import re
import sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
sys.path.insert(0, os.path.join(ROOT, 'mod'))
from local_armor_inspector import map_raw  # noqa: E402

CLIENT = 'C:/Games/World_of_Tanks_NA'
# the package table as the mod made it, copied into the local fixture (tests/far_backdrop_fixture.py): nothing written
# beside the game
INDEX = os.path.join(ROOT, 'tests', 'fixtures-local', 'far-backdrop-2026-11-29', 'index')


def test_format_version_changed_and_page_reads_it():
    assert map_raw.MANIFEST_VERSION == 5
    with open(os.path.join(ROOT, 'web', 'playback', 'mapbuild-page.js')) as f:
        page = f.read()
    assert int(re.search(r'var RAW_VERSION = (\d+);', page).group(1)) == map_raw.MANIFEST_VERSION


def test_chunk_box_from_names():
    sp = 'spaces/x/'
    names = [sp + '%04x%04xo.cdata_processed' % (x & 0xffff, z & 0xffff) for x in range(-7, 7) for z in range(-7, 7)]
    assert map_raw.chunk_box(names, sp) == (-700.0, -700.0, 700.0, 700.0)
    assert map_raw.chunk_box([], sp) is None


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
    # objects as far as the chunks reach: the hd_out cliffs of Fjords stand beyond +-560 m
    assert len(found['objects']) > 0 and len(found['plants']) > 0
