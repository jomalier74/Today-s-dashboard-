package com.jomalier.today;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.provider.AlarmClock;
import android.provider.CalendarContract;
import android.speech.RecognizerIntent;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import androidx.webkit.WebViewAssetLoader;

import java.util.ArrayList;
import java.util.Locale;

/** Hosts the Today web app from the APK's assets, with native alarms and voice input. */
public class MainActivity extends Activity {
    private static final int REQ_SPEECH = 41;
    private static final int REQ_FILE = 42;
    private ValueCallback<Uri[]> fileCb;
    private static final String HOME = "https://appassets.androidplatform.net/assets/www/index.html#today";
    private WebView web;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setStatusBarColor(Color.parseColor("#172554"));

        final WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setTextZoom(100);

        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return loader.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                if ("appassets.androidplatform.net".equals(u.getHost())) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) { }
                return true;
            }
        });
        // File picker for importing flashcards (.csv / .txt)
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (fileCb != null) fileCb.onReceiveValue(null);
                fileCb = cb;
                Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*");
                i.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"text/csv", "text/plain", "text/comma-separated-values", "text/tab-separated-values", "application/vnd.ms-excel", "application/octet-stream"});
                try { startActivityForResult(Intent.createChooser(i, "Choose flashcards file"), REQ_FILE); }
                catch (Exception e) { fileCb = null; return false; }
                return true;
            }
        });
        web.addJavascriptInterface(new Bridge(), "Android");
        setContentView(web);

        if (savedInstanceState != null) web.restoreState(savedInstanceState);
        else web.loadUrl(HOME);
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("(function(){var o=document.querySelector('.overlay');if(o){o.parentNode.innerHTML='';return 'closed';}if(location.hash&&location.hash!=='#today'){location.hash='#today';return 'home';}return 'exit';})()",
                value -> { if (value != null && value.contains("exit")) MainActivity.super.onBackPressed(); });
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_FILE) {
            if (fileCb != null) {
                Uri u = (resultCode == RESULT_OK && data != null) ? data.getData() : null;
                fileCb.onReceiveValue(u != null ? new Uri[]{u} : null);
                fileCb = null;
            }
            return;
        }
        if (requestCode != REQ_SPEECH) return;
        String text = "";
        if (resultCode == RESULT_OK && data != null) {
            ArrayList<String> r = data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
            if (r != null && !r.isEmpty()) text = r.get(0);
        }
        String js = "window.__speech && window.__speech(" + org.json.JSONObject.quote(text) + ")";
        web.evaluateJavascript(js, null);
    }

    private class Bridge {
        @JavascriptInterface
        public void listen() {
            runOnUiThread(() -> {
                Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
                i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault().toLanguageTag());
                i.putExtra(RecognizerIntent.EXTRA_PROMPT, "Say it");
                try {
                    startActivityForResult(i, REQ_SPEECH);
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this, "Use the mic on the keyboard instead", Toast.LENGTH_SHORT).show();
                    web.evaluateJavascript("window.__speech && window.__speech('')", null);
                }
            });
        }

        /** days: comma list of 1=Sun..7=Sat (java.util.Calendar). Creates a repeating alarm in the Clock app. */
        @JavascriptInterface
        public boolean setAlarm(int hour, int minute, String message, String days) {
            Intent i = new Intent(AlarmClock.ACTION_SET_ALARM);
            i.putExtra(AlarmClock.EXTRA_HOUR, hour);
            i.putExtra(AlarmClock.EXTRA_MINUTES, minute);
            i.putExtra(AlarmClock.EXTRA_MESSAGE, message);
            i.putExtra(AlarmClock.EXTRA_SKIP_UI, true);
            ArrayList<Integer> d = new ArrayList<>();
            for (String p : days.split(",")) { try { d.add(Integer.parseInt(p.trim())); } catch (Exception ignored) { } }
            if (!d.isEmpty()) i.putExtra(AlarmClock.EXTRA_DAYS, d);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            try { startActivity(i); return true; } catch (Exception e) { return false; }
        }

        /** Opens the phone's calendar app with the event filled in, so it can send real reminders. */
        @JavascriptInterface
        public boolean addEvent(String title, double startMs, double endMs, boolean allDay) {
            Intent i = new Intent(Intent.ACTION_INSERT)
                    .setData(CalendarContract.Events.CONTENT_URI)
                    .putExtra(CalendarContract.Events.TITLE, title)
                    .putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, (long) startMs)
                    .putExtra(CalendarContract.EXTRA_EVENT_END_TIME, (long) endMs)
                    .putExtra(CalendarContract.EXTRA_EVENT_ALL_DAY, allDay);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            try { startActivity(i); return true; } catch (Exception e) { return false; }
        }

        @JavascriptInterface
        public boolean isApp() { return true; }
    }
}
