package com.ateliertavern.furry;

import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.Canvas;
import android.graphics.ColorFilter;
import android.graphics.Paint;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.Drawable;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    private static final String PREFS_UI = "atelier_ui";
    private static final String KEY_IS_DARK = "is_dark";
    private static final String KEY_STATUS_COLOR = "status_color";
    private static final String KEY_NAV_COLOR = "nav_color";

    private boolean currentIsDark = false;
    private int currentStatusColor;
    private int currentNavColor;
    private int currentTopInset = 0;
    private int currentBottomInset = 0;
    private SystemBarsBackdropDrawable backdropDrawable;

    private static final class SystemBarsBackdropDrawable extends Drawable {
        private final Paint paint = new Paint();
        private int statusColor;
        private int navColor;
        private int topInset;
        private int bottomInset;

        SystemBarsBackdropDrawable(int statusColor, int navColor) {
            this.statusColor = statusColor;
            this.navColor = navColor;
        }

        void update(int statusColor, int navColor, int topInset, int bottomInset) {
            this.statusColor = statusColor;
            this.navColor = navColor;
            this.topInset = topInset;
            this.bottomInset = bottomInset;
            invalidateSelf();
        }

        @Override
        public void draw(@NonNull Canvas canvas) {
            Rect b = getBounds();
            paint.setColor(statusColor);
            canvas.drawRect(b.left, b.top, b.right, b.bottom, paint);
            if (bottomInset > 0) {
                paint.setColor(navColor);
                int top = Math.max(b.top + topInset, b.bottom - bottomInset);
                canvas.drawRect(b.left, top, b.right, b.bottom, paint);
            }
        }

        @Override
        public void setAlpha(int alpha) {}

        @Override
        public void setColorFilter(@Nullable ColorFilter colorFilter) {}

        @Override
        public int getOpacity() {
            return PixelFormat.OPAQUE;
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(AtelierHttpPlugin.class);
        super.onCreate(savedInstanceState);

        // This activity alone makes room for the system bars and the keyboard. The SystemBars plugin of
        // Capacitor would do it a second time (it pads the decor view by the height of the keyboard, and
        // hands the same insets on): then an empty band as high as the keyboard stands above it, over the
        // field one types in. So it is off in capacitor.config.ts: plugins.SystemBars.insetsHandling.
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);

        SharedPreferences prefs = getSharedPreferences(PREFS_UI, MODE_PRIVATE);
        boolean systemNight =
            (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                == Configuration.UI_MODE_NIGHT_YES;
        currentIsDark = prefs.contains(KEY_IS_DARK) ? prefs.getBoolean(KEY_IS_DARK, systemNight) : systemNight;
        int defaultStatus = getColor(currentIsDark ? R.color.atelier_dark_bg : R.color.atelier_launch_paper);
        int defaultNav = getColor(currentIsDark ? R.color.atelier_dark_surface : R.color.atelier_light_surface);
        currentStatusColor = prefs.getInt(KEY_STATUS_COLOR, defaultStatus);
        currentNavColor = prefs.getInt(KEY_NAV_COLOR, defaultNav);

        backdropDrawable = new SystemBarsBackdropDrawable(currentStatusColor, currentNavColor);

        // Apply exact Android system bar + notch cutout + IME insets padding to root content view
        // so the top navigation bar is NEVER covered by the status bar/time/notification icons
        // even on Android 15/16/17 devices that enforce edge-to-edge rendering.
        View content = findViewById(android.R.id.content);
        if (content != null) {
            content.setBackground(backdropDrawable);
            ViewCompat.setOnApplyWindowInsetsListener(content, (v, windowInsets) -> {
                Insets sysBars = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars()
                        | WindowInsetsCompat.Type.displayCutout()
                );
                Insets ime = windowInsets.getInsets(WindowInsetsCompat.Type.ime());
                int bottomInset = Math.max(sysBars.bottom, ime.bottom);
                currentTopInset = sysBars.top;
                currentBottomInset = bottomInset;
                if (backdropDrawable != null) {
                    backdropDrawable.update(currentStatusColor, currentNavColor, currentTopInset, currentBottomInset);
                }
                v.setPadding(sysBars.left, sysBars.top, sysBars.right, bottomInset);
                // The web view gets zeros and not CONSUMED: with CONSUMED it is not told at all, and keeps the
                // last insets it knew (https://issues.chromium.org/issues/461332423). From version 139 on it
                // would make its page smaller by them once more.
                return new WindowInsetsCompat.Builder(windowInsets)
                    .setInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout(), Insets.NONE)
                    .setInsets(WindowInsetsCompat.Type.ime(), Insets.NONE)
                    .setVisible(WindowInsetsCompat.Type.ime(), false)
                    .build();
            });
            ViewCompat.requestApplyInsets(content);
        }

        applySystemBars(currentIsDark, currentStatusColor, currentNavColor, false);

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

    @Override
    public void onResume() {
        super.onResume();
        applySystemBars(currentIsDark, currentStatusColor, currentNavColor, false);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            applySystemBars(currentIsDark, currentStatusColor, currentNavColor, false);
        }
    }

    public void applySystemBars(boolean isDark, int statusColor, int navColor, boolean persist) {
        currentIsDark = isDark;
        currentStatusColor = statusColor;
        currentNavColor = navColor;

        if (persist) {
            getSharedPreferences(PREFS_UI, MODE_PRIVATE)
                .edit()
                .putBoolean(KEY_IS_DARK, isDark)
                .putInt(KEY_STATUS_COLOR, statusColor)
                .putInt(KEY_NAV_COLOR, navColor)
                .apply();
        }

        Window window = getWindow();
        if (window == null) return;

        window.setBackgroundDrawable(new ColorDrawable(statusColor));
        View decor = window.getDecorView();
        decor.setBackgroundColor(statusColor);

        // On Android 9+ extend cleanly into punch-hole / cutout / fluid-cloud area
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = window.getAttributes();
            lp.layoutInDisplayCutoutMode =
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                    ? WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
                    : WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            window.setAttributes(lp);
            window.setNavigationBarDividerColor(navColor);
        }

        // Disable forced translucent scrim on gesture bar / status bar (Android 10+)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.setStatusBarContrastEnforced(false);
            window.setNavigationBarContrastEnforced(false);
        }

        // Pre-API 35 uses bar colors directly; API 35+ renders edge-to-edge over our backdropDrawable
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) {
            window.setStatusBarColor(statusColor);
            window.setNavigationBarColor(navColor);
        }

        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, decor);
        if (controller != null) {
            controller.setAppearanceLightStatusBars(!isDark);
            controller.setAppearanceLightNavigationBars(!isDark);
        }

        if (backdropDrawable != null) {
            backdropDrawable.update(statusColor, navColor, currentTopInset, currentBottomInset);
        }
        View content = findViewById(android.R.id.content);
        if (content != null) {
            if (backdropDrawable != null) {
                content.setBackground(backdropDrawable);
            } else {
                content.setBackgroundColor(statusColor);
            }
            content.invalidate();
        }
        if (getBridge() != null) {
            WebView webView = getBridge().getWebView();
            if (webView != null) {
                webView.setBackgroundColor(statusColor);
            }
        }
    }
}
