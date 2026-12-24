"""The desktop shell in both installers (19.12.2026, BACKLOG 194/195).

- the binary-vs-source check (tools/build_shell.py check, run by tools/check.py lists): current on the tree; a changed
  source or a changed binary in a copy of the tree is reported;
- the Inno installer's payload carries shell/bin into app/ (tools/build_installer.py shell_payload), each such [Files]
  line is still read by the script installer's builder, and installer/ArmorInspector.iss makes two desktop shortcuts at
  app\\BullbaHits.exe (hits / replays) and takes an earlier Replays shortcut of ours for its own;
- the script installer's Set-BullbaShortcuts, run alone in Windows PowerShell on a scratch desktop: both shortcuts made,
  an Edge app-mode shortcut of ours repointed, somebody else's kept;
- the optional parts (20.12.2026, BACKLOG 205): the .iss has the program task with the two shortcuts as its child tasks
  and every dependent line follows them; install.ps1 asks the same texts only when nobody gave a choice and somebody can
  answer, writes no app/ file without the program (a whole run on a scratch game folder), makes only the chosen shortcut.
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

PS = ['powershell.exe', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File']
SCRIPT = ROOT / 'installer' / 'script' / 'install.ps1'


def ps_function(name):
    text = SCRIPT.read_text(encoding='utf-8-sig')
    return re.search(r'(?ms)^function %s \{.*?^# end %s' % (name, name), text).group(0)


def run_ps(path, *args, **kw):
    """Windows PowerShell on a script with no console input (as the main session starts install.ps1)."""
    return subprocess.run(PS + [str(path)] + list(args), capture_output=True, text=True, timeout=180,
                          stdin=subprocess.DEVNULL, **kw)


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
        for name, arg, task in (('Bullba Hits', 'hits', 'program\\hitsicon'), ('Bullba Replays', 'replays', 'program\\replaysicon')):
            line = next(l for l in links if '\\' + name + '"' in l)
            self.assertIn('Filename: "{app}\\mods\\configs\\local.armor_inspector\\app\\BullbaHits.exe"', line)
            self.assertIn('Parameters: "%s"' % arg, line)
            self.assertTrue(line.endswith('Tasks: ' + task), line)
        self.assertIn("ShortcutProblem(Folder, 'Bullba Replays.lnk', 'Replays.html')", iss)
        self.assertIn('function NotSame(', iss)


class OptionalParts(unittest.TestCase):
    """BACKLOG 205: the program, and only with it each desktop shortcut, are the player's choice in both installers."""

    def test_tasks_are_the_program_and_its_two_shortcuts(self):
        import build_installer
        lines = build_installer.tasks_iss().splitlines()
        names = [re.match(r'^Name: "([^"]+)"', l).group(1) for l in lines]
        self.assertEqual(names, ['program', 'program\\hitsicon', 'program\\replaysicon'])
        self.assertIn('Flags: checkablealone', lines[0])
        for line in lines: self.assertNotIn('unchecked', line)  # every choice ticked by default
        self.assertEqual([c[1] for c in build_installer.CHOICES], ['Program', 'HitsShortcut', 'ReplaysShortcut'])

    def test_every_dependent_iss_line_follows_the_tasks(self):
        import build_installer
        defined = {c[0] for c in build_installer.CHOICES}
        iss = (ROOT / 'installer' / 'ArmorInspector.iss').read_text(encoding='utf-8-sig')
        tasks = iss.split('\n[Tasks]', 1)[1].split('\n[', 1)[0]
        self.assertIn('#include "generated\\tasks.iss"', tasks)
        self.assertNotIn('desktopicon', iss)
        used = set(re.findall(r'Tasks: (\S+)', iss)) | set(re.findall(r"WizardIsTaskSelected\('([^']+)'\)", iss))
        self.assertTrue(used, 'no task is referenced')
        self.assertLessEqual(used, defined)
        run = iss.split('\n[Run]', 1)[1].split('\n[', 1)[0]
        self.assertIn('Tasks: program', [l for l in run.splitlines() if l.startswith('Filename:')][0])
        self.assertIn("CheckShortcut and WizardIsTaskSelected('program\\hitsicon') then\n      Result := ShortcutProblem(Folder, 'Bullba Hits.lnk'", iss.replace('\r\n', '\n'))
        self.assertIn("CheckShortcut and WizardIsTaskSelected('program\\replaysicon') then\n      Result := ShortcutProblem(Folder, 'Bullba Replays.lnk'", iss.replace('\r\n', '\n'))
        # the finish text promises no shortcut by itself: FinishedText builds it from the chosen tasks
        messages = iss.split('\n[Messages]', 1)[1].split('\n[', 1)[0]
        self.assertNotIn('shortcut', messages.lower())
        self.assertIn('WizardForm.FinishedLabel.Caption := FinishedText;', iss)

    def test_generated_program_lines_carry_the_task_and_the_script_reads_it(self):
        import build_installer, build_script_installer
        with tempfile.TemporaryDirectory() as tmp:
            exe, page = Path(tmp) / 'BullbaHits.exe', Path(tmp) / 'Viewer.html'
            exe.write_bytes(b'MZ'); page.write_bytes(b'<html>')
            app = 'mods\\configs\\local.armor_inspector\\app\\BullbaHits.exe'
            viewer = 'mods\\configs\\local.armor_inspector\\Viewer.html'
            line_app = build_installer.files_line(exe, app, 'ignoreversion uninsneveruninstall', build_installer.digest(exe))
            line_page = build_installer.files_line(page, viewer, 'ignoreversion uninsneveruninstall', build_installer.digest(page))
            self.assertTrue(line_app.endswith('; Tasks: program'), line_app)
            self.assertIn("Check: NotSame('" + app + "'", line_app)
            self.assertIn("BeforeInstall: SetAside('" + app + "')", line_app)
            self.assertNotIn('Tasks:', line_page); self.assertNotIn('NotSame', line_page)
            files_iss = Path(tmp) / 'files.iss'
            files_iss.write_text(line_app + '\n' + line_page, encoding='utf-8-sig')
            manifest = {rel: {'sha256': build_installer.digest(src), 'retainOnUninstall': True, 'onlyIfAbsent': False}
                        for src, rel in ((exe, app), (page, viewer))}
            entries = build_script_installer.read_entries(files_iss, manifest)
            self.assertEqual({rel: rec['task'] for _, rel, rec in entries}, {app: 'program', viewer: ''})

    def test_script_questions_are_the_wizard_texts(self):
        import build_installer, build_script_installer
        filled = build_script_installer.fill(SCRIPT.read_bytes()).decode('utf-8-sig')
        self.assertNotIn('{CHOICE_', filled)
        for _, parameter, text in build_installer.CHOICES:
            self.assertIn("@('%s', '%s')" % (parameter, text), filled)
        readme = build_script_installer.fill((ROOT / 'installer' / 'script' / 'README.txt').read_bytes()).decode('utf-8-sig')
        self.assertNotIn('{CHOICE_', readme)


@unittest.skipUnless(shutil.which('powershell.exe'), 'Windows PowerShell absent')
class ScriptInstallerChoices(unittest.TestCase):
    def test_asked_given_or_yes_when_nobody_answers(self):
        script = ps_function('Test-BullbaConsole') + '\n' + ps_function('Get-BullbaChoices') + r'''
$ErrorActionPreference = 'Stop'
$script:asked = @()
$never = { param($q) throw 'asked' }
$queue = New-Object System.Collections.Queue
$answer = { param($q) $script:asked += $q; $queue.Dequeue() }
function Pick($c) { @($c.Program, $c.HitsShortcut, $c.ReplaysShortcut) }
$r = @{}
$r.console = Test-BullbaConsole
$r.none = Pick (Get-BullbaChoices -Given @{ Program = ''; HitsShortcut = ''; ReplaysShortcut = '' } -CanAsk $false -Ask $never)
$r.noProgram = Pick (Get-BullbaChoices -Given @{ Program = 'no' } -CanAsk $true -Ask $never)
$r.noHits = Pick (Get-BullbaChoices -Given @{ HitsShortcut = 'n' } -CanAsk $true -Ask $never)
$r.forcedLinks = Pick (Get-BullbaChoices -Given @{ Program = 'no'; HitsShortcut = 'yes' } -CanAsk $false -Ask $never)
'', 'no', 'Y' | ForEach-Object { $queue.Enqueue($_) }
$r.asked = Pick (Get-BullbaChoices -CanAsk $true -Ask $answer)
$r.questions = $script:asked
$script:asked = @()
'N' | ForEach-Object { $queue.Enqueue($_) }
$r.askedNo = Pick (Get-BullbaChoices -CanAsk $true -Ask $answer)
$r.questionsNo = $script:asked
try { Get-BullbaChoices -Given @{ Program = 'maybe' } | Out-Null; $r.bad = 'accepted' } catch { $r.bad = $_.Exception.Message }
$r | ConvertTo-Json -Depth 4
'''
        with tempfile.TemporaryDirectory() as tmp:
            ps1 = Path(tmp) / 't.ps1'
            ps1.write_text(script, encoding='utf-8-sig')
            done = run_ps(ps1)
            self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
            r = json.loads(done.stdout)
        self.assertFalse(r['console'], 'input redirected: nobody to ask')
        self.assertEqual(r['none'], [True, True, True], 'nothing given, nobody to ask: as before')
        self.assertEqual(r['noProgram'], [False, False, False])
        self.assertEqual(r['noHits'], [True, False, True])
        self.assertEqual(r['forcedLinks'], [False, False, False], 'no shortcut without the program')
        self.assertEqual(r['asked'], [True, False, True], 'Enter = yes')
        self.assertEqual(r['questions'], ['{CHOICE_Program}? [Y/n]', '{CHOICE_HitsShortcut}? [Y/n]', '{CHOICE_ReplaysShortcut}? [Y/n]'])
        self.assertEqual(r['askedNo'], [False, False, False])
        self.assertEqual(r['questionsNo'], ['{CHOICE_Program}? [Y/n]'], 'shortcuts asked only after a yes to the program')
        self.assertIn('-Program takes yes or no', r['bad'])

    def test_whole_run_on_a_scratch_game_folder(self):
        """install.ps1 as the main session starts it (-File, no console input) on a made-up game folder: -Program no
        writes no app\\ file and leaves an older one alone; -Program yes with both shortcuts no writes it. No shortcut is
        made in either run, so the real desktop is never touched."""
        if subprocess.run(['tasklist', '/FI', 'IMAGENAME eq WorldOfTanks.exe'], capture_output=True, text=True).stdout.count('WorldOfTanks.exe'):
            self.skipTest('the game runs: install.ps1 refuses by design')
        import hashlib
        sha = lambda b: hashlib.sha256(b).hexdigest().upper()
        with tempfile.TemporaryDirectory() as tmp:
            pkg, game = Path(tmp) / 'pkg', Path(tmp) / 'game'
            cfg = game / 'mods' / 'configs' / 'local.armor_inspector'
            (game / 'res' / 'packages').mkdir(parents=True)
            (game / 'version.xml').write_text('<version.xml><version>v.9.9.9.9 #1</version><meta><realm>NA</realm></meta></version.xml>')
            files = {'mods\\{MODS}\\local.armor_inspector_9.99.wotmod': (b'PK mod', ''),
                     'mods\\configs\\local.armor_inspector\\Viewer.html': (b'<html>viewer', ''),
                     'mods\\configs\\local.armor_inspector\\app\\BullbaHits.exe': (b'MZ new', 'program')}
            for rel, (data, _) in files.items():
                (pkg / 'payload' / rel).parent.mkdir(parents=True, exist_ok=True)
                (pkg / 'payload' / rel).write_bytes(data)
            (pkg / 'manifest.json').write_text(json.dumps({
                'version': '9.99', 'client': 'v.9.9.9.9', 'realm': 'NA', 'mod': 'local.armor_inspector_9.99.wotmod',
                'defaultGameFolder': str(game),
                'files': [{'path': rel, 'sha256': sha(data), 'retainOnUninstall': True, 'onlyIfAbsent': False, 'task': task}
                          for rel, (data, task) in files.items()]}), encoding='utf-8')
            shutil.copyfile(SCRIPT, pkg / 'install.ps1')
            exe = cfg / 'app' / 'BullbaHits.exe'
            done = run_ps(pkg / 'install.ps1', str(game), '-Program', 'no')
            self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
            self.assertTrue((cfg / 'Viewer.html').is_file(), 'the pages are installed either way')
            self.assertFalse((cfg / 'app').exists(), 'no program chosen: no app\\ file')
            self.assertNotIn('linked', done.stdout)
            exe.parent.mkdir(); exe.write_bytes(b'MZ old')
            done = run_ps(pkg / 'install.ps1', str(game), '-Program', 'no')
            self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
            self.assertEqual(exe.read_bytes(), b'MZ old', 'an installed program stays as it is')
            done = run_ps(pkg / 'install.ps1', str(game), '-Program', 'yes', '-HitsShortcut', 'no', '-ReplaysShortcut', 'no')
            self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
            self.assertEqual(exe.read_bytes(), b'MZ new')
            self.assertNotIn('linked', done.stdout)
            log = sorted((cfg / 'installer').glob('script-install-*.log'))[-1].read_text(encoding='utf-8-sig')
            self.assertIn('Chosen: program True, shortcut Bullba Hits False, shortcut Bullba Replays False', log)

    def test_the_hangar_panel_is_added_only_when_the_game_has_none(self):
        """The user, 23.12.2026: without a modpack there was no Bullba Hits button in the hangar - the panel's two packages
        had been left out since 1.02. They come with the installer again; a modpack's own copy, whatever its version and
        subfolder, is left alone and not doubled."""
        if subprocess.run(['tasklist', '/FI', 'IMAGENAME eq WorldOfTanks.exe'], capture_output=True, text=True).stdout.count('WorldOfTanks.exe'):
            self.skipTest('the game runs: install.ps1 refuses by design')
        import hashlib
        import third_party
        sha = lambda b: hashlib.sha256(b).hexdigest().upper()
        names = [name for name, _, _ in third_party.PACKAGES]
        self.assertEqual([p.name for p in third_party.collect()], names, 'the build carries both')
        with tempfile.TemporaryDirectory() as tmp:
            pkg, files = Path(tmp) / 'pkg', {'local.armor_inspector_9.99.wotmod': b'PK mod', names[0]: b'PK list', names[1]: b'PK gameface'}
            for name, data in files.items():
                (pkg / 'payload' / 'mods' / '{MODS}').mkdir(parents=True, exist_ok=True)
                (pkg / 'payload' / 'mods' / '{MODS}' / name).write_bytes(data)
            shutil.copyfile(SCRIPT, pkg / 'install.ps1')
            for modpack in (False, True):
                game = Path(tmp) / ('game%d' % modpack); mods = game / 'mods' / '{MODS}'
                (game / 'res' / 'packages').mkdir(parents=True)
                (game / 'version.xml').write_text('<version.xml><version>v.9.9.9.9 #1</version><meta><realm>NA</realm></meta></version.xml>')
                want = set(files)
                if modpack:
                    (mods / 'net.openwg').mkdir(parents=True)
                    (mods / 'net.openwg' / 'net.openwg.gameface_1.3.0.wotmod').write_bytes(b'theirs')
                    want = (want - {names[1]}) | {'net.openwg.gameface_1.3.0.wotmod'}
                (pkg / 'manifest.json').write_text(json.dumps({
                    'version': '9.99', 'client': 'v.9.9.9.9', 'realm': 'NA', 'mod': 'local.armor_inspector_9.99.wotmod', 'defaultGameFolder': str(game),
                    'files': [{'path': 'mods\\{MODS}\\' + n, 'sha256': sha(d), 'retainOnUninstall': True, 'onlyIfAbsent': n in names, 'task': ''}
                              for n, d in files.items()]}), encoding='utf-8')
                done = run_ps(pkg / 'install.ps1', str(game), '-Program', 'no')
                self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
                self.assertEqual({p.name for p in mods.rglob('*.wotmod')}, want)

    def test_the_program_file_held_by_an_open_window(self):
        """The user's case, 21.12.2026 (BACKLOG 215): the Bullba Hits window was open while 1.66 - the first build in a
        while with a changed program file - was installed; Windows does not let a running program's file be replaced,
        and the install stopped half way ('Install failed after files were written'). A running file can be renamed:
        the installer sets it aside in its backups, puts the new one, finishes, and the open window keeps running."""
        if subprocess.run(['tasklist', '/FI', 'IMAGENAME eq WorldOfTanks.exe'], capture_output=True, text=True).stdout.count('WorldOfTanks.exe'):
            self.skipTest('the game runs: install.ps1 refuses by design')
        ping = Path(os.environ.get('SystemRoot', r'C:\Windows')) / 'System32' / 'ping.exe'
        if not ping.is_file(): self.skipTest('no ping.exe to stand for a running program')
        import hashlib
        sha = lambda b: hashlib.sha256(b).hexdigest().upper()
        with tempfile.TemporaryDirectory() as tmp:
            pkg, game = Path(tmp) / 'pkg', Path(tmp) / 'game'
            cfg = game / 'mods' / 'configs' / 'local.armor_inspector'
            (game / 'res' / 'packages').mkdir(parents=True)
            (game / 'version.xml').write_text('<version.xml><version>v.9.9.9.9 #1</version><meta><realm>NA</realm></meta></version.xml>')
            files = {'mods\\{MODS}\\local.armor_inspector_9.99.wotmod': (b'PK mod', ''),
                     'mods\\configs\\local.armor_inspector\\Viewer.html': (b'<html>viewer', ''),
                     'mods\\configs\\local.armor_inspector\\app\\BullbaHits.exe': (b'MZ new', 'program')}
            for rel, (data, _) in files.items():
                (pkg / 'payload' / rel).parent.mkdir(parents=True, exist_ok=True)
                (pkg / 'payload' / rel).write_bytes(data)
            (pkg / 'manifest.json').write_text(json.dumps({
                'version': '9.99', 'client': 'v.9.9.9.9', 'realm': 'NA', 'mod': 'local.armor_inspector_9.99.wotmod',
                'defaultGameFolder': str(game),
                'files': [{'path': rel, 'sha256': sha(data), 'retainOnUninstall': True, 'onlyIfAbsent': False, 'task': task}
                          for rel, (data, task) in files.items()]}), encoding='utf-8')
            shutil.copyfile(SCRIPT, pkg / 'install.ps1')
            exe = cfg / 'app' / 'BullbaHits.exe'
            exe.parent.mkdir(parents=True)
            shutil.copyfile(ping, exe)
            old = exe.read_bytes()
            running = subprocess.Popen([str(exe), '-n', '120', '127.0.0.1'], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                                       stderr=subprocess.DEVNULL, creationflags=0x08000000)  # no window
            try:
                done = run_ps(pkg / 'install.ps1', str(game), '-Program', 'yes', '-HitsShortcut', 'no', '-ReplaysShortcut', 'no')
                self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
                self.assertEqual(exe.read_bytes(), b'MZ new', 'the new program is in place')
                self.assertIsNone(running.poll(), 'the open window keeps running')
                aside = [p for p in (cfg / 'installer' / 'backups').rglob('BullbaHits.exe')]
                self.assertEqual(len(aside), 1, 'the running file is set aside in the backups, never deleted')
                self.assertEqual(aside[0].read_bytes(), old)
                self.assertEqual(list(cfg.rglob('*.bullba-tmp')), [], 'no temporary file left')
                self.assertIn('reopen', done.stdout, 'the player is told that an open window runs the earlier program until reopened')
            finally:
                running.kill(); running.wait(timeout=20)

    def test_only_the_hits_shortcut(self):
        script = ps_function('Set-BullbaShortcuts') + r'''
$ErrorActionPreference = 'Stop'
$r = @(Set-BullbaShortcuts -ConfigRoot $args[0] -Desktop $args[1] -Hits $true -Replays $false)
$r | ConvertTo-Json
'''
        with tempfile.TemporaryDirectory() as tmp:
            cfg = Path(tmp) / 'game' / 'mods' / 'configs' / 'local.armor_inspector'
            (cfg / 'app').mkdir(parents=True); (cfg / 'web').mkdir()
            (cfg / 'app' / 'BullbaHits.exe').write_bytes(b'MZ'); (cfg / 'web' / 'icon.ico').write_bytes(b'\0')
            desk = Path(tmp) / 'desk'; desk.mkdir()
            ps1 = Path(tmp) / 't.ps1'
            ps1.write_text(script, encoding='utf-8-sig')
            done = run_ps(ps1, str(cfg), str(desk))
            self.assertEqual(done.returncode, 0, done.stdout + done.stderr)
            self.assertEqual(sorted(p.name for p in desk.iterdir()), ['Bullba Hits.lnk'])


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
