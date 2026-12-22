package com.berdalye.shaperbuild;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.util.Log;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.window.OnBackInvokedDispatcher;

/**
 * ShaperBuild on Android: the web version from inside the app, in a window of
 * its own. What a web page can't do itself is in Bridge.
 */
public class MainActivity extends Activity {
    private static final int PICK_FILES = 1;
    // The oldest System WebView (Chrome) that understands the page.
    private static final int OLDEST_WEBVIEW = 111;

    private FrameLayout root;
    private WebView web;
    private Bridge bridge;
    private ValueCallback<Uri[]> picking;
    private int crashes;
    private long lastCrash;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        root = new FrameLayout(this);
        setContentView(root);
        keepClearOfBars();
        setDark(true);
        if (webViewVersion() < OLDEST_WEBVIEW) {
            say(R.string.old_webview);
            return;
        }
        bridge = new Bridge(this);
        // (Not again when Android brings the app back after a while.)
        boolean fromHistory = (getIntent().getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0;
        if (state == null && !fromHistory) bridge.opened(getIntent());
        if (Build.VERSION.SDK_INT >= 33) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::goBack);
        showPage();
    }

    /** A message in place of the page. */
    private TextView say(int message) {
        TextView text = new TextView(this);
        text.setText(message);
        text.setTextSize(18);
        text.setTextColor(Color.WHITE);
        int pad = Math.round(24 * getResources().getDisplayMetrics().density);
        text.setPadding(pad, pad, pad, pad);
        setDark(true);
        root.addView(text);
        return text;
    }

    private static int webViewVersion() {
        PackageInfo info = WebView.getCurrentWebViewPackage();
        try {
            return info == null ? 0 : Integer.parseInt(info.versionName.split("\\.")[0]);
        } catch (NumberFormatException e) {
            return Integer.MAX_VALUE; // some other maker's numbering
        }
    }

    // JavaScript is on for the app's own page only: links to anywhere else
    // open in the browser (see Page).
    @SuppressLint("SetJavaScriptEnabled")
    private void showPage() {
        web = new WebView(this);
        web.setBackgroundColor(Color.TRANSPARENT);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setTextZoom(Math.min(s.getTextZoom(), 130)); // bigger letters don't fit the buttons
        WebView.setWebContentsDebuggingEnabled((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0);
        web.addJavascriptInterface(bridge, "ShaperAndroid");
        web.setWebViewClient(new Page());
        web.setWebChromeClient(new Picker());
        root.addView(web, 0, new FrameLayout.LayoutParams(-1, -1));
        web.loadUrl(AppFiles.ORIGIN + "/");
    }

    void run(String script, ValueCallback<String> done) {
        if (web != null) web.evaluateJavascript(script, done);
        else if (done != null) done.onReceiveValue("null");
    }

    // ---- how the window looks ---------------------------------------------------

    /** Room for the status bar, the camera, the navigation bar and the keyboard. */
    @SuppressWarnings("deprecation")
    private void keepClearOfBars() {
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                Insets i = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(i.left, i.top, i.right, i.bottom);
                return WindowInsets.CONSUMED;
            }
            v.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(), insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets.consumeSystemWindowInsets();
        });
        if (Build.VERSION.SDK_INT >= 30) getWindow().setDecorFitsSystemWindows(false);
    }

    @SuppressWarnings("deprecation")
    void setDark(boolean dark) {
        int color = dark ? getColor(R.color.background) : Color.WHITE;
        Window w = getWindow();
        root.setBackgroundColor(color);
        w.setStatusBarColor(color);
        w.setNavigationBarColor(color);
        if (Build.VERSION.SDK_INT >= 30) {
            int light = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            WindowInsetsController c = w.getDecorView().getWindowInsetsController();
            if (c != null) c.setSystemBarsAppearance(dark ? 0 : light, light);
        } else {
            w.getDecorView().setSystemUiVisibility(dark ? 0 : View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        }
    }

    // ---- what the person does -------------------------------------------------------

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (bridge != null && bridge.opened(intent)) run("window.__shaperOpened?.()", null);
    }

    /** Closes a menu or puts a tool away; with nothing open, leaves the app (it stays as it is). */
    private void goBack() {
        run("window.__shaperBack?.() === true", (handled) -> {
            if (!"true".equals(handled)) moveTaskToBack(true);
        });
    }

    // Android 12 and older. (Newer ones call goBack directly.)
    @Override
    @SuppressWarnings("deprecation")
    @SuppressLint("GestureBackNavigation")
    public void onBackPressed() {
        goBack();
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != PICK_FILES || picking == null) return;
        Uri[] files = null;
        if (result == RESULT_OK && data != null) {
            ClipData many = data.getClipData();
            if (many != null) {
                files = new Uri[many.getItemCount()];
                for (int i = 0; i < files.length; i++) files[i] = many.getItemAt(i).getUri();
            } else if (data.getData() != null) {
                files = new Uri[] {data.getData()};
            }
        }
        picking.onReceiveValue(files);
        picking = null;
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            root.removeView(web);
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    private class Page extends WebViewClient {
        private final AppFiles files = new AppFiles(MainActivity.this, bridge);

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            return files.answer(request.getUrl());
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            if (AppFiles.isOurs(request.getUrl())) return false;
            bridge.openUrl(request.getUrl().toString());
            return true;
        }

        // Out of memory, for one: start the page again. It offers the last
        // copy of the open design. If that keeps happening, ask first.
        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            if (view == web) {
                root.removeView(web);
                web.destroy();
                web = null;
                long now = SystemClock.elapsedRealtime();
                crashes = now - lastCrash < 5 * 60_000 ? crashes + 1 : 1;
                lastCrash = now;
                Log.w("ShaperBuild", "the page stopped, " + (detail.didCrash() ? "crash" : "out of memory"));
                if (crashes < 3) {
                    showPage();
                } else {
                    TextView text = say(R.string.stopped);
                    text.setOnClickListener((v) -> {
                        crashes = 0;
                        root.removeView(text);
                        showPage();
                    });
                }
            }
            return true;
        }
    }

    private class Picker extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (picking != null) picking.onReceiveValue(null);
            picking = callback;
            // Android doesn't know types like STEP: everything can be picked.
            Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("*/*")
                    .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
            try {
                startActivityForResult(pick, PICK_FILES);
            } catch (ActivityNotFoundException e) {
                picking = null;
                return false;
            }
            return true;
        }
    }
}
