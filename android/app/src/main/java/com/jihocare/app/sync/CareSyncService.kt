package com.jihocare.app.sync

import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.util.Log
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import com.google.firebase.firestore.ListenerRegistration
import com.jihocare.app.data.CarePrefs
import com.jihocare.app.data.FirestoreRepository
import com.jihocare.app.widget.JihoWidgetProvider

class CareSyncService : Service() {

    private var listenerRegistration: ListenerRegistration? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val prefs = CarePrefs(this)
        val initialState = prefs.loadCachedState()
        val notification = CareNotificationHelper.buildSyncNotification(this, initialState)

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ServiceCompat.startForeground(
                    this,
                    CareNotificationHelper.NOTI_ID_SYNC,
                    notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
                )
            } else {
                startForeground(CareNotificationHelper.NOTI_ID_SYNC, notification)
            }
        } catch (e: Exception) {
            Log.e(TAG, "Unable to enter foreground mode", e)
            stopSelf()
            return START_NOT_STICKY
        }

        if (listenerRegistration == null) {
            listenerRegistration = FirestoreRepository.listenBoardState(
                context = applicationContext,
                onUpdate = { boardState ->
                    prefs.saveCachedState(boardState)
                    JihoWidgetProvider.updateAllWidgets(applicationContext, boardState)
                    CareNotificationHelper.maybeNotifyFamilyEvent(applicationContext, boardState)
                    CareNotificationHelper.maybeNotifySmartReminders(applicationContext, boardState)
                    try {
                        val updatedNoti = CareNotificationHelper.buildSyncNotification(applicationContext, boardState)
                        NotificationManagerCompat.from(applicationContext)
                            .notify(CareNotificationHelper.NOTI_ID_SYNC, updatedNoti)
                    } catch (_: SecurityException) {
                        // Notification permission may not be granted yet
                    }
                },
                onError = { e ->
                    Log.e(TAG, "Firestore snapshot listener error", e)
                }
            )
        }

        return START_STICKY
    }

    override fun onTimeout(startId: Int, fgsType: Int) {
        Log.i(TAG, "Foreground dataSync timeout reached; handing off to WorkManager")
        WidgetRefreshWorker.schedulePeriodic(applicationContext)
        stopSelf()
    }

    override fun onDestroy() {
        listenerRegistration?.remove()
        listenerRegistration = null
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    companion object {
        private const val TAG = "CareSyncService"

        fun startSafely(context: Context) {
            try {
                val intent = Intent(context.applicationContext, CareSyncService::class.java)
                ContextCompat.startForegroundService(context.applicationContext, intent)
            } catch (e: Exception) {
                Log.w(TAG, "Deferred CareSyncService start (background restriction): ${e.message}")
            }
        }
    }
}
