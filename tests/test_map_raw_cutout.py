"""The mod's copy of a map's files holds what the page's builder cuts the objects' materials out with (22.12.2026, the
user's Lakeville trees as opaque boards; the page side: tests/test_object_cutout.cjs, whose fixture this reads): the
normal map of a material whose alphaTestEnable is true - its red channel is the opacity -, found by value, not by name."""
import glob
import os
import sys

import pytest

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
sys.path.insert(0, os.path.join(ROOT, 'mod'))
from local_armor_inspector import map_raw  # noqa: E402

FIX = os.path.join(ROOT, 'tests', 'fixtures-local', 'object-cutout-2026-12-22', 'content')
TREES = 'content/Decor/hd_dec_UNI_014_OutTrees/hd_dec_UNI_014_OutTrees_ANM.dds'


def visual(name):
    found = glob.glob(os.path.join(FIX, '*', '*', 'normal', 'lod0', name + '.visual_processed'))
    if not found:
        pytest.skip('no local fixture (node tests/test_object_cutout.cjs --write)')
    with open(found[0], 'rb') as f:
        return f.read()


def test_the_trees_mask_is_named():
    assert map_raw.visual_cuts(visual('hd_dec_uni_014_outtrees_01')) == [TREES]


def test_the_value_counts_not_the_name():
    data = visual('hd_dec_uni_014_outtrees_01')
    tree = map_raw.packed_xml(data)

    def switch(node):
        for k in node.kids:
            if (k.text or '').strip() == 'alphaTestEnable':
                k.find('Bool').text = 'false'
            switch(k)
    switch(tree)
    map_raw.PARSED[:] = [data, tree]
    try:
        assert map_raw.visual_cuts(data) == []
    finally:
        map_raw.PARSED[:] = [None, None]


def test_a_visual_without_the_setting_is_not_parsed():
    assert map_raw.visual_cuts(b'EN\xa1b\x00 broken') == []
