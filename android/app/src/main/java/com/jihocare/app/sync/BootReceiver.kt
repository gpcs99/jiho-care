package com.jihocare.app.sync

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.jihocare.app.data.CarePrefs
import com.jihocare.app.widget.JihoWidgetProvider

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val action = intent?.action ?: return
        if (action == Intent.ACTION_BOOT_COMPLETED || action == Intent.ACTION_MY_PACKAGE_REPLACED) {
            val prefs = CarePrefs(context)
            if (prefs.hasPendingWrites()) {
                PendingWriteSyncWorker.enqueue(context)
            }
            WidgetRefreshWorker.schedulePeriodic(context)
            WidgetRefreshWorker.triggerOneTimeRefresh(context)
            JihoWidgetProvider.updateAllWidgets(context, prefs.loadEffectiveState())
            CareSyncService.startSafely(context)
        }
    }
}
