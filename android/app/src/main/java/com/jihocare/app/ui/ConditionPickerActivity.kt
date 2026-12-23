package com.jihocare.app.ui

import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import android.os.SystemClock
import android.util.Log
import android.view.View
import android.widget.Button
import android.widget.TextView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.jihocare.app.JihoCareApplication
import com.jihocare.app.R
import com.jihocare.app.data.CarePrefs
import com.jihocare.app.data.FeverMedCalculator
import com.jihocare.app.data.FeverMedGroupStatus
import com.jihocare.app.data.FirestoreRepository
import com.jihocare.app.data.NetworkUtils
import com.jihocare.app.data.PendingCareWrite
import com.jihocare.app.data.PendingWriteQueue
import com.jihocare.app.data.TimeUtils
import com.jihocare.app.sync.CareNotificationHelper
import com.jihocare.app.sync.PendingWriteSyncWorker
import com.jihocare.app.widget.JihoWidgetProvider
import com.jihocare.app.widget.PickerMode
import com.jihocare.app.widget.UndoDomain
import com.jihocare.app.widget.UndoSource
import com.jihocare.app.widget.UndoTarget
import com.jihocare.app.widget.WidgetUndoNotificationHelper
import com.jihocare.app.widget.resolvePickerMode
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import java.lang.ref.WeakReference
import java.util.concurrent.atomic.AtomicReference

/**
 * Transparent quick picker dialog launched from the 5x4 home-screen widget.
 * Supports three modes via [EXTRA_PICKER_MODE]:
 * - [MODE_INTAKE]: Snack · Milk · Regular Medicine · Fever Med (Acetaminophen / Ibuprofen)
 * - [MODE_BOWEL]: Stool · Urine · Loose Stool
 * - [MODE_CONDITION]: Condition symptoms & Good (default)
 */
class ConditionPickerActivity : AppCompatActivity() {

    private lateinit var tvPickerTitle: TextView
    private lateinit var groupIntake: View
    private lateinit var groupBowel: View
    private lateinit var groupCondition: View
    private lateinit var tvAcetaStatus: TextView
    private lateinit var tvIbuStatus: TextView
    private lateinit var layoutPickerSaving: View
    private lateinit var intakeViews: List<View>
    private lateinit var bowelViews: List<View>
    private lateinit var conditionViews: List<View>
    private lateinit var activeOptionViews: List<View>
    private lateinit var btnClose: Button

    private var currentMode: PickerMode = PickerMode.CONDITION
    private var activeConfirmDialog: AlertDialog? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        setContentView(R.layout.activity_condition_picker)

        val backdrop = findViewById<View>(R.id.pickerBackdrop)
        val card = findViewById<View>(R.id.pickerCard)
        tvPickerTitle = findViewById(R.id.tvPickerTitle)
        groupIntake = findViewById(R.id.groupIntake)
        groupBowel = findViewById(R.id.groupBowel)
        groupCondition = findViewById(R.id.groupCondition)
        tvAcetaStatus = findViewById(R.id.tvAcetaStatus)
        tvIbuStatus = findViewById(R.id.tvIbuStatus)
        layoutPickerSaving = findViewById(R.id.layoutPickerSaving)
        btnClose = findViewById(R.id.btnPickerClose)
        activeActivityRef = WeakReference(this)

        applySystemBarInsets(backdrop)

        // Mode 1: Intake (Snack / Milk / Regular Medicine / Fever Med 2 groups)
        val btnSnack = findViewById<Button>(R.id.btnIntakeSnack)
        val btnMilk = findViewById<Button>(R.id.btnIntakeMilk)
        val btnMedicine = findViewById<View>(R.id.btnIntakeMedicine)
        val btnAceta = findViewById<View>(R.id.btnIntakeAceta)
        val btnIbu = findViewById<View>(R.id.btnIntakeIbu)
        intakeViews = listOf(btnSnack, btnMilk, btnMedicine, btnAceta, btnIbu)

        // Mode 2: Bowel (Stool / Urine / Loose Stool)
        val btnStool = findViewById<Button>(R.id.btnBowelStool)
        val btnUrine = findViewById<Button>(R.id.btnBowelUrine)
        val btnLoose = findViewById<Button>(R.id.btnBowelLoose)
        bowelViews = listOf(btnStool, btnUrine, btnLoose)

        // Mode 3: Condition (Runny Nose / Cough / Fussy / Vomit / Good)
        val btnRunnyNose = findViewById<Button>(R.id.btnCondRunnyNose)
        val btnCough = findViewById<Button>(R.id.btnCondCough)
        val btnFussy = findViewById<Button>(R.id.btnCondFussy)
        val btnVomit = findViewById<Button>(R.id.btnCondVomit)
        val btnGood = findViewById<Button>(R.id.btnCondGood)
        conditionViews = listOf(btnRunnyNose, btnCough, btnFussy, btnVomit, btnGood)

        backdrop.setOnClickListener {
            if (canDismissNow()) finishAndRemoveTask()
        }
        card.setOnClickListener {
            // Prevent clicks inside the card from dismissing via backdrop
        }
        btnClose.setOnClickListener {
            if (canDismissNow()) finishAndRemoveTask()
        }
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (canDismissNow()) finishAndRemoveTask()
            }
        })

        // Intake listeners
        btnSnack.setOnClickListener {
            submitMealRecord("간식·기타", "🍪")
        }
        btnMilk.setOnClickListener {
            submitMealRecord("우유", "🍼")
        }
        btnMedicine.setOnClickListener {
            submitMealRecord("약", "💊")
        }
        btnAceta.setOnClickListener {
            onFeverMedClicked(FeverMedCalculator.GROUP_ACETAMINOPHEN)
        }
        btnIbu.setOnClickListener {
            onFeverMedClicked(FeverMedCalculator.GROUP_IBUPROFEN)
        }

        // Bowel listeners
        btnStool.setOnClickListener {
            submitBowelRecord("대변", "💩")
        }
        btnUrine.setOnClickListener {
            submitBowelRecord("소변", "💧")
        }
        btnLoose.setOnClickListener {
            submitBowelRecord("묽은변", "⚠️")
        }

        // Condition listeners
        btnRunnyNose.setOnClickListener {
            submitConditionRecord("콧물", "🤧")
        }
        btnCough.setOnClickListener {
            submitConditionRecord("기침", "😷")
        }
        btnFussy.setOnClickListener {
            submitConditionRecord("보챔", "🤒")
        }
        btnVomit.setOnClickListener {
            submitConditionRecord("구토", "🤢")
        }
        btnGood.setOnClickListener {
            submitConditionRecord("컨디션 좋음", "😊")
        }

        applyMode(resolvePickerMode(intent?.getStringExtra(EXTRA_PICKER_MODE)))
    }

    override fun onResume() {
        super.onResume()
        if (inFlight.get() == null && layoutPickerSaving.visibility == View.VISIBLE) {
            layoutPickerSaving.visibility = View.GONE
            setControlsEnabled(true)
        }
        if (currentMode == PickerMode.INTAKE) {
            refreshFeverMedBadges()
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (inFlight.get() != null) return
        setIntent(intent)
        applyMode(resolvePickerMode(intent.getStringExtra(EXTRA_PICKER_MODE)))
    }

    override fun onDestroy() {
        if (activeActivityRef?.get() === this) {
            activeActivityRef = null
        }
        activeConfirmDialog?.dismiss()
        activeConfirmDialog = null
        super.onDestroy()
    }

    private fun applySystemBarInsets(backdrop: View) {
        val basePadPx = (20 * resources.displayMetrics.density).toInt()
        ViewCompat.setOnApplyWindowInsetsListener(backdrop) { view, windowInsets ->
            val insets = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
            )
            view.setPadding(
                basePadPx + insets.left,
                basePadPx + insets.top,
                basePadPx + insets.right,
                basePadPx + insets.bottom
            )
            windowInsets
        }
        ViewCompat.requestApplyInsets(backdrop)
    }

    private fun canDismissNow(): Boolean {
        val flight = inFlight.get() ?: return true
        return (SystemClock.elapsedRealtime() - flight.startedAtMs) >= ESCAPE_AFTER_MS
    }

    private fun applyMode(mode: PickerMode) {
        activeConfirmDialog?.dismiss()
        activeConfirmDialog = null

        currentMode = mode
        groupIntake.visibility = if (mode == PickerMode.INTAKE) View.VISIBLE else View.GONE
        groupBowel.visibility = if (mode == PickerMode.BOWEL) View.VISIBLE else View.GONE
        groupCondition.visibility = if (mode == PickerMode.CONDITION) View.VISIBLE else View.GONE

        when (mode) {
            PickerMode.INTAKE -> {
                tvPickerTitle.text = "🍪 간식 · 우유 · 약 선택"
                activeOptionViews = intakeViews
                refreshFeverMedBadges()
            }
            PickerMode.BOWEL -> {
                tvPickerTitle.text = "💩 지호 배변 선택"
                activeOptionViews = bowelViews
            }
            PickerMode.CONDITION -> {
                tvPickerTitle.text = "😊 지호 컨디션 선택"
                activeOptionViews = conditionViews
            }
        }
        val locked = inFlight.get() != null
        layoutPickerSaving.visibility = if (locked) View.VISIBLE else View.GONE
        setControlsEnabled(!locked)
    }

    private fun refreshFeverMedBadges() {
        val state = CarePrefs(applicationContext).loadEffectiveState()
        val status = FeverMedCalculator.compute(state.healthLogs, System.currentTimeMillis())
        bindBadge(tvAcetaStatus, status.acetaminophen)
        bindBadge(tvIbuStatus, status.ibuprofen)
    }

    private fun bindBadge(badgeView: TextView, status: FeverMedGroupStatus) {
        badgeView.text = status.badgeText
        if (status.canTakeNow) {
            badgeView.setBackgroundResource(R.drawable.bg_chip_done)
            badgeView.setTextColor(Color.parseColor("#065F46"))
        } else {
            badgeView.setBackgroundResource(R.drawable.bg_chip_pending)
            badgeView.setTextColor(Color.parseColor("#92400E"))
        }
    }

    private fun onFeverMedClicked(medGroup: String) {
        if (inFlight.get() != null) return
        val state = CarePrefs(applicationContext).loadEffectiveState()
        val feverStatus = FeverMedCalculator.compute(state.healthLogs, System.currentTimeMillis())
        val groupStatus = if (medGroup == FeverMedCalculator.GROUP_ACETAMINOPHEN) {
            feverStatus.acetaminophen
        } else {
            feverStatus.ibuprofen
        }
        bindBadge(tvAcetaStatus, feverStatus.acetaminophen)
        bindBadge(tvIbuStatus, feverStatus.ibuprofen)

        if (groupStatus.canTakeNow) {
            submitFeverMedRecord(medGroup)
            return
        }

        activeConfirmDialog?.dismiss()
        activeConfirmDialog = MaterialAlertDialogBuilder(this)
            .setTitle("⚠️ 해열제 복용 간격 확인")
            .setMessage(
                "${groupStatus.medName}은(는) 아직 ${TimeUtils.formatDuration(groupStatus.remainingMs)} 더 기다려야 해요.\n" +
                    "(권장 시각: ${groupStatus.nextTimeStr})\n\n" +
                    "의사 지시 등으로 이미 복용했다면 기록할까요?"
            )
            .setPositiveButton("그래도 기록") { _, _ ->
                submitFeverMedRecord(medGroup)
            }
            .setNegativeButton("취소", null)
            .setOnDismissListener {
                activeConfirmDialog = null
            }
            .show()
    }

    private fun submitMealRecord(category: String, icon: String) {
        submitRecord(
            actionKey = "intake:$category",
            actionType = PendingWriteQueue.TYPE_MEAL,
            primaryValue = category,
            icon = icon
        )
    }

    private fun submitFeverMedRecord(medGroup: String) {
        submitRecord(
            actionKey = "fever_med:$medGroup",
            actionType = PendingWriteQueue.TYPE_FEVER_MED,
            primaryValue = medGroup,
            icon = "💊"
        )
    }

    private fun submitBowelRecord(subtype: String, icon: String) {
        submitRecord(
            actionKey = "bowel:$subtype",
            actionType = PendingWriteQueue.TYPE_BOWEL,
            primaryValue = subtype,
            icon = icon
        )
    }

    private fun submitConditionRecord(tag: String, icon: String) {
        submitRecord(
            actionKey = "condition:$tag",
            actionType = PendingWriteQueue.TYPE_CONDITION,
            primaryValue = tag,
            icon = icon
        )
    }

    private fun submitRecord(
        actionKey: String,
        actionType: String,
        primaryValue: String,
        icon: String
    ) {
        val myFlight = InFlightState(SystemClock.elapsedRealtime())
        if (!inFlight.compareAndSet(null, myFlight)) return

        val appContext = applicationContext
        val prefs = CarePrefs(appContext)
        if (prefs.isWidgetActionDebounced("picker:$actionKey", DEBOUNCE_WINDOW_MS)) {
            inFlight.compareAndSet(myFlight, null)
            Toast.makeText(appContext, "방금 기록되었어요", Toast.LENGTH_SHORT).show()
            finishAndRemoveTask()
            return
        }

        layoutPickerSaving.visibility = View.VISIBLE
        setControlsEnabled(false)

        val role = prefs.myRole
        val eventId = System.currentTimeMillis()
        val timeMs = eventId
        val timeStr = TimeUtils.getTimeStr(timeMs)
        val dateKey = TimeUtils.getTodayKey(timeMs)

        val pendingWrite = PendingCareWrite(
            clientEventId = eventId,
            actionType = actionType,
            primaryValue = primaryValue,
            icon = icon,
            timeMs = timeMs,
            timeStr = timeStr,
            dateKey = dateKey,
            who = role
        )

        val appScope = (application as JihoCareApplication).appScope

        appScope.launch {
            try {
                if (!NetworkUtils.isOnline(appContext)) {
                    queueOfflineAndFinish(appContext, prefs, pendingWrite, myFlight)
                    return@launch
                }

                val res = withTimeout(REMOTE_TIMEOUT_MS) {
                    executeRemote(appContext, pendingWrite)
                }

                if (res.success) {
                    val effective = prefs.loadEffectiveState()
                    JihoWidgetProvider.updateAllWidgets(appContext, effective)
                    CareNotificationHelper.updateSyncNotification(appContext, effective)
                    if (res.mutated) {
                        showUndoNotificationForWrite(appContext, pendingWrite)
                    }
                    withContext(Dispatchers.Main) {
                        inFlight.compareAndSet(myFlight, null)
                        Toast.makeText(appContext, res.toastMessage, Toast.LENGTH_SHORT).show()
                        activeActivityRef?.get()?.let { act ->
                            if (!act.isFinishing && !act.isDestroyed) {
                                act.finishAndRemoveTask()
                            }
                        }
                    }
                } else {
                    withContext(Dispatchers.Main) {
                        inFlight.compareAndSet(myFlight, null)
                        Toast.makeText(
                            appContext,
                            res.toastMessage.ifBlank { "기록 저장 실패 (다시 시도해 주세요)" },
                            Toast.LENGTH_SHORT
                        ).show()
                        activeActivityRef?.get()?.restoreAfterFailure()
                    }
                }
            } catch (e: TimeoutCancellationException) {
                Log.w(TAG, "Quick picker write timed out; deferring to offline queue: $actionKey", e)
                queueOfflineAndFinish(appContext, prefs, pendingWrite, myFlight)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                if (NetworkUtils.isRetryableNetworkFailure(e)) {
                    Log.w(TAG, "Quick picker write deferred to offline queue: $actionKey", e)
                    queueOfflineAndFinish(appContext, prefs, pendingWrite, myFlight)
                } else {
                    Log.e(TAG, "Failed to record quick picker action: $actionKey", e)
                    withContext(Dispatchers.Main) {
                        inFlight.compareAndSet(myFlight, null)
                        Toast.makeText(appContext, "기록 저장 실패 (네트워크 확인)", Toast.LENGTH_SHORT).show()
                        activeActivityRef?.get()?.restoreAfterFailure()
                    }
                }
            } finally {
                inFlight.compareAndSet(myFlight, null)
            }
        }
    }

    private suspend fun executeRemote(
        appContext: android.content.Context,
        write: PendingCareWrite
    ): FirestoreRepository.ActionResult = when (write.actionType) {
        PendingWriteQueue.TYPE_MEAL -> FirestoreRepository.recordMeal(
            context = appContext,
            category = write.primaryValue,
            icon = write.icon,
            role = write.who,
            note = write.note,
            eventId = write.clientEventId,
            timeMs = write.timeMs,
            timeStr = write.timeStr,
            dateKey = write.dateKey
        )
        PendingWriteQueue.TYPE_FEVER_MED -> FirestoreRepository.recordFeverMed(
            context = appContext,
            medGroup = write.primaryValue,
            role = write.who,
            dose = write.dose,
            note = write.note,
            eventId = write.clientEventId,
            timeMs = write.timeMs,
            timeStr = write.timeStr,
            dateKey = write.dateKey
        )
        PendingWriteQueue.TYPE_BOWEL -> FirestoreRepository.recordBowel(
            context = appContext,
            subtype = write.primaryValue,
            icon = write.icon,
            role = write.who,
            note = write.note,
            eventId = write.clientEventId,
            timeMs = write.timeMs,
            timeStr = write.timeStr,
            dateKey = write.dateKey
        )
        PendingWriteQueue.TYPE_CONDITION -> FirestoreRepository.recordCondition(
            context = appContext,
            tag = write.primaryValue,
            icon = write.icon,
            role = write.who,
            note = write.note,
            eventId = write.clientEventId,
            timeMs = write.timeMs,
            timeStr = write.timeStr,
            dateKey = write.dateKey
        )
        else -> FirestoreRepository.ActionResult(false, "지원하지 않는 기록 항목이에요")
    }

    private suspend fun queueOfflineAndFinish(
        appContext: android.content.Context,
        prefs: CarePrefs,
        write: PendingCareWrite,
        myFlight: InFlightState
    ) {
        prefs.enqueuePendingWrite(write)
        val optimistic = prefs.loadEffectiveState()
        JihoWidgetProvider.updateAllWidgets(appContext, optimistic)
        CareNotificationHelper.updateSyncNotification(appContext, optimistic)
        PendingWriteSyncWorker.enqueue(appContext)
        showUndoNotificationForWrite(appContext, write)
        withContext(Dispatchers.Main) {
            inFlight.compareAndSet(myFlight, null)
            Toast.makeText(appContext, OFFLINE_QUEUED_MESSAGE, Toast.LENGTH_SHORT).show()
            activeActivityRef?.get()?.let { act ->
                if (!act.isFinishing && !act.isDestroyed) {
                    act.finishAndRemoveTask()
                }
            }
        }
    }

    private fun showUndoNotificationForWrite(
        appContext: android.content.Context,
        write: PendingCareWrite
    ) {
        val domain = when (write.actionType) {
            PendingWriteQueue.TYPE_MEAL -> UndoDomain.MEAL
            PendingWriteQueue.TYPE_FEVER_MED,
            PendingWriteQueue.TYPE_BOWEL,
            PendingWriteQueue.TYPE_CONDITION -> UndoDomain.HEALTH
            else -> return
        }
        val label = if (write.actionType == PendingWriteQueue.TYPE_FEVER_MED) {
            FeverMedCalculator.medNameFor(write.primaryValue)
        } else {
            write.primaryValue.ifBlank { "돌봄" }
        }
        val compactTime = TimeUtils.toCompact24Hour(write.timeStr)
        val summary = if (compactTime.isNotBlank()) "$label ($compactTime)" else label
        val target = UndoTarget(
            domain = domain,
            recordId = write.clientEventId,
            eventId = write.clientEventId
        )
        WidgetUndoNotificationHelper.showUndoNotification(
            context = appContext,
            source = UndoSource.QUICK_PICKER,
            summary = summary,
            targets = listOf(target)
        )
    }

    private fun restoreAfterFailure() {
        if (isFinishing || isDestroyed) return
        layoutPickerSaving.visibility = View.GONE
        setControlsEnabled(true)
        if (currentMode == PickerMode.INTAKE) {
            refreshFeverMedBadges()
        }
    }

    private fun setControlsEnabled(enabled: Boolean) {
        activeOptionViews.forEach { view ->
            view.isEnabled = enabled
            view.alpha = if (enabled) 1.0f else 0.5f
        }
    }

    companion object {
        private const val TAG = "ConditionPickerActivity"
        private const val REMOTE_TIMEOUT_MS = 8_000L
        private const val ESCAPE_AFTER_MS = 3_000L
        private const val DEBOUNCE_WINDOW_MS = 4_000L
        private const val OFFLINE_QUEUED_MESSAGE = "통신 대기 중 · 연결되면 자동 저장돼요"
        // Non-data class so AtomicReference.compareAndSet matches strictly by object identity.
        private class InFlightState(val startedAtMs: Long)

        private val inFlight = AtomicReference<InFlightState?>(null)
        @Volatile
        private var activeActivityRef: WeakReference<ConditionPickerActivity>? = null

        const val ACTION_OPEN_PICKER = "com.jihocare.app.ui.ACTION_OPEN_PICKER"
        const val EXTRA_PICKER_MODE = "extra_picker_mode"
        const val MODE_INTAKE = "intake"
        const val MODE_BOWEL = "bowel"
        const val MODE_CONDITION = "condition"
    }
}
