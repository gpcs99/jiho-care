package com.jihocare.app.ui

import android.Manifest
import android.annotation.SuppressLint
import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import android.view.View
import android.widget.Button
import android.widget.EditText
import android.widget.RadioButton
import android.widget.RadioGroup
import android.widget.TextView
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import com.google.android.material.materialswitch.MaterialSwitch
import com.jihocare.app.BuildConfig
import com.jihocare.app.R
import com.jihocare.app.data.CarePrefs
import com.jihocare.app.data.FirestoreRepository
import com.jihocare.app.data.TimeUtils
import com.jihocare.app.ialimi.IalimiNotificationListener
import com.jihocare.app.ialimi.IalimiNotificationParser
import com.jihocare.app.sync.CareSyncService
import com.jihocare.app.updater.AppUpdateManager
import com.jihocare.app.updater.UpdateUiController
import com.jihocare.app.widget.JihoWidgetProvider
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class SettingsActivity : AppCompatActivity() {

    private lateinit var prefs: CarePrefs
    private lateinit var updateUiController: UpdateUiController

    private lateinit var rgRole: RadioGroup
    private lateinit var tvPermPostNoti: TextView
    private lateinit var btnPermPostNoti: Button
    private lateinit var tvPermNotiListener: TextView
    private lateinit var btnPermNotiListener: Button
    private lateinit var tvPermBattery: TextView
    private lateinit var btnPermBattery: Button
    private lateinit var tvPermInstallPackages: TextView
    private lateinit var btnPermInstallPackages: Button

    private lateinit var switchIalimi: MaterialSwitch
    private lateinit var etChildName: EditText
    private lateinit var etDebounceMin: EditText
    private lateinit var switchFamilyNoti: MaterialSwitch
    private lateinit var switchSmartReminders: MaterialSwitch
    private lateinit var etWebUrl: EditText
    private lateinit var tvAppVersion: TextView
    private lateinit var btnCheckUpdate: Button

    private val requestNotiPermission =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) {
            refreshPermissionStates()
        }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        setContentView(R.layout.activity_settings)
        WindowInsetsControllerCompat(window, window.decorView).apply {
            isAppearanceLightStatusBars = false
            isAppearanceLightNavigationBars = true
        }
        applySystemBarInsets()
        prefs = CarePrefs(this)
        updateUiController = UpdateUiController(this, prefs)

        rgRole = findViewById(R.id.rgRole)
        tvPermPostNoti = findViewById(R.id.tvPermPostNoti)
        btnPermPostNoti = findViewById(R.id.btnPermPostNoti)
        tvPermNotiListener = findViewById(R.id.tvPermNotiListener)
        btnPermNotiListener = findViewById(R.id.btnPermNotiListener)
        tvPermBattery = findViewById(R.id.tvPermBattery)
        btnPermBattery = findViewById(R.id.btnPermBattery)
        tvPermInstallPackages = findViewById(R.id.tvPermInstallPackages)
        btnPermInstallPackages = findViewById(R.id.btnPermInstallPackages)

        switchIalimi = findViewById(R.id.switchIalimi)
        etChildName = findViewById(R.id.etChildName)
        etDebounceMin = findViewById(R.id.etDebounceMin)
        switchFamilyNoti = findViewById(R.id.switchFamilyNoti)
        switchSmartReminders = findViewById(R.id.switchSmartReminders)
        etWebUrl = findViewById(R.id.etWebUrl)
        tvAppVersion = findViewById(R.id.tvAppVersion)
        btnCheckUpdate = findViewById(R.id.btnCheckUpdate)

        tvAppVersion.text = "현재 버전: v${BuildConfig.VERSION_NAME} (빌드 ${BuildConfig.VERSION_CODE})"

        findViewById<Button>(R.id.btnBack).setOnClickListener { finish() }

        loadCurrentPrefs()
        wirePermissionButtons()

        findViewById<Button>(R.id.btnTestIalimi).setOnClickListener {
            runIalimiSimulationTest()
        }

        findViewById<Button>(R.id.btnSaveSettings).setOnClickListener {
            savePrefsAndSync()
        }

        btnCheckUpdate.setOnClickListener {
            btnCheckUpdate.isEnabled = false
            btnCheckUpdate.text = "최신 버전 확인 중..."
            updateUiController.checkForUpdateManually {
                btnCheckUpdate.isEnabled = true
                btnCheckUpdate.text = "🔄 최신 버전 확인"
            }
        }
    }

    override fun onResume() {
        super.onResume()
        refreshPermissionStates()
        updateUiController.resumePendingInstallIfReady()
    }

    override fun onDestroy() {
        updateUiController.destroy()
        super.onDestroy()
    }

    private fun applySystemBarInsets() {
        val rootSettings = findViewById<View>(R.id.rootSettings)
        val topSettingsBar = findViewById<View>(R.id.topSettingsBar)
        val scrollSettings = findViewById<View>(R.id.scrollSettings)

        ViewCompat.setOnApplyWindowInsetsListener(rootSettings) { _, windowInsets ->
            val topInsets = windowInsets.getInsets(
                WindowInsetsCompat.Type.statusBars() or WindowInsetsCompat.Type.displayCutout()
            )
            val bottomInsets = windowInsets.getInsets(
                WindowInsetsCompat.Type.navigationBars() or WindowInsetsCompat.Type.ime()
            )
            val sideInsets = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
            )

            topSettingsBar.setPadding(sideInsets.left, topInsets.top, sideInsets.right, 0)
            scrollSettings.setPadding(sideInsets.left, 0, sideInsets.right, bottomInsets.bottom)

            windowInsets
        }
        ViewCompat.requestApplyInsets(rootSettings)
    }

    private fun loadCurrentPrefs() {
        val roleId = when (prefs.myRole) {
            "엄마" -> R.id.rbMom
            "할머니" -> R.id.rbGrandma
            "할아버지" -> R.id.rbGrandpa
            else -> R.id.rbDad
        }
        rgRole.check(roleId)
        switchIalimi.isChecked = prefs.ialimiEnabled
        etChildName.setText(prefs.childName)
        etDebounceMin.setText(prefs.debounceMinutes.toString())
        switchFamilyNoti.isChecked = prefs.familyNotificationsEnabled
        switchSmartReminders.isChecked = prefs.smartRemindersEnabled
        etWebUrl.setText(prefs.webUrl)
    }

    @SuppressLint("BatteryLife")
    private fun wirePermissionButtons() {
        btnPermPostNoti.setOnClickListener {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                requestNotiPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
            } else {
                Toast.makeText(this, "이미 허용되어 있어요", Toast.LENGTH_SHORT).show()
            }
        }

        btnPermNotiListener.setOnClickListener {
            startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
        }

        btnPermBattery.setOnClickListener {
            try {
                val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
                    data = Uri.parse("package:$packageName")
                }
                startActivity(intent)
            } catch (_: Exception) {
                startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
            }
        }

        btnPermInstallPackages.setOnClickListener {
            AppUpdateManager.openUnknownSourcesSettings(this)
        }
    }

    private fun refreshPermissionStates() {
        val notiOk = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
        } else {
            true
        }
        tvPermPostNoti.text = if (notiOk) "✅ ① 가족 푸시 알림 권한 (허용됨)" else "⚠️ ① 가족 푸시 알림 권한 (필요)"
        btnPermPostNoti.isEnabled = !notiOk

        val listenerOk = isNotificationListenerEnabled()
        tvPermNotiListener.text = if (listenerOk) "✅ ② 아이알리미 알림 접근 권한 (허용됨)" else "⚠️ ② 아이알리미 알림 접근 권한 (필요)"

        val pm = getSystemService(POWER_SERVICE) as PowerManager
        val batteryOk = pm.isIgnoringBatteryOptimizations(packageName)
        tvPermBattery.text = if (batteryOk) "✅ ③ 백그라운드 유지 (허용됨)" else "⚠️ ③ 백그라운드 유지 (권장)"
        btnPermBattery.isEnabled = !batteryOk

        val installOk = AppUpdateManager.canRequestPackageInstalls(this)
        tvPermInstallPackages.text = if (installOk) {
            "✅ ④ 앱 자동 업데이트 설치 권한 (허용됨)"
        } else {
            "⚠️ ④ 앱 자동 업데이트 설치 권한 (알 수 없는 앱 설치)"
        }
        btnPermInstallPackages.isEnabled = !installOk
    }

    private fun isNotificationListenerEnabled(): Boolean {
        val enabled = Settings.Secure.getString(contentResolver, "enabled_notification_listeners") ?: return false
        val expected = ComponentName(this, IalimiNotificationListener::class.java).flattenToString()
        return enabled.split(":").any { it.equals(expected, ignoreCase = true) || it.contains(packageName) }
    }

    private fun runIalimiSimulationTest() {
        val childName = etChildName.text.toString().trim().ifBlank { "박지호" }
        val nowTime = TimeUtils.toCompact24Hour(TimeUtils.getTimeStr())
        val sampleText = "$childName 어린이가 12/15 ${nowTime}에 어린이집 [현관]에서 인식되었습니다"
        val parsed = IalimiNotificationParser.parse(sampleText, childName)
        if (parsed == null) {
            Toast.makeText(this, "테스트 문구 파싱 실패", Toast.LENGTH_SHORT).show()
            return
        }

        CoroutineScope(Dispatchers.IO).launch {
            try {
                val res = FirestoreRepository.recordIalimiDaycare(
                    context = applicationContext,
                    parsedTimeStr = parsed.parsedTimeStr,
                    eventKey = "test_${System.currentTimeMillis()}",
                    explicitType = parsed.explicitType,
                    bypassDebounce = true
                )
                if (res.updatedState != null) {
                    val effective = CarePrefs(applicationContext).loadEffectiveState()
                    JihoWidgetProvider.updateAllWidgets(applicationContext, effective)
                }
                withContext(Dispatchers.Main) {
                    Toast.makeText(this@SettingsActivity, "테스트 성공: ${res.toastMessage}", Toast.LENGTH_LONG).show()
                }
            } catch (e: Exception) {
                withContext(Dispatchers.Main) {
                    Toast.makeText(this@SettingsActivity, "테스트 실패: ${e.message}", Toast.LENGTH_LONG).show()
                }
            }
        }
    }

    private fun savePrefsAndSync() {
        val checkedBtn = findViewById<RadioButton>(rgRole.checkedRadioButtonId)
        if (checkedBtn != null) {
            prefs.myRole = checkedBtn.text.toString()
        }
        prefs.ialimiEnabled = switchIalimi.isChecked
        prefs.childName = etChildName.text.toString()
        prefs.debounceMinutes = etDebounceMin.text.toString().toIntOrNull() ?: 20
        prefs.familyNotificationsEnabled = switchFamilyNoti.isChecked
        prefs.smartRemindersEnabled = switchSmartReminders.isChecked

        val rawUrl = etWebUrl.text.toString().trim()
        prefs.webUrl = if (rawUrl.isNotBlank() && !rawUrl.startsWith("http://") && !rawUrl.startsWith("https://")) {
            "https://$rawUrl"
        } else {
            rawUrl
        }

        CareSyncService.startSafely(this)
        JihoWidgetProvider.updateAllWidgets(this)
        Toast.makeText(this, "설정이 저장되었습니다 (${prefs.myRole})", Toast.LENGTH_SHORT).show()
        finish()
    }
}
