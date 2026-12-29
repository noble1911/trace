package com.obsidianos.trace.mobile

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import androidx.core.app.ActivityCompat
import androidx.core.app.NotificationManagerCompat
import androidx.fragment.app.FragmentActivity
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin

@InvokeArg
class OnArgs {
  var on: Boolean = false
}

@InvokeArg
class ProveArgs {
  var title: String = "trace"
}

/**
 * What the screens need of Android: its prompts, and whether they've been answered.
 * Called from Rust only (`alerts.rs`); the page can't reach it.
 */
@TauriPlugin
class TracePlugin(private val activity: Activity) : Plugin(activity) {
  private val context: Context = activity.applicationContext

  @Command
  fun holdAwake(invoke: Invoke) {
    val on = invoke.parseArgs(OnArgs::class.java).on
    attempt(invoke) { LinkService.setHoldAwake(context, on) }
  }

  @Command
  fun readiness(invoke: Invoke) {
    val power = context.getSystemService(Context.POWER_SERVICE) as PowerManager
    val result = JSObject()
    result.put("notifications", NotificationManagerCompat.from(context).areNotificationsEnabled())
    result.put("unrestricted", power.isIgnoringBatteryOptimizations(context.packageName))
    result.put("holdingAwake", LinkService.holdsAwake(context))
    invoke.resolve(result)
  }

  @Command
  fun askNotifications(invoke: Invoke) {
    attempt(invoke) {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        ActivityCompat.requestPermissions(
          activity,
          arrayOf(Manifest.permission.POST_NOTIFICATIONS),
          1
        )
      }
    }
  }

  // Google Play limits who may ask this; trace isn't on Play, and staying reachable
  // while the phone is idle is what the app is for.
  @SuppressLint("BatteryLife")
  @Command
  fun askUnrestricted(invoke: Invoke) {
    attempt(invoke) {
      activity.startActivity(
        Intent(
          Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
          Uri.parse("package:${context.packageName}")
        )
      )
    }
  }

  /** Ask for the phone's own fingerprint, face or PIN. Answers when it's passed or cancelled. */
  @Command
  fun prove(invoke: Invoke) {
    val title = invoke.parseArgs(ProveArgs::class.java).title
    activity.runOnUiThread {
      try {
        Proof.ask(activity as FragmentActivity, title, invoke)
      } catch (e: Exception) {
        invoke.reject(e.message ?: e.javaClass.simpleName)
      }
    }
  }

  @Command
  fun hide(invoke: Invoke) {
    val on = invoke.parseArgs(OnArgs::class.java).on
    activity.runOnUiThread { attempt(invoke) { Proof.hide(activity.window, on) } }
  }

  /** Put the app away, still running and connected. */
  @Command
  fun leave(invoke: Invoke) {
    activity.runOnUiThread { attempt(invoke) { activity.moveTaskToBack(true) } }
  }

  private fun attempt(invoke: Invoke, action: () -> Unit) {
    try {
      action()
      invoke.resolve()
    } catch (e: Exception) {
      invoke.reject(e.message ?: e.javaClass.simpleName)
    }
  }
}
