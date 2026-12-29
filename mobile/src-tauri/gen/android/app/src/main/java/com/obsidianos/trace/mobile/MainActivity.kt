package com.obsidianos.trace.mobile

import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import android.view.View
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    // The app is dark whatever the phone's own theme, so its status icons are always light.
    val dark = SystemBarStyle.dark(Color.TRANSPARENT)
    enableEdgeToEdge(dark, dark)
    Link.start(this)
    super.onCreate(savedInstanceState)
    keepClear(findViewById(android.R.id.content))
    show(intent)
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    show(intent)
  }

  /**
   * Keep the page clear of the system's bars, the camera and the keyboard. The page could
   * do it from CSS, but not every WebView tells it about the bars or the keyboard.
   */
  private fun keepClear(content: View) {
    val covered =
      WindowInsetsCompat.Type.systemBars() or
        WindowInsetsCompat.Type.displayCutout() or
        WindowInsetsCompat.Type.ime()
    ViewCompat.setOnApplyWindowInsetsListener(content) { view, insets ->
      val room = insets.getInsets(covered)
      view.setPadding(room.left, room.top, room.right, room.bottom)
      WindowInsetsCompat.CONSUMED
    }
  }

  /** Pass on which alert was tapped, once: Android hands the same intent back later. */
  private fun show(intent: Intent?) {
    val key = intent?.getStringExtra(ALERT) ?: return
    intent.removeExtra(ALERT)
    Link.opened(key)
  }

  companion object {
    const val ALERT = "alert"
  }
}
