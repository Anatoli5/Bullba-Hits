"""The desktop shell in both installers (19.12.2026, BACKLOG 194/195).

- the binary-vs-source check (tools/build_shell.py check, run by tools/check.py lists): current on the tree; a changed
  source or a changed binary in a copy of the tree is reported;
- the Inno installer's payload carries shell/bin into app/ (tools/build_installer.py shell_payload), each such [Files]
  line is still read by the script installer's builder, and installer/ArmorInspector.iss makes two desktop shortcuts at
  app\\BullbaHits.exe (hits / replays) and takes an earlier Replays shortcut of ours for its own;
- the script installer's Set-BullbaShortcuts, run alone in Windows PowerShell on a scratch desktop: both shortcuts made,
  an Edge app-mode shortcut of ours repointed, somebody else's kept.
"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))
import build_shell  # noqa: E402


class ShellBinary(unittest.TestCase):
    def test_current_on_the_tree(self):
        self.assertEqual(build_shell.check(), [])

    def test_changed_source_or_binary_is_reported(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for name in build_shell.SOURCES:
                (root / name).parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(ROOT / name, root / name)
            shutil.copytree(ROOT / 'shell' / 'bin', root / 'shell' / 'bin')
            self.assertEqual(build_shell.check(root), [])
            # CRLF line ends (a git checkout) are the same source
            cs = root / 'shell' / 'BullbaShell.cs'
            cs.write_bytes(cs.read_bytes().replace(b'\r\n', b'\n').replace(b'\n', b'\r\n'))
            self.assertEqual(build_shell.check(root), [])
            cs.write_bytes(cs.read_bytes() + b'// changed\r\n')
            self.assertTrue(any('source changed' in p for p in build_shell.check(root)))
            shutil.copyfile(ROOT / 'shell' / 'BullbaShell.cs', cs)
            exe = root / 'shell' / 'bin' / build_shell.EXE
            exe.write_bytes(exe.read_bytes() + b'\0')
            self.assertTrue(any('differs' in p for p in build_shell.check(root)))


class InnoInstaller(unittest.TestCase):
    def test_payload_carries_the_shell_into_app(self):
        import build_installer
        pairs = build_installer.shell_payload()
        dests = sorted(d for _, d in pairs)
        self.assertEqual(dests, sorted('mods/configs/local.armor_inspector/app/' + n for n in build_shell.SHIPPED))
        self.assertIn('mods/configs/local.armor_inspector/app/BullbaHits.exe', dests)
        for source, _ in pairs: self.assertTrue(Path(source).is_file(), source)

    def test_files_line_with_its_check_is_read_by_the_script_builder(self):
        import build_script_installer
        line = ('Source: "C:\\x\\shell\\bin\\BullbaHits.exe"; DestDir: "{app}\\mods\\configs\\local.armor_inspector\\app"; '
                'DestName: "BullbaHits.exe"; Flags: ignoreversion uninsneveruninstall; '
                "Check: NotSame('mods\\configs\\local.armor_inspector\\app\\BullbaHits.exe', 'ab12')")
        m = build_script_installer.ENTRY.match(line)
        self.assertTrue(m)
        self.assertEqual(m.group(2) + '\\' + m.group(3), 'mods\\configs\\local.armor_inspector\\app\\BullbaHits.exe')
        self.assertIn('uninsneveruninstall', m.group(4)); self.assertNotIn('onlyifdoesntexist', m.group(4))

    def test_two_shortcuts_at_the_shell(self):
        iss = (ROOT / 'installer' / 'ArmorInspector.iss').read_text(encoding='utf-8-sig')
        icons = iss.split('[Icons]', 1)[1].split('\n[', 1)[0]
        links = [l for l in icons.splitlines() if l.startswith('Name:')]
        self.assertEqual(len(links), 2)
        for name, arg in (('Bullba Hits', 'hits'), ('Bullba Replays', 'replays')):
            line = next(l for l in links if '\\' + name + '"' in l)
            self.assertIn('Filename: "{app}\\mods\\configs\\local.armor_inspector\\app\\BullbaHits.exe"', line)
            self.assertIn('Parameters: "%s"' % arg, line)
            self.assertIn('Tasks: desktopicon', line)
        self.assertIn("ShortcutProblem(Folder, 'Bullba Replays.lnk', 'Replays.html')", iss)
        self.assertIn('function NotSame(', iss)


@unittest.skipUnless(shutil.which('powershell.exe'), 'Windows PowerShell absent')
class ScriptInstallerShortcuts(unittest.TestCase):
    def test_made_repointed_and_kept(self):
        text = (ROOT / 'installer' / 'script' / 'install.ps1').read_text(encoding='utf-8-sig')
        fn = re.search(r'(?ms)^function Set-BullbaShortcuts \{.*?^# end Set-BullbaShortcuts', text).group(0)
        with tempfile.TemporaryDirectory() as tmp:
            cfg = Path(tmp) / 'game' / 'mods' / 'configs' / 'local.armor_inspector'
            (cfg / 'app').mkdir(parents=True); (cfg / 'web').mkdir()
            (cfg / 'app' / 'BullbaHits.exe').write_bytes(b'MZ'); (cfg / 'web' / 'icon.ico').write_bytes(b'\0')
            desk1, desk2 = Path(tmp) / 'desk1', Path(tmp) / 'desk2'
            desk1.mkdir(); desk2.mkdir()
            url = 'file:///' + str(cfg / 'Replays.html').replace('\\', '/').replace(' ', '%20')
            script = fn + r'''
$ErrorActionPreference = 'Stop'
$cfg = '%(cfg)s'; $d1 = '%(d1)s'; $d2 = '%(d2)s'
$wsh = New-Object -ComObject WScript.Shell
# desk2: an Edge app-mode Replays shortcut of ours (18.12, made by hand) and somebody else's 'Bullba Hits'
$l = $wsh.CreateShortcut((Join-Path $d2 'Bullba Replays.lnk')); $l.TargetPath = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'; $l.Arguments = '--app="%(url)s" --no-first-run'; $l.Save()
$l = $wsh.CreateShortcut((Join-Path $d2 'Bullba Hits.lnk')); $l.TargetPath = 'C:\Windows\notepad.exe'; $l.Save()
$r1 = @(Set-BullbaShortcuts -ConfigRoot $cfg -Desktop $d1)
$r2 = @(Set-BullbaShortcuts -ConfigRoot $cfg -Desktop $d2)
$read = { param($p) $x = $wsh.CreateShortcut($p); @{ target = $x.TargetPath; args = $x.Arguments } }
@{ r1 = $r1; r2 = $r2;
   d1h = (& $read (Join-Path $d1 'Bullba Hits.lnk')); d1r = (& $read (Join-Path $d1 'Bullba Replays.lnk'));
   d2h = (& $read (Join-Path $d2 'Bullba Hits.lnk')); d2r = (& $read (Join-Path $d2 'Bullba Replays.lnk')) } | ConvertTo-Json -Depth 4
''' % {'cfg': cfg, 'd1': desk1, 'd2': desk2, 'url': url}
            ps1 = Path(tmp) / 't.ps1'
            ps1.write_text(script, encoding='utf-8-sig')
            done = subprocess.run(['powershell.exe', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', str(ps1)],
                                  capture_output=True, text=True, timeout=120)
            self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
            r = json.loads(done.stdout)
            exe = str(cfg / 'app' / 'BullbaHits.exe')
            self.assertEqual((r['d1h']['target'], r['d1h']['args']), (exe, 'hits'))
            self.assertEqual((r['d1r']['target'], r['d1r']['args']), (exe, 'replays'))
            self.assertEqual((r['d2r']['target'], r['d2r']['args']), (exe, 'replays'), 'our Edge shortcut repointed')
            self.assertTrue(r['d2h']['target'].lower().endswith('notepad.exe'), 'somebody else\'s kept')
            self.assertTrue(any(l.startswith('kept') for l in r['r2']), r['r2'])


if __name__ == '__main__':
    unittest.main()
