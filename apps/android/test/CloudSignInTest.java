package app.rupok.board;

import com.sun.net.httpserver.HttpServer;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Base64;
import java.util.concurrent.*;

/** The whole sign-in against a fake cloud. Run with test/run.sh. */
class CloudSignInTest {
    static final String TOKEN = "tok_" + "x".repeat(40);

    public static void main(String[] a) throws Exception {
        BlockingQueue<String> started = new LinkedBlockingQueue<>(), done = new LinkedBlockingQueue<>(), posted = new LinkedBlockingQueue<>();
        HttpServer cloud = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        cloud.createContext("/api/v1/auth/native/token", x -> {
            posted.add(x.getRequestMethod() + " " + new String(x.getRequestBody().readAllBytes()));
            byte[] b = ("{\"token\":\"" + TOKEN + "\",\"token_type\":\"Bearer\"}").getBytes();
            x.sendResponseHeaders(200, b.length);
            x.getResponseBody().write(b);
            x.close();
        });
        cloud.start();
        CloudSignIn s = new CloudSignIn("http://127.0.0.1:" + cloud.getAddress().getPort(), "teacher") {
            void openBrowser(String url) { started.add(url); }
            void signedIn(String cookie) { done.add(cookie); }
            void failed(String why) { done.add("FAILED " + why); }
        };
        s.start();
        String q = URI.create(started.poll(5, TimeUnit.SECONDS)).getQuery();
        String port = get(q, "port"), state = get(q, "state"), challenge = get(q, "challenge");
        check(q.endsWith("&role=teacher") && challenge.length() == 43 && state.length() >= 16, q);
        String cb = "http://127.0.0.1:" + port;
        new Socket("127.0.0.1", Integer.parseInt(port)).close(); // a browser's spare connection
        check(status(cb + "/favicon.ico") == 404, "other paths");
        check(status(cb + "/callback?code=stolen&state=wrongwrongwrongwrong") == 404, "wrong state");
        check(status(cb + "/callback?code=good-code_1&state=" + state) == 200, "right state");
        String cookie = done.poll(5, TimeUnit.SECONDS);
        check(cookie.startsWith("__Host-rupok_session=" + TOKEN + "; Path=/;") && cookie.contains("Secure"), cookie);
        String body = posted.poll();
        check(body.startsWith("POST {\"code\":\"good-code_1\","), body);
        String verifier = body.replaceAll(".*\"verifier\":\"([^\"]+)\".*", "$1");
        check(verifier.length() == 43, verifier);
        check(challenge.equals(Base64.getUrlEncoder().withoutPadding().encodeToString(
                MessageDigest.getInstance("SHA-256").digest(verifier.getBytes(StandardCharsets.US_ASCII)))), "PKCE challenge");

        // Cancelling ends quietly.
        CloudSignIn c = new CloudSignIn("http://127.0.0.1:1", null) {
            void openBrowser(String url) { started.add(url); }
            void signedIn(String cookie) { done.add(cookie); }
            void failed(String why) { done.add(why); }
        };
        c.start();
        started.poll(5, TimeUnit.SECONDS);
        c.cancel();
        c.join(5000);
        check(!c.isAlive() && done.isEmpty(), "cancel");
        cloud.stop(0);
        System.out.println("CloudSignIn: ok");
    }

    static String get(String q, String k) {
        for (String p : q.split("&")) if (p.startsWith(k + "=")) return p.substring(k.length() + 1);
        return "";
    }

    static int status(String url) throws Exception {
        return ((HttpURLConnection) new URL(url).openConnection()).getResponseCode();
    }

    static void check(boolean ok, String what) {
        if (!ok) throw new AssertionError(what);
    }
}
