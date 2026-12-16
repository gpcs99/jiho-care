package com.jihocare.app.ialimi

import com.jihocare.app.data.TimeUtils
import java.util.Calendar
import java.util.Locale

data class ParsedIalimiAlert(
    val parsedTimeStr: String,
    val eventKey: String,
    val explicitType: String? // "dropoff", "pickup", or null (toggle based on state)
)

object IalimiNotificationParser {

    private val DATE_TIME_REGEX = Regex("(?:(\\d{1,2})/(\\d{1,2})\\s+)?(\\d{1,2}):(\\d{2})")

    /**
     * Parses i-alimi notification text such as:
     * "박지호 어린이가 12/15 09:30에 어린이집 [현관]에서 인식되었습니다"
     */
    fun parse(
        rawText: String,
        childName: String,
        nowMs: Long = System.currentTimeMillis()
    ): ParsedIalimiAlert? {
        val text = rawText.trim()
        if (text.isBlank()) return null

        val targetName = childName.trim().ifBlank { "박지호" }
        if (!text.contains(targetName)) return null

        val isBeaconRecognition = text.contains("어린이집") && text.contains("인식")
        val hasDropoffWord = text.contains("등원")
        val hasPickupWord = text.contains("하원")

        if (!isBeaconRecognition && !hasDropoffWord && !hasPickupWord) {
            return null
        }

        val explicitType = when {
            hasDropoffWord && !hasPickupWord -> "dropoff"
            hasPickupWord && !hasDropoffWord -> "pickup"
            else -> null
        }

        val cal = Calendar.getInstance().apply { timeInMillis = nowMs }
        val curYear = cal.get(Calendar.YEAR)
        val curMonth = cal.get(Calendar.MONTH) + 1
        val curDay = cal.get(Calendar.DAY_OF_MONTH)

        val match = DATE_TIME_REGEX.find(text)
        if (match != null) {
            val m = match.groupValues[1].toIntOrNull() ?: curMonth
            val d = match.groupValues[2].toIntOrNull() ?: curDay
            val hh = match.groupValues[3].toIntOrNull()
            val mm = match.groupValues[4].toIntOrNull()
            if (hh != null && mm != null && hh in 0..23 && mm in 0..59 && m in 1..12 && d in 1..31) {
                val year = if (m == 12 && curMonth == 1) curYear - 1 else curYear
                val eventKey = String.format(Locale.US, "%04d-%02d-%02d_%02d:%02d", year, m, d, hh, mm)
                return ParsedIalimiAlert(
                    parsedTimeStr = TimeUtils.formatTime24ToKo(hh, mm),
                    eventKey = eventKey,
                    explicitType = explicitType
                )
            }
        }

        val fallbackHour = cal.get(Calendar.HOUR_OF_DAY)
        val fallbackMin = cal.get(Calendar.MINUTE)
        val fallbackKey = String.format(
            Locale.US,
            "%04d-%02d-%02d_%02d:%02d",
            curYear,
            curMonth,
            curDay,
            fallbackHour,
            fallbackMin
        )
        return ParsedIalimiAlert(
            parsedTimeStr = TimeUtils.formatTime24ToKo(fallbackHour, fallbackMin),
            eventKey = fallbackKey,
            explicitType = explicitType
        )
    }
}
