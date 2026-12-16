import { MAX_LOGS } from '../config.js';
import { appState, emitCareEvent, getCurrentRole, saveState } from '../state.js';
import { formatDuration, formatTimeFromDate, getTimeStr, getTodayKey, toTimeInputValue } from '../utils.js';

let editingSleepLogId = null;

export function toggleSleep() {
  if (!appState.sleepState) {
    appState.sleepState = { isSleeping: false, startTime: null, startStr: '' };
  }
  if (!appState.sleepLogs) {
    appState.sleepLogs = [];
  }

  if (!appState.sleepState.isSleeping) {
    const nowMs = Date.now();
    const startStr = getTimeStr();
    appState.sleepState = {
      isSleeping: true,
      startTime: nowMs,
      startStr
    };
    const role = getCurrentRole();
    emitCareEvent('sleep', '🌙 지호 수면 시작', `${startStr} · ${role}`, role);
    saveState();
  } else {
    const endMs = Date.now();
    const endStr = getTimeStr();
    const startMs = appState.sleepState.startTime || endMs;
    const startStr = appState.sleepState.startStr || endStr;
    const durationMs = Math.max(0, endMs - startMs);
    const durationStr = formatDuration(durationMs);

    const role = getCurrentRole();
    appState.sleepLogs.unshift({
      id: endMs,
      startTime: startMs,
      endTime: endMs,
      startStr,
      endStr,
      durationMs,
      durationStr,
      dateKey: getTodayKey(),
      who: role
    });
    if (appState.sleepLogs.length > MAX_LOGS) appState.sleepLogs.pop();

    appState.sleepState = { isSleeping: false, startTime: null, startStr: '' };
    emitCareEvent('sleep', '☀️ 지호 기상', `${endStr} (${durationStr}) · ${role}`, role);
    saveState();
  }
}

export function deleteSleepLog(id) {
  if (confirm('이 수면 기록을 삭제할까요?')) {
    appState.sleepLogs = (appState.sleepLogs || []).filter(log => log.id !== id);
    saveState();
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
    saveState();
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
  saveState();
}
