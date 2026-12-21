package com.jihocare.app.ui

import android.content.Context
import android.media.MediaRecorder
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Base64
import java.io.File
import java.util.concurrent.Executors

/**
 * Shared native audio recorder with adaptive silence auto-stop and real-time level callbacks.
 * Used by both [NativeAudioBridge] (in-app WebView) and [VoiceCaptureActivity] (widget popup).
 */
class AudioRecorderController(
    context: Context,
    private val listener: Listener,
    private val detectorFactory: () -> VoiceSilenceDetector = { VoiceSilenceDetector() }
) {
    interface Listener {
        fun onStarted()
        fun onAudioLevel(normalizedLevel: Float, elapsedMs: Long) {}
        fun onRecordingCompleted(base64Audio: String, mimeType: String)
        fun onNoSpeechTimeout()
        fun onError(message: String)
    }

    private val appContext = context.applicationContext
    private val mainHandler = Handler(Looper.getMainLooper())
    private val ioExecutor = Executors.newSingleThreadExecutor()

    private var recorder: MediaRecorder? = null
    private var outputFile: File? = null
    private var detector: VoiceSilenceDetector = detectorFactory()
    private var startedAtElapsedMs: Long = 0L

    @Volatile
    private var recording = false

    private val pollRunnable = object : Runnable {
        override fun run() {
            if (!recording) return
            val currentRecorder = recorder ?: return
            val elapsedMs = (SystemClock.elapsedRealtime() - startedAtElapsedMs).coerceAtLeast(0L)
            val amplitude = try {
                currentRecorder.maxAmplitude
            } catch (_: Exception) {
                0
            }

            listener.onAudioLevel(VoiceSilenceDetector.normalizeAmplitude(amplitude), elapsedMs)

            when (detector.onSample(amplitude, elapsedMs)) {
                SilenceDecision.CONTINUE -> {
                    mainHandler.postDelayed(this, VoiceSilenceDetector.POLL_INTERVAL_MS)
                }
                SilenceDecision.AUTO_STOP,
                SilenceDecision.MAX_DURATION_REACHED -> {
                    stopRecording()
                }
                SilenceDecision.NO_SPEECH_TIMEOUT -> {
                    releaseRecorderAndFile()
                    listener.onNoSpeechTimeout()
                }
            }
        }
    }

    fun isRecording(): Boolean = recording

    fun startRecording(fileName: String = DEFAULT_FILE_NAME) {
        runOnMain {
            if (recording) return@runOnMain
            releaseRecorderAndFile()

            val file = File(appContext.cacheDir, fileName)
            safeDelete(file)

            val startedRecorder = startMediaRecorderWithFallback(file)
            if (startedRecorder == null) {
                safeDelete(file)
                return@runOnMain
            }

            detector = detectorFactory()
            startedAtElapsedMs = SystemClock.elapsedRealtime()
            recorder = startedRecorder
            outputFile = file
            recording = true

            listener.onStarted()
            mainHandler.postDelayed(pollRunnable, VoiceSilenceDetector.POLL_INTERVAL_MS)
        }
    }

    fun stopRecording() {
        runOnMain {
            if (!recording) return@runOnMain
            stopPolling()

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
                listener.onError("녹음된 음성이 너무 짧아요. 다시 말씀해 주세요.")
                return@runOnMain
            }

            ioExecutor.execute {
                try {
                    val bytes = targetFile.readBytes()
                    safeDelete(targetFile)
                    if (bytes.isEmpty()) {
                        runOnMain { listener.onError("녹음된 음성 파일이 비어 있어요.") }
                        return@execute
                    }
                    val base64 = Base64.encodeToString(bytes, Base64.NO_WRAP)
                    runOnMain { listener.onRecordingCompleted(base64, MIME_TYPE_MP4) }
                } catch (e: Exception) {
                    safeDelete(targetFile)
                    val msg = e.message ?: "음성 파일 처리 중 오류가 발생했습니다."
                    runOnMain { listener.onError(msg) }
                }
            }
        }
    }

    fun cancelRecording() {
        runOnMain {
            releaseRecorderAndFile()
        }
    }

    fun release() {
        stopPolling()
        releaseRecorderAndFile()
        ioExecutor.shutdownNow()
    }

    private fun startMediaRecorderWithFallback(file: File): MediaRecorder? {
        val sources = intArrayOf(
            MediaRecorder.AudioSource.VOICE_RECOGNITION,
            MediaRecorder.AudioSource.MIC
        )
        var lastError: Exception? = null

        for (source in sources) {
            val candidate = createMediaRecorder()
            try {
                candidate.setAudioSource(source)
                candidate.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
                candidate.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
                candidate.setAudioSamplingRate(16000)
                candidate.setAudioEncodingBitRate(64000)
                candidate.setMaxDuration(VoiceSilenceDetector.MAX_DURATION_MS.toInt())
                candidate.setOutputFile(file.absolutePath)
                candidate.setOnInfoListener { _, what, _ ->
                    if (what == MediaRecorder.MEDIA_RECORDER_INFO_MAX_DURATION_REACHED) {
                        stopRecording()
                    }
                }
                candidate.prepare()
                candidate.start()
                return candidate
            } catch (e: Exception) {
                lastError = e
                try {
                    candidate.release()
                } catch (_: Exception) {}
                safeDelete(file)
            }
        }

        val errName = lastError?.javaClass?.simpleName ?: "MediaRecorderError"
        val errMsg = lastError?.message?.takeIf { it.isNotBlank() }?.let { "$errName: $it" } ?: errName
        listener.onError(errMsg)
        return null
    }

    private fun createMediaRecorder(): MediaRecorder {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            MediaRecorder(appContext)
        } else {
            @Suppress("DEPRECATION")
            MediaRecorder()
        }
    }

    private fun stopPolling() {
        mainHandler.removeCallbacks(pollRunnable)
    }

    private fun releaseRecorderAndFile() {
        stopPolling()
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

    private fun runOnMain(block: () -> Unit) {
        if (Looper.myLooper() == Looper.getMainLooper()) {
            block()
        } else {
            mainHandler.post(block)
        }
    }

    companion object {
        private const val DEFAULT_FILE_NAME = "jiho_voice_input.m4a"
        const val MIME_TYPE_MP4 = "audio/mp4"
    }
}
