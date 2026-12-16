package com.jihocare.app.ui

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.view.View
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import com.jihocare.app.R
import com.jihocare.app.data.CarePrefs
import com.jihocare.app.data.FirestoreRepository
import com.jihocare.app.sync.CareSyncService
import com.jihocare.app.widget.JihoWidgetProvider
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

class MainActivity : AppCompatActivity() {

    private lateinit var prefs: CarePrefs
    private lateinit var webView: WebView
    private lateinit var emptyUrlCard: LinearLayout
    private lateinit var tvRoleBadge: TextView

    private var lastLoadedUrl: String = ""

    private val requestNotiPermission =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) {
            CareSyncService.startSafely(this)
        }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        prefs = CarePrefs(this)
        webView = findViewById(R.id.webView)
        emptyUrlCard = findViewById(R.id.emptyUrlCard)
        tvRoleBadge = findViewById(R.id.tvRoleBadge)

        findViewById<Button>(R.id.btnOpenSettings).setOnClickListener {
            startActivity(Intent(this, SettingsActivity::class.java))
        }
        findViewById<Button>(R.id.btnGoSettingsFromEmpty).setOnClickListener {
            startActivity(Intent(this, SettingsActivity::class.java))
        }
        findViewById<Button>(R.id.btnReloadWeb).setOnClickListener {
            refreshAll()
        }

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
        }

        webView.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                val safeRole = prefs.myRole.replace("'", "")
                view?.evaluateJavascript(
                    "try { localStorage.setItem('jiho_user_role', '$safeRole'); if (window.setRole) window.setRole('$safeRole'); } catch(e) {}",
                    null
                )
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest?) {
                request?.grant(request.resources)
            }
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.visibility == View.VISIBLE && webView.canGoBack()) {
                    webView.goBack()
                } else {
                    finish()
                }
            }
        })

        ensureNotificationPermissionAndStartSync()
    }

    override fun onResume() {
        super.onResume()
        tvRoleBadge.text = prefs.myRole
        loadConfiguredWebUrl()
        CareSyncService.startSafely(this)
        syncWidgetNow()
    }

    private fun ensureNotificationPermissionAndStartSync() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) {
                requestNotiPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
                return
            }
        }
        CareSyncService.startSafely(this)
    }

    private fun loadConfiguredWebUrl() {
        val url = prefs.webUrl
        if (url.isBlank()) {
            webView.visibility = View.GONE
            emptyUrlCard.visibility = View.VISIBLE
            lastLoadedUrl = ""
            return
        }

        emptyUrlCard.visibility = View.GONE
        webView.visibility = View.VISIBLE
        if (url != lastLoadedUrl) {
            lastLoadedUrl = url
            webView.loadUrl(url)
        }
    }

    private fun refreshAll() {
        if (prefs.webUrl.isNotBlank()) {
            webView.reload()
        }
        syncWidgetNow()
    }

    private fun syncWidgetNow() {
        CoroutineScope(Dispatchers.IO).launch {
            try {
                val state = FirestoreRepository.fetchBoardState(applicationContext)
                prefs.saveCachedState(state)
                JihoWidgetProvider.updateAllWidgets(applicationContext, state)
            } catch (_: Exception) {
                JihoWidgetProvider.updateAllWidgets(applicationContext)
            }
        }
    }
}
