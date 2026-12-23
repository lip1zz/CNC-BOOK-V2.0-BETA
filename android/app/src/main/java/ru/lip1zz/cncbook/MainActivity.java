package ru.lip1zz.cncbook;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.view.View;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import androidx.webkit.WebViewAssetLoader;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MainActivity extends Activity {
    // Тот же источник обновлений, что и у Windows-приложения.
    private static final String UPDATE_BASE = "https://lip1zz.github.io/CNC-BOOK-V2.0-BETA/";
    private static final String PREFS = "cnc-book-update";
    private static final String KEY_VERSION = "site_version";
    private static final int MAX_FILE_SIZE = 5 * 1024 * 1024;
    private static final String[] SITE_FILES = {
        "index.html", "app.js", "data.js", "styles.css", "manifest.json", "sw.js",
        "icon.svg", "apple-touch-icon.png", "icon-192.png", "icon-512.png", "icon-512-maskable.png"
    };

    private WebView webView;
    private WebViewAssetLoader assetLoader;
    private ExecutorService executor;

    @Override
    public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
        executor = Executors.newSingleThreadExecutor();

        File updateDir = updateDir();
        updateDir.mkdirs();

        assetLoader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .addPathHandler("/update/", new WebViewAssetLoader.InternalStoragePathHandler(this, updateDir))
                .build();

        webView = new WebView(this);
        setContentView(webView);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setMediaPlaybackRequiresUserGesture(true);
        webView.setWebChromeClient(new WebChromeClient());
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(
                    WebView view, WebResourceRequest request) {
                return assetLoader.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                view.evaluateJavascript("(function(){var s=document.createElement('style');s.textContent='#installBtn,#iosHelp{display:none!important}';document.head.appendChild(s);})();", null);
            }
        });

        loadSite();
        checkForUpdates();
    }

    private File updateDir() {
        return new File(getFilesDir(), "site-update");
    }

    private boolean updateReady() {
        File dir = updateDir();
        return new File(dir, ".complete").isFile()
                && new File(dir, "index.html").isFile()
                && new File(dir, "app.js").isFile();
    }

    private void loadSite() {
        String path = updateReady() ? "/update/index.html" : "/assets/site/index.html";
        webView.loadUrl("https://appassets.androidplatform.net" + path);
    }

    private String installedVersion() {
        try {
            return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
        } catch (Exception e) {
            return "0";
        }
    }

    private SharedPreferences prefs() {
        return getSharedPreferences(PREFS, MODE_PRIVATE);
    }

    private String localVersion() {
        if (updateReady()) {
            String saved = prefs().getString(KEY_VERSION, "");
            if (saved != null && saved.length() > 0) return saved;
        }
        return installedVersion();
    }

    private void checkForUpdates() {
        executor.execute(() -> {
            try {
                JSONObject info = new JSONObject(fetchText(UPDATE_BASE + "version.json?ts=" + System.currentTimeMillis()));
                final String remote = info.optString("version", "");
                if (compareVersions(remote, localVersion()) <= 0) return;
                final String notes = info.optString("notes", "");
                runOnUiThread(() -> askToUpdate(remote, notes));
            } catch (Exception ignored) {
                // Нет сети или репозиторий недоступен: работаем со встроенной версией.
            }
        });
    }

    private void askToUpdate(final String version, String notes) {
        if (isFinishing() || isDestroyed()) return;
        new AlertDialog.Builder(this)
                .setTitle("Доступно обновление " + version)
                .setMessage((notes.isEmpty() ? "" : notes + "\n\n") + "Обновление загрузится из репозитория CNC-BOOK.")
                .setPositiveButton("Обновить", (dialog, which) -> downloadUpdate(version))
                .setNegativeButton("Позже", null)
                .show();
    }

    private void downloadUpdate(final String version) {
        Toast.makeText(this, "Загрузка обновления…", Toast.LENGTH_SHORT).show();
        executor.execute(() -> {
            File tmp = new File(getFilesDir(), "site-update-tmp");
            try {
                deleteRecursively(tmp);
                if (!tmp.mkdirs()) throw new Exception("Не удалось создать временную папку");
                long ts = System.currentTimeMillis();
                for (String name : SITE_FILES) {
                    byte[] data = fetchBytes(UPDATE_BASE + name + "?ts=" + ts);
                    if (data.length == 0) throw new Exception("Пустой файл: " + name);
                    writeFile(new File(tmp, name), data);
                }
                String index = new String(readAll(new File(tmp, "index.html")), "UTF-8");
                if (!index.contains("<html") || !index.contains("app.js")) throw new Exception("index.html повреждён");
                writeFile(new File(tmp, ".complete"), ("{\"version\":\"" + version + "\"}").getBytes("UTF-8"));

                File dest = updateDir();
                File backup = new File(getFilesDir(), "site-update-bak");
                deleteRecursively(backup);
                if (dest.exists() && !dest.renameTo(backup)) throw new Exception("Не удалось заменить обновление");
                if (!tmp.renameTo(dest)) {
                    if (backup.exists()) backup.renameTo(dest);
                    throw new Exception("Не удалось установить обновление");
                }
                deleteRecursively(backup);
                prefs().edit().putString(KEY_VERSION, version).apply();
                runOnUiThread(() -> {
                    Toast.makeText(this, "CNC-BOOK обновлён до версии " + version, Toast.LENGTH_LONG).show();
                    loadSite();
                });
            } catch (Exception e) {
                deleteRecursively(tmp);
                final String message = String.valueOf(e.getMessage());
                runOnUiThread(() -> Toast.makeText(this, "Не удалось обновить: " + message, Toast.LENGTH_LONG).show());
            }
        });
    }

    private static byte[] fetchBytes(String url) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) new URL(url).openConnection();
        conn.setConnectTimeout(15000);
        conn.setReadTimeout(20000);
        conn.setInstanceFollowRedirects(true);
        conn.setRequestProperty("User-Agent", "CNC-BOOK-updater");
        try {
            int code = conn.getResponseCode();
            if (code != 200) throw new Exception("HTTP " + code + ": " + url);
            InputStream in = conn.getInputStream();
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[8192];
            int read;
            while ((read = in.read(buffer)) > 0) {
                out.write(buffer, 0, read);
                if (out.size() > MAX_FILE_SIZE) throw new Exception("Файл слишком большой: " + url);
            }
            in.close();
            return out.toByteArray();
        } finally {
            conn.disconnect();
        }
    }

    private static String fetchText(String url) throws Exception {
        return new String(fetchBytes(url), "UTF-8");
    }

    private static void writeFile(File file, byte[] data) throws Exception {
        FileOutputStream out = new FileOutputStream(file);
        try {
            out.write(data);
        } finally {
            out.close();
        }
    }

    private static byte[] readAll(File file) throws Exception {
        java.io.FileInputStream in = new java.io.FileInputStream(file);
        try {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[8192];
            int read;
            while ((read = in.read(buffer)) > 0) out.write(buffer, 0, read);
            return out.toByteArray();
        } finally {
            in.close();
        }
    }

    private static void deleteRecursively(File file) {
        if (file == null || !file.exists()) return;
        File[] children = file.listFiles();
        if (children != null) {
            for (File child : children) deleteRecursively(child);
        }
        file.delete();
    }

    private static int compareVersions(String a, String b) {
        String[] pa = String.valueOf(a == null ? "" : a).replaceAll("^v", "").split("[.-]");
        String[] pb = String.valueOf(b == null ? "" : b).replaceAll("^v", "").split("[.-]");
        int length = Math.max(pa.length, pb.length);
        for (int i = 0; i < length; i++) {
            int x = i < pa.length ? parseIntSafe(pa[i]) : 0;
            int y = i < pb.length ? parseIntSafe(pb[i]) : 0;
            if (x != y) return x > y ? 1 : -1;
        }
        return 0;
    }

    private static int parseIntSafe(String value) {
        try {
            return Integer.parseInt(value.trim());
        } catch (Exception e) {
            return 0;
        }
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) webView.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        if (executor != null) executor.shutdownNow();
        super.onDestroy();
    }
}
