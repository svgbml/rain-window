package rainwindow;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;

/** The newest app is on the branch "program" of the public repository. */
final class Release {
    private static final String FOLDER = "https://raw.githubusercontent.com/svgbml/rain-window/program/";
    private static final int LIMIT = 20 * 1024 * 1024;

    private Release() {}

    /** Downloads an app and only returns it if the checksum is right. */
    static byte[] fetch(String version, String sha256) throws IOException {
        if (!version.matches("\\d+\\.\\d+\\.\\d+")) throw new IOException("version");
        HttpURLConnection c = (HttpURLConnection) new URL(FOLDER + "v" + version + ".apk").openConnection();
        c.setConnectTimeout(15000);
        c.setReadTimeout(30000);
        try {
            if (c.getResponseCode() != 200) throw new IOException("answer " + c.getResponseCode());
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            try (InputStream in = c.getInputStream()) {
                byte[] part = new byte[16384];
                for (int n; (n = in.read(part)) > 0; ) {
                    out.write(part, 0, n);
                    if (out.size() > LIMIT) throw new IOException("too large");
                }
            }
            byte[] all = out.toByteArray();
            if (!sum(all).equalsIgnoreCase(sha256)) throw new IOException("checksum");
            return all;
        } finally { c.disconnect(); }
    }

    static String sum(byte[] b) {
        try {
            StringBuilder s = new StringBuilder();
            for (byte x : MessageDigest.getInstance("SHA-256").digest(b)) s.append(String.format("%02x", x));
            return s.toString();
        } catch (NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
    }
}
