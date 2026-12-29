package com.obsidianos.trace.mobile

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import java.io.File

/** Connects again after the phone restarts or trace is updated, without being opened. */
class Restart : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val expected =
      intent.action == Intent.ACTION_BOOT_COMPLETED ||
        intent.action == Intent.ACTION_MY_PACKAGE_REPLACED
    if (expected && File(context.dataDir, "machines.json").exists()) {
      LinkService.show(context, context.getString(R.string.link_text))
    }
  }
}
