package com.jihocare.app.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.SystemClock
import android.view.View
import android.widget.RemoteViews
import com.jihocare.app.R
import com.jihocare.app.data.CareBoardState
import com.jihocare.app.data.CarePrefs
import com.jihocare.app.data.CareSummaryCalculator
import com.jihocare.app.sync.CareSyncService
import com.jihocare.app.sync.WidgetRefreshWorker
import com.jihocare.app.ui.ConditionPickerActivity
import com.jihocare.app.ui.MainActivity
import com.jihocare.app.ui.VoiceCaptureActivity

class JihoWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        val effective = CarePrefs(context).loadEffectiveState()
        for (widgetId in appWidgetIds) {
            appWidgetManager.updateAppWidget(widgetId, buildRemoteViews(context, effective))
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

            val effectiveState = state ?: CarePrefs(appContext).loadEffectiveState()
            val views = buildRemoteViews(appContext, effectiveState)
            for (id in ids) {
                manager.updateAppWidget(id, views)
            }
        }

        fun buildRemoteViews(context: Context, state: CareBoardState): RemoteViews {
            val views = RemoteViews(context.packageName, R.layout.widget_jiho_care)
            val summary = CareSummaryCalculator.summarize(state)
            val ui = WidgetUiStateMapper.map(summary)

            // 1. Top Header Background + Main Status + Live Sleep Chronometer
            views.setInt(R.id.widgetHeader, "setBackgroundResource", resolveDrawable(ui.headerBackground))
            views.setTextViewText(R.id.tvStatusMain, ui.statusMainText)
            if (ui.showChronometer) {
                val startMs = summary.sleepStartTime ?: System.currentTimeMillis()
                val elapsedMs = (System.currentTimeMillis() - startMs).coerceAtLeast(0L)
                val base = SystemClock.elapsedRealtime() - elapsedMs
                views.setChronometer(R.id.chronometerSleep, base, "%s째", true)
                views.setViewVisibility(R.id.chronometerSleep, View.VISIBLE)
            } else {
                views.setChronometer(R.id.chronometerSleep, SystemClock.elapsedRealtime(), null, false)
                views.setViewVisibility(R.id.chronometerSleep, View.GONE)
            }

            // 2. Today Summary Bar / Temporary 9-second Inline Undo Bar
            views.setTextViewText(R.id.tvTodaySummary, ui.summaryLine)
            val activeUndo = try {
                UndoRegistry(context).latestActivePending()
            } catch (_: Exception) {
                null
            }
            if (activeUndo != null) {
                val undoLabel = "↩️ ${activeUndo.summary} 기록됨 · 되돌리기"
                views.setViewVisibility(R.id.tvTodaySummary, View.GONE)
                views.setViewVisibility(R.id.btnWidgetUndoBar, View.VISIBLE)
                views.setTextViewText(R.id.btnWidgetUndoBar, undoLabel)
                views.setContentDescription(R.id.btnWidgetUndoBar, "${activeUndo.summary} 기록 되돌리기")
                views.setOnClickPendingIntent(
                    R.id.btnWidgetUndoBar,
                    WidgetUndoNotificationHelper.buildUndoPendingIntent(context, activeUndo)
                )
            } else {
                views.setViewVisibility(R.id.tvTodaySummary, View.VISIBLE)
                views.setViewVisibility(R.id.btnWidgetUndoBar, View.GONE)
            }

            // 3. Row 1 Left: Sleep / Wake Button (One-Tap Toggle)
            ui.sleepButton.background?.let {
                views.setInt(R.id.btnSleep, "setBackgroundResource", resolveDrawable(it))
            }
            views.setTextViewText(R.id.tvSleepLabel, ui.sleepButton.label)
            ui.sleepButton.labelColor?.let { views.setTextColor(R.id.tvSleepLabel, it) }
            views.setTextViewText(R.id.tvSleepSub, ui.sleepButton.subText)
            ui.sleepButton.subColor?.let { views.setTextColor(R.id.tvSleepSub, it) }
            views.setContentDescription(R.id.btnSleep, ui.sleepButton.contentDescription)

            // 4. Row 1 Right: Meal Button (One-Tap)
            views.setTextViewText(R.id.tvMealLabel, ui.mealButton.label)
            views.setTextViewText(R.id.tvMealSub, ui.mealButton.subText)
            views.setContentDescription(R.id.btnMeal, ui.mealButton.contentDescription)

            // 5. Row 2 Left: Snack · Milk · Medicine Button (Opens Quick Picker)
            views.setTextViewText(R.id.tvSnackMilkMedLabel, ui.intakeButton.label)
            views.setTextViewText(R.id.tvSnackMilkMedSub, ui.intakeButton.subText)
            ui.intakeButton.chevronColor?.let { views.setTextColor(R.id.tvSnackMilkMedChevron, it) }
            views.setContentDescription(R.id.btnSnackMilkMed, ui.intakeButton.contentDescription)

            // 6. Row 2 Right: Bowel Button (Opens Quick Picker; persists Rose warning when looseStoolCount > 0)
            ui.bowelButton.background?.let {
                views.setInt(R.id.btnBowel, "setBackgroundResource", resolveDrawable(it))
            }
            views.setTextViewText(R.id.tvBowelLabel, ui.bowelButton.label)
            ui.bowelButton.labelColor?.let { views.setTextColor(R.id.tvBowelLabel, it) }
            views.setTextViewText(R.id.tvBowelSub, ui.bowelButton.subText)
            ui.bowelButton.subColor?.let { views.setTextColor(R.id.tvBowelSub, it) }
            ui.bowelButton.chevronColor?.let { views.setTextColor(R.id.tvBowelChevron, it) }
            views.setContentDescription(R.id.btnBowel, ui.bowelButton.contentDescription)

            // 7. Row 3 Left: Supplement Button (One-Tap)
            ui.supplementButton.background?.let {
                views.setInt(R.id.btnSupplement, "setBackgroundResource", resolveDrawable(it))
            }
            views.setTextViewText(R.id.tvSupLabel, ui.supplementButton.label)
            ui.supplementButton.labelColor?.let { views.setTextColor(R.id.tvSupLabel, it) }
            views.setTextViewText(R.id.tvSupSub, ui.supplementButton.subText)
            ui.supplementButton.subColor?.let { views.setTextColor(R.id.tvSupSub, it) }
            views.setContentDescription(R.id.btnSupplement, ui.supplementButton.contentDescription)

            // 8. Row 3 Right: Condition Button (Opens Quick Picker)
            ui.conditionButton.background?.let {
                views.setInt(R.id.btnCondition, "setBackgroundResource", resolveDrawable(it))
            }
            views.setTextViewText(R.id.tvConditionLabel, ui.conditionButton.label)
            ui.conditionButton.labelColor?.let { views.setTextColor(R.id.tvConditionLabel, it) }
            views.setTextViewText(R.id.tvConditionSub, ui.conditionButton.subText)
            ui.conditionButton.subColor?.let { views.setTextColor(R.id.tvConditionSub, it) }
            ui.conditionButton.chevronColor?.let { views.setTextColor(R.id.tvConditionChevron, it) }
            views.setContentDescription(R.id.btnCondition, ui.conditionButton.contentDescription)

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
                R.id.btnVoice,
                voiceCapturePendingIntent(context, 23)
            )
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

        private fun resolveDrawable(key: WidgetDrawableKey): Int = when (key) {
            WidgetDrawableKey.HEADER_SLEEP -> R.drawable.bg_widget_header_sleep
            WidgetDrawableKey.HEADER_OUTING -> R.drawable.bg_widget_header_outing
            WidgetDrawableKey.HEADER_DAYCARE -> R.drawable.bg_widget_header_daycare
            WidgetDrawableKey.HEADER_HOME -> R.drawable.bg_widget_header_home
            WidgetDrawableKey.SLEEP_ACTIVE -> R.drawable.bg_btn_sleep_active
            WidgetDrawableKey.SLEEP_IDLE -> R.drawable.bg_btn_sleep_idle
            WidgetDrawableKey.BOWEL_LOOSE -> R.drawable.bg_btn_bowel_loose
            WidgetDrawableKey.BOWEL_STOOL -> R.drawable.bg_btn_bowel_stool
            WidgetDrawableKey.SUP_DONE -> R.drawable.bg_btn_sup_done
            WidgetDrawableKey.SUP_PENDING -> R.drawable.bg_btn_sup_pending
            WidgetDrawableKey.CONDITION_IDLE -> R.drawable.bg_btn_condition_idle
            WidgetDrawableKey.CONDITION_GOOD -> R.drawable.bg_btn_condition_good
            WidgetDrawableKey.CONDITION_ALERT -> R.drawable.bg_btn_condition_alert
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

        private fun voiceCapturePendingIntent(context: Context, reqCode: Int): PendingIntent {
            val intent = Intent(context, VoiceCaptureActivity::class.java).apply {
                action = VoiceCaptureActivity.ACTION_OPEN_VOICE_CAPTURE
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
