package com.jihocare.app.widget

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import android.widget.Toast
import com.jihocare.app.data.CarePrefs
import com.jihocare.app.data.FirestoreRepository
import com.jihocare.app.sync.CareNotificationHelper
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class WidgetActionReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent?) {
        val action = intent?.action ?: return
        val appContext = context.applicationContext
        val prefs = CarePrefs(appContext)

        if (action != ACTION_REFRESH && prefs.isWidgetActionDebounced(action)) {
            Toast.makeText(appContext, "방금 기록되었어요", Toast.LENGTH_SHORT).show()
            return
        }

        val pendingResult = goAsync()
        CoroutineScope(Dispatchers.IO).launch {
            try {
                val role = prefs.myRole
                val toastMsg = when (action) {
                    ACTION_REFRESH -> {
                        val state = FirestoreRepository.fetchBoardState(appContext)
                        prefs.saveCachedState(state)
                        JihoWidgetProvider.updateAllWidgets(appContext, state)
                        CareNotificationHelper.updateSyncNotification(appContext, state)
                        "지호케어 상태 새로고침 완료"
                    }
                    ACTION_TOGGLE_SLEEP -> {
                        val res = FirestoreRepository.toggleSleep(appContext, role)
                        JihoWidgetProvider.updateAllWidgets(appContext, res.updatedState)
                        CareNotificationHelper.updateSyncNotification(appContext, res.updatedState)
                        res.toastMessage
                    }
                    ACTION_RECORD_MEAL -> {
                        val res = FirestoreRepository.recordMeal(appContext, "식사", "🍚", role)
                        JihoWidgetProvider.updateAllWidgets(appContext, res.updatedState)
                        CareNotificationHelper.updateSyncNotification(appContext, res.updatedState)
                        res.toastMessage
                    }
                    ACTION_RECORD_SNACK -> {
                        val res = FirestoreRepository.recordMeal(appContext, "간식·기타", "🍪", role)
                        JihoWidgetProvider.updateAllWidgets(appContext, res.updatedState)
                        CareNotificationHelper.updateSyncNotification(appContext, res.updatedState)
                        res.toastMessage
                    }
                    ACTION_RECORD_MILK -> {
                        val res = FirestoreRepository.recordMeal(appContext, "우유", "🍼", role)
                        JihoWidgetProvider.updateAllWidgets(appContext, res.updatedState)
                        CareNotificationHelper.updateSyncNotification(appContext, res.updatedState)
                        res.toastMessage
                    }
                    ACTION_RECORD_SUPPLEMENT -> {
                        val res = FirestoreRepository.recordMeal(appContext, "영양제", "🌿", role)
                        JihoWidgetProvider.updateAllWidgets(appContext, res.updatedState)
                        CareNotificationHelper.updateSyncNotification(appContext, res.updatedState)
                        res.toastMessage
                    }
                    ACTION_RECORD_BOWEL_STOOL -> {
                        val res = FirestoreRepository.recordBowel(appContext, "대변", "💩", role)
                        JihoWidgetProvider.updateAllWidgets(appContext, res.updatedState)
                        CareNotificationHelper.updateSyncNotification(appContext, res.updatedState)
                        res.toastMessage
                    }
                    ACTION_RECORD_BOWEL_URINE -> {
                        val res = FirestoreRepository.recordBowel(appContext, "소변", "💧", role)
                        JihoWidgetProvider.updateAllWidgets(appContext, res.updatedState)
                        CareNotificationHelper.updateSyncNotification(appContext, res.updatedState)
                        res.toastMessage
                    }
                    ACTION_RECORD_BOWEL_LOOSE -> {
                        val res = FirestoreRepository.recordBowel(appContext, "묽은변", "⚠️", role)
                        JihoWidgetProvider.updateAllWidgets(appContext, res.updatedState)
                        CareNotificationHelper.updateSyncNotification(appContext, res.updatedState)
                        res.toastMessage
                    }
                    else -> null
                }

                if (toastMsg != null) {
                    withContext(Dispatchers.Main) {
                        Toast.makeText(appContext, toastMsg, Toast.LENGTH_SHORT).show()
                    }
                }
            } catch (e: Exception) {
                Log.e(TAG, "Widget action failed: $action", e)
                withContext(Dispatchers.Main) {
                    Toast.makeText(appContext, "기록 저장 실패 (네트워크 확인)", Toast.LENGTH_SHORT).show()
                }
            } finally {
                pendingResult.finish()
            }
        }
    }

    companion object {
        private const val TAG = "WidgetActionReceiver"
        const val ACTION_REFRESH = "com.jihocare.app.widget.ACTION_REFRESH"
        const val ACTION_TOGGLE_SLEEP = "com.jihocare.app.widget.ACTION_TOGGLE_SLEEP"
        const val ACTION_RECORD_MEAL = "com.jihocare.app.widget.ACTION_RECORD_MEAL"
        const val ACTION_RECORD_SUPPLEMENT = "com.jihocare.app.widget.ACTION_RECORD_SUPPLEMENT"
        // Legacy 5x5 direct widget actions kept for backward compatibility during in-place APK upgrades
        const val ACTION_RECORD_SNACK = "com.jihocare.app.widget.ACTION_RECORD_SNACK"
        const val ACTION_RECORD_MILK = "com.jihocare.app.widget.ACTION_RECORD_MILK"
        const val ACTION_RECORD_BOWEL_STOOL = "com.jihocare.app.widget.ACTION_RECORD_BOWEL_STOOL"
        const val ACTION_RECORD_BOWEL_URINE = "com.jihocare.app.widget.ACTION_RECORD_BOWEL_URINE"
        const val ACTION_RECORD_BOWEL_LOOSE = "com.jihocare.app.widget.ACTION_RECORD_BOWEL_LOOSE"
    }
}
