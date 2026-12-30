package com.os3thing.mediahelper

import android.service.notification.NotificationListenerService

/**
 * Exists so the app can be granted notification access. That grant is what
 * lets MediaSessionManager.getActiveSessions() see every player on the phone.
 * The listener itself does not touch notifications.
 */
class MediaListenerService : NotificationListenerService() {

    override fun onListenerConnected() {
        super.onListenerConnected()
        HelperState.listenerConnected = true
    }

    override fun onListenerDisconnected() {
        HelperState.listenerConnected = false
        super.onListenerDisconnected()
    }

    @Suppress("DEPRECATION")
    override fun onNotificationPosted(sbn: android.service.notification.StatusBarNotification?) {
        // unused: a session's state is read on demand from MediaSessionManager
    }
}

/** Small shared flags the UI reads. */
object HelperState {
    @Volatile var listenerConnected: Boolean = false
}
