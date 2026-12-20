package com.jihocare.app.ui

import android.Manifest
import android.content.pm.PackageManager
import android.media.MediaRecorder
import android.os.Build
import android.util.Base64
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import org.json.JSONObject
import java.io.File
import java.util.concurrent.Executors

class NativeAudioBridge(
    private val activity: AppCompatActivity,
    private val webView: WebView,
    private val onRequestAudioPermission: () -> Unit
) {
    private val ioExecutor = Executors.newSingleThreadExecutor()
    private var recorder: MediaRecorder? = null
    private var outputFile: File? = null
    @Volatile
    private var recording = false

    @JavascriptInterface
    fun isAvailable(): Boolean = true

    @JavascriptInterface
    fun isRecording(): Boolean = recording

    @JavascriptInterface
    fun startRecording() {
        activity.runOnUiThread {
            if (recording) return@runOnUiThread
            val hasPermission = ContextCompat.checkSelfPermission(
                activity,
                Manifest.permission.RECORD_AUDIO
            ) == PackageManager.PERMISSION_GRANTED
            if (!hasPermission) {
                onRequestAudioPermission()
                return@runOnUiThread
            }
            startInternal()
        }
    }

    fun startAfterPermissionGranted() {
        activity.runOnUiThread {
            if (!recording) {
                startInternal()
            }
        }
    }

    @JavascriptInterface
    fun stopRecording() {
        activity.runOnUiThread {
            if (!recording) return@runOnUiThread
            val currentRecorder = recorder
            val targetFile = outputFile
            recorder = null
            outputFile = null
            recording = false

            var stoppedCleanly = false
            try {
                currentRecorder?.stop()
                stoppedCleanly = true
            } catch (_: RuntimeException) {
                // Recording was too short or failed to flush
            } finally {
                try {
                    currentRecorder?.release()
                } catch (_: Exception) {}
            }

            if (!stoppedCleanly || targetFile == null || !targetFile.exists() || targetFile.length() == 0L) {
                safeDelete(targetFile)
                notifyError("녹음된 음성이 너무 짧아요. 다시 말씀해 주세요.")
                return@runOnUiThread
            }

            ioExecutor.execute {
                try {
                    val bytes = targetFile.readBytes()
                    safeDelete(targetFile)
                    if (bytes.isEmpty()) {
                        notifyError("녹음된 음성 파일이 비어 있어요.")
                        return@execute
                    }
                    val base64 = Base64.encodeToString(bytes, Base64.NO_WRAP)
                    notifyResult(base64, "audio/mp4")
                } catch (e: Exception) {
                    safeDelete(targetFile)
                    notifyError(e.message ?: "음성 파일 처리 중 오류가 발생했습니다.")
                }
            }
        }
    }

    @JavascriptInterface
    fun cancelRecording() {
        activity.runOnUiThread {
            releaseRecorderAndFile()
        }
    }

    fun release() {
        releaseRecorderAndFile()
        ioExecutor.shutdownNow()
    }

    fun notifyError(message: String) {
        val safeMsg = JSONObject.quote(message)
        evalJs("window.__onNativeAudioError && window.__onNativeAudioError($safeMsg);")
    }

    private fun startInternal() {
        releaseRecorderAndFile()
        val file = File(activity.cacheDir, "jiho_voice_input.m4a")
        safeDelete(file)

        val newRecorder = createMediaRecorder()
        try {
            newRecorder.setAudioSource(MediaRecorder.AudioSource.MIC)
            newRecorder.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
            newRecorder.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
            newRecorder.setAudioSamplingRate(16000)
            newRecorder.setAudioEncodingBitRate(64000)
            newRecorder.setMaxDuration(MAX_DURATION_MS)
            newRecorder.setOutputFile(file.absolutePath)
            newRecorder.setOnInfoListener { _, what, _ ->
                if (what == MediaRecorder.MEDIA_RECORDER_INFO_MAX_DURATION_REACHED) {
                    stopRecording()
                }
            }
            newRecorder.prepare()
            newRecorder.start()

            recorder = newRecorder
            outputFile = file
            recording = true
            evalJs("window.__onNativeAudioStarted && window.__onNativeAudioStarted();")
        } catch (e: Exception) {
            try {
                newRecorder.release()
            } catch (_: Exception) {}
            safeDelete(file)
            recorder = null
            outputFile = null
            recording = false
            val errName = e.javaClass.simpleName
            val errMsg = e.message?.takeIf { it.isNotBlank() }?.let { "$errName: $it" } ?: errName
            notifyError(errMsg)
        }
    }

    private fun createMediaRecorder(): MediaRecorder {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            MediaRecorder(activity)
        } else {
            @Suppress("DEPRECATION")
            MediaRecorder()
        }
    }

    private fun releaseRecorderAndFile() {
        val currentRecorder = recorder
        val targetFile = outputFile
        recorder = null
        outputFile = null
        recording = false

        if (currentRecorder != null) {
            try {
                currentRecorder.stop()
            } catch (_: Exception) {}
            try {
                currentRecorder.release()
            } catch (_: Exception) {}
        }
        safeDelete(targetFile)
    }

    private fun safeDelete(file: File?) {
        try {
            if (file != null && file.exists()) file.delete()
        } catch (_: Exception) {}
    }

    private fun notifyResult(base64Audio: String, mimeType: String) {
        val safeBase64 = JSONObject.quote(base64Audio)
        val safeMime = JSONObject.quote(mimeType)
        evalJs("window.__onNativeAudioResult && window.__onNativeAudioResult($safeBase64, $safeMime);")
    }

    private fun evalJs(script: String) {
        activity.runOnUiThread {
            webView.evaluateJavascript(script, null)
        }
    }

    companion object {
        private const val MAX_DURATION_MS = 60_000
    }
}
