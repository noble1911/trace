package com.obsidianos.trace.mobile

import android.app.Notification
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.ConnectivityManager
import android.net.Network
import android.os.IBinder
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat

/**
 * Keeps trace connected while it's in the background, and owns those connections: closing
 * the app's window ends the process, and Android then starts this again on its own, which
 * connects again through [Link]. Android asks that a visible notification says it's there.
 */
class LinkService : Service() {
  private var awake: PowerManager.WakeLock? = null
  private var text: String? = null
  private val network =
    object : ConnectivityManager.NetworkCallback() {
      override fun onAvailable(network: Network) = Link.networkBack()
    }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    // Before anything that could take time: Android ends a service that's slow to show it.
    update(getString(R.string.link_text))
    running = this
    Link.start(this)
    getSystemService(ConnectivityManager::class.java).registerDefaultNetworkCallback(network)
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    // No intent when it's Android that started it again.
    update(intent?.getStringExtra(TEXT))
    return START_STICKY
  }

  override fun onDestroy() {
    running = null
    getSystemService(ConnectivityManager::class.java).unregisterNetworkCallback(network)
    hold(false)
    super.onDestroy()
  }

  /** Show `new` in the notification, or what it already says. From any thread. */
  @Synchronized
  private fun update(new: String?) {
    val shown = new ?: text ?: getString(R.string.link_text)
    text = shown
    ServiceCompat.startForeground(
      this,
      ID,
      notification(shown),
      ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE
    )
    hold(holdsAwake(this))
  }

  @Synchronized
  private fun hold(on: Boolean) {
    if (on && awake == null) {
      val power = getSystemService(Context.POWER_SERVICE) as PowerManager
      awake = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "trace:link").apply { acquire() }
    } else if (!on) {
      awake?.release()
      awake = null
    }
  }

  private fun notification(text: String): Notification {
    Alerts.channels(this)
    return NotificationCompat.Builder(this, Alerts.LINK)
      .setSmallIcon(R.drawable.ic_stat_trace)
      .setContentTitle(getString(R.string.app_name))
      .setContentText(text)
      .setOngoing(true)
      .setContentIntent(openApp(this))
      // Never bundled with an agent's alert (see Alerts.raise).
      .setGroup(Alerts.LINK)
      .build()
  }

  companion object {
    private const val ID = 1
    private const val TEXT = "text"

    private const val HOLD_AWAKE = "holdAwake"

    @Volatile private var running: LinkService? = null

    private fun settings(context: Context) =
      context.getSharedPreferences("link", Context.MODE_PRIVATE)

    fun holdsAwake(context: Context) = settings(context).getBoolean(HOLD_AWAKE, false)

    fun setHoldAwake(context: Context, on: Boolean) {
      settings(context).edit().putBoolean(HOLD_AWAKE, on).apply()
      running?.update(null)
    }

    fun show(context: Context, text: String) {
      // Android may refuse to start a service from the background, but not to update one.
      running?.let { return it.update(text) }
      ContextCompat.startForegroundService(
        context,
        Intent(context, LinkService::class.java).putExtra(TEXT, text)
      )
    }

    fun stop(context: Context) {
      context.stopService(Intent(context, LinkService::class.java))
    }

    /** Open the app, on the agent an alert named `alert` is about if there is one. */
    fun openApp(context: Context, alert: String? = null): PendingIntent =
      PendingIntent.getActivity(
        context,
        // Told apart by this number: the same one would share the first alert's extras.
        alert?.hashCode() ?: 0,
        Intent(context, MainActivity::class.java)
          .putExtra(MainActivity.ALERT, alert)
          .setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_NEW_TASK),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
      )
  }
}
