package com.ateliertavern.furry;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "AtelierHttp")
public class AtelierHttpPlugin extends Plugin {

    private final ExecutorService executor = Executors.newCachedThreadPool();
    private final ConcurrentHashMap<String, HttpURLConnection> activeStreams = new ConcurrentHashMap<>();

    private void applyHeaders(HttpURLConnection conn, JSObject headers) {
        if (headers == null) return;
        Iterator<String> keys = headers.keys();
        while (keys.hasNext()) {
            String key = keys.next();
            String lower = key.toLowerCase();
            if ("host".equals(lower) || "content-length".equals(lower) || "connection".equals(lower)) {
                continue;
            }
            String val = headers.getString(key);
            if (val != null) {
                String cleanVal = val.replace("\r", "").replace("\n", "").trim();
                conn.setRequestProperty(key, cleanVal);
            }
        }
    }

    private byte[] readAllBytes(InputStream is) throws Exception {
        if (is == null) return new byte[0];
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        while ((n = is.read(buf)) != -1) {
            baos.write(buf, 0, n);
        }
        return baos.toByteArray();
    }

    @PluginMethod
    public void requestText(PluginCall call) {
        String urlStr = call.getString("url");
        if (urlStr == null || urlStr.isEmpty()) {
            call.reject("Missing url");
            return;
        }
        String method = call.getString("method", "GET");
        JSObject headers = call.getObject("headers");
        String bodyStr = call.getString("body");
        int timeoutMs = call.getInt("timeoutMs", 30000);

        executor.execute(() -> {
            HttpURLConnection conn = null;
            try {
                URL url = new URL(urlStr);
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod(method);
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(timeoutMs);
                conn.setInstanceFollowRedirects(true);
                applyHeaders(conn, headers);

                if (bodyStr != null && ("POST".equalsIgnoreCase(method) || "PUT".equalsIgnoreCase(method))) {
                    conn.setDoOutput(true);
                    byte[] out = bodyStr.getBytes(StandardCharsets.UTF_8);
                    try (OutputStream os = conn.getOutputStream()) {
                        os.write(out);
                    }
                }

                int status = conn.getResponseCode();
                InputStream is = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
                byte[] bytes = readAllBytes(is);
                String text = new String(bytes, StandardCharsets.UTF_8);

                JSObject res = new JSObject();
                res.put("status", status);
                res.put("body", text);
                res.put("contentType", conn.getContentType() != null ? conn.getContentType() : "text/plain");
                call.resolve(res);
            } catch (Exception e) {
                call.reject("Native HTTP error: " + e.getMessage());
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }

    @PluginMethod
    public void requestBase64(PluginCall call) {
        String urlStr = call.getString("url");
        if (urlStr == null || urlStr.isEmpty()) {
            call.reject("Missing url");
            return;
        }
        JSObject headers = call.getObject("headers");

        executor.execute(() -> {
            HttpURLConnection conn = null;
            try {
                URL url = new URL(urlStr);
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("GET");
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(30000);
                conn.setInstanceFollowRedirects(true);
                conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36");
                applyHeaders(conn, headers);

                int status = conn.getResponseCode();
                InputStream is = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
                byte[] bytes = readAllBytes(is);
                String b64 = Base64.encodeToString(bytes, Base64.NO_WRAP);

                JSObject res = new JSObject();
                res.put("status", status);
                res.put("base64", b64);
                res.put("contentType", conn.getContentType() != null ? conn.getContentType() : "application/octet-stream");
                call.resolve(res);
            } catch (Exception e) {
                call.reject("Native binary fetch error: " + e.getMessage());
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }

    @PluginMethod
    public void startStream(PluginCall call) {
        String streamId = call.getString("streamId");
        String urlStr = call.getString("url");
        String bodyStr = call.getString("body", "{}");
        JSObject headers = call.getObject("headers");

        if (streamId == null || urlStr == null) {
            call.reject("Missing streamId or url");
            return;
        }

        executor.execute(() -> {
            HttpURLConnection conn = null;
            try {
                URL url = new URL(urlStr);
                conn = (HttpURLConnection) url.openConnection();
                activeStreams.put(streamId, conn);
                conn.setRequestMethod("POST");
                conn.setConnectTimeout(20000);
                conn.setReadTimeout(120000);
                conn.setInstanceFollowRedirects(true);
                conn.setDoOutput(true);
                conn.setRequestProperty("Content-Type", "application/json");
                conn.setRequestProperty("Accept", "text/event-stream");
                conn.setRequestProperty("Accept-Encoding", "identity");
                conn.setRequestProperty("Cache-Control", "no-cache");
                applyHeaders(conn, headers);

                byte[] out = bodyStr.getBytes(StandardCharsets.UTF_8);
                try (OutputStream os = conn.getOutputStream()) {
                    os.write(out);
                    os.flush();
                }

                int status = conn.getResponseCode();
                if (status >= 400) {
                    byte[] errBytes = readAllBytes(conn.getErrorStream());
                    String errMsg = new String(errBytes, StandardCharsets.UTF_8);
                    JSObject started = new JSObject();
                    started.put("status", status);
                    started.put("errorBody", errMsg);
                    call.resolve(started);
                    JSObject endEvt = new JSObject();
                    endEvt.put("streamId", streamId);
                    endEvt.put("error", "HTTP " + status + ": " + errMsg);
                    notifyListeners("streamEnd", endEvt);
                    return;
                }

                JSObject started = new JSObject();
                started.put("status", status);
                call.resolve(started);

                try (BufferedReader reader = new BufferedReader(
                        new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8), 2048)) {
                    String line;
                    while ((line = reader.readLine()) != null) {
                        if (!activeStreams.containsKey(streamId)) break;
                        JSObject evt = new JSObject();
                        evt.put("streamId", streamId);
                        evt.put("chunk", line + "\n");
                        notifyListeners("streamChunk", evt);
                    }
                }

                JSObject endEvt = new JSObject();
                endEvt.put("streamId", streamId);
                notifyListeners("streamEnd", endEvt);
            } catch (Exception e) {
                boolean wasAborted = !activeStreams.containsKey(streamId);
                if (!wasAborted) {
                    JSObject endEvt = new JSObject();
                    endEvt.put("streamId", streamId);
                    endEvt.put("error", e.getMessage() != null ? e.getMessage() : "Stream interrupted");
                    notifyListeners("streamEnd", endEvt);
                }
            } finally {
                HttpURLConnection removed = activeStreams.remove(streamId);
                if (removed != null) removed.disconnect();
                else if (conn != null) conn.disconnect();
            }
        });
    }

    @PluginMethod
    public void abortStream(PluginCall call) {
        String streamId = call.getString("streamId");
        if (streamId != null) {
            HttpURLConnection conn = activeStreams.remove(streamId);
            if (conn != null) {
                executor.execute(conn::disconnect);
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void saveFile(PluginCall call) {
        String rawName = call.getString("filename");
        String base64 = call.getString("base64");
        String mimeType = call.getString("mimeType", "application/octet-stream");
        if (rawName == null || rawName.trim().isEmpty() || base64 == null) {
            call.reject("Missing filename or base64 data");
            return;
        }
        String safeName = rawName.trim().replaceAll("[\\\\/:*?\"<>|\\r\\n]", "_");
        if (safeName.isEmpty()) safeName = "atelier_export.bin";
        final String finalName = safeName;

        executor.execute(() -> {
            try {
                byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
                String savedPath;
                String uriStr = "";

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentResolver resolver = getContext().getContentResolver();
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Downloads.DISPLAY_NAME, finalName);
                    values.put(MediaStore.Downloads.MIME_TYPE, mimeType);
                    values.put(
                        MediaStore.Downloads.RELATIVE_PATH,
                        Environment.DIRECTORY_DOWNLOADS + "/AtelierTavern"
                    );
                    values.put(MediaStore.Downloads.IS_PENDING, 1);

                    Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (uri == null) {
                        throw new Exception("无法创建系统下载文件（MediaStore 返回空）");
                    }
                    try (OutputStream os = resolver.openOutputStream(uri)) {
                        if (os == null) throw new Exception("无法打开下载输出流");
                        os.write(bytes);
                        os.flush();
                    }
                    values.clear();
                    values.put(MediaStore.Downloads.IS_PENDING, 0);
                    resolver.update(uri, values, null, null);
                    savedPath = "Download/AtelierTavern/" + finalName;
                    uriStr = uri.toString();
                } else {
                    File dir = new File(
                        getContext().getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS),
                        "AtelierTavern"
                    );
                    if (!dir.exists() && !dir.mkdirs()) {
                        throw new Exception("无法创建下载目录");
                    }
                    File outFile = new File(dir, finalName);
                    try (FileOutputStream fos = new FileOutputStream(outFile)) {
                        fos.write(bytes);
                        fos.flush();
                    }
                    savedPath = outFile.getAbsolutePath();
                    uriStr = Uri.fromFile(outFile).toString();
                }

                JSObject ret = new JSObject();
                ret.put("savedPath", savedPath);
                ret.put("uri", uriStr);
                ret.put("bytes", bytes.length);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "保存文件失败", e);
            }
        });
    }

    @PluginMethod
    public void setSystemBars(PluginCall call) {
        boolean isDark = Boolean.TRUE.equals(call.getBoolean("isDark", false));
        String statusHex = call.getString("statusColor", isDark ? "#1F1D1A" : "#F4F1EA");
        String navHex = call.getString("navigationColor", isDark ? "#282521" : "#FBF9F4");
        Activity activity = getActivity();
        if (activity instanceof MainActivity) {
            int parsedStatus;
            int parsedNav;
            try {
                parsedStatus = Color.parseColor(statusHex);
            } catch (Exception e) {
                parsedStatus = activity.getColor(isDark ? R.color.atelier_dark_bg : R.color.atelier_launch_paper);
            }
            try {
                parsedNav = Color.parseColor(navHex);
            } catch (Exception e) {
                parsedNav = activity.getColor(isDark ? R.color.atelier_dark_surface : R.color.atelier_light_surface);
            }
            final int finalStatus = parsedStatus;
            final int finalNav = parsedNav;
            final MainActivity mainActivity = (MainActivity) activity;
            activity.runOnUiThread(() -> mainActivity.applySystemBars(isDark, finalStatus, finalNav, true));
        }
        call.resolve();
    }

    @PluginMethod
    public void exitApp(PluginCall call) {
        Activity activity = getActivity();
        if (activity != null) {
            activity.runOnUiThread(() -> activity.moveTaskToBack(true));
        }
        call.resolve();
    }
}
