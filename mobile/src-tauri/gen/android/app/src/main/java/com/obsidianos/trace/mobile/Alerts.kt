package com.obsidianos.trace.mobile

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat

/** The notifications trace raises, in channels so each can have its own sound, or none. */
object Alerts {
  /** The permanent one that says trace is connected: silent, and fine to turn off. */
  const val LINK = "link"
  /** An agent needs you. */
  const val ASKS = "asks"
  /** An agent finished. */
  const val DONE = "done"
  /** Both of those, before they were apart. */
  private const val OLD_AGENTS = "agents"
  private const val AGENT_ID = 2

  fun channels(context: Context) {
    val manager = context.getSystemService(NotificationManager::class.java)
    manager.createNotificationChannel(
      NotificationChannel(
        LINK,
        context.getString(R.string.link_channel),
        NotificationManager.IMPORTANCE_MIN
      ).apply {
        description = context.getString(R.string.link_about)
        setShowBadge(false)
      }
    )
    for ((id, name) in listOf(ASKS to R.string.asks_channel, DONE to R.string.done_channel)) {
      manager.createNotificationChannel(
        NotificationChannel(id, context.getString(name), NotificationManager.IMPORTANCE_HIGH)
      )
    }
    manager.deleteNotificationChannel(OLD_AGENTS)
  }

  /** `key` names the agent: its next alert replaces this one. */
  fun raise(context: Context, channel: String, key: String, title: String, text: String) {
    channels(context)
    val manager = NotificationManagerCompat.from(context)
    if (!manager.areNotificationsEnabled()) return
    val notification =
      NotificationCompat.Builder(context, channel)
        .setSmallIcon(R.drawable.ic_stat_trace)
        .setContentTitle(title)
        .setContentText(text)
        .setStyle(NotificationCompat.BigTextStyle().bigText(text))
        // What an agent is asking can name files and commands: hidden on a locked screen.
        .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
        .setAutoCancel(true)
        .setContentIntent(LinkService.openApp(context, key))
        // Each on its own: Android bundles ungrouped ones, and a tap on a bundle doesn't say
        // which agent was meant.
        .setGroup(key)
        .build()
    try {
      manager.notify(key, AGENT_ID, notification)
    } catch (_: SecurityException) {
      // Turned off between the check and here.
    }
  }

  /** Take an agent's alert down: it isn't waiting any more. */
  fun lower(context: Context, key: String) {
    NotificationManagerCompat.from(context).cancel(key, AGENT_ID)
  }
}
