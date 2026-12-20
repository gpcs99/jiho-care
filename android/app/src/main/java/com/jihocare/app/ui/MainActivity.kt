package com.jihocare.app.ui

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.ViewGroup
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.WebViewAssetLoader
import com.jihocare.app.R
import com.jihocare.app.data.CarePrefs
import com.jihocare.app.data.FirestoreRepository
import com.jihocare.app.data.NetworkUtils
import com.jihocare.app.sync.CareNotificationHelper
import com.jihocare.app.sync.CareSyncService
import com.jihocare.app.sync.PendingWriteFlusher
import com.jihocare.app.sync.PendingWriteSyncWorker
import com.jihocare.app.updater.UpdateUiController
import com.jihocare.app.widget.JihoWidgetProvider
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

class MainActivity : AppCompatActivity() {

    private lateinit var prefs: CarePrefs
    private lateinit var updateUiController: UpdateUiController
    private lateinit var webView: WebView
    private lateinit var tvRoleBadge: TextView
    private lateinit var assetLoader: WebViewAssetLoader

    private var lastLoadedUrl: String = ""
    private var pendingWebPermissionRequest: PermissionRequest? = null
    private var pendingNativeAudioStart: Boolean = false
    private lateinit var nativeAudioBridge: NativeAudioBridge

    private val requestNotiPermission =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) {
            CareSyncService.startSafely(this)
        }

    private val requestAudioPermission =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
            val req = pendingWebPermissionRequest
            pendingWebPermissionRequest = null
            if (req != null) {
                if (granted) req.grant(req.resources) else req.deny()
            }
            if (pendingNativeAudioStart) {
                pendingNativeAudioStart = false
                if (granted) {
                    nativeAudioBridge.startAfterPermissionGranted()
                } else {
                    nativeAudioBridge.notifyError("마이크 권한이 거부되었습니다. 설정에서 마이크 권한을 허용해 주세요.")
                }
            }
        }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        setContentView(R.layout.activity_main)
        WindowInsetsControllerCompat(window, window.decorView).apply {
            isAppearanceLightStatusBars = false
            isAppearanceLightNavigationBars = true
        }

        prefs = CarePrefs(this)
        updateUiController = UpdateUiController(this, prefs)
        webView = findViewById(R.id.webView)
        tvRoleBadge = findViewById(R.id.tvRoleBadge)
        applySystemBarInsets()

        assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        findViewById<Button>(R.id.btnOpenSettings).setOnClickListener {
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

        nativeAudioBridge = NativeAudioBridge(this, webView) {
            pendingNativeAudioStart = true
            requestAudioPermission.launch(Manifest.permission.RECORD_AUDIO)
        }
        webView.addJavascriptInterface(nativeAudioBridge, "JihoNativeAudio")

        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest
            ): WebResourceResponse? {
                return assetLoader.shouldInterceptRequest(request.url)
            }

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
                if (request == null) return
                val wantsAudio = request.resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)
                if (wantsAudio && ContextCompat.checkSelfPermission(
                        this@MainActivity,
                        Manifest.permission.RECORD_AUDIO
                    ) != PackageManager.PERMISSION_GRANTED
                ) {
                    pendingWebPermissionRequest = request
                    requestAudioPermission.launch(Manifest.permission.RECORD_AUDIO)
                } else {
                    request.grant(request.resources)
                }
            }
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    finish()
                }
            }
        })

        ensureNotificationPermissionAndStartSync()
        updateUiController.checkForUpdateSilently()
    }

    override fun onResume() {
        super.onResume()
        tvRoleBadge.text = prefs.myRole
        loadBoardUrl()
        CareSyncService.startSafely(this)
        syncWidgetNow()
        updateUiController.resumePendingInstallIfReady()
    }

    override fun onPause() {
        if (::nativeAudioBridge.isInitialized && nativeAudioBridge.isRecording()) {
            nativeAudioBridge.cancelRecording()
        }
        super.onPause()
    }

    override fun onDestroy() {
        if (::nativeAudioBridge.isInitialized) {
            nativeAudioBridge.release()
        }
        updateUiController.destroy()
        super.onDestroy()
    }

    private fun applySystemBarInsets() {
        val rootMain = findViewById<View>(R.id.rootMain)
        val topAppBar = findViewById<View>(R.id.topAppBar)

        ViewCompat.setOnApplyWindowInsetsListener(rootMain) { _, windowInsets ->
            val topInsets = windowInsets.getInsets(
                WindowInsetsCompat.Type.statusBars() or WindowInsetsCompat.Type.displayCutout()
            )
            val bottomInsets = windowInsets.getInsets(
                WindowInsetsCompat.Type.navigationBars() or WindowInsetsCompat.Type.ime()
            )
            val sideInsets = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
            )

            topAppBar.setPadding(sideInsets.left, topInsets.top, sideInsets.right, 0)
            rootMain.setPadding(0, 0, 0, bottomInsets.bottom)

            val lp = webView.layoutParams as? ViewGroup.MarginLayoutParams
            if (lp != null && (lp.leftMargin != sideInsets.left || lp.rightMargin != sideInsets.right)) {
                lp.leftMargin = sideInsets.left
                lp.rightMargin = sideInsets.right
                webView.layoutParams = lp
            }

            windowInsets
        }
        ViewCompat.requestApplyInsets(rootMain)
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

    private fun loadBoardUrl() {
        val targetUrl = prefs.webUrl.ifBlank { BUNDLED_BOARD_URL }
        if (targetUrl != lastLoadedUrl) {
            lastLoadedUrl = targetUrl
            webView.loadUrl(targetUrl)
        }
    }

    private fun refreshAll() {
        webView.reload()
        syncWidgetNow()
    }

    private fun syncWidgetNow() {
        CoroutineScope(Dispatchers.IO).launch {
            try {
                if (NetworkUtils.isOnline(applicationContext)) {
                    PendingWriteFlusher.flushAll(applicationContext)
                    val state = FirestoreRepository.fetchBoardState(applicationContext)
                    prefs.saveCachedState(state)
                    if (prefs.hasPendingWrites()) {
                        PendingWriteSyncWorker.enqueue(applicationContext)
                    }
                }
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                // Keep cached state and pending optimistic writes intact
            }
            val effective = prefs.loadEffectiveState()
            JihoWidgetProvider.updateAllWidgets(applicationContext, effective)
            CareNotificationHelper.updateSyncNotification(applicationContext, effective)
        }
    }

    companion object {
        const val BUNDLED_BOARD_URL = "https://appassets.androidplatform.net/assets/web/index.html"
    }
}
