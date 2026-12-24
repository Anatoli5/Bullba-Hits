; Native installer. All game writes are explicit [Files] entries managed by Inno.
; generated\build.iss (tools/build_installer.py) defines ProductVersion, ModName, ModHash and the client:
; ClientVersion (the folder mods\<ClientVersion> and, with ClientRealm, what version.xml must say), ClientBuild (the
; build the mod was checked on - never compared: a micro-update keeps the folder) and PreviousClient1 /
; PreviousClient2 (folders of earlier clients a recorder of ours may still lie in). Their owner is
; tools/client_version.py.
#include "generated\build.iss"

[Setup]
AppId=LocalArmorInspectorHits
AppName=Bullba Hits
AppVersion={#ProductVersion}
AppPublisher=Bullba Hits
DefaultDirName=C:\Games\World_of_Tanks_NA
AppendDefaultDirName=no
DisableDirPage=no
DisableProgramGroupPage=yes
DirExistsWarning=no
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=commandline
SetupArchitecture=x64
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
WizardStyle=modern
SetupIconFile=armor-inspector.ico
OutputDir=..\dist
Compression=lzma2
SolidCompression=yes
CloseApplications=no
RestartApplications=no
UninstallFilesDir={app}\mods\configs\local.armor_inspector\installer
UninstallDisplayIcon={app}\mods\configs\local.armor_inspector\web\icon.ico
UninstallDisplayName=Bullba Hits
SetupMutex=LocalArmorInspectorSetup
; Version resource (added 20.09; the stub used to have none). Loaderless: the EXE is the setup engine, the only file
; that runs, and carries no mod version, so it is byte-identical for every build (22.09: 0.7.22 and 0.7.99, one hash).
VersionInfoProductName=Bullba Hits
VersionInfoDescription=Bullba Hits Setup
VersionInfoCompany=Bullba Hits
#ifdef NoLoader
VersionInfoVersion=1.0
VersionInfoProductVersion=1.0
VersionInfoProductTextVersion=setup engine; the mod version is in the file name
VersionInfoOriginalFileName=BullbaHits-Setup.exe
#else
VersionInfoVersion={#ProductVersion}
VersionInfoProductVersion={#ProductVersion}
VersionInfoOriginalFileName=BullbaHits-{#ProductVersion}-WoT-{#ClientVersion}-Setup.exe
#ifdef BuildStamp
; Build stamp (BULLBA_BUILD_STAMP, tools/build_installer.py): new bytes for the same version, so an installer Smart
; App Control refused is rebuilt as a new file without a new number (C:/Projects/CoreMap/KNOWLEDGE.md, SAC).
; The text is cut at 20 characters (measured 30.10: "1.05 build 2026103020411132302" came out "1.05 build 202610302"),
; so the stamp is short and comes first.
VersionInfoTextVersion={#BuildStamp} {#ProductVersion}
#endif
#endif
#ifdef SignBuild
; Sign both the outer EXE and the temporary setup/uninstaller executables.
SignTool=BullbaHitsSign
SignedUninstaller=yes
SignToolRunMinimized=yes
#endif
; Loaderless (tools/build_installer.py, /O per variant): nothing is unpacked into %TEMP% and run there - the copy App
; Control refused with error 4551 (22.09); the EXE reads the .bin files beside it. Built next to the single-file EXE.
#ifdef NoLoader
UseSetupLdr=no
#endif
#ifdef TestBuild
CreateUninstallRegKey=no
UsePreviousAppDir=no
UsePreviousTasks=no
OutputBaseFilename=BullbaHits-{#ProductVersion}-WoT-{#ClientVersion}-Setup-Test
#else
UsePreviousAppDir=yes
OutputBaseFilename=BullbaHits-{#ProductVersion}-WoT-{#ClientVersion}-Setup
#endif

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Messages]
WelcomeLabel1=Bullba Hits Setup
WelcomeLabel2=The mod records hits; the saved history opens in an ordinary browser.%n%nSupports World of Tanks PC {#ClientRealm} {#ClientVersion}.%nClose the game before installing.
SelectDirLabel3=Select the World of Tanks folder that contains version.xml and the res directory.
SelectDirBrowseLabel=Game folder:
; The finish text is FinishedText (CurPageChanged): it names only what the chosen tasks installed.
FinishedLabelNoIcons=Installation complete. The mod starts recording hits once the game runs.
FinishedLabel=Installation complete. The mod starts recording hits once the game runs.

[Tasks]
; 20.12.2026 (BACKLOG 205): the program (app\BullbaHits.exe, Tasks: program on its generated [Files] lines) and, as its
; child tasks, one desktop shortcut each - generated\tasks.iss from tools/build_installer.py CHOICES, the wording the
; script installer asks with too. A child task cannot be selected without its parent (Inno [Tasks] help). Not choosing
; one only leaves it out this time: a program or shortcut already there stays.
#include "generated\tasks.iss"

[InstallDelete]
; No backup copies any more (user's decision 24.09): nobody rolls back, the builds are in git and the releases. What
; earlier builds left in our own folder goes before the new files land: the backup folder they filled (previous mods,
; viewer copies, an old desktop shortcut) and our files the current build no longer ships (RETIRED_FILES in
; tools/build_installer.py, generated into retired.iss). Records, models, settings and other mods are never named here.
Type: filesandordirs; Name: "{app}\mods\configs\local.armor_inspector\installer\backups"
; A previous recorder that could not be deleted is renamed .wotmod.removed (RemoveLegacyMod); it goes here next time.
Type: files; Name: "{app}\mods\{#ClientVersion}\local.armor_inspector_*.wotmod.removed"
Type: files; Name: "{app}\mods\{#PreviousClient1}\local.armor_inspector_*.wotmod.removed"
Type: files; Name: "{app}\mods\{#PreviousClient2}\local.armor_inspector_*.wotmod.removed"
#include "generated\retired.iss"

[Files]
#include "generated\files.iss"

[Icons]
; 19.12.2026 (BACKLOG 194, 195): both shortcuts start the desktop shell (app\BullbaHits.exe, shell/BullbaShell.cs), which gives
; the pages the game folder with no question; an earlier shortcut of ours with the same name (Edge or Chrome in app mode,
; the page itself, the shell) is replaced (IsOurShortcut).
Name: "{code:GetDesktopDir}\Bullba Hits"; Filename: "{app}\mods\configs\local.armor_inspector\app\BullbaHits.exe"; Parameters: "hits"; WorkingDir: "{app}\mods\configs\local.armor_inspector\app"; IconFilename: "{app}\mods\configs\local.armor_inspector\web\icon.ico"; Comment: "Bullba Hits — local hits"; AppUserModelID: "Bullba.Hits"; Tasks: program\hitsicon
Name: "{code:GetDesktopDir}\Bullba Replays"; Filename: "{app}\mods\configs\local.armor_inspector\app\BullbaHits.exe"; Parameters: "replays"; WorkingDir: "{app}\mods\configs\local.armor_inspector\app"; IconFilename: "{app}\mods\configs\local.armor_inspector\web\icon.ico"; Comment: "Bullba Replays — the replays in 3D"; AppUserModelID: "Bullba.Replays"; Tasks: program\replaysicon

[Run]
Filename: "{app}\mods\configs\local.armor_inspector\app\BullbaHits.exe"; Parameters: "hits"; Description: "Open Bullba Hits"; Flags: nowait postinstall skipifsilent unchecked; Tasks: program

[Code]
type
  TProcessIDs = array[0..4095] of LongWord;

function EnumProcesses(var IDs: TProcessIDs; Size: LongWord; var Needed: LongWord): Boolean;
  external 'EnumProcesses@psapi.dll stdcall';
function OpenProcess(Access: LongWord; Inherit: Boolean; ID: LongWord): THandle;
  external 'OpenProcess@kernel32.dll stdcall';
function QueryFullProcessImageName(Process: THandle; Flags: LongWord; Buffer: String; var Size: LongWord): Boolean;
  external 'QueryFullProcessImageNameW@kernel32.dll stdcall';
function CloseHandle(Handle: THandle): Boolean;
  external 'CloseHandle@kernel32.dll stdcall';
function SetFileAttributes(Path: String; Attributes: LongWord): Boolean;
  external 'SetFileAttributesW@kernel32.dll stdcall';

function GetDesktopDir(Param: String): String;
begin
#ifdef TestBuild
  Result := ExpandConstant('{param:TESTDESKTOP|{#TestRoot}\Desktop}');
  if Pos(Lowercase('{#TestRoot}\'), Lowercase(AddBackslash(ExpandFileName(Result)))) <> 1 then
    RaiseException('Test desktop must stay inside the fixture root.');
#else
  Result := ExpandConstant('{userdesktop}');
#endif
end;

function BrowserExecutable: String;
var Candidate: String;
begin
  Result := '';
  if RegQueryStringValue(HKCU, 'Software\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe', '', Candidate) then
    if FileExists(Candidate) then begin Result := Candidate; Exit; end;
  if RegQueryStringValue(HKLM64, 'Software\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe', '', Candidate) then
    if FileExists(Candidate) then begin Result := Candidate; Exit; end;
  if RegQueryStringValue(HKLM32, 'Software\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe', '', Candidate) then
    if FileExists(Candidate) then begin Result := Candidate; Exit; end;
  Candidate := ExpandConstant('{pf32}\Microsoft\Edge\Application\msedge.exe');
  if FileExists(Candidate) then begin Result := Candidate; Exit; end;
  if RegQueryStringValue(HKCU, 'Software\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe', '', Candidate) then
    if FileExists(Candidate) then begin Result := Candidate; Exit; end;
  if RegQueryStringValue(HKLM64, 'Software\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe', '', Candidate) then
    if FileExists(Candidate) then begin Result := Candidate; Exit; end;
  Candidate := ExpandConstant('{pf64}\Google\Chrome\Application\chrome.exe');
  if FileExists(Candidate) then begin Result := Candidate; Exit; end;
  Candidate := ExpandConstant('{localappdata}\Google\Chrome\Application\chrome.exe');
  if FileExists(Candidate) then Result := Candidate;
end;

function AppArguments(const Folder, Page: String): String;
var URL: String;
begin
  URL := AddBackslash(Folder) + 'mods\configs\local.armor_inspector\' + Page;
  StringChangeEx(URL, '\', '/', True);
  StringChangeEx(URL, '%', '%25', True);
  StringChangeEx(URL, ' ', '%20', True);
  StringChangeEx(URL, '#', '%23', True);
  StringChangeEx(URL, '?', '%3F', True);
  Result := '--app="file:///' + URL + '" --no-first-run --no-default-browser-check';
end;

// A shortcut of ours to Page (Viewer.html or Replays.html): the desktop shell, the page itself, or Edge / Chrome in app
// mode on it (the builds before 19.12.2026 and the Replays shortcut made by hand on 18.12).
function IsOurShortcut(Link: Variant; const Folder, Page: String): Boolean;
var Name, Viewer, Shell: String;
begin
  Viewer := AddBackslash(Folder) + 'mods\configs\local.armor_inspector\' + Page;
  Shell := AddBackslash(Folder) + 'mods\configs\local.armor_inspector\app\BullbaHits.exe';
  Name := Lowercase(ExtractFileName(Link.Path));
  Result := (CompareText(ExpandFileName(Link.Path), ExpandFileName(Viewer)) = 0) or
    (CompareText(ExpandFileName(Link.Path), ExpandFileName(Shell)) = 0) or
    (((Name = 'msedge.exe') or (Name = 'chrome.exe')) and (Link.Arguments = AppArguments(Folder, Page)));
end;

// [Files] Check of the shell's files: written only when the game folder lacks these bytes (a running window holds its exe)
function NotSame(const Relative, Hash: String): Boolean;
var Path: String;
begin
  Path := ExpandConstant('{app}\') + Relative;
  Result := True;
  if FileExists(Path) then
    try
      Result := CompareText(GetSHA256OfFile(Path), Hash) <> 0;
    except
      Result := True;
    end;
end;

// [Files] BeforeInstall of the shell's files: a file its open window holds cannot be written over, but Windows lets it be
// renamed (BACKLOG 215). It goes into our installer\backups folder and the window runs on from it; [InstallDelete]
// removes it at the next install. A file nobody holds is deleted here, as Setup itself would do.
procedure SetAside(const Relative: String);
var Path, Folder: String;
begin
  Path := ExpandConstant('{app}\') + Relative;
  if not FileExists(Path) then Exit;
  SetFileAttributes(Path, $80);
  if DeleteFile(Path) then Exit;
  Folder := ExpandConstant('{app}\mods\configs\local.armor_inspector\installer\backups\in-use-') + GetDateTimeString('yyyymmdd-hhnnss', #0, #0);
  if ForceDirectories(Folder) and RenameFile(Path, Folder + '\' + ExtractFileName(Path)) then
    Log('Held by an open window, set aside: ' + Path);
end;

// [Files] Check of the hangar panel's packages: no version of the package (file name beginning) in the folder or below it.
// A modpack puts them into subfolders of its own (net.openwg\), where onlyifdoesntexist does not look.
function NoPackageIn(const Folder, Prefix: String): Boolean;
var Found: TFindRec;
begin
  Result := True;
  if FindFirst(AddBackslash(Folder) + '*', Found) then
    try
      repeat
        if (Found.Attributes and FILE_ATTRIBUTE_DIRECTORY) <> 0 then
        begin
          if (Found.Name <> '.') and (Found.Name <> '..') then
            Result := NoPackageIn(AddBackslash(Folder) + Found.Name, Prefix);
        end
        else if (CompareText(Copy(Found.Name, 1, Length(Prefix)), Prefix) = 0) and
                (CompareText(ExtractFileExt(Found.Name), '.wotmod') = 0) then
          Result := False;
      until not Result or not FindNext(Found);
    finally
      FindClose(Found);
    end;
end;

function NoPackage(const Relative, Prefix: String): Boolean;
begin
  Result := NoPackageIn(ExpandConstant('{app}\') + Relative, Prefix);
end;

// Empty, or why the desktop's shortcut of this name cannot be replaced: it is not ours
function ShortcutProblem(const Folder, LinkName, Page: String): String;
var Shell, Shortcut: Variant;
begin
  Result := '';
  if not FileExists(GetDesktopDir('') + '\' + LinkName) then Exit;
  Shell := CreateOleObject('Shell.Application');
  Shortcut := Shell.NameSpace(GetDesktopDir('')).ParseName(LinkName).GetLink;
  if not IsOurShortcut(Shortcut, Folder, Page) then
    Result := 'The desktop already has a different shortcut named ' + LinkName + '. Untick the shortcut option or rename the existing one.';
end;

// The shortcut of the Armor Inspector builds is replaced by "Bullba Hits"; it is removed only when it points at our
// own viewer (IsOurShortcut), without a copy.
procedure MigrateDesktopShortcut;
var Shell, Link: Variant; Path: String;
begin
  if not WizardIsTaskSelected('program\hitsicon') then Exit;
  Path := GetDesktopDir('') + '\Armor Inspector — попадания.lnk';
  if not FileExists(Path) then Exit;
  try
    Shell := CreateOleObject('Shell.Application');
    Link := Shell.NameSpace(GetDesktopDir('')).ParseName('Armor Inspector — попадания.lnk').GetLink;
    if not IsOurShortcut(Link, ExpandConstant('{app}'), 'Viewer.html') then Exit;
    DeleteFile(Path);
  except
    Log('Legacy shortcut retained: ' + GetExceptionMessage);
  end;
end;

function GameRunning: Boolean;
var
  IDs: TProcessIDs;
  Needed, Count, I, Size: LongWord;
  Handle: THandle;
  Buffer, ExpectedName: String;
begin
  Result := False;
#ifdef TestBuild
  ExpectedName := ExpandConstant('{param:TESTPROCESSNAME|WorldOfTanks.exe}');
#else
  ExpectedName := 'WorldOfTanks.exe';
#endif
  if not EnumProcesses(IDs, SizeOf(IDs), Needed) then
    RaiseException('Could not check whether the game is closed.');
  if Needed >= SizeOf(IDs) then
    RaiseException('Could not read the full process list.');
  Count := Needed div 4;
  if Count = 0 then Exit;
  for I := 0 to Count - 1 do begin
    Handle := OpenProcess($1000, False, IDs[I]);
    if Handle <> 0 then begin
      try
        Size := 32768;
        Buffer := StringOfChar(#0, Size);
        if QueryFullProcessImageName(Handle, 0, Buffer, Size) then begin
          SetLength(Buffer, Size);
          if CompareText(ExtractFileName(Buffer), ExpectedName) = 0 then begin
            Result := True;
            Exit;
          end;
        end;
      finally
        CloseHandle(Handle);
      end;
    end;
  end;
end;

function CheckOwnedFile(const Path, ExpectedHash: String): String;
begin
  Result := '';
  if FileExists(Path) then
    if CompareText(GetSHA256OfFile(Path), ExpectedHash) <> 0 then
      Result := 'The target folder already contains a different file. It will not be replaced:' + #13#10 + Path;
end;

function CheckUpgradableFile(const Path, ExpectedHash, LegacyHash: String): String;
begin
  Result := CheckOwnedFile(Path, ExpectedHash);
  if (Result <> '') and (LegacyHash <> '') then
    if Pos('|' + Lowercase(GetSHA256OfFile(Path)) + '|', '|' + Lowercase(LegacyHash) + '|') > 0 then Result := '';
end;

function IsKnownLegacyMod(const Path: String): Boolean;
var Name: String;
begin
  // Every build of our own recorder is named local.armor_inspector_<version>.wotmod.
  // Any such file is ours, whichever build it is: it is removed once the new one is in place, never refused.
  Name := Lowercase(ExtractFileName(Path));
  Result := FileExists(Path) and (Pos('local.armor_inspector_', Name) = 1) and
    (Copy(Name, Length(Name) - 6, 7) = '.wotmod');
end;

#include "generated\checks.iss"

// <version> of version.xml is 'v.2.4.0.2 #964': the part before # is the version (the folder mods\<version>), the
// number after it the build of that version.
function VersionOf(const Text: String): String;
var P: Integer;
begin
  P := Pos('#', Text);
  if P > 0 then Result := Trim(Copy(Text, 1, P - 1)) else Result := Trim(Text);
end;

// Empty when the client is the one this mod is for: the same version and realm. The build number is not compared
// (a micro-update of the same version keeps the mods folder; tools/client_version.py).
function ClientProblem(const VersionText, Realm: String): String;
begin
  Result := '';
  if (VersionOf(VersionText) <> 'v.{#ClientVersion}') or (Trim(Realm) <> '{#ClientRealm}') then
    Result := 'This build is for WoT PC {#ClientRealm} {#ClientVersion}.' + #13#10 +
      'The selected folder has ' + Trim(Realm) + ' ' + Trim(VersionText) + '.';
end;

function CheckGame(const Folder: String; CheckShortcut: Boolean): String;
var
  Doc: Variant;
  VersionText, ModPath: String;
  Find: TFindRec;
begin
  Result := '';
  try
#ifdef TestBuild
    if Pos(Lowercase('{#TestRoot}\'), Lowercase(AddBackslash(ExpandFileName(Folder)))) <> 1 then begin
      Result := 'Test installer is restricted to its workspace fixture.';
      Exit;
    end;
#endif
    if not FileExists(AddBackslash(Folder) + 'version.xml') or
       not DirExists(AddBackslash(Folder) + 'res\packages') then begin
      Result := 'Select the World of Tanks root folder: version.xml and res\packages.';
      Exit;
    end;
    Doc := CreateOleObject('Msxml2.DOMDocument.6.0');
    Doc.async := False;
    Doc.resolveExternals := False;
    Doc.setProperty('ProhibitDTD', True);
    if not Doc.load(AddBackslash(Folder) + 'version.xml') then begin
      Result := 'Could not read version.xml of the selected game.';
      Exit;
    end;
    VersionText := Trim(Doc.selectSingleNode('/version.xml/version').text);
    Result := ClientProblem(VersionText, Doc.selectSingleNode('/version.xml/meta/realm').text);
    if Result <> '' then Exit;
    if GameRunning then begin
      Result := 'Close World of Tanks before installing. The installer does not close the game itself.';
      Exit;
    end;
    ModPath := AddBackslash(Folder) + 'mods\{#ClientVersion}\';
    if FindFirst(ModPath + 'local.armor_inspector*.wotmod', Find) then begin
      try
        repeat
          if (CompareText(Find.Name, '{#ModName}') <> 0) and
             not IsKnownLegacyMod(ModPath + Find.Name) then begin
            Result := 'A different version of our recorder is already installed:' + #13#10 +
              ModPath + Find.Name + #13#10 + 'Remove it before installing this build.';
            Exit;
          end;
        until not FindNext(Find);
      finally
        FindClose(Find);
      end;
    end;
    Result := CheckOwnedFiles(Folder);
    if Result <> '' then Exit;
    if CheckShortcut and WizardIsTaskSelected('program\hitsicon') then
      Result := ShortcutProblem(Folder, 'Bullba Hits.lnk', 'Viewer.html');
    if (Result = '') and CheckShortcut and WizardIsTaskSelected('program\replaysicon') then
      Result := ShortcutProblem(Folder, 'Bullba Replays.lnk', 'Replays.html');
  except
    Result := 'Installation check did not finish: ' + GetExceptionMessage;
  end;
end;

function NextButtonClick(CurPageID: Integer): Boolean;
var Error: String;
begin
  Result := True;
  if CurPageID = wpSelectDir then begin
    Error := CheckGame(WizardDirValue, False);
    Result := Error = '';
    if not Result then SuppressibleMsgBox(Error, mbError, MB_OK, IDOK);
  end;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  Result := CheckGame(WizardDirValue, True);
end;

function UpdateReadyMemo(Space, NewLine, MemoUserInfoInfo, MemoDirInfo, MemoTypeInfo,
  MemoComponentsInfo, MemoGroupInfo, MemoTasksInfo: String): String;
begin
  Result := 'Game folder:' + NewLine + Space + WizardDirValue + NewLine + NewLine;
  if WizardIsTaskSelected('program') then
    Result := Result + 'Bullba Hits and Bullba Replays:' + NewLine + Space + AddBackslash(WizardDirValue) +
      'mods\configs\local.armor_inspector\app\BullbaHits.exe' + NewLine + NewLine;
  Result := Result + MemoTasksInfo;
end;

// The finish page names only what the chosen tasks put in place (BACKLOG 205).
function FinishedText: String;
var Links: String;
begin
  Result := 'Installation complete. The mod starts recording hits once the game runs.' + #13#10#13#10;
  if WizardIsTaskSelected('program\hitsicon') and WizardIsTaskSelected('program\replaysicon') then
    Links := 'Open the Bullba Hits shortcut to view them, Bullba Replays to watch the replays.'
  else if WizardIsTaskSelected('program\hitsicon') then
    Links := 'Open the Bullba Hits shortcut to view them; Bullba Replays is mods\configs\local.armor_inspector\app\BullbaHits.exe replays.'
  else if WizardIsTaskSelected('program\replaysicon') then
    Links := 'Open the Bullba Replays shortcut to watch the replays; Bullba Hits is mods\configs\local.armor_inspector\app\BullbaHits.exe hits.'
  else if WizardIsTaskSelected('program') then
    Links := 'Bullba Hits and Bullba Replays open with mods\configs\local.armor_inspector\app\BullbaHits.exe (hits or replays).'
  else
    Links := 'The viewer is Viewer.html in mods\configs\local.armor_inspector, the replays Replays.html.';
  Result := Result + Links + ' New battles appear in the viewer on their own; it can stay open.';
end;

procedure CurPageChanged(CurPageID: Integer);
begin
  if CurPageID <> wpFinished then Exit;
  WizardForm.FinishedLabel.Caption := FinishedText;
  WizardForm.FinishedLabel.AdjustHeight;
end;

// A previous build of our recorder goes once the new one is in place and verified: no copy is kept (24.09).
procedure RemoveLegacyMod(const ModsFolder, Version: String);
var OldPath, NewPath: String;
begin
  OldPath := ExpandConstant('{app}\mods\') + ModsFolder + '\local.armor_inspector_' + Version + '.wotmod';
  if not FileExists(OldPath) then Exit;
  NewPath := ExpandConstant('{app}\mods\{#ClientVersion}\{#ModName}');
  if not IsKnownLegacyMod(OldPath) or not FileExists(NewPath) or
      (CheckOwnedFile(NewPath, '{#ModHash}') <> '') then
    RaiseException('Could not verify the update files. The previous version is kept.');
  // A read-only file (a mod pack, a copy from a medium) refuses DeleteFile, where the MoveFile of the backups
  // used to pass; the attribute goes first ($80 = FILE_ATTRIBUTE_NORMAL, review F1 24.09).
  SetFileAttributes(OldPath, $80);
  if DeleteFile(OldPath) then Exit;
  // Still held: renamed out of the game's reach (it loads *.wotmod only), so it cannot run beside the new build;
  // [InstallDelete] removes the .removed file on the next install. No exception: the other steps still run.
  if RenameFile(OldPath, OldPath + '.removed') then
    Log('Previous recorder could not be deleted and was renamed: ' + OldPath)
  else
    SuppressibleMsgBox('The previous version of the mod could not be removed. Delete it before starting the game:' + #13#10 +
      OldPath, mbError, MB_OK, IDOK);
end;

procedure RemoveLegacyModsIn(const ModsFolder: String);
var ModPath, Name: String; Find: TFindRec;
begin
  ModPath := ExpandConstant('{app}\mods\') + ModsFolder + '\';
  if not FindFirst(ModPath + 'local.armor_inspector_*.wotmod', Find) then Exit;
  try
    repeat
      Name := Find.Name;
      if (CompareText(Name, '{#ModName}') <> 0) and IsKnownLegacyMod(ModPath + Name) then
        RemoveLegacyMod(ModsFolder, Copy(Name, Length('local.armor_inspector_') + 1, Length(Name) - Length('local.armor_inspector_') - Length('.wotmod')));
    until not FindNext(Find);
  finally
    FindClose(Find);
  end;
end;

// The current client folder first, then the folders of the earlier clients: a build left there by an earlier
// installer is ours too, so the game folder keeps one recorder.
procedure RemoveAllLegacyMods;
begin
  RemoveLegacyModsIn('{#ClientVersion}');
  RemoveLegacyModsIn('{#PreviousClient1}');
  RemoveLegacyModsIn('{#PreviousClient2}');
end;

// The viewer files in our folder are simply replaced by [Files]; no copy of the previous set is kept (24.09).
procedure CurStepChanged(CurStep: TSetupStep);
begin
  if CurStep <> ssPostInstall then Exit;
  RemoveAllLegacyMods;
  MigrateDesktopShortcut;
end;

function InitializeUninstall: Boolean;
var Error: String;
begin
  Result := False;
  try
    if GameRunning then begin
      SuppressibleMsgBox('Close World of Tanks before removing the mod.', mbError, MB_OK, IDOK);
      Exit;
    end;
    Error := CheckOwnedFile(ExpandConstant('{app}\mods\{#ClientVersion}\{#ModName}'), '{#ModHash}');
    if Error <> '' then begin
      SuppressibleMsgBox(Error, mbError, MB_OK, IDOK);
      Exit;
    end;
    Result := True;
  except
    SuppressibleMsgBox(GetExceptionMessage, mbError, MB_OK, IDOK);
  end;
end;
