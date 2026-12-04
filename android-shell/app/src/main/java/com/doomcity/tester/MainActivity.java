package com.doomcity.tester;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.DownloadManager;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import java.io.File;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceResponse;
import androidx.webkit.WebViewAssetLoader;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

// Приложение игры. Два варианта сборки:
//   BUNDLED (0.19) — все файлы игры внутри APK (assets/game), открываются как https://appassets.androidplatform.net/assets/game/
//                    через WebViewAssetLoader; игра запускается без сайта, новая версия — новым APK;
//   иначе           — оболочка 0.14.8: открывает версию игры для тестировщиков с сайта (GAME_URL).
// Сохранения — localStorage WebView на телефоне. Нет сети (вариант с сайтом) — assets/offline.html с кнопкой «Повторить».
public class MainActivity extends Activity {
    private WebView web;
    private static final String ASSETS_HOST = "appassets.androidplatform.net";
    private final String home = BuildConfig.BUNDLED ? "https://" + ASSETS_HOST + "/assets/game/index.html" : BuildConfig.GAME_URL;
    private WebViewAssetLoader assets;
    // 0.19: обновление APK из игры — скачивание через DownloadManager и установка системным установщиком
    private static final String UPDATE_FILE = "DoomCity-update.apk";
    private static final String UPDATE_PREFIX = "https://github.com/Shito995/DoomCity-2.5D/releases/download/";
    private long downloadId = -1;
    private boolean installAfterPermission = false;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        web = new WebView(this);
        web.setBackgroundColor(0xFF000000);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);           // сохранения игры (localStorage)
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setSupportZoom(false);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.addJavascriptInterface(new Bridge(), "DoomCityApp");
        assets = new WebViewAssetLoader.Builder().setDomain(ASSETS_HOST).addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this)).build();
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                return assets.shouldInterceptRequest(r.getUrl());   // файлы игры из APK; всё остальное (сервер, GitHub) — из сети
            }
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl(), h = Uri.parse(home);
                return !(h.getHost().equals(u.getHost()) || "file".equals(u.getScheme()));   // чужие сайты не открываем
            }
            @Override
            public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame()) v.loadUrl("file:///android_asset/offline.html");
            }
        });
        setContentView(web);
        immersive();
        if (state != null) web.restoreState(state); else open();
    }

    private void open() {
        if (BuildConfig.BUNDLED) { web.loadUrl(home + "?app=1"); return; }
        // метка времени — свежая страница игры при каждом запуске (картинки и скрипты берутся из кэша)
        web.loadUrl(home + (home.contains("?") ? "&" : "?") + "app=1&t=" + System.currentTimeMillis());
    }

    private void immersive() {
        web.setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN
            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
    }

    @Override public void onWindowFocusChanged(boolean f) { super.onWindowFocusChanged(f); if (f) immersive(); }
    @Override protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); web.saveState(out); }
    @Override protected void onPause() { super.onPause(); web.onPause(); }
    @Override protected void onResume() {
        super.onResume(); web.onResume();
        // вернулись из настроек «Установка неизвестных приложений» — продолжаем установку
        if (installAfterPermission) { installAfterPermission = false; install(); }
    }

    private File updateFile() { return new File(getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), UPDATE_FILE); }

    // "ok" — установщик открыт; "perm" — открыты настройки разрешения; "nofile" — файла нет
    private String install() {
        File f = updateFile();
        if (!f.exists()) return "nofile";
        if (Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
            installAfterPermission = true;
            startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName())));
            return "perm";
        }
        Uri u = FileProvider.getUriForFile(this, getPackageName() + ".update", f);
        Intent i = new Intent(Intent.ACTION_VIEW).setDataAndType(u, "application/vnd.android.package-archive")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        startActivity(i);
        return "ok";
    }

    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() {
        if (web.getUrl() != null && web.getUrl().startsWith("file:")) { finish(); return; }
        // «Назад» в игре: закрыть окно игры, если оно открыто; иначе свернуть приложение
        web.evaluateJavascript("(function(){var b=document.querySelector('#charScreen:not([hidden]) [data-close],#itemCard[style*=flex] .icclose,#modal[style*=flex] [data-act=close]');if(b){b.click();return 1}return 0})()",
            r -> { if (!"1".equals(r)) moveTaskToBack(true); });
    }

    final class Bridge {
        @JavascriptInterface public void retry() { runOnUiThread(MainActivity.this::open); }
        // версия этого APK: номер сборки сравнивается с последним выпуском на GitHub
        @JavascriptInterface public int versionCode() { return BuildConfig.VERSION_CODE; }
        @JavascriptInterface public String versionName() { return BuildConfig.VERSION_NAME; }
        @JavascriptInterface public String channel() { return BuildConfig.CHANNEL; }
        // скачать новый APK (только файлы выпусков игры на GitHub)
        @JavascriptInterface public boolean download(String url) {
            if (url == null || !url.startsWith(UPDATE_PREFIX) || !url.endsWith(".apk")) return false;
            File f = updateFile();
            if (f.exists()) f.delete();
            DownloadManager dm = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
            DownloadManager.Request r = new DownloadManager.Request(Uri.parse(url))
                .setTitle("Город без надежд — обновление")
                .setMimeType("application/vnd.android.package-archive")
                .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE)
                .setDestinationInExternalFilesDir(MainActivity.this, Environment.DIRECTORY_DOWNLOADS, UPDATE_FILE);
            downloadId = dm.enqueue(r);
            return true;
        }
        // ход скачивания: 0..100 — проценты, 101 — готово, -1 — ошибка или не начато
        @JavascriptInterface public int progress() {
            if (downloadId < 0) return -1;
            DownloadManager dm = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
            try (Cursor c = dm.query(new DownloadManager.Query().setFilterById(downloadId))) {
                if (c == null || !c.moveToFirst()) return -1;
                int st = c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));
                if (st == DownloadManager.STATUS_SUCCESSFUL) return 101;
                if (st == DownloadManager.STATUS_FAILED) return -1;
                long done = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR));
                long all = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES));
                return all > 0 ? (int) Math.min(100, done * 100 / all) : 0;
            }
        }
        @JavascriptInterface public String install() {
            final String[] res = { "ok" };
            java.util.concurrent.CountDownLatch l = new java.util.concurrent.CountDownLatch(1);
            runOnUiThread(() -> { res[0] = MainActivity.this.install(); l.countDown(); });
            try { l.await(); } catch (InterruptedException e) { return "error"; }
            return res[0];
        }
    }
}
