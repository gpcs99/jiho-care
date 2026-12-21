package com.jihocare.app.ui

import kotlin.math.sqrt

enum class SilenceDecision {
    CONTINUE,
    AUTO_STOP,
    NO_SPEECH_TIMEOUT,
    MAX_DURATION_REACHED
}

/**
 * Pure state machine for adaptive silence-based auto-stop.
 *
 * Call [onSample] periodically (e.g. every 150ms) with MediaRecorder.getMaxAmplitude()
 * and monotonically increasing [elapsedMs] since recording started.
 */
class VoiceSilenceDetector(
    private val calibrationMs: Long = CALIBRATION_MS,
    private val minSpeechThreshold: Int = MIN_SPEECH_THRESHOLD,
    private val maxSpeechThreshold: Int = MAX_SPEECH_THRESHOLD,
    private val noiseMultiplier: Double = NOISE_MULTIPLIER,
    private val speechConfirmTicks: Int = SPEECH_CONFIRM_TICKS,
    private val initialGraceMs: Long = INITIAL_GRACE_MS,
    private val noSpeechTimeoutMs: Long = NO_SPEECH_TIMEOUT_MS,
    private val silenceStopMs: Long = SILENCE_STOP_MS,
    private val minRecordingMs: Long = MIN_RECORDING_MS,
    private val maxDurationMs: Long = MAX_DURATION_MS
) {
    var speechDetected: Boolean = false
        private set

    var currentThreshold: Int = minSpeechThreshold
        private set

    var noiseFloor: Int = 0
        private set

    private var calibrationDone: Boolean = false
    private var ambientSum: Long = 0L
    private var ambientCount: Int = 0
    private var consecutiveSpeechTicks: Int = 0
    private var silenceStartMs: Long? = null

    fun reset() {
        speechDetected = false
        currentThreshold = minSpeechThreshold
        noiseFloor = 0
        calibrationDone = false
        ambientSum = 0L
        ambientCount = 0
        consecutiveSpeechTicks = 0
        silenceStartMs = null
    }

    fun onSample(amplitude: Int, elapsedMs: Long): SilenceDecision {
        val safeAmp = amplitude.coerceAtLeast(0)
        val safeElapsed = elapsedMs.coerceAtLeast(0L)

        if (safeElapsed >= maxDurationMs) {
            return SilenceDecision.MAX_DURATION_REACHED
        }

        if (!calibrationDone) {
            if (safeElapsed < calibrationMs) {
                if (!speechDetected && safeAmp < SPEECH_LIKE_CUTOFF) {
                    ambientSum += safeAmp
                    ambientCount++
                }
            } else {
                val estimatedFloor = if (ambientCount > 0) {
                    (ambientSum / ambientCount).toInt()
                } else {
                    0
                }
                noiseFloor = estimatedFloor
                currentThreshold = if (ambientCount > 0) {
                    computeThreshold(estimatedFloor)
                } else {
                    minSpeechThreshold
                }
                calibrationDone = true
            }
        }

        val activeThreshold = if (calibrationDone) {
            currentThreshold
        } else if (ambientCount > 0) {
            computeThreshold((ambientSum / ambientCount).toInt())
        } else {
            minSpeechThreshold
        }

        if (safeAmp >= activeThreshold) {
            consecutiveSpeechTicks++
            if (consecutiveSpeechTicks >= speechConfirmTicks) {
                speechDetected = true
            }
            silenceStartMs = null
        } else {
            consecutiveSpeechTicks = 0
            if (speechDetected) {
                val start = silenceStartMs
                if (start == null) {
                    silenceStartMs = safeElapsed
                } else if ((safeElapsed - start) >= silenceStopMs && safeElapsed >= minRecordingMs) {
                    return SilenceDecision.AUTO_STOP
                }
            }
        }

        if (!speechDetected && safeElapsed >= initialGraceMs && safeElapsed >= noSpeechTimeoutMs) {
            return SilenceDecision.NO_SPEECH_TIMEOUT
        }

        return SilenceDecision.CONTINUE
    }

    private fun computeThreshold(floor: Int): Int {
        return (floor * noiseMultiplier).toInt().coerceIn(minSpeechThreshold, maxSpeechThreshold)
    }

    companion object {
        const val POLL_INTERVAL_MS = 150L
        const val CALIBRATION_MS = 450L
        const val MIN_SPEECH_THRESHOLD = 1400
        const val MAX_SPEECH_THRESHOLD = 8000
        const val NOISE_MULTIPLIER = 2.2
        const val SPEECH_CONFIRM_TICKS = 2
        const val INITIAL_GRACE_MS = 5_000L
        const val NO_SPEECH_TIMEOUT_MS = 8_000L
        const val SILENCE_STOP_MS = 1_800L
        const val MIN_RECORDING_MS = 800L
        const val MAX_DURATION_MS = 60_000L

        private const val SPEECH_LIKE_CUTOFF = 3500
        private const val NORMALIZE_PEAK_AMPLITUDE = 16000f

        fun normalizeAmplitude(amplitude: Int): Float {
            val clamped = amplitude.coerceIn(0, NORMALIZE_PEAK_AMPLITUDE.toInt())
            return sqrt(clamped / NORMALIZE_PEAK_AMPLITUDE).coerceIn(0f, 1f)
        }
    }
}
