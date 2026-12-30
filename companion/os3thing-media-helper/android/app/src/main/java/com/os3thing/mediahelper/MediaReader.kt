package com.os3thing.mediahelper

import android.content.ComponentName
import android.content.Context
import android.graphics.Bitmap
import android.media.MediaMetadata
import android.media.session.MediaController
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.os.SystemClock
import android.provider.Settings
import java.io.ByteArrayOutputStream
import java.security.MessageDigest
import java.util.concurrent.ConcurrentHashMap

/** Last album art seen per package, kept as encoded image bytes for GET /art. */
object ArtCache {
    private val bytes = ConcurrentHashMap<String, ByteArray>()
    private val version = ConcurrentHashMap<String, String>()
    private val signature = ConcurrentHashMap<String, String>()

    /**
     * Remember art for a package. Encoding is skipped when the session's
     * title/artist/album are unchanged from the last snapshot; a session that
     * stops exposing a bitmap keeps the last one.
     */
    fun offer(pkg: String, sig: String, bitmap: Bitmap?): String? {
        if (bitmap != null && signature[pkg] != sig) {
            try {
                val out = ByteArrayOutputStream()
                bitmap.compress(Bitmap.CompressFormat.JPEG, 85, out)
                val data = out.toByteArray()
                val v = md5Short(data)
                bytes[pkg] = data
                version[pkg] = v
                signature[pkg] = sig
            } catch (e: Exception) {
                // keep whatever was cached before
            }
        }
        return version[pkg]
    }

    fun get(pkg: String): ByteArray? = bytes[pkg]

    fun clear() {
        bytes.clear(); version.clear(); signature.clear()
    }

    private fun md5Short(data: ByteArray): String {
        val d = MessageDigest.getInstance("MD5").digest(data)
        val sb = StringBuilder()
        for (i in 0 until 4) sb.append(String.format("%02x", d[i]))
        return sb.toString()
    }
}

object MediaReader {
    private const val UNKNOWN_DURATION = -1L

    fun listenerComponent(ctx: Context): ComponentName = ComponentName(ctx, MediaListenerService::class.java)

    fun hasNotificationAccess(ctx: Context): Boolean {
        val flat = try {
            Settings.Secure.getString(ctx.contentResolver, "enabled_notification_listeners")
        } catch (e: Exception) {
            null
        } ?: return false
        val cn = listenerComponent(ctx)
        val full = cn.flattenToString()
        val short = cn.flattenToShortString()
        return flat.split(':').any { it == full || it == short }
    }

    /**
     * Snapshot of every active media session on the phone. Needs notification
     * access (granted to MediaListenerService); without it the system throws
     * SecurityException and we report hasAccess=false.
     */
    fun snapshot(ctx: Context): Pair<Boolean, List<SessionInfo>> {
        val msm = ctx.getSystemService(Context.MEDIA_SESSION_SERVICE) as? MediaSessionManager
            ?: return Pair(false, emptyList())
        val controllers: List<MediaController> = try {
            msm.getActiveSessions(listenerComponent(ctx))
        } catch (e: SecurityException) {
            return Pair(false, emptyList())
        } catch (e: Exception) {
            return Pair(hasNotificationAccess(ctx), emptyList())
        }
        val now = SystemClock.elapsedRealtime()
        val wall = System.currentTimeMillis()
        val out = ArrayList<SessionInfo>()
        for (c in controllers) {
            val info = readController(c, now, wall) ?: continue
            out.add(info)
        }
        out.sortWith(compareByDescending<SessionInfo> { it.playing }.thenByDescending { it.title.isNotEmpty() })
        return Pair(true, out)
    }

    private fun readController(c: MediaController, nowElapsed: Long, nowWall: Long): SessionInfo? {
        val pkg = c.packageName ?: return null
        val state = c.playbackState
        val md = c.metadata
        if (state == null && md == null) return null

        val title = md?.getString(MediaMetadata.METADATA_KEY_TITLE)?.trim()
            ?: md?.description?.title?.toString()?.trim()
            ?: ""
        val artist = md?.getString(MediaMetadata.METADATA_KEY_ARTIST)?.trim()
            ?: md?.getString(MediaMetadata.METADATA_KEY_ALBUM_ARTIST)?.trim()
            ?: md?.description?.subtitle?.toString()?.trim()
            ?: ""
        val album = md?.getString(MediaMetadata.METADATA_KEY_ALBUM)?.trim()
            ?: md?.description?.description?.toString()?.trim()
            ?: ""
        if (title.isEmpty() && (state == null || state.state == PlaybackState.STATE_NONE || state.state == PlaybackState.STATE_STOPPED)) {
            return null
        }

        var duration = md?.getLong(MediaMetadata.METADATA_KEY_DURATION) ?: UNKNOWN_DURATION
        if (duration <= 0L) duration = UNKNOWN_DURATION

        var position = 0L
        var playing = false
        var stateName = "none"
        var actions: List<String> = emptyList()
        if (state != null) {
            playing = state.state == PlaybackState.STATE_PLAYING
            stateName = stateNameOf(state.state)
            position = Positions.extrapolate(
                state.position,
                if (playing) state.playbackSpeed else 0f,
                state.lastPositionUpdateTime,
                nowElapsed
            )
            actions = actionsOf(state)
        }

        val sig = "$title|$artist|$album"
        val art = md?.let { m ->
            val bmp = m.getBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART)
                ?: m.getBitmap(MediaMetadata.METADATA_KEY_ART)
            ArtCache.offer(pkg, sig, bmp)
        } ?: ArtCache.offer(pkg, sig, null)
        val artPath = if (art != null) "/art?package=${android.net.Uri.encode(pkg)}&v=$art" else null

        return SessionInfo(
            packageName = pkg,
            app = appNameOf(pkg),
            title = title,
            artist = artist,
            album = album,
            duration = duration,
            position = position,
            playing = playing,
            state = stateName,
            actions = actions,
            art = artPath,
            updated = nowWall
        )
    }

    private fun appNameOf(pkg: String): String = when (pkg) {
        "com.spotify.music" -> "spotify"
        "com.audible.application" -> "audible"
        else -> "other"
    }

    private fun stateNameOf(s: Int): String = when (s) {
        PlaybackState.STATE_PLAYING -> "playing"
        PlaybackState.STATE_PAUSED -> "paused"
        PlaybackState.STATE_STOPPED -> "stopped"
        PlaybackState.STATE_BUFFERING -> "buffering"
        PlaybackState.STATE_FAST_FORWARDING -> "forwarding"
        PlaybackState.STATE_REWINDING -> "rewinding"
        PlaybackState.STATE_SKIPPING_TO_NEXT -> "next"
        PlaybackState.STATE_SKIPPING_TO_PREVIOUS -> "prev"
        PlaybackState.STATE_CONNECTING -> "connecting"
        PlaybackState.STATE_ERROR -> "error"
        else -> "none"
    }

    private fun actionsOf(state: PlaybackState): List<String> {
        val a = state.actions
        val out = ArrayList<String>()
        if (a and PlaybackState.ACTION_PLAY != 0L || a and PlaybackState.ACTION_PLAY_PAUSE != 0L) out.add("play")
        if (a and PlaybackState.ACTION_PAUSE != 0L || a and PlaybackState.ACTION_PLAY_PAUSE != 0L) out.add("pause")
        if (a and PlaybackState.ACTION_SKIP_TO_NEXT != 0L) out.add("next")
        if (a and PlaybackState.ACTION_SKIP_TO_PREVIOUS != 0L) out.add("prev")
        if (a and PlaybackState.ACTION_SEEK_TO != 0L) out.add("seek")
        if (a and PlaybackState.ACTION_STOP != 0L) out.add("stop")
        val custom = state.customActions ?: emptyList()
        val hasForward = a and PlaybackState.ACTION_FAST_FORWARD != 0L || hasCustom(custom, "forward")
        val hasBackward = a and PlaybackState.ACTION_REWIND != 0L || hasCustom(custom, "back")
        if (hasForward) out.add("forward")
        if (hasBackward) out.add("backward")
        return out
    }

    private fun hasCustom(custom: List<PlaybackState.CustomAction>, word: String): Boolean {
        for (c in custom) {
            val n = c.name?.toString()?.lowercase() ?: continue
            if (n.contains(word)) return true
        }
        return false
    }
}

/** Transport commands addressed to one session, by package. */
object MediaCommands {
    private const val DEFAULT_SKIP_MS = 15000L

    /** Returns null on success, or a short error code. */
    fun dispatch(ctx: Context, req: CommandRequest): String? {
        val msm = ctx.getSystemService(Context.MEDIA_SESSION_SERVICE) as? MediaSessionManager
            ?: return "no_session_service"
        val controllers: List<MediaController> = try {
            msm.getActiveSessions(MediaReader.listenerComponent(ctx))
        } catch (e: SecurityException) {
            return "no_notification_access"
        } catch (e: Exception) {
            return "session_read_failed"
        }
        val controller = pick(controllers, req.packageName) ?: return "no_such_session"
        val tc = controller.transportControls ?: return "no_transport"

        return try {
            when (req.action) {
                "play" -> tc.play()
                "pause" -> tc.pause()
                "playpause" -> if (controller.playbackState?.state == PlaybackState.STATE_PLAYING) tc.pause() else tc.play()
                "stop" -> tc.stop()
                "next" -> tc.skipToNext()
                "prev" -> tc.skipToPrevious()
                "seek" -> {
                    val to = req.position ?: return "missing_position"
                    tc.seekTo(to)
                }
                "forward" -> skip(tc, controller, true, req.skipMs)
                "backward" -> skip(tc, controller, false, req.skipMs)
                else -> return "unknown_action"
            }
            null
        } catch (e: Exception) {
            "dispatch_failed"
        }
    }

    private fun pick(controllers: List<MediaController>, pkg: String?): MediaController? {
        if (controllers.isEmpty()) return null
        if (pkg != null) {
            for (c in controllers) if (c.packageName == pkg) return c
            return null
        }
        for (c in controllers) if (c.playbackState?.state == PlaybackState.STATE_PLAYING) return c
        return controllers.firstOrNull()
    }

    /**
     * Forward/backward: prefer a session's own custom "Skip Forward"/"Skip
     * Backward" action (Audible's jump/bookmark-less skip), then the standard
     * fast-forward/rewind, then a plain seek.
     */
    private fun skip(tc: MediaController.TransportControls, c: MediaController, forward: Boolean, skipMs: Long?) {
        val st = c.playbackState
        val customList = st?.customActions ?: emptyList()
        val word = if (forward) "forward" else "back"
        for (ca in customList) {
            val n = ca.name?.toString()?.lowercase() ?: continue
            if (n.contains(word)) {
                tc.sendCustomAction(ca.action, null)
                return
            }
        }
        val a = st?.actions ?: 0L
        if (forward && a and PlaybackState.ACTION_FAST_FORWARD != 0L) { tc.fastForward(); return }
        if (!forward && a and PlaybackState.ACTION_REWIND != 0L) { tc.rewind(); return }
        val delta = skipMs ?: DEFAULT_SKIP_MS
        val cur = st?.position ?: 0L
        val target = if (forward) cur + delta else cur - delta
        tc.seekTo(if (target < 0) 0 else target)
    }
}
