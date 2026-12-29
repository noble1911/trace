package com.obsidianos.trace.mobile

import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import android.os.Environment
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
    // Opened, not put back by Android after a change of font size or the like.
    if (savedInstanceState == null) Link.windowOpened()
    dropPhotos()
    super.onCreate(savedInstanceState)
    keepClear(findViewById(android.R.id.content))
    show(intent)
  }

  // The lock goes by the app being out of sight, which Android's prompts, the camera and
  // the keyboard don't put it: they only cover it.
  override fun onStart() {
    super.onStart()
    Proof.hide(window, Link.windowShown(Proof.now(), Proof.isPossible(this)))
  }

  override fun onStop() {
    Link.windowLeft(Proof.now())
    dropPhotos()
    super.onStop()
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

  /**
   * Delete the photos "Take a photo" left behind: the page has made its own smaller copy,
   * and these are whole, with where they were taken. An empty one is waiting for the
   * camera, which is what put the app out of sight.
   */
  private fun dropPhotos() {
    val taken = getExternalFilesDir(Environment.DIRECTORY_PICTURES)?.listFiles() ?: return
    for (photo in taken) if (photo.length() > 0) photo.delete()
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
