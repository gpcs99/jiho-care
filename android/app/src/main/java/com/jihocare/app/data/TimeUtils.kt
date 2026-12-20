package com.jihocare.app.data

import java.util.Calendar
import java.util.Locale

object TimeUtils {

    fun getTodayKey(nowMs: Long = System.currentTimeMillis()): String {
        val cal = Calendar.getInstance().apply { timeInMillis = nowMs }
        return formatDateKey(
            cal.get(Calendar.YEAR),
            cal.get(Calendar.MONTH) + 1,
            cal.get(Calendar.DAY_OF_MONTH)
        )
    }

    fun formatDateKey(year: Int, month: Int, day: Int): String {
        return String.format(Locale.US, "%04d-%02d-%02d", year, month, day)
    }

    fun getTimeStr(nowMs: Long = System.currentTimeMillis()): String {
        val cal = Calendar.getInstance().apply { timeInMillis = nowMs }
        return formatTime24ToKo(cal.get(Calendar.HOUR_OF_DAY), cal.get(Calendar.MINUTE))
    }

    fun formatTime24ToKo(hour24: Int, minute: Int): String {
        val ampm = if (hour24 < 12) "오전" else "오후"
        val h12 = if (hour24 % 12 == 0) 12 else hour24 % 12
        return String.format(Locale.US, "%s %d:%02d", ampm, h12, minute)
    }

    /**
     * Converts "오전 9:30" -> "09:30" or "오후 3:20" -> "15:20" for compact widget buttons.
     */
    fun toCompact24Hour(koTimeStr: String): String {
        val regex = Regex("(오전|오후)\\s*(\\d{1,2}):(\\d{2})")
        val match = regex.find(koTimeStr) ?: return koTimeStr
        var hour = match.groupValues[2].toIntOrNull() ?: return koTimeStr
        val minute = match.groupValues[3]
        val ampm = match.groupValues[1]
        if (ampm == "오후" && hour < 12) hour += 12
        if (ampm == "오전" && hour == 12) hour = 0
        return String.format(Locale.US, "%02d:%s", hour, minute)
    }

    /**
     * Parses Korean 12-hour ("오전 9:30", "오후 3:20") or legacy 24-hour ("09:30", "15:20")
     * time strings into minutes of day (0..1439). Returns null for blank or invalid inputs.
     */
    fun parseMinutesOfDay(timeStr: String?): Int? {
        val trimmed = timeStr?.trim().orEmpty()
        if (trimmed.isEmpty()) return null

        val koRegex = Regex("(오전|오후)\\s*(\\d{1,2}):(\\d{2})")
        val koMatch = koRegex.find(trimmed)
        if (koMatch != null) {
            val ampm = koMatch.groupValues[1]
            val hour12 = koMatch.groupValues[2].toIntOrNull() ?: return null
            val minute = koMatch.groupValues[3].toIntOrNull() ?: return null
            if (hour12 !in 1..12 || minute !in 0..59) return null
            val hour24 = when {
                ampm == "오전" && hour12 == 12 -> 0
                ampm == "오후" && hour12 < 12 -> hour12 + 12
                else -> hour12
            }
            return hour24 * 60 + minute
        }

        val h24Regex = Regex("^(\\d{1,2}):(\\d{2})$")
        val h24Match = h24Regex.matchEntire(trimmed)
        if (h24Match != null) {
            val hour24 = h24Match.groupValues[1].toIntOrNull() ?: return null
            val minute = h24Match.groupValues[2].toIntOrNull() ?: return null
            if (hour24 !in 0..23 || minute !in 0..59) return null
            return hour24 * 60 + minute
        }

        return null
    }

    fun minutesOfDayFromEpoch(timeMs: Long): Int? {
        if (timeMs <= 0L) return null
        val cal = Calendar.getInstance().apply { timeInMillis = timeMs }
        return cal.get(Calendar.HOUR_OF_DAY) * 60 + cal.get(Calendar.MINUTE)
    }

    fun formatDuration(ms: Long): String {
        val totalMins = (ms.coerceAtLeast(0L) / 60_000L).toInt()
        if (totalMins < 1) return "1분 미만"
        val hours = totalMins / 60
        val mins = totalMins % 60
        return when {
            hours > 0 && mins > 0 -> "${hours}시간 ${mins}분"
            hours > 0 -> "${hours}시간"
            else -> "${mins}분"
        }
    }

    fun formatDurationCompact(ms: Long): String {
        val totalMins = (ms.coerceAtLeast(0L) / 60_000L).toInt()
        if (totalMins < 1) return "0분"
        val hours = totalMins / 60
        val mins = totalMins % 60
        return when {
            hours > 0 && mins > 0 -> "${hours}시간 ${mins}분"
            hours > 0 -> "${hours}시간"
            else -> "${mins}분"
        }
    }
}
