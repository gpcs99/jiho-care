package com.jihocare.app.updater

import android.view.ViewGroup
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import com.jihocare.app.BuildConfig
import com.jihocare.app.data.CarePrefs
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import java.io.File

class UpdateUiController(
    private val activity: AppCompatActivity,
    private val prefs: CarePrefs
) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private var activeDialog: AlertDialog? = null
    private var downloadJob: Job? = null
    private var pendingInstallFile: File? = null

    fun checkForUpdateSilently() {
        scope.launch {
            val update = AppUpdateManager.checkForUpdate(
                currentVersionCode = BuildConfig.VERSION_CODE,
                skippedVersionCode = prefs.skippedUpdateVersionCode
            )
            if (update != null && canShowUi()) {
                showUpdateDialog(update, allowSkip = true)
            }
        }
    }

    fun checkForUpdateManually(onComplete: () -> Unit = {}) {
        scope.launch {
            try {
                when (val result = AppUpdateManager.checkForUpdateManual(BuildConfig.VERSION_CODE)) {
                    is UpdateCheckResult.Available -> {
                        if (canShowUi()) {
                            showUpdateDialog(result.info, allowSkip = false)
                        }
                    }

                    is UpdateCheckResult.UpToDate -> {
                        if (canShowUi()) {
                            Toast.makeText(
                                activity,
                                "이미 최신 버전이에요 (v${BuildConfig.VERSION_NAME})",
                                Toast.LENGTH_SHORT
                            ).show()
                        }
                    }

                    is UpdateCheckResult.Error -> {
                        if (canShowUi()) {
                            Toast.makeText(activity, result.message, Toast.LENGTH_LONG).show()
                        }
                    }
                }
            } finally {
                if (canShowUi()) {
                    onComplete()
                }
            }
        }
    }

    fun resumePendingInstallIfReady() {
        val apkFile = pendingInstallFile ?: return
        if (!apkFile.exists()) {
            pendingInstallFile = null
            return
        }
        if (AppUpdateManager.canRequestPackageInstalls(activity)) {
            pendingInstallFile = null
            AppUpdateManager.launchInstall(activity, apkFile)
        }
    }

    fun destroy() {
        downloadJob?.cancel()
        downloadJob = null
        activeDialog?.dismiss()
        activeDialog = null
        scope.cancel()
    }

    private fun showUpdateDialog(info: UpdateInfo, allowSkip: Boolean) {
        if (!canShowUi()) return
        activeDialog?.dismiss()

        val baseMessage = "지금 업데이트하면 위젯·설정을 유지한 채 최신 버전으로 바뀝니다."
        val fullMessage = if (info.notes.isNotBlank()) {
            "${info.notes}\n\n$baseMessage"
        } else {
            baseMessage
        }

        val builder = MaterialAlertDialogBuilder(activity)
            .setTitle("새 버전 업데이트 (v${info.versionName})")
            .setMessage(fullMessage)
            .setPositiveButton("지금 업데이트") { _, _ ->
                startDownloadAndInstall(info)
            }
            .setNegativeButton("나중에", null)

        if (allowSkip) {
            builder.setNeutralButton("이 버전 건너뛰기") { _, _ ->
                prefs.skippedUpdateVersionCode = info.versionCode
                Toast.makeText(
                    activity,
                    "v${info.versionName} 알림을 건너뜁니다. 설정에서 언제든 확인할 수 있어요.",
                    Toast.LENGTH_SHORT
                ).show()
            }
        }

        activeDialog = builder.show()
    }

    private fun startDownloadAndInstall(info: UpdateInfo) {
        if (!canShowUi()) return
        activeDialog?.dismiss()
        downloadJob?.cancel()

        val statusText = TextView(activity).apply {
            text = "v${info.versionName} 업데이트를 다운로드하고 있어요... (0%)"
            textSize = 14f
        }
        val progressBar = ProgressBar(activity, null, android.R.attr.progressBarStyleHorizontal).apply {
            max = 100
            progress = 0
            isIndeterminate = false
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply {
                topMargin = dp(14)
            }
        }
        val container = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            val padH = dp(24)
            val padV = dp(16)
            setPadding(padH, padV, padH, dp(8))
            addView(statusText)
            addView(progressBar)
        }

        val progressDialog = MaterialAlertDialogBuilder(activity)
            .setTitle("업데이트 다운로드 중")
            .setView(container)
            .setCancelable(false)
            .setNegativeButton("취소") { dialog, _ ->
                downloadJob?.cancel()
                dialog.dismiss()
            }
            .create()

        activeDialog = progressDialog
        progressDialog.show()

        downloadJob = scope.launch {
            try {
                val apkFile = AppUpdateManager.downloadApk(
                    context = activity.applicationContext,
                    apkUrl = info.apkUrl
                ) { percent ->
                    if (!canShowUi()) return@downloadApk
                    if (percent < 0) {
                        progressBar.isIndeterminate = true
                        statusText.text = "v${info.versionName} 업데이트를 다운로드하고 있어요..."
                    } else {
                        progressBar.isIndeterminate = false
                        progressBar.progress = percent
                        statusText.text = "v${info.versionName} 업데이트를 다운로드하고 있어요... ($percent%)"
                    }
                }

                if (canShowUi()) {
                    progressDialog.dismiss()
                    val launched = AppUpdateManager.launchInstall(activity, apkFile)
                    if (!launched) {
                        pendingInstallFile = apkFile
                    }
                }
            } catch (e: CancellationException) {
                if (canShowUi()) {
                    progressDialog.dismiss()
                }
                throw e
            } catch (e: Exception) {
                if (canShowUi()) {
                    progressDialog.dismiss()
                    Toast.makeText(
                        activity,
                        "업데이트 다운로드 실패: ${e.message ?: "알 수 없는 오류"}",
                        Toast.LENGTH_LONG
                    ).show()
                }
            }
        }
    }

    private fun canShowUi(): Boolean = !activity.isFinishing && !activity.isDestroyed

    private fun dp(value: Int): Int = (value * activity.resources.displayMetrics.density).toInt()
}
