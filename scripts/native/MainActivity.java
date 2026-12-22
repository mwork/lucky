package com.getcapacitor.myapp;

import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.WebView;

import androidx.core.graphics.Insets;
import androidx.core.view.OnApplyWindowInsetsListener;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

/**
 * Draws the web page edge-to-edge: transparent status bar and navigation bar with light icons,
 * full-bleed content behind the cutout, and the real window insets pushed into the page's
 * --view-safe-* CSS variables (WebView builds before M136 report env(safe-area-inset-*) as 0).
 *
 * The Capacitor CLI copies this file into the app package and rewrites the package line to
 * the configured appId; keep the class name and package here as-is.
 */
public class MainActivity extends BridgeActivity {

    private static final String SAFE_AREA_STYLE_ID = "lucky-native-safe-area";

    // 已注入页面的安全区数值，单位 dp（CSS px）
    private int insetTop = -1;
    private int insetRight = -1;
    private int insetBottom = -1;
    private int insetLeft = -1;
    private int keyboardPx = -1;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        Window window = getWindow();
        WindowCompat.setDecorFitsSystemWindows(window, false);
        window.setStatusBarColor(Color.TRANSPARENT);
        window.setNavigationBarColor(Color.TRANSPARENT);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.setStatusBarContrastEnforced(false);
            window.setNavigationBarContrastEnforced(false);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams attrs = window.getAttributes();
            attrs.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            window.setAttributes(attrs);
        }
        setLightSystemBars(false);

        final WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        final View content = findViewById(android.R.id.content);
        if (webView == null || content == null) {
            return;
        }

        // 监听挂在窗口内容根视图上，不占用 WebView 自己的 insets 分发
        ViewCompat.setOnApplyWindowInsetsListener(content, new OnApplyWindowInsetsListener() {
            @Override
            public WindowInsetsCompat onApplyWindowInsets(View view, WindowInsetsCompat windowInsets) {
                Insets bars = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
                );
                Insets ime = windowInsets.getInsets(WindowInsetsCompat.Type.ime());
                int keyboard = Math.max(0, ime.bottom - bars.bottom);
                // 键盘弹起时把 web 视图底部垫起来，让输入框不被遮住（等效于 adjustResize）
                if (keyboard != keyboardPx) {
                    keyboardPx = keyboard;
                    ViewGroup.LayoutParams params = webView.getLayoutParams();
                    if (params instanceof ViewGroup.MarginLayoutParams) {
                        ((ViewGroup.MarginLayoutParams) params).bottomMargin = keyboard;
                        webView.setLayoutParams(params);
                    }
                }
                applySafeArea(webView, bars.top, bars.right, bars.bottom, bars.left);
                return windowInsets;
            }
        });
        ViewCompat.requestApplyInsets(content);

        getBridge().addWebViewListener(new WebViewListener() {
            @Override
            public void onPageStarted(WebView view) {
                // 新文档开始加载时先补一次，避免页面首屏短暂顶到状态栏下面
                if (insetTop >= 0) {
                    injectSafeArea(view, insetTop, insetRight, insetBottom, insetLeft);
                }
            }

            @Override
            public void onPageLoaded(WebView view) {
                // 新文档还没有注入样式，页面加载完成后按最后一次已知安全区再补一次
                if (insetTop >= 0) {
                    injectSafeArea(view, insetTop, insetRight, insetBottom, insetLeft);
                }
            }
        });
    }

    @Override
    public void onResume() {
        super.onResume();
        setLightSystemBars(false);
    }

    private void setLightSystemBars(boolean light) {
        Window window = getWindow();
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, window.getDecorView());
        if (controller == null) {
            return;
        }
        controller.setAppearanceLightStatusBars(light);
        controller.setAppearanceLightNavigationBars(light);
    }

    private void applySafeArea(WebView webView, int topPx, int rightPx, int bottomPx, int leftPx) {
        float density = getResources().getDisplayMetrics().density;
        if (density <= 0f) {
            density = 1f;
        }
        int top = Math.round(topPx / density);
        int right = Math.round(rightPx / density);
        int bottom = Math.round(bottomPx / density);
        int left = Math.round(leftPx / density);
        if (top == insetTop && right == insetRight && bottom == insetBottom && left == insetLeft) {
            return;
        }
        insetTop = top;
        insetRight = right;
        insetBottom = bottom;
        insetLeft = left;
        injectSafeArea(webView, top, right, bottom, left);
    }

    private void injectSafeArea(WebView webView, int top, int right, int bottom, int left) {
        // 横屏整页旋转时页面自己的映射与 style.css 一致：上取右、右取下、下取左
        String css = ":root{--view-safe-top:" + top + "px !important;--view-safe-right:" + right + "px !important;--view-safe-bottom:" + bottom + "px !important;}"
            + "body.landscape-rotated{--view-safe-top:" + right + "px !important;--view-safe-right:" + bottom + "px !important;--view-safe-bottom:" + left + "px !important;}";
        String js = "(function(){var s=document.getElementById('" + SAFE_AREA_STYLE_ID + "');"
            + "if(!s){s=document.createElement('style');s.id='" + SAFE_AREA_STYLE_ID + "';"
            + "(document.head||document.documentElement).appendChild(s);}"
            + "s.textContent='" + css + "';})();";
        webView.evaluateJavascript(js, null);
    }
}
