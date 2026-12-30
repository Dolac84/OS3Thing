package com.os3thing.mediahelper

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.text.InputType
import android.view.Gravity
import android.view.ViewGroup
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

/**
 * One screen: media-helper status, notification access, the OS3 gateway key
 * (entered once, stored on the phone, never shown again) and the OS3 browser
 * button for the WebView fallback. Starting the app arms the service.
 */
class MainActivity : Activity() {

    private lateinit var status: TextView
    private lateinit var accessText: TextView
    private lateinit var toggleButton: Button
    private lateinit var keyState: TextView
    private lateinit var keyInput: EditText

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val scroll = ScrollView(this)
        val root = LinearLayout(this)
        root.orientation = LinearLayout.VERTICAL
        root.setBackgroundColor(Color.WHITE)
        root.setPadding(48, 96, 48, 48)
        scroll.addView(root)

        val title = TextView(this)
        title.text = "OS3Thing Media Helper"
        title.textSize = 24f
        title.setTextColor(Color.BLACK)
        root.addView(title)

        status = TextView(this)
        status.textSize = 16f
        status.setTextColor(Color.DKGRAY)
        status.setPadding(0, 24, 0, 0)
        root.addView(status)

        accessText = TextView(this)
        accessText.textSize = 14f
        accessText.setTextColor(Color.DKGRAY)
        accessText.setPadding(0, 24, 0, 0)
        root.addView(accessText)

        val accessButton = Button(this)
        accessButton.text = "Notification access settings"
        accessButton.setOnClickListener {
            startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
        }
        root.addView(accessButton, lp())

        toggleButton = Button(this)
        toggleButton.text = "Stop"
        toggleButton.setOnClickListener {
            if (HelperService.running) HelperService.stop(this) else HelperService.start(this)
            refresh()
        }
        root.addView(toggleButton, lp())

        // --- OS3 bridge -----------------------------------------------------
        val os3Title = TextView(this)
        os3Title.text = "OS3 bridge"
        os3Title.textSize = 20f
        os3Title.setTextColor(Color.BLACK)
        os3Title.setPadding(0, 48, 0, 0)
        root.addView(os3Title)

        keyState = TextView(this)
        keyState.textSize = 14f
        keyState.setTextColor(Color.DKGRAY)
        keyState.setPadding(0, 16, 0, 0)
        root.addView(keyState)

        keyInput = EditText(this)
        keyInput.hint = "Gateway key (os3g_...)"
        keyInput.inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
        keyInput.setSingleLine(true)
        root.addView(keyInput, lp())

        val saveKey = Button(this)
        saveKey.text = "Save gateway key"
        saveKey.setOnClickListener {
            val k = keyInput.text.toString().trim()
            if (Os3Protocol.isGatewayKey(k)) {
                Os3Bridge.saveGatewayKey(k)
                keyInput.setText("")
                keyState.text = "Gateway key: saved on this phone (not shown)."
            } else {
                keyState.text = "Gateway key: not saved - it must look like os3g_gw_..._..."
            }
        }
        root.addView(saveKey, lp())

        val clearKey = Button(this)
        clearKey.text = "Remove gateway key"
        clearKey.setOnClickListener {
            Os3Bridge.clearGatewayKey()
            keyInput.setText("")
            refresh()
        }
        root.addView(clearKey, lp())

        val openOs3 = Button(this)
        openOs3.text = "Open OS3 browser (sign in on this phone)"
        openOs3.setOnClickListener {
            startActivity(Intent(this, Os3WebActivity::class.java))
        }
        root.addView(openOs3, lp())

        setContentView(scroll)

        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)
        }

        // Launching the app is the "run once after install" step: arm the service now.
        HelperService.start(this)
        Os3Bridge.init(applicationContext)
    }

    override fun onResume() {
        super.onResume()
        refresh()
    }

    private fun lp(): LinearLayout.LayoutParams {
        val p = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
        p.topMargin = 24
        return p
    }

    private fun refresh() {
        val granted = MediaReader.hasNotificationAccess(this)
        status.text = "Service: " + (if (HelperService.running) "running" else "stopped") +
            "\nEndpoint: http://<phone-tether-ip>:${HelperHttpServer.PORT}/session" +
            "  |  /os3/send  /os3/replies  /os3/status"
        accessText.text = if (granted) {
            "Notification access: granted. GET /session is readable."
        } else {
            "Notification access: NOT granted. Open the settings below, enable OS3Thing Media Helper under \"Not listening\" / \"Snoozing\" -> allowed, then come back."
        }
        toggleButton.text = if (HelperService.running) "Stop" else "Start"
        toggleButton.gravity = Gravity.CENTER
        val hasKey = Os3Bridge.hasGateway()
        val transport = Os3Bridge.transport()
        keyState.text = (if (hasKey) "Gateway key: saved on this phone (not shown)." else "Gateway key: not set.") +
            "\nOS3 transport: " + (if (transport == "gateway") "gateway key" else if (transport == "webview") "OS3 browser" else "none - save a key or open the OS3 browser")
    }
}
