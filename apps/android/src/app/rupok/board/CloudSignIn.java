package app.rupok.board;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Rupok Cloud sign-in through the device's browser (RFC 8252: loopback
 * redirect, PKCE), the desktop app's flow: see apps/board/src/cloud/desktop.ts
 * and apps/desktop/src/cloud_auth.rs. The token it returns is an ordinary
 * session, so the app keeps it as the site's own session cookie.
 *
 * Plain Java with no Android classes: test/CloudSignInTest.java runs it.
 */
abstract class CloudSignIn extends Thread {
    private static final int WAIT_MS = 10 * 60 * 1000; // the server's own limit
    private static final Pattern CALLBACK = Pattern.compile("GET /callback\\?(\\S*) HTTP/1\\.[01]");
    private static final Pattern TOKEN = Pattern.compile("\"token\"\\s*:\\s*\"([A-Za-z0-9_-]{20,128})\"");

    private final String origin;
    private final String role;
    private volatile ServerSocket server;
    private volatile boolean cancelled;

    CloudSignIn(String role) {
        this("https://rupok.app", role);
    }

    CloudSignIn(String origin, String role) {
        this.origin = origin;
        this.role = "student".equals(role) || "teacher".equals(role) ? role : null;
    }

    abstract void openBrowser(String url);

    abstract void signedIn(String cookie);

    abstract void failed(String why);

    void cancel() {
        cancelled = true;
        try {
            if (server != null) server.close();
        } catch (IOException ignored) {
            // closing is all we wanted
        }
    }

    @Override
    public void run() {
        try (ServerSocket s = new ServerSocket(0, 8, InetAddress.getByName("127.0.0.1"))) {
            server = s;
            if (cancelled) return;
            s.setSoTimeout(WAIT_MS);
            String verifier = random(32);
            String state = random(16);
            String challenge = b64url(MessageDigest.getInstance("SHA-256").digest(verifier.getBytes(StandardCharsets.US_ASCII)));
            openBrowser(origin + "/api/v1/auth/native/start?challenge=" + challenge + "&port=" + s.getLocalPort()
                    + "&state=" + state + (role == null ? "" : "&role=" + role));
            String token = exchange(waitForCode(s, state), verifier);
            if (!cancelled) {
                signedIn("__Host-rupok_session=" + token + "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000");
            }
        } catch (IOException | GeneralSecurityException e) {
            if (!cancelled) failed(e.getMessage());
        }
    }

    /** Serve the loopback port until the browser brings the code for this `state`. */
    private static String waitForCode(ServerSocket s, String state) throws IOException {
        while (true) {
            try (Socket c = s.accept()) {
                String code = null;
                try {
                    c.setSoTimeout(5000); // browsers open spare connections and send nothing
                    String line = new BufferedReader(new InputStreamReader(c.getInputStream(), StandardCharsets.US_ASCII), 4096).readLine();
                    Matcher m = CALLBACK.matcher(line == null ? "" : line);
                    if (m.matches() && state.equals(param(m.group(1), "state"))) code = param(m.group(1), "code");
                    String page = code == null ? "Not found" : "<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width'>"
                            + "<title>Rupok</title><body style='font:20px system-ui;text-align:center;margin-top:20vh'>"
                            + "<h1>You are signed in</h1><p>Go back to the Rupok app.</p>";
                    byte[] body = page.getBytes(StandardCharsets.UTF_8);
                    OutputStream out = c.getOutputStream();
                    out.write(("HTTP/1.1 " + (code == null ? "404 Not Found" : "200 OK") + "\r\nContent-Type: text/html; charset=utf-8\r\n"
                            + "Content-Length: " + body.length + "\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
                    out.write(body);
                    out.flush();
                } catch (IOException e) {
                    // One bad connection; with a code we can still sign in.
                }
                if (code != null) return code;
            }
        }
    }

    /** A base64url query value, or null (anything else is not ours). */
    private static String param(String query, String name) {
        Matcher m = Pattern.compile("(?:^|&)" + name + "=([A-Za-z0-9_-]{1,128})(?:&|$)").matcher(query);
        return m.find() ? m.group(1) : null;
    }

    private String exchange(String code, String verifier) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(origin + "/api/v1/auth/native/token").openConnection();
        try {
            c.setConnectTimeout(15000);
            c.setReadTimeout(15000);
            c.setDoOutput(true); // POST
            c.setRequestProperty("Content-Type", "application/json");
            try (OutputStream out = c.getOutputStream()) {
                out.write(("{\"code\":\"" + code + "\",\"verifier\":\"" + verifier + "\"}").getBytes(StandardCharsets.US_ASCII));
            }
            if (c.getResponseCode() != 200) throw new IOException("the server answered " + c.getResponseCode());
            Matcher m = TOKEN.matcher(new String(readAll(c.getInputStream()), StandardCharsets.UTF_8));
            if (!m.find()) throw new IOException("the server sent no session");
            return m.group(1);
        } finally {
            c.disconnect();
        }
    }

    private static String random(int bytes) {
        byte[] b = new byte[bytes];
        new SecureRandom().nextBytes(b);
        return b64url(b);
    }

    private static String b64url(byte[] b) {
        // java.util.Base64 needs Android 8; the app runs from Android 7.
        String abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
        StringBuilder s = new StringBuilder();
        for (int i = 0; i < b.length; i += 3) {
            int n = (b[i] & 255) << 16 | (i + 1 < b.length ? (b[i + 1] & 255) << 8 : 0) | (i + 2 < b.length ? b[i + 2] & 255 : 0);
            for (int k = 0; k < Math.min(4, (b.length - i) * 8 / 6 + 1); k++) s.append(abc.charAt(n >> (18 - 6 * k) & 63));
        }
        return s.toString();
    }

    static void copy(InputStream in, OutputStream out) throws IOException {
        byte[] buf = new byte[64 * 1024];
        for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
    }

    static byte[] readAll(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        copy(in, out);
        in.close();
        return out.toByteArray();
    }
}
