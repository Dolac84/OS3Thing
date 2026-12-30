package com.os3thing.mediahelper

import org.json.JSONObject
import java.io.ByteArrayInputStream
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class Os3ProtocolTest {

    @Test
    fun gatewayIdComesFromKey() {
        assertEquals("gw_e4b1580dab737085", Os3Protocol.gatewayId("os3g_gw_e4b1580dab737085_s3cr3t"))
        assertTrue(Os3Protocol.isGatewayKey("os3g_gw_e4b1580dab737085_s3cr3t"))
        assertEquals("", Os3Protocol.gatewayId("os3g_only"))
        assertEquals("", Os3Protocol.gatewayId("os3x_gw_a_b"))
        assertEquals("", Os3Protocol.gatewayId(""))
        assertEquals("", Os3Protocol.gatewayId(null))
        assertFalse(Os3Protocol.isGatewayKey(""))
    }

    @Test
    fun clientMessageIdMatchesSocketRule() {
        val id = Os3Protocol.clientMessageId(7, 1767062400000)
        assertTrue(Regex("^[A-Za-z0-9_-]{1,128}$").matches(id), id)
        assertTrue(id.startsWith("ct-"))
    }

    @Test
    fun parseSendValidatesBody() {
        assertEquals("hello there", Os3Protocol.parseSend("""{"text":"  hello there  "}"""))
        assertEquals("missing_text", assertFailsWith<IllegalArgumentException> {
            Os3Protocol.parseSend("""{"text":"   "}""")
        }.message)
        assertEquals("bad_json", assertFailsWith<IllegalArgumentException> {
            Os3Protocol.parseSend("nope")
        }.message)
        assertEquals("text_too_long", assertFailsWith<IllegalArgumentException> {
            Os3Protocol.parseSend(JSONObject().put("text", "x".repeat(Os3Protocol.MAX_TEXT + 1)).toString())
        }.message)
    }

    @Test
    fun messageBodyIsJustText() {
        val o = JSONObject(Os3Protocol.messageBody("what's on my plate?"))
        assertEquals("what's on my plate?", o.getString("text"))
        assertEquals(1, o.length())
    }

    @Test
    fun sendAndReplyPayloads() {
        val ok = JSONObject(Os3Protocol.sendPayload(true, 5, "gateway"))
        assertTrue(ok.getBoolean("ok"))
        assertEquals(5L, ok.getLong("id"))
        assertEquals("gateway", ok.getString("transport"))
        val bad = JSONObject(Os3Protocol.sendPayload(false, 0, "none", "no_transport"))
        assertFalse(bad.getBoolean("ok"))
        assertEquals("no_transport", bad.getString("error"))

        val store = Os3ReplyStore()
        store.add("agent", "first", "gateway", 100)
        store.add("agent", "second", "gateway", 200)
        val payload = JSONObject(Os3Protocol.repliesPayload(store.since(1), store.latestId(), "gateway"))
        assertTrue(payload.getBoolean("ok"))
        assertEquals(2L, payload.getLong("next"))
        val arr = payload.getJSONArray("replies")
        assertEquals(1, arr.length())
        assertEquals("second", arr.getJSONObject(0).getString("text"))
        assertEquals(2L, arr.getJSONObject(0).getLong("id"))
    }

    @Test
    fun statusPayload() {
        val o = JSONObject(Os3Protocol.statusPayload("webview", true))
        assertEquals("webview", o.getString("transport"))
        assertTrue(o.getBoolean("webview"))
        assertEquals("0.2.0", o.getString("version"))
    }

    @Test
    fun agentReplyOnlyFromAgentChatMessages() {
        val line = """{"type":"chat.message","version":1,"messageId":"msg_1","role":"agent","text":"posted.","replyTo":"ct-abc-1"}"""
        val r = Os3Protocol.parseAgentReply(line)
        assertEquals("ct-abc-1", r?.first)
        assertEquals("posted.", r?.second)
        assertNull(Os3Protocol.parseAgentReply("""{"type":"chat.message","role":"user","text":"hi"}"""))
        assertNull(Os3Protocol.parseAgentReply("""{"type":"chat.message_draft","messageId":"m","text":"part"}"""))
        assertNull(Os3Protocol.parseAgentReply("""{"type":"init_ack"}"""))
        assertNull(Os3Protocol.parseAgentReply("garbage"))
    }

    @Test
    fun fatalSocketFrames() {
        assertTrue(Os3Protocol.socketFatal("""{"type":"error","code":"AUTH_FAILED"}"""))
        assertTrue(Os3Protocol.socketFatal("""{"type":"error","code":"NOT_PROVISIONED"}"""))
        assertTrue(Os3Protocol.socketFatal("""{"type":"closing","reason":"revoked"}"""))
        assertFalse(Os3Protocol.socketFatal("""{"type":"error","code":"RATE_LIMITED"}"""))
        assertFalse(Os3Protocol.socketFatal("""{"type":"chat.message","role":"agent","text":"x"}"""))
    }

    @Test
    fun routeUrlResolution() {
        assertEquals("wss://os3-abc123.rabbit.tech/ws", Os3Protocol.routeWsUrl("""{"kind":"route","instanceId":"abc123"}"""))
        assertEquals("wss://os3.rabbit.tech/ws", Os3Protocol.routeWsUrl("""{"kind":"any"}"""))
        assertEquals("wss://os3.rabbit.tech/ws", Os3Protocol.routeWsUrl(null))
        assertEquals("wss://os3.rabbit.tech/ws", Os3Protocol.wsUrlFor("https://os3.rabbit.tech"))
    }

    @Test
    fun replyStoreIdsAreMonotonicAndCapped() {
        val store = Os3ReplyStore(cap = 3)
        val a = store.add("agent", "a", "gateway", 1)
        val b = store.add("agent", "b", "gateway", 2)
        val c = store.add("agent", "c", "gateway", 3)
        val d = store.add("agent", "d", "gateway", 4)
        assertEquals(1L, a.id)
        assertEquals(4L, d.id)
        assertEquals(listOf("b", "c", "d"), store.since(0).map { it.text })
        assertEquals(listOf("c", "d"), store.since(b.id).map { it.text })
        assertEquals(4L, store.latestId())
        assertEquals(emptyList(), store.since(c.id + 1))
    }
}

class WsFramesTest {

    @Test
    fun clientTextFrameIsMaskedAndRoundTrips() {
        val frame = WsFrames.textFrame("hi")
        assertEquals(0x81, frame[0].toInt() and 0xff)
        assertTrue((frame[1].toInt() and 0x80) != 0) // masked
        assertEquals(2, frame[1].toInt() and 0x7f)
        val mask = frame.sliceArray(2..5)
        val payload = frame.sliceArray(6..7)
        val decoded = String(ByteArray(2) { i -> (payload[i].toInt() xor mask[i % 4].toInt()).toByte() })
        assertEquals("hi", decoded)
    }

    @Test
    fun clientLongFrameUses16BitLength() {
        val text = "x".repeat(200)
        val frame = WsFrames.textFrame(text)
        assertEquals(126, frame[1].toInt() and 0x7f)
        assertEquals(200, ((frame[2].toInt() and 0xff) shl 8) or (frame[3].toInt() and 0xff))
    }

    @Test
    fun readFrameReadsUnmaskedServerFrame() {
        val payload = "{\"type\":\"init_ack\"}".toByteArray()
        val header = byteArrayOf(0x81.toByte(), payload.size.toByte())
        val f = WsFrames.readFrame(ByteArrayInputStream(header + payload))
        assertEquals(WsFrames.OP_TEXT, f?.opcode)
        assertEquals("{\"type\":\"init_ack\"}", String(f!!.payload))
        assertNull(WsFrames.readFrame(ByteArrayInputStream(ByteArray(0))))
    }

    @Test
    fun readFrameReadsPingWith16BitLength() {
        val payload = ByteArray(300) { 7 }
        val header = byteArrayOf(0x89.toByte(), 126, 1, 44)
        val f = WsFrames.readFrame(ByteArrayInputStream(header + payload))
        assertEquals(WsFrames.OP_PING, f?.opcode)
        assertEquals(300, f?.payload?.size)
    }
}
