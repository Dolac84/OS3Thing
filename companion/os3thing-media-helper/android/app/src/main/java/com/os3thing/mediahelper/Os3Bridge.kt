package com.os3thing.mediahelper

import android.content.Context
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * The OS3 side of the helper: holds the reply list and picks the transport.
 *
 *   gateway first  - a gateway key the user typed on the phone (os3g_...).
 *                    Sends over POST /api/v1/messages and gets the reply on the
 *                    gateway socket (wss://os3.rabbit.tech/ws).
 *   WebView second - no gateway key: text goes into the OS3 web UI that the
 *                    user signed in to on the phone (Os3WebActivity), whose
 *                    DOM is read for the assistant's reply.
 *
 * Nothing here logs or returns the key.
 */
object Os3Bridge {
    private const val PREFS = "os3bridge"
    private const val K_GATEWAY = "gateway_key"

    private var app: Context? = null
    val store = Os3ReplyStore()

    @Volatile
    private var wsSock: MiniWebSocket? = null

    @Volatile
    private var wsReady: Boolean = false

    @Volatile
    private var wsFatal: Boolean = false

    private var socketThread: Thread? = null
    private var seq = 0L

    fun init(ctx: Context) {
        if (app == null) app = ctx.applicationContext
        ensureSocket()
    }

    private fun prefs() = app!!.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun gatewayKey(): String = app?.getSharedPreferences(PREFS, Context.MODE_PRIVATE)?.getString(K_GATEWAY, "")?.trim().orEmpty()

    fun saveGatewayKey(key: String) {
        prefs().edit().putString(K_GATEWAY, key.trim()).apply()
        wsFatal = false
        restartSocket()
    }

    fun clearGatewayKey() {
        prefs().edit().remove(K_GATEWAY).apply()
        wsFatal = false
        restartSocket()
    }

    fun hasGateway(): Boolean = Os3Protocol.isGatewayKey(gatewayKey())

    /** Whichever transport is usable right now. */
    fun transport(): String = when {
        hasGateway() -> "gateway"
        Os3WebBridge.isAvailable() -> "webview"
        else -> "none"
    }

    fun statusJson(): String = Os3Protocol.statusPayload(transport(), Os3WebBridge.isAvailable())

    fun repliesJson(since: Long): String =
        Os3Protocol.repliesPayload(store.since(since), store.latestId(), transport())

    /** Send a chat message. Returns the payload JSON; `id` is the reply cursor to poll from. */
    fun send(text: String): String {
        if (hasGateway()) {
            if (!waitForSocket(4000)) return Os3Protocol.sendPayload(false, 0, "gateway", "gateway_offline")
            val err = postMessage(text)
            if (err != null) return Os3Protocol.sendPayload(false, 0, "gateway", err)
            return Os3Protocol.sendPayload(true, store.latestId(), "gateway")
        }
        if (Os3WebBridge.isAvailable()) {
            if (!Os3WebBridge.send(text)) return Os3Protocol.sendPayload(false, 0, "webview", "webview_not_ready")
            return Os3Protocol.sendPayload(true, store.latestId(), "webview")
        }
        return Os3Protocol.sendPayload(false, 0, "none", "no_transport")
    }

    private fun waitForSocket(ms: Long): Boolean {
        val t0 = System.currentTimeMillis()
        while (System.currentTimeMillis() - t0 < ms) {
            if (wsReady) return true
            Thread.sleep(50)
        }
        return wsReady
    }

    private fun postMessage(text: String): String? {
        val key = gatewayKey()
        if (key.isEmpty()) return "no_key"
        var conn: HttpURLConnection? = null
        return try {
            seq += 1
            val cid = Os3Protocol.clientMessageId(seq, System.currentTimeMillis())
            val url = URL(Os3Protocol.OS3_BASE + "/api/v1/messages")
            conn = url.openConnection() as HttpURLConnection
            conn.requestMethod = "POST"
            conn.connectTimeout = 8000
            conn.readTimeout = 10000
            conn.doOutput = true
            conn.setRequestProperty("Authorization", "Bearer $key")
            conn.setRequestProperty("Idempotency-Key", cid)
            conn.setRequestProperty("Content-Type", "application/json")
            val body = Os3Protocol.messageBody(text).toByteArray(Charsets.UTF_8)
            conn.outputStream.use { it.write(body) }
            val code = conn.responseCode
            if (code in 200..299) null else "gateway_http_$code"
        } catch (e: Exception) {
            "gateway_network"
        } finally {
            try { conn?.disconnect() } catch (_: Exception) { }
        }
    }

    // --- gateway socket lifecycle ------------------------------------------------

    private fun restartSocket() {
        try { wsSock?.close() } catch (_: Exception) { }
        wsReady = false
        wsSock = null
        ensureSocket()
    }

    private fun ensureSocket() {
        if (app == null) return
        if (!hasGateway()) return
        val t = socketThread
        if (t != null && t.isAlive) return
        val nt = Thread({ socketLoop() }, "os3-gateway-socket")
        nt.isDaemon = true
        socketThread = nt
        nt.start()
    }

    private fun socketLoop() {
        var backoffMs = 1000L
        while (hasGateway() && !wsFatal) {
            val key = gatewayKey()
            try {
                val routeJson = routeLookup(key)
                val wsUrl = Os3Protocol.routeWsUrl(routeJson)
                val ws = MiniWebSocket(wsUrl, { f -> onFrame(f) }, { })
                wsSock = ws
                ws.connect(8000)
                ws.sendText(initFrame(key))
                backoffMs = 1000L
                while (ws.open && !wsFatal && hasGateway()) Thread.sleep(200)
                ws.close()
            } catch (e: Exception) {
                // retry with backoff below; AUTH failures stop in onFrame
            }
            wsReady = false
            if (wsFatal || !hasGateway()) break
            Thread.sleep(backoffMs)
            backoffMs = minOf(backoffMs * 2, 30000L)
        }
        wsReady = false
        socketThread = null
        if (hasGateway() && !wsFatal) ensureSocket()
    }

    private fun initFrame(key: String): String {
        val o = JSONObject()
        o.put("type", "init")
        o.put("version", 1)
        o.put("timestamp", System.currentTimeMillis())
        o.put("accessToken", key)
        o.put("channel", "gw:" + Os3Protocol.gatewayId(key))
        return o.toString()
    }

    private fun onFrame(frame: String) {
        val type = try { JSONObject(frame).optString("type") } catch (e: Exception) { "" }
        if (type == "init_ack") {
            wsReady = true
            return
        }
        val reply = Os3Protocol.parseAgentReply(frame)
        if (reply != null) {
            store.add("agent", reply.second, "gateway")
            return
        }
        if (Os3Protocol.socketFatal(frame)) {
            wsFatal = true
            wsReady = false
            try { wsSock?.close() } catch (_: Exception) { }
        }
    }

    private fun routeLookup(key: String): String? {
        var conn: HttpURLConnection? = null
        return try {
            val url = URL(Os3Protocol.OS3_BASE + "/session-directory/route")
            conn = url.openConnection() as HttpURLConnection
            conn.requestMethod = "POST"
            conn.connectTimeout = 5000
            conn.readTimeout = 5000
            conn.doOutput = false
            conn.setRequestProperty("Authorization", "Bearer $key")
            if (conn.responseCode !in 200..299) return null
            conn.inputStream.bufferedReader().use { it.readText() }
        } catch (e: Exception) {
            null
        } finally {
            try { conn?.disconnect() } catch (_: Exception) { }
        }
    }
}
