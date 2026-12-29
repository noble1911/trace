package com.obsidianos.trace.mobile

import android.annotation.SuppressLint
import android.content.Context
import android.util.Log
import androidx.annotation.Keep

/**
 * The way to and from the connections, which live in Rust (`phone.rs`). It needs no
 * screen: Android can start the process for [LinkService] alone, after a swipe away, a
 * reboot or an update, and everything here still works.
 */
@Keep
@SuppressLint("StaticFieldLeak") // the application's own context, which lives as long
object Link {
  private const val TAG = "trace-mobile"

  @Volatile private lateinit var app: Context

  init {
    System.loadLibrary("trace_mobile_lib")
  }

  /** Connect to every paired machine. Does nothing the second time in a process. */
  fun start(context: Context) {
    app = context.applicationContext
    open(app.dataDir.absolutePath)
  }

  @JvmStatic private external fun open(folder: String)

  /** Try the machines that are down now, rather than at their next turn. */
  @JvmStatic external fun networkBack()

  /** The alert named `key` was tapped: show its agent. */
  @JvmStatic external fun opened(key: String)

  // The app's window, for the lock (`lock.rs`). `at` is [Proof.now].

  /** It was opened afresh, so it's locked. */
  @JvmStatic external fun windowOpened()

  /** It's out of sight. */
  @JvmStatic external fun windowLeft(at: Long)

  /** It's in sight. Says whether to keep it out of recent apps. */
  @JvmStatic external fun windowShown(at: Long, hasScreenLock: Boolean): Boolean

  // Called from Rust, on its own threads.

  /** Stay running with this in the permanent notification, or null to stop needing to. */
  @JvmStatic
  fun stay(text: String?) {
    if (text == null) LinkService.stop(app) else LinkService.show(app, text)
  }

  @JvmStatic
  fun raiseAsk(key: String, title: String, text: String) =
    Alerts.raise(app, Alerts.ASKS, key, title, text)

  @JvmStatic
  fun raiseDone(key: String, title: String, text: String) =
    Alerts.raise(app, Alerts.DONE, key, title, text)

  @JvmStatic fun lower(key: String) = Alerts.lower(app, key)

  @JvmStatic
  fun log(text: String) {
    Log.i(TAG, text)
  }
}
