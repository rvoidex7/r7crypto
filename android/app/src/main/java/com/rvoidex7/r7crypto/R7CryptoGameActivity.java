package com.rvoidex7.r7crypto;

import android.view.View;
import android.widget.FrameLayout;

import androidx.core.graphics.Insets;
import androidx.core.view.WindowInsetsCompat;

import com.google.androidgamesdk.GameActivity;

/**
 * GameActivity host that keeps the egui surface inside the system-safe area.
 *
 * <p>GameActivity sets its window format to {@code TRANSLUCENT}, so even on
 * Android 12 the window spans the full display and the SurfaceView starts at
 * y=0. Android 15+ makes this edge-to-edge behaviour mandatory for new
 * targets, and Android 16 removes the old opt-out. Applying the delivered
 * system-bar/cutout insets as SurfaceView margins works on every API level:
 * when the window already excludes the bars, the insets are zero and nothing
 * changes. GameActivity then reports the smaller SurfaceView rect to winit,
 * so touch coordinates stay aligned with the rendered frame.
 *
 * <p>Platform rationale:
 * <a href="https://rvoidex7.github.io/r7notes/Android/Rust-and-Egui#three-different-sdk-levels">Rust and egui on Android</a>.
 */
public final class R7CryptoGameActivity extends GameActivity {
    @Override
    public WindowInsetsCompat onApplyWindowInsets(View view, WindowInsetsCompat insets) {
        int types = WindowInsetsCompat.Type.systemBars()
                | WindowInsetsCompat.Type.displayCutout();
        Insets safe = insets.getInsets(types);
        FrameLayout.LayoutParams params = (FrameLayout.LayoutParams) view.getLayoutParams();
        if (params.leftMargin != safe.left
                || params.topMargin != safe.top
                || params.rightMargin != safe.right
                || params.bottomMargin != safe.bottom) {
            params.setMargins(safe.left, safe.top, safe.right, safe.bottom);
            view.setLayoutParams(params);
        }
        // Keep GameActivity's IME/native inset forwarding and do not consume insets.
        return super.onApplyWindowInsets(view, insets);
    }
}
