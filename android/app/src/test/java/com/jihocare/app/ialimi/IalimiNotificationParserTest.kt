package com.jihocare.app.ialimi

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test
import java.util.Calendar

class IalimiNotificationParserTest {

    private fun fixedTimeMs(year: Int, month: Int, day: Int, hour: Int, minute: Int): Long {
        return Calendar.getInstance().apply {
            set(year, month - 1, day, hour, minute, 0)
            set(Calendar.MILLISECOND, 0)
        }.timeInMillis
    }

    @Test
    fun parsesExactBeaconRecognitionMessage() {
        val now = fixedTimeMs(2026, 12, 15, 9, 31)
        val msg = "박지호 어린이가 12/15 09:30에 어린이집 [현관]에서 인식되었습니다"

        val parsed = IalimiNotificationParser.parse(msg, "박지호", now)

        assertNotNull(parsed)
        assertEquals("오전 9:30", parsed!!.parsedTimeStr)
        assertEquals("2026-12-15_09:30", parsed.eventKey)
        assertNull(parsed.explicitType)
    }

    @Test
    fun parsesAfternoonPickupBeaconMessage() {
        val now = fixedTimeMs(2026, 12, 15, 16, 12)
        val msg = "박지호 어린이가 12/15 16:10에 어린이집 [현관]에서 인식되었습니다"

        val parsed = IalimiNotificationParser.parse(msg, "박지호", now)

        assertNotNull(parsed)
        assertEquals("오후 4:10", parsed!!.parsedTimeStr)
        assertEquals("2026-12-15_16:10", parsed.eventKey)
        assertNull(parsed.explicitType)
    }

    @Test
    fun ignoresDifferentChildName() {
        val now = fixedTimeMs(2026, 12, 15, 9, 30)
        val msg = "김민수 어린이가 12/15 09:30에 어린이집 [현관]에서 인식되었습니다"

        val parsed = IalimiNotificationParser.parse(msg, "박지호", now)

        assertNull(parsed)
    }

    @Test
    fun ignoresUnrelatedNotification() {
        val now = fixedTimeMs(2026, 12, 15, 10, 0)
        val msg = "박지호 어린이 12월 식단표가 등록되었습니다"

        val parsed = IalimiNotificationParser.parse(msg, "박지호", now)

        assertNull(parsed)
    }

    @Test
    fun supportsExplicitDropoffAndPickupKeywords() {
        val now = fixedTimeMs(2026, 12, 15, 9, 10)
        val dropoff = IalimiNotificationParser.parse("박지호 어린이가 09:05 등원하였습니다", "박지호", now)
        val pickup = IalimiNotificationParser.parse("박지호 어린이가 16:20 하원하였습니다", "박지호", now)

        assertEquals("dropoff", dropoff?.explicitType)
        assertEquals("오전 9:05", dropoff?.parsedTimeStr)
        assertEquals("pickup", pickup?.explicitType)
        assertEquals("오후 4:20", pickup?.parsedTimeStr)
    }
}
