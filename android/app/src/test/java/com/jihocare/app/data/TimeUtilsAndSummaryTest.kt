package com.jihocare.app.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class TimeUtilsAndSummaryTest {

    @Test
    fun formatsKoreanTimeIdenticallyToWebUtils() {
        assertEquals("오전 12:05", TimeUtils.formatTime24ToKo(0, 5))
        assertEquals("오전 9:30", TimeUtils.formatTime24ToKo(9, 30))
        assertEquals("오후 12:00", TimeUtils.formatTime24ToKo(12, 0))
        assertEquals("오후 4:10", TimeUtils.formatTime24ToKo(16, 10))
    }

    @Test
    fun convertsKoreanTimeToCompact24Hour() {
        assertEquals("00:05", TimeUtils.toCompact24Hour("오전 12:05"))
        assertEquals("09:30", TimeUtils.toCompact24Hour("오전 9:30"))
        assertEquals("12:00", TimeUtils.toCompact24Hour("오후 12:00"))
        assertEquals("16:10", TimeUtils.toCompact24Hour("오후 4:10"))
    }

    @Test
    fun formatsDurationIdenticallyToWebUtils() {
        assertEquals("1분 미만", TimeUtils.formatDuration(30_000L))
        assertEquals("45분", TimeUtils.formatDuration(45 * 60_000L))
        assertEquals("1시간", TimeUtils.formatDuration(60 * 60_000L))
        assertEquals("1시간 20분", TimeUtils.formatDuration(80 * 60_000L))
    }

    @Test
    fun summarizesTodayMealsMilkSnackSupplementAndSleep() {
        val today = "2026-12-16"
        val state = CareBoardState(
            sleepState = SleepState(isSleeping = false),
            sleepLogs = listOf(
                SleepLog(id = 1, durationMs = 80 * 60_000L, endStr = "오후 2:30", dateKey = today),
                SleepLog(id = 2, durationMs = 60 * 60_000L, endStr = "오후 3:00", dateKey = "2026-12-15")
            ),
            mealLogs = listOf(
                MealLog(id = 10, category = "식사", icon = "🍚", timeStr = "오후 12:10", dateKey = today),
                MealLog(id = 11, category = "우유", icon = "🍼", timeStr = "오전 10:30", dateKey = today),
                MealLog(id = 12, category = "간식·기타", icon = "🍪", timeStr = "오후 3:20", dateKey = today),
                MealLog(id = 13, category = "영양제", icon = "🌿", timeStr = "오후 7:30", dateKey = today),
                MealLog(id = 14, category = "식사", icon = "🍚", timeStr = "오전 8:00", dateKey = "2026-12-15")
            ),
            logs = listOf(
                ActionLog(id = 20, text = "🎒 어린이집 등원 완료", who = "아이알리미", time = "오전 9:30", dateKey = today)
            )
        )

        val summary = CareSummaryCalculator.summarize(state, today)

        assertTrue(summary.isAtDaycare)
        assertFalse(summary.hasReturnedHomeToday)
        assertEquals(1, summary.mealCount)
        assertEquals("오후 12:10", summary.lastMealTimeStr)
        assertEquals(1, summary.milkCount)
        assertEquals(1, summary.snackCount)
        assertTrue(summary.supplementDone)
        assertEquals("오후 7:30", summary.lastSupplementTimeStr)
        assertEquals(80 * 60_000L, summary.totalSleepMs)
        assertEquals("오후 2:30", summary.lastWakeStr)
        assertEquals(0, summary.stoolCount)
        assertEquals(0, summary.looseStoolCount)
        assertEquals(0, summary.urineCount)
        assertNull(summary.latestConditionTag)
        assertFalse(summary.hasAlertConditionToday)
        assertEquals("간식", summary.latestIntakeLabel)
        assertEquals("오후 3:20", summary.latestIntakeTimeStr)
        assertNull(summary.latestBowelSubtype)
        assertNull(summary.latestBowelTimeStr)
        assertEquals(
            "🍚 1회 · 🍼 1회 · 🍪 1회 · 💤 1시간 20분 · 💩 0회",
            CareSummaryCalculator.formatTodaySummaryLine(summary)
        )
    }

    @Test
    fun formatsEmptyTodaySummaryLineInMealMilkSnackSleepStoolOrder() {
        val emptySummary = CareSummaryCalculator.summarize(CareBoardState(), "2026-12-16")
        assertEquals(
            "🍚 0회 · 🍼 0회 · 🍪 0회 · 💤 0분 · 💩 0회",
            CareSummaryCalculator.formatTodaySummaryLine(emptySummary)
        )
    }

    @Test
    fun summarizesTodayBowelAndAlertConditionFilteringPreviousDays() {
        val today = "2026-12-18"
        val yesterday = "2026-12-17"
        val state = CareBoardState(
            sleepLogs = listOf(
                SleepLog(id = 1, durationMs = 80 * 60_000L, endStr = "오후 2:20", dateKey = today)
            ),
            mealLogs = listOf(
                MealLog(id = 2, category = "식사", icon = "🍚", timeStr = "오후 12:00", dateKey = today),
                MealLog(id = 3, category = "식사", icon = "🍚", timeStr = "오전 8:30", dateKey = today),
                MealLog(id = 4, category = "우유", icon = "🍼", timeStr = "오전 10:00", dateKey = today),
                MealLog(id = 5, category = "간식·기타", icon = "🍪", timeStr = "오후 3:00", dateKey = today)
            ),
            healthLogs = listOf(
                // Latest entries first (index 0)
                HealthLog(id = 109, type = "condition", tag = "콧물", icon = "🤧", timeStr = "오후 4:10", dateKey = today),
                HealthLog(id = 108, type = "bowel", subtype = "묽은변", icon = "⚠️", timeStr = "오후 3:50", dateKey = today),
                HealthLog(id = 107, type = "bowel", subtype = "소변", icon = "💧", timeStr = "오후 2:40", dateKey = today),
                HealthLog(id = 106, type = "bowel", subtype = "대변", icon = "💩", timeStr = "오전 11:20", dateKey = today),
                HealthLog(id = 105, type = "condition", tag = "컨디션 좋음", icon = "😊", timeStr = "오전 9:00", dateKey = today),
                HealthLog(id = 104, type = "temp", tempC = 37.8, timeStr = "오전 8:30", dateKey = today),
                // Previous day logs should be excluded from today summary
                HealthLog(id = 103, type = "bowel", subtype = "대변", icon = "💩", timeStr = "오후 6:00", dateKey = yesterday),
                HealthLog(id = 102, type = "bowel", subtype = "묽은변", icon = "⚠️", timeStr = "오후 5:00", dateKey = yesterday),
                HealthLog(id = 101, type = "condition", tag = "구토", icon = "🤢", timeStr = "오후 4:00", dateKey = yesterday)
            )
        )

        val summary = CareSummaryCalculator.summarize(state, today)

        assertEquals(2, summary.stoolCount) // 대변 1 + 묽은변 1
        assertEquals(1, summary.looseStoolCount)
        assertEquals(1, summary.urineCount)
        assertEquals("묽은변", summary.latestBowelSubtype)
        assertEquals("오후 3:50", summary.latestBowelTimeStr)
        assertEquals("간식", summary.latestIntakeLabel)
        assertEquals("오후 3:00", summary.latestIntakeTimeStr)
        assertEquals("콧물", summary.latestConditionTag)
        assertEquals("🤧", summary.latestConditionIcon)
        assertEquals("오후 4:10", summary.latestConditionTimeStr)
        assertTrue(summary.hasAlertConditionToday)
        assertEquals(
            "🍚 2회 · 🍼 1회 · 🍪 1회 · 💤 1시간 20분 · 💩 2회(묽은) · 🤧 콧물",
            CareSummaryCalculator.formatTodaySummaryLine(summary)
        )
    }

    @Test
    fun formatsGoodConditionWithCompactShortLabel() {
        val today = "2026-12-18"
        val state = CareBoardState(
            sleepLogs = listOf(
                SleepLog(id = 1, durationMs = 45 * 60_000L, endStr = "오후 1:45", dateKey = today)
            ),
            mealLogs = listOf(
                MealLog(id = 2, category = "식사", icon = "🍚", timeStr = "오후 12:10", dateKey = today),
                MealLog(id = 3, category = "식사", icon = "🍚", timeStr = "오전 8:10", dateKey = today),
                MealLog(id = 4, category = "우유", icon = "🍼", timeStr = "오전 10:00", dateKey = today)
            ),
            healthLogs = listOf(
                HealthLog(id = 201, type = "condition", tag = "컨디션 좋음", icon = "😊", timeStr = "오후 2:00", dateKey = today),
                HealthLog(id = 200, type = "bowel", subtype = "대변", icon = "💩", timeStr = "오전 11:00", dateKey = today)
            )
        )

        val summary = CareSummaryCalculator.summarize(state, today)

        assertEquals(1, summary.stoolCount)
        assertEquals(0, summary.looseStoolCount)
        assertEquals("컨디션 좋음", summary.latestConditionTag)
        assertFalse(summary.hasAlertConditionToday)
        assertEquals(
            "🍚 2회 · 🍼 1회 · 🍪 0회 · 💤 45분 · 💩 1회 · 😊 좋음",
            CareSummaryCalculator.formatTodaySummaryLine(summary)
        )
    }

    @Test
    fun preservesWebTempAndFeverMedHealthLogsWithoutDataLoss() {
        val rawTemp = mapOf<String, Any?>(
            "id" to 1700000000001L,
            "type" to "temp",
            "tempC" to 38.2,
            "note" to "이마 뜨거움",
            "timeMs" to 1700000000001L,
            "timeStr" to "오후 2:10",
            "dateKey" to "2026-12-18",
            "who" to "엄마"
        )
        val rawFeverMed = mapOf<String, Any?>(
            "id" to 1700000000002L,
            "type" to "fever_med",
            "medGroup" to "acetaminophen",
            "medName" to "아세트아미노펜",
            "dose" to "5ml",
            "note" to "식후",
            "timeMs" to 1700000000002L,
            "timeStr" to "오후 2:15",
            "dateKey" to "2026-12-18",
            "who" to "엄마"
        )
        val rawBowel = mapOf<String, Any?>(
            "id" to 1700000000003L,
            "type" to "bowel",
            "subtype" to "대변",
            "icon" to "💩",
            "note" to "",
            "timeMs" to 1700000000003L,
            "timeStr" to "오후 3:00",
            "dateKey" to "2026-12-18",
            "who" to "할머니"
        )
        val rawCondition = mapOf<String, Any?>(
            "id" to 1700000000004L,
            "type" to "condition",
            "tag" to "콧물",
            "icon" to "🤧",
            "note" to "",
            "timeMs" to 1700000000004L,
            "timeStr" to "오후 3:20",
            "dateKey" to "2026-12-18",
            "who" to "할머니",
            "futureMeta" to "preserved"
        )

        val parsedTemp = FirestoreRepository.parseHealthLog(rawTemp)
        val serializedTemp = FirestoreRepository.healthLogToMap(parsedTemp)
        assertEquals(rawTemp, serializedTemp)

        val parsedMed = FirestoreRepository.parseHealthLog(rawFeverMed)
        val serializedMed = FirestoreRepository.healthLogToMap(parsedMed)
        assertEquals(rawFeverMed, serializedMed)

        val parsedBowel = FirestoreRepository.parseHealthLog(rawBowel)
        val serializedBowel = FirestoreRepository.healthLogToMap(parsedBowel)
        assertEquals(rawBowel, serializedBowel)

        val parsedCond = FirestoreRepository.parseHealthLog(rawCondition)
        val serializedCond = FirestoreRepository.healthLogToMap(parsedCond)
        assertEquals(rawCondition, serializedCond)

        // Integer tempC from Firestore should parse cleanly as Double
        val intTemp = FirestoreRepository.parseHealthLog(mapOf("id" to 1L, "type" to "temp", "tempC" to 38L))
        assertEquals(38.0, intTemp.tempC ?: 0.0, 0.0001)
    }

    @Test
    fun tracksLatestIntakeIncludingMedicineAndSnackAliasAndLatestBowel() {
        val today = "2026-12-18"
        val yesterday = "2026-12-17"

        // Case A: Medicine is latest intake (Meal and Supplement above it must be ignored)
        val medState = CareBoardState(
            mealLogs = listOf(
                MealLog(id = 10, category = "식사", icon = "🍚", timeStr = "오후 12:30", dateKey = today),
                MealLog(id = 9, category = "영양제", icon = "🌿", timeStr = "오후 12:10", dateKey = today),
                MealLog(id = 8, category = "약", icon = "💊", timeStr = "오전 9:30", dateKey = today),
                MealLog(id = 7, category = "우유", icon = "🍼", timeStr = "오전 8:30", dateKey = today),
                MealLog(id = 6, category = "간식·기타", icon = "🍪", timeStr = "오전 8:00", dateKey = today)
            ),
            healthLogs = listOf(
                HealthLog(id = 20, type = "temp", tempC = 37.5, timeStr = "오후 2:30", dateKey = today),
                HealthLog(id = 19, type = "bowel", subtype = "소변", icon = "💧", timeStr = "오후 2:10", dateKey = today),
                HealthLog(id = 18, type = "bowel", subtype = "대변", icon = "💩", timeStr = "오전 10:30", dateKey = today)
            )
        )
        val medSummary = CareSummaryCalculator.summarize(medState, today)
        assertEquals("약", medSummary.latestIntakeLabel)
        assertEquals("오전 9:30", medSummary.latestIntakeTimeStr)
        assertEquals("소변", medSummary.latestBowelSubtype)
        assertEquals("오후 2:10", medSummary.latestBowelTimeStr)
        assertEquals(
            "🍚 1회 · 🍼 1회 · 🍪 1회 · 💤 0분 · 💩 1회",
            CareSummaryCalculator.formatTodaySummaryLine(medSummary)
        )

        // Case B: "간식·기타" maps to compact "간식"
        val snackEtcState = CareBoardState(
            mealLogs = listOf(
                MealLog(id = 30, category = "간식·기타", icon = "🍪", timeStr = "오후 3:20", dateKey = today),
                MealLog(id = 29, category = "우유", icon = "🍼", timeStr = "오후 1:00", dateKey = today)
            )
        )
        val snackEtcSummary = CareSummaryCalculator.summarize(snackEtcState, today)
        assertEquals("간식", snackEtcSummary.latestIntakeLabel)
        assertEquals("오후 3:20", snackEtcSummary.latestIntakeTimeStr)

        // Case C: Legacy "간식" alias maps to "간식"
        val snackAliasState = CareBoardState(
            mealLogs = listOf(
                MealLog(id = 31, category = "간식", icon = "🍪", timeStr = "오후 4:00", dateKey = today)
            )
        )
        val snackAliasSummary = CareSummaryCalculator.summarize(snackAliasState, today)
        assertEquals("간식", snackAliasSummary.latestIntakeLabel)
        assertEquals("오후 4:00", snackAliasSummary.latestIntakeTimeStr)

        // Case D: Previous-day records must not leak into today's latestIntake / latestBowel
        val previousDayOnly = CareBoardState(
            mealLogs = listOf(
                MealLog(id = 40, category = "약", icon = "💊", timeStr = "오후 8:00", dateKey = yesterday)
            ),
            healthLogs = listOf(
                HealthLog(id = 41, type = "bowel", subtype = "묽은변", icon = "⚠️", timeStr = "오후 7:00", dateKey = yesterday)
            )
        )
        val emptyToday = CareSummaryCalculator.summarize(previousDayOnly, today)
        assertNull(emptyToday.latestIntakeLabel)
        assertNull(emptyToday.latestIntakeTimeStr)
        assertNull(emptyToday.latestBowelSubtype)
        assertNull(emptyToday.latestBowelTimeStr)
    }

    @Test
    fun parsesMinutesOfDayForKoreanLegacyAndInvalidFormats() {
        assertEquals(5, TimeUtils.parseMinutesOfDay("오전 12:05"))
        assertEquals(9 * 60 + 30, TimeUtils.parseMinutesOfDay("오전 9:30"))
        assertEquals(12 * 60, TimeUtils.parseMinutesOfDay("오후 12:00"))
        assertEquals(16 * 60 + 10, TimeUtils.parseMinutesOfDay("오후 4:10"))
        assertEquals(0, TimeUtils.parseMinutesOfDay("00:00"))
        assertEquals(15 * 60 + 20, TimeUtils.parseMinutesOfDay("15:20"))
        assertNull(TimeUtils.parseMinutesOfDay(""))
        assertNull(TimeUtils.parseMinutesOfDay("   "))
        assertNull(TimeUtils.parseMinutesOfDay("오전 13:00"))
        assertNull(TimeUtils.parseMinutesOfDay("24:00"))
        assertNull(TimeUtils.parseMinutesOfDay("오후 3:99"))
        assertNull(TimeUtils.parseMinutesOfDay("invalid"))
    }

    @Test
    fun selectsLatestIntakeAndBowelByActualTimeAndIntegratesFeverMed() {
        val today = "2026-12-20"
        // Simulate retroactive web input: index 0 has earlier time than index 1
        val state = CareBoardState(
            mealLogs = listOf(
                MealLog(id = 200, category = "우유", icon = "🍼", timeStr = "오전 9:00", dateKey = today),
                MealLog(id = 100, category = "간식·기타", icon = "🍪", timeStr = "오후 3:20", dateKey = today),
                MealLog(id = 101, category = "약", icon = "💊", timeStr = "오전 11:00", dateKey = today)
            ),
            healthLogs = listOf(
                HealthLog(id = 300, type = "bowel", subtype = "대변", icon = "💩", timeStr = "오전 9:00", dateKey = today),
                HealthLog(id = 250, type = "bowel", subtype = "소변", icon = "💧", timeStr = "오후 3:20", dateKey = today),
                HealthLog(id = 240, type = "bowel", subtype = "묽은변", icon = "⚠️", timeStr = "오후 1:10", dateKey = today)
            )
        )
        val summary = CareSummaryCalculator.summarize(state, today)
        assertEquals("간식", summary.latestIntakeLabel)
        assertEquals("오후 3:20", summary.latestIntakeTimeStr)
        assertEquals(1, summary.medicineCount)
        assertEquals(0, summary.feverMedCount)
        assertEquals("소변", summary.latestBowelSubtype)
        assertEquals("오후 3:20", summary.latestBowelTimeStr)
        assertEquals(1, summary.looseStoolCount)

        // Fever med in healthLogs overrides earlier mealLogs intake
        val feverState = state.copy(
            healthLogs = state.healthLogs + listOf(
                HealthLog(
                    id = 400,
                    type = "fever_med",
                    medGroup = FeverMedCalculator.GROUP_ACETAMINOPHEN,
                    medName = FeverMedCalculator.NAME_ACETAMINOPHEN,
                    timeStr = "오후 4:05",
                    dateKey = today
                )
            )
        )
        val feverSummary = CareSummaryCalculator.summarize(feverState, today)
        assertEquals("아세트", feverSummary.latestIntakeLabel)
        assertEquals("오후 4:05", feverSummary.latestIntakeTimeStr)
        assertEquals(1, feverSummary.feverMedCount)

        // Invalid timeStr falls back behind valid time; equal valid timeMs ties break by id
        val fallbackState = CareBoardState(
            healthLogs = listOf(
                HealthLog(id = 999, type = "bowel", subtype = "대변", timeStr = "invalid", timeMs = 0L, dateKey = today),
                HealthLog(id = 500, type = "bowel", subtype = "소변", timeStr = "오전 10:00", timeMs = 1000L, dateKey = today),
                HealthLog(id = 600, type = "bowel", subtype = "묽은변", timeStr = "오전 10:00", timeMs = 1000L, dateKey = today)
            )
        )
        val fallbackSummary = CareSummaryCalculator.summarize(fallbackState, today)
        assertEquals("묽은변", fallbackSummary.latestBowelSubtype)
        assertEquals("오전 10:00", fallbackSummary.latestBowelTimeStr)
    }
}
