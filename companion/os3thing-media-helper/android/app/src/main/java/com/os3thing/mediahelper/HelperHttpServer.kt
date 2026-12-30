package com.os3thing.mediahelper

import android.content.Context
import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.io.OutputStream
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.URLDecoder

/**
 * Tiny HTTP endpoint for the Car Thing. Three routes and a CORS preflight:
 *
 *   GET  /session          -> JSON snapshot of all active media sessions
 *   GET  /art?package=..   -> album art bytes (image/jpeg)
 *   POST /command          -> {"package":"..","action":"play|pause|playpause|next|prev|seek|forward|backward","position":ms,"skipMs":ms}
 *   GET  /ping             -> {"ok":true,...}
 *
 * Bound to all interfaces on a fixed port, so it is reachable on the phone's
 * Bluetooth tether address and on Wi-Fi.
 */
class HelperHttpServer(private val context: Context, private val port: Int = PORT) {

    private var serverSocket: ServerSocket? = null
    private var acceptThread: Thread? = null

    @Volatile
    var running: Boolean = false
        private set

    fun start(): Boolean {
        if (running) return true
        try {
            val ss = ServerSocket()
            ss.reuseAddress = true
            ss.bind(InetSocketAddress(InetAddress.getByName("0.0.0.0"), port))
            serverSocket = ss
            running = true
            acceptThread = Thread({ acceptLoop(ss) }, "os3thing-http-accept").also {
                it.isDaemon = true
                it.start()
            }
            return true
        } catch (e: Exception) {
            running = false
            return false
        }
    }

    fun stop() {
        running = false
        try { serverSocket?.close() } catch (_: Exception) {}
        serverSocket = null
    }

    private fun acceptLoop(ss: ServerSocket) {
        while (running) {
            val socket = try {
                ss.accept()
            } catch (e: Exception) {
                if (!running) break
                continue
            }
            Thread({ handleConnection(socket) }, "os3thing-http-conn").apply {
                isDaemon = true
                start()
            }
        }
    }

    private fun handleConnection(socket: Socket) {
        try {
            socket.soTimeout = 5000
            val input = BufferedInputStream(socket.getInputStream())
            val out = socket.getOutputStream()
            val requestLine = readLine(input) ?: return
            val parts = requestLine.split(' ')
            if (parts.size < 2) { respond(out, "400 Bad Request", "text/plain", "bad request".toByteArray()); return }
            val method = parts[0].uppercase()
            val target = parts[1]
            val headers = HashMap<String, String>()
            while (true) {
                val line = readLine(input) ?: break
                if (line.isEmpty()) break
                val idx = line.indexOf(':')
                if (idx > 0) headers[line.substring(0, idx).trim().lowercase()] = line.substring(idx + 1).trim()
            }
            val contentLength = headers["content-length"]?.toIntOrNull() ?: 0
            val body = ByteArray(contentLength.coerceIn(0, 1024 * 1024))
            var read = 0
            while (read < body.size) {
                val n = input.read(body, read, body.size - read)
                if (n < 0) break
                read += n
            }
            val bodyText = String(body, 0, read, Charsets.UTF_8)

            val qIdx = target.indexOf('?')
            val path = if (qIdx >= 0) target.substring(0, qIdx) else target
            val query = if (qIdx >= 0) parseQuery(target.substring(qIdx + 1)) else emptyMap()

            when {
                method == "OPTIONS" -> respond(out, "204 No Content", "text/plain", ByteArray(0))
                method == "GET" && path == "/session" -> handleSession(out)
                method == "GET" && path == "/art" -> handleArt(out, query["package"])
                method == "POST" && path == "/command" -> handleCommand(out, bodyText)
                method == "POST" && path == "/os3/send" -> handleOs3Send(out, bodyText)
                method == "GET" && path == "/os3/replies" -> handleOs3Replies(out, query["since"])
                method == "GET" && path == "/os3/status" -> respond(
                    out, "200 OK", "application/json; charset=utf-8",
                    Os3Bridge.statusJson().toByteArray(Charsets.UTF_8)
                )
                method == "GET" && path == "/ping" -> respond(
                    out, "200 OK", "application/json",
                    "{\"ok\":true,\"app\":\"os3thing-media-helper\",\"version\":\"${SessionJson.VERSION}\",\"port\":$port}".toByteArray()
                )
                else -> respond(out, "404 Not Found", "application/json", "{\"ok\":false,\"error\":\"not_found\"}".toByteArray())
            }
        } catch (e: Exception) {
            // connection died or timed out; nothing to report to
        } finally {
            try { socket.close() } catch (_: Exception) {}
        }
    }

    private fun handleSession(out: OutputStream) {
        val hasAccess = MediaReader.hasNotificationAccess(context)
        val (access, sessions) = if (hasAccess) MediaReader.snapshot(context) else Pair(false, emptyList())
        val json = SessionJson.sessionsPayload(sessions, access, System.currentTimeMillis())
        respond(out, "200 OK", "application/json; charset=utf-8", json.toByteArray(Charsets.UTF_8))
    }

    private fun handleArt(out: OutputStream, pkg: String?) {
        val data = if (pkg.isNullOrEmpty()) null else ArtCache.get(pkg)
        if (data == null) {
            respond(out, "404 Not Found", "application/json", "{\"ok\":false,\"error\":\"no_art\"}".toByteArray())
        } else {
            respond(out, "200 OK", "image/jpeg", data, cache = "public, max-age=3600")
        }
    }

    private fun handleCommand(out: OutputStream, bodyText: String) {
        val req = try {
            SessionJson.parseCommand(bodyText)
        } catch (e: IllegalArgumentException) {
            respond(out, "400 Bad Request", "application/json",
                SessionJson.commandResult(false, e.message ?: "bad_request").toByteArray())
            return
        }
        val err = MediaCommands.dispatch(context, req)
        if (err == null) {
            respond(out, "200 OK", "application/json", SessionJson.commandResult(true).toByteArray())
        } else {
            val code = if (err == "unknown_action") 400 else if (err == "no_such_session") 404 else 500
            respond(out, "$code ${if (code == 400) "Bad Request" else if (code == 404) "Not Found" else "Internal Server Error"}",
                "application/json", SessionJson.commandResult(false, err).toByteArray())
        }
    }

    private fun handleOs3Send(out: OutputStream, bodyText: String) {
        val text = try {
            Os3Protocol.parseSend(bodyText)
        } catch (e: IllegalArgumentException) {
            respond(out, "400 Bad Request", "application/json",
                Os3Protocol.sendPayload(false, 0, "none", e.message ?: "bad_request").toByteArray())
            return
        }
        val payload = Os3Bridge.send(text)
        val ok = try { org.json.JSONObject(payload).optBoolean("ok", false) } catch (_: Exception) { false }
        if (ok) respond(out, "200 OK", "application/json; charset=utf-8", payload.toByteArray(Charsets.UTF_8))
        else respond(out, "503 Service Unavailable", "application/json; charset=utf-8", payload.toByteArray(Charsets.UTF_8))
    }

    private fun handleOs3Replies(out: OutputStream, since: String?) {
        val id = since?.trim()?.toLongOrNull() ?: 0L
        val payload = Os3Bridge.repliesJson(if (id < 0) 0L else id)
        respond(out, "200 OK", "application/json; charset=utf-8", payload.toByteArray(Charsets.UTF_8))
    }

    private fun parseQuery(q: String): Map<String, String> {
        val out = HashMap<String, String>()
        for (pair in q.split('&')) {
            if (pair.isEmpty()) continue
            val i = pair.indexOf('=')
            val k = if (i >= 0) pair.substring(0, i) else pair
            val v = if (i >= 0) pair.substring(i + 1) else ""
            try {
                out[URLDecoder.decode(k, "UTF-8")] = URLDecoder.decode(v, "UTF-8")
            } catch (_: Exception) {
                out[k] = v
            }
        }
        return out
    }

    private fun readLine(input: InputStream): String? {
        val sb = StringBuilder()
        while (true) {
            val c = input.read()
            if (c < 0) return if (sb.isEmpty()) null else sb.toString()
            if (c == '\n'.code) {
                if (sb.isNotEmpty() && sb[sb.length - 1] == '\r') sb.setLength(sb.length - 1)
                return sb.toString()
            }
            sb.append(c.toChar())
            if (sb.length > 8192) return sb.toString()
        }
    }

    private fun respond(out: OutputStream, status: String, contentType: String, body: ByteArray, cache: String = "no-store") {
        val head = "HTTP/1.1 $status\r\n" +
            "Content-Type: $contentType\r\n" +
            "Content-Length: ${body.size}\r\n" +
            "Access-Control-Allow-Origin: *\r\n" +
            "Access-Control-Allow-Headers: Content-Type\r\n" +
            "Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n" +
            "Cache-Control: $cache\r\n" +
            "Connection: close\r\n\r\n"
        out.write(head.toByteArray(Charsets.UTF_8))
        out.write(body)
        out.flush()
    }

    companion object {
        const val PORT = 8477
    }
}
