package com.jihocare.app.widget

import com.jihocare.app.data.CareBoardState
import com.jihocare.app.data.CareSummaryCalculator
import com.jihocare.app.data.FeverMedCalculator
import com.jihocare.app.data.HealthLog
import com.jihocare.app.data.MealLog
import org.junit.Assert.assertEquals
import org.junit.Test

class WidgetUiStateMapperTest {

    @Test
    fun mapsEmptyStateWithConsistentPickerAndOneTapHints() {
        val summary = CareSummaryCalculator.summarize(CareBoardState(), "2026-12-20")
        val ui = WidgetUiStateMapper.map(summary)

        // One-tap buttons
        assertEquals("시작하기", ui.sleepButton.subText)
        assertEquals("기록 없음", ui.mealButton.subText)
        assertEquals("미복용", ui.supplementButton.subText)

        // Picker buttons
        assertEquals("🍪 간식·우유·약", ui.intakeButton.label)
        assertEquals("선택하기", ui.intakeButton.subText)
        assertEquals(WidgetUiStateMapper.COLOR_INTAKE_CHEVRON, ui.intakeButton.chevronColor)
        assertEquals("선택하기", ui.bowelButton.subText)
        assertEquals("선택하기", ui.conditionButton.subText)
    }

    @Test
    fun persistsLooseStoolWarningEvenAfterSubsequentUrineLog() {
        val today = "2026-12-20"
        val looseOnly = CareSummaryCalculator.summarize(
            CareBoardState(
                healthLogs = listOf(
                    HealthLog(id = 1, type = "bowel", subtype = "묽은변", timeStr = "오후 3:00", dateKey = today)
                )
            ),
            today
        )
        val uiLooseOnly = WidgetUiStateMapper.map(looseOnly)
        assertEquals(WidgetDrawableKey.BOWEL_LOOSE, uiLooseOnly.bowelButton.background)
        assertEquals("⚠️묽은변 15:00", uiLooseOnly.bowelButton.subText)
        assertEquals(WidgetUiStateMapper.COLOR_BOWEL_LOOSE_SUB, uiLooseOnly.bowelButton.chevronColor)

        val looseThenUrine = CareSummaryCalculator.summarize(
            CareBoardState(
                healthLogs = listOf(
                    HealthLog(id = 2, type = "bowel", subtype = "소변", timeStr = "오후 3:20", dateKey = today),
                    HealthLog(id = 1, type = "bowel", subtype = "묽은변", timeStr = "오후 3:00", dateKey = today)
                )
            ),
            today
        )
        val uiLooseThenUrine = WidgetUiStateMapper.map(looseThenUrine)
        assertEquals(WidgetDrawableKey.BOWEL_LOOSE, uiLooseThenUrine.bowelButton.background)
        assertEquals("소변 15:20 · ⚠️묽은", uiLooseThenUrine.bowelButton.subText)
        assertEquals(WidgetUiStateMapper.COLOR_BOWEL_LOOSE_SUB, uiLooseThenUrine.bowelButton.chevronColor)
    }

    @Test
    fun formatsIntakeSubTextForAllSupportedLabelsIncludingFeverMeds() {
        val today = "2026-12-20"
        val cases = listOf(
            CareBoardState(
                healthLogs = listOf(
                    HealthLog(
                        id = 1,
                        type = "fever_med",
                        medGroup = FeverMedCalculator.GROUP_ACETAMINOPHEN,
                        timeStr = "오후 2:15",
                        dateKey = today
                    )
                )
            ) to "아세트 14:15",
            CareBoardState(
                healthLogs = listOf(
                    HealthLog(
                        id = 2,
                        type = "fever_med",
                        medGroup = FeverMedCalculator.GROUP_IBUPROFEN,
                        timeStr = "오후 4:30",
                        dateKey = today
                    )
                )
            ) to "이부 16:30",
            CareBoardState(
                mealLogs = listOf(
                    MealLog(id = 3, category = "약", timeStr = "오전 9:10", dateKey = today)
                )
            ) to "약 09:10",
            CareBoardState(
                mealLogs = listOf(
                    MealLog(id = 4, category = "간식·기타", timeStr = "오후 3:05", dateKey = today)
                )
            ) to "간식 15:05",
            CareBoardState(
                mealLogs = listOf(
                    MealLog(id = 5, category = "우유", timeStr = "오전 11:00", dateKey = today)
                )
            ) to "우유 11:00"
        )

        for ((state, expected) in cases) {
            val ui = WidgetUiStateMapper.map(CareSummaryCalculator.summarize(state, today))
            assertEquals(expected, ui.intakeButton.subText)
        }
    }

    @Test
    fun resolvesPickerModesWithConditionFallback() {
        assertEquals(PickerMode.INTAKE, resolvePickerMode("intake"))
        assertEquals(PickerMode.BOWEL, resolvePickerMode("bowel"))
        assertEquals(PickerMode.CONDITION, resolvePickerMode("condition"))
        assertEquals(PickerMode.CONDITION, resolvePickerMode(null))
        assertEquals(PickerMode.CONDITION, resolvePickerMode("unknown"))
    }
}
