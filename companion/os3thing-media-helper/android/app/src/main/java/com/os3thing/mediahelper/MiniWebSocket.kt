package com.os3thing.mediahelper

import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.io.OutputStream
import java.net.InetSocketAddress
import java.net.Socket
import java.net.URI
import java.security.SecureRandom
import java.util.Base64
import javax.net.ssl.SNIHostName
import javax.net.ssl.SSLSocket
import javax.net.ssl.SSLSocketFactory

/**
 * Minimal RFC 6455 client: enough for the OS3 /ws gateway socket (text frames,
 * ping/pong, close). No third-party libraries, so it is hand-rolled; the frame
 * codec is pure and covered by WsFramesTest.
 */
object WsFrames {
    const val OP_TEXT = 1
    const val OP_CLOSE = 8
    const val OP_PING = 9
    const val OP_PONG = 10

    data class Frame(val opcode: Int, val payload: ByteArray)

    private val random = SecureRandom()

    /** A frame the client sends; RFC 6455 requires client frames to be masked. */
    fun clientFrame(opcode: Int, payload: ByteArray): ByteArray {
        val out = ByteArrayOutputStream()
        out.write(0x80 or (opcode and 0x0f))
        val len = payload.size
        if (len < 126) {
            out.write(0x80 or len)
        } else if (len < 65536) {
            out.write(0x80 or 126)
            out.write((len shr 8) and 0xff)
            out.write(len and 0xff)
        } else {
            out.write(0x80 or 127)
            for (i in 7 downTo 0) out.write(((len.toLong() shr (8 * i)) and 0xff).toInt())
        }
        val mask = ByteArray(4)
        random.nextBytes(mask)
        out.write(mask)
        for (i in 0 until len) out.write((payload[i].toInt() xor mask[i % 4].toInt()) and 0xff)
        return out.toByteArray()
    }

    fun textFrame(text: String): ByteArray = clientFrame(OP_TEXT, text.toByteArray(Charsets.UTF_8))
    fun pongFrame(payload: ByteArray): ByteArray = clientFrame(OP_PONG, payload)
    fun closeFrame(): ByteArray = clientFrame(OP_CLOSE, ByteArray(0))

    /**
     * Read one complete frame (server frames are unmasked). Handles fragmented
     * messages by returning the continuation payload with its opcode. Null on EOF.
     */
    fun readFrame(input: InputStream): Frame? {
        val b0 = input.read()
        if (b0 < 0) return null
        val b1 = input.read()
        if (b1 < 0) return null
        val opcode = b0 and 0x0f
        val masked = (b1 and 0x80) != 0
        var len = (b1 and 0x7f).toLong()
        if (len == 126L) {
            len = ((input.read() and 0xff).toLong() shl 8) or (input.read() and 0xff).toLong()
        } else if (len == 127L) {
            var v = 0L
            for (i in 0 until 8) v = (v shl 8) or (input.read() and 0xff).toLong()
            len = v
        }
        if (len < 0 || len > 4L * 1024 * 1024) return null
        val mask = if (masked) ByteArray(4).also { readFully(input, it) } else null
        val payload = ByteArray(len.toInt())
        readFully(input, payload)
        if (mask != null) for (i in payload.indices) payload[i] = (payload[i].toInt() xor mask[i % 4].toInt()).toByte()
        return Frame(opcode, payload)
    }

    private fun readFully(input: InputStream, buf: ByteArray) {
        var off = 0
        while (off < buf.size) {
            val n = input.read(buf, off, buf.size - off)
            if (n < 0) throw java.io.EOFException("socket closed")
            off += n
        }
    }
}

class MiniWebSocket(
    private val url: String,
    private val onText: (String) -> Unit,
    private val onClosed: (String) -> Unit
) {
    private var socket: Socket? = null
    private var input: BufferedInputStream? = null
    private var output: OutputStream? = null
    private var readerThread: Thread? = null

    @Volatile
    var open: Boolean = false
        private set

    /** Blocking connect + handshake. Throws on failure. */
    fun connect(timeoutMs: Int = 8000) {
        val uri = URI(url)
        val host = uri.host
        val wss = uri.scheme.equals("wss", ignoreCase = true)
        val port = if (uri.port > 0) uri.port else if (wss) 443 else 80
        var s: Socket
        if (wss) {
            val ssl = SSLSocketFactory.getDefault().createSocket(host, port) as SSLSocket
            ssl.soTimeout = timeoutMs
            try {
                val params = ssl.sslParameters
                params.serverNames = listOf(SNIHostName(host))
                ssl.sslParameters = params
            } catch (_: Exception) { }
            ssl.startHandshake()
            s = ssl
        } else {
            s = Socket()
            s.connect(InetSocketAddress(host, port), timeoutMs)
        }
        s.soTimeout = 0
        socket = s
        val inp = BufferedInputStream(s.getInputStream())
        val out = s.getOutputStream()
        input = inp
        output = out

        val keyBytes = ByteArray(16)
        SecureRandom().nextBytes(keyBytes)
        val key = Base64.getEncoder().encodeToString(keyBytes)
        val path = (uri.rawPath ?: "").ifEmpty { "/" } + (if (uri.rawQuery != null) "?" + uri.rawQuery else "")
        val hostHeader = if ((wss && port == 443) || (!wss && port == 80)) host else "$host:$port"
        val req = "GET $path HTTP/1.1\r\n" +
            "Host: $hostHeader\r\n" +
            "Upgrade: websocket\r\n" +
            "Connection: Upgrade\r\n" +
            "Sec-WebSocket-Key: $key\r\n" +
            "Sec-WebSocket-Version: 13\r\n\r\n"
        out.write(req.toByteArray(Charsets.US_ASCII))
        out.flush()

        val status = readLine(inp) ?: throw java.io.IOException("no handshake")
        if (!status.contains(" 101")) throw java.io.IOException("handshake: $status")
        while (true) {
            val line = readLine(inp) ?: break
            if (line.isEmpty()) break
        }
        open = true

        val t = Thread({
            var reason = "closed"
            try {
                while (open) {
                    val f = WsFrames.readFrame(inp) ?: break
                    when (f.opcode) {
                        WsFrames.OP_TEXT -> onText(String(f.payload, Charsets.UTF_8))
                        WsFrames.OP_PING -> synchronized(this) { out.write(WsFrames.pongFrame(f.payload)); out.flush() }
                        WsFrames.OP_CLOSE -> { reason = "websocket closed"; break }
                        else -> { }
                    }
                }
            } catch (e: Exception) {
                reason = "socket: " + (e.javaClass.simpleName)
            } finally {
                open = false
                try { s.close() } catch (_: Exception) { }
                onClosed(reason)
            }
        }, "os3-ws-reader")
        t.isDaemon = true
        readerThread = t
        t.start()
    }

    /** Send a text frame. Returns false when the socket is not open. */
    fun sendText(text: String): Boolean {
        val o = output ?: return false
        if (!open) return false
        return try {
            synchronized(this) {
                o.write(WsFrames.textFrame(text))
                o.flush()
            }
            true
        } catch (e: Exception) {
            false
        }
    }

    fun close() {
        open = false
        val s = socket ?: return
        try { output?.write(WsFrames.closeFrame()); output?.flush() } catch (_: Exception) { }
        try { s.close() } catch (_: Exception) { }
    }

    private fun readLine(inp: InputStream): String? {
        val sb = StringBuilder()
        while (true) {
            val c = inp.read()
            if (c < 0) return if (sb.isEmpty()) null else sb.toString()
            if (c == '\n'.code) {
                if (sb.isNotEmpty() && sb[sb.length - 1] == '\r') sb.setLength(sb.length - 1)
                return sb.toString()
            }
            sb.append(c.toChar())
        }
    }
}
