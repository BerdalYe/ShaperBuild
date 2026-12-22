package com.berdalye.shaperbuild;

import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.util.Log;
import android.webkit.JavascriptInterface;
import android.webkit.MimeTypeMap;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * window.ShaperAndroid for the page (src/platform/web.js): saving and sharing
 * files, files opened from other apps, links and the colour of the bars.
 */
final class Bridge {
    private static final String TAG = "ShaperBuild";
    private static final String FOLDER = "ShaperBuild";

    private static final class Outgoing {
        final File file;
        final String mime;
        OutputStream out;

        Outgoing(File file, String mime) throws IOException {
            this.file = file;
            this.mime = mime;
            this.out = new FileOutputStream(file);
        }
    }

    private final MainActivity activity;
    private final Map<String, Outgoing> outgoing = new ConcurrentHashMap<>();
    private final AtomicInteger next = new AtomicInteger();
    private final List<Uri> opened = new ArrayList<>();
    private int told = 0; // how many of them the page knows about

    Bridge(MainActivity activity) {
        this.activity = activity;
        // Files shared the last time the app ran.
        File[] old = OutgoingFiles.folder(activity).listFiles();
        if (old != null) for (File dir : old) delete(dir);
    }

    private static void delete(File f) {
        File[] inside = f.listFiles();
        if (inside != null) for (File x : inside) delete(x);
        if (!f.delete()) Log.w(TAG, "could not delete " + f);
    }

    // ---- files on their way out, in pieces of base64 text --------------------------

    @JavascriptInterface
    public String begin(String name, String mime) {
        String id = System.currentTimeMillis() + "-" + next.incrementAndGet();
        File dir = new File(OutgoingFiles.folder(activity), id);
        String safe = name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]+", " ").trim();
        try {
            Files.createDirectories(dir.toPath());
            outgoing.put(id, new Outgoing(new File(dir, safe.isEmpty() || safe.startsWith(".") ? "file" + safe : safe), mime));
        } catch (IOException e) {
            Log.e(TAG, "begin", e);
        }
        return id;
    }

    @JavascriptInterface
    public boolean append(String id, String base64) {
        Outgoing o = outgoing.get(id);
        if (o == null) return false;
        try {
            o.out.write(Base64.decode(base64, Base64.DEFAULT));
            return true;
        } catch (IOException e) {
            Log.e(TAG, "append", e);
            return false;
        }
    }

    @JavascriptInterface
    public boolean end(String id) {
        Outgoing o = outgoing.get(id);
        if (o == null) return false;
        try {
            o.out.close();
            return true;
        } catch (IOException e) {
            Log.e(TAG, "end", e);
            return false;
        }
    }

    /** Copies the file to Downloads/ShaperBuild. Returns that folder, or "" if it failed. */
    @JavascriptInterface
    public String saveToDownloads(String id) {
        Outgoing o = outgoing.get(id);
        if (o == null) return "";
        ContentResolver resolver = activity.getContentResolver();
        String name = o.file.getName();
        String known = MimeTypeMap.getSingleton().getMimeTypeFromExtension(name.substring(name.lastIndexOf('.') + 1).toLowerCase(java.util.Locale.ROOT));
        ContentValues v = new ContentValues();
        v.put(MediaStore.Downloads.DISPLAY_NAME, name);
        // (With a type Android doesn't know for this ending, it changes the name.)
        v.put(MediaStore.Downloads.MIME_TYPE, known == null ? "application/octet-stream" : known);
        v.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/" + FOLDER);
        v.put(MediaStore.Downloads.IS_PENDING, 1);
        Uri uri = null;
        try {
            uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
            if (uri == null) return "";
            try (OutputStream out = resolver.openOutputStream(uri)) {
                if (out == null) throw new IOException("no output");
                Files.copy(o.file.toPath(), out);
            }
            v.clear();
            v.put(MediaStore.Downloads.IS_PENDING, 0);
            resolver.update(uri, v, null, null);
            return "Downloads/" + FOLDER;
        } catch (IOException | RuntimeException e) {
            Log.e(TAG, "save", e);
            if (uri != null) resolver.delete(uri, null, null);
            return "";
        }
    }

    /** "Send to": a slicer, a printer's app, mail, a cloud drive… */
    @JavascriptInterface
    public void share(String id) {
        Outgoing o = outgoing.get(id);
        if (o == null) return;
        Uri uri = OutgoingFiles.uri(id, o.file.getName());
        Intent send = new Intent(Intent.ACTION_SEND)
                .setType(o.mime)
                .putExtra(Intent.EXTRA_STREAM, uri)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        send.setClipData(ClipData.newRawUri(o.file.getName(), uri));
        activity.runOnUiThread(() -> activity.startActivity(Intent.createChooser(send, activity.getString(R.string.share_title))));
    }

    // ---- files opened from other apps --------------------------------------------------

    /** Remembers the file an intent brings. */
    @SuppressWarnings("deprecation")
    boolean opened(Intent intent) {
        if (intent == null) return false;
        Uri uri = null;
        if (Intent.ACTION_VIEW.equals(intent.getAction())) uri = intent.getData();
        else if (Intent.ACTION_SEND.equals(intent.getAction())) uri = Build.VERSION.SDK_INT >= 33 ? intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri.class) : intent.getParcelableExtra(Intent.EXTRA_STREAM);
        if (uri == null || !ContentResolver.SCHEME_CONTENT.equals(uri.getScheme())) return false;
        synchronized (opened) {
            opened.add(uri);
        }
        return true;
    }

    InputStream openedFile(String number) throws FileNotFoundException {
        Uri uri;
        synchronized (opened) {
            uri = opened.get(Integer.parseInt(number));
        }
        InputStream in = activity.getContentResolver().openInputStream(uri);
        if (in == null) throw new FileNotFoundException(number);
        return in;
    }

    @JavascriptInterface
    public String takeOpened() {
        JSONArray list = new JSONArray();
        synchronized (opened) {
            for (; told < opened.size(); told++) {
                try {
                    list.put(new JSONObject().put("url", "/opened/" + told).put("name", nameOf(opened.get(told))));
                } catch (JSONException e) {
                    throw new IllegalStateException(e);
                }
            }
        }
        return list.toString();
    }

    private String nameOf(Uri uri) {
        try (Cursor c = activity.getContentResolver().query(uri, new String[] {OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (c != null && c.moveToFirst() && c.getString(0) != null) return c.getString(0);
        } catch (RuntimeException e) {
            Log.w(TAG, "no name for " + uri, e);
        }
        String last = uri.getLastPathSegment();
        return last == null ? "file" : last.substring(last.lastIndexOf('/') + 1);
    }

    // ---- the rest -------------------------------------------------------------------------

    /** The page starts: it hears about files again if it was started again. */
    @JavascriptInterface
    public void ready() {
        Log.i(TAG, "ready");
    }

    @JavascriptInterface
    public void openUrl(String url) {
        Uri uri = Uri.parse(url);
        if (!"https".equals(uri.getScheme()) && !"mailto".equals(uri.getScheme())) return;
        activity.runOnUiThread(() -> {
            try {
                activity.startActivity(new Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE));
            } catch (ActivityNotFoundException e) {
                Log.w(TAG, "nothing opens " + uri.getScheme());
            }
        });
    }

    @JavascriptInterface
    public void setTheme(boolean dark) {
        activity.runOnUiThread(() -> activity.setDark(dark));
    }
}
