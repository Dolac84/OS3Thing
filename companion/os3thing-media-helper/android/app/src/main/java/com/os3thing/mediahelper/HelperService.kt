package com.os3thing.mediahelper

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder

/**
 * Foreground service that owns the HTTP endpoint. Its notification lives on an
 * IMPORTANCE_MIN channel (no status-bar icon, no sound, no badge) so the
 * helper runs without a visible icon while the system still lists the app as
 * running in the background.
 */
class HelperService : Service() {

    private var server: HelperHttpServer? = null

    override fun onCreate() {
        super.onCreate()
        createChannel()
        startForegroundCompat()
        server = HelperHttpServer(applicationContext, HelperHttpServer.PORT).also { it.start() }
        Os3Bridge.init(applicationContext)
        running = true
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        // If the process was rebuilt without onCreate (shouldn't happen), make sure the server is up.
        if (server == null) {
            server = HelperHttpServer(applicationContext, HelperHttpServer.PORT).also { it.start() }
        }
        running = true
        return START_STICKY
    }

    override fun onDestroy() {
        running = false
        server?.stop()
        server = null
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun createChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (nm.getNotificationChannel(CHANNEL_ID) != null) return
        val ch = NotificationChannel(CHANNEL_ID, "OS3Thing media helper", NotificationManager.IMPORTANCE_MIN)
        ch.description = "Background helper for the Car Thing (OS3Thing). Silent."
        ch.setShowBadge(false)
        ch.setSound(null, null)
        ch.enableVibration(false)
        ch.lockscreenVisibility = Notification.VISIBILITY_SECRET
        nm.createNotificationChannel(ch)
    }

    private fun buildNotification(): Notification {
        val open = PendingIntent.getActivity(
            this, 0, Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, CHANNEL_ID)
        } else {
            @Suppress("DEPRECATION") Notification.Builder(this)
        }
        return builder
            .setSmallIcon(android.R.drawable.ic_media_play)
            .setContentTitle("OS3Thing media helper")
            .setContentText("Serving media and OS3 bridge on port ${HelperHttpServer.PORT}")
            .setContentIntent(open)
            .setOngoing(true)
            .setShowWhen(false)
            .setCategory(Notification.CATEGORY_SERVICE)
            .setVisibility(Notification.VISIBILITY_SECRET)
            .build()
    }

    private fun startForegroundCompat() {
        val n = buildNotification()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(NOTIFICATION_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        } else {
            startForeground(NOTIFICATION_ID, n)
        }
    }

    companion object {
        const val CHANNEL_ID = "os3thing_media_helper"
        const val NOTIFICATION_ID = 4711

        @Volatile
        var running: Boolean = false

        fun start(ctx: Context) {
            val i = Intent(ctx, HelperService::class.java)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) ctx.startForegroundService(i) else ctx.startService(i)
        }

        fun stop(ctx: Context) {
            ctx.stopService(Intent(ctx, HelperService::class.java))
        }
    }
}
