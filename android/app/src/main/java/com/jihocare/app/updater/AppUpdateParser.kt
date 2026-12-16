package com.jihocare.app.updater

import org.json.JSONObject

data class UpdateInfo(
    val versionCode: Int,
    val versionName: String,
    val apkUrl: String,
    val notes: String
)

object AppUpdateParser {

    fun parse(rawJson: String): UpdateInfo? {
        if (rawJson.isBlank()) return null
        return try {
            val obj = JSONObject(rawJson)
            if (obj.isNull("versionCode")) return null
            val versionCode = obj.optInt("versionCode", -1)
            if (versionCode <= 0) return null

            val apkUrl = if (obj.isNull("apkUrl")) "" else obj.optString("apkUrl", "").trim()
            if (!isValidHttpUrl(apkUrl)) return null

            val rawVersionName = if (obj.isNull("versionName")) "" else obj.optString("versionName", "").trim()
            val versionName = rawVersionName.ifBlank { "1.0.$versionCode" }
            val notes = if (obj.isNull("notes")) "" else obj.optString("notes", "").trim()

            UpdateInfo(
                versionCode = versionCode,
                versionName = versionName,
                apkUrl = apkUrl,
                notes = notes
            )
        } catch (_: Exception) {
            null
        }
    }

    fun isUpdateAvailable(remote: UpdateInfo, currentVersionCode: Int): Boolean {
        return remote.versionCode > currentVersionCode
    }

    fun findAvailableUpdate(
        rawJson: String,
        currentVersionCode: Int,
        skippedVersionCode: Int = 0
    ): UpdateInfo? {
        val info = parse(rawJson) ?: return null
        if (!isUpdateAvailable(info, currentVersionCode)) return null
        if (skippedVersionCode > 0 && info.versionCode == skippedVersionCode) return null
        return info
    }

    private fun isValidHttpUrl(url: String): Boolean {
        if (url.isBlank()) return false
        val lower = url.lowercase()
        if (!lower.startsWith("https://") && !lower.startsWith("http://")) return false
        val afterScheme = url.substringAfter("://")
        return afterScheme.isNotBlank() &&
            !afterScheme.startsWith("/") &&
            !url.any { it.isWhitespace() }
    }
}
