package com.jihocare.app.widget

import android.content.Context
import android.content.SharedPreferences
import com.jihocare.app.data.CarePrefs
import java.util.UUID

interface UndoStorage {
    fun readEntriesJson(): String?
    fun writeEntriesJson(json: String)
    fun readSequence(): Long
    fun writeSequence(seq: Long)
}

internal class SharedPrefsUndoStorage(private val prefs: SharedPreferences) : UndoStorage {
    override fun readEntriesJson(): String? = prefs.getString(CarePrefs.KEY_UNDO_LEDGER, null)

    override fun writeEntriesJson(json: String) {
        // commit() guarantees durability before process death right after notification dispatch
        prefs.edit().putString(CarePrefs.KEY_UNDO_LEDGER, json).commit()
    }

    override fun readSequence(): Long = prefs.getLong(CarePrefs.KEY_UNDO_SEQUENCE, 0L)

    override fun writeSequence(seq: Long) {
        prefs.edit().putLong(CarePrefs.KEY_UNDO_SEQUENCE, seq).commit()
    }
}

class UndoRegistry internal constructor(
    private val storage: UndoStorage,
    private val lock: Any = Any()
) {

    constructor(context: Context) : this(
        storage = SharedPrefsUndoStorage(CarePrefs.getUndoPreferences(context)),
        lock = globalPrefsLock
    )

    sealed class ClaimResult {
        data class Claimed(val entry: UndoEntry) : ClaimResult()
        data class AlreadyHandled(val entry: UndoEntry) : ClaimResult()
        data class Expired(val entry: UndoEntry) : ClaimResult()
        data object NotFound : ClaimResult()
    }

    fun register(
        source: String,
        summary: String,
        targets: List<UndoTarget>,
        nowMs: Long = System.currentTimeMillis(),
        timeoutMs: Long = UNDO_TIMEOUT_MS
    ): UndoEntry? {
        if (targets.isEmpty()) return null
        val safeTimeoutMs = timeoutMs.coerceAtLeast(1_000L)

        return synchronized(lock) {
            val current = loadAndNormalizeLocked(nowMs)
            val nextSeq = (storage.readSequence() + 1L).let { if (it <= 0L) 1L else it }
            storage.writeSequence(nextSeq)

            val slot = ((nextSeq - 1L) % NOTI_ID_SPAN).toInt().coerceIn(0, NOTI_ID_SPAN - 1)
            val notificationId = NOTI_ID_BASE + slot
            val requestCode = REQ_CODE_BASE + slot
            val tokenSuffix = UUID.randomUUID().toString().replace("-", "").take(8)
            val undoToken = "${nowMs}_${nextSeq}_$tokenSuffix"

            val entry = UndoEntry(
                undoToken = undoToken,
                notificationId = notificationId,
                requestCode = requestCode,
                createdAtMs = nowMs,
                expiresAtMs = nowMs + safeTimeoutMs,
                status = UndoStatus.PENDING,
                source = source,
                summary = summary.trim(),
                targets = targets
            )

            val updated = pruneAndCap(current + entry, nowMs)
            storage.writeEntriesJson(UndoJsonCodec.entriesToJson(updated))
            entry
        }
    }

    fun findByToken(undoToken: String, nowMs: Long = System.currentTimeMillis()): UndoEntry? {
        val trimmed = undoToken.trim()
        if (trimmed.isEmpty()) return null
        return synchronized(lock) {
            loadAndNormalizeLocked(nowMs).firstOrNull { it.undoToken == trimmed }
        }
    }

    fun listEntries(nowMs: Long = System.currentTimeMillis()): List<UndoEntry> {
        return synchronized(lock) {
            loadAndNormalizeLocked(nowMs)
        }
    }

    fun latestActivePending(nowMs: Long = System.currentTimeMillis()): UndoEntry? {
        return synchronized(lock) {
            loadAndNormalizeLocked(nowMs).lastOrNull { entry ->
                entry.status == UndoStatus.PENDING && nowMs <= entry.expiresAtMs
            }
        }
    }

    fun tryClaimUndo(
        undoToken: String,
        nowMs: Long = System.currentTimeMillis()
    ): ClaimResult {
        val trimmed = undoToken.trim()
        if (trimmed.isEmpty()) return ClaimResult.NotFound

        return synchronized(lock) {
            val entries = UndoJsonCodec.entriesFromJson(storage.readEntriesJson()).toMutableList()
            val idx = entries.indexOfFirst { it.undoToken == trimmed }
            if (idx == -1) return@synchronized ClaimResult.NotFound

            val target = entries[idx]
            if (target.status == UndoStatus.UNDONE) {
                return@synchronized ClaimResult.AlreadyHandled(target)
            }

            if (target.status == UndoStatus.PROCESSING) {
                if (nowMs > target.expiresAtMs + PROCESSING_GRACE_MS) {
                    val expiredEntry = target.copy(status = UndoStatus.EXPIRED)
                    entries[idx] = expiredEntry
                    storage.writeEntriesJson(UndoJsonCodec.entriesToJson(pruneAndCap(normalizeEntries(entries, nowMs), nowMs)))
                    return@synchronized ClaimResult.Expired(expiredEntry)
                }
                return@synchronized ClaimResult.AlreadyHandled(target)
            }

            if (target.status == UndoStatus.EXPIRED || nowMs > target.expiresAtMs) {
                val expiredEntry = if (target.status != UndoStatus.EXPIRED) {
                    target.copy(status = UndoStatus.EXPIRED).also {
                        entries[idx] = it
                        storage.writeEntriesJson(UndoJsonCodec.entriesToJson(pruneAndCap(normalizeEntries(entries, nowMs), nowMs)))
                    }
                } else {
                    target
                }
                return@synchronized ClaimResult.Expired(expiredEntry)
            }

            val claimedEntry = target.copy(status = UndoStatus.PROCESSING)
            entries[idx] = claimedEntry
            storage.writeEntriesJson(UndoJsonCodec.entriesToJson(pruneAndCap(normalizeEntries(entries, nowMs), nowMs)))
            ClaimResult.Claimed(claimedEntry)
        }
    }

    fun markUndone(undoToken: String, nowMs: Long = System.currentTimeMillis()): Boolean {
        return updateStatus(undoToken, UndoStatus.UNDONE, nowMs)
    }

    fun markExpired(undoToken: String, nowMs: Long = System.currentTimeMillis()): Boolean {
        return updateStatus(undoToken, UndoStatus.EXPIRED, nowMs)
    }

    /**
     * Reverts a PROCESSING claim back to PENDING when a transient failure occurred
     * and the entry has not yet expired. Returns true if retry is still possible.
     */
    fun releaseClaimToPending(undoToken: String, nowMs: Long = System.currentTimeMillis()): Boolean {
        val trimmed = undoToken.trim()
        if (trimmed.isEmpty()) return false
        return synchronized(lock) {
            val entries = UndoJsonCodec.entriesFromJson(storage.readEntriesJson()).toMutableList()
            val idx = entries.indexOfFirst { it.undoToken == trimmed }
            if (idx == -1) return@synchronized false

            val existing = entries[idx]
            if (existing.status != UndoStatus.PROCESSING) return@synchronized false

            val canRetry = nowMs <= existing.expiresAtMs
            entries[idx] = existing.copy(
                status = if (canRetry) UndoStatus.PENDING else UndoStatus.EXPIRED
            )
            storage.writeEntriesJson(UndoJsonCodec.entriesToJson(pruneAndCap(entries, nowMs)))
            canRetry
        }
    }

    private fun updateStatus(undoToken: String, newStatus: UndoStatus, nowMs: Long): Boolean {
        val trimmed = undoToken.trim()
        if (trimmed.isEmpty()) return false
        return synchronized(lock) {
            val entries = UndoJsonCodec.entriesFromJson(storage.readEntriesJson()).toMutableList()
            val idx = entries.indexOfFirst { it.undoToken == trimmed }
            if (idx == -1) return@synchronized false

            entries[idx] = entries[idx].copy(status = newStatus)
            storage.writeEntriesJson(UndoJsonCodec.entriesToJson(pruneAndCap(entries, nowMs)))
            true
        }
    }

    private fun normalizeEntries(entries: List<UndoEntry>, nowMs: Long): List<UndoEntry> {
        return entries.map { entry ->
            val expiredPending = entry.status == UndoStatus.PENDING && nowMs > entry.expiresAtMs
            val staleProcessing = entry.status == UndoStatus.PROCESSING &&
                nowMs > entry.expiresAtMs + PROCESSING_GRACE_MS
            if (expiredPending || staleProcessing) {
                entry.copy(status = UndoStatus.EXPIRED)
            } else {
                entry
            }
        }
    }

    private fun loadAndNormalizeLocked(nowMs: Long): List<UndoEntry> {
        val raw = UndoJsonCodec.entriesFromJson(storage.readEntriesJson())
        val normalized = normalizeEntries(raw, nowMs)
        val mutated = normalized != raw
        val pruned = pruneAndCap(normalized, nowMs)
        if (mutated || pruned.size != raw.size) {
            storage.writeEntriesJson(UndoJsonCodec.entriesToJson(pruned))
        }
        return pruned
    }

    private fun isActiveEntry(entry: UndoEntry, nowMs: Long): Boolean = when (entry.status) {
        UndoStatus.PENDING -> nowMs <= entry.expiresAtMs
        UndoStatus.PROCESSING -> nowMs <= entry.expiresAtMs + PROCESSING_GRACE_MS
        UndoStatus.UNDONE, UndoStatus.EXPIRED -> false
    }

    private fun pruneAndCap(entries: List<UndoEntry>, nowMs: Long): List<UndoEntry> {
        val normalized = normalizeEntries(entries, nowMs)
        val fresh = normalized.filter { entry ->
            isActiveEntry(entry, nowMs) || (nowMs - entry.createdAtMs) <= RETENTION_MS
        }
        if (fresh.size <= MAX_ENTRIES) return fresh

        // Prefer dropping oldest completed/expired entries first while keeping active ones
        val active = fresh.filter { isActiveEntry(it, nowMs) }
        val inactive = fresh.filterNot { isActiveEntry(it, nowMs) }
        if (active.size >= MAX_ENTRIES) {
            return active.takeLast(MAX_ENTRIES)
        }
        val keepInactiveCount = (MAX_ENTRIES - active.size).coerceAtLeast(0)
        val keptInactive = inactive.takeLast(keepInactiveCount)
        return (keptInactive + active).sortedBy { it.createdAtMs }
    }

    companion object {
        private val globalPrefsLock = Any()

        const val UNDO_TIMEOUT_MS = 9_000L
        const val PROCESSING_GRACE_MS = 30_000L
        const val MAX_ENTRIES = 20
        const val NOTI_ID_BASE = 5000
        const val NOTI_ID_SPAN = 1000
        const val REQ_CODE_BASE = 50000
        const val REQ_CODE_SPAN = 1000
        internal const val RETENTION_MS = 10 * 60_000L
    }
}
