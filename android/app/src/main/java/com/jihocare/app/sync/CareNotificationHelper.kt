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
import kotlin.math.abs

object CareNotificationHelper {

    const val CHANNEL_ALERTS = "jiho_care_alerts"
    const val CHANNEL_SYNC = "jiho_care_sync"
    const val NOTI_ID_SYNC = 1001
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
        val subLine = "🍚 ${summary.mealCount}회 · 🍼 ${summary.milkCount}회 · 💤 ${TimeUtils.formatDurationCompact(summary.totalSleepMs)} · $supText"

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
            .setContentIntent(pi)
            .setOngoing(true)
            .setSilent(true)
            .setPriority(NotificationCompat.PRIORITY_MIN)
            .build()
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

        val notiId = (event.id % Int.MAX_VALUE).toInt().coerceAtLeast(2000)
        NotificationManagerCompat.from(context).notify(notiId, notification)
    }
}
