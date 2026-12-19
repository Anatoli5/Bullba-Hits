"""Build the desktop shell once: shell/BullbaShell.cs -> shell/bin/BullbaHits.exe, beside Microsoft's WebView2 libraries.

The shell (BACKLOG 194, 19.12.2026) shows the pages outside the game and hands them the game folder. It is built only when
its own source changes - never by a mod build - because every new unsigned exe is a new Smart App Control verdict
(C:/Projects/CoreMap/BUILD.md «Smart App Control»): the binary is tracked in git and shipped as it is. shell/bin/shell.json
records the source's sha256 and every shipped file's; `check()` (tools/check.py, suite lists) fails when the source changed
and the binary was not rebuilt, or a shipped file differs from the record.

    python tools/build_shell.py [--package <Microsoft.Web.WebView2 .nupkg>] [--stamp <text>]
    python tools/build_shell.py --verify      exit 0: shell/bin is current with its source; 1: what is wrong

--package takes the three libraries and the licence texts from Microsoft's package (nuget.org Microsoft.Web.WebView2;
1.0.4402.50 on 19.12.2026); without it the ones already in shell/bin are used. --stamp: the build stamp written into the
exe (new bytes for the same source, for a file Smart App Control refused); the time by default.
The compiler is .NET Framework's own csc (C# 5), part of Windows.
"""
import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SHELL = ROOT / 'shell'
BIN = SHELL / 'bin'
RECORD = BIN / 'shell.json'
CSC = Path(r'C:/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe')
EXE = 'BullbaHits.exe'
LIBS = ('Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.WinForms.dll', 'WebView2Loader.dll')
LICENSES = ('WebView2-LICENSE.txt', 'WebView2-NOTICE.txt')
# what the installers put into <game>/mods/configs/local.armor_inspector/app/ (shell.json stays here)
SHIPPED = (EXE,) + LIBS + LICENSES
# the inputs of the binary: a change of any of them needs a new build
SOURCES = ('shell/BullbaShell.cs', 'shell/app.manifest', 'installer/armor-inspector.ico')
TEXT = ('.cs', '.manifest')
# where each file sits in Microsoft's package
IN_PACKAGE = {'Microsoft.Web.WebView2.Core.dll': 'lib/net462/Microsoft.Web.WebView2.Core.dll',
              'Microsoft.Web.WebView2.WinForms.dll': 'lib/net462/Microsoft.Web.WebView2.WinForms.dll',
              'WebView2Loader.dll': 'runtimes/win-x64/native/WebView2Loader.dll',
              'WebView2-LICENSE.txt': 'LICENSE.txt', 'WebView2-NOTICE.txt': 'NOTICE.txt'}


def digest(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def source_digest(root=ROOT):
    """One sha256 over the shell's inputs; text files with their line ends made LF (git may check them out as CRLF)."""
    h = hashlib.sha256()
    for name in SOURCES:
        data = (Path(root) / name).read_bytes()
        if name.endswith(TEXT): data = data.replace(b'\r\n', b'\n')
        h.update(name.encode('utf-8') + b'\0' + data + b'\0')
    return h.hexdigest()


def check(root=ROOT):
    """Problems of the tracked binary against its source and its record; [] when it is current."""
    root = Path(root)
    record_path = root / 'shell' / 'bin' / 'shell.json'
    if not record_path.is_file(): return ['shell/bin/shell.json is missing: run tools/build_shell.py']
    record = json.loads(record_path.read_text(encoding='utf-8'))
    problems = []
    if record.get('sourceSha256') != source_digest(root):
        problems.append('the shell source changed since shell/bin/%s was built: run tools/build_shell.py' % EXE)
    files = record.get('files') or {}
    for name in SHIPPED:
        path = root / 'shell' / 'bin' / name
        if not path.is_file(): problems.append('shell/bin/%s is missing' % name)
        elif files.get(name) != digest(path): problems.append('shell/bin/%s differs from shell/bin/shell.json: rebuild it' % name)
    return problems


def take_package(package):
    with zipfile.ZipFile(package) as z:
        for name, inside in IN_PACKAGE.items():
            (BIN / name).write_bytes(z.read(inside))


def build(package=None, stamp=None):
    if not CSC.is_file(): raise SystemExit('The .NET Framework compiler is missing: ' + str(CSC))
    BIN.mkdir(parents=True, exist_ok=True)
    if package: take_package(package)
    for name in LIBS + LICENSES:
        if not (BIN / name).is_file(): raise SystemExit('shell/bin/%s is missing: give --package' % name)
    stamp = stamp or time.strftime('%Y%m%d%H%M%S')
    with tempfile.TemporaryDirectory() as tmp:
        stamp_cs = Path(tmp) / 'stamp.cs'
        stamp_cs.write_text('[assembly: System.Reflection.AssemblyInformationalVersion("build %s")]\n' % stamp, encoding='utf-8')
        out = Path(tmp) / EXE
        args = [str(CSC), '/nologo', '/target:winexe', '/platform:x64', '/optimize+', '/out:' + str(out),
                '/win32icon:' + str(ROOT / 'installer/armor-inspector.ico'), '/win32manifest:' + str(SHELL / 'app.manifest'),
                '/r:System.Windows.Forms.dll', '/r:System.Drawing.dll',
                '/r:' + str(BIN / 'Microsoft.Web.WebView2.Core.dll'), '/r:' + str(BIN / 'Microsoft.Web.WebView2.WinForms.dll'),
                str(SHELL / 'BullbaShell.cs'), str(stamp_cs)]
        done = subprocess.run(args, capture_output=True, text=True, errors='replace')
        if done.returncode != 0: raise SystemExit('csc failed:\n' + done.stdout + done.stderr)
        shutil.copyfile(out, BIN / EXE)
    record = {'note': 'tools/build_shell.py: the shell binary and what it was built from; tools/check.py (lists) compares',
              'sourceSha256': source_digest(), 'sources': list(SOURCES), 'stamp': stamp,
              'built': time.strftime('%Y-%m-%d %H:%M:%S'), 'compiler': str(CSC),
              'webview2Package': 'Microsoft.Web.WebView2 1.0.4402.50 (nuget.org)',
              'files': {name: digest(BIN / name) for name in SHIPPED}}
    RECORD.write_text(json.dumps(record, indent=2) + '\n', encoding='utf-8')
    print(json.dumps({'exe': str(BIN / EXE), 'bytes': (BIN / EXE).stat().st_size, 'sha256': record['files'][EXE], 'stamp': stamp}, indent=2))
    return record


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--package')
    parser.add_argument('--stamp')
    parser.add_argument('--verify', action='store_true')
    options = parser.parse_args()
    if options.verify:
        problems = check()
        for p in problems: print(p)
        sys.exit(1 if problems else 0)
    build(options.package, options.stamp)
