package com.jihocare.app.updater

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.widget.Toast
import androidx.core.content.FileProvider
import com.jihocare.app.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

sealed class UpdateCheckResult {
    data class Available(val info: UpdateInfo) : UpdateCheckResult()
    data object UpToDate : UpdateCheckResult()
    data class Error(val message: String) : UpdateCheckResult()
}

object AppUpdateManager {

    const val VERSION_JSON_URL =
        "https://github.com/gpcs99/jiho-care/releases/latest/download/version.json"

    private const val UPDATE_DIR = "updates"
    private const val UPDATE_APK_NAME = "jiho-care-update.apk"
    private const val CONNECT_TIMEOUT_MS = 10_000
    private const val READ_TIMEOUT_MS = 15_000
    private const val DOWNLOAD_READ_TIMEOUT_MS = 30_000
    private const val MAX_REDIRECTS = 5

    suspend fun checkForUpdate(
        currentVersionCode: Int = BuildConfig.VERSION_CODE,
        skippedVersionCode: Int = 0
    ): UpdateInfo? = withContext(Dispatchers.IO) {
        try {
            val (code, body) = fetchText(VERSION_JSON_URL)
            if (code != HttpURLConnection.HTTP_OK || body == null) return@withContext null
            AppUpdateParser.findAvailableUpdate(
                rawJson = body,
                currentVersionCode = currentVersionCode,
                skippedVersionCode = skippedVersionCode
            )
        } catch (_: Exception) {
            null
        }
    }

    suspend fun checkForUpdateManual(
        currentVersionCode: Int = BuildConfig.VERSION_CODE
    ): UpdateCheckResult = withContext(Dispatchers.IO) {
        try {
            val (code, body) = fetchText(VERSION_JSON_URL)
            if (code == HttpURLConnection.HTTP_NOT_FOUND) {
                return@withContext UpdateCheckResult.Error("아직 배포된 최신 버전 정보가 없어요")
            }
            if (code != HttpURLConnection.HTTP_OK || body == null) {
                return@withContext UpdateCheckResult.Error("버전 확인 실패 (HTTP $code)")
            }
            val parsed = AppUpdateParser.parse(body)
                ?: return@withContext UpdateCheckResult.Error("버전 정보 형식이 올바르지 않아요")
            if (AppUpdateParser.isUpdateAvailable(parsed, currentVersionCode)) {
                UpdateCheckResult.Available(parsed)
            } else {
                UpdateCheckResult.UpToDate
            }
        } catch (_: Exception) {
            UpdateCheckResult.Error("네트워크 연결을 확인해 주세요")
        }
    }

    suspend fun downloadApk(
        context: Context,
        apkUrl: String,
        onProgress: (percent: Int) -> Unit
    ): File = withContext(Dispatchers.IO) {
        val updatesDir = File(context.cacheDir, UPDATE_DIR)
        if (!updatesDir.exists()) {
            updatesDir.mkdirs()
        } else {
            updatesDir.listFiles()?.forEach { it.delete() }
        }

        val partFile = File(updatesDir, "$UPDATE_APK_NAME.part")
        val targetFile = File(updatesDir, UPDATE_APK_NAME)

        val conn = openConnectionFollowingRedirects(apkUrl, DOWNLOAD_READ_TIMEOUT_MS)
        try {
            val code = conn.responseCode
            if (code != HttpURLConnection.HTTP_OK) {
                throw IOException("다운로드 응답 오류 (HTTP $code)")
            }

            val totalBytes = conn.contentLengthLong
            var downloadedBytes = 0L
            var lastReportedPercent = -2

            if (totalBytes <= 0L) {
                lastReportedPercent = -1
                withContext(Dispatchers.Main) { onProgress(-1) }
            }

            conn.inputStream.buffered().use { input ->
                FileOutputStream(partFile).use { output ->
                    val buffer = ByteArray(8192)
                    while (true) {
                        currentCoroutineContext().ensureActive()
                        val read = input.read(buffer)
                        if (read == -1) break
                        output.write(buffer, 0, read)
                        downloadedBytes += read

                        if (totalBytes > 0L) {
                            val percent = ((downloadedBytes * 100L) / totalBytes).toInt().coerceIn(0, 100)
                            if (percent != lastReportedPercent) {
                                lastReportedPercent = percent
                                withContext(Dispatchers.Main) { onProgress(percent) }
                            }
                        }
                    }
                    output.flush()
                }
            }

            if (downloadedBytes <= 0L) {
                throw IOException("다운로드된 파일이 비어 있어요")
            }

            if (targetFile.exists()) {
                targetFile.delete()
            }
            if (!partFile.renameTo(targetFile)) {
                partFile.copyTo(targetFile, overwrite = true)
                partFile.delete()
            }

            targetFile
        } catch (t: Throwable) {
            partFile.delete()
            throw t
        } finally {
            conn.disconnect()
        }
    }

    fun canRequestPackageInstalls(context: Context): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            context.packageManager.canRequestPackageInstalls()
        } else {
            true
        }
    }

    fun openUnknownSourcesSettings(context: Context) {
        val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES).apply {
                data = Uri.parse("package:${context.packageName}")
            }
        } else {
            Intent(Settings.ACTION_SECURITY_SETTINGS)
        }
        if (context !is Activity) {
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        try {
            context.startActivity(intent)
        } catch (_: ActivityNotFoundException) {
            val fallback = Intent(Settings.ACTION_SECURITY_SETTINGS).apply {
                if (context !is Activity) {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
            }
            context.startActivity(fallback)
        }
    }

    fun launchInstall(context: Context, apkFile: File): Boolean {
        if (!apkFile.exists() || apkFile.length() <= 0L) {
            Toast.makeText(context, "설치 파일을 찾을 수 없어요", Toast.LENGTH_SHORT).show()
            return false
        }

        if (!canRequestPackageInstalls(context)) {
            Toast.makeText(
                context,
                "업데이트 설치를 위해 '이 출처 허용'을 켜 주세요",
                Toast.LENGTH_LONG
            ).show()
            openUnknownSourcesSettings(context)
            return false
        }

        val apkUri = FileProvider.getUriForFile(
            context,
            "${context.packageName}.fileprovider",
            apkFile
        )
        val intent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(apkUri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
        return true
    }

    private fun fetchText(urlString: String): Pair<Int, String?> {
        val conn = openConnectionFollowingRedirects(urlString, READ_TIMEOUT_MS)
        return try {
            val code = conn.responseCode
            val body = if (code == HttpURLConnection.HTTP_OK) {
                conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
            } else {
                null
            }
            code to body
        } finally {
            conn.disconnect()
        }
    }

    private fun openConnectionFollowingRedirects(
        initialUrl: String,
        readTimeoutMs: Int
    ): HttpURLConnection {
        var currentUrl = initialUrl
        for (redirectCount in 0..MAX_REDIRECTS) {
            val conn = (URL(currentUrl).openConnection() as HttpURLConnection).apply {
                instanceFollowRedirects = false
                requestMethod = "GET"
                connectTimeout = CONNECT_TIMEOUT_MS
                readTimeout = readTimeoutMs
                useCaches = false
                setRequestProperty("Cache-Control", "no-cache")
                setRequestProperty("User-Agent", "JihoCare-Android/${BuildConfig.VERSION_NAME}")
            }

            val code = conn.responseCode
            val isRedirect = code == HttpURLConnection.HTTP_MOVED_PERM ||
                code == HttpURLConnection.HTTP_MOVED_TEMP ||
                code == HttpURLConnection.HTTP_SEE_OTHER ||
                code == 307 ||
                code == 308

            if (!isRedirect) {
                return conn
            }

            val location = conn.getHeaderField("Location")
            conn.disconnect()
            if (location.isNullOrBlank()) {
                throw IOException("리다이렉트 주소가 비어 있어요 (HTTP $code)")
            }
            currentUrl = URL(URL(currentUrl), location).toString()
        }
        throw IOException("리다이렉트 횟수를 초과했어요")
    }
}
