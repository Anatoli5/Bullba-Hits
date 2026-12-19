"""Refresh the local preview of the page: preview/Viewer.html next to a copy of web/ and the game's data folder.

The user opens C:/Projects/Bullba-Hits/preview/Viewer.html in a browser to try page changes before a build is
made and installed. The data folder is a junction to the installed mod's data (read only by the page), so the
preview always shows the current battles, models and vehicles; nothing is written into the game folder.

    runtime/python.exe tools/preview.py

--serve (18.12.2026, the installable trial): the pages from a web address instead - http://127.0.0.1:8770/ serves,
laid out as the mod's folder (CFG = <game>/mods/configs/local.armor_inspector), the page files of THIS working tree
(Viewer.html = web/index.html, Replays.html, web/...) and every other path read-only from CFG (data/, definitions/,
mapstore/, mapraw/, replay/, looks/ ...), so every relative URL of the pages works as from disk. 127.0.0.1 only, GET
and HEAD only, no directory listings, nothing cached by the browser, nothing written.

    runtime/python.exe tools/preview.py --serve [--port 8770]
"""
import http.server
import io
import os
import re
import shutil
import subprocess
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WEB = os.path.join(ROOT, 'web')
PREVIEW = os.path.join(ROOT, 'preview')
GAME_DATA = r'C:\Games\World_of_Tanks_NA\mods\configs\local.armor_inspector\data'
CFG = os.path.dirname(GAME_DATA)
SERVE_PORT = 8770


def copy_web():
    target = os.path.join(PREVIEW, 'web')
    if os.path.isdir(target):
        shutil.rmtree(target)
    shutil.copytree(WEB, target)


def write_page():
    stamp = str(int(time.time()))
    with io.open(os.path.join(WEB, 'index.html'), encoding='utf-8', newline='') as stream:
        html = stream.read()
    # Cache-busting stamps on the local scripts and stylesheets: browsers keep old JS across refreshes otherwise.
    html = re.sub(r'(src="web/[^"]+)"', r'\1?s=' + stamp + '"', html)
    html = re.sub(r'(href="web/[^"]+)"', r'\1?s=' + stamp + '"', html)
    # The header and the tab title name the preview build, so a stale tab is told apart from a fresh one:
    # "preview 15.09 20:14 · records 0.7.1" (the records version is the installed mod's data, not the page).
    label = 'preview ' + time.strftime('%d.%m %H:%M')
    html = html.replace('data-version="dev"', 'data-version="' + label + '"', 1)
    html = html.replace('<title>Bullba Hits</title>', '<title>Bullba Hits · ' + label + '</title>', 1)
    with io.open(os.path.join(PREVIEW, 'Viewer.html'), 'w', encoding='utf-8', newline='') as stream:
        stream.write(html)


def link_data():
    target = os.path.join(PREVIEW, 'data')
    if os.path.isdir(target):
        return 'data: present'
    if not os.path.isdir(GAME_DATA):
        return 'data: game folder not found, no data linked'
    result = subprocess.run(['cmd', '/c', 'mklink', '/J', target, GAME_DATA], capture_output=True, text=True)
    if result.returncode:
        shutil.copytree(GAME_DATA, target)
        return 'data: copied (junction failed: %s)' % result.stderr.strip()
    return 'data: junction to the installed mod'


def link_definitions():
    """The shared definition store beside data/ (BACKLOG 27): the page reads definitions/<kind>/<hash>.js."""
    target = os.path.join(PREVIEW, 'definitions')
    source = os.path.join(os.path.dirname(GAME_DATA), 'definitions')
    if os.path.isdir(target):
        return 'definitions: present'
    if not os.path.isdir(source):
        return 'definitions: none in the game folder yet (battles published before the store read without it)'
    result = subprocess.run(['cmd', '/c', 'mklink', '/J', target, source], capture_output=True, text=True)
    if result.returncode:
        return 'definitions: not linked (%s)' % result.stderr.strip()
    return 'definitions: junction to the installed mod'


# ---- --serve: the pages from http://127.0.0.1:<port>/ (the installable trial) ------------------------------------------
TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
         '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png',
         '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8'}


def serve_target(path, root=ROOT, cfg=CFG):
    """The file one request path names, or None: the page files from the working tree, the rest from CFG. A path that
    leaves its folder, a folder and a missing file are None."""
    path = path.split('?', 1)[0].split('#', 1)[0]
    try:
        from urllib.parse import unquote
        rel = unquote(path).replace('\\', '/').lstrip('/')
    except Exception:
        return None
    parts = [p for p in rel.split('/') if p not in ('', '.')]
    if any(p == '..' or ':' in p for p in parts):
        return None
    rel = '/'.join(parts)
    if rel in ('', 'Viewer.html'):
        base, rel = root, 'web/index.html'
    elif rel == 'Replays.html' or rel.split('/')[0] == 'web':
        base = root
    else:
        base = cfg
    full = os.path.realpath(os.path.join(base, *rel.split('/')))
    home = os.path.realpath(base)
    if os.path.commonpath([full, home]) != home or not os.path.isfile(full):
        return None
    return full


def serve_body(full, root=ROOT):
    """The bytes served for a file: Viewer.html stamped as the preview stamps it (the version names the trial)."""
    with open(full, 'rb') as stream:
        data = stream.read()
    if os.path.normcase(full) == os.path.normcase(os.path.realpath(os.path.join(root, 'web', 'index.html'))):
        data = data.replace(b'data-version="dev"', ('data-version="trial ' + time.strftime('%d.%m %H:%M') + '"').encode('utf-8'), 1)
    return data


class TrialHandler(http.server.BaseHTTPRequestHandler):
    server_version = 'BullbaTrial'

    def answer(self, body):
        full = serve_target(self.path)
        if full is None:
            self.send_error(404, 'Not found')
            return
        data = serve_body(full)
        self.send_response(200)
        self.send_header('Content-Type', TYPES.get(os.path.splitext(full)[1].lower(), 'application/octet-stream'))
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.end_headers()
        if body:
            self.wfile.write(data)

    def do_GET(self):
        self.answer(True)

    def do_HEAD(self):
        self.answer(False)


def serve(port):
    if not os.path.isdir(CFG):
        print('the mod folder is not there: ' + CFG)
        return 1
    httpd = http.server.ThreadingHTTPServer(('127.0.0.1', port), TrialHandler)
    print('pages from ' + ROOT + ', the rest read-only from ' + CFG)
    print('open: http://127.0.0.1:%d/Viewer.html  (Replays: http://127.0.0.1:%d/Replays.html); Ctrl+C stops' % (port, port))
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    return 0


def main():
    if '--serve' in sys.argv:
        port = SERVE_PORT
        if '--port' in sys.argv:
            port = int(sys.argv[sys.argv.index('--port') + 1])
        return serve(port)
    if not os.path.isdir(PREVIEW):
        os.makedirs(PREVIEW)
    copy_web()
    write_page()
    print(link_data())
    print(link_definitions())
    print('open: ' + os.path.join(PREVIEW, 'Viewer.html'))
    return 0


if __name__ == '__main__':
    sys.exit(main())
