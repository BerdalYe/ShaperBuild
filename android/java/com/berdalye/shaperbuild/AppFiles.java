package com.berdalye.shaperbuild;

import android.content.Context;
import android.net.Uri;
import android.webkit.WebResourceResponse;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;

/**
 * Answers the page's requests with the files inside the app, and with files
 * opened from other apps (/opened/0, /opened/1, …). The address is one that
 * Google keeps free for this; nothing goes out on the network.
 */
final class AppFiles {
    private static final String HOST = "appassets.androidplatform.net";
    static final String ORIGIN = "https://" + HOST;

    private static final Map<String, String> TYPES = new HashMap<>();

    static {
        TYPES.put("html", "text/html");
        TYPES.put("js", "text/javascript");
        TYPES.put("mjs", "text/javascript");
        TYPES.put("css", "text/css");
        TYPES.put("jpg", "image/jpeg");
        TYPES.put("ttf", "font/ttf");
        TYPES.put("json", "application/json");
        TYPES.put("wasm", "application/wasm");
        TYPES.put("svg", "image/svg+xml");
        TYPES.put("png", "image/png");
        TYPES.put("txt", "text/plain");
    }

    private final Context context;
    private final Bridge bridge;

    AppFiles(Context context, Bridge bridge) {
        this.context = context;
        this.bridge = bridge;
    }

    static boolean isOurs(Uri url) {
        return HOST.equals(url.getHost());
    }

    WebResourceResponse answer(Uri url) {
        if (!isOurs(url)) return null; // the account server
        String path = url.getPath() == null ? "" : url.getPath().replaceFirst("^/+", "");
        if (path.isEmpty()) path = "index.html";
        try {
            InputStream in = path.startsWith("opened/") ? bridge.openedFile(path.substring(7)) : context.getAssets().open(path);
            String type = TYPES.get(path.substring(path.lastIndexOf('.') + 1));
            boolean text = type != null && (type.startsWith("text/") || type.endsWith("json") || type.endsWith("xml"));
            return new WebResourceResponse(type == null ? "application/octet-stream" : type, text ? "utf-8" : null, in);
        } catch (IOException | RuntimeException e) {
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", new HashMap<>(), new ByteArrayInputStream(new byte[0]));
        }
    }
}
