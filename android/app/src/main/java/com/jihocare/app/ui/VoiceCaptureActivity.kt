package com.jihocare.app.ui

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.View
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.JsResult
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
import androidx.webkit.WebViewAssetLoader
import com.jihocare.app.JihoCareApplication
import com.jihocare.app.R
import com.jihocare.app.data.CarePrefs
import com.jihocare.app.data.FirestoreRepository
import com.jihocare.app.data.NetworkUtils
import com.jihocare.app.sync.CareNotificationHelper
import com.jihocare.app.sync.WidgetRefreshWorker
import com.jihocare.app.widget.JihoWidgetProvider
import com.jihocare.app.widget.UndoEntry
import com.jihocare.app.widget.UndoJsonCodec
import com.jihocare.app.widget.UndoSource
import com.jihocare.app.widget.WidgetUndoNotificationHelper
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.util.Locale

/**
 * Transparent voice-capture popup launched from the 5x4 home-screen widget.
 * Records audio immediately with adaptive silence auto-stop and dispatches it
 * to the lightweight bundled voice-headless.html engine to reuse all 7 web voice domains.
 */
class VoiceCaptureActivity : AppCompatActivity() {

    private enum class UiState {
        RECORDING,
        ANALYZING,
        DONE,
        ERROR
    }

    private lateinit var prefs: CarePrefs
    private lateinit var assetLoader: WebViewAssetLoader
    private lateinit var recorderController: AudioRecorderController

    private lateinit var backdrop: View
    private lateinit var card: View
    private lateinit var headlessWebView: WebView
    private lateinit var groupMicVisual: View
    private lateinit var viewPulseRing: View
    private lateinit var progressAnalyzing: View
    private lateinit var tvResultIcon: TextView
    private lateinit var tvTitle: TextView
    private lateinit var tvElapsed: TextView
    private lateinit var tvDetail: TextView
    private lateinit var tvSubtitle: TextView
    private lateinit var groupRecordingActions: View
    private lateinit var groupDoneActions: View
    private lateinit var groupErrorActions: View
    private lateinit var btnFinish: Button
    private lateinit var btnCancel: Button
    private lateinit var btnVoiceUndo: Button
    private lateinit var btnRetry: Button
    private lateinit var btnClose: Button

    private val mainHandler = Handler(Looper.getMainLooper())

    private var uiState: UiState = UiState.RECORDING
    private var webViewPreloadScheduled = false
    private var webViewLoading = false
    private var engineReady = false
    private var analysisActive = false
    private var currentRequestId: Long = 0L
    private var pendingAudio: PendingAudioRequest? = null
    private var latestUndoEntry: UndoEntry? = null

    private data class PendingAudioRequest(
        val requestId: Long,
        val base64Audio: String,
        val mimeType: String
    )

    private val preloadWebViewRunnable = Runnable {
        if (!isFinishing && !isDestroyed) {
            ensureHeadlessWebViewLoaded()
        }
    }

    private val engineReadyTimeoutRunnable = Runnable {
        if (analysisActive && !engineReady && !isFinishing && !isDestroyed) {
            abortActiveAnalysis()
            webViewLoading = false
            showErrorState("음성 분석 엔진 준비가 지연되고 있어요. 네트워크 연결을 확인한 뒤 다시 말씀해 주세요.")
        }
    }

    private val analysisTimeoutRunnable = Runnable {
        if (analysisActive && !isFinishing && !isDestroyed) {
            abortActiveAnalysis()
            showErrorState("AI 응답 시간이 초과되었어요. 잠시 후 다시 말씀해 주세요.")
        }
    }

    private val autoDismissRunnable = Runnable {
        if (!isFinishing && !isDestroyed) {
            finishAndRemoveTask()
        }
    }

    private val requestAudioPermission =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
            if (isFinishing || isDestroyed) return@registerForActivityResult
            if (granted) {
                beginRecordingFlow()
            } else {
                showErrorState("마이크 권한이 거부되었어요. 설정에서 마이크 권한을 허용한 뒤 다시 시도해 주세요.")
            }
        }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        setContentView(R.layout.activity_voice_capture)

        prefs = CarePrefs(this)
        assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        backdrop = findViewById(R.id.voiceBackdrop)
        card = findViewById(R.id.voiceCard)
        headlessWebView = findViewById(R.id.headlessVoiceWebView)
        groupMicVisual = findViewById(R.id.groupMicVisual)
        viewPulseRing = findViewById(R.id.viewVoicePulseRing)
        progressAnalyzing = findViewById(R.id.progressVoiceAnalyzing)
        tvResultIcon = findViewById(R.id.tvVoiceResultIcon)
        tvTitle = findViewById(R.id.tvVoiceTitle)
        tvElapsed = findViewById(R.id.tvVoiceElapsed)
        tvDetail = findViewById(R.id.tvVoiceDetail)
        tvSubtitle = findViewById(R.id.tvVoiceSubtitle)
        groupRecordingActions = findViewById(R.id.groupRecordingActions)
        groupDoneActions = findViewById(R.id.groupDoneActions)
        groupErrorActions = findViewById(R.id.groupErrorActions)
        btnFinish = findViewById(R.id.btnVoiceFinish)
        btnCancel = findViewById(R.id.btnVoiceCancel)
        btnVoiceUndo = findViewById(R.id.btnVoiceUndo)
        btnRetry = findViewById(R.id.btnVoiceRetry)
        btnClose = findViewById(R.id.btnVoiceClose)

        applySystemBarInsets(backdrop)
        configureHeadlessWebView()
        initRecorderController()
        wireButtons()

        startVoiceSession()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (uiState == UiState.DONE || uiState == UiState.ERROR) {
            startVoiceSession()
        }
    }

    override fun onPause() {
        if (uiState == UiState.RECORDING && ::recorderController.isInitialized && recorderController.isRecording()) {
            recorderController.cancelRecording()
            showErrorState("녹음이 중단되었어요. 다시 말씀하시려면 아래 버튼을 눌러 주세요.")
        }
        super.onPause()
    }

    override fun onDestroy() {
        abortActiveAnalysis()
        cancelAllTimers()
        window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        if (::recorderController.isInitialized) {
            recorderController.release()
        }
        try {
            headlessWebView.removeJavascriptInterface(JS_BRIDGE_NAME)
            headlessWebView.stopLoading()
            headlessWebView.destroy()
        } catch (_: Exception) {}
        super.onDestroy()
    }

    private fun applySystemBarInsets(target: View) {
        val basePadPx = (20 * resources.displayMetrics.density).toInt()
        ViewCompat.setOnApplyWindowInsetsListener(target) { view, windowInsets ->
            val insets = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
            )
            view.setPadding(
                basePadPx + insets.left,
                basePadPx + insets.top,
                basePadPx + insets.right,
                basePadPx + insets.bottom
            )
            windowInsets
        }
        ViewCompat.requestApplyInsets(target)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureHeadlessWebView() {
        headlessWebView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
        }
        headlessWebView.addJavascriptInterface(VoicePopupBridge(), JS_BRIDGE_NAME)
        headlessWebView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest
            ): WebResourceResponse? {
                return assetLoader.shouldInterceptRequest(request.url)
            }
        }
        headlessWebView.webChromeClient = object : WebChromeClient() {
            override fun onJsAlert(
                view: WebView?,
                url: String?,
                message: String?,
                result: JsResult?
            ): Boolean {
                result?.confirm()
                return true
            }

            override fun onJsConfirm(
                view: WebView?,
                url: String?,
                message: String?,
                result: JsResult?
            ): Boolean {
                result?.cancel()
                return true
            }
        }
    }

    private fun initRecorderController() {
        recorderController = AudioRecorderController(
            context = this,
            listener = object : AudioRecorderController.Listener {
                override fun onStarted() {
                    if (isFinishing || isDestroyed) return
                    showRecordingState()
                    scheduleWebViewPreload()
                }

                override fun onAudioLevel(normalizedLevel: Float, elapsedMs: Long) {
                    if (isFinishing || isDestroyed || uiState != UiState.RECORDING) return
                    updateRecordingFeedback(normalizedLevel, elapsedMs)
                }

                override fun onRecordingCompleted(base64Audio: String, mimeType: String) {
                    if (isFinishing || isDestroyed) return
                    onAudioReadyForAnalysis(base64Audio, mimeType)
                }

                override fun onNoSpeechTimeout() {
                    if (isFinishing || isDestroyed) return
                    showErrorState("들린 음성이 없어 녹음을 종료했어요. 다시 말씀해 주세요.")
                }

                override fun onError(message: String) {
                    if (isFinishing || isDestroyed) return
                    showErrorState(message)
                }
            }
        )
    }

    private fun wireButtons() {
        backdrop.setOnClickListener {
            handleDismissAttempt()
        }
        card.setOnClickListener {
            if (uiState == UiState.DONE) {
                finishAndRemoveTask()
            }
        }
        btnFinish.setOnClickListener {
            if (uiState == UiState.RECORDING && recorderController.isRecording()) {
                btnFinish.isEnabled = false
                recorderController.stopRecording()
            }
        }
        btnCancel.setOnClickListener {
            if (uiState != UiState.ANALYZING) {
                recorderController.cancelRecording()
                finishAndRemoveTask()
            }
        }
        btnRetry.setOnClickListener {
            startVoiceSession()
        }
        btnVoiceUndo.setOnClickListener {
            val entry = latestUndoEntry ?: return@setOnClickListener
            latestUndoEntry = null
            btnVoiceUndo.isEnabled = false
            mainHandler.removeCallbacks(autoDismissRunnable)
            val undoIntent = WidgetUndoNotificationHelper.buildUndoIntent(
                context = applicationContext,
                undoToken = entry.undoToken,
                notificationId = entry.notificationId
            )
            applicationContext.sendBroadcast(undoIntent)
            finishAndRemoveTask()
        }
        btnClose.setOnClickListener {
            if (uiState != UiState.ANALYZING) {
                finishAndRemoveTask()
            }
        }
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                handleDismissAttempt()
            }
        })
    }

    private fun handleDismissAttempt() {
        if (uiState == UiState.ANALYZING) return
        if (uiState == UiState.RECORDING) {
            recorderController.cancelRecording()
        }
        finishAndRemoveTask()
    }

    private fun startVoiceSession() {
        abortActiveAnalysis()
        cancelAllTimers()

        if (!NetworkUtils.isOnline(applicationContext)) {
            showErrorState("인터넷 연결이 꺼져 있어요. Wi-Fi 또는 데이터를 켠 뒤 다시 말씀해 주세요.")
            return
        }

        val hasAudioPermission = ContextCompat.checkSelfPermission(
            this,
            Manifest.permission.RECORD_AUDIO
        ) == PackageManager.PERMISSION_GRANTED
        if (!hasAudioPermission) {
            requestAudioPermission.launch(Manifest.permission.RECORD_AUDIO)
            return
        }

        beginRecordingFlow()
    }

    private fun beginRecordingFlow() {
        showRecordingState()
        recorderController.startRecording(WIDGET_AUDIO_FILE_NAME)
    }

    private fun scheduleWebViewPreload() {
        if (engineReady || webViewLoading || webViewPreloadScheduled) return
        webViewPreloadScheduled = true
        mainHandler.postDelayed(preloadWebViewRunnable, WEBVIEW_PRELOAD_DELAY_MS)
    }

    private fun ensureHeadlessWebViewLoaded() {
        if (engineReady || webViewLoading) return
        webViewLoading = true
        webViewPreloadScheduled = false
        headlessWebView.loadUrl(HEADLESS_VOICE_URL)
    }

    private fun onAudioReadyForAnalysis(base64Audio: String, mimeType: String) {
        if (!NetworkUtils.isOnline(applicationContext)) {
            showErrorState("인터넷 연결이 끊어졌어요. 연결을 확인한 뒤 다시 말씀해 주세요.")
            return
        }

        val requestId = ++currentRequestId
        analysisActive = true
        showAnalyzingState()

        if (engineReady) {
            dispatchAudioToWebView(requestId, base64Audio, mimeType)
        } else {
            pendingAudio = PendingAudioRequest(requestId, base64Audio, mimeType)
            mainHandler.removeCallbacks(preloadWebViewRunnable)
            ensureHeadlessWebViewLoaded()
            mainHandler.postDelayed(engineReadyTimeoutRunnable, ENGINE_READY_TIMEOUT_MS)
        }
    }

    private fun dispatchAudioToWebView(requestId: Long, base64Audio: String, mimeType: String) {
        if (isFinishing || isDestroyed) return
        if (!analysisActive || requestId != currentRequestId) return
        pendingAudio = null
        mainHandler.removeCallbacks(engineReadyTimeoutRunnable)
        mainHandler.removeCallbacks(analysisTimeoutRunnable)
        mainHandler.postDelayed(analysisTimeoutRunnable, ANALYSIS_TIMEOUT_MS)

        val safeAudio = JSONObject.quote(base64Audio)
        val safeMime = JSONObject.quote(mimeType)
        val safeRole = JSONObject.quote(prefs.myRole)
        val safeApiKey = JSONObject.quote(prefs.cachedGeminiApiKey)

        headlessWebView.evaluateJavascript(
            "window.__runHeadlessVoiceAudio && window.__runHeadlessVoiceAudio($requestId, $safeAudio, $safeMime, $safeRole, $safeApiKey);",
            null
        )
    }

    private fun abortActiveAnalysis() {
        mainHandler.removeCallbacks(engineReadyTimeoutRunnable)
        mainHandler.removeCallbacks(analysisTimeoutRunnable)
        val staleRequestId = currentRequestId
        pendingAudio = null
        if (analysisActive) {
            analysisActive = false
            currentRequestId++
            if (::headlessWebView.isInitialized && (engineReady || webViewLoading)) {
                try {
                    headlessWebView.evaluateJavascript(
                        "window.__abortHeadlessVoice && window.__abortHeadlessVoice($staleRequestId);",
                        null
                    )
                } catch (_: Exception) {}
            }
        }
    }

    private fun updateRecordingFeedback(normalizedLevel: Float, elapsedMs: Long) {
        val totalSeconds = (elapsedMs / 1000L).toInt().coerceAtLeast(0)
        val mins = totalSeconds / 60
        val secs = totalSeconds % 60
        tvElapsed.text = String.format(Locale.US, "%02d:%02d", mins, secs)

        val targetScale = 1.0f + normalizedLevel * 0.45f
        val targetAlpha = (0.28f + normalizedLevel * 0.52f).coerceIn(0.28f, 0.85f)
        viewPulseRing.animate()
            .scaleX(targetScale)
            .scaleY(targetScale)
            .alpha(targetAlpha)
            .setDuration(120L)
            .start()
    }

    private fun showRecordingState() {
        uiState = UiState.RECORDING
        latestUndoEntry = null
        window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        groupMicVisual.visibility = View.VISIBLE
        progressAnalyzing.visibility = View.GONE
        tvResultIcon.visibility = View.GONE

        tvTitle.text = "🔴 듣는 중... 말씀하세요"
        tvElapsed.text = "00:00"
        tvElapsed.visibility = View.VISIBLE
        tvDetail.visibility = View.GONE
        tvSubtitle.text = "말씀이 끝나면 자동으로 기록됩니다"
        tvSubtitle.visibility = View.VISIBLE

        btnFinish.isEnabled = true
        groupRecordingActions.visibility = View.VISIBLE
        groupDoneActions.visibility = View.GONE
        groupErrorActions.visibility = View.GONE

        viewPulseRing.scaleX = 1.0f
        viewPulseRing.scaleY = 1.0f
        viewPulseRing.alpha = 0.35f
    }

    private fun showAnalyzingState() {
        uiState = UiState.ANALYZING
        latestUndoEntry = null
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        groupMicVisual.visibility = View.GONE
        progressAnalyzing.visibility = View.VISIBLE
        tvResultIcon.visibility = View.GONE

        tvTitle.text = "AI가 기록을 정리하고 있어요... ⏳"
        tvElapsed.visibility = View.GONE
        tvDetail.visibility = View.GONE
        tvSubtitle.text = "잠시만 기다려 주세요"
        tvSubtitle.visibility = View.VISIBLE

        groupRecordingActions.visibility = View.GONE
        groupDoneActions.visibility = View.GONE
        groupErrorActions.visibility = View.GONE
    }

    private fun showDoneState(summaryMessage: String) {
        uiState = UiState.DONE
        latestUndoEntry = null
        window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        groupMicVisual.visibility = View.GONE
        progressAnalyzing.visibility = View.GONE
        tvResultIcon.text = "✅"
        tvResultIcon.visibility = View.VISIBLE

        tvTitle.text = "기록 완료!"
        tvElapsed.visibility = View.GONE
        tvDetail.text = summaryMessage.ifBlank { "돌봄 기록이 저장되었어요." }
        tvDetail.setBackgroundResource(R.drawable.bg_chip_done)
        tvDetail.setTextColor(Color.parseColor("#065F46"))
        tvDetail.visibility = View.VISIBLE
        tvSubtitle.text = "잠시 후 자동으로 닫힙니다 (화면을 누르면 바로 닫혀요)"
        tvSubtitle.visibility = View.VISIBLE

        btnVoiceUndo.isEnabled = true
        groupRecordingActions.visibility = View.GONE
        groupDoneActions.visibility = View.GONE
        groupErrorActions.visibility = View.GONE

        mainHandler.removeCallbacks(autoDismissRunnable)
        mainHandler.postDelayed(autoDismissRunnable, DONE_AUTO_DISMISS_MS)
    }

    private fun showErrorState(message: String) {
        uiState = UiState.ERROR
        latestUndoEntry = null
        window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        groupMicVisual.visibility = View.GONE
        progressAnalyzing.visibility = View.GONE
        tvResultIcon.text = "⚠️"
        tvResultIcon.visibility = View.VISIBLE

        tvTitle.text = "기록하지 못했어요"
        tvElapsed.visibility = View.GONE
        tvDetail.text = message.ifBlank { "음성을 인식하지 못했어요. 다시 말씀해 주세요." }
        tvDetail.setBackgroundResource(R.drawable.bg_chip_pending)
        tvDetail.setTextColor(Color.parseColor("#92400E"))
        tvDetail.visibility = View.VISIBLE
        tvSubtitle.text = "아래 버튼을 눌러 바로 다시 말씀하실 수 있어요"
        tvSubtitle.visibility = View.VISIBLE

        groupRecordingActions.visibility = View.GONE
        groupDoneActions.visibility = View.GONE
        groupErrorActions.visibility = View.VISIBLE
    }

    private fun syncWidgetsAndNotificationImmediately() {
        val appContext = applicationContext
        val appScope = (application as JihoCareApplication).appScope
        appScope.launch {
            try {
                val state = FirestoreRepository.fetchBoardState(appContext)
                CarePrefs(appContext).saveCachedState(state)
                val effective = CarePrefs(appContext).loadEffectiveState()
                JihoWidgetProvider.updateAllWidgets(appContext, effective)
                CareNotificationHelper.updateSyncNotification(appContext, effective)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Log.w(TAG, "Direct post-voice widget refresh failed; scheduling worker fallback", e)
                WidgetRefreshWorker.triggerOneTimeRefresh(appContext)
            }
        }
    }

    private fun dispatchVoiceUndoNotificationAsync(
        requestId: Long,
        undoPayloadJson: String?,
        fallbackSummary: String
    ) {
        val payload = UndoJsonCodec.parseVoiceUndoPayload(undoPayloadJson, fallbackSummary) ?: return
        val appContext = applicationContext
        val appScope = (application as JihoCareApplication).appScope
        appScope.launch {
            val entry = WidgetUndoNotificationHelper.showUndoNotification(
                context = appContext,
                source = UndoSource.VOICE_POPUP,
                summary = payload.summary,
                targets = payload.targets,
                registerEvenIfBlocked = true,
                detailText = payload.detail
            ) ?: return@launch
            withContext(Dispatchers.Main) {
                if (!isFinishing && !isDestroyed && uiState == UiState.DONE && requestId == currentRequestId) {
                    latestUndoEntry = entry
                    btnVoiceUndo.isEnabled = true
                    groupDoneActions.visibility = View.VISIBLE
                }
            }
        }
    }

    private fun handleVoiceBridgeResult(
        requestId: Long,
        ok: Boolean,
        summaryMessage: String?,
        undoPayloadJson: String?
    ) {
        mainHandler.post {
            if (isFinishing || isDestroyed) return@post
            if (!analysisActive || requestId != currentRequestId) return@post
            mainHandler.removeCallbacks(engineReadyTimeoutRunnable)
            mainHandler.removeCallbacks(analysisTimeoutRunnable)
            pendingAudio = null
            analysisActive = false

            val msg = summaryMessage?.trim().orEmpty()
            if (ok) {
                showDoneState(msg)
                dispatchVoiceUndoNotificationAsync(requestId, undoPayloadJson, msg)
                syncWidgetsAndNotificationImmediately()
            } else {
                showErrorState(msg)
            }
        }
    }

    private fun cancelAllTimers() {
        mainHandler.removeCallbacks(preloadWebViewRunnable)
        mainHandler.removeCallbacks(engineReadyTimeoutRunnable)
        mainHandler.removeCallbacks(analysisTimeoutRunnable)
        mainHandler.removeCallbacks(autoDismissRunnable)
    }

    private inner class VoicePopupBridge {
        @JavascriptInterface
        fun onEngineReady() {
            mainHandler.post {
                if (isFinishing || isDestroyed) return@post
                engineReady = true
                webViewLoading = false
                val queued = pendingAudio
                if (analysisActive && queued != null && queued.requestId == currentRequestId) {
                    dispatchAudioToWebView(queued.requestId, queued.base64Audio, queued.mimeType)
                }
            }
        }

        @JavascriptInterface
        fun onResult(requestId: Long, ok: Boolean, summaryMessage: String?) {
            handleVoiceBridgeResult(requestId, ok, summaryMessage, null)
        }

        @JavascriptInterface
        fun onResultWithUndo(
            requestId: Long,
            ok: Boolean,
            summaryMessage: String?,
            undoPayloadJson: String?
        ) {
            handleVoiceBridgeResult(requestId, ok, summaryMessage, undoPayloadJson)
        }
    }

    companion object {
        private const val TAG = "VoiceCaptureActivity"
        private const val JS_BRIDGE_NAME = "JihoVoicePopupBridge"
        private const val WIDGET_AUDIO_FILE_NAME = "jiho_widget_voice_input.m4a"
        private const val HEADLESS_VOICE_URL =
            "https://appassets.androidplatform.net/assets/web/voice-headless.html"

        private const val WEBVIEW_PRELOAD_DELAY_MS = 250L
        private const val ENGINE_READY_TIMEOUT_MS = 10_000L
        private const val ANALYSIS_TIMEOUT_MS = 25_000L
        private const val DONE_AUTO_DISMISS_MS = 4_000L

        const val ACTION_OPEN_VOICE_CAPTURE = "com.jihocare.app.ui.ACTION_OPEN_VOICE_CAPTURE"
    }
}
