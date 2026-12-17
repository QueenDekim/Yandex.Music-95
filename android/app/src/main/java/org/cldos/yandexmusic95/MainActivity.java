package org.cldos.yandexmusic95;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.AssetManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Message;
import android.os.PersistableBundle;
import android.provider.DocumentsContract;
import android.view.WindowInsets;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.TextView;
import android.widget.FrameLayout;
import android.widget.Toast;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import androidx.webkit.JavaScriptReplyProxy;
import com.chaquo.python.Python;
import com.chaquo.python.android.AndroidPlatform;
import org.json.JSONObject;
import org.json.JSONTokener;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.SecureRandom;
import java.util.Collections;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class MainActivity extends Activity {
    private static final ExecutorService worker = Executors.newSingleThreadExecutor();
    private static final ExecutorService downloads = Executors.newSingleThreadExecutor();
    private static final int SAVE_TRACK = 95;
    private static String origin;
    private WebView web;
    private PlayerMedia media;
    private JavaScriptReplyProxy mediaReply;
    private volatile String deviceCode;
    private String pendingDownload;

    @Override public void onCreate(Bundle state) {
        int mode = getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        setTheme(mode == Configuration.UI_MODE_NIGHT_YES
            ? android.R.style.Theme_Material_NoActionBar : android.R.style.Theme_Material_Light_NoActionBar);
        super.onCreate(state);
        showMessage("Yandex.Music ’95");
        worker.execute(() -> {
            try {
                if (origin == null) startService();
                runOnUiThread(() -> { if (!isDestroyed()) showPlayer(); });
            } catch (Exception error) {
                android.util.Log.e("YandexMusic95", "Service initialization failed", error);
                runOnUiThread(() -> { if (!isDestroyed()) showMessage("Unable to start Yandex.Music ’95"); });
            }
        });
    }

    private void startService() throws Exception {
        byte[] bytes = new byte[32];
        new SecureRandom().nextBytes(bytes);
        String secret = android.util.Base64.encodeToString(bytes, android.util.Base64.NO_WRAP);
        File assets = new File(getCacheDir(), "music-" + BuildConfig.VERSION_CODE);
        copyAsset(getAssets(), "music", assets);
        if (!Python.isStarted()) Python.start(new AndroidPlatform(getApplicationContext()));
        int port = Python.getInstance().getModule("runtime")
            .callAttr("launch", secret, assets.getAbsolutePath(), getFilesDir().getAbsolutePath()).toInt();
        origin = "http://127.0.0.1:" + port;
    }

    private static void copyAsset(AssetManager manager, String path, File destination) throws Exception {
        String[] children = manager.list(path);
        if (children != null && children.length > 0) {
            if (!destination.isDirectory() && !destination.mkdirs()) throw new IllegalStateException("Cannot create asset directory");
            for (String child : children) copyAsset(manager, path + "/" + child, new File(destination, child));
            return;
        }
        try (InputStream input = manager.open(path); OutputStream output = new FileOutputStream(destination)) {
            byte[] buffer = new byte[8192];
            int count;
            while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
        }
    }

    private void showMessage(String message) {
        TextView text = new TextView(this);
        text.setGravity(android.view.Gravity.CENTER);
        text.setTextColor(Color.WHITE);
        text.setBackgroundColor(0xff111822);
        text.setText(message);
        setContentView(text);
    }

    private void showPlayer() {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            showMessage("Update Android System WebView to open Yandex.Music ’95");
            return;
        }
        web = new WebView(this);
        media = new PlayerMedia(this, this::sendMediaCommand);
        web.setBackgroundColor(0xff111822);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        web.getSettings().setSupportMultipleWindows(true);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (request.isForMainFrame()) return true;
                return !request.getUrl().toString().startsWith(origin + "/store-apps/yandex-music-95/");
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onCreateWindow(WebView view, boolean dialog, boolean userGesture, Message result) {
                if (!userGesture) return false;
                WebView popup = new WebView(MainActivity.this);
                popup.getSettings().setBlockNetworkLoads(true);
                popup.setWebViewClient(new WebViewClient() {
                    private boolean dispatched;

                    private void dispatch(WebView source, String url) {
                        if (dispatched || "about:blank".equals(url)) return;
                        dispatched = true;
                        openSignIn(url);
                        source.post(source::destroy);
                    }

                    @Override public boolean shouldOverrideUrlLoading(WebView source, WebResourceRequest request) {
                        dispatch(source, request.getUrl().toString());
                        return true;
                    }

                    @Override public void onPageStarted(WebView source, String url, android.graphics.Bitmap icon) {
                        dispatch(source, url);
                    }
                });
                ((WebView.WebViewTransport) result.obj).setWebView(popup);
                result.sendToTarget();
                return true;
            }
        });
        WebViewCompat.addWebMessageListener(web, "androidBridge", Collections.singleton(origin),
            (view, message, source, mainFrame, reply) -> {
                if (!mainFrame || !origin.equals(source.toString())) return;
                String body = message.getData();
                if (body == null || body.length() > 16384) return;
                try {
                    JSONObject payload = new JSONObject(body);
                    if ("media-state".equals(payload.optString("action"))) {
                        mediaReply = reply;
                        media.update(payload.optJSONObject("media"));
                        return;
                    }
                    if ("copy-device-code".equals(payload.optString("action"))) {
                        boolean copied = copyDeviceCode(payload.optString("code"));
                        reply.postMessage(new JSONObject().put("id", payload.getInt("id")).put("value", copied).toString());
                        return;
                    }
                    if ("save-download".equals(payload.optString("action"))) {
                        boolean opened = chooseTrackDestination(payload.optString("path"), payload.optString("name"));
                        JSONObject response = new JSONObject().put("id", payload.getInt("id"));
                        if (opened) response.put("value", true);
                        else response.put("error", downloadMessage(false));
                        reply.postMessage(response.toString());
                        return;
                    }
                } catch (org.json.JSONException ignored) { return; }
                worker.execute(() -> {
                    String response = handleMessage(body);
                    runOnUiThread(() -> { if (!isDestroyed()) reply.postMessage(response); });
                });
            });
        FrameLayout layout = new FrameLayout(this);
        layout.addView(web, new FrameLayout.LayoutParams(-1, -1));
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            layout.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets edges = insets.getInsets(
                    WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(edges.left, edges.top, edges.right, edges.bottom);
                return insets;
            });
        }
        setContentView(layout);
        web.loadUrl(origin + "/");
    }

    private boolean chooseTrackDestination(String path, String name) {
        if (pendingDownload != null || !hasWindowFocus()
            || !path.matches("/api/store/yandex-music/audio/[A-Za-z0-9_-]{32}")
            || !name.matches("[^<>:\"/\\\\|?*\\p{Cc}]{1,100}\\.mp3")) return false;
        Intent pick = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType("audio/mpeg").putExtra(Intent.EXTRA_TITLE, name);
        try {
            startActivityForResult(pick, SAVE_TRACK);
            pendingDownload = path;
            return true;
        } catch (ActivityNotFoundException ignored) {
            return false;
        }
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != SAVE_TRACK) return;
        String path = pendingDownload;
        pendingDownload = null;
        if (resultCode != RESULT_OK || path == null || data == null || data.getData() == null) return;
        Uri destination = data.getData();
        downloads.execute(() -> {
            boolean saved = writeTrack(path, destination);
            runOnUiThread(() -> Toast.makeText(this, downloadMessage(saved), Toast.LENGTH_SHORT).show());
        });
    }

    private boolean writeTrack(String path, Uri destination) {
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(origin + path).openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(8000);
            connection.setReadTimeout(20000);
            if (connection.getResponseCode() != 200 || !"audio/mpeg".equals(connection.getContentType())) {
                throw new IOException("Track is unavailable");
            }
            long total = 0;
            try (InputStream input = connection.getInputStream();
                 OutputStream output = getContentResolver().openOutputStream(destination, "w")) {
                if (output == null) throw new IOException("No output stream");
                byte[] buffer = new byte[65536];
                int count;
                while ((count = input.read(buffer)) != -1) {
                    output.write(buffer, 0, count);
                    total += count;
                }
            }
            int expected = connection.getContentLength();
            if (total == 0 || (expected >= 0 && total != expected)) throw new IOException("Incomplete track");
            return true;
        } catch (IOException | RuntimeException ignored) {
            try { DocumentsContract.deleteDocument(getContentResolver(), destination); }
            catch (IOException | RuntimeException cleanupFailed) { /* Provider may not support deletion. */ }
            return false;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private String downloadMessage(boolean saved) {
        boolean russian = "ru".equals(getResources().getConfiguration().getLocales().get(0).getLanguage());
        return russian ? (saved ? "Трек сохранён" : "Не удалось сохранить трек")
            : (saved ? "Track saved" : "Could not save the track");
    }

    private void sendMediaCommand(String action, double time) {
        if (mediaReply == null || action == null) return;
        try {
            mediaReply.postMessage(new JSONObject().put("event", "media-action").put("action", action)
                .put("time", time).toString());
        } catch (org.json.JSONException ignored) {}
    }

    private void openSignIn(String url) {
        if (!url.matches("https://(ya\\.ru|oauth\\.yandex\\.(ru|com))/device/?")) return;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
        } catch (ActivityNotFoundException ignored) {
            android.widget.Toast.makeText(this, "Open the verification site in a browser", android.widget.Toast.LENGTH_LONG).show();
        }
    }

    private String handleMessage(String body) {
        JSONObject reply = new JSONObject();
        try {
            JSONObject message = new JSONObject(body);
            reply.put("id", message.getInt("id"));
            if ("command".equals(message.getString("action"))) {
                JSONObject payload = message.getJSONObject("payload");
                String action = payload.optString("action");
                String result = Python.getInstance().getModule("runtime")
                    .callAttr("command", payload.toString()).toString();
                JSONObject response = new JSONObject(result);
                if ("login-start".equals(action) || "login-poll".equals(action)) {
                    JSONObject value = response.optJSONObject("value");
                    deviceCode = value != null && value.optBoolean("pending") ? value.optString("code") : null;
                } else if ("connect".equals(action) || "disconnect".equals(action) || "login-cancel".equals(action)) {
                    deviceCode = null;
                }
                return response.put("id", message.getInt("id")).toString();
            }
            String key = message.getString("key");
            if (!key.matches("ym-[a-z0-9-]{1,32}")) return reply.toString();
            SharedPreferences settings = getSharedPreferences("player", MODE_PRIVATE);
            if ("write-setting".equals(message.getString("action"))) {
                settings.edit().putString(key, message.get("value").toString()).apply();
            } else if ("read-setting".equals(message.getString("action"))) {
                String value = settings.getString(key, null);
                if (value != null) reply.put("value", new JSONTokener(value).nextValue());
            }
        } catch (Exception ignored) {
            android.util.Log.w("YandexMusic95", "Music bridge request failed: " + ignored.getClass().getSimpleName());
            try { reply.put("error", "Music service is unavailable"); } catch (org.json.JSONException impossible) {}
        }
        return reply.toString();
    }

    private boolean copyDeviceCode(String code) {
        if (!code.matches("[A-Za-z0-9-]{1,24}") || !code.equals(deviceCode) || !hasWindowFocus()) return false;
        ClipboardManager clipboard = getSystemService(ClipboardManager.class);
        if (clipboard == null) return false;
        ClipData clip = ClipData.newPlainText("Yandex device code", code);
        PersistableBundle extras = new PersistableBundle();
        extras.putBoolean("android.content.extra.IS_SENSITIVE", true);
        clip.getDescription().setExtras(extras);
        clipboard.setPrimaryClip(clip);
        return true;
    }

    @Override protected void onDestroy() {
        if (media != null) {
            media.close();
            media = null;
            mediaReply = null;
        }
        if (web != null) {
            web.stopLoading();
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }
}
