package com.jihocare.app.ui

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.util.Log
import android.view.View
import android.widget.Button
import android.widget.TextView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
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

/**
 * Transparent quick picker dialog launched from the 5x4 home-screen widget.
 * Supports three modes via [EXTRA_PICKER_MODE]:
 * - [MODE_INTAKE]: Snack · Milk · Medicine
 * - [MODE_BOWEL]: Stool · Urine · Loose Stool
 * - [MODE_CONDITION]: Condition symptoms & Good (default)
 */
class ConditionPickerActivity : AppCompatActivity() {

    private val ioScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    private lateinit var tvPickerTitle: TextView
    private lateinit var groupIntake: View
    private lateinit var groupBowel: View
    private lateinit var groupCondition: View
    private lateinit var intakeButtons: List<Button>
    private lateinit var bowelButtons: List<Button>
    private lateinit var conditionButtons: List<Button>
    private lateinit var activeOptionButtons: List<Button>
    private lateinit var btnClose: Button
    private var isSubmitting = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_condition_picker)

        val backdrop = findViewById<View>(R.id.pickerBackdrop)
        val card = findViewById<View>(R.id.pickerCard)
        tvPickerTitle = findViewById(R.id.tvPickerTitle)
        groupIntake = findViewById(R.id.groupIntake)
        groupBowel = findViewById(R.id.groupBowel)
        groupCondition = findViewById(R.id.groupCondition)
        btnClose = findViewById(R.id.btnPickerClose)

        // Mode 1: Intake (Snack / Milk / Medicine)
        val btnSnack = findViewById<Button>(R.id.btnIntakeSnack)
        val btnMilk = findViewById<Button>(R.id.btnIntakeMilk)
        val btnMedicine = findViewById<Button>(R.id.btnIntakeMedicine)
        intakeButtons = listOf(btnSnack, btnMilk, btnMedicine)

        // Mode 2: Bowel (Stool / Urine / Loose Stool)
        val btnStool = findViewById<Button>(R.id.btnBowelStool)
        val btnUrine = findViewById<Button>(R.id.btnBowelUrine)
        val btnLoose = findViewById<Button>(R.id.btnBowelLoose)
        bowelButtons = listOf(btnStool, btnUrine, btnLoose)

        // Mode 3: Condition (Runny Nose / Cough / Fussy / Vomit / Good)
        val btnRunnyNose = findViewById<Button>(R.id.btnCondRunnyNose)
        val btnCough = findViewById<Button>(R.id.btnCondCough)
        val btnFussy = findViewById<Button>(R.id.btnCondFussy)
        val btnVomit = findViewById<Button>(R.id.btnCondVomit)
        val btnGood = findViewById<Button>(R.id.btnCondGood)
        conditionButtons = listOf(btnRunnyNose, btnCough, btnFussy, btnVomit, btnGood)

        backdrop.setOnClickListener {
            if (!isSubmitting) finishAndRemoveTask()
        }
        card.setOnClickListener {
            // Prevent clicks inside the card from dismissing via backdrop
        }
        btnClose.setOnClickListener {
            if (!isSubmitting) finishAndRemoveTask()
        }
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (!isSubmitting) finishAndRemoveTask()
            }
        })

        // Intake listeners
        btnSnack.setOnClickListener {
            submitRecord("intake:간식·기타") { ctx, role ->
                FirestoreRepository.recordMeal(ctx, "간식·기타", "🍪", role)
            }
        }
        btnMilk.setOnClickListener {
            submitRecord("intake:우유") { ctx, role ->
                FirestoreRepository.recordMeal(ctx, "우유", "🍼", role)
            }
        }
        btnMedicine.setOnClickListener {
            submitRecord("intake:약") { ctx, role ->
                FirestoreRepository.recordMeal(ctx, "약", "💊", role)
            }
        }

        // Bowel listeners
        btnStool.setOnClickListener {
            submitRecord("bowel:대변") { ctx, role ->
                FirestoreRepository.recordBowel(ctx, "대변", "💩", role)
            }
        }
        btnUrine.setOnClickListener {
            submitRecord("bowel:소변") { ctx, role ->
                FirestoreRepository.recordBowel(ctx, "소변", "💧", role)
            }
        }
        btnLoose.setOnClickListener {
            submitRecord("bowel:묽은변") { ctx, role ->
                FirestoreRepository.recordBowel(ctx, "묽은변", "⚠️", role)
            }
        }

        // Condition listeners
        btnRunnyNose.setOnClickListener {
            submitRecord("condition:콧물") { ctx, role ->
                FirestoreRepository.recordCondition(ctx, "콧물", "🤧", role)
            }
        }
        btnCough.setOnClickListener {
            submitRecord("condition:기침") { ctx, role ->
                FirestoreRepository.recordCondition(ctx, "기침", "😷", role)
            }
        }
        btnFussy.setOnClickListener {
            submitRecord("condition:보챔") { ctx, role ->
                FirestoreRepository.recordCondition(ctx, "보챔", "🤒", role)
            }
        }
        btnVomit.setOnClickListener {
            submitRecord("condition:구토") { ctx, role ->
                FirestoreRepository.recordCondition(ctx, "구토", "🤢", role)
            }
        }
        btnGood.setOnClickListener {
            submitRecord("condition:컨디션 좋음") { ctx, role ->
                FirestoreRepository.recordCondition(ctx, "컨디션 좋음", "😊", role)
            }
        }

        applyMode(resolveMode(intent))
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (!isSubmitting) {
            applyMode(resolveMode(intent))
        }
    }

    private fun resolveMode(intent: Intent?): String {
        return when (intent?.getStringExtra(EXTRA_PICKER_MODE)) {
            MODE_INTAKE -> MODE_INTAKE
            MODE_BOWEL -> MODE_BOWEL
            else -> MODE_CONDITION
        }
    }

    private fun applyMode(mode: String) {
        groupIntake.visibility = if (mode == MODE_INTAKE) View.VISIBLE else View.GONE
        groupBowel.visibility = if (mode == MODE_BOWEL) View.VISIBLE else View.GONE
        groupCondition.visibility = if (mode == MODE_CONDITION) View.VISIBLE else View.GONE

        when (mode) {
            MODE_INTAKE -> {
                tvPickerTitle.text = "🍪 간식 · 우유 · 약 선택"
                activeOptionButtons = intakeButtons
            }
            MODE_BOWEL -> {
                tvPickerTitle.text = "💩 지호 배변 선택"
                activeOptionButtons = bowelButtons
            }
            else -> {
                tvPickerTitle.text = "😊 지호 컨디션 선택"
                activeOptionButtons = conditionButtons
            }
        }
        setControlsEnabled(true)
    }

    private fun submitRecord(
        logLabel: String,
        action: suspend (Context, String) -> FirestoreRepository.ActionResult
    ) {
        if (isSubmitting) return
        isSubmitting = true
        setControlsEnabled(false)

        val appContext = applicationContext
        val role = CarePrefs(appContext).myRole

        ioScope.launch {
            try {
                val res = action(appContext, role)
                JihoWidgetProvider.updateAllWidgets(appContext, res.updatedState)
                CareNotificationHelper.updateSyncNotification(appContext, res.updatedState)

                withContext(Dispatchers.Main) {
                    Toast.makeText(appContext, res.toastMessage, Toast.LENGTH_SHORT).show()
                    if (!isFinishing && !isDestroyed) {
                        finishAndRemoveTask()
                    }
                }
            } catch (e: Exception) {
                Log.e(TAG, "Failed to record quick picker action: $logLabel", e)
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
        activeOptionButtons.forEach { btn ->
            btn.isEnabled = enabled
            btn.alpha = if (enabled) 1.0f else 0.5f
        }
        btnClose.isEnabled = enabled
    }

    companion object {
        private const val TAG = "ConditionPickerActivity"
        const val ACTION_OPEN_PICKER = "com.jihocare.app.ui.ACTION_OPEN_PICKER"
        const val EXTRA_PICKER_MODE = "extra_picker_mode"
        const val MODE_INTAKE = "intake"
        const val MODE_BOWEL = "bowel"
        const val MODE_CONDITION = "condition"
    }
}
