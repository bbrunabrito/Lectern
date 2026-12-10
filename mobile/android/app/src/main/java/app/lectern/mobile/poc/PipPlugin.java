package app.lectern.mobile.poc;

import android.app.Activity;
import android.app.PictureInPictureParams;
import android.content.pm.PackageManager;
import android.os.Build;
import android.util.Rational;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

// Miniatura flutuante (picture-in-picture) do player.
// O WebView não tem o PiP do HTML, então quem encolhe é a Activity inteira; a página esconde os controles.
@CapacitorPlugin(name = "Pip")
public class PipPlugin extends Plugin {
    // true enquanto há um vídeo tocando: só aí sair do app (botão Home) vira miniatura.
    private boolean armed = false;
    private int ratioW = 16;
    private int ratioH = 9;

    private boolean supported() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            && getContext().getPackageManager().hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE);
    }

    private PictureInPictureParams params() {
        // O Android só aceita proporções entre 1:2.39 e 2.39:1.
        double r = (double) ratioW / ratioH;
        Rational ratio = r > 2.39 ? new Rational(239, 100) : r < 1 / 2.39 ? new Rational(100, 239) : new Rational(ratioW, ratioH);
        PictureInPictureParams.Builder b = new PictureInPictureParams.Builder().setAspectRatio(ratio);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) b.setAutoEnterEnabled(armed);
        return b.build();
    }

    private boolean enterNow() {
        if (!supported()) return false;
        try {
            return getActivity().enterPictureInPictureMode(params());
        } catch (Exception e) {
            return false;
        }
    }

    @PluginMethod
    public void isSupported(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("supported", supported());
        call.resolve(ret);
    }

    // A página avisa se há vídeo tocando e qual a proporção dele.
    @PluginMethod
    public void setState(PluginCall call) {
        armed = Boolean.TRUE.equals(call.getBoolean("active", false));
        int w = call.getInt("width", 0);
        int h = call.getInt("height", 0);
        if (w > 0 && h > 0) { ratioW = w; ratioH = h; }
        if (supported()) {
            Activity a = getActivity();
            a.runOnUiThread(() -> {
                try { a.setPictureInPictureParams(params()); } catch (Exception ignored) {}
            });
        }
        call.resolve();
    }

    @PluginMethod
    public void enter(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            JSObject ret = new JSObject();
            ret.put("entered", enterNow());
            call.resolve(ret);
        });
    }

    // Chamado pela Activity quando o usuário sai do app (Home/recentes).
    // No Android 12+ o próprio sistema entra na miniatura (setAutoEnterEnabled).
    void onUserLeave() {
        if (armed && Build.VERSION.SDK_INT < Build.VERSION_CODES.S) enterNow();
    }

    // closed = a miniatura foi fechada (e não expandida de volta): a página pausa o vídeo.
    void onModeChanged(boolean inPip, boolean closed) {
        JSObject data = new JSObject();
        data.put("active", inPip);
        data.put("closed", closed);
        notifyListeners("pipChange", data, true);
    }
}
