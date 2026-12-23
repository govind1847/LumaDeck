using System;
using System.Net;
using System.Net.Http;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using System.Diagnostics;
using Microsoft.Win32;

partial class PocketDeck {
    const string UpdateSite = "https://lumadeck-remote.stunningtapir128.chatgpt.site";
    const string Preferences = @"HKEY_CURRENT_USER\Software\LumaDeck";
    static readonly HttpClient Client = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false }) {
        Timeout = TimeSpan.FromSeconds(12), MaxResponseContentBufferSize = 32768
    };
    static readonly Version Installed = typeof(PocketDeck).Assembly.GetName().Version;
    readonly Timer updates = new Timer { Interval = 6 * 60 * 60 * 1000 };
    readonly Button check = new Button();
    bool checking;
    string available;

    void InitUpdates() {
        ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
        check.SetBounds(26, 325, 478, 38);
        check.BackColor = System.Drawing.Color.FromArgb(38,48,63);
        check.FlatStyle = FlatStyle.Flat;
        check.FlatAppearance.BorderSize = 0;
        check.Click += delegate { CheckVersion(true); };
        Controls.Add(check);
        UpdateLabel();
        tray.ContextMenu.MenuItems.Add(1, new MenuItem("Check for updates", delegate { CheckVersion(true); }));
        tray.BalloonTipClicked += delegate { Restore(); CheckVersion(true); };
        updates.Tick += delegate { CheckVersion(false); };
        Shown += delegate { updates.Start(); CheckVersion(false); };
    }
    void UpdateLabel() {
        check.Text = checking ? "Checking for updates..." : available == null
            ? "LumaDeck " + Installed.ToString(3) + "    |    Check for updates"
            : "LumaDeck " + available + " available    |    View update";
    }
    public class Release { public string version { get; set; } public string notes { get; set; } }
    public class Feed { public Release windows { get; set; } }
    internal static Release ParseRelease(string json) {
        var entry = new JavaScriptSerializer().Deserialize<Feed>(json).windows;
        Version version;
        if (entry == null || !Version.TryParse(entry.version,out version) ||
            version.Build < 0 || version.Revision >= 0 || version.ToString() != entry.version ||
            String.IsNullOrWhiteSpace(entry.notes) || entry.notes.Length > 1000)
            throw new FormatException();
        return version > Installed ? entry : null;
    }
    async void CheckVersion(bool manual) {
        if (checking || quitting) return;
        checking = true;
        UpdateLabel();
        Release entry;
        try {
            entry = ParseRelease(await Client.GetStringAsync(UpdateSite + "/updates.json?t=" + DateTime.UtcNow.Ticks));
        } catch {
            if (manual && !quitting) MessageBox.Show(this,"Could not check for updates. Check your internet connection and try again.","LumaDeck");
            return;
        } finally {
            checking = false;
            if (!quitting) UpdateLabel();
        }
        if (quitting || IsDisposed) return;
        available = entry == null ? null : entry.version;
        UpdateLabel();
        if (entry == null) {
            if (manual) MessageBox.Show(this,"You have the latest Windows release, " + Installed.ToString(3) + ".","LumaDeck");
            return;
        }
        string name = "Remind-" + entry.version;
        try {
            if (!manual && Convert.ToInt64(Registry.GetValue(Preferences,name,0)) > DateTime.UtcNow.Ticks) return;
            Registry.SetValue(Preferences,name,DateTime.UtcNow.AddDays(1).Ticks,RegistryValueKind.QWord);
        } catch { /* Checking remains available with read-only preferences. */ }
        string title = "LumaDeck " + available + " is available";
        if (!manual && (!Visible || WindowState == FormWindowState.Minimized)) {
            tray.ShowBalloonTip(12000,title,"Click for release notes and download options.",ToolTipIcon.Info);
            return;
        }
        if (MessageBox.Show(this,entry.notes + "\n\nDownload the Windows update? Quit LumaDeck before replacing the old EXE. Choose No for a reminder tomorrow.",
            title,MessageBoxButtons.YesNo,MessageBoxIcon.Information) == DialogResult.Yes) {
            try { Process.Start(new ProcessStartInfo(UpdateSite + "/#download") { UseShellExecute = true }); }
            catch { MessageBox.Show(this,"Visit " + UpdateSite + "/#download in your browser.","LumaDeck"); }
        }
    }
}

