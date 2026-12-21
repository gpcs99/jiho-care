package com.jihocare.app.ui

import android.Manifest
import android.content.pm.PackageManager
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import org.json.JSONObject
import java.util.Locale

class NativeAudioBridge(
    private val activity: AppCompatActivity,
    private val webView: WebView,
    private val onRequestAudioPermission: () -> Unit
) {
    private val recorderController = AudioRecorderController(
        context = activity,
        listener = object : AudioRecorderController.Listener {
            override fun onStarted() {
                evalJs("window.__onNativeAudioStarted && window.__onNativeAudioStarted();")
            }

            override fun onAudioLevel(normalizedLevel: Float, elapsedMs: Long) {
                val formatted = String.format(Locale.US, "%.3f", normalizedLevel)
                evalJs("window.__onNativeAudioLevel && window.__onNativeAudioLevel($formatted);")
            }

            override fun onRecordingCompleted(base64Audio: String, mimeType: String) {
                notifyResult(base64Audio, mimeType)
            }

            override fun onNoSpeechTimeout() {
                notifyCancelled("들린 음성이 없어 녹음을 종료했어요.")
            }

            override fun onError(message: String) {
                notifyError(message)
            }
        }
    )

    @JavascriptInterface
    fun isAvailable(): Boolean = true

    @JavascriptInterface
    fun isRecording(): Boolean = recorderController.isRecording()

    @JavascriptInterface
    fun startRecording() {
        activity.runOnUiThread {
            if (recorderController.isRecording()) return@runOnUiThread
            val hasPermission = ContextCompat.checkSelfPermission(
                activity,
                Manifest.permission.RECORD_AUDIO
            ) == PackageManager.PERMISSION_GRANTED
            if (!hasPermission) {
                onRequestAudioPermission()
                return@runOnUiThread
            }
            recorderController.startRecording()
        }
    }

    fun startAfterPermissionGranted() {
        activity.runOnUiThread {
            if (!recorderController.isRecording()) {
                recorderController.startRecording()
            }
        }
    }

    @JavascriptInterface
    fun stopRecording() {
        recorderController.stopRecording()
    }

    @JavascriptInterface
    fun cancelRecording() {
        recorderController.cancelRecording()
        notifyCancelled("")
    }

    fun release() {
        recorderController.release()
    }

    fun notifyError(message: String) {
        val safeMsg = JSONObject.quote(message)
        evalJs("window.__onNativeAudioError && window.__onNativeAudioError($safeMsg);")
    }

    private fun notifyCancelled(message: String) {
        val safeMsg = JSONObject.quote(message)
        evalJs("window.__onNativeAudioCancelled && window.__onNativeAudioCancelled($safeMsg);")
    }

    private fun notifyResult(base64Audio: String, mimeType: String) {
        val safeBase64 = JSONObject.quote(base64Audio)
        val safeMime = JSONObject.quote(mimeType)
        evalJs("window.__onNativeAudioResult && window.__onNativeAudioResult($safeBase64, $safeMime);")
    }

    private fun evalJs(script: String) {
        activity.runOnUiThread {
            if (!activity.isFinishing && !activity.isDestroyed) {
                webView.evaluateJavascript(script, null)
            }
        }
    }
}
