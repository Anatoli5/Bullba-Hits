"""tools/preview.py --serve (18.12.2026, the installable trial): which file a request path names - the page files from the
working tree laid out as the mod's folder, everything else from that folder; nothing outside either, no folders."""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'tools'))
import preview  # noqa: E402


def tree(tmp_path):
    root, cfg = tmp_path / 'repo', tmp_path / 'cfg'
    for rel, text in {'web/index.html': '<html data-version="dev">', 'web/app.js': 'x', 'Replays.html': 'r',
                      'secret.txt': 's'}.items():
        p = root / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text)
    for rel in ('data/index.js', 'Viewer.html', 'web/app.js', 'mapstore/maps/a.js', 'looks/fog.js'):
        p = cfg / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text('cfg')
    return str(root), str(cfg)


def test_layout(tmp_path):
    root, cfg = tree(tmp_path)
    t = lambda p: preview.serve_target(p, root, cfg)
    # the page files from the working tree, never the installed copy in CFG
    assert t('/Viewer.html') == os.path.realpath(os.path.join(root, 'web', 'index.html'))
    assert t('/') == t('/Viewer.html')
    assert t('/web/app.js?s=1') == os.path.realpath(os.path.join(root, 'web', 'app.js'))
    assert t('/Replays.html#battle=x') == os.path.realpath(os.path.join(root, 'Replays.html'))
    # the mod's data from CFG, as from disk (relative URLs, cache-busting queries)
    assert t('/data/index.js?read=1-2') == os.path.realpath(os.path.join(cfg, 'data', 'index.js'))
    assert t('/mapstore/maps/a.js') == os.path.realpath(os.path.join(cfg, 'mapstore', 'maps', 'a.js'))
    assert t('/web/playback/../../data/index.js') is None, 'no climbing out'
    assert t('/../repo/secret.txt') is None and t('/%2e%2e/repo/secret.txt') is None
    assert t('/C:/Windows/win.ini') is None
    assert t('/secret.txt') is None, 'the working tree serves only the page files'
    assert t('/data') is None and t('/data/') is None, 'no folder listings'
    assert t('/data/none.js') is None


def test_stamp(tmp_path):
    root, _ = tree(tmp_path)
    body = preview.serve_body(os.path.join(root, 'web', 'index.html'), root)
    assert body.startswith(b'<html data-version="trial ')
    assert preview.serve_body(os.path.join(root, 'web', 'app.js'), root) == b'x'


def test_types():
    assert preview.TYPES['.webmanifest'] == 'application/manifest+json'
    assert preview.TYPES['.js'].startswith('text/javascript') and preview.TYPES['.svg'] == 'image/svg+xml'
    assert preview.TYPES['.png'] == 'image/png'
    assert preview.SERVE_PORT == 8770
