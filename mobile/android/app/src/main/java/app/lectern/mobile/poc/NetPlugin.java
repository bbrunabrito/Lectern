package app.lectern.mobile.poc;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

// Tipo da conexão. O WebView devolve navigator.connection.type = "unknown" mesmo no Wi-Fi, então quem sabe é o Android.
// "wifi" = Wi-Fi ou cabo e sem tarifa por uso (roteador de celular conta como dados móveis).
@CapacitorPlugin(name = "Net")
public class NetPlugin extends Plugin {
    @PluginMethod
    public void status(PluginCall call) {
        boolean wifi = false;
        try {
            ConnectivityManager cm = (ConnectivityManager) getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
            Network n = cm == null ? null : cm.getActiveNetwork();
            NetworkCapabilities c = n == null ? null : cm.getNetworkCapabilities(n);
            if (c != null) {
                boolean link = c.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) || c.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET);
                wifi = link && c.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED);
            }
        } catch (Exception ignored) { }
        JSObject r = new JSObject();
        r.put("wifi", wifi);
        call.resolve(r);
    }
}
