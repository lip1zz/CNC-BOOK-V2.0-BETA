package ru.lip1zz.cncbook;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.util.Log;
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
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

public class MainActivity extends Activity {
    private static final String TAG = "CNC-BOOK";
    // Основной источник обновлений и резервные зеркала на случай недоступности GitHub Pages.
    private static final String[] UPDATE_BASES = {
        "https://lip1zz.github.io/CNC-BOOK-V2.0-BETA/",
        "https://raw.githubusercontent.com/lip1zz/CNC-BOOK-V2.0-BETA/main/",
        "https://cdn.jsdelivr.net/gh/lip1zz/CNC-BOOK-V2.0-BETA@main/"
    };
    private static final String[] UPDATE_HOSTS = {
        "lip1zz.github.io", "raw.githubusercontent.com", "cdn.jsdelivr.net"
    };
    private static final long CHECK_INTERVAL_MS = 10 * 60 * 1000;
    private static final String PREFS = "cnc-book-update";
    private static final String KEY_VERSION = "site_version";
    private static final int MAX_FILE_SIZE = 5 * 1024 * 1024;
    private static final String[] SITE_FILES = {
        "index.html", "app.js", "data.js", "calc.js", "styles.css", "manifest.json", "sw.js",
        "icon.svg", "apple-touch-icon.png", "icon-192.png", "icon-512.png", "icon-512-maskable.png"
    };

    // Защита от двух параллельных загрузок (двойной старт, пересоздание Activity).
    private static final AtomicBoolean DOWNLOADING = new AtomicBoolean(false);
    private static final AtomicBoolean CHECKING = new AtomicBoolean(false);

    private WebView webView;
    private WebViewAssetLoader assetLoader;
    private ExecutorService executor;
    private long lastCheckMs = 0;

    @Override
    public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
        executor = Executors.newSingleThreadExecutor();

        File updateRoot = updateRoot();
        updateRoot.mkdirs();

        assetLoader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .addPathHandler("/update/", new WebViewAssetLoader.InternalStoragePathHandler(this, updateRoot))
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
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (System.currentTimeMillis() - lastCheckMs > CHECK_INTERVAL_MS) checkForUpdates();
    }

    private File updateRoot() {
        return new File(getFilesDir(), "site-update");
    }

    private File versionDir(String version) {
        return new File(updateRoot(), version);
    }

    private boolean isVersionReady(String version) {
        if (version == null || version.length() == 0) return false;
        File dir = versionDir(version);
        if (!new File(dir, ".complete").isFile()) return false;
        for (String name : SITE_FILES) {
            if (!new File(dir, name).isFile()) return false;
        }
        return true;
    }

    private String activeVersion() {
        String saved = prefs().getString(KEY_VERSION, "");
        // Обновлённый сайт используем, только если он новее установленного приложения.
        if (isVersionReady(saved) && compareVersions(saved, installedVersion()) > 0) return saved;
        return null;
    }

    private void loadSite() {
        if (webView == null) return;
        // Каждая версия обновления лежит в своей папке: отдельный scope Service Worker,
        // поэтому новые файлы не подменяются старым кэшем.
        String version = activeVersion();
        String path = version != null ? "/update/" + version + "/index.html" : "/assets/site/index.html";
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
        String installed = installedVersion();
        String saved = prefs().getString(KEY_VERSION, "");
        if (saved != null && saved.length() > 0 && compareVersions(saved, installed) > 0) return saved;
        return installed;
    }

    private void checkForUpdates() {
        lastCheckMs = System.currentTimeMillis();
        if (!CHECKING.compareAndSet(false, true)) return;
        executor.execute(() -> {
            try {
                JSONObject info = new JSONObject(fetchTextWithFallback("version.json?ts=" + System.currentTimeMillis()));
                final String remote = info.optString("version", "");
                if (compareVersions(remote, localVersion()) <= 0) return;
                final String notes = info.optString("notes", "");
                runOnUiThread(() -> askToUpdate(remote, notes));
            } catch (Exception e) {
                // Нет сети или все источники недоступны: работаем со встроенной версией.
                Log.w(TAG, "Проверка обновлений не удалась: " + e);
                runOnUiThread(() -> {
                    if (!isFinishing() && !isDestroyed()) {
                        Toast.makeText(getApplicationContext(),
                                "Не удалось проверить обновления. Проверьте подключение к интернету.",
                                Toast.LENGTH_SHORT).show();
                    }
                });
            } finally {
                CHECKING.set(false);
            }
        });
    }

    private void askToUpdate(final String version, String notes) {
        if (isFinishing() || isDestroyed() || webView == null) return;
        new AlertDialog.Builder(this)
                .setTitle("Доступно обновление " + version)
                .setMessage((notes.isEmpty() ? "" : notes + "\n\n") + "Обновление загрузится из репозитория CNC-BOOK.")
                .setPositiveButton("Обновить", (dialog, which) -> downloadUpdate(version))
                .setNegativeButton("Позже", null)
                .show();
    }

    private void downloadUpdate(final String version) {
        if (!DOWNLOADING.compareAndSet(false, true)) return;
        Toast.makeText(this, "Загрузка обновления…", Toast.LENGTH_SHORT).show();
        executor.execute(() -> {
            File tmp = new File(updateRoot(), version + ".tmp");
            try {
                deleteRecursively(tmp);
                if (!tmp.mkdirs()) throw new Exception("Не удалось создать временную папку");
                long ts = System.currentTimeMillis();
                for (String name : SITE_FILES) {
                    byte[] data = fetchBytesWithFallback(name + "?ts=" + ts);
                    if (data.length == 0) throw new Exception("Пустой файл: " + name);
                    writeFile(new File(tmp, name), data);
                }
                String index = new String(readAll(new File(tmp, "index.html")), "UTF-8");
                if (!index.contains("<html") || !index.contains("app.js")) throw new Exception("index.html повреждён");
                writeFile(new File(tmp, ".complete"), ("{\"version\":\"" + version + "\"}").getBytes("UTF-8"));

                // Указатель версии меняется только после полной и успешной записи.
                File dest = versionDir(version);
                deleteRecursively(dest);
                if (!tmp.renameTo(dest)) throw new Exception("Не удалось установить обновление");
                if (!prefs().edit().putString(KEY_VERSION, version).commit()) {
                    throw new Exception("Не удалось сохранить номер версии");
                }
                cleanupOldVersions(version);
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed()) return;
                    Toast.makeText(this, "CNC-BOOK обновлён до версии " + version, Toast.LENGTH_LONG).show();
                    loadSite();
                });
            } catch (Exception e) {
                deleteRecursively(tmp);
                final String message = String.valueOf(e);
                Log.w(TAG, "Обновление не установлено: " + message);
                runOnUiThread(() -> {
                    if (!isFinishing() && !isDestroyed()) {
                        Toast.makeText(this, "Не удалось обновить: " + message, Toast.LENGTH_LONG).show();
                    }
                });
            } finally {
                DOWNLOADING.set(false);
            }
        });
    }

    private void cleanupOldVersions(String keep) {
        File[] children = updateRoot().listFiles();
        if (children == null) return;
        for (File child : children) {
            if (!child.getName().equals(keep)) deleteRecursively(child);
        }
    }

    private static byte[] fetchBytesWithFallback(String path) throws Exception {
        Exception last = null;
        for (String base : UPDATE_BASES) {
            try {
                return fetchBytes(base + path);
            } catch (Exception e) {
                last = e;
                Log.w(TAG, "Источник недоступен: " + base + " (" + e.getMessage() + ")");
            }
        }
        throw last != null ? last : new Exception("Нет доступных источников обновлений");
    }

    private static String fetchTextWithFallback(String path) throws Exception {
        return new String(fetchBytesWithFallback(path), "UTF-8");
    }

    private static byte[] fetchBytes(String url) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) new URL(url).openConnection();
        conn.setConnectTimeout(15000);
        conn.setReadTimeout(20000);
        conn.setInstanceFollowRedirects(true);
        conn.setRequestProperty("User-Agent", "CNC-BOOK-updater");
        try {
            int code = conn.getResponseCode();
            URL finalUrl = conn.getURL();
            boolean allowedHost = false;
            for (String host : UPDATE_HOSTS) {
                if (host.equals(finalUrl.getHost())) {
                    allowedHost = true;
                    break;
                }
            }
            if (!"https".equals(finalUrl.getProtocol()) || !allowedHost) {
                throw new Exception("Недопустимый адрес: " + finalUrl);
            }
            if (code != 200) throw new Exception("HTTP " + code + ": " + url);
            try (InputStream in = conn.getInputStream()) {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buffer = new byte[8192];
                int read;
                while ((read = in.read(buffer)) > 0) {
                    out.write(buffer, 0, read);
                    if (out.size() > MAX_FILE_SIZE) throw new Exception("Файл слишком большой: " + url);
                }
                return out.toByteArray();
            }
        } finally {
            conn.disconnect();
        }
    }

    private static void writeFile(File file, byte[] data) throws Exception {
        try (FileOutputStream out = new FileOutputStream(file)) {
            out.write(data);
        }
    }

    private static byte[] readAll(File file) throws Exception {
        try (FileInputStream in = new FileInputStream(file)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[8192];
            int read;
            while ((read = in.read(buffer)) > 0) out.write(buffer, 0, read);
            return out.toByteArray();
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
        int[] pa = numericCore(a);
        int[] pb = numericCore(b);
        String preA = prerelease(a);
        String preB = prerelease(b);
        int length = Math.max(pa.length, pb.length);
        for (int i = 0; i < length; i++) {
            int x = i < pa.length ? pa[i] : 0;
            int y = i < pb.length ? pb[i] : 0;
            if (x != y) return x > y ? 1 : -1;
        }
        // Предрелиз (2.0.6-beta) ниже релиза (2.0.6).
        if (!preA.isEmpty() && preB.isEmpty()) return -1;
        if (preA.isEmpty() && !preB.isEmpty()) return 1;
        if (!preA.equals(preB)) return preA.compareTo(preB) > 0 ? 1 : -1;
        return 0;
    }

    private static String[] versionParts(String value) {
        return String.valueOf(value == null ? "" : value).trim().replaceAll("^v", "").split("\\+")[0].split("-", 2);
    }

    private static int[] numericCore(String value) {
        String[] parts = versionParts(value)[0].split("\\.");
        int[] nums = new int[parts.length];
        for (int i = 0; i < parts.length; i++) nums[i] = parseIntSafe(parts[i]);
        return nums;
    }

    private static String prerelease(String value) {
        String[] parts = versionParts(value);
        return parts.length > 1 ? parts[1] : "";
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
        if (executor != null) {
            executor.shutdownNow();
            executor = null;
        }
        if (webView != null) {
            webView.loadUrl("about:blank");
            webView.setWebViewClient(null);
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
