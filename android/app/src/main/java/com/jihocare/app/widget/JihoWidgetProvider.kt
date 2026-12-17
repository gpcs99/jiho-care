package com.jihocare.app.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.os.SystemClock
import android.view.View
import android.widget.RemoteViews
import com.jihocare.app.R
import com.jihocare.app.data.CareBoardState
import com.jihocare.app.data.CarePrefs
import com.jihocare.app.data.CareSummaryCalculator
import com.jihocare.app.data.TimeUtils
import com.jihocare.app.sync.CareSyncService
import com.jihocare.app.sync.WidgetRefreshWorker
import com.jihocare.app.ui.ConditionPickerActivity
import com.jihocare.app.ui.MainActivity

class JihoWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        val cached = CarePrefs(context).loadCachedState()
        for (widgetId in appWidgetIds) {
            appWidgetManager.updateAppWidget(widgetId, buildRemoteViews(context, cached))
        }
        WidgetRefreshWorker.triggerOneTimeRefresh(context)
    }

    override fun onEnabled(context: Context) {
        super.onEnabled(context)
        WidgetRefreshWorker.schedulePeriodic(context)
        WidgetRefreshWorker.triggerOneTimeRefresh(context)
        CareSyncService.startSafely(context)
    }

    companion object {
        fun updateAllWidgets(context: Context, state: CareBoardState? = null) {
            val appContext = context.applicationContext
            val manager = AppWidgetManager.getInstance(appContext)
            val ids = manager.getAppWidgetIds(ComponentName(appContext, JihoWidgetProvider::class.java))
            if (ids.isEmpty()) return

            val effectiveState = state ?: CarePrefs(appContext).loadCachedState()
            val views = buildRemoteViews(appContext, effectiveState)
            for (id in ids) {
                manager.updateAppWidget(id, views)
            }
        }

        fun buildRemoteViews(context: Context, state: CareBoardState): RemoteViews {
            val views = RemoteViews(context.packageName, R.layout.widget_jiho_care)
            val summary = CareSummaryCalculator.summarize(state)

            // 1. Top Header Background + Main Status + Live Sleep Chronometer
            val headerBgRes: Int
            when {
                summary.isSleeping -> {
                    headerBgRes = R.drawable.bg_widget_header_sleep
                    views.setTextViewText(R.id.tvStatusMain, "🌙 수면")
                    val startMs = summary.sleepStartTime
                    if (startMs != null && startMs > 0L) {
                        val elapsedMs = (System.currentTimeMillis() - startMs).coerceAtLeast(0L)
                        val base = SystemClock.elapsedRealtime() - elapsedMs
                        views.setChronometer(R.id.chronometerSleep, base, "%s째", true)
                        views.setViewVisibility(R.id.chronometerSleep, View.VISIBLE)
                    } else {
                        views.setViewVisibility(R.id.chronometerSleep, View.GONE)
                    }
                }
                summary.isOuting -> {
                    headerBgRes = R.drawable.bg_widget_header_outing
                    val memo = if (summary.outingMemo.isNotBlank()) " (${summary.outingMemo})" else ""
                    val timeHint = summary.latestActionTimeStr?.let { " ${TimeUtils.toCompact24Hour(it)}~" } ?: ""
                    views.setTextViewText(R.id.tvStatusMain, "🚶 외출$memo$timeHint")
                    views.setChronometer(R.id.chronometerSleep, SystemClock.elapsedRealtime(), null, false)
                    views.setViewVisibility(R.id.chronometerSleep, View.GONE)
                }
                summary.isAtDaycare -> {
                    headerBgRes = R.drawable.bg_widget_header_daycare
                    val timeHint = summary.latestDaycareTimeStr?.let { " ${TimeUtils.toCompact24Hour(it)}~" } ?: ""
                    views.setTextViewText(R.id.tvStatusMain, "🏫 어린이집$timeHint")
                    views.setChronometer(R.id.chronometerSleep, SystemClock.elapsedRealtime(), null, false)
                    views.setViewVisibility(R.id.chronometerSleep, View.GONE)
                }
                summary.hasReturnedHomeToday -> {
                    headerBgRes = R.drawable.bg_widget_header_home
                    val timeHint = summary.latestDaycareTimeStr?.let { " ${TimeUtils.toCompact24Hour(it)}" } ?: ""
                    views.setTextViewText(R.id.tvStatusMain, "🏠 집 · 하원$timeHint")
                    views.setChronometer(R.id.chronometerSleep, SystemClock.elapsedRealtime(), null, false)
                    views.setViewVisibility(R.id.chronometerSleep, View.GONE)
                }
                else -> {
                    headerBgRes = R.drawable.bg_widget_header_home
                    views.setTextViewText(R.id.tvStatusMain, "🏠 집 · 기록 대기")
                    views.setChronometer(R.id.chronometerSleep, SystemClock.elapsedRealtime(), null, false)
                    views.setViewVisibility(R.id.chronometerSleep, View.GONE)
                }
            }
            views.setInt(R.id.widgetHeader, "setBackgroundResource", headerBgRes)

            // 2. Today Summary Bar (Full width)
            views.setTextViewText(
                R.id.tvTodaySummary,
                CareSummaryCalculator.formatTodaySummaryLine(summary)
            )

            // 3. Row 1 Left: Sleep / Wake Button (One-Tap Toggle)
            if (summary.isSleeping) {
                views.setInt(R.id.btnSleep, "setBackgroundResource", R.drawable.bg_btn_sleep_active)
                views.setTextViewText(R.id.tvSleepLabel, "☀️ 기상")
                views.setTextColor(R.id.tvSleepLabel, Color.WHITE)
                val startCompact = if (summary.sleepStartStr.isNotBlank()) {
                    "${TimeUtils.toCompact24Hour(summary.sleepStartStr)}~"
                } else {
                    "수면 중"
                }
                views.setTextViewText(R.id.tvSleepSub, startCompact)
                views.setTextColor(R.id.tvSleepSub, Color.parseColor("#EDE9FE"))
            } else {
                views.setInt(R.id.btnSleep, "setBackgroundResource", R.drawable.bg_btn_sleep_idle)
                views.setTextViewText(R.id.tvSleepLabel, "🌙 수면")
                views.setTextColor(R.id.tvSleepLabel, Color.parseColor("#4C1D95"))
                val wakeSub = summary.lastWakeStr?.let { "${TimeUtils.toCompact24Hour(it)} 기상" } ?: "시작하기"
                views.setTextViewText(R.id.tvSleepSub, wakeSub)
                views.setTextColor(R.id.tvSleepSub, Color.parseColor("#6D28D9"))
            }

            // 4. Row 1 Right: Meal Button (One-Tap)
            val mealSub = summary.lastMealTimeStr?.let { TimeUtils.toCompact24Hour(it) } ?: "기록 없음"
            views.setTextViewText(R.id.tvMealSub, mealSub)

            // 5. Row 2 Left: Snack · Milk · Medicine Button (Opens Quick Picker)
            val intakeSub = summary.latestIntakeLabel?.let { label ->
                val compactTime = summary.latestIntakeTimeStr?.let { TimeUtils.toCompact24Hour(it) }
                if (!compactTime.isNullOrBlank()) "$label $compactTime" else label
            } ?: "기록 없음"
            views.setTextViewText(R.id.tvSnackMilkMedSub, intakeSub)

            // 6. Row 2 Right: Bowel Button (Opens Quick Picker; highlights Rose when latest is 묽은변)
            val bowelSub = summary.latestBowelSubtype?.let { subtype ->
                val compactTime = summary.latestBowelTimeStr?.let { TimeUtils.toCompact24Hour(it) }
                if (!compactTime.isNullOrBlank()) "$subtype $compactTime" else subtype
            } ?: "기록 없음"
            views.setTextViewText(R.id.tvBowelSub, bowelSub)
            if (summary.latestBowelSubtype == "묽은변") {
                views.setInt(R.id.btnBowel, "setBackgroundResource", R.drawable.bg_btn_bowel_loose)
                views.setTextColor(R.id.tvBowelLabel, Color.parseColor("#9F1239"))
                views.setTextColor(R.id.tvBowelSub, Color.parseColor("#BE123C"))
            } else {
                views.setInt(R.id.btnBowel, "setBackgroundResource", R.drawable.bg_btn_bowel_stool)
                views.setTextColor(R.id.tvBowelLabel, Color.parseColor("#78350F"))
                views.setTextColor(R.id.tvBowelSub, Color.parseColor("#92400E"))
            }

            // 7. Row 3 Left: Supplement Button (Highlights pending, green check when done)
            if (summary.supplementDone) {
                views.setInt(R.id.btnSupplement, "setBackgroundResource", R.drawable.bg_btn_sup_done)
                views.setTextViewText(R.id.tvSupLabel, "✅ 영양제")
                views.setTextColor(R.id.tvSupLabel, Color.parseColor("#065F46"))
                val supTime = summary.lastSupplementTimeStr?.let { "${TimeUtils.toCompact24Hour(it)} 완료" } ?: "오늘 완료"
                views.setTextViewText(R.id.tvSupSub, supTime)
                views.setTextColor(R.id.tvSupSub, Color.parseColor("#047857"))
            } else {
                views.setInt(R.id.btnSupplement, "setBackgroundResource", R.drawable.bg_btn_sup_pending)
                views.setTextViewText(R.id.tvSupLabel, "🌿 영양제")
                views.setTextColor(R.id.tvSupLabel, Color.parseColor("#9A3412"))
                views.setTextViewText(R.id.tvSupSub, "미복용")
                views.setTextColor(R.id.tvSupSub, Color.parseColor("#C2410C"))
            }

            // 8. Row 3 Right: Condition Button (Opens Quick Picker)
            val condTag = summary.latestConditionTag
            when {
                condTag.isNullOrBlank() -> {
                    views.setInt(R.id.btnCondition, "setBackgroundResource", R.drawable.bg_btn_condition_idle)
                    views.setTextViewText(R.id.tvConditionLabel, "😊 컨디션")
                    views.setTextColor(R.id.tvConditionLabel, Color.parseColor("#334155"))
                    views.setTextViewText(R.id.tvConditionSub, "선택하기")
                    views.setTextColor(R.id.tvConditionSub, Color.parseColor("#64748B"))
                }
                condTag == "컨디션 좋음" -> {
                    views.setInt(R.id.btnCondition, "setBackgroundResource", R.drawable.bg_btn_condition_good)
                    views.setTextViewText(R.id.tvConditionLabel, "😊 좋음")
                    views.setTextColor(R.id.tvConditionLabel, Color.parseColor("#065F46"))
                    val condTime = summary.latestConditionTimeStr?.let { TimeUtils.toCompact24Hour(it) } ?: "오늘 기록"
                    views.setTextViewText(R.id.tvConditionSub, condTime)
                    views.setTextColor(R.id.tvConditionSub, Color.parseColor("#047857"))
                }
                else -> {
                    val condIcon = summary.latestConditionIcon.orEmpty().ifBlank { "🩺" }
                    views.setInt(R.id.btnCondition, "setBackgroundResource", R.drawable.bg_btn_condition_alert)
                    views.setTextViewText(R.id.tvConditionLabel, "$condIcon $condTag")
                    views.setTextColor(R.id.tvConditionLabel, Color.parseColor("#9F1239"))
                    val condTime = summary.latestConditionTimeStr?.let { TimeUtils.toCompact24Hour(it) } ?: "오늘 기록"
                    views.setTextViewText(R.id.tvConditionSub, condTime)
                    views.setTextColor(R.id.tvConditionSub, Color.parseColor("#BE123C"))
                }
            }

            // 9. Click PendingIntents
            val openAppIntent = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            }
            val openAppPi = PendingIntent.getActivity(
                context,
                10,
                openAppIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            views.setOnClickPendingIntent(R.id.widgetHeader, openAppPi)

            views.setOnClickPendingIntent(
                R.id.btnRefresh,
                actionPendingIntent(context, WidgetActionReceiver.ACTION_REFRESH, 11)
            )
            views.setOnClickPendingIntent(
                R.id.btnSleep,
                actionPendingIntent(context, WidgetActionReceiver.ACTION_TOGGLE_SLEEP, 12)
            )
            views.setOnClickPendingIntent(
                R.id.btnMeal,
                actionPendingIntent(context, WidgetActionReceiver.ACTION_RECORD_MEAL, 13)
            )
            views.setOnClickPendingIntent(
                R.id.btnSupplement,
                actionPendingIntent(context, WidgetActionReceiver.ACTION_RECORD_SUPPLEMENT, 16)
            )

            // Quick Picker PendingIntents (distinct requestCode + action per mode)
            views.setOnClickPendingIntent(
                R.id.btnCondition,
                pickerPendingIntent(context, ConditionPickerActivity.MODE_CONDITION, 20)
            )
            views.setOnClickPendingIntent(
                R.id.btnSnackMilkMed,
                pickerPendingIntent(context, ConditionPickerActivity.MODE_INTAKE, 21)
            )
            views.setOnClickPendingIntent(
                R.id.btnBowel,
                pickerPendingIntent(context, ConditionPickerActivity.MODE_BOWEL, 22)
            )

            return views
        }

        private fun actionPendingIntent(context: Context, action: String, reqCode: Int): PendingIntent {
            val intent = Intent(context, WidgetActionReceiver::class.java).apply {
                this.action = action
            }
            return PendingIntent.getBroadcast(
                context,
                reqCode,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
        }

        private fun pickerPendingIntent(context: Context, mode: String, reqCode: Int): PendingIntent {
            val intent = Intent(context, ConditionPickerActivity::class.java).apply {
                action = "${ConditionPickerActivity.ACTION_OPEN_PICKER}.$mode"
                putExtra(ConditionPickerActivity.EXTRA_PICKER_MODE, mode)
                flags = Intent.FLAG_ACTIVITY_NEW_TASK
            }
            return PendingIntent.getActivity(
                context,
                reqCode,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
        }
    }
}
