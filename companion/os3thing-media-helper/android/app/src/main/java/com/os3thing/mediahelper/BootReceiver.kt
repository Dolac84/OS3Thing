package com.os3thing.mediahelper

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Starts the foreground service at boot so the helper is up without opening
 * the app. The app must have been launched once after install (Android does
 * not deliver boot broadcasts to a freshly installed, never-opened app).
 */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action
        if (action == Intent.ACTION_BOOT_COMPLETED || action == Intent.ACTION_MY_PACKAGE_REPLACED) {
            try {
                HelperService.start(context)
            } catch (e: Exception) {
                // e.g. background start restriction; the app still starts the
                // service the next time it is opened
            }
        }
    }
}
