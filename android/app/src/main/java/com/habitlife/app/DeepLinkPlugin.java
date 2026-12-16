package com.habitlife.app;

import android.content.Intent;
import android.net.Uri;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "DeepLinkPlugin")
public class DeepLinkPlugin extends Plugin {
    private static DeepLinkPlugin instance;
    private static String pendingUrl;

    @Override
    public void load() {
        instance = this;
        Intent intent = getActivity() != null ? getActivity().getIntent() : null;
        captureIntent(intent);
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        captureIntent(intent);
    }

    public static void captureIntent(Intent intent) {
        if (intent == null) return;
        Uri data = intent.getData();
        if (data == null) return;
        String url = data.toString();
        if (!url.startsWith("com.habitlife.app://")) return;

        pendingUrl = url;
        if (instance != null) {
            JSObject ret = new JSObject();
            ret.put("url", url);
            instance.notifyListeners("deepLinkOpen", ret, true);
        }
    }

    @PluginMethod
    public void getInitialUrl(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("url", pendingUrl);
        pendingUrl = null;
        call.resolve(ret);
    }
}
