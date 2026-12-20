package com.jihocare.app.ialimi

import android.app.Notification
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import android.util.Log
import com.jihocare.app.data.CarePrefs
import com.jihocare.app.data.FirestoreRepository
import com.jihocare.app.sync.CareNotificationHelper
import com.jihocare.app.widget.JihoWidgetProvider
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

class IalimiNotificationListener : NotificationListenerService() {

    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        if (sbn == null) return
        // Never react to our own app's notifications (prevents infinite loops)
        if (sbn.packageName == packageName) return

        val prefs = CarePrefs(this)
        if (!prefs.ialimiEnabled) return

        val extras = sbn.notification?.extras ?: return
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty()
        val text = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString().orEmpty()
        val bigText = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString().orEmpty()
        val combined = listOf(title, text, bigText)
            .filter { it.isNotBlank() }
            .distinct()
            .joinToString(" ")

        val parsed = IalimiNotificationParser.parse(combined, prefs.childName) ?: return
        Log.i(TAG, "Detected i-alimi notification from ${sbn.packageName}: $parsed")

        serviceScope.launch {
            try {
                val result = FirestoreRepository.recordIalimiDaycare(
                    context = applicationContext,
                    parsedTimeStr = parsed.parsedTimeStr,
                    eventKey = parsed.eventKey,
                    explicitType = parsed.explicitType
                )
                Log.i(TAG, "I-alimi record result: success=${result.success}, msg=${result.toastMessage}")
                result.updatedState?.let { updated ->
                    val effective = CarePrefs(applicationContext).loadEffectiveState()
                    JihoWidgetProvider.updateAllWidgets(applicationContext, effective)
                    CareNotificationHelper.maybeNotifyFamilyEvent(applicationContext, updated)
                }
            } catch (e: Exception) {
                Log.e(TAG, "Failed to update Firestore from i-alimi notification", e)
            }
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        serviceScope.cancel()
    }

    companion object {
        private const val TAG = "IalimiListener"
    }
}
