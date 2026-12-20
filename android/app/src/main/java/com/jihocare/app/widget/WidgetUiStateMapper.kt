package com.jihocare.app.widget

import com.jihocare.app.data.CareSummaryCalculator
import com.jihocare.app.data.TimeUtils
import com.jihocare.app.data.TodaySummary

enum class PickerMode(val extraValue: String) {
    INTAKE("intake"),
    BOWEL("bowel"),
    CONDITION("condition")
}

fun resolvePickerMode(rawMode: String?): PickerMode = when (rawMode) {
    PickerMode.INTAKE.extraValue -> PickerMode.INTAKE
    PickerMode.BOWEL.extraValue -> PickerMode.BOWEL
    else -> PickerMode.CONDITION
}

enum class WidgetDrawableKey {
    HEADER_SLEEP,
    HEADER_OUTING,
    HEADER_DAYCARE,
    HEADER_HOME,
    SLEEP_ACTIVE,
    SLEEP_IDLE,
    BOWEL_LOOSE,
    BOWEL_STOOL,
    SUP_DONE,
    SUP_PENDING,
    CONDITION_IDLE,
    CONDITION_GOOD,
    CONDITION_ALERT
}

data class WidgetButtonUiState(
    val label: String,
    val subText: String,
    val background: WidgetDrawableKey? = null,
    val labelColor: Int? = null,
    val subColor: Int? = null,
    val chevronColor: Int? = null,
    val contentDescription: String = ""
)

data class WidgetUiState(
    val headerBackground: WidgetDrawableKey,
    val statusMainText: String,
    val showChronometer: Boolean,
    val summaryLine: String,
    val sleepButton: WidgetButtonUiState,
    val mealButton: WidgetButtonUiState,
    val intakeButton: WidgetButtonUiState,
    val bowelButton: WidgetButtonUiState,
    val supplementButton: WidgetButtonUiState,
    val conditionButton: WidgetButtonUiState
)

object WidgetUiStateMapper {
    const val COLOR_WHITE = 0xFFFFFFFF.toInt()
    const val COLOR_SLEEP_ACTIVE_SUB = 0xFFEDE9FE.toInt()
    const val COLOR_SLEEP_IDLE_LABEL = 0xFF4C1D95.toInt()
    const val COLOR_SLEEP_IDLE_SUB = 0xFF6D28D9.toInt()

    const val COLOR_INTAKE_CHEVRON = 0xFFB45309.toInt()

    const val COLOR_BOWEL_LOOSE_LABEL = 0xFF9F1239.toInt()
    const val COLOR_BOWEL_LOOSE_SUB = 0xFFBE123C.toInt()
    const val COLOR_BOWEL_STOOL_LABEL = 0xFF78350F.toInt()
    const val COLOR_BOWEL_STOOL_SUB = 0xFF92400E.toInt()

    const val COLOR_SUP_DONE_LABEL = 0xFF065F46.toInt()
    const val COLOR_SUP_DONE_SUB = 0xFF047857.toInt()
    const val COLOR_SUP_PENDING_LABEL = 0xFF9A3412.toInt()
    const val COLOR_SUP_PENDING_SUB = 0xFFC2410C.toInt()

    const val COLOR_COND_IDLE_LABEL = 0xFF334155.toInt()
    const val COLOR_COND_IDLE_SUB = 0xFF64748B.toInt()
    const val COLOR_COND_GOOD_LABEL = 0xFF065F46.toInt()
    const val COLOR_COND_GOOD_SUB = 0xFF047857.toInt()
    const val COLOR_COND_ALERT_LABEL = 0xFF9F1239.toInt()
    const val COLOR_COND_ALERT_SUB = 0xFFBE123C.toInt()

    fun map(summary: TodaySummary): WidgetUiState {
        // 1. Header
        val headerBackground: WidgetDrawableKey
        val statusMainText: String
        val showChronometer: Boolean
        when {
            summary.isSleeping -> {
                headerBackground = WidgetDrawableKey.HEADER_SLEEP
                statusMainText = "🌙 수면"
                val startMs = summary.sleepStartTime
                showChronometer = startMs != null && startMs > 0L
            }
            summary.isOuting -> {
                headerBackground = WidgetDrawableKey.HEADER_OUTING
                val memo = if (summary.outingMemo.isNotBlank()) " (${summary.outingMemo})" else ""
                val timeHint = summary.latestActionTimeStr?.let { " ${TimeUtils.toCompact24Hour(it)}~" } ?: ""
                statusMainText = "🚶 외출$memo$timeHint"
                showChronometer = false
            }
            summary.isAtDaycare -> {
                headerBackground = WidgetDrawableKey.HEADER_DAYCARE
                val timeHint = summary.latestDaycareTimeStr?.let { " ${TimeUtils.toCompact24Hour(it)}~" } ?: ""
                statusMainText = "🏫 어린이집$timeHint"
                showChronometer = false
            }
            summary.hasReturnedHomeToday -> {
                headerBackground = WidgetDrawableKey.HEADER_HOME
                val timeHint = summary.latestDaycareTimeStr?.let { " ${TimeUtils.toCompact24Hour(it)}" } ?: ""
                statusMainText = "🏠 집 · 하원$timeHint"
                showChronometer = false
            }
            else -> {
                headerBackground = WidgetDrawableKey.HEADER_HOME
                statusMainText = "🏠 집 · 기록 대기"
                showChronometer = false
            }
        }

        // 2. Sleep button (one-tap toggle)
        val sleepButton = if (summary.isSleeping) {
            val startCompact = if (summary.sleepStartStr.isNotBlank()) {
                "${TimeUtils.toCompact24Hour(summary.sleepStartStr)}~"
            } else {
                "수면 중"
            }
            WidgetButtonUiState(
                label = "☀️ 기상",
                subText = startCompact,
                background = WidgetDrawableKey.SLEEP_ACTIVE,
                labelColor = COLOR_WHITE,
                subColor = COLOR_SLEEP_ACTIVE_SUB,
                contentDescription = "기상 기록하기, 현재 $startCompact 수면 중"
            )
        } else {
            val wakeSub = summary.lastWakeStr?.let { "${TimeUtils.toCompact24Hour(it)} 기상" } ?: "시작하기"
            WidgetButtonUiState(
                label = "🌙 수면",
                subText = wakeSub,
                background = WidgetDrawableKey.SLEEP_IDLE,
                labelColor = COLOR_SLEEP_IDLE_LABEL,
                subColor = COLOR_SLEEP_IDLE_SUB,
                contentDescription = "수면 시작 기록하기, $wakeSub"
            )
        }

        // 3. Meal button (one-tap)
        val mealSub = summary.lastMealTimeStr?.let { TimeUtils.toCompact24Hour(it) } ?: "기록 없음"
        val mealButton = WidgetButtonUiState(
            label = "🍚 식사",
            subText = mealSub,
            contentDescription = "식사 즉시 기록하기, 최근 $mealSub"
        )

        // 4. Intake button (quick picker: 간식·우유·약·해열제)
        val intakeSub = summary.latestIntakeLabel?.let { label ->
            val compactTime = summary.latestIntakeTimeStr?.let { TimeUtils.toCompact24Hour(it) }
            if (!compactTime.isNullOrBlank()) "$label $compactTime" else label
        } ?: "선택하기"
        val intakeButton = WidgetButtonUiState(
            label = "🍪 간식·우유·약",
            subText = intakeSub,
            chevronColor = COLOR_INTAKE_CHEVRON,
            contentDescription = "간식 우유 약 해열제 선택 팝업 열기, 최근 $intakeSub"
        )

        // 5. Bowel button (quick picker; persists rose warning all day when looseStoolCount > 0)
        val hasLooseToday = summary.looseStoolCount > 0
        val bowelSub = summary.latestBowelSubtype?.let { subtype ->
            val compactTime = summary.latestBowelTimeStr?.let { TimeUtils.toCompact24Hour(it) }
            when {
                subtype == "묽은변" -> {
                    if (!compactTime.isNullOrBlank()) "⚠️묽은변 $compactTime" else "⚠️묽은변"
                }
                hasLooseToday -> {
                    if (!compactTime.isNullOrBlank()) "$subtype $compactTime · ⚠️묽은" else "$subtype · ⚠️묽은"
                }
                else -> {
                    if (!compactTime.isNullOrBlank()) "$subtype $compactTime" else subtype
                }
            }
        } ?: "선택하기"
        val bowelDescSuffix = if (hasLooseToday && summary.latestBowelSubtype != "묽은변") {
            ", 오늘 묽은변 경고 유지 중"
        } else {
            ""
        }
        val bowelButton = if (hasLooseToday) {
            WidgetButtonUiState(
                label = "💩 배변",
                subText = bowelSub,
                background = WidgetDrawableKey.BOWEL_LOOSE,
                labelColor = COLOR_BOWEL_LOOSE_LABEL,
                subColor = COLOR_BOWEL_LOOSE_SUB,
                chevronColor = COLOR_BOWEL_LOOSE_SUB,
                contentDescription = "배변 선택 팝업 열기, 최근 $bowelSub$bowelDescSuffix"
            )
        } else {
            WidgetButtonUiState(
                label = "💩 배변",
                subText = bowelSub,
                background = WidgetDrawableKey.BOWEL_STOOL,
                labelColor = COLOR_BOWEL_STOOL_LABEL,
                subColor = COLOR_BOWEL_STOOL_SUB,
                chevronColor = COLOR_BOWEL_STOOL_SUB,
                contentDescription = "배변 선택 팝업 열기, 최근 $bowelSub"
            )
        }

        // 6. Supplement button (one-tap)
        val supplementButton = if (summary.supplementDone) {
            val supTime = summary.lastSupplementTimeStr?.let { "${TimeUtils.toCompact24Hour(it)} 완료" } ?: "오늘 완료"
            WidgetButtonUiState(
                label = "✅ 영양제",
                subText = supTime,
                background = WidgetDrawableKey.SUP_DONE,
                labelColor = COLOR_SUP_DONE_LABEL,
                subColor = COLOR_SUP_DONE_SUB,
                contentDescription = "영양제 복용 완료, $supTime"
            )
        } else {
            WidgetButtonUiState(
                label = "🌿 영양제",
                subText = "미복용",
                background = WidgetDrawableKey.SUP_PENDING,
                labelColor = COLOR_SUP_PENDING_LABEL,
                subColor = COLOR_SUP_PENDING_SUB,
                contentDescription = "영양제 복용 즉시 기록하기, 현재 미복용"
            )
        }

        // 7. Condition button (quick picker)
        val condTag = summary.latestConditionTag
        val conditionButton = when {
            condTag.isNullOrBlank() -> WidgetButtonUiState(
                label = "😊 컨디션",
                subText = "선택하기",
                background = WidgetDrawableKey.CONDITION_IDLE,
                labelColor = COLOR_COND_IDLE_LABEL,
                subColor = COLOR_COND_IDLE_SUB,
                chevronColor = COLOR_COND_IDLE_SUB,
                contentDescription = "컨디션 선택 팝업 열기, 오늘 기록 없음"
            )
            condTag == "컨디션 좋음" -> {
                val condTime = summary.latestConditionTimeStr?.let { TimeUtils.toCompact24Hour(it) } ?: "오늘 기록"
                WidgetButtonUiState(
                    label = "😊 좋음",
                    subText = condTime,
                    background = WidgetDrawableKey.CONDITION_GOOD,
                    labelColor = COLOR_COND_GOOD_LABEL,
                    subColor = COLOR_COND_GOOD_SUB,
                    chevronColor = COLOR_COND_GOOD_SUB,
                    contentDescription = "컨디션 선택 팝업 열기, 최근 좋음 $condTime"
                )
            }
            else -> {
                val condIcon = summary.latestConditionIcon.orEmpty().ifBlank { "🩺" }
                val condTime = summary.latestConditionTimeStr?.let { TimeUtils.toCompact24Hour(it) } ?: "오늘 기록"
                WidgetButtonUiState(
                    label = "$condIcon $condTag",
                    subText = condTime,
                    background = WidgetDrawableKey.CONDITION_ALERT,
                    labelColor = COLOR_COND_ALERT_LABEL,
                    subColor = COLOR_COND_ALERT_SUB,
                    chevronColor = COLOR_COND_ALERT_SUB,
                    contentDescription = "컨디션 선택 팝업 열기, 최근 $condTag $condTime"
                )
            }
        }

        return WidgetUiState(
            headerBackground = headerBackground,
            statusMainText = statusMainText,
            showChronometer = showChronometer,
            summaryLine = CareSummaryCalculator.formatTodaySummaryLine(summary),
            sleepButton = sleepButton,
            mealButton = mealButton,
            intakeButton = intakeButton,
            bowelButton = bowelButton,
            supplementButton = supplementButton,
            conditionButton = conditionButton
        )
    }
}
