package com.jihocare.app.widget

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.jihocare.app.JihoCareApplication
import com.jihocare.app.R
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

object WidgetUndoNotificationHelper {

    private const val TAG = "WidgetUndoNotiHelper"
    private const val LEGACY_CHANNEL_UNDO = "jiho_care_undo"
    const val CHANNEL_UNDO = "jiho_care_undo_v2"
    const val UNDO_TIMEOUT_MS = UndoRegistry.UNDO_TIMEOUT_MS
    private const val UNDO_TIMEOUT_SECONDS = (UNDO_TIMEOUT_MS / 1_000L).toInt()
    private val GENTLE_HAPTIC_PATTERN = longArrayOf(0L, 25L)

    fun ensureChannel(context: Context) {
        val appContext = context.applicationContext
        val nm = appContext.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
        try {
            nm.deleteNotificationChannel(LEGACY_CHANNEL_UNDO)
        } catch (_: Exception) {
            // Ignore if legacy channel does not exist
        }
        val channel = NotificationChannel(
            CHANNEL_UNDO,
            "기록 되돌리기 팝업",
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = "위젯 또는 음성으로 기록한 직후 9초 안에 되돌릴 수 있는 상단 팝업 알림"
            setSound(null, null)
            enableVibration(true)
            vibrationPattern = GENTLE_HAPTIC_PATTERN
            setShowBadge(false)
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        }
        nm.createNotificationChannel(channel)
    }

    fun canPostUndoNotification(context: Context): Boolean {
        val appContext = context.applicationContext
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                appContext,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) return false
        }
        if (!NotificationManagerCompat.from(appContext).areNotificationsEnabled()) {
            return false
        }
        ensureChannel(appContext)
        val nm = appContext.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
            ?: return false
        val channel = nm.getNotificationChannel(CHANNEL_UNDO)
        if (channel != null && channel.importance == NotificationManager.IMPORTANCE_NONE) {
            return false
        }
        return true
    }

    fun buildUndoIntent(
        context: Context,
        undoToken: String,
        notificationId: Int
    ): Intent {
        val appContext = context.applicationContext
        return Intent(appContext, WidgetUndoReceiver::class.java).apply {
            action = WidgetUndoReceiver.ACTION_UNDO_RECORD
            data = Uri.parse("jihocare://undo/$undoToken")
            putExtra(WidgetUndoReceiver.EXTRA_UNDO_TOKEN, undoToken)
            putExtra(WidgetUndoReceiver.EXTRA_NOTIFICATION_ID, notificationId)
        }
    }

    fun buildUndoPendingIntent(
        context: Context,
        entry: UndoEntry
    ): PendingIntent {
        val appContext = context.applicationContext
        val undoIntent = buildUndoIntent(appContext, entry.undoToken, entry.notificationId)
        return PendingIntent.getBroadcast(
            appContext,
            entry.requestCode,
            undoIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    /**
     * Registers an UndoEntry in persistent storage, immediately shows the inline Undo bar
     * on the home widget for 9 seconds (even if system notifications are disabled), and
     * displays a 9-second heads-up notification when notification permissions allow.
     */
    fun showUndoNotification(
        context: Context,
        source: String,
        summary: String,
        targets: List<UndoTarget>,
        nowMs: Long = System.currentTimeMillis(),
        registerEvenIfBlocked: Boolean = true,
        detailText: String = ""
    ): UndoEntry? {
        if (targets.isEmpty()) return null
        val appContext = context.applicationContext
        return try {
            val canPost = canPostUndoNotification(appContext)
            if (!canPost && !registerEvenIfBlocked) {
                return null
            }

            val cleanSummary = summary.trim().ifBlank { "돌봄" }
            val entry = UndoRegistry(appContext).register(
                source = source,
                summary = cleanSummary,
                targets = targets,
                nowMs = nowMs,
                timeoutMs = UNDO_TIMEOUT_MS
            ) ?: return null

            // Show inline Undo bar on home-screen widgets right away and schedule auto-revert
            JihoWidgetProvider.updateAllWidgets(appContext)
            scheduleWidgetUndoExpiryRefresh(appContext, entry.expiresAtMs - nowMs)

            if (!canPost) {
                return entry
            }

            val undoPendingIntent = buildUndoPendingIntent(appContext, entry)
            val actionHint = if (source == UndoSource.VOICE_POPUP) {
                "잘못 기록됐다면 ${UNDO_TIMEOUT_SECONDS}초 안에 눌러서 되돌리기"
            } else {
                "잘못 눌렀다면 ${UNDO_TIMEOUT_SECONDS}초 안에 눌러서 되돌리기"
            }
            val cleanDetail = detailText.trim()
            val contentText = if (cleanDetail.isNotEmpty()) {
                "$cleanDetail · ${UNDO_TIMEOUT_SECONDS}초 안에 되돌리기"
            } else {
                actionHint
            }

            // Do NOT call setSilent(true): on Android, setSilent(true) suppresses heads-up pop-ups.
            // Both contentIntent and action button trigger the idempotent Undo receiver so
            // Samsung One UI "Brief pop-up" pills and "Detailed" banners both work with 1 tap.
            val builder = NotificationCompat.Builder(appContext, CHANNEL_UNDO)
                .setSmallIcon(R.drawable.ic_notification)
                .setContentTitle("✅ $cleanSummary 기록됨")
                .setContentText(contentText)
                .setContentIntent(undoPendingIntent)
                .setAutoCancel(true)
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setCategory(NotificationCompat.CATEGORY_MESSAGE)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setTimeoutAfter(UNDO_TIMEOUT_MS)
                .addAction(
                    NotificationCompat.Action.Builder(0, "↩️ 되돌리기", undoPendingIntent).build()
                )
            if (cleanDetail.isNotEmpty()) {
                builder.setStyle(NotificationCompat.BigTextStyle().bigText("$cleanDetail\n$actionHint"))
            }
            val notification = builder.build()

            NotificationManagerCompat.from(appContext).notify(entry.notificationId, notification)
            entry
        } catch (e: SecurityException) {
            Log.w(TAG, "Undo notification skipped due to missing permission", e)
            null
        } catch (e: Exception) {
            Log.w(TAG, "Undo notification skipped due to unexpected error", e)
            null
        }
    }

    private fun scheduleWidgetUndoExpiryRefresh(appContext: Context, remainingMs: Long) {
        val app = appContext as? JihoCareApplication ?: return
        val waitMs = remainingMs.coerceAtLeast(0L) + 200L
        app.appScope.launch {
            delay(waitMs)
            try {
                JihoWidgetProvider.updateAllWidgets(appContext)
            } catch (_: Exception) {
                // Ignore widget update failures during background expiry cleanup
            }
        }
    }

    fun cancelNotification(context: Context, notificationId: Int) {
        if (notificationId < 0) return
        try {
            NotificationManagerCompat.from(context.applicationContext).cancel(notificationId)
        } catch (_: Exception) {
            // Ignore cancellation failures
        }
    }
}
