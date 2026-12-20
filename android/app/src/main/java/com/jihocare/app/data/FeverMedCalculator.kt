package com.jihocare.app.data

data class FeverMedGroupStatus(
    val medGroup: String,
    val medName: String,
    val lastTimeMs: Long?,
    val lastTimeStr: String,
    val nextAvailableMs: Long?,
    val nextTimeStr: String,
    val remainingMs: Long,
    val canTakeNow: Boolean,
    val isCrossDosingAvailable: Boolean,
    val badgeText: String
)

data class FeverMedStatus(
    val hasRecentLogs: Boolean,
    val acetaminophen: FeverMedGroupStatus,
    val ibuprofen: FeverMedGroupStatus
)

object FeverMedCalculator {
    const val GROUP_ACETAMINOPHEN = "acetaminophen"
    const val NAME_ACETAMINOPHEN = "아세트아미노펜"
    const val ACETA_SAME_INTERVAL_MS = 4 * 60 * 60_000L

    const val GROUP_IBUPROFEN = "ibuprofen"
    const val NAME_IBUPROFEN = "이부/덱시부프로펜"
    const val IBU_SAME_INTERVAL_MS = 6 * 60 * 60_000L

    const val CROSS_GROUP_INTERVAL_MS = 2 * 60 * 60_000L
    const val WINDOW_MS = 24 * 60 * 60_000L
    const val FUTURE_TOLERANCE_MS = 60_000L

    fun medNameFor(medGroup: String): String = when (medGroup) {
        GROUP_ACETAMINOPHEN -> NAME_ACETAMINOPHEN
        GROUP_IBUPROFEN -> NAME_IBUPROFEN
        else -> "해열제"
    }

    fun shortLabelFor(medGroup: String): String = when (medGroup) {
        GROUP_ACETAMINOPHEN -> "아세트"
        GROUP_IBUPROFEN -> "이부"
        else -> "해열제"
    }

    fun compute(
        healthLogs: List<HealthLog>,
        nowMs: Long = System.currentTimeMillis()
    ): FeverMedStatus {
        var lastAceta: HealthLog? = null
        var lastIbu: HealthLog? = null

        for (log in healthLogs) {
            if (log.type != "fever_med" || log.timeMs <= 0L) continue
            val ageMs = nowMs - log.timeMs
            if (ageMs !in -FUTURE_TOLERANCE_MS..WINDOW_MS) continue

            when (log.medGroup) {
                GROUP_ACETAMINOPHEN -> {
                    if (lastAceta == null || log.timeMs > lastAceta.timeMs) {
                        lastAceta = log
                    }
                }
                GROUP_IBUPROFEN -> {
                    if (lastIbu == null || log.timeMs > lastIbu.timeMs) {
                        lastIbu = log
                    }
                }
            }
        }

        return FeverMedStatus(
            hasRecentLogs = lastAceta != null || lastIbu != null,
            acetaminophen = buildGroupStatus(
                medGroup = GROUP_ACETAMINOPHEN,
                medName = NAME_ACETAMINOPHEN,
                sameIntervalMs = ACETA_SAME_INTERVAL_MS,
                sameLast = lastAceta,
                otherLast = lastIbu,
                nowMs = nowMs
            ),
            ibuprofen = buildGroupStatus(
                medGroup = GROUP_IBUPROFEN,
                medName = NAME_IBUPROFEN,
                sameIntervalMs = IBU_SAME_INTERVAL_MS,
                sameLast = lastIbu,
                otherLast = lastAceta,
                nowMs = nowMs
            )
        )
    }

    private fun buildGroupStatus(
        medGroup: String,
        medName: String,
        sameIntervalMs: Long,
        sameLast: HealthLog?,
        otherLast: HealthLog?,
        nowMs: Long
    ): FeverMedGroupStatus {
        val nextAvailableMs = listOfNotNull(
            sameLast?.timeMs?.plus(sameIntervalMs),
            otherLast?.timeMs?.plus(CROSS_GROUP_INTERVAL_MS)
        ).maxOrNull()

        val remainingMs = nextAvailableMs?.let { (it - nowMs).coerceAtLeast(0L) } ?: 0L
        val canTakeNow = remainingMs == 0L
        val isCrossDosingAvailable = canTakeNow &&
            otherLast != null &&
            (sameLast == null || otherLast.timeMs > sameLast.timeMs)

        val badgeText = when {
            !canTakeNow -> "⏳ ${TimeUtils.formatDuration(remainingMs)} 후 가능"
            isCrossDosingAvailable -> "✅ 지금 교차복용 가능"
            else -> "✅ 지금 복용 가능"
        }

        val lastTimeStr = sameLast?.let { log ->
            log.timeStr.ifBlank { TimeUtils.getTimeStr(log.timeMs) }
        }.orEmpty()
        val nextTimeStr = nextAvailableMs?.let { TimeUtils.getTimeStr(it) }.orEmpty()

        return FeverMedGroupStatus(
            medGroup = medGroup,
            medName = medName,
            lastTimeMs = sameLast?.timeMs,
            lastTimeStr = lastTimeStr,
            nextAvailableMs = nextAvailableMs,
            nextTimeStr = nextTimeStr,
            remainingMs = remainingMs,
            canTakeNow = canTakeNow,
            isCrossDosingAvailable = isCrossDosingAvailable,
            badgeText = badgeText
        )
    }
}
