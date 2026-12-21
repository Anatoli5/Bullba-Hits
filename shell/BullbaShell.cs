// Bullba Hits - the desktop shell (19.12.2026, BACKLOG 194): one small program that shows the mod's pages outside the
// game in a window of its own (Microsoft Edge WebView2) and hands the page the World of Tanks folder with no question.
// A browser keeps no folder permission for a page opened from disk, so the page asked at every start; here the shell
// makes the folder's handle (CreateWebFileSystemDirectoryHandle, already granted) and posts it to the page, which takes
// it in web/game-folder.js. Measured 19.12 on the owner's machine: outputs/webview2-probe-2026-12-19.md.
//
//   BullbaHits.exe [hits | replays]       the page: Viewer.html (default) or Replays.html beside the program's folder
//   BullbaHits.exe [replays] <file.wotreplay>   (21.12.2026, BACKLOG 209: a replay dropped on the icon) Replays opens and
//                                         plays it; its folder becomes the other folder of replays (ReplayFolders)
//   dev overrides: --game <folder>  --pages <folder holding Viewer.html>  --profile <folder>
//                  --selftest <log>  hidden, read-only, a fresh profile; ends by itself within 20 s, exit 0 = passed
//
// Where things are: the program in <game>/mods/configs/local.armor_inspector/app/ (CFG/app); the game is four folders
// up and must hold version.xml; the pages are CFG's own. The browser profile, the window's place and the log are in
// %LOCALAPPDATA%\Bullba Hits\ (21.12: also replays-folder.txt, the replay folders' choice). The program holds no mod version: a mod build never rebuilds it (tools/build_shell.py),
// because every new unsigned file is a new Smart App Control verdict.
// Compiled by .NET Framework's own csc (C# 5: no string interpolation, no ?., no expression-bodied members).
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("Bullba Hits")]
[assembly: AssemblyProduct("Bullba Hits")]
[assembly: AssemblyCompany("Bullba Hits")]
[assembly: AssemblyDescription("Bullba Hits and Bullba Replays outside the game")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]

class Options
{
    public string Page = "hits";          // hits | replays
    public string Game, Pages, Profile, SelfTest;
    public string Open;                   // a replay file to open (its full path): checked to exist, .wotreplay
    public string Error;

    // 21.12.2026 (BACKLOG 209): the only files the program takes from outside - an existing .wotreplay
    public static bool IsReplay(string p)
    {
        try { return p != null && p.EndsWith(".wotreplay", StringComparison.OrdinalIgnoreCase) && File.Exists(p); }
        catch (Exception) { return false; }
    }

    public static Options Parse(string[] args)
    {
        Options o = new Options();
        for (int i = 0; i < args.Length; i++)
        {
            string a = args[i];
            string low = a.ToLowerInvariant();
            if (low == "hits" || low == "replays") o.Page = low;
            else if ((low == "--game" || low == "--pages" || low == "--profile" || low == "--selftest") && i + 1 < args.Length)
            {
                string v = args[++i];
                if (low == "--game") o.Game = v;
                else if (low == "--pages") o.Pages = v;
                else if (low == "--profile") o.Profile = v;
                else o.SelfTest = v;
            }
            else if (low.EndsWith(".wotreplay"))
            {
                // a replay dropped on a shortcut comes as its path; more than one: the first is opened
                string full = null;
                try { full = Path.GetFullPath(a); } catch (Exception) { }
                if (o.Open != null) continue;
                if (IsReplay(full)) o.Open = full;
                else o.Error = "Bullba Replays could not find the replay file:\r\n" + a;
            }
            else o.Error = "Unknown argument: " + a;
        }
        if (o.Open != null) o.Page = "replays";   // a replay opens in Replays, whichever shortcut it was dropped on
        return o;
    }
    public string PageFile { get { return Page == "replays" ? "Replays.html" : "Viewer.html"; } }
    public string Name { get { return Page == "replays" ? "Bullba Replays" : "Bullba Hits"; } }
    public string AppId { get { return Page == "replays" ? "Bullba.Replays" : "Bullba.Hits"; } }
}

static class Program
{
    public static Options Opt;
    public static string Exe, Game, Pages, Home, LogPath, Pending;
    public static int ExitCode;

    [DllImport("shell32.dll")]
    static extern int SetCurrentProcessExplicitAppUserModelID([MarshalAs(UnmanagedType.LPWStr)] string id);
    [DllImport("user32.dll")]
    static extern bool AllowSetForegroundWindow(int pid);

    public static void Log(string s)
    {
        if (LogPath == null) return;
        try
        {
            FileInfo f = new FileInfo(LogPath);
            if (Opt.SelfTest == null && f.Exists && f.Length > 512 * 1024) f.Delete();   // the log of everyday starts stays small
            File.AppendAllText(LogPath, DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss.fff") + " " + s + "\r\n");
        }
        catch (Exception) { }
    }

    static string Full(string p) { return Path.GetFullPath(p).TrimEnd('\\') + "\\"; }

    [STAThread]
    static int Main(string[] args)
    {
        Opt = Options.Parse(args);
        Exe = Application.ExecutablePath;
        string dir = Full(Path.GetDirectoryName(Exe));
        Home = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Bullba Hits");
        try { Directory.CreateDirectory(Home); } catch (Exception) { }
        LogPath = Opt.SelfTest != null ? Path.GetFullPath(Opt.SelfTest) : Path.Combine(Home, "shell.log");
        // the self-test keeps its replay folders' choice apart from the player's
        ReplayFolders.File_ = Opt.SelfTest != null ? Path.Combine(Path.GetTempPath(), "bullba-shell-selftest-replays-" + Process.GetCurrentProcess().Id + ".txt")
            : Path.Combine(Home, "replays-folder.txt");
        ReplayFolders.Load();
        Log("---- " + Opt.Name + " shell started: " + string.Join(" ", args) + " (" + Exe + ")");
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        if (Opt.Error != null) return Fail(Opt.Error, 64);

        // CFG/app -> CFG (the pages) and the game root four folders up (it holds version.xml)
        Game = Full(Opt.Game != null ? Opt.Game : Path.Combine(dir, @"..\..\..\.."));
        Pages = Full(Opt.Pages != null ? Opt.Pages : Path.Combine(dir, ".."));
        if (!File.Exists(Path.Combine(Game, "version.xml")))
            return Fail("Bullba Hits could not find the World of Tanks folder. This program must stay where the installer put it: " +
                "<game folder>\\mods\\configs\\local.armor_inspector\\app\\.\r\n\r\nLooked in: " + Game, 65);
        if (!File.Exists(Path.Combine(Pages, Opt.PageFile)))
            return Fail("The page " + Opt.PageFile + " is missing in " + Pages + ". Install Bullba Hits again.", 66);
        Log("game " + Game + " | pages " + Pages);

        if (Opt.SelfTest == null)
        {
            SetCurrentProcessExplicitAppUserModelID(Opt.AppId);
            // one window per page and game: a second start brings the first one forward
            string key = Opt.Page + "." + Hash(Game.ToLowerInvariant());
            bool first;
            Mutex one = new Mutex(true, "Local\\Bullba.Shell." + key, out first);
            // a replay dropped on the icon while the window is open: its path left for that window, which takes it on the signal
            Pending = Path.Combine(Home, "open-" + key + ".txt");
            if (!first)
            {
                if (Opt.Open != null)
                {
                    try { File.WriteAllText(Pending, Opt.Open); Log("replay handed to the open window: " + Opt.Open); }
                    catch (Exception e) { Log("could not hand the replay over: " + e.Message); }
                }
                try
                {
                    EventWaitHandle show = EventWaitHandle.OpenExisting("Local\\Bullba.Shell.Show." + key);
                    AllowSetForegroundWindow(-1);
                    show.Set();
                    Log("already open: the first window brought forward");
                }
                catch (Exception e) { Log("already open, could not signal it: " + e.Message); }
                return 0;
            }
            try { File.Delete(Pending); } catch (Exception) { }   // a word left by a window that is gone
            EventWaitHandle wake = new EventWaitHandle(false, EventResetMode.AutoReset, "Local\\Bullba.Shell.Show." + key);
            int code = Run(wake);
            GC.KeepAlive(one);
            return code;
        }
        return Run(null);
    }

    // the WebView2 types are touched only below: a missing library is caught here, not at start
    static int Run(EventWaitHandle wake)
    {
        string version = null;
        try { version = RuntimeVersion(); }
        catch (Exception e)
        {
            Log("runtime check failed: " + e.GetType().Name + " " + e.Message);
            if (e is FileNotFoundException || e is DllNotFoundException || e is FileLoadException || e is BadImageFormatException)
                return Fail("A file of Bullba Hits is missing beside the program (" + e.Message + "). Install Bullba Hits again.", 67);
        }
        if (version == null)
        {
            Log("no WebView2 runtime");
            if (Opt.SelfTest != null) return 2;
            NoRuntime.Show(null);
            return 2;
        }
        Log("WebView2 runtime " + version);
        ShellForm form = new ShellForm(wake);
        Application.Run(form);
        if (Opt.SelfTest != null) { try { File.Delete(ReplayFolders.File_); } catch (Exception) { } }
        Log("---- closed, exit " + ExitCode);
        return ExitCode;
    }

    [MethodImpl(MethodImplOptions.NoInlining)]
    static string RuntimeVersion()
    {
        try { return CoreWebView2Environment.GetAvailableBrowserVersionString(null); }
        catch (WebView2RuntimeNotFoundException) { return null; }
    }

    public static int Fail(string text, int code)
    {
        Log("ERROR " + text);
        if (Opt.SelfTest == null) MessageBox.Show(text, Opt.Name, MessageBoxButtons.OK, MessageBoxIcon.Error);
        return code;
    }

    static string Hash(string s)
    {
        uint h = 2166136261;
        foreach (char c in s) { h ^= c; h *= 16777619; }
        return h.ToString("x8");
    }

    public static void OpenOutside(string target)
    {
        try { Process.Start(new ProcessStartInfo(target) { UseShellExecute = true }); }
        catch (Exception e) { Log("could not open " + target + ": " + e.Message); }
    }
}

// The window with the page.
class ShellForm : Form
{
    static readonly Color Back = Color.FromArgb(0x11, 0x1a, 0x24);   // the pages' own background: no white flash
    readonly WebView2 view = new WebView2();
    readonly EventWaitHandle wake;
    readonly bool test = Program.Opt.SelfTest != null;
    readonly Stopwatch clock = Stopwatch.StartNew();
    CoreWebView2Environment env;
    CoreWebView2 core;
    int folderAsks, permissionPrompts, replayAsks;
    string pendingOpen;      // a replay to open, until the page asks for the replay folders
    bool pageAsked;          // the page now shown asked for them: a replay dropped later goes to it at once
    string profile;
    System.Windows.Forms.Timer deadline;

    public ShellForm(EventWaitHandle wake)
    {
        this.wake = wake;
        Text = Program.Opt.Name;
        BackColor = Back;
        try { Icon = Icon.ExtractAssociatedIcon(Program.Exe); } catch (Exception) { }
        view.Dock = DockStyle.Fill;
        view.DefaultBackgroundColor = Back;
        Controls.Add(view);
        if (test)
        {
            // the self-test shows nothing: no frame, no taskbar button, fully transparent, far off every screen
            FormBorderStyle = FormBorderStyle.None;
            ShowInTaskbar = false;
            StartPosition = FormStartPosition.Manual;
            Opacity = 0;
            Bounds = new Rectangle(-32000, -32000, 1280, 800);
        }
        else Place.Restore(this);
        if (Program.Opt.Open != null) { ReplayFolders.Adopt(Program.Opt.Open); pendingOpen = Program.Opt.Open; Program.Log("replay from the command line: " + pendingOpen); }
        Load += OnLoad;
        KeyPreview = true;
        FormClosing += delegate { if (full) SetFull(false); if (!test) Place.Save(this); };
    }

    // ---- full screen (21.12.2026, the user on 1.65: the page's full-screen button did nothing here, nor F11) -----------
    // The PROGRAM owns the window's full screen: borderless over the whole monitor the window is on, back to its former
    // bounds and state (maximised or not) on leaving. The page asks through the bridge ({"bullbaShell":"full","on":bool})
    // and is told the state ({"bullbaWindow":1,"full":bool}: after every change and after each page load), so its button
    // shows the real state. F11 toggles and Esc leaves, through ProcessCmdKey: the WebView2 control hands its accelerator
    // keys up to the form, so they work wherever the focus is. Not the page's Fullscreen API: asked by the program on the
    // page's behalf (DevTools, with a user gesture) the browser refused it ("not granted", measured 21.12 in the self-test),
    // so F11 could not go that way. A page that still asks the Fullscreen API itself (an older page, a video) is followed
    // too (ContainsFullScreenElementChanged).
    bool full;
    FormWindowState wasState;
    Rectangle wasBounds;
    int fullOn, fullOff;     // the self-test's count of changes

    void SetFull(bool on)
    {
        if (on != full)
        {
            full = on;
            if (on) fullOn++; else fullOff++;
            Program.Log("full screen " + (on ? "on" : "off") + " at " + clock.ElapsedMilliseconds + " ms");
            if (!test)   // the self-test's window stays hidden where it is
            {
                if (on)
                {
                    wasState = WindowState;
                    wasBounds = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
                    Rectangle screen = Screen.FromHandle(Handle).Bounds;   // the monitor the window is on now
                    FormBorderStyle = FormBorderStyle.None;
                    if (WindowState != FormWindowState.Normal) WindowState = FormWindowState.Normal;
                    Bounds = screen;
                    Activate();
                }
                else
                {
                    FormBorderStyle = FormBorderStyle.Sizable;
                    Bounds = wasBounds;
                    if (wasState == FormWindowState.Maximized) WindowState = FormWindowState.Maximized;
                }
            }
        }
        TellFull();
    }

    void TellFull()
    {
        if (core == null) return;
        try { core.PostWebMessageAsJson("{\"bullbaWindow\":1,\"full\":" + (full ? "true" : "false") + "}"); }
        catch (Exception ex) { Program.Log("could not tell the page the full screen: " + ex.Message); }
    }

    protected override bool ProcessCmdKey(ref Message msg, Keys keyData)
    {
        if (keyData == Keys.F11) { SetFull(!full); return true; }
        if (keyData == Keys.Escape && full) SetFull(false);   // the page's own Esc handling goes on as well
        return base.ProcessCmdKey(ref msg, keyData);
    }

    protected override bool ShowWithoutActivation { get { return test; } }

    async void OnLoad(object sender, EventArgs e)
    {
        if (test)
        {
            deadline = new System.Windows.Forms.Timer();
            deadline.Interval = 20000;
            deadline.Tick += delegate { Program.Log("SELFTEST FAILED: no result within 20 s"); End(3); };
            deadline.Start();
        }
        if (wake != null)
        {
            Thread t = new Thread(delegate ()
            {
                while (wake.WaitOne())
                {
                    try { BeginInvoke(new MethodInvoker(Forward)); } catch (Exception) { return; }
                }
            });
            t.IsBackground = true;
            t.Start();
        }
        try
        {
            profile = Program.Opt.Profile != null ? Program.Opt.Profile
                : test ? Path.Combine(Path.GetTempPath(), "bullba-shell-selftest-" + Process.GetCurrentProcess().Id)
                : Path.Combine(Program.Home, "WebView2");
            env = await CoreWebView2Environment.CreateAsync(null, profile, null);
            // the one thing the shell is for: a runtime that cannot make a folder handle is too old for it
            try { env.CreateWebFileSystemDirectoryHandle(Program.Game, CoreWebView2FileSystemHandlePermission.ReadOnly); }
            catch (Exception ex)
            {
                Program.Log("runtime too old for the folder handle: " + ex.GetType().Name + " " + ex.Message);
                if (test) { End(2); return; }
                Hide();
                NoRuntime.Show(env.BrowserVersionString);
                Close();
                return;
            }
            await view.EnsureCoreWebView2Async(env);
            core = view.CoreWebView2;
            core.DocumentTitleChanged += delegate { string t = core.DocumentTitle; Text = string.IsNullOrEmpty(t) ? Program.Opt.Name : t; };
            core.NavigationStarting += OnNavigationStarting;
            core.NewWindowRequested += OnNewWindow;
            core.WebMessageReceived += OnMessage;
            core.ContainsFullScreenElementChanged += delegate { SetFull(core.ContainsFullScreenElement); };
            core.NavigationCompleted += delegate { TellFull(); };   // a page loaded in full screen shows its button pressed
            core.PermissionRequested += delegate (object s, CoreWebView2PermissionRequestedEventArgs a)
            {
                permissionPrompts++;
                Program.Log("PERMISSION REQUESTED BY THE BROWSER: " + a.PermissionKind + " " + a.Uri);
            };
            core.ProcessFailed += delegate (object s, CoreWebView2ProcessFailedEventArgs a) { Program.Log("browser process failed: " + a.ProcessFailedKind); };
            if (test) await core.AddScriptToExecuteOnDocumentCreatedAsync(SelfTest.Script);
            string start = new Uri(Path.Combine(Program.Pages, Program.Opt.PageFile)).AbsoluteUri;
            Program.Log("navigate " + start + " (" + clock.ElapsedMilliseconds + " ms)");
            core.Navigate(start);
        }
        catch (Exception ex)
        {
            Program.Log("ERROR " + ex);
            if (test) { End(4); return; }
            MessageBox.Show(this, "Bullba Hits could not start its window: " + ex.Message, Program.Opt.Name, MessageBoxButtons.OK, MessageBoxIcon.Error);
            Close();
        }
    }

    // a second start of the same page: this window comes forward
    void Forward()
    {
        if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
        Activate();
        BringToFront();
        // a replay dropped on the icon meanwhile (Program.Main left its path)
        string p = null;
        try { if (Program.Pending != null && File.Exists(Program.Pending)) { p = File.ReadAllText(Program.Pending).Trim(); File.Delete(Program.Pending); } }
        catch (Exception e) { Program.Log("could not take the handed replay: " + e.Message); }
        if (p != null) OpenReplay(p, "icon");
    }

    // ---- what the page may reach ------------------------------------------------------------------------------------
    // Only the pages' own folder (CFG) opens here; anything else - a web address, a file elsewhere - goes to the default
    // browser, and the folder's handle goes only to a document of CFG.
    static bool Inside(string uri)
    {
        Uri u;
        if (string.IsNullOrEmpty(uri) || !Uri.TryCreate(uri, UriKind.Absolute, out u) || !u.IsFile || u.IsUnc) return false;
        string p;
        try { p = Path.GetFullPath(u.LocalPath); } catch (Exception) { return false; }
        return p.StartsWith(Program.Pages, StringComparison.OrdinalIgnoreCase);
    }
    static bool Web(string uri)
    {
        return uri.StartsWith("https:", StringComparison.OrdinalIgnoreCase) || uri.StartsWith("http:", StringComparison.OrdinalIgnoreCase)
            || uri.StartsWith("mailto:", StringComparison.OrdinalIgnoreCase);
    }

    void OnNavigationStarting(object sender, CoreWebView2NavigationStartingEventArgs a)
    {
        if (Inside(a.Uri) || a.Uri == "about:blank") { pageAsked = false; return; }
        a.Cancel = true;
        Program.Log("navigation kept out of the window: " + a.Uri);
        if (Web(a.Uri) && !test) Program.OpenOutside(a.Uri);
    }

    void OnNewWindow(object sender, CoreWebView2NewWindowRequestedEventArgs a)
    {
        a.Handled = true;
        if (Inside(a.Uri)) { core.Navigate(a.Uri); return; }
        Program.Log("new window kept out: " + a.Uri);
        if (Web(a.Uri) && !test) Program.OpenOutside(a.Uri);
    }

    // ---- the page's questions -----------------------------------------------------------------------------------------
    // {"bullbaShell":"folder","id":n,"write":bool} -> {"bullbaFolder":1,"id":n,"write":bool} with the handle, or
    // {"bullbaFolder":0,"id":n} when it could not be made (the page then goes its own way)
    void OnMessage(object sender, CoreWebView2WebMessageReceivedEventArgs a)
    {
        string json = a.WebMessageAsJson;
        if (!Inside(a.Source)) { Program.Log("message refused from " + a.Source); return; }
        if (json.Contains("\"bullbaShell\":\"folder\""))
        {
            Match m = Regex.Match(json, "\"id\":(\\d+)");
            string id = m.Success ? m.Groups[1].Value : "0";
            bool write = !test && json.Contains("\"write\":true");
            folderAsks++;
            try
            {
                CoreWebView2FileSystemHandle h = env.CreateWebFileSystemDirectoryHandle(Program.Game,
                    write ? CoreWebView2FileSystemHandlePermission.ReadWrite : CoreWebView2FileSystemHandlePermission.ReadOnly);
                core.PostWebMessageAsJson("{\"bullbaFolder\":1,\"id\":" + id + ",\"write\":" + (write ? "true" : "false") + "}", new List<object> { h });
                Program.Log("folder given (" + (write ? "read and write" : "read only") + ") at " + clock.ElapsedMilliseconds + " ms");
            }
            catch (Exception ex)
            {
                Program.Log("ERROR folder handle: " + ex.Message);
                core.PostWebMessageAsJson("{\"bullbaFolder\":0,\"id\":" + id + "}");
            }
        }
        else if (json.Contains("\"bullbaShell\":\"full\""))
        {
            // {"bullbaShell":"full","on":bool}: the top line's full-screen button; answered with the state (TellFull)
            SetFull(json.Contains("\"on\":true"));
        }
        else if (json.Contains("\"bullbaShell\":\"replays\""))
        {
            Match m = Regex.Match(json, "\"id\":(\\d+)"), d = Regex.Match(json, "\"do\":\"(state|game|other|pick)\"");
            string id = m.Success ? m.Groups[1].Value : "0", what = d.Success ? d.Groups[1].Value : "state";
            replayAsks++;
            if (what == "pick")
            {
                // the system's folder window, after this handler (a modal loop inside a WebView2 event is not safe)
                if (test) PostReplays(id, true, null);
                else BeginInvoke(new MethodInvoker(delegate { PickFolder(id); }));
                return;
            }
            if (what == "game" || (what == "other" && ReplayFolders.There()))
            {
                ReplayFolders.Use = what;
                ReplayFolders.Save();
            }
            string open = null;
            if (what == "state")
            {
                pageAsked = true; open = pendingOpen;
                if (!test) pendingOpen = null;   // the self-test asks for it itself, beside the page
            }
            PostReplays(id, false, open);
        }
        else if (json.Contains("\"bullbaShell\":\"drop\""))
        {
            // a file dropped on the window: its path from the browser's own File object, never from the page's words
            string path = null;
            try
            {
                if (a.AdditionalObjects != null)
                    foreach (object x in a.AdditionalObjects)
                    {
                        CoreWebView2File f = x as CoreWebView2File;
                        if (f != null) { path = f.Path; break; }
                    }
            }
            catch (Exception ex) { Program.Log("drop: no file path: " + ex.Message); }
            if (!Options.IsReplay(path)) { Program.Log("drop refused: " + (path ?? "no file")); return; }
            OpenReplay(path, "window");
        }
        else if (test && json.Contains("\"bullbaSelfTest\""))
        {
            Program.Log("page: " + json);
            if (json.Contains("\"bullbaSelfTest\":\"done\"")) End(SelfTest.Judge(json, folderAsks, permissionPrompts, replayAsks, fullOn, fullOff) ? 0 : 1);
        }
    }

    // ---- the replays of another folder (21.12.2026, BACKLOG 209) ----------------------------------------------------------
    // {"bullbaShell":"replays","id":n,"do":"state"|"game"|"other"|"pick"} -> {"bullbaReplays":1,"id":n,"use":"game"|"other",
    // "path","name","missing","cancelled","open"} with the other folder's handle, READ ONLY, when it is there. A replay
    // dropped on the icon or the window makes its folder the other one and comes as "open" (its name): with the page's
    // next "state", or at once (id 0) when the page already asked. The page reaches no other path: a folder is only the
    // one picked in the system's window or the folder of an existing .wotreplay the system or a drop gave the program.
    void PostReplays(string id, bool cancelled, string open)
    {
        string other = ReplayFolders.Other;
        bool there = ReplayFolders.There();
        string json = "{\"bullbaReplays\":1,\"id\":" + id + ",\"use\":\"" + (ReplayFolders.Use == "other" && there ? "other" : "game") + "\"";
        if (other != null) json += ",\"path\":" + Json(other) + ",\"name\":" + Json(ReplayFolders.Name()) + (there ? "" : ",\"missing\":true");
        if (cancelled) json += ",\"cancelled\":true";
        if (open != null) json += ",\"open\":" + Json(Path.GetFileName(open));
        json += "}";
        try
        {
            if (there)
            {
                CoreWebView2FileSystemHandle h = env.CreateWebFileSystemDirectoryHandle(other, CoreWebView2FileSystemHandlePermission.ReadOnly);
                core.PostWebMessageAsJson(json, new List<object> { h });
            }
            else core.PostWebMessageAsJson(json);
            Program.Log("replay folders told: " + json);
        }
        catch (Exception ex) { Program.Log("ERROR replay folder handle: " + ex.Message); }
    }

    // a replay file from the command line, the icon or the window: its folder becomes the other one, the page opens it
    void OpenReplay(string path, string how)
    {
        if (!Options.IsReplay(path)) { Program.Log("not a replay file, ignored (" + how + "): " + path); return; }
        string full = Path.GetFullPath(path);
        ReplayFolders.Adopt(full);
        Program.Log("replay dropped on the " + how + ": " + full);
        if (core != null && pageAsked) PostReplays("0", false, full);
        else pendingOpen = full;
    }

    void PickFolder(string id)
    {
        string chosen = null;
        try { chosen = FolderPicker.Choose(this, ReplayFolders.There() ? ReplayFolders.Other : FolderPicker.Downloads()); }
        catch (Exception ex) { Program.Log("ERROR the folder window: " + ex.Message); }
        if (chosen == null || !Directory.Exists(chosen)) { PostReplays(id, true, null); return; }
        ReplayFolders.Other = chosen; ReplayFolders.Use = "other"; ReplayFolders.Save();
        Program.Log("replay folder chosen: " + chosen);
        PostReplays(id, false, null);
    }

    static string Json(string s)
    {
        StringBuilder b = new StringBuilder("\"");
        foreach (char c in s)
        {
            if (c == '"' || c == '\\') b.Append('\\').Append(c);
            else if (c < ' ') b.Append("\\u").Append(((int)c).ToString("x4"));
            else b.Append(c);
        }
        return b.Append('"').ToString();
    }

    void End(int code)
    {
        Program.ExitCode = code;
        if (deadline != null) deadline.Stop();
        Close();
    }
}

// The self-test (--selftest): what the page itself did, counted inside the page, and the verdict.
static class SelfTest
{
    // Injected before the page's scripts: counts every call of the page's own asking code (the folder chooser, the
    // permission request, the 'Allow reading the game folder' panel), then asks the page's one owner of the folder what
    // it has and reports it.
    public const string Script = @"(function () {
  if (window.top !== window || !window.chrome || !chrome.webview) return;
  var n = { picker: 0, requestPermission: 0, panel: 0 };
  function say(o) { try { chrome.webview.postMessage(o); } catch (e) { } }
  var pick = window.showDirectoryPicker;
  window.showDirectoryPicker = function () { n.picker++; say({ bullbaSelfTest: 'note', what: 'the page called showDirectoryPicker' }); return pick ? pick.apply(this, arguments) : Promise.reject(new Error('none')); };
  if (window.FileSystemHandle && FileSystemHandle.prototype.requestPermission) {
    var rp = FileSystemHandle.prototype.requestPermission;
    FileSystemHandle.prototype.requestPermission = function () { n.requestPermission++; say({ bullbaSelfTest: 'note', what: 'the page called requestPermission' }); return rp.apply(this, arguments); };
  }
  new MutationObserver(function (list) {
    list.forEach(function (m) { m.addedNodes.forEach(function (x) { if (x.nodeType === 1 && (x.matches('.gf-ask') || x.querySelector('.gf-ask'))) n.panel++; }); });
  }).observe(document, { childList: true, subtree: true });
  window.addEventListener('load', function () {
    setTimeout(async function () {
      var r = { href: location.href };
      try {
        var GF = window.BullbaGameFolder;
        r.api = !!GF;
        var rd = GF && await GF.stored();
        r.reader = !!rd;
        r.source = GF && GF.source ? GF.source() : null;
        if (rd) {
          r.read = await rd.handle.queryPermission({ mode: 'read' });
          r.readwrite = await rd.handle.queryPermission({ mode: 'readwrite' });
          r.versionXmlBytes = (await rd.read('version.xml')).length;
        }
      } catch (e) { r.error = String(e && e.message || e); }
      // 21.12 (BACKLOG 209): the replay folders' question, asked here itself (any page version): an answer, and with a
      // replay given on the command line its name and its folder's handle - read only - that reads the file
      try {
        var rp = await new Promise(function (ok) {
          var id = 900001, t = setTimeout(function () { ok(null); }, 4000);
          chrome.webview.addEventListener('message', function (e) { var d = e.data; if (d && d.bullbaReplays != null && d.id === id) { clearTimeout(t); ok({ d: d, h: e.additionalObjects && e.additionalObjects[0] }); } });
          say({ bullbaShell: 'replays', id: id, do: 'state' });
        });
        r.replaysAnswer = !!rp;
        if (rp) {
          r.replaysUse = rp.d.use; r.replaysOpen = rp.d.open || null; r.replaysHandle = !!(rp.h && rp.h.kind === 'directory');
          if (rp.h && rp.d.open) {
            r.replaysRead = await rp.h.queryPermission({ mode: 'read' });
            r.replaysWrite = await rp.h.queryPermission({ mode: 'readwrite' });
            r.replaysFileBytes = (await (await rp.h.getFileHandle(rp.d.open)).getFile()).size;
          }
        }
      } catch (e) { r.replaysError = String(e && e.message || e); }
      // 21.12: full screen through the bridge - asked on, then off; each answered with the window's state
      try {
        var told = function (want) {
          return new Promise(function (ok) {
            var t = setTimeout(function () { ok(false); }, 3000);
            chrome.webview.addEventListener('message', function f(e) { var d = e.data; if (d && d.bullbaWindow && d.full === want) { clearTimeout(t); chrome.webview.removeEventListener('message', f); ok(true); } });
            say({ bullbaShell: 'full', on: want });
          });
        };
        r.fullOn = await told(true);
        r.fullOff = await told(false);
      } catch (e) { r.fullError = String(e && e.message || e); }
      setTimeout(function () { r.counts = n; r.panelsNow = document.querySelectorAll('.gf-ask').length; r.title = document.title; say({ bullbaSelfTest: 'done', result: r }); }, 3000);
    }, 500);
  });
})();";

    public static bool Judge(string json, int folderAsks, int prompts, int replayAsks, int fullOn, int fullOff)
    {
        // full screen: the page's requests reached the program, which changed its state and told the page, on and off
        bool fullScreen = fullOn > 0 && fullOff > 0 && json.Contains("\"fullOn\":true") && json.Contains("\"fullOff\":true");
        Program.Log("SELFTEST full screen: " + fullOn + " on, " + fullOff + " off" + (fullScreen ? "" : " (FAILED)"));
        bool ok = json.Contains("\"read\":\"granted\"") && json.Contains("\"source\":\"shell\"")
            && json.Contains("\"picker\":0") && json.Contains("\"requestPermission\":0") && json.Contains("\"panel\":0")
            && json.Contains("\"panelsNow\":0") && prompts == 0 && folderAsks > 0;
        // the replay folders: answered; a replay given: its name, its folder readable and NOT writable, the file read
        bool replays = json.Contains("\"replaysAnswer\":true") && replayAsks > 0 && !json.Contains("\"replaysError\"");
        if (Program.Opt.Open != null)
            replays = replays && json.Contains("\"replaysOpen\":\"" + Path.GetFileName(Program.Opt.Open).Replace("\\", "\\\\").Replace("\"", "\\\"") + "\"")
                && json.Contains("\"replaysUse\":\"other\"") && json.Contains("\"replaysRead\":\"granted\"")
                && !json.Contains("\"replaysWrite\":\"granted\"") && Regex.IsMatch(json, "\"replaysFileBytes\":[1-9]");
        Program.Log("SELFTEST " + (ok && replays && fullScreen ? "PASSED" : "FAILED") + ": folder asks of the page to the shell " + folderAsks +
            ", browser permission requests " + prompts + ", replay folder questions " + replayAsks + (replays ? "" : " (replay folders FAILED)"));
        return ok && replays && fullScreen;
    }
}

// No runtime, or one too old to give the page the folder: say what is missing, open the page in the browser as before.
static class NoRuntime
{
    public static void Show(string version)
    {
        Form f = new Form();
        f.Text = Program.Opt.Name;
        f.FormBorderStyle = FormBorderStyle.FixedDialog;
        f.MaximizeBox = false; f.MinimizeBox = false;
        f.StartPosition = FormStartPosition.CenterScreen;
        f.ClientSize = new Size(520, 190);
        f.Font = SystemFonts.MessageBoxFont;
        try { f.Icon = Icon.ExtractAssociatedIcon(Program.Exe); } catch (Exception) { }
        Label text = new Label();
        text.SetBounds(16, 14, 488, 100);
        text.Text = version == null
            ? Program.Opt.Name + " shows its pages with the Microsoft Edge WebView2 Runtime, which is not installed on this computer."
            : Program.Opt.Name + " shows its pages with the Microsoft Edge WebView2 Runtime. The one on this computer (" + version +
              ") is too old to give the page the game folder.";
        text.Text += "\r\n\r\nInstall or update it from Microsoft (WebView2 Runtime, Evergreen), or open the page in your browser as before - the browser asks for the game folder.";
        LinkLabel link = new LinkLabel();
        link.SetBounds(16, 116, 488, 20);
        link.Text = "developer.microsoft.com/microsoft-edge/webview2";
        link.LinkClicked += delegate { Program.OpenOutside("https://developer.microsoft.com/microsoft-edge/webview2/"); };
        Button open = new Button();
        open.Text = "Open in browser";
        open.SetBounds(256, 146, 140, 30);
        open.Click += delegate { Program.OpenOutside(Path.Combine(Program.Pages, Program.Opt.PageFile)); f.Close(); };
        Button close = new Button();
        close.Text = "Close";
        close.SetBounds(404, 146, 100, 30);
        close.Click += delegate { f.Close(); };
        f.AcceptButton = open; f.CancelButton = close;
        f.Controls.AddRange(new Control[] { text, link, open, close });
        f.ShowDialog();
    }
}

// The replay folders of Bullba Replays (21.12.2026, BACKLOG 209), kept in %LOCALAPPDATA%\Bullba Hits\replays-folder.txt:
// "use=game|other" (which folder the list shows) and "other=<path>" (the one other folder: picked in the system's window
// or the folder of a replay dropped on the program). A later part in the game may read the same file.
static class ReplayFolders
{
    public static string File_;
    public static string Use = "game", Other;

    public static void Load()
    {
        try
        {
            foreach (string line in File.ReadAllLines(File_))
            {
                int i = line.IndexOf('=');
                if (i < 0) continue;
                string k = line.Substring(0, i).Trim(), v = line.Substring(i + 1).Trim();
                if (k == "use") Use = v == "other" ? "other" : "game";
                else if (k == "other" && v.Length > 0) Other = v;
            }
        }
        catch (Exception) { }
    }

    public static void Save()
    {
        try { File.WriteAllText(File_, "use=" + Use + "\r\nother=" + (Other ?? "") + "\r\n"); }
        catch (Exception e) { Program.Log("could not keep the replay folders: " + e.Message); }
    }

    public static bool There()
    {
        try { return Other != null && Directory.Exists(Other); } catch (Exception) { return false; }
    }

    // the folder's own name ('Downloads'); a drive's root: its path
    public static string Name()
    {
        string n = Path.GetFileName(Other.TrimEnd('\\', '/'));
        return string.IsNullOrEmpty(n) ? Other : n;
    }

    // a replay file's folder becomes the other one, and the list shows it
    public static void Adopt(string replay)
    {
        Other = Path.GetDirectoryName(Path.GetFullPath(replay));
        Use = "other";
        Save();
    }
}

// The system's folder window (the Vista-style one, IFileOpenDialog with FOS_PICKFOLDERS) for the other folder of replays.
static class FolderPicker
{
    [ComImport, Guid("DC1C5A9C-E88A-4dde-A5A1-60F82A20AEF7")]
    class FileOpenDialogCom { }

    [ComImport, Guid("42f85136-db7e-439c-85f1-e4075d135fc8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IFileDialog
    {
        [PreserveSig] int Show(IntPtr parent);
        void SetFileTypes(uint count, IntPtr specs);
        void SetFileTypeIndex(uint index);
        void GetFileTypeIndex(out uint index);
        void Advise(IntPtr events, out uint cookie);
        void Unadvise(uint cookie);
        void SetOptions(uint options);
        void GetOptions(out uint options);
        void SetDefaultFolder(IShellItem item);
        void SetFolder(IShellItem item);
        void GetFolder(out IShellItem item);
        void GetCurrentSelection(out IShellItem item);
        void SetFileName([MarshalAs(UnmanagedType.LPWStr)] string name);
        void GetFileName([MarshalAs(UnmanagedType.LPWStr)] out string name);
        void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string title);
        void SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)] string text);
        void SetFileNameLabel([MarshalAs(UnmanagedType.LPWStr)] string label);
        void GetResult(out IShellItem item);
        void AddPlace(IShellItem item, int where);
        void SetDefaultExtension([MarshalAs(UnmanagedType.LPWStr)] string ext);
        void Close(int hr);
        void SetClientGuid(ref Guid guid);
        void ClearClientData();
        void SetFilter(IntPtr filter);
    }

    [ComImport, Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IShellItem
    {
        void BindToHandler(IntPtr bindContext, ref Guid handler, ref Guid iid, out IntPtr result);
        void GetParent(out IShellItem parent);
        void GetDisplayName(uint form, [MarshalAs(UnmanagedType.LPWStr)] out string name);
        void GetAttributes(uint mask, out uint attributes);
        void Compare(IShellItem other, uint hint, out int order);
    }

    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
    static extern int SHCreateItemFromParsingName([MarshalAs(UnmanagedType.LPWStr)] string path, IntPtr bindContext,
        [MarshalAs(UnmanagedType.LPStruct)] Guid iid, [MarshalAs(UnmanagedType.Interface)] out IShellItem item);
    [DllImport("shell32.dll")]
    static extern int SHGetKnownFolderPath([MarshalAs(UnmanagedType.LPStruct)] Guid id, uint flags, IntPtr token, out IntPtr path);

    const uint PICK_FOLDERS = 0x20, FORCE_FILE_SYSTEM = 0x40, PATH_MUST_EXIST = 0x800, FILE_SYSTEM_PATH = 0x80058000;
    const int CANCELLED = unchecked((int)0x800704C7);

    // the folder picked, or null (closed without a choice)
    public static string Choose(IWin32Window owner, string start)
    {
        IFileDialog d = (IFileDialog)new FileOpenDialogCom();
        try
        {
            uint o;
            d.GetOptions(out o);
            d.SetOptions(o | PICK_FOLDERS | FORCE_FILE_SYSTEM | PATH_MUST_EXIST);
            d.SetTitle("Choose a folder of replays");
            d.SetOkButtonLabel("Choose folder");
            IShellItem at;
            if (start != null && Directory.Exists(start) && SHCreateItemFromParsingName(start, IntPtr.Zero, typeof(IShellItem).GUID, out at) == 0) d.SetFolder(at);
            int hr = d.Show(owner != null ? owner.Handle : IntPtr.Zero);
            if (hr == CANCELLED) return null;
            if (hr != 0) throw new COMException("the folder window failed", hr);
            IShellItem item;
            d.GetResult(out item);
            string path;
            item.GetDisplayName(FILE_SYSTEM_PATH, out path);
            return path;
        }
        finally { Marshal.ReleaseComObject(d); }
    }

    // the player's Downloads folder (where a replay from elsewhere usually lies), or null
    public static string Downloads()
    {
        IntPtr p;
        if (SHGetKnownFolderPath(new Guid("374DE290-123F-4565-9164-39C4925E467B"), 0, IntPtr.Zero, out p) != 0) return null;
        try { return Marshal.PtrToStringUni(p); } finally { Marshal.FreeCoTaskMem(p); }
    }
}

// The window's size and place, kept per page in %LOCALAPPDATA%\Bullba Hits\window-<page>.txt: "x y w h maximized".
static class Place
{
    static string File_ { get { return Path.Combine(Program.Home, "window-" + Program.Opt.Page + ".txt"); } }

    public static void Restore(Form f)
    {
        Rectangle work = Screen.PrimaryScreen.WorkingArea;
        int w = Math.Min(1600, work.Width * 9 / 10), h = Math.Min(950, work.Height * 9 / 10);
        f.StartPosition = FormStartPosition.Manual;
        f.Bounds = new Rectangle(work.X + (work.Width - w) / 2, work.Y + (work.Height - h) / 2, w, h);
        try
        {
            string[] p = File.ReadAllText(File_).Trim().Split(' ');
            Rectangle r = new Rectangle(int.Parse(p[0]), int.Parse(p[1]), int.Parse(p[2]), int.Parse(p[3]));
            bool seen = false;
            foreach (Screen s in Screen.AllScreens)
            {
                Rectangle i = Rectangle.Intersect(s.WorkingArea, r);
                if (i.Width >= 200 && i.Height >= 100) seen = true;
            }
            if (seen && r.Width >= 400 && r.Height >= 300) f.Bounds = r;
            if (p.Length > 4 && p[4] == "1") f.WindowState = FormWindowState.Maximized;
        }
        catch (Exception) { }
    }

    public static void Save(Form f)
    {
        try
        {
            Rectangle r = f.WindowState == FormWindowState.Normal ? f.Bounds : f.RestoreBounds;
            File.WriteAllText(File_, r.X + " " + r.Y + " " + r.Width + " " + r.Height + " " + (f.WindowState == FormWindowState.Maximized ? "1" : "0"));
        }
        catch (Exception) { }
    }
}
