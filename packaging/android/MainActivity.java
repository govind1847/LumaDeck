package com.pocketdeck.app;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.net.Uri;
import android.os.Bundle;
import android.view.*;
import android.webkit.*;
import android.widget.FrameLayout;
import java.io.*;

public class MainActivity extends Activity {
    private WebView web;
    private Updates updates;
    @Override protected void onResume() { super.onResume(); updates.resume(); }
    @Override protected void onPause() { updates.pause(); super.onPause(); }
    private ValueCallback<Uri[]> picker;
    private boolean clockMode;
    private static final String ORIGIN = "http://localhost/";
    private WebResourceResponse resource(Uri uri) {
        String file = uri.getPath();
        if (file == null || !uri.toString().startsWith(ORIGIN) || file.contains("..") ||
            !(file.equals("/index.html") || file.startsWith("/assets/")))
            return new WebResourceResponse("text/plain","utf-8",null);
        String type = file.endsWith(".js") ? "application/javascript" : file.endsWith(".css") ? "text/css" :
            file.endsWith(".woff2") ? "font/woff2" : file.endsWith(".woff") ? "font/woff" : "text/html";
        try {
            return new WebResourceResponse(type, type.startsWith("font/") ? null : "utf-8",
                getAssets().open(file.substring(1)));
        } catch (IOException e) { return new WebResourceResponse("text/plain","utf-8",null); }
    }
    public final class Device {
        @JavascriptInterface public void clock(final boolean enabled) {
            runOnUiThread(() -> {
                clockMode = enabled;
                web.setKeepScreenOn(enabled);
                setRequestedOrientation(enabled ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE :
                    ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
                web.setSystemUiVisibility(enabled ? View.SYSTEM_UI_FLAG_FULLSCREEN |
                    View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY : View.SYSTEM_UI_FLAG_VISIBLE);
            });
        }
        @JavascriptInterface public void checkUpdates() {
            runOnUiThread(() -> updates.check(true));
        }
        @JavascriptInterface public void tap() {
            runOnUiThread(() -> web.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP));
        }
    }
    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        updates = new Updates(this);
        web = new WebView(this);
        FrameLayout frame = new FrameLayout(this);
        frame.setFitsSystemWindows(true);
        frame.setBackgroundColor(0xff060608);
        frame.addView(web);
        setContentView(frame);
        web.setBackgroundColor(0xff060608);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        web.addJavascriptInterface(new Device(),"LumaDevice");
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest req) { return true; }
            @Override public WebResourceResponse shouldInterceptRequest(WebView w, WebResourceRequest req) {
                return resource(req.getUrl());
            }
        });
        web.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView w, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (picker != null) picker.onReceiveValue(null);
                picker = callback;
                Intent choose = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*");
                try { startActivityForResult(choose,7); }
                catch (android.content.ActivityNotFoundException ex) { picker = null; callback.onReceiveValue(null); }
                return true;
            }
        });
        web.loadUrl(ORIGIN+"index.html");
    }
    @Override protected void onActivityResult(int request,int result,Intent data) {
        super.onActivityResult(request,result,data);
        if (request == 7 && picker != null) {
            Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
            picker.onReceiveValue(uri != null && "content".equals(uri.getScheme()) ? new Uri[]{uri} : null);
            picker = null;
        }
    }
    @Override public void onBackPressed() {
        if (clockMode) web.evaluateJavascript("document.querySelector('.clock-dismiss')?.click()",null);
        else moveTaskToBack(true);
    }
    @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }
}
