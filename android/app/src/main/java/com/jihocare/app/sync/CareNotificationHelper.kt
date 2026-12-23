package com.jihocare.app.sync

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.jihocare.app.R
import com.jihocare.app.data.CareBoardState
import com.jihocare.app.data.CarePrefs
import com.jihocare.app.data.CareSummaryCalculator
import com.jihocare.app.data.TimeUtils
import com.jihocare.app.ui.MainActivity
import com.jihocare.app.widget.UndoRegistry
import com.jihocare.app.widget.WidgetUndoNotificationHelper
import java.util.Calendar
import kotlin.math.abs

object CareNotificationHelper {

    const val CHANNEL_ALERTS = "jiho_care_alerts"
    const val CHANNEL_SYNC = "jiho_care_sync"
    const val CHANNEL_UNDO = WidgetUndoNotificationHelper.CHANNEL_UNDO
    // Notification ID ranges (non-overlapping):
    // 1001: ongoing sync, 1101..1102: smart reminders, 2000+ (excluding 5000..5999): family events,
    // 5000..5999: widget/voice 9-second Undo notifications (WidgetUndoNotificationHelper)
    const val NOTI_ID_SYNC = 1001
    const val NOTI_ID_REMINDER_SUPPLEMENT = 1101
    const val NOTI_ID_REMINDER_SLEEP = 1102
    private const val FRESH_EVENT_WINDOW_MS = 10 * 60_000L

    fun ensureChannels(context: Context) {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

        val alertChannel = NotificationChannel(
            CHANNEL_ALERTS,
            "지호 돌봄 가족 알림",
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = "가족이 수면·식사·등하원을 기록하거나 아이알리미가 자동 인식할 때 알림"
            enableVibration(true)
        }

        val syncChannel = NotificationChannel(
            CHANNEL_SYNC,
            "실시간 상태 동기화 유지",
            NotificationManager.IMPORTANCE_MIN
        ).apply {
            description = "홈 화면 위젯과 가족 알림을 실시간으로 유지하기 위한 무음 상태 표시"
            setShowBadge(false)
            enableVibration(false)
            setSound(null, null)
        }

        nm.createNotificationChannel(alertChannel)
        nm.createNotificationChannel(syncChannel)
        WidgetUndoNotificationHelper.ensureChannel(context)
    }

    fun buildSyncNotification(context: Context, state: CareBoardState): Notification {
        ensureChannels(context)
        val summary = CareSummaryCalculator.summarize(state)
        val statusLine = when {
            summary.isSleeping -> "🌙 수면 중 (${summary.sleepStartStr}~)"
            summary.isOuting -> {
                val memo = if (summary.outingMemo.isNotBlank()) " (${summary.outingMemo})" else ""
                "🚶‍♂️ 외출 중$memo"
            }
            summary.isAtDaycare -> "🏫 어린이집 등원 중 (${summary.latestDaycareTimeStr ?: ""})"
            summary.hasReturnedHomeToday -> "🏠 집 · 하원 완료 (${summary.latestDaycareTimeStr ?: ""})"
            else -> "🏠 집 · 오늘 기록 대기 중"
        }
        val supText = if (summary.supplementDone) "영양제 완료" else "영양제 미복용"
        val subLine = "${CareSummaryCalculator.formatTodaySummaryLine(summary)} · $supText"

        val openIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val pi = PendingIntent.getActivity(
            context,
            100,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        return NotificationCompat.Builder(context, CHANNEL_SYNC)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle("지호케어 · $statusLine")
            .setContentText(subLine)
            .setStyle(NotificationCompat.BigTextStyle().bigText(subLine))
            .setContentIntent(pi)
            .setOngoing(true)
            .setSilent(true)
            .setPriority(NotificationCompat.PRIORITY_MIN)
            .build()
    }

    fun updateSyncNotification(context: Context, state: CareBoardState? = null) {
        val appContext = context.applicationContext
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                appContext,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) return
        }
        val effectiveState = state ?: CarePrefs(appContext).loadEffectiveState()
        try {
            val updatedNoti = buildSyncNotification(appContext, effectiveState)
            NotificationManagerCompat.from(appContext).notify(NOTI_ID_SYNC, updatedNoti)
        } catch (_: SecurityException) {
            // Notification permission may not be granted yet
        }
    }

    fun maybeNotifyFamilyEvent(context: Context, state: CareBoardState) {
        val event = state.lastEvent ?: return
        if (event.id <= 0L) return

        val prefs = CarePrefs(context)
        val lastSeenId = prefs.lastNotifiedEventId

        // First launch: bookmark current latest event so old history doesn't fire a notification
        if (lastSeenId == 0L) {
            prefs.lastNotifiedEventId = event.id
            return
        }

        if (event.id <= lastSeenId) return
        prefs.lastNotifiedEventId = event.id

        if (!prefs.familyNotificationsEnabled) return

        // Ignore stale events older than 10 minutes
        val ageMs = abs(System.currentTimeMillis() - event.id)
        if (ageMs > FRESH_EVENT_WINDOW_MS) return

        // Notify if someone else recorded it, or if i-alimi auto-recorded it
        val isFromSelf = event.who.equals(prefs.myRole, ignoreCase = true)
        val isFromIalimi = event.who == "아이알리미"
        if (isFromSelf && !isFromIalimi) return

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) return
        }

        ensureChannels(context)
        val openIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val pi = PendingIntent.getActivity(
            context,
            200,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val notification = NotificationCompat.Builder(context, CHANNEL_ALERTS)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(event.title.ifBlank { "지호케어 업데이트" })
            .setContentText(event.body)
            .setContentIntent(pi)
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setDefaults(NotificationCompat.DEFAULT_ALL)
            .build()

        val rawId = (event.id % Int.MAX_VALUE).toInt().coerceAtLeast(2000)
        val undoEnd = UndoRegistry.NOTI_ID_BASE + UndoRegistry.NOTI_ID_SPAN - 1
        val notiId = if (rawId in UndoRegistry.NOTI_ID_BASE..undoEnd) {
            rawId + UndoRegistry.NOTI_ID_SPAN
        } else {
            rawId
        }
        NotificationManagerCompat.from(context).notify(notiId, notification)
    }

    fun maybeNotifySmartReminders(context: Context, state: CareBoardState) {
        val prefs = CarePrefs(context)
        if (!prefs.smartRemindersEnabled) return

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) return
        }

        val nowMs = System.currentTimeMillis()
        val cal = Calendar.getInstance().apply { timeInMillis = nowMs }
        val todayKey = TimeUtils.getTodayKey(nowMs)
        val hourOfDay = cal.get(Calendar.HOUR_OF_DAY)

        val decision = SmartReminderEvaluator.evaluate(
            state = state,
            nowMs = nowMs,
            todayKey = todayKey,
            hourOfDay = hourOfDay,
            lastSupplementReminderDateKey = prefs.lastSupplementReminderDateKey,
            lastSleepReminderStartTime = prefs.lastSleepReminderStartTime
        )

        if (!decision.sendSupplementReminder && !decision.sendSleepReminder) return

        ensureChannels(context)
        val openIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val nm = NotificationManagerCompat.from(context)

        if (decision.sendSupplementReminder) {
            val pi = PendingIntent.getActivity(
                context,
                301,
                openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            val notification = NotificationCompat.Builder(context, CHANNEL_ALERTS)
                .setSmallIcon(R.drawable.ic_notification)
                .setContentTitle("🌿 오늘 지호 영양제 확인")
                .setContentText("아직 오늘 유산균·영양제 기록이 없어요. 복용했다면 기록해 주세요.")
                .setContentIntent(pi)
                .setAutoCancel(true)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setDefaults(NotificationCompat.DEFAULT_ALL)
                .build()
            nm.notify(NOTI_ID_REMINDER_SUPPLEMENT, notification)
            prefs.lastSupplementReminderDateKey = todayKey
        }

        if (decision.sendSleepReminder) {
            val elapsedStr = TimeUtils.formatDuration(decision.sleepElapsedMs)
            val pi = PendingIntent.getActivity(
                context,
                302,
                openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            val notification = NotificationCompat.Builder(context, CHANNEL_ALERTS)
                .setSmallIcon(R.drawable.ic_notification)
                .setContentTitle("⏰ 수면 기록이 ${elapsedStr}째 진행 중이에요")
                .setContentText("지호가 이미 일어났다면 수면 끝 버튼을 눌러주세요.")
                .setContentIntent(pi)
                .setAutoCancel(true)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setDefaults(NotificationCompat.DEFAULT_ALL)
                .build()
            nm.notify(NOTI_ID_REMINDER_SLEEP, notification)
            state.sleepState.startTime?.let { prefs.lastSleepReminderStartTime = it }
        }
    }
}
