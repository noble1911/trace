package com.obsidianos.trace.mobile

import android.app.KeyguardManager
import android.content.Context
import android.os.SystemClock
import android.view.Window
import android.view.WindowManager
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_WEAK
import androidx.biometric.BiometricManager.Authenticators.DEVICE_CREDENTIAL
import androidx.biometric.BiometricPrompt
import androidx.fragment.app.FragmentActivity
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject

/**
 * Who's holding the phone: asks for the fingerprint, face or PIN the phone itself is
 * unlocked with, in Android's own prompt. trace has no PIN of its own and never sees this
 * one. What the answer opens is Rust's to decide (`lock.rs`).
 */
object Proof {
  /** The question being asked. */
  private var asking: Invoke? = null

  /** Whether the phone has a PIN, pattern or password. Without one there's nothing to ask. */
  fun isPossible(context: Context): Boolean =
    context.getSystemService(KeyguardManager::class.java).isDeviceSecure

  /** Ms since the phone started, asleep included. Nobody can set this one. */
  fun now(): Long = SystemClock.elapsedRealtime()

  /** Ask, and answer `invoke` with when it was passed, or with nothing if cancelled. */
  fun ask(host: FragmentActivity, title: String, invoke: Invoke) {
    // Android can drop a prompt without a word, so a new one ends the last.
    end { it.reject("Asked again.") }
    asking = invoke
    if (host.supportFragmentManager.isStateSaved) {
      return end { it.reject("trace isn't on the screen.") }
    }
    val info =
      BiometricPrompt.PromptInfo.Builder()
        .setTitle(title)
        .setAllowedAuthenticators(BIOMETRIC_WEAK or DEVICE_CREDENTIAL)
        .setConfirmationRequired(false)
        .build()
    BiometricPrompt(host, Answer).authenticate(info)
  }

  private object Answer : BiometricPrompt.AuthenticationCallback() {
    override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) = end {
      it.resolve(JSObject().put("at", now()))
    }

    // One finger that didn't match isn't an error: the prompt stays up and says so itself.
    override fun onAuthenticationError(code: Int, message: CharSequence) = end {
      when (code) {
        BiometricPrompt.ERROR_USER_CANCELED,
        BiometricPrompt.ERROR_NEGATIVE_BUTTON,
        BiometricPrompt.ERROR_CANCELED -> it.resolve(JSObject())
        else -> it.reject(message.toString())
      }
    }
  }

  private fun end(answer: (Invoke) -> Unit) {
    val invoke = asking ?: return
    asking = null
    answer(invoke)
  }

  /** Keep `window` out of recent apps. Android ties that to refusing screenshots of it. */
  fun hide(window: Window, on: Boolean) {
    val secure = WindowManager.LayoutParams.FLAG_SECURE
    if (on) window.addFlags(secure) else window.clearFlags(secure)
  }
}
