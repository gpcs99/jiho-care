import { MAX_LOGS } from '../config.js';
import { appState, buildCareEvent, getCurrentRole, runBoardTransaction, saveState } from '../state.js';
import { showToast } from '../ui/toast.js';
import { formatDuration, formatTimeFromDate, getTimeStr, getTodayKey, toTimeInputValue } from '../utils.js';

let editingSleepLogId = null;
let lastSleepTs = 0;

function nextSleepTs() {
  const ts = Date.now();
  lastSleepTs = ts > lastSleepTs ? ts : lastSleepTs + 1;
  return lastSleepTs;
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

export function toggleSleep() {
  const nowMs = nextSleepTs();
  const timeStr = getTimeStr();
  const dateKey = getTodayKey();
  const role = getCurrentRole();

  return runBoardTransaction((state) => {
    const curSleep = state.sleepState || { isSleeping: false, startTime: null, startStr: '' };
    if (!curSleep.isSleeping) {
      return {
        sleepState: {
          isSleeping: true,
          startTime: nowMs,
          startStr: timeStr
        },
        lastEvent: buildCareEvent('sleep', '🌙 지호 수면 시작', `${timeStr} · ${role}`, role)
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

    return {
      sleepState: { isSleeping: false, startTime: null, startStr: '' },
      sleepLogs: [newLog, ...(state.sleepLogs || [])].slice(0, MAX_LOGS),
      lastEvent: buildCareEvent('sleep', '☀️ 지호 기상', `${timeStr} (${durationStr}) · ${role}`, role)
    };
  }).then((res) => {
    if (!res) return res;
    if (res.sleepState?.isSleeping) {
      const targetStartTime = res.sleepState.startTime;
      showToast(`🌙 수면 시작 기록됨 (${res.sleepState.startStr || timeStr})`, {
        type: 'success',
        actionLabel: '되돌리기',
        onAction: () => undoSleepStart(targetStartTime)
      });
    } else if (res.sleepLogs && res.sleepLogs[0]?.id === nowMs) {
      const created = res.sleepLogs[0];
      showToast(`☀️ 기상 기록됨 (${created.durationStr})`, {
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
}

export function closeSleepEditModal() {
  document.getElementById('sleepEditModal').classList.add('hidden');
  editingSleepLogId = null;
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

  closeSleepEditModal();
  saveState(['sleepLogs']);
}
