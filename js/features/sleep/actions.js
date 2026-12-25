import { MAX_LOGS } from '../../config.js';
import { appState, buildCareEvent, getCurrentRole, runBoardTransaction, saveState } from '../../state.js';
import { closeManagedModal, openManagedModal } from '../../ui/modalManager.js';
import { showToast } from '../../ui/toast.js';
import { buildDateKey, formatDateTimeLabel, formatDuration, formatTimeFromDate, getTimeStr, getTodayKey, toTimeInputValue } from '../../utils.js';
import { formatVoiceRangeTime } from '../voice/summaryFormatter.js';

const MAX_SLEEP_DURATION_MS = 18 * 60 * 60 * 1000;

let editingSleepLogId = null;
let lastSleepTs = 0;

function nextSleepTs() {
  const ts = Date.now();
  lastSleepTs = ts > lastSleepTs ? ts : lastSleepTs + 1;
  return lastSleepTs;
}

export function sortSleepLogsDesc(logs) {
  const list = Array.isArray(logs) ? [...logs] : [];
  return list.sort((a, b) => (Number(b?.endTime) || Number(b?.id) || 0) - (Number(a?.endTime) || Number(a?.id) || 0));
}

export function undoSleepStart(startTime) {
  return runBoardTransaction((state) => {
    const curSleep = state.sleepState || { isSleeping: false, startTime: null, startStr: '' };
    if (!curSleep.isSleeping || curSleep.startTime !== startTime) return null;
    return {
      sleepState: { isSleeping: false, startTime: null, startStr: '' }
    };
  }).then((res) => {
    if (res) {
      showToast('방금 기록을 취소했어요', { type: 'info', durationMs: 2500 });
    }
    return res;
  });
}

export function undoSleepEnd(logId, prevStartTime, prevStartStr) {
  return runBoardTransaction((state) => {
    const currentLogs = state.sleepLogs || [];
    const nextLogs = currentLogs.filter(log => log.id !== logId);
    if (nextLogs.length === currentLogs.length) return null;
    const nextSleepState = state.sleepState?.isSleeping
      ? state.sleepState
      : {
          isSleeping: true,
          startTime: prevStartTime,
          startStr: prevStartStr
        };
    return {
      sleepLogs: nextLogs,
      sleepState: nextSleepState
    };
  }).then((res) => {
    if (res) {
      showToast('방금 기록을 취소했어요', { type: 'info', durationMs: 2500 });
    }
    return res;
  });
}

export function undoSleepStartAdjust(expectedStartTime, prevStartTime, prevStartStr) {
  return runBoardTransaction((state) => {
    const curSleep = state.sleepState || { isSleeping: false, startTime: null, startStr: '' };
    if (!curSleep.isSleeping || curSleep.startTime !== expectedStartTime) return null;
    return {
      sleepState: {
        isSleeping: true,
        startTime: prevStartTime,
        startStr: prevStartStr
      }
    };
  }).then((res) => {
    if (res) {
      showToast('수면 시작 시간을 원래대로 되돌렸어요', { type: 'info', durationMs: 2500 });
    }
    return res;
  });
}

export function undoSleepRangeLog(logId) {
  return runBoardTransaction((state) => {
    const currentLogs = state.sleepLogs || [];
    const nextLogs = currentLogs.filter(log => log.id !== logId);
    if (nextLogs.length === currentLogs.length) return null;
    return {
      sleepLogs: nextLogs
    };
  }).then((res) => {
    if (res) {
      showToast('방금 기록을 취소했어요', { type: 'info', durationMs: 2500 });
    }
    return res;
  });
}

export function startSleepAt(startMs, options = {}) {
  const rawMs = Number(startMs);
  if (!Number.isFinite(rawMs)) return Promise.resolve(null);
  const safeStartMs = Math.min(rawMs, Date.now());
  const startDate = new Date(safeStartMs);
  const startStr = formatTimeFromDate(startDate);
  const startDateKey = buildDateKey(startDate);
  const startTimeLabel = formatDateTimeLabel(startDateKey, startStr);
  const role = getCurrentRole();

  let adjustedFrom = null;
  let startedFresh = false;
  let lastEventId = null;

  return runBoardTransaction((state) => {
    startedFresh = false;
    adjustedFrom = null;
    lastEventId = null;
    const curSleep = state.sleepState || { isSleeping: false, startTime: null, startStr: '' };
    if (!curSleep.isSleeping) {
      startedFresh = true;
      const evt = buildCareEvent('sleep', '🌙 지호 수면 시작', `${startStr} · ${role}`, role);
      lastEventId = evt.id;
      return {
        sleepState: {
          isSleeping: true,
          startTime: safeStartMs,
          startStr
        },
        lastEvent: evt
      };
    }

    adjustedFrom = {
      prevStartTime: curSleep.startTime,
      prevStartStr: curSleep.startStr || ''
    };
    return {
      sleepState: {
        isSleeping: true,
        startTime: safeStartMs,
        startStr
      }
    };
  }).then((res) => {
    if (!res) return res;
    if (typeof options.onUndoMeta === 'function') {
      if (startedFresh) {
        options.onUndoMeta({
          domain: 'sleep_start',
          recordId: safeStartMs,
          eventId: lastEventId || safeStartMs,
          dateKey: startDateKey,
          timeStr: startStr,
          adjusted: false,
          prevSleepState: { isSleeping: false, startTime: null, startStr: '' }
        });
      } else if (adjustedFrom) {
        options.onUndoMeta({
          domain: 'sleep_start',
          recordId: safeStartMs,
          eventId: safeStartMs,
          dateKey: startDateKey,
          timeStr: startStr,
          adjusted: true,
          prevSleepState: {
            isSleeping: true,
            startTime: adjustedFrom.prevStartTime ?? null,
            startStr: adjustedFrom.prevStartStr || ''
          }
        });
      }
    }
    if (options.silentToast) return res;
    if (startedFresh) {
      showToast(`🌙 수면 시작 기록됨 (${startTimeLabel})`, {
        type: 'success',
        actionLabel: '되돌리기',
        onAction: () => undoSleepStart(safeStartMs)
      });
    } else if (adjustedFrom) {
      const { prevStartTime, prevStartStr } = adjustedFrom;
      showToast(`🌙 수면 시작 시간을 ${startTimeLabel}으로 수정했어요`, {
        type: 'success',
        actionLabel: '되돌리기',
        onAction: () => undoSleepStartAdjust(safeStartMs, prevStartTime, prevStartStr)
      });
    }
    return res;
  });
}

export function endSleepAt(endMs, options = {}) {
  const rawMs = Number(endMs);
  if (!Number.isFinite(rawMs)) return Promise.resolve(null);
  const safeEndMs = Math.min(rawMs, Date.now());
  const endStr = formatTimeFromDate(new Date(safeEndMs));
  const dateKey = buildDateKey(new Date(safeEndMs));
  const role = getCurrentRole();
  const who = options.whoSuffix ? `${role}${options.whoSuffix}` : role;
  const logId = nextSleepTs();

  let rejectReason = null;
  let rejectMeta = null;
  let createdLog = null;
  let lastEventId = null;

  return runBoardTransaction((state) => {
    rejectReason = null;
    rejectMeta = null;
    createdLog = null;
    lastEventId = null;
    const curSleep = state.sleepState || { isSleeping: false, startTime: null, startStr: '' };
    if (!curSleep.isSleeping) {
      rejectReason = 'not_sleeping';
      return null;
    }

    const startMs = Number(curSleep.startTime) || safeEndMs;
    const startStr = curSleep.startStr || formatTimeFromDate(new Date(startMs));
    if (safeEndMs < startMs) {
      rejectReason = 'before_start';
      rejectMeta = { startStr };
      return null;
    }

    const durationMs = Math.max(0, safeEndMs - startMs);
    const durationStr = formatDuration(durationMs);
    const newLog = {
      id: logId,
      startTime: startMs,
      endTime: safeEndMs,
      startStr,
      endStr,
      durationMs,
      durationStr,
      dateKey,
      who
    };
    createdLog = newLog;
    const evt = buildCareEvent('sleep', '☀️ 지호 기상', `${endStr} (${durationStr}) · ${role}`, role);
    lastEventId = evt.id;

    return {
      sleepState: { isSleeping: false, startTime: null, startStr: '' },
      sleepLogs: sortSleepLogsDesc([newLog, ...(state.sleepLogs || [])]).slice(0, MAX_LOGS),
      lastEvent: evt
    };
  }).then((res) => {
    if (!res && rejectReason === 'not_sleeping') {
      showToast("진행 중인 수면이 없어요. '2시부터 4시까지 잤어'처럼 시작과 끝 시간을 함께 말씀해 주세요.", {
        type: 'info',
        durationMs: 5000
      });
      return null;
    }
    if (!res && rejectReason === 'before_start') {
      showToast(`기상 시각(${endStr})이 수면 시작(${rejectMeta?.startStr || ''})보다 빨라요. 수면 기록을 확인해 주세요.`, {
        type: 'error',
        durationMs: 5000
      });
      return null;
    }
    if (res && createdLog && typeof options.onUndoMeta === 'function') {
      options.onUndoMeta({
        domain: 'sleep_end',
        recordId: createdLog.id,
        eventId: lastEventId || createdLog.id,
        dateKey: createdLog.dateKey,
        timeStr: createdLog.endStr,
        startStr: createdLog.startStr,
        durationStr: createdLog.durationStr,
        prevSleepState: {
          isSleeping: true,
          startTime: createdLog.startTime,
          startStr: createdLog.startStr
        }
      });
    }
    if (res && createdLog && !options.silentToast) {
      const endTimeLabel = formatDateTimeLabel(createdLog.dateKey, createdLog.endStr);
      showToast(`☀️ 기상 기록됨 (${endTimeLabel} · ${createdLog.durationStr})`, {
        type: 'success',
        actionLabel: '되돌리기',
        onAction: () => undoSleepEnd(createdLog.id, createdLog.startTime, createdLog.startStr)
      });
    }
    return res;
  });
}

export function recordSleepRange(startMs, endMs, options = {}) {
  const safeStartMs = Number(startMs);
  const safeEndMs = Number(endMs);
  const nowMs = Date.now();
  if (
    !Number.isFinite(safeStartMs) ||
    !Number.isFinite(safeEndMs) ||
    safeEndMs <= safeStartMs ||
    safeEndMs - safeStartMs > MAX_SLEEP_DURATION_MS ||
    safeEndMs > nowMs + 60000
  ) {
    showToast('수면 구간 시간을 다시 확인해 주세요. (최대 18시간 이내)', {
      type: 'error',
      durationMs: 4500
    });
    return Promise.resolve(null);
  }

  const clampedEndMs = Math.min(safeEndMs, nowMs);
  const durationMs = Math.max(0, clampedEndMs - safeStartMs);
  if (durationMs < 60000) {
    showToast('수면 시간은 1분 이상으로 말씀해 주세요.', {
      type: 'error',
      durationMs: 4000
    });
    return Promise.resolve(null);
  }

  const startDate = new Date(safeStartMs);
  const endDate = new Date(clampedEndMs);
  const startStr = formatTimeFromDate(startDate);
  const endStr = formatTimeFromDate(endDate);
  const startDateKey = buildDateKey(startDate);
  const durationStr = formatDuration(durationMs);
  const dateKey = buildDateKey(endDate);
  const role = getCurrentRole();
  const who = options.whoSuffix ? `${role}${options.whoSuffix}` : role;
  const logId = nextSleepTs();

  let overlapStartStr = null;
  let lastEventId = null;

  return runBoardTransaction((state) => {
    overlapStartStr = null;
    lastEventId = null;
    const curSleep = state.sleepState || { isSleeping: false, startTime: null, startStr: '' };
    if (curSleep.isSleeping && curSleep.startTime && clampedEndMs > curSleep.startTime) {
      overlapStartStr = curSleep.startStr || formatTimeFromDate(new Date(curSleep.startTime));
      return null;
    }

    const newLog = {
      id: logId,
      startTime: safeStartMs,
      endTime: clampedEndMs,
      startStr,
      endStr,
      durationMs,
      durationStr,
      dateKey,
      who
    };
    const evt = buildCareEvent('sleep', '😴 지호 수면 기록', `${startStr} ~ ${endStr} (${durationStr}) · ${role}`, role);
    lastEventId = evt.id;

    return {
      sleepLogs: sortSleepLogsDesc([newLog, ...(state.sleepLogs || [])]).slice(0, MAX_LOGS),
      lastEvent: evt
    };
  }).then((res) => {
    if (!res && overlapStartStr !== null) {
      showToast(`현재 수면 중(${overlapStartStr}~)과 시간이 겹쳐 기록하지 않았어요.`, {
        type: 'error',
        durationMs: 5000
      });
      return null;
    }
    if (res && typeof options.onUndoMeta === 'function') {
      options.onUndoMeta({
        domain: 'sleep_range',
        recordId: logId,
        eventId: lastEventId || logId,
        isRange: true,
        dateKey,
        startDateKey,
        startStr,
        endStr,
        durationStr
      });
    }
    if (res && !options.silentToast) {
      const rangeLabel = formatVoiceRangeTime(startStr, endStr, startDateKey, dateKey);
      showToast(`😴 수면 기록됨 (${rangeLabel} · ${durationStr})`, {
        type: 'success',
        actionLabel: '되돌리기',
        onAction: () => undoSleepRangeLog(logId)
      });
    }
    return res;
  });
}

export function toggleSleep(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const nowMs = nextSleepTs();
  const timeStr = getTimeStr();
  const dateKey = getTodayKey();
  const role = getCurrentRole();

  let undoMeta = null;

  return runBoardTransaction((state) => {
    undoMeta = null;
    const curSleep = state.sleepState || { isSleeping: false, startTime: null, startStr: '' };
    if (!curSleep.isSleeping) {
      const evt = buildCareEvent('sleep', '🌙 지호 수면 시작', `${timeStr} · ${role}`, role);
      undoMeta = {
        domain: 'sleep_start',
        recordId: nowMs,
        eventId: evt.id,
        dateKey,
        timeStr,
        prevSleepState: { isSleeping: false, startTime: null, startStr: '' }
      };
      return {
        sleepState: {
          isSleeping: true,
          startTime: nowMs,
          startStr: timeStr
        },
        lastEvent: evt
      };
    }

    const startMs = curSleep.startTime || nowMs;
    const startStr = curSleep.startStr || timeStr;
    const durationMs = Math.max(0, nowMs - startMs);
    const durationStr = formatDuration(durationMs);

    const newLog = {
      id: nowMs,
      startTime: startMs,
      endTime: nowMs,
      startStr,
      endStr: timeStr,
      durationMs,
      durationStr,
      dateKey,
      who: role
    };
    const evt = buildCareEvent('sleep', '☀️ 지호 기상', `${timeStr} (${durationStr}) · ${role}`, role);
    undoMeta = {
      domain: 'sleep_end',
      recordId: nowMs,
      eventId: evt.id,
      dateKey,
      timeStr,
      startStr,
      durationStr,
      prevSleepState: { isSleeping: true, startTime: startMs, startStr }
    };

    return {
      sleepState: { isSleeping: false, startTime: null, startStr: '' },
      sleepLogs: sortSleepLogsDesc([newLog, ...(state.sleepLogs || [])]).slice(0, MAX_LOGS),
      lastEvent: evt
    };
  }).then((res) => {
    if (!res) return res;
    if (undoMeta && typeof opts.onUndoMeta === 'function') {
      opts.onUndoMeta(undoMeta);
    }
    if (opts.silentToast) return res;
    if (res.sleepState?.isSleeping) {
      const targetStartTime = res.sleepState.startTime;
      showToast(`🌙 수면 시작 기록됨 (${res.sleepState.startStr || timeStr})`, {
        type: 'success',
        actionLabel: '되돌리기',
        onAction: () => undoSleepStart(targetStartTime)
      });
    } else if (res.sleepLogs && res.sleepLogs[0]?.id === nowMs) {
      const created = res.sleepLogs[0];
      showToast(`☀️ 기상 기록됨 (${created.endStr || timeStr} · ${created.durationStr})`, {
        type: 'success',
        actionLabel: '되돌리기',
        onAction: () => undoSleepEnd(created.id, created.startTime, created.startStr)
      });
    }
    return res;
  });
}

export function deleteSleepLog(id) {
  if (confirm('이 수면 기록을 삭제할까요?')) {
    appState.sleepLogs = (appState.sleepLogs || []).filter(log => log.id !== id);
    saveState(['sleepLogs']);
  }
}

export function openSleepStartEdit() {
  if (!appState.sleepState?.isSleeping) return;
  editingSleepLogId = 'ACTIVE';
  document.getElementById('sleepEditModalTitle').textContent = '수면 시작 시간 수정';
  document.getElementById('sleepEditStartInput').value = toTimeInputValue(appState.sleepState.startTime);
  document.getElementById('sleepEditEndGroup').classList.add('hidden');
  document.getElementById('sleepEditModal').classList.remove('hidden');
  openManagedModal('sleepEditModal');
}

export function openSleepLogEdit(id) {
  const log = (appState.sleepLogs || []).find(l => l.id === id);
  if (!log) return;
  editingSleepLogId = id;
  document.getElementById('sleepEditModalTitle').textContent = '수면 기록 시간 수정';
  document.getElementById('sleepEditStartInput').value = toTimeInputValue(log.startTime);
  document.getElementById('sleepEditEndInput').value = toTimeInputValue(log.endTime);
  document.getElementById('sleepEditEndGroup').classList.remove('hidden');
  document.getElementById('sleepEditModal').classList.remove('hidden');
  openManagedModal('sleepEditModal');
}

export function closeSleepEditModalDom() {
  document.getElementById('sleepEditModal')?.classList.add('hidden');
  editingSleepLogId = null;
}

export function closeSleepEditModal() {
  closeManagedModal('sleepEditModal');
}

export function saveSleepEdit() {
  const startVal = document.getElementById('sleepEditStartInput').value;
  if (!startVal) return;
  const [sh, sm] = startVal.split(':').map(Number);

  if (editingSleepLogId === 'ACTIVE') {
    const base = new Date(appState.sleepState.startTime || Date.now());
    base.setHours(sh, sm, 0, 0);
    if (base.getTime() > Date.now()) {
      base.setDate(base.getDate() - 1);
    }
    appState.sleepState.startTime = base.getTime();
    appState.sleepState.startStr = formatTimeFromDate(base);
    closeSleepEditModal();
    saveState(['sleepState']);
    return;
  }

  const log = (appState.sleepLogs || []).find(l => l.id === editingSleepLogId);
  const endVal = document.getElementById('sleepEditEndInput').value;
  if (!log || !endVal) return;
  const [eh, em] = endVal.split(':').map(Number);

  const startD = new Date(log.startTime || Date.now());
  startD.setHours(sh, sm, 0, 0);
  const endD = new Date(log.endTime || startD.getTime());
  endD.setHours(eh, em, 0, 0);
  if (endD.getTime() < startD.getTime()) {
    endD.setDate(endD.getDate() + 1);
  }

  log.startTime = startD.getTime();
  log.endTime = endD.getTime();
  log.startStr = formatTimeFromDate(startD);
  log.endStr = formatTimeFromDate(endD);
  log.durationMs = Math.max(0, log.endTime - log.startTime);
  log.durationStr = formatDuration(log.durationMs);
  appState.sleepLogs = sortSleepLogsDesc(appState.sleepLogs);

  closeSleepEditModal();
  saveState(['sleepLogs']);
}
