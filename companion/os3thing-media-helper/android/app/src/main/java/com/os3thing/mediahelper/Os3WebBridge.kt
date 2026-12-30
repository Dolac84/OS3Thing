package com.os3thing.mediahelper

import java.lang.ref.WeakReference

/**
 * Link from the HTTP routes to the WebView the user signed in with. The WebView
 * only exists while Os3WebActivity is alive, so the WebView transport is
 * available only then (the gateway-key transport works in the background).
 */
object Os3WebBridge {
    private var activity: WeakReference<Os3WebActivity>? = null

    @Volatile
    private var attached: Boolean = false

    fun attach(a: Os3WebActivity) {
        activity = WeakReference(a)
        attached = true
    }

    fun detach(a: Os3WebActivity) {
        if (activity?.get() === a) {
            activity = null
            attached = false
        }
    }

    fun isAvailable(): Boolean = attached && activity?.get() != null

    fun send(text: String): Boolean {
        val a = activity?.get() ?: return false
        return a.submitText(text)
    }

    fun setLatestReply(text: String) {
        if (text.isEmpty()) return
        Os3Bridge.store.add("agent", text, "webview")
    }
}
