package com.pocketdeck.app;

import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.widget.Toast;
import java.io.*;
import java.net.HttpURLConnection;
import java.net.URL;
import org.json.JSONObject;

final class Updates {
    static final String SITE = "https://lumadeck-remote.stunningtapir128.chatgpt.site";
    private final MainActivity activity;
    private final SharedPreferences prefs;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable poll = () -> check(false);
    private boolean active, busy, manual;
    private AlertDialog dialog;
    private long nextCheck;

    Updates(MainActivity activity) {
        this.activity = activity;
        prefs = activity.getSharedPreferences("updates",0);
    }
    void resume() {
        active = true;
        handler.postDelayed(poll,Math.max(0,nextCheck - System.currentTimeMillis()));
    }
    void pause() {
        active = false;
        handler.removeCallbacks(poll);
    }
    private JSONObject fetch() throws Exception {
        HttpURLConnection request = (HttpURLConnection)new URL(SITE+"/updates.json").openConnection();
        request.setConnectTimeout(8000);
        request.setReadTimeout(8000);
        request.setUseCaches(false);
        request.setInstanceFollowRedirects(false);
        try {
            if(request.getResponseCode()!=200) throw new IOException();
            try(InputStream input=request.getInputStream()) {
                ByteArrayOutputStream data=new ByteArrayOutputStream();
                byte[] block=new byte[2048];
                int length;
                while((length=input.read(block))!=-1) {
                    if(data.size()+length>32768) throw new IOException();
                    data.write(block,0,length);
                }
                return new JSONObject(data.toString("UTF-8")).getJSONObject("android");
            }
        } finally { request.disconnect(); }
    }
    void check(boolean requested) {
        if (!active || (dialog!=null && dialog.isShowing())) return;
        manual |= requested;
        if (busy) return;
        busy = true;
        handler.removeCallbacks(poll);
        if (requested) toast("Checking for updates…");
        new Thread(() -> {
            try {
                JSONObject release=fetch();
                int code=release.getInt("versionCode");
                String name=release.getString("version");
                String notes=release.getString("notes");
                if(code<1 || !name.matches("[0-9]+[.][0-9]+[.][0-9]+") || notes.trim().isEmpty() || notes.length()>1000)
                    throw new IOException();
                int installed=activity.getPackageManager().getPackageInfo(activity.getPackageName(),0).versionCode;
                handler.post(() -> finish(code>installed ? code : 0,name,notes));
            } catch(Exception e) { handler.post(() -> finish(-1,"","")); }
        },"LumaDeck updates").start();
    }
    private void toast(String message) { Toast.makeText(activity,message,Toast.LENGTH_LONG).show(); }
    private void finish(int code,String version,String notes) {
        boolean requested=manual;
        manual=busy=false;
        if(!active || activity.isFinishing() || activity.isDestroyed()) return;
        long now=System.currentTimeMillis();
        long delay=code<0 ? 15*60000L : 6*3600000L;
        nextCheck=now+delay;
        handler.postDelayed(poll,delay);
        if(code<=0) {
            if(requested) toast(code<0 ? "Could not check for updates. Try again online." : "You have the latest Android release.");
            return;
        }
        String key="remind-"+code;
        if(!requested && prefs.getLong(key,0)>now) return;
        prefs.edit().putLong(key,now+86400000L).apply();
        dialog=new AlertDialog.Builder(activity)
            .setTitle("LumaDeck "+version+" is available")
            .setMessage(notes+"\n\nDownload the APK and open it to update your existing app.")
            .setNegativeButton("Remind me tomorrow",null)
            .setPositiveButton("Download",(d,which)->{
                try { activity.startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(SITE+"/downloads/LumaDeck.apk"))); }
                catch(android.content.ActivityNotFoundException ex) { toast("Open "+SITE+" in a browser."); }
            }).show();
    }
}
