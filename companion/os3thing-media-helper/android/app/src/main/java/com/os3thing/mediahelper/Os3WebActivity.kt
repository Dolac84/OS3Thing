package com.os3thing.mediahelper

import android.app.Activity
import android.graphics.Color
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

/**
 * The "basic browser inside the companion app": loads https://os3.rabbit.tech
 * so the user can sign in on the phone. CookieManager keeps the session, and
 * while this screen is open the bridge can drive the chat box (Os3WebShim) and
 * read the newest assistant reply out of the DOM. This is the fallback
 * transport when no gateway key is set.
 */
class Os3WebActivity : Activity() {

    private lateinit var web: WebView
    private val handler = Handler(Looper.getMainLooper())
    private var lastReply = ""
    private var haveBaseline = false

    private val replyPoll = object : Runnable {
        override fun run() {
            readReply()
            handler.postDelayed(this, REPLY_POLL_MS)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val root = LinearLayout(this)
        root.orientation = LinearLayout.VERTICAL
        root.setBackgroundColor(Color.WHITE)

        val bar = LinearLayout(this)
        bar.orientation = LinearLayout.HORIZONTAL
        bar.setPadding(24, 24, 24, 16)

        val title = TextView(this)
        title.text = "OS3 — sign in on this phone"
        title.textSize = 16f
        title.setTextColor(Color.BLACK)
        title.layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        bar.addView(title)

        val close = Button(this)
        close.text = "Done"
        close.setOnClickListener { finish() }
        bar.addView(close)
        root.addView(bar)

        web = WebView(this)
        web.settings.javaScriptEnabled = true
        web.settings.domStorageEnabled = true
        web.settings.databaseEnabled = true
        web.settings.loadWithOverviewMode = true
        web.settings.useWideViewPort = true
        val cm = CookieManager.getInstance()
        cm.setAcceptCookie(true)
        cm.setAcceptThirdPartyCookies(web, true)
        web.webViewClient = WebViewClient()
        root.addView(web, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))

        setContentView(root)
        web.loadUrl(Os3Protocol.OS3_BASE)
        Os3WebBridge.attach(this)
    }

    override fun onResume() {
        super.onResume()
        Os3WebBridge.attach(this)
        handler.removeCallbacks(replyPoll)
        handler.postDelayed(replyPoll, REPLY_POLL_MS)
    }

    override fun onPause() {
        super.onPause()
        handler.removeCallbacks(replyPoll)
        try { CookieManager.getInstance().flush() } catch (_: Exception) { }
    }

    override fun onDestroy() {
        handler.removeCallbacks(replyPoll)
        Os3WebBridge.detach(this)
        try { web.destroy() } catch (_: Exception) { }
        super.onDestroy()
    }

    /** Called from the HTTP thread: types the text into the OS3 chat box and presses send. */
    fun submitText(text: String): Boolean {
        if (Looper.myLooper() == Looper.getMainLooper()) {
            web.evaluateJavascript(Os3WebShim.sendJs(text), null)
            return true
        }
        var ok = false
        val done = java.util.concurrent.CountDownLatch(1)
        runOnUiThread {
            try {
                web.evaluateJavascript(Os3WebShim.sendJs(text), null)
                ok = true
            } finally {
                done.countDown()
            }
        }
        try { done.await(3, java.util.concurrent.TimeUnit.SECONDS) } catch (_: Exception) { }
        return ok
    }

    private fun readReply() {
        web.evaluateJavascript(Os3WebShim.READ_JS) { raw ->
            val text = decodeJsString(raw)
            if (text.isEmpty()) return@evaluateJavascript
            if (!haveBaseline) {
                // First read after load is whatever was already on screen; adopt it, don't replay history.
                haveBaseline = true
                lastReply = text
                return@evaluateJavascript
            }
            if (text != lastReply) {
                lastReply = text
                Os3WebBridge.setLatestReply(text)
            }
        }
    }

    private fun decodeJsString(raw: String?): String {
        if (raw == null || raw == "null") return ""
        return try {
            val v = org.json.JSONTokener(raw).nextValue()
            if (v is String) v else ""
        } catch (e: Exception) {
            ""
        }
    }

    companion object {
        const val REPLY_POLL_MS = 1200L
    }
}
