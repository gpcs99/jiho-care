package com.jihocare.app.ui

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class VoiceSilenceDetectorTest {

    @Test
    fun quietRoom_calibratesToMinThreshold_andAutoStopsAfter1800msSilence() {
        val detector = VoiceSilenceDetector()

        // Calibration period: 0..450ms quiet room (~200)
        assertEquals(SilenceDecision.CONTINUE, detector.onSample(200, 150L))
        assertEquals(SilenceDecision.CONTINUE, detector.onSample(220, 300L))
        assertEquals(SilenceDecision.CONTINUE, detector.onSample(180, 450L))
        assertEquals(VoiceSilenceDetector.MIN_SPEECH_THRESHOLD, detector.currentThreshold)
        assertFalse(detector.speechDetected)

        // Speech starts: 2 consecutive ticks above threshold confirm speech
        assertEquals(SilenceDecision.CONTINUE, detector.onSample(4200, 600L))
        assertFalse(detector.speechDetected)
        assertEquals(SilenceDecision.CONTINUE, detector.onSample(4800, 750L))
        assertTrue(detector.speechDetected)

        // User stops talking at 900ms
        assertEquals(SilenceDecision.CONTINUE, detector.onSample(250, 900L))
        assertEquals(SilenceDecision.CONTINUE, detector.onSample(200, 2550L)) // 1650ms silent
        assertEquals(SilenceDecision.AUTO_STOP, detector.onSample(200, 2700L)) // 1800ms silent
    }

    @Test
    fun noisyLivingRoom_raisesThresholdAdaptively_andIgnoresBackgroundTv() {
        val detector = VoiceSilenceDetector()

        // Calibration with TV noise (~2400)
        assertEquals(SilenceDecision.CONTINUE, detector.onSample(2300, 150L))
        assertEquals(SilenceDecision.CONTINUE, detector.onSample(2500, 300L))
        assertEquals(SilenceDecision.CONTINUE, detector.onSample(2400, 450L))

        // Floor = 2400 -> threshold = 2400 * 2.2 = 5280
        assertEquals(2400, detector.noiseFloor)
        assertEquals(5280, detector.currentThreshold)

        // Background TV spikes up to 3200 should not count as speech
        assertEquals(SilenceDecision.CONTINUE, detector.onSample(3000, 1000L))
        assertEquals(SilenceDecision.CONTINUE, detector.onSample(3200, 1150L))
        assertFalse(detector.speechDetected)

        // Real speech at 8000 for 2 ticks triggers speechDetected
        assertEquals(SilenceDecision.CONTINUE, detector.onSample(8000, 1500L))
        assertEquals(SilenceDecision.CONTINUE, detector.onSample(8500, 1650L))
        assertTrue(detector.speechDetected)

        // Back to TV noise (2500 < 5280) for 1.8s triggers AUTO_STOP
        assertEquals(SilenceDecision.CONTINUE, detector.onSample(2500, 1800L))
        assertEquals(SilenceDecision.CONTINUE, detector.onSample(2500, 3450L))
        assertEquals(SilenceDecision.AUTO_STOP, detector.onSample(2500, 3600L))
    }

    @Test
    fun singleTickSpike_doesNotTriggerSpeechDetected() {
        val detector = VoiceSilenceDetector()

        detector.onSample(200, 150L)
        detector.onSample(200, 300L)
        detector.onSample(200, 450L)

        // Single brief door-slam spike
        assertEquals(SilenceDecision.CONTINUE, detector.onSample(7000, 1000L))
        assertFalse(detector.speechDetected)

        // Back to quiet -> still not speech, should not AUTO_STOP at 3000ms
        assertEquals(SilenceDecision.CONTINUE, detector.onSample(200, 1150L))
        assertEquals(SilenceDecision.CONTINUE, detector.onSample(200, 3000L))
        assertFalse(detector.speechDetected)
    }

    @Test
    fun briefPauseMidSpeech_resetsSilenceTimerAndContinues() {
        val detector = VoiceSilenceDetector()

        detector.onSample(200, 150L)
        detector.onSample(200, 300L)
        detector.onSample(200, 450L)

        // First phrase
        detector.onSample(5000, 600L)
        detector.onSample(5000, 750L)
        assertTrue(detector.speechDetected)

        // 1.2s pause (shorter than 1.8s)
        assertEquals(SilenceDecision.CONTINUE, detector.onSample(200, 900L))
        assertEquals(SilenceDecision.CONTINUE, detector.onSample(200, 2100L))

        // Second phrase resumes -> resets silence window
        assertEquals(SilenceDecision.CONTINUE, detector.onSample(5200, 2250L))

        // Silence starts fresh at 2400ms
        assertEquals(SilenceDecision.CONTINUE, detector.onSample(200, 2400L))
        assertEquals(SilenceDecision.CONTINUE, detector.onSample(200, 4050L)) // 1650ms
        assertEquals(SilenceDecision.AUTO_STOP, detector.onSample(200, 4200L)) // 1800ms
    }

    @Test
    fun noSpeech_waitsGracePeriod_andTimesOutAt8000ms() {
        val detector = VoiceSilenceDetector()

        assertEquals(SilenceDecision.CONTINUE, detector.onSample(200, 150L))
        assertEquals(SilenceDecision.CONTINUE, detector.onSample(200, 450L))
        assertEquals(SilenceDecision.CONTINUE, detector.onSample(200, 5000L))
        assertEquals(SilenceDecision.CONTINUE, detector.onSample(200, 7850L))
        assertEquals(SilenceDecision.NO_SPEECH_TIMEOUT, detector.onSample(200, 8000L))
    }

    @Test
    fun minRecordingDuration_preventsPrematureAutoStop() {
        val detector = VoiceSilenceDetector(
            calibrationMs = 150L,
            silenceStopMs = 300L,
            minRecordingMs = 800L
        )

        detector.onSample(100, 100L)
        detector.onSample(5000, 200L)
        detector.onSample(5000, 300L)
        assertTrue(detector.speechDetected)

        // Silence starts at 350ms, 300ms silence reached at 650ms, but < 800ms minRecordingMs
        assertEquals(SilenceDecision.CONTINUE, detector.onSample(100, 350L))
        assertEquals(SilenceDecision.CONTINUE, detector.onSample(100, 650L))
        assertEquals(SilenceDecision.AUTO_STOP, detector.onSample(100, 800L))
    }

    @Test
    fun immediateSpeechDuringCalibration_keepsMinThresholdAndDoesNotCutOffMidSentence() {
        val detector = VoiceSilenceDetector()

        // User starts talking immediately inside the 450ms calibration window (>= 3500)
        assertEquals(SilenceDecision.CONTINUE, detector.onSample(7000, 150L))
        assertEquals(SilenceDecision.CONTINUE, detector.onSample(6800, 300L))
        assertTrue(detector.speechDetected)
        assertEquals(SilenceDecision.CONTINUE, detector.onSample(5200, 450L))

        // Threshold must stay at minSpeechThreshold (1400), not jump to ~7920
        assertEquals(0, detector.noiseFloor)
        assertEquals(VoiceSilenceDetector.MIN_SPEECH_THRESHOLD, detector.currentThreshold)

        // Normal speech levels (4500~5500) must continue without premature AUTO_STOP
        assertEquals(SilenceDecision.CONTINUE, detector.onSample(4500, 1000L))
        assertEquals(SilenceDecision.CONTINUE, detector.onSample(4800, 2000L))
        assertEquals(SilenceDecision.CONTINUE, detector.onSample(5000, 3000L))

        // Silence after finishing sentence triggers AUTO_STOP after 1800ms
        assertEquals(SilenceDecision.CONTINUE, detector.onSample(200, 3150L))
        assertEquals(SilenceDecision.CONTINUE, detector.onSample(200, 4800L))
        assertEquals(SilenceDecision.AUTO_STOP, detector.onSample(200, 4950L))
    }

    @Test
    fun maxDuration_triggersMaxDurationReached() {
        val detector = VoiceSilenceDetector()

        detector.onSample(5000, 500L)
        detector.onSample(5000, 650L)
        assertEquals(SilenceDecision.CONTINUE, detector.onSample(5000, 59_850L))
        assertEquals(SilenceDecision.MAX_DURATION_REACHED, detector.onSample(5000, 60_000L))
    }
}
