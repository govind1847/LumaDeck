using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using Microsoft.Win32;
using System.Windows.Forms;
[assembly: AssemblyTitle("LumaDeck")]
[assembly: AssemblyProduct("LumaDeck")]
[assembly: AssemblyVersion("0.3.0.0")]



partial class PocketDeck : Form {
    const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
    readonly NotifyIcon tray = new NotifyIcon();
    readonly Label status = new Label(), address = new Label(), code = new Label();
    readonly Button copy = new Button();
    Process host;
    bool quitting;
    string failure = "Could not start LumaDeck. Check that the runtime can start.";

    [STAThread] static void Main(string[] args) {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        using (var signal = new System.Threading.EventWaitHandle(false, System.Threading.EventResetMode.AutoReset,
            @"Local\PocketDeckWindow", out created)) {
            if (!created) { signal.Set(); return; }
            var window = new PocketDeck();
            var timer = new Timer { Interval = 400 };
            timer.Tick += delegate { if (signal.WaitOne(0)) window.Restore(); };
            timer.Start();
            window.Shown += delegate {
                if (args.Length > 0 && args[0] == "--tray") window.Hide();
                window.StartHost();
            };
            Application.Run(window);
        }
    }
    static bool created;
    void Restore() { Show(); WindowState = FormWindowState.Normal; Activate(); }
    void Row(Label label, string text, int y, float size) {
        label.SetBounds(26,y,478,32);
        label.Text = text;
        label.Font = new Font("Segoe UI",size);
        Controls.Add(label);
    }
    PocketDeck() {
        Text = "LumaDeck";
        AutoScaleMode = AutoScaleMode.None;
        ClientSize = new Size(530,380);
        StartPosition = FormStartPosition.CenterScreen;
        FormBorderStyle = FormBorderStyle.FixedSingle;
        MaximizeBox = false;
        BackColor = Color.FromArgb(19,24,34);
        ForeColor = Color.WhiteSmoke;
        Font = new Font("Segoe UI",10);
        Row(status,"Starting LumaDeck...",20,15);
        status.ForeColor = Color.Aquamarine;
        Row(new Label(),"1   Open LumaDeck on your phone using the same Wi-Fi",67,11);
        Row(address,"Waiting for desktop...",97,12);
        Row(new Label(),"2   Enter this one-use code to pair (valid for 5 minutes)",147,11);
        Row(code,"",181,11);
        code.Font = new Font("Consolas",13);
        copy.SetBounds(26,224,118,35);
        copy.Text = "Copy code";
        copy.Enabled = false;
        copy.ForeColor = Color.Black;
        copy.BackColor = Color.Aquamarine;
        copy.Click += delegate {
            try { Clipboard.SetText(code.Text); }
            catch { MessageBox.Show("Clipboard busy. Please try again."); }
        };
        Controls.Add(copy);
        var login = new CheckBox { Text = "Start when I sign in", AutoSize = true, Left = 170, Top = 229 };
        using (var key = Registry.CurrentUser.OpenSubKey(RunKey))
            login.Checked = key != null && key.GetValue("PocketDeck") != null;
        login.Click += delegate {
            try {
                using (var key = Registry.CurrentUser.CreateSubKey(RunKey)) {
                    if (login.Checked) key.SetValue("PocketDeck", "\"" + Application.ExecutablePath + "\" --tray");
                    else key.DeleteValue("PocketDeck",false);
                }
            } catch { login.Checked = !login.Checked; MessageBox.Show("Unable to change startup settings."); }
        };
        Controls.Add(login);
        var exit = new Button { Text = "Quit", Left = 413, Top = 224, Width = 88, Height = 35, ForeColor = Color.Black, BackColor = Color.White };
        exit.Click += delegate { Quit(); };
        Controls.Add(exit);
        Row(new Label(),"Closing this window keeps LumaDeck running in the system tray.",294,10);
        tray.Icon = Icon = System.Drawing.Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        tray.Text = "LumaDeck";
        tray.ContextMenu = new ContextMenu();
        tray.ContextMenu.MenuItems.Add("Open LumaDeck", delegate { Restore(); });
        tray.ContextMenu.MenuItems.Add("Quit", delegate { Quit(); });
        tray.DoubleClick += delegate { Restore(); };
        tray.Visible = true;
        InitUpdates();
    }
    void Quit() { quitting = true; Close(); }
    static string Runtime() {
        var assembly = Assembly.GetExecutingAssembly();
        var root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "LumaDeck", assembly.ManifestModule.ModuleVersionId.ToString());
        if (!File.Exists(Path.Combine(root,"ready"))) {
            Directory.CreateDirectory(root);
            using (var data = assembly.GetManifestResourceStream("LumaDeck.zip"))
            using (var archive = new ZipArchive(data, ZipArchiveMode.Read)) {
                foreach (var entry in archive.Entries) {
                    var target = Path.Combine(root, entry.FullName);
                    Directory.CreateDirectory(Path.GetDirectoryName(target));
                    entry.ExtractToFile(target, true);
                }
            }
            File.WriteAllText(Path.Combine(root,"ready"),"0.3");
        }
        return Path.Combine(root,"desktop");
    }
    void StartHost() {
        string dir;
        try { dir = Runtime(); }
        catch (Exception ex) { MessageBox.Show(ex.Message,"LumaDeck setup"); Quit(); return; }
        var info = new ProcessStartInfo(Path.Combine(dir,"node.exe"),"server.js") {
            WorkingDirectory = dir, UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardOutput = true, RedirectStandardError = true
        };
        info.EnvironmentVariables["LUMADECK_LAUNCHER"] = "1";
        host = new Process { StartInfo = info, EnableRaisingEvents = true, SynchronizingObject = this };
        host.OutputDataReceived += delegate(object sender, DataReceivedEventArgs e) {
            if (e.Data == null || quitting) return;
            BeginInvoke(new Action(delegate {
            if (e.Data.StartsWith("One-use pairing code")) {
                code.Text = e.Data.Substring(e.Data.IndexOf(": ") + 2);
                copy.Enabled = true;
            }
            if (e.Data.StartsWith("  Type this IP in the ") && e.Data.Contains(" phone app: ")) {
                address.Text = "PC address     " + e.Data.Substring(e.Data.IndexOf(": ") + 2);
                status.Text = "LumaDeck is running";
            }
            }));
        };
        host.ErrorDataReceived += delegate(object sender, DataReceivedEventArgs e) {
            if (e.Data != null && e.Data.Contains("EADDRINUSE"))
                failure = "Port already in use. Close the old desktop server and reopen LumaDeck.";
        };
        host.Exited += delegate {
            if (!quitting) {
                host.WaitForExit();
                MessageBox.Show(failure,"LumaDeck");
                Quit();
            }
        };
        try { host.Start(); host.BeginOutputReadLine(); host.BeginErrorReadLine(); }
        catch (Exception ex) { MessageBox.Show(failure + Environment.NewLine + ex.Message); Quit(); }
    }
    protected override void OnFormClosing(FormClosingEventArgs e) {
        if (!quitting && e.CloseReason == CloseReason.UserClosing) { e.Cancel = true; Hide(); return; }
        quitting = true;
        updates.Dispose();
        tray.Dispose();
        try { if (host != null && !host.HasExited) host.Kill(); } catch (InvalidOperationException) {}
        base.OnFormClosing(e);
    }
}

