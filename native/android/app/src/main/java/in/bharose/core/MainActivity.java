package in.bharose.core;

import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(BharoseNativePlugin.class);
        super.onCreate(savedInstanceState);

        // Keep the web screens below the status bar and above the navigation bar.
        // The padding goes on the WebView's parent, so nothing inside the page can undo it.
        View web = getBridge().getWebView();
        View holder = (View) web.getParent();
        int bar = Color.BLACK;
        try { bar = getResources().getColor(getResources().getIdentifier("bharose_bar", "color", getPackageName()), getTheme()); } catch (Exception ignored) { }
        holder.setBackgroundColor(bar);
        WindowCompat.getInsetsController(getWindow(), holder).setAppearanceLightStatusBars(false);
        WindowCompat.getInsetsController(getWindow(), holder).setAppearanceLightNavigationBars(false);
        ViewCompat.setOnApplyWindowInsetsListener(holder, (v, insets) -> {
            Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime());
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            return WindowInsetsCompat.CONSUMED;
        });
        ViewCompat.requestApplyInsets(holder);

        BharoseNativePlugin.keepShared(this, getIntent());
        openLink(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        BharoseNativePlugin.keepShared(this, intent);
        openLink(intent);
    }

    // A link to this app's own web address opens that screen inside the app.
    // Anything else is refused here, so one Bharose app never opens another app's pages.
    private void openLink(Intent intent) {
        if (intent == null || !Intent.ACTION_VIEW.equals(intent.getAction()) || intent.getData() == null) return;
        String url = intent.getData().toString();
        String home = getBridge().getConfig().getServerUrl();
        if (home == null || !url.startsWith(home)) return;
        intent.setAction(null);
        getBridge().getWebView().post(() -> getBridge().getWebView().loadUrl(url));
    }
}
