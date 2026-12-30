package com.os3thing.mediahelper

import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

/** One assistant reply the bridge has collected, either from the gateway socket or the WebView DOM. */
data class Os3Reply(
    val id: Long,
    val role: String,
    val text: String,
    val ts: Long,
    val via: String
)

/**
 * Pure helpers for the OS3 bridge: request/response JSON, gateway key parsing
 * and socket-frame classification. No Android types, so it is unit-tested on
 * the JVM (Os3ProtocolTest).
 *
 * Endpoint contract served on port 8477 next to the media routes:
 *   POST /os3/send            {"text":"..."}       -> {"ok":true,"id":N,"transport":"gateway|webview"}
 *   GET  /os3/replies?since=N {"ok":true,"replies":[{"id","role","text","ts","via"}],"next":N,"transport":"..."}
 *   GET  /os3/status          {"ok":true,"transport":"gateway|webview|none","webview":bool,"version":"0.2.0"}
 */
object Os3Protocol {
    const val VERSION = "0.2.0"
    const val OS3_BASE = "https://os3.rabbit.tech"
    const val MAX_TEXT = 8000

    /** Gateway id from a key of the form os3g_<gatewayId>_<secret>; empty when the key is not one. */
    fun gatewayId(key: String?): String {
        val k = key?.trim().orEmpty()
        if (!k.startsWith("os3g_")) return ""
        val p = k.split('_')
        if (p.size < 3 || p[1].isEmpty() || p[2].isEmpty()) return ""
        return p[1] + "_" + p[2]
    }

    fun isGatewayKey(key: String?): Boolean = gatewayId(key).isNotEmpty()

    /** clientMessageId / Idempotency-Key: ^[A-Za-z0-9_-]{1,128}$ as the gateway socket requires. */
    fun clientMessageId(seq: Long, nowMs: Long): String =
        "ct-" + java.lang.Long.toString(nowMs, 36) + "-" + seq

    /** Parse a POST /os3/send body; returns the trimmed text or throws IllegalArgumentException with a short code. */
    fun parseSend(body: String): String {
        val obj: JSONObject = try {
            JSONObject(body)
        } catch (e: JSONException) {
            throw IllegalArgumentException("bad_json")
        }
        val text = obj.optString("text", "").trim()
        if (text.isEmpty()) throw IllegalArgumentException("missing_text")
        if (text.length > MAX_TEXT) throw IllegalArgumentException("text_too_long")
        return text
    }

    fun messageBody(text: String): String = JSONObject().put("text", text).toString()

    fun sendPayload(ok: Boolean, id: Long, transport: String, error: String? = null): String {
        val o = JSONObject()
        o.put("ok", ok)
        if (ok) {
            o.put("id", id)
            o.put("transport", transport)
        } else if (error != null) {
            o.put("error", error)
        }
        return o.toString()
    }

    fun replyObject(r: Os3Reply): JSONObject {
        val o = JSONObject()
        o.put("id", r.id)
        o.put("role", r.role)
        o.put("text", r.text)
        o.put("ts", r.ts)
        o.put("via", r.via)
        return o
    }

    fun repliesPayload(replies: List<Os3Reply>, next: Long, transport: String): String {
        val root = JSONObject()
        root.put("ok", true)
        root.put("transport", transport)
        val arr = JSONArray()
        for (r in replies) arr.put(replyObject(r))
        root.put("replies", arr)
        root.put("next", next)
        return root.toString()
    }

    fun statusPayload(transport: String, webview: Boolean, version: String = VERSION): String {
        val o = JSONObject()
        o.put("ok", true)
        o.put("app", "os3thing-media-helper")
        o.put("version", version)
        o.put("transport", transport)
        o.put("webview", webview)
        return o.toString()
    }

    /**
     * The assistant reply carried by a gateway socket frame, or null for any
     * other frame. Returns (replyTo, text); replyTo is empty when absent.
     */
    fun parseAgentReply(frame: String): Pair<String, String>? {
        val o = try {
            JSONObject(frame)
        } catch (e: Exception) {
            return null
        }
        if (o.optString("type") != "chat.message") return null
        if (o.optString("role") != "agent") return null
        val text = o.optString("text", "")
        if (text.isEmpty()) return null
        return Pair(o.optString("replyTo", ""), text)
    }

    /** True when a socket frame says this gateway must stop reconnecting. */
    fun socketFatal(frame: String): Boolean {
        val o = try {
            JSONObject(frame)
        } catch (e: Exception) {
            return false
        }
        val type = o.optString("type")
        if (type == "closing") return true
        if (type == "error") {
            val code = o.optString("code")
            return code == "AUTH_FAILED" || code == "NOT_PROVISIONED" || code == "PROTOCOL_ERROR"
        }
        return false
    }

    /** ws URL from the route lookup answer: os3-<instanceId>.rabbit.tech or the shared host. */
    fun routeWsUrl(routeJson: String?, base: String = OS3_BASE): String {
        val o = try {
            if (routeJson == null) null else JSONObject(routeJson)
        } catch (e: Exception) {
            null
        }
        if (o != null && o.optString("kind") == "route") {
            val id = o.optString("instanceId", "")
            if (id.isNotEmpty()) return base.replace("https://", "wss://").replace("http://", "ws://")
                .replace("os3.rabbit.tech", "os3-$id.rabbit.tech") + "/ws"
        }
        return base.replace("https://", "wss://").replace("http://", "ws://") + "/ws"
    }

    /** Socket URL for a base like https://os3.rabbit.tech -> wss://os3.rabbit.tech/ws */
    fun wsUrlFor(base: String): String = base.replace("https://", "wss://").replace("http://", "ws://").trimEnd('/') + "/ws"
}
