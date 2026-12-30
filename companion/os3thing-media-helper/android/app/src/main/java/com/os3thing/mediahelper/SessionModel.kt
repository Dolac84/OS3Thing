package com.os3thing.mediahelper

import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

/**
 * One player's state at the moment the snapshot was taken.
 *
 * Plain data, no Android types, so the JSON side can be unit-tested on the JVM.
 */
data class SessionInfo(
    val packageName: String,
    val app: String,
    val title: String,
    val artist: String,
    val album: String,
    val duration: Long,   // ms, -1 when the session does not expose it
    val position: Long,   // ms at `updated`
    val playing: Boolean,
    val state: String,    // playing | paused | stopped | buffering | none
    val actions: List<String>,
    val art: String?,     // relative URL, e.g. /art?package=com.spotify.music&v=abcd
    val updated: Long     // epoch ms
)

data class CommandRequest(
    val packageName: String?,
    val action: String,
    val position: Long?,
    val skipMs: Long?
)

/** Pure helpers for the bits of state the phone does not refresh every millisecond. */
object Positions {
    /** Where a playing session is now, given the last reported position and its clock. */
    fun extrapolate(positionMs: Long, speed: Float, updatedElapsedMs: Long, nowElapsedMs: Long): Long {
        var pos = positionMs
        if (speed > 0f && nowElapsedMs > updatedElapsedMs) {
            pos += ((nowElapsedMs - updatedElapsedMs) * speed).toLong()
        }
        return if (pos < 0) 0 else pos
    }
}

/**
 * The HTTP contract: GET /session, both directions of POST /command.
 *
 * Response (GET /session):
 * {
 *   "ok": true, "ts": 1767..., "version": "0.1.0",
 *   "sessions": [
 *     { "package": "...", "app": "spotify|audible|other", "title": "...", "artist": "...",
 *       "album": "...", "duration": 1234, "position": 100, "playing": true,
 *       "state": "playing", "actions": ["play","pause","next","prev","seek"],
 *       "art": "/art?package=...&v=abcd", "updated": 1767... }
 *   ]
 * }
 */
object SessionJson {
    const val VERSION = "0.2.0"

    val VALID_ACTIONS = listOf(
        "play", "pause", "playpause", "stop", "next", "prev", "seek", "forward", "backward"
    )

    fun sessionsPayload(sessions: List<SessionInfo>, hasAccess: Boolean, nowWall: Long): String {
        val root = JSONObject()
        root.put("ok", hasAccess)
        root.put("ts", nowWall)
        root.put("version", VERSION)
        if (!hasAccess) root.put("error", "no_notification_access")
        val arr = JSONArray()
        for (s in sessions) arr.put(sessionObject(s))
        root.put("sessions", arr)
        return root.toString()
    }

    fun sessionObject(s: SessionInfo): JSONObject {
        val o = JSONObject()
        o.put("package", s.packageName)
        o.put("app", s.app)
        o.put("title", s.title)
        o.put("artist", s.artist)
        o.put("album", s.album)
        o.put("duration", s.duration)
        o.put("position", s.position)
        o.put("playing", s.playing)
        o.put("state", s.state)
        o.put("actions", JSONArray(s.actions))
        if (s.art != null) o.put("art", s.art)
        o.put("updated", s.updated)
        return o
    }

    /** Parse a POST /command body. Throws IllegalArgumentException with a short code. */
    fun parseCommand(body: String): CommandRequest {
        val obj: JSONObject = try {
            JSONObject(body)
        } catch (e: JSONException) {
            throw IllegalArgumentException("bad_json")
        }
        val action = obj.optString("action", "").trim().lowercase()
        if (action.isEmpty()) throw IllegalArgumentException("missing_action")
        if (action !in VALID_ACTIONS) throw IllegalArgumentException("unknown_action")
        val pkg = obj.optString("package", "").trim().ifEmpty { null }
        val position = if (obj.has("position") && !obj.isNull("position")) obj.optLong("position", -1) else -1L
        val skipMs = if (obj.has("skipMs") && !obj.isNull("skipMs")) obj.optLong("skipMs", 0L) else null
        return CommandRequest(
            packageName = pkg,
            action = action,
            position = if (position >= 0) position else null,
            skipMs = skipMs
        )
    }

    fun commandResult(ok: Boolean, error: String? = null): String {
        val o = JSONObject()
        o.put("ok", ok)
        if (error != null) o.put("error", error)
        return o.toString()
    }
}
