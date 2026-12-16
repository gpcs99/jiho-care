package com.jihocare.app.updater

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class AppUpdateParserTest {

    @Test
    fun parsesValidVersionJson() {
        val json = """
            {
              "versionCode": 105,
              "versionName": "1.0.5",
              "apkUrl": "https://github.com/gpcs99/jiho-care/releases/download/v1.0.5/jiho-care-android.apk",
              "notes": "위젯 UI 개선 및 버그 수정"
            }
        """.trimIndent()

        val parsed = AppUpdateParser.parse(json)

        assertNotNull(parsed)
        assertEquals(105, parsed!!.versionCode)
        assertEquals("1.0.5", parsed.versionName)
        assertEquals(
            "https://github.com/gpcs99/jiho-care/releases/download/v1.0.5/jiho-care-android.apk",
            parsed.apkUrl
        )
        assertEquals("위젯 UI 개선 및 버그 수정", parsed.notes)
    }

    @Test
    fun detectsUpdateOnlyWhenRemoteVersionCodeIsGreater() {
        val remote = UpdateInfo(
            versionCode = 105,
            versionName = "1.0.5",
            apkUrl = "https://github.com/gpcs99/jiho-care/releases/download/v1.0.5/jiho-care-android.apk",
            notes = ""
        )

        assertTrue(AppUpdateParser.isUpdateAvailable(remote, currentVersionCode = 104))
        assertFalse(AppUpdateParser.isUpdateAvailable(remote, currentVersionCode = 105))
        assertFalse(AppUpdateParser.isUpdateAvailable(remote, currentVersionCode = 106))
    }

    @Test
    fun skipsUserDismissedVersionButShowsNewerVersion() {
        val json105 = """
            {
              "versionCode": 105,
              "versionName": "1.0.5",
              "apkUrl": "https://github.com/gpcs99/jiho-care/releases/download/v1.0.5/jiho-care-android.apk",
              "notes": "테스트 릴리즈"
            }
        """.trimIndent()

        assertNull(
            AppUpdateParser.findAvailableUpdate(
                rawJson = json105,
                currentVersionCode = 101,
                skippedVersionCode = 105
            )
        )

        val update106 = AppUpdateParser.findAvailableUpdate(
            rawJson = json105.replace("105", "106").replace("1.0.5", "1.0.6"),
            currentVersionCode = 101,
            skippedVersionCode = 105
        )
        assertNotNull(update106)
        assertEquals(106, update106!!.versionCode)
    }

    @Test
    fun returnsNullForMalformedOrBlankJson() {
        assertNull(AppUpdateParser.parse(""))
        assertNull(AppUpdateParser.parse("   "))
        assertNull(AppUpdateParser.parse("{not-valid-json"))
        assertNull(AppUpdateParser.parse("[]"))
    }

    @Test
    fun returnsNullForInvalidVersionCodeOrApkUrl() {
        val blankUrl = """{"versionCode": 105, "versionName": "1.0.5", "apkUrl": ""}"""
        val nullUrl = """{"versionCode": 105, "versionName": "1.0.5", "apkUrl": null}"""
        val invalidScheme = """{"versionCode": 105, "versionName": "1.0.5", "apkUrl": "ftp://example.com/app.apk"}"""
        val whitespaceUrl = """{"versionCode": 105, "versionName": "1.0.5", "apkUrl": "https://example.com/my app.apk"}"""
        val zeroVersion = """{"versionCode": 0, "versionName": "1.0.0", "apkUrl": "https://example.com/app.apk"}"""
        val missingVersion = """{"versionName": "1.0.5", "apkUrl": "https://example.com/app.apk"}"""

        assertNull(AppUpdateParser.parse(blankUrl))
        assertNull(AppUpdateParser.parse(nullUrl))
        assertNull(AppUpdateParser.parse(invalidScheme))
        assertNull(AppUpdateParser.parse(whitespaceUrl))
        assertNull(AppUpdateParser.parse(zeroVersion))
        assertNull(AppUpdateParser.parse(missingVersion))
    }

    @Test
    fun handlesNullOrMissingOptionalFieldsGracefully() {
        val json = """
            {
              "versionCode": 110,
              "versionName": null,
              "apkUrl": "https://github.com/gpcs99/jiho-care/releases/download/v1.0.10/jiho-care-android.apk",
              "notes": null
            }
        """.trimIndent()

        val parsed = AppUpdateParser.parse(json)

        assertNotNull(parsed)
        assertEquals("1.0.110", parsed!!.versionName)
        assertEquals("", parsed.notes)
    }
}
