package com.os3thing.mediahelper

import org.json.JSONObject
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class SessionJsonTest {

    private fun audible() = SessionInfo(
        packageName = "com.audible.application",
        app = "audible",
        title = "Hell's Rejects, Books 1-4, Book 3 - The Devils Do: Chapter 43",
        artist = "M.R. Forbes",
        album = "book series",
        duration = -1,
        position = 6627,
        playing = false,
        state = "paused",
        actions = listOf("play", "pause", "next", "prev", "seek", "forward", "backward"),
        art = "/art?package=com.audible.application&v=1a2b3c4d",
        updated = 1767062400000
    )

    private fun spotify() = SessionInfo(
        packageName = "com.spotify.music",
        app = "spotify",
        title = "Exhale",
        artist = "Jay Hardway",
        album = "Exhale",
        duration = 180000,
        position = 116004,
        playing = true,
        state = "playing",
        actions = listOf("play", "pause", "next", "prev", "seek"),
        art = null,
        updated = 1767062400000
    )

    @Test
    fun sessionsPayloadCarriesEveryField() {
        val json = SessionJson.sessionsPayload(listOf(spotify(), audible()), true, 1767062400000)
        val root = JSONObject(json)
        assertTrue(root.getBoolean("ok"))
        assertEquals(1767062400000, root.getLong("ts"))
        val arr = root.getJSONArray("sessions")
        assertEquals(2, arr.length())

        val s0 = arr.getJSONObject(0)
        assertEquals("com.spotify.music", s0.getString("package"))
        assertEquals("spotify", s0.getString("app"))
        assertEquals("Exhale", s0.getString("title"))
        assertEquals("Jay Hardway", s0.getString("artist"))
        assertEquals("Exhale", s0.getString("album"))
        assertEquals(180000, s0.getLong("duration"))
        assertEquals(116004, s0.getLong("position"))
        assertTrue(s0.getBoolean("playing"))
        assertEquals("playing", s0.getString("state"))
        assertFalse(s0.has("art"))

        val s1 = arr.getJSONObject(1)
        assertEquals("audible", s1.getString("app"))
        assertEquals(-1, s1.getLong("duration"))
        assertFalse(s1.getBoolean("playing"))
        assertEquals("paused", s1.getString("state"))
        assertEquals(7, s1.getJSONArray("actions").length())
        assertEquals("/art?package=com.audible.application&v=1a2b3c4d", s1.getString("art"))
    }

    @Test
    fun noAccessPayloadIsExplicit() {
        val root = JSONObject(SessionJson.sessionsPayload(emptyList(), false, 42))
        assertFalse(root.getBoolean("ok"))
        assertEquals("no_notification_access", root.getString("error"))
        assertEquals(0, root.getJSONArray("sessions").length())
    }

    @Test
    fun parseCommandReadsActionPackageAndPosition() {
        val req = SessionJson.parseCommand("""{"package":"com.audible.application","action":"seek","position":12345}""")
        assertEquals("com.audible.application", req.packageName)
        assertEquals("seek", req.action)
        assertEquals(12345L, req.position)
        assertNull(req.skipMs)
    }

    @Test
    fun parseCommandAllowsOmittedPackage() {
        val req = SessionJson.parseCommand("""{"action":"playpause"}""")
        assertNull(req.packageName)
        assertEquals("playpause", req.action)
    }

    @Test
    fun parseCommandRejectsUnknownOrMissingAction() {
        assertEquals("missing_action", assertFailsWith<IllegalArgumentException> {
            SessionJson.parseCommand("""{"package":"com.spotify.music"}""")
        }.message)
        assertEquals("unknown_action", assertFailsWith<IllegalArgumentException> {
            SessionJson.parseCommand("""{"action":"rewind-all"}""")
        }.message)
        assertEquals("bad_json", assertFailsWith<IllegalArgumentException> {
            SessionJson.parseCommand("not json")
        }.message)
    }

    @Test
    fun commandResultShapes() {
        assertTrue(JSONObject(SessionJson.commandResult(true)).getBoolean("ok"))
        val bad = JSONObject(SessionJson.commandResult(false, "no_such_session"))
        assertFalse(bad.getBoolean("ok"))
        assertEquals("no_such_session", bad.getString("error"))
    }

    @Test
    fun positionExtrapolation() {
        // Playing at 1x: 2 s after the reported point the position moved 2 s.
        assertEquals(12000, Positions.extrapolate(10000, 1.0f, 1000, 3000))
        // Paused (speed 0) or no clock movement: position stays put.
        assertEquals(10000, Positions.extrapolate(10000, 0.0f, 1000, 3000))
        assertEquals(10000, Positions.extrapolate(10000, 1.0f, 3000, 3000))
        // Never negative.
        assertEquals(0, Positions.extrapolate(-500, 0.0f, 0, 0))
    }
}
