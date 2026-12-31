package app.rupok.board;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Message;
import android.provider.DocumentsContract;
import android.util.Base64;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ServiceWorkerClient;
import android.webkit.ServiceWorkerController;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebMessage;
import android.webkit.WebMessagePort;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Rupok for Android: the web board (apps/board) full screen in a WebView.
 *
 * The board is bundled in the APK and served at its real address,
 * https://rupok.app/board/, so it starts without internet and Rupok Cloud,
 * storage and embeds behave as on the web. The site's own service worker then
 * keeps the board up to date (docs/offline.md).
 */
public final class MainActivity extends Activity {
    static final String ORIGIN = "https://rupok.app";
    private static final String BOARD = ORIGIN + "/board/";
    /** The board's CSS needs color-mix(): Chromium 111. */
    private static final int MIN_WEBVIEW = 111;
    private static final int PICK_FILES = 1;
    private static final int SAVE_FILE = 2;

    private WebView web;
    private String shellJs;
    private ValueCallback<Uri[]> picking;
    // Kept so the port is not garbage collected while the page uses it.
    private WebMessagePort port;
    private String saveName;
    private String saveMime;
    private OutputStream saveOut;
    private CloudSignIn signIn;

    // ---------------------------------------------------------------- set-up

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        FrameLayout root = new FrameLayout(this);
        // The bars are hidden, so this is the on-screen keyboard's height:
        // keep the text being typed above it.
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            v.setPadding(0, 0, 0, insets.getSystemWindowInsetBottom());
            return insets.consumeSystemWindowInsets();
        });
        setContentView(root);
        try {
            shellJs = new String(CloudSignIn.readAll(getAssets().open("shell.js")), "UTF-8");
            web = new WebView(this);
        } catch (IOException | RuntimeException e) { // no WebView on this device
            webViewProblem("This device has no Android System WebView. Install it to use Rupok.", false);
            return;
        }
        root.addView(web);
        web.requestFocus(); // keys, and Back (Escape), reach the board before the first touch
        setUpWebView();
        int version = webViewVersion();
        if (version > 0 && version < MIN_WEBVIEW) {
            webViewProblem("This board has Android System WebView " + version + ". Rupok needs " + MIN_WEBVIEW
                    + " or newer. Update \"Android System WebView\", then open Rupok again.", true);
        } else {
            web.loadUrl(BOARD);
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void setUpWebView() {
        // RUPOK_DEBUG=1 builds: chrome://inspect and test/emulator.mjs.
        WebView.setWebContentsDebuggingEnabled((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setMediaPlaybackRequiresUserGesture(false); // replay, narration, writing sounds
        s.setSupportMultipleWindows(true); // onCreateWindow
        s.setUseWideViewPort(true);
        s.setTextZoom(100); // the system font size would break the board's layout
        // Partner panels sign in with their own cookies in a frame.
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true);
        web.setBackgroundColor(getColor(R.color.board));
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);

        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                return bundled(r);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                if (!r.isForMainFrame()) return false;
                Uri u = r.getUrl();
                if (!isRupok(u)) return openOutside(u);
                if (!"/api/v1/auth/google/start".equals(u.getPath())) return false;
                startSignIn(u);
                return true;
            }

            @Override
            public void onPageFinished(WebView v, String url) {
                if (isRupok(Uri.parse(url))) connectShell();
            }

            @Override
            public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                recreate(); // out of memory: start the board again, not a dead screen
                return true;
            }
        });
        // The service worker must see the live site to find updates; only
        // files that never change under one name come from the APK.
        ServiceWorkerController.getInstance().setServiceWorkerClient(new ServiceWorkerClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebResourceRequest r) {
                String p = String.valueOf(r.getUrl().getPath());
                return p.startsWith("/assets/") || p.startsWith("/rupoklib/") ? bundled(r) : null;
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                return pickFiles(cb, p);
            }

            /** Links that open a new tab: in the device's browser. */
            @Override
            public boolean onCreateWindow(WebView v, boolean dialog, boolean gesture, Message result) {
                if (!gesture) return false;
                WebView popup = new WebView(MainActivity.this);
                popup.setWebViewClient(new WebViewClient() {
                    @Override
                    public boolean shouldOverrideUrlLoading(WebView p, WebResourceRequest r) {
                        openOutside(r.getUrl());
                        web.post(p::destroy); // not from inside its own callback
                        return true;
                    }
                });
                ((WebView.WebViewTransport) result.obj).setWebView(popup);
                result.sendToTarget();
                return true;
            }
        });
    }

    private int webViewVersion() {
        Matcher m = Pattern.compile("Chrome/(\\d+)").matcher(web.getSettings().getUserAgentString());
        return m.find() ? Integer.parseInt(m.group(1)) : 0;
    }

    private void webViewProblem(String text, boolean canTry) {
        AlertDialog.Builder b = new AlertDialog.Builder(this)
                .setTitle("Update needed")
                .setMessage(text)
                .setCancelable(false)
                .setPositiveButton("Update", (d, w) -> {
                    openOutside(Uri.parse("https://play.google.com/store/apps/details?id=com.google.android.webview"));
                    finish();
                });
        if (canTry) b.setNegativeButton("Try anyway", (d, w) -> web.loadUrl(BOARD));
        b.show();
    }

    // ------------------------------------------------------------ the bundle

    private static boolean isRupok(Uri u) {
        return "https".equals(u.getScheme()) && "rupok.app".equals(u.getHost());
    }

    /** The APK's copy of a board file, or null to use the network. */
    private WebResourceResponse bundled(WebResourceRequest r) {
        Uri u = r.getUrl();
        String path = u.getPath();
        if (path == null || !"GET".equals(r.getMethod()) || !isRupok(u)) return null;
        if (path.equals("/board") || path.equals("/board/")) path = "/board/index.html";
        InputStream in;
        try {
            in = getAssets().open("www" + path);
        } catch (IOException notBundled) {
            return null;
        }
        String mime = mimeOf(path);
        boolean text = mime.startsWith("text/") || mime.endsWith("json") || mime.endsWith("xml");
        // Smart Objects run in opaque-origin frames and need CORS here, as in
        // apps/board/public/_headers.
        Map<String, String> headers = path.startsWith("/rupoklib/")
                ? Collections.singletonMap("Access-Control-Allow-Origin", "*")
                : Collections.emptyMap();
        return new WebResourceResponse(mime, text ? "utf-8" : null, 200, "OK", headers, in);
    }

    private static String mimeOf(String path) {
        switch (path.substring(path.lastIndexOf('.') + 1)) {
            case "html": return "text/html";
            case "js": case "mjs": return "text/javascript";
            case "css": return "text/css";
            case "txt": case "md": return "text/plain";
            case "json": return "application/json";
            case "webmanifest": return "application/manifest+json";
            case "wasm": return "application/wasm";
            case "svg": return "image/svg+xml";
            case "png": return "image/png";
            case "webp": return "image/webp";
            case "woff2": return "font/woff2";
            case "woff": return "font/woff";
            case "ttf": return "font/ttf";
            case "mp3": return "audio/mpeg";
            default: return "application/octet-stream";
        }
    }

    // ---------------------------------------------------------------- opening

    private boolean pickFiles(ValueCallback<Uri[]> cb, WebChromeClient.FileChooserParams p) {
        if (picking != null) picking.onReceiveValue(null);
        picking = cb;
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE)
                .setType("*/*")
                .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE);
        // Android has no type for .rpk: filter only when every entry is a MIME type.
        List<String> types = new ArrayList<>();
        boolean allMime = true;
        for (String t : p.getAcceptTypes()) {
            if (t.isEmpty()) continue;
            types.add(t);
            allMime &= t.contains("/");
        }
        if (allMime && !types.isEmpty()) i.putExtra(Intent.EXTRA_MIME_TYPES, types.toArray(new String[0]));
        try {
            startActivityForResult(i, PICK_FILES);
            return true;
        } catch (ActivityNotFoundException e) {
            picking = null;
            toast("This device has no file picker.");
            return false;
        }
    }

    /** Open a link in another app. Always handled: it never loads in the board. */
    private boolean openOutside(Uri u) {
        String scheme = u.getScheme();
        if (!"https".equals(scheme) && !"http".equals(scheme) && !"mailto".equals(scheme)) return true;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, u));
        } catch (ActivityNotFoundException e) {
            toast("This device has no browser to open " + u.getHost());
        }
        return true;
    }

    // ----------------------------------------------------------------- saving

    /** Give the board page the private port it sends files to save over (shell.js). */
    private void connectShell() {
        web.evaluateJavascript(shellJs, first -> {
            if (!"true".equals(first)) return;
            WebMessagePort[] ends = web.createWebMessageChannel();
            port = ends[0];
            port.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
                @Override
                public void onMessage(WebMessagePort p, WebMessage m) {
                    onShellMessage(m.getData());
                }
            });
            web.postWebMessage(new WebMessage("rupok-shell", new WebMessagePort[] {ends[1]}), Uri.parse(ORIGIN));
        });
    }

    private File saveTemp() {
        return new File(getCacheDir(), "save.tmp");
    }

    /** "N<mime>\n<name>", then "D<base64>" pieces, then "E". */
    private void onShellMessage(String m) {
        if (m == null || m.isEmpty()) return;
        try {
            switch (m.charAt(0)) {
                case 'N':
                    int nl = m.indexOf('\n');
                    saveMime = m.substring(1, nl);
                    saveName = m.substring(nl + 1);
                    if (saveOut != null) saveOut.close(); // left by a page that reloaded
                    saveOut = new FileOutputStream(saveTemp());
                    break;
                case 'D':
                    if (saveOut != null) saveOut.write(Base64.decode(m.substring(1), Base64.DEFAULT));
                    break;
                case 'E':
                    if (saveOut == null) { // an earlier piece failed
                        saveDone(null);
                        return;
                    }
                    saveOut.close();
                    saveOut = null;
                    startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                            .addCategory(Intent.CATEGORY_OPENABLE)
                            .setType(saveMime)
                            .putExtra(Intent.EXTRA_TITLE, saveName), SAVE_FILE);
                    break;
                default:
            }
        } catch (IOException e) {
            saveOut = null; // 'E' reports back to the page
            toast("Could not save " + saveName + ": " + e.getMessage());
        } catch (ActivityNotFoundException e) {
            saveDone("This device has no file picker, so " + saveName + " was not saved.");
        }
    }

    private void writeSaved(Uri to) {
        new Thread(() -> { // a USB stick can be slow
            String result;
            try (InputStream in = new FileInputStream(saveTemp());
                 OutputStream out = getContentResolver().openOutputStream(to, "wt")) {
                CloudSignIn.copy(in, out);
                result = "Saved " + saveName;
            } catch (IOException | RuntimeException e) {
                result = "Could not save " + saveName + ": " + e.getMessage();
                try {
                    DocumentsContract.deleteDocument(getContentResolver(), to); // half a file
                } catch (IOException | RuntimeException ignored) {
                    // the message above says it failed
                }
            }
            String text = result;
            runOnUiThread(() -> saveDone(text));
        }).start();
    }

    private void saveDone(String text) {
        saveTemp().delete();
        if (text != null) toast(text);
        if (port != null) port.postMessage(new WebMessage("done")); // the page may send the next file
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        if (request == PICK_FILES && picking != null) {
            picking.onReceiveValue(result == RESULT_OK && data != null ? uris(data) : null);
            picking = null;
        } else if (request == SAVE_FILE) {
            Uri to = result == RESULT_OK && data != null ? data.getData() : null;
            if (to == null) saveDone("Not saved");
            else if (!saveTemp().exists()) saveDone("Android closed Rupok before the file was saved. Save it again.");
            else writeSaved(to);
        }
    }

    private static Uri[] uris(Intent data) {
        ClipData clip = data.getClipData();
        if (clip == null) return data.getData() == null ? null : new Uri[] {data.getData()};
        Uri[] all = new Uri[clip.getItemCount()];
        for (int i = 0; i < all.length; i++) all[i] = clip.getItemAt(i).getUri();
        return all;
    }

    // ---------------------------------------------------------------- sign-in

    /** Google refuses to sign in inside a WebView: use the browser (CloudSignIn). */
    private void startSignIn(Uri start) {
        if (signIn != null) signIn.cancel();
        String back = start.getQueryParameter("return_to");
        String to = ORIGIN + (back != null && back.startsWith("/") ? back : "/board/");
        toast("Sign in with the browser, then come back to Rupok.");
        signIn = new CloudSignIn(start.getQueryParameter("role")) {
            @Override
            void openBrowser(String url) {
                runOnUiThread(() -> openOutside(Uri.parse(url)));
            }

            @Override
            void signedIn(String cookie) {
                runOnUiThread(() -> {
                    CookieManager.getInstance().setCookie(ORIGIN, cookie, ok -> web.loadUrl(to));
                });
            }

            @Override
            void failed(String why) {
                runOnUiThread(() -> toast("Sign-in failed: " + why));
            }
        };
        signIn.start();
    }

    // ----------------------------------------------------------------- window

    @Override
    public void onWindowFocusChanged(boolean focus) {
        super.onWindowFocusChanged(focus);
        if (focus) {
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
        }
    }

    /** Back closes what is open on the board (Escape); it never leaves the class. */
    @Override
    public void onBackPressed() {
        if (web == null) {
            super.onBackPressed();
        } else if (web.getUrl() != null && !web.getUrl().startsWith(BOARD) && web.canGoBack()) {
            web.goBack();
        } else {
            web.dispatchKeyEvent(new KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_ESCAPE));
            web.dispatchKeyEvent(new KeyEvent(KeyEvent.ACTION_UP, KeyEvent.KEYCODE_ESCAPE));
        }
    }

    @Override
    protected void onStop() {
        super.onStop();
        CookieManager.getInstance().flush();
    }

    @Override
    protected void onDestroy() {
        if (signIn != null) signIn.cancel();
        if (web != null) web.destroy();
        super.onDestroy();
    }

    // ---------------------------------------------------------------- helpers

    private void toast(String text) {
        Toast.makeText(this, text, Toast.LENGTH_LONG).show();
    }
}
