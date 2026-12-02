package com.ateliertavern.furry;

import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import androidx.activity.OnBackPressedCallback;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(AtelierHttpPlugin.class);
        super.onCreate(savedInstanceState);

        // Take sole ownership of edge-to-edge system bar + IME insets so Android never
        // double-resizes the window on top of our padding (fixes giant white blank band above keyboard).
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);

        // Clean light status/navigation bar with dark readable icons
        int surfaceBg = Color.parseColor("#F5F5F7");
        getWindow().setStatusBarColor(surfaceBg);
        getWindow().setNavigationBarColor(surfaceBg);
        WindowInsetsControllerCompat controller =
            WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (controller != null) {
            controller.setAppearanceLightStatusBars(true);
            controller.setAppearanceLightNavigationBars(true);
        }

        // Apply exact Android system bar + notch cutout + IME insets padding to root content view
        // so the top navigation bar is NEVER covered by the status bar/time/notification icons
        // even on Android 15/16 devices that enforce edge-to-edge rendering.
        View content = findViewById(android.R.id.content);
        if (content != null) {
            content.setBackgroundColor(surfaceBg);
            ViewCompat.setOnApplyWindowInsetsListener(content, (v, windowInsets) -> {
                Insets sysBars = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars()
                        | WindowInsetsCompat.Type.displayCutout()
                );
                Insets ime = windowInsets.getInsets(WindowInsetsCompat.Type.ime());
                int bottomInset = Math.max(sysBars.bottom, ime.bottom);
                v.setPadding(sysBars.left, sysBars.top, sysBars.right, bottomInset);
                return WindowInsetsCompat.CONSUMED;
            });
            ViewCompat.requestApplyInsets(content);
        }

        // Intercept Android system back button / predictive back gesture and route into WebView UI stack
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (getBridge() != null && getBridge().getWebView() != null) {
                    getBridge().getWebView().post(() ->
                        getBridge().getWebView().evaluateJavascript(
                            "window.dispatchEvent(new CustomEvent('atelier-android-back'))",
                            null
                        )
                    );
                } else {
                    moveTaskToBack(true);
                }
            }
        });
    }
}
