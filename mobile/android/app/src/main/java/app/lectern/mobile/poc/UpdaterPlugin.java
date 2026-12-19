package app.lectern.mobile.poc;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;

// Atualização dentro do app: baixa o APK da release, confere (pacote, versão e SHA-256 quando informado) e abre o instalador do Android.
// O Android sempre pede a confirmação do usuário e só aceita a atualização se a assinatura for a mesma do app instalado.
@CapacitorPlugin(name = "Updater")
public class UpdaterPlugin extends Plugin {
    private volatile boolean busy = false;

    private File apkFile() {
        File dir = new File(getContext().getCacheDir(), "updates");
        if (!dir.exists()) dir.mkdirs();
        return new File(dir, "Lectern.apk");
    }

    // Só baixa de endereços do GitHub (a release) ou da hospedagem do projeto, sempre por HTTPS.
    private static boolean allowed(URL u) {
        String h = u.getHost().toLowerCase();
        return "https".equals(u.getProtocol()) && (h.equals("github.com") || h.endsWith(".github.com") || h.endsWith(".githubusercontent.com") || h.equals("lectern-sync-wa.web.app"));
    }

    @PluginMethod
    public void canInstall(PluginCall call) {
        JSObject r = new JSObject();
        boolean can = Build.VERSION.SDK_INT < Build.VERSION_CODES.O || getContext().getPackageManager().canRequestPackageInstalls();
        r.put("can", can);
        call.resolve(r);
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        try {
            Intent i = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            call.resolve();
        } catch (Exception e) {
            call.reject("sem tela de permissão");
        }
    }

    @PluginMethod
    public void download(final PluginCall call) {
        final String url = call.getString("url");
        final String sha = call.getString("sha256");
        if (url == null) { call.reject("sem endereço"); return; }
        if (busy) { call.reject("já está baixando"); return; }
        busy = true;
        new Thread(() -> {
            File part = new File(apkFile().getPath() + ".part");
            try {
                URL u = new URL(url);
                HttpURLConnection c = null;
                for (int hop = 0; hop < 6; hop++) {
                    if (!allowed(u)) throw new Exception("endereço não permitido");
                    c = (HttpURLConnection) u.openConnection();
                    c.setInstanceFollowRedirects(false);
                    c.setConnectTimeout(15000);
                    c.setReadTimeout(30000);
                    int code = c.getResponseCode();
                    if (code >= 300 && code < 400) { u = new URL(u, c.getHeaderField("Location")); c.disconnect(); continue; }
                    if (code != 200) throw new Exception("http " + code);
                    break;
                }
                if (c == null || c.getResponseCode() != 200) throw new Exception("sem resposta");
                long total = c.getContentLengthLong();
                MessageDigest md = MessageDigest.getInstance("SHA-256");
                long got = 0, lastTick = 0;
                try (InputStream in = c.getInputStream(); FileOutputStream out = new FileOutputStream(part)) {
                    byte[] buf = new byte[64 * 1024];
                    int n;
                    while ((n = in.read(buf)) > 0) {
                        out.write(buf, 0, n);
                        md.update(buf, 0, n);
                        got += n;
                        long now = System.currentTimeMillis();
                        if (now - lastTick > 150) {
                            lastTick = now;
                            JSObject p = new JSObject();
                            p.put("received", got);
                            p.put("total", total);
                            notifyListeners("progress", p);
                        }
                    }
                }
                if (sha != null && !sha.isEmpty()) {
                    StringBuilder hex = new StringBuilder();
                    for (byte b : md.digest()) hex.append(String.format("%02x", b));
                    if (!hex.toString().equalsIgnoreCase(sha.trim())) throw new Exception("arquivo não confere (SHA-256)");
                }
                // tem que ser o próprio Lectern e uma versão mais nova que a instalada
                PackageManager pm = getContext().getPackageManager();
                PackageInfo info = pm.getPackageArchiveInfo(part.getPath(), 0);
                if (info == null || !getContext().getPackageName().equals(info.packageName)) throw new Exception("não é o Lectern");
                long newCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? info.getLongVersionCode() : info.versionCode;
                PackageInfo cur = pm.getPackageInfo(getContext().getPackageName(), 0);
                long curCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? cur.getLongVersionCode() : cur.versionCode;
                if (newCode <= curCode) throw new Exception("já está na versão mais nova");
                File dest = apkFile();
                if (dest.exists()) dest.delete();
                if (!part.renameTo(dest)) throw new Exception("não deu para guardar o arquivo");
                JSObject r = new JSObject();
                r.put("size", got);
                r.put("versionCode", newCode);
                call.resolve(r);
            } catch (Exception e) {
                part.delete();
                call.reject(e.getMessage() == null ? "falha no download" : e.getMessage());
            } finally {
                busy = false;
            }
        }).start();
    }

    @PluginMethod
    public void install(PluginCall call) {
        try {
            File f = apkFile();
            if (!f.exists()) { call.reject("sem arquivo baixado"); return; }
            Context ctx = getContext();
            Uri uri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", f);
            Intent i = new Intent(Intent.ACTION_VIEW);
            i.setDataAndType(uri, "application/vnd.android.package-archive");
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(i);
            call.resolve();
        } catch (Exception e) {
            call.reject(e.getMessage() == null ? "não abriu o instalador" : e.getMessage());
        }
    }
}
