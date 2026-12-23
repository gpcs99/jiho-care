package com.jihocare.app.widget

import android.Manifest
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
import com.jihocare.app.R

object WidgetUndoNotificationHelper {

    private const val TAG = "WidgetUndoNotiHelper"
    const val CHANNEL_UNDO = "jiho_care_undo"
    const val UNDO_TIMEOUT_MS = UndoRegistry.UNDO_TIMEOUT_MS
    private const val UNDO_TIMEOUT_SECONDS = (UNDO_TIMEOUT_MS / 1_000L).toInt()

    fun ensureChannel(context: Context) {
        val appContext = context.applicationContext
        val nm = appContext.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
        val channel = NotificationChannel(
            CHANNEL_UNDO,
            "기록 되돌리기 안내",
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = "위젯 또는 음성으로 기록한 직후 9초 안에 되돌릴 수 있는 무음 알림"
            setSound(null, null)
            enableVibration(false)
            setShowBadge(false)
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

    /**
     * Registers an UndoEntry in persistent storage and displays a silent 9-second
     * heads-up notification with a "되돌리기" action.
     *
     * Safely skips without throwing if notification permissions or channel are disabled,
     * so record-saving flows are never disrupted.
     */
    fun showUndoNotification(
        context: Context,
        source: String,
        summary: String,
        targets: List<UndoTarget>,
        nowMs: Long = System.currentTimeMillis()
    ): UndoEntry? {
        if (targets.isEmpty()) return null
        val appContext = context.applicationContext
        return try {
            if (!canPostUndoNotification(appContext)) {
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

            val undoIntent = Intent(appContext, WidgetUndoReceiver::class.java).apply {
                action = WidgetUndoReceiver.ACTION_UNDO_RECORD
                data = Uri.parse("jihocare://undo/${entry.undoToken}")
                putExtra(WidgetUndoReceiver.EXTRA_UNDO_TOKEN, entry.undoToken)
                putExtra(WidgetUndoReceiver.EXTRA_NOTIFICATION_ID, entry.notificationId)
            }
            val undoPendingIntent = PendingIntent.getBroadcast(
                appContext,
                entry.requestCode,
                undoIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )

            val notification = NotificationCompat.Builder(appContext, CHANNEL_UNDO)
                .setSmallIcon(R.drawable.ic_notification)
                .setContentTitle("✅ $cleanSummary 기록됨")
                .setContentText("잘못 눌렀다면 ${UNDO_TIMEOUT_SECONDS}초 안에 되돌릴 수 있어요")
                .setSilent(true)
                .setAutoCancel(true)
                .setOnlyAlertOnce(true)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_STATUS)
                .setTimeoutAfter(UNDO_TIMEOUT_MS)
                .addAction(
                    NotificationCompat.Action.Builder(0, "되돌리기", undoPendingIntent).build()
                )
                .build()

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

    fun cancelNotification(context: Context, notificationId: Int) {
        if (notificationId < 0) return
        try {
            NotificationManagerCompat.from(context.applicationContext).cancel(notificationId)
        } catch (_: Exception) {
            // Ignore cancellation failures
        }
    }
}
