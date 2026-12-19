// Bullba Hits - the desktop shell (19.12.2026, BACKLOG 194): one small program that shows the mod's pages outside the
// game in a window of its own (Microsoft Edge WebView2) and hands the page the World of Tanks folder with no question.
// A browser keeps no folder permission for a page opened from disk, so the page asked at every start; here the shell
// makes the folder's handle (CreateWebFileSystemDirectoryHandle, already granted) and posts it to the page, which takes
// it in web/game-folder.js. Measured 19.12 on the owner's machine: outputs/webview2-probe-2026-12-19.md.
//
//   BullbaHits.exe [hits | replays]       the page: Viewer.html (default) or Replays.html beside the program's folder
//   dev overrides: --game <folder>  --pages <folder holding Viewer.html>  --profile <folder>
//                  --selftest <log>  hidden, read-only, a fresh profile; ends by itself within 20 s, exit 0 = passed
//
// Where things are: the program in <game>/mods/configs/local.armor_inspector/app/ (CFG/app); the game is four folders
// up and must hold version.xml; the pages are CFG's own. The browser profile, the window's place and the log are in
// %LOCALAPPDATA%\Bullba Hits\. The program holds no mod version: a mod build never rebuilds it (tools/build_shell.py),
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
    public string Error;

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
            else o.Error = "Unknown argument: " + a;
        }
        return o;
    }
    public string PageFile { get { return Page == "replays" ? "Replays.html" : "Viewer.html"; } }
    public string Name { get { return Page == "replays" ? "Bullba Replays" : "Bullba Hits"; } }
    public string AppId { get { return Page == "replays" ? "Bullba.Replays" : "Bullba.Hits"; } }
}

static class Program
{
    public static Options Opt;
    public static string Exe, Game, Pages, Home, LogPath;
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
            if (!first)
            {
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
    int folderAsks, permissionPrompts;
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
        Load += OnLoad;
        FormClosing += delegate { if (!test) Place.Save(this); };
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
        if (Inside(a.Uri) || a.Uri == "about:blank") return;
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
        else if (test && json.Contains("\"bullbaSelfTest\""))
        {
            Program.Log("page: " + json);
            if (json.Contains("\"bullbaSelfTest\":\"done\"")) End(SelfTest.Judge(json, folderAsks, permissionPrompts) ? 0 : 1);
        }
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
      setTimeout(function () { r.counts = n; r.panelsNow = document.querySelectorAll('.gf-ask').length; r.title = document.title; say({ bullbaSelfTest: 'done', result: r }); }, 3000);
    }, 500);
  });
})();";

    public static bool Judge(string json, int folderAsks, int prompts)
    {
        bool ok = json.Contains("\"read\":\"granted\"") && json.Contains("\"source\":\"shell\"")
            && json.Contains("\"picker\":0") && json.Contains("\"requestPermission\":0") && json.Contains("\"panel\":0")
            && json.Contains("\"panelsNow\":0") && prompts == 0 && folderAsks > 0;
        Program.Log("SELFTEST " + (ok ? "PASSED" : "FAILED") + ": folder asks of the page to the shell " + folderAsks +
            ", browser permission requests " + prompts);
        return ok;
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
