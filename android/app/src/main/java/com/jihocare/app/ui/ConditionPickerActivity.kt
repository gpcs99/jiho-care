package com.jihocare.app.ui

import android.os.Bundle
import android.util.Log
import android.view.View
import android.widget.Button
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import com.jihocare.app.R
import com.jihocare.app.data.CarePrefs
import com.jihocare.app.data.FirestoreRepository
import com.jihocare.app.sync.CareNotificationHelper
import com.jihocare.app.widget.JihoWidgetProvider
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class ConditionPickerActivity : AppCompatActivity() {

    private val ioScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private lateinit var optionButtons: List<Button>
    private lateinit var btnClose: Button
    private var isSubmitting = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_condition_picker)

        val backdrop = findViewById<View>(R.id.pickerBackdrop)
        val card = findViewById<View>(R.id.pickerCard)
        val btnRunnyNose = findViewById<Button>(R.id.btnCondRunnyNose)
        val btnCough = findViewById<Button>(R.id.btnCondCough)
        val btnFussy = findViewById<Button>(R.id.btnCondFussy)
        val btnVomit = findViewById<Button>(R.id.btnCondVomit)
        val btnGood = findViewById<Button>(R.id.btnCondGood)
        btnClose = findViewById(R.id.btnCondClose)

        optionButtons = listOf(btnRunnyNose, btnCough, btnFussy, btnVomit, btnGood)

        backdrop.setOnClickListener {
            if (!isSubmitting) finishAndRemoveTask()
        }
        card.setOnClickListener {
            // Prevent clicks inside the card from dismissing via backdrop
        }
        btnClose.setOnClickListener {
            if (!isSubmitting) finishAndRemoveTask()
        }

        btnRunnyNose.setOnClickListener { submitCondition("콧물", "🤧") }
        btnCough.setOnClickListener { submitCondition("기침", "😷") }
        btnFussy.setOnClickListener { submitCondition("보챔", "🤒") }
        btnVomit.setOnClickListener { submitCondition("구토", "🤢") }
        btnGood.setOnClickListener { submitCondition("컨디션 좋음", "😊") }
    }

    private fun submitCondition(tag: String, icon: String) {
        if (isSubmitting) return
        isSubmitting = true
        setControlsEnabled(false)

        val appContext = applicationContext
        val role = CarePrefs(appContext).myRole

        ioScope.launch {
            try {
                val res = FirestoreRepository.recordCondition(appContext, tag, icon, role)
                JihoWidgetProvider.updateAllWidgets(appContext, res.updatedState)
                CareNotificationHelper.updateSyncNotification(appContext, res.updatedState)

                withContext(Dispatchers.Main) {
                    Toast.makeText(appContext, res.toastMessage, Toast.LENGTH_SHORT).show()
                    if (!isFinishing && !isDestroyed) {
                        finishAndRemoveTask()
                    }
                }
            } catch (e: Exception) {
                Log.e(TAG, "Failed to record condition: $tag", e)
                withContext(Dispatchers.Main) {
                    Toast.makeText(appContext, "기록 저장 실패 (네트워크 확인)", Toast.LENGTH_SHORT).show()
                    if (!isFinishing && !isDestroyed) {
                        isSubmitting = false
                        setControlsEnabled(true)
                    }
                }
            }
        }
    }

    private fun setControlsEnabled(enabled: Boolean) {
        optionButtons.forEach { btn ->
            btn.isEnabled = enabled
            btn.alpha = if (enabled) 1.0f else 0.5f
        }
        btnClose.isEnabled = enabled
    }

    companion object {
        private const val TAG = "ConditionPickerActivity"
    }
}
