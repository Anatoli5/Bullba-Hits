# Bullba Hits - the installer as a script. Install.cmd hands this file to Windows' own powershell.exe,
# so no executable of ours runs and application control has nothing of ours to block.
# The checks mirror the [Code] section of installer\ArmorInspector.iss (CheckGame, GameRunning,
# IsKnownLegacyMod, BackupLegacyMod, BackupViewerFiles, CheckOwnedFile); what is missing on purpose is
# the registry entry and the uninstaller.
# Cmdlets only - no Add-Type, no COM, no static .NET calls - so it also runs in Constrained Language Mode. The one
# exception (19.12.2026, BACKLOG 194/195): the two desktop shortcuts need Windows' own WScript.Shell COM object; they are
# made last, only in FullLanguage mode, and a failure there leaves the installed files as they are (named in the output).
# Optional parts (20.12.2026, BACKLOG 205): the program in app\ and each desktop shortcut - asked in the console, or
# given as -Program / -HitsShortcut / -ReplaysShortcut yes|no (Get-BullbaChoices).
param(
    [Parameter(Position = 0)][string] $GameFolder = '',
    [string] $Program = '',
    [string] $HitsShortcut = '',
    [string] $ReplaysShortcut = ''
)

$ErrorActionPreference = 'Stop'

$script:Log = @()
$script:Wrote = $false

function Note {
    param([string] $Text)
    $script:Log += ((Get-Date -Format 'HH:mm:ss') + '  ' + $Text)
}

function Get-Sha256 {
    param([string] $Path)
    $result = Get-FileHash -LiteralPath $Path -Algorithm SHA256
    return $result.Hash
}

# Whether somebody can answer a console question: not with input redirected, -NonInteractive or Constrained Language
# (where the .NET calls below are refused). Any doubt is "no", so a run nobody watches never waits on a question.
function Test-BullbaConsole {
    if ($ExecutionContext.SessionState.LanguageMode.ToString() -ne 'FullLanguage') { return $false }
    try {
        if (-not [Environment]::UserInteractive) { return $false }
        if ([Console]::IsInputRedirected) { return $false }
        foreach ($arg in [Environment]::GetCommandLineArgs()) { if ($arg -like '-noni*') { return $false } }
        return $true
    }
    catch { return $false }
}
# end Test-BullbaConsole

# The optional parts: the program in app\ (Program) and, only with it, the desktop shortcuts (HitsShortcut,
# ReplaysShortcut). The texts come from tools/build_installer.py CHOICES - the window installer's tasks - filled in by
# tools/build_script_installer.py. $Given holds the parameters (yes / no; empty = not given). When any is given, or
# $CanAsk is false, nothing is asked and what was not given counts as yes; otherwise each is a console question where
# Enter means yes, the shortcuts only after a yes to the program. No program means no shortcut, as in the window
# installer. Leaving a part out removes nothing already installed. tests/test_installer_shell.py runs it alone.
function Get-BullbaChoices {
    param([hashtable] $Given = @{}, [bool] $CanAsk = $false, [scriptblock] $Ask = { param($q) Read-Host $q })
    $items = @(@('Program', '{CHOICE_Program}'), @('HitsShortcut', '{CHOICE_HitsShortcut}'),
        @('ReplaysShortcut', '{CHOICE_ReplaysShortcut}'))
    $result = @{}
    foreach ($item in $items) {
        $value = ([string] $Given[$item[0]]).Trim().ToLower()
        if (-not $value) { continue }
        if (@('yes', 'y', 'true', '1') -contains $value) { $result[$item[0]] = $true }
        elseif (@('no', 'n', 'false', '0') -contains $value) { $result[$item[0]] = $false }
        else { throw ('-' + $item[0] + ' takes yes or no, not: ' + $Given[$item[0]]) }
    }
    $asking = $CanAsk -and ($result.Count -eq 0)
    foreach ($item in $items) {
        if ($result.ContainsKey($item[0])) { continue }
        if (($item[0] -ne 'Program') -and -not $result['Program']) { $result[$item[0]] = $false; continue }
        if (-not $asking) { $result[$item[0]] = $true; continue }
        $answer = ''
        try { $answer = [string] (& $Ask ($item[1] + '? [Y/n]')) } catch { $answer = '' }
        $result[$item[0]] = -not $answer.Trim().ToLower().StartsWith('n')
    }
    if (-not $result['Program']) { $result['HitsShortcut'] = $false; $result['ReplaysShortcut'] = $false }
    return $result
}
# end Get-BullbaChoices

# The desktop shortcuts Bullba Hits and Bullba Replays at the desktop shell (app\BullbaHits.exe hits | replays): made,
# or an earlier one of ours (Edge or Chrome in app mode on the page, the page itself, the shell) repointed; anybody else's
# shortcut of the same name is kept. -Hits / -Replays: which of the two (the choices). Returns one line per shortcut.
# tests/test_installer_shell.py runs it alone.
function Set-BullbaShortcuts {
    param([string] $ConfigRoot, [string] $Desktop = '', [bool] $Hits = $true, [bool] $Replays = $true)
    $exe = Join-Path $ConfigRoot 'app\BullbaHits.exe'
    if (-not (Test-Path -LiteralPath $exe -PathType Leaf)) { return @('no shortcuts: app\BullbaHits.exe is missing') }
    $mode = $ExecutionContext.SessionState.LanguageMode.ToString()
    if ($mode -ne 'FullLanguage') { return @('no shortcuts: PowerShell runs in ' + $mode + ' mode here; start ' + $exe + ' hits (or replays)') }
    if (-not $Desktop) { $Desktop = [Environment]::GetFolderPath('Desktop') }
    $wsh = New-Object -ComObject WScript.Shell
    $out = @()
    $wanted = @()
    if ($Hits) { $wanted += ,@('Bullba Hits', 'hits', 'Viewer.html') }
    if ($Replays) { $wanted += ,@('Bullba Replays', 'replays', 'Replays.html') }
    foreach ($item in $wanted) {
        $path = Join-Path $Desktop ($item[0] + '.lnk')
        $page = Join-Path $ConfigRoot $item[2]
        $link = $wsh.CreateShortcut($path)
        if (Test-Path -LiteralPath $path -PathType Leaf) {
            $target = [string] $link.TargetPath
            $arguments = ([string] $link.Arguments).Replace('%20', ' ').Replace('/', '\')
            $leaf = (Split-Path -Path $target -Leaf).ToLower()
            $ours = ($target -eq $exe) -or ($target -eq $page) -or
                ((($leaf -eq 'msedge.exe') -or ($leaf -eq 'chrome.exe')) -and ($arguments -like ('*' + $page + '*')))
            if (-not $ours) { $out += ('kept   ' + $path + ' (not ours: ' + $target + ')'); continue }
        }
        $link.TargetPath = $exe
        $link.Arguments = $item[1]
        $link.WorkingDirectory = Split-Path -Path $exe -Parent
        $link.IconLocation = (Join-Path $ConfigRoot 'web\icon.ico') + ',0'
        $link.Description = $item[0]
        $link.Save()
        $out += ('linked ' + $path + ' -> ' + $exe + ' ' + $item[1])
    }
    return $out
}
# end Set-BullbaShortcuts

$written = 0
$inUse = 0
$same = 0
$kept = 0
$moved = 0
$leftOut = 0
$viewerBackup = ''
$logPath = ''

try {
    $root = $PSScriptRoot
    if (-not $root) { throw 'Run Install.cmd from the unpacked folder.' }
    $manifestPath = Join-Path $root 'manifest.json'
    $payloadRoot = Join-Path $root 'payload'
    if (-not (Test-Path -LiteralPath $manifestPath -PathType Leaf)) { throw 'manifest.json is missing beside install.ps1.' }
    if (-not (Test-Path -LiteralPath $payloadRoot -PathType Container)) { throw 'The payload folder is missing beside install.ps1.' }
    $manifest = Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
    $files = @($manifest.files)
    if ($files.Count -lt 1) { throw 'manifest.json lists no files.' }

    # 1. The game folder: the argument, the usual path, or asked for.
    $default = $manifest.defaultGameFolder
    if (-not $default) { $default = 'C:\Games\World_of_Tanks_NA' }
    $game = $GameFolder
    if (-not $game) {
        if (Test-Path -LiteralPath $default -PathType Container) { $game = $default }
        else { $game = Read-Host 'Path to the World of Tanks folder' }
    }
    $game = $game.Trim()
    $game = $game.Trim('"')
    $game = $game.TrimEnd('\')
    if (-not $game) { throw 'No game folder was given.' }
    if (-not (Test-Path -LiteralPath $game -PathType Container)) { throw ('There is no such folder: ' + $game) }

    # 2. It must be a World of Tanks root of the client this build is made for.
    $versionXml = Join-Path $game 'version.xml'
    if (-not (Test-Path -LiteralPath $versionXml -PathType Leaf) -or
        -not (Test-Path -LiteralPath (Join-Path $game 'res\packages') -PathType Container)) {
        throw 'Select the World of Tanks root folder: version.xml and res\packages.'
    }
    $versionNode = Select-Xml -LiteralPath $versionXml -XPath '/version.xml/version' -ErrorAction SilentlyContinue
    $realmNode = Select-Xml -LiteralPath $versionXml -XPath '/version.xml/meta/realm' -ErrorAction SilentlyContinue
    if (-not $versionNode -or -not $realmNode) { throw 'Could not read version.xml of the selected game.' }
    $clientVersion = $versionNode.Node.InnerText.Trim()
    $clientRealm = $realmNode.Node.InnerText.Trim()
    # 'v.2.4.0.2 #964': the version is the part before '#'; the build number after it is not compared (a
    # micro-update of the same version keeps the mods folder).
    $clientNumber = ($clientVersion -split '#')[0].Trim()
    if (($clientNumber -cne $manifest.client) -or ($clientRealm -cne $manifest.realm)) {
        throw ('This build is for WoT PC ' + $manifest.realm + ' ' + $manifest.client +
            '; the selected folder has ' + $clientRealm + ' ' + $clientVersion + '.')
    }

    # 3. The game must be closed. Nothing is ever closed for the user.
    if (Get-Process -Name 'WorldOfTanks' -ErrorAction SilentlyContinue) {
        throw 'Close World of Tanks before installing. The installer does not close the game itself.'
    }

    # 4. Every build of our recorder is local.armor_inspector_<x.y.z>.wotmod (up to 0.9.x) or <x.yy>.wotmod
    #    (1.0 and later: one dot). Anything else under that name is not ours to move aside.
    #    19.11.2026: the pattern knew only x.y.z and refused to install 1.11 over the installed 1.10.
    $modsFolder = Join-Path $game 'mods\{MODS}'
    $ourName = '^local\.armor_inspector_(\d+\.\d+(?:\.\d+)?)\.wotmod$'
    if (Test-Path -LiteralPath $modsFolder -PathType Container) {
        foreach ($file in Get-ChildItem -LiteralPath $modsFolder -File) {
            if (-not ($file.Name -like 'local.armor_inspector*.wotmod')) { continue }
            if ($file.Name -notmatch $ourName) {
                throw ('A different version of our recorder is installed, remove it first: ' + $file.FullName)
            }
        }
    }

    # 5. Our own .wotmod under this version number is never rebuilt, so a different file with that
    #    name is somebody else's and is not replaced (CheckOwnedFile).
    $modEntry = $null
    foreach ($entry in $files) { if ($entry.path -eq ('mods\{MODS}\' + $manifest.mod)) { $modEntry = $entry } }
    if (-not $modEntry) { throw 'manifest.json does not carry our own .wotmod.' }
    $modDest = Join-Path $game $modEntry.path
    if (Test-Path -LiteralPath $modDest -PathType Leaf) {
        if ((Get-Sha256 $modDest) -ne $modEntry.sha256) {
            throw ('The target folder already contains a different file. It will not be replaced: ' + $modDest)
        }
    }

    # 6. The package itself must be complete and unchanged.
    foreach ($entry in $files) {
        $source = Join-Path $payloadRoot $entry.path
        if (-not (Test-Path -LiteralPath $source -PathType Leaf)) { throw ('The package is incomplete: payload\' + $entry.path) }
        if ((Get-Sha256 $source) -ne $entry.sha256) { throw ('A file of the package does not match its hash: payload\' + $entry.path) }
    }

    # 7. Battle records, extracted models, the hit archive and other mods are hashed now and verified again at the end.
    $configRoot = Join-Path $game 'mods\configs\local.armor_inspector'
    $guard = @{}
    foreach ($folder in @('battles', 'data', 'archive')) {
        $dir = Join-Path $configRoot $folder
        if (-not (Test-Path -LiteralPath $dir -PathType Container)) { continue }
        foreach ($file in Get-ChildItem -LiteralPath $dir -File -Recurse) {
            $guard[$file.FullName] = (Get-Sha256 $file.FullName)
        }
    }
    if (Test-Path -LiteralPath $modsFolder -PathType Container) {
        foreach ($file in Get-ChildItem -LiteralPath $modsFolder -File) {
            if (-not ($file.Name -like '*.wotmod')) { continue }
            if ($file.Name -like 'local.armor_inspector*') { continue }
            $guard[$file.FullName] = (Get-Sha256 $file.FullName)
        }
    }

    # 7b. The optional parts: given on the command line, asked in the console, or yes when nobody can answer.
    $choices = Get-BullbaChoices -Given @{ Program = $Program; HitsShortcut = $HitsShortcut; ReplaysShortcut = $ReplaysShortcut } -CanAsk (Test-BullbaConsole)

    # Every check has passed; writing starts here.
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $backupRoot = Join-Path $configRoot 'installer\backups'
    Note ('Bullba Hits ' + $manifest.version + ' - script installer')
    Note ('Game folder: ' + $game)
    Note ('Client: ' + $clientRealm + ' ' + $clientVersion)
    Note ('Files kept and verified afterwards: ' + $guard.Count)
    Note ('Chosen: program ' + $choices.Program + ', shortcut Bullba Hits ' + $choices.HitsShortcut + ', shortcut Bullba Replays ' + $choices.ReplaysShortcut)

    # 8. The viewer files of the previous build go to a time-stamped backup (BackupViewerFiles).
    $viewer = Join-Path $configRoot 'Viewer.html'
    if (Test-Path -LiteralPath $viewer -PathType Leaf) {
        $viewerBackup = Join-Path $backupRoot ('viewer-' + $stamp)
        New-Item -ItemType Directory -Path $viewerBackup -Force | Out-Null
        $script:Wrote = $true
        Copy-Item -LiteralPath $viewer -Destination (Join-Path $viewerBackup 'Viewer.html') -Force
        foreach ($sub in @('web', 'web\vendor')) {
            $from = Join-Path $configRoot $sub
            if (-not (Test-Path -LiteralPath $from -PathType Container)) { continue }
            $found = @(Get-ChildItem -LiteralPath $from -File)
            if ($found.Count -lt 1) { continue }
            $to = Join-Path $viewerBackup $sub
            New-Item -ItemType Directory -Path $to -Force | Out-Null
            foreach ($file in $found) { Copy-Item -LiteralPath $file.FullName -Destination (Join-Path $to $file.Name) -Force }
        }
        Note ('viewer backup: ' + $viewerBackup)
    }

    # 9. The payload. A file that is only seeded (the panel mods, the empty history index) is never
    #    replaced; the rest is written through a temporary name and moved over the destination.
    foreach ($entry in $files) {
        $source = Join-Path $payloadRoot $entry.path
        $dest = Join-Path $game $entry.path
        # the program's files (task 'program' on their [Files] line) only when it was chosen; one already there stays
        if (($entry.task -eq 'program') -and -not $choices.Program) {
            $leftOut = $leftOut + 1
            Note ('left   ' + $entry.path + ' (the program was not chosen)')
            continue
        }
        if ($entry.onlyIfAbsent -and (Test-Path -LiteralPath $dest)) {
            $kept = $kept + 1
            Note ('kept   ' + $entry.path)
            continue
        }
        # the hangar panel's packages: any version of one, in any subfolder (a modpack's), is enough
        if ($entry.onlyIfAbsent -and ($entry.path -like '*.wotmod')) {
            $name = Split-Path -Path $entry.path -Leaf
            $any = $name.Substring(0, $name.LastIndexOf('_') + 1) + '*.wotmod'
            $modsDir = Split-Path -Path $dest -Parent
            $there = @()
            if (Test-Path -LiteralPath $modsDir -PathType Container) { $there = @(Get-ChildItem -LiteralPath $modsDir -Recurse -File | Where-Object { $_.Name -like $any }) }
            if ($there.Count -gt 0) {
                $kept = $kept + 1
                Note ('kept   ' + $there[0].FullName + ' (instead of ' + $name + ')')
                continue
            }
        }
        # the same bytes are not written again (19.12.2026: a running BullbaHits.exe window holds its file)
        if ((Test-Path -LiteralPath $dest -PathType Leaf) -and ((Get-Sha256 $dest) -eq $entry.sha256)) {
            $same = $same + 1
            Note ('same   ' + $entry.path)
            continue
        }
        $dir = Split-Path -Path $dest -Parent
        if (-not (Test-Path -LiteralPath $dir -PathType Container)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
        $tmp = $dest + '.bullba-tmp'
        Copy-Item -LiteralPath $source -Destination $tmp -Force
        $script:Wrote = $true
        try { Move-Item -LiteralPath $tmp -Destination $dest -Force }
        catch {
            # 21.12.2026 (BACKLOG 215): a file a running program holds (an open Bullba Hits window holds
            # app\BullbaHits.exe) cannot be replaced, but Windows lets it be renamed: it is set aside in the
            # backups - never deleted - and the new one takes its place; the open window keeps running the earlier one.
            if (-not (Test-Path -LiteralPath $dest -PathType Leaf)) { throw }
            $aside = Join-Path (Join-Path $backupRoot ('in-use-' + $stamp)) $entry.path
            $asideDir = Split-Path -Path $aside -Parent
            if (-not (Test-Path -LiteralPath $asideDir -PathType Container)) { New-Item -ItemType Directory -Path $asideDir -Force | Out-Null }
            Move-Item -LiteralPath $dest -Destination $aside
            Move-Item -LiteralPath $tmp -Destination $dest
            $inUse = $inUse + 1
            Note ('in use ' + $entry.path + ' -> ' + $aside)
        }
        $written = $written + 1
        Note ('wrote  ' + $entry.path)
    }
    foreach ($entry in $files) {
        if ($entry.onlyIfAbsent) { continue }
        if (($entry.task -eq 'program') -and -not $choices.Program) { continue }
        if ((Get-Sha256 (Join-Path $game $entry.path)) -ne $entry.sha256) {
            throw ('The installed file differs from the package: ' + $entry.path)
        }
    }

    # 10. Any earlier build of ours, in this client's folder and in those of the earlier clients, is moved to the
    #     backups - never deleted. A different file under the same version number keeps its own folder.
    foreach ($folder in @('{MODS}', '{PREVIOUS}')) {
        $dir = Join-Path $game ('mods\' + $folder)
        if (-not (Test-Path -LiteralPath $dir -PathType Container)) { continue }
        foreach ($file in Get-ChildItem -LiteralPath $dir -File) {
            if ($file.Name -eq $manifest.mod) { continue }
            if (-not ($file.Name -match $ourName)) { continue }
            $old = $Matches[1]
            $hash = Get-Sha256 $file.FullName
            $target = Join-Path (Join-Path $backupRoot $old) $file.Name
            if ((Test-Path -LiteralPath $target -PathType Leaf) -and ((Get-Sha256 $target) -ne $hash)) {
                $target = Join-Path (Join-Path $backupRoot ($old + '-' + $hash.Substring(0, 8).ToLower())) $file.Name
            }
            if ((Test-Path -LiteralPath $target -PathType Leaf) -and ((Get-Sha256 $target) -ne $hash)) {
                $target = Join-Path (Join-Path $backupRoot ($old + '-' + $hash.ToLower())) $file.Name
            }
            $targetDir = Split-Path -Path $target -Parent
            if (-not (Test-Path -LiteralPath $targetDir -PathType Container)) { New-Item -ItemType Directory -Path $targetDir -Force | Out-Null }
            Move-Item -LiteralPath $file.FullName -Destination $target -Force
            $moved = $moved + 1
            Note ('moved  ' + $file.FullName + ' -> ' + $target)
        }
    }

    # 11. Nothing of the user's changed, and one recorder is active.
    foreach ($path in $guard.Keys) {
        if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { throw ('A file that had to be kept is gone: ' + $path) }
        if ((Get-Sha256 $path) -ne $guard[$path]) { throw ('A file that had to be kept changed: ' + $path) }
    }
    $active = @(Get-ChildItem -LiteralPath $modsFolder -File | Where-Object { $_.Name -like 'local.armor_inspector_*.wotmod' })
    if ($active.Count -ne 1) { throw ('mods\{MODS} must hold exactly one recorder; it holds ' + $active.Count + '.') }
    Note ('active recorder: ' + $active[0].FullName)
    Note ('written ' + $written + ', already the same ' + $same + ', kept ' + $kept + ', moved to backups ' + $moved + ', not chosen ' + $leftOut)

    # 12. The chosen desktop shortcuts (the files are installed and verified; a failure here changes none of them).
    $shortcuts = @()
    if ($choices.HitsShortcut -or $choices.ReplaysShortcut) {
        try { $shortcuts = @(Set-BullbaShortcuts -ConfigRoot $configRoot -Hits $choices.HitsShortcut -Replays $choices.ReplaysShortcut) }
        catch { $shortcuts = @('no shortcuts: ' + $_.Exception.Message) }
    }
    foreach ($line in $shortcuts) { Note $line }

    $logDir = Join-Path $configRoot 'installer'
    if (-not (Test-Path -LiteralPath $logDir -PathType Container)) { New-Item -ItemType Directory -Path $logDir -Force | Out-Null }
    $logPath = Join-Path $logDir ('script-install-' + $stamp + '.log')
    Set-Content -LiteralPath $logPath -Value $script:Log -Encoding UTF8

    Write-Host ''
    Write-Host ('Bullba Hits ' + $manifest.version + ' is installed in ' + $game)
    Write-Host ('  written ' + $written + ', already the same ' + $same + ', kept ' + $kept + ', earlier recorders moved to backups ' + $moved + ', not chosen ' + $leftOut)
    Write-Host ('  records, models and other mods verified unchanged: ' + $guard.Count + ' files')
    if ($viewerBackup) { Write-Host ('  previous viewer files: ' + $viewerBackup) }
    if ($inUse -gt 0) { Write-Host '  The Bullba Hits window was open during the update: close and reopen it to get the new program.' }
    Write-Host ('  log: ' + $logPath)
    foreach ($line in $shortcuts) { Write-Host ('  ' + $line) }
    $shell = Join-Path $configRoot 'app\BullbaHits.exe'
    if (Test-Path -LiteralPath $shell -PathType Leaf) {
        Write-Host ('  Bullba Hits and Bullba Replays: ' + $shell + ' hits | replays')
    }
    else {
        Write-Host ('  Bullba Hits and Bullba Replays: ' + (Join-Path $configRoot 'Viewer.html') + ' and ' + (Join-Path $configRoot 'Replays.html'))
    }
    exit 0
}
catch {
    $reason = $_.Exception.Message
    Write-Host ''
    if ($script:Wrote) { Write-Host ('Install failed after files were written: ' + $reason) }
    else { Write-Host ('Refused, nothing was changed: ' + $reason) }
    exit 1
}
