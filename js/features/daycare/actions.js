import { MAX_LOGS, ROLES } from '../../config.js';
import { appState, buildCareEvent, getCurrentRole, runBoardTransaction, saveState } from '../../state.js';
import { closeManagedModal, openManagedModal } from '../../ui/modalManager.js';
import { showToast } from '../../ui/toast.js';
import {
  buildDateKey,
  formatDateTimeLabel,
  formatTime24ToKo,
  formatTimeFromDate,
  getTimeStr,
  getTodayKey,
  parseKoTimeTo24
} from '../../utils.js';
import {
  computeStatusFromLogs,
  extractOutingMemo,
  findPriorOutingMemoForDate,
  hasDuplicateActionLog,
  sortActionLogsDesc
} from './helpers.js';

export { computeStatusFromLogs, extractOutingMemo, sortActionLogsDesc };

let editingActionLogId = null;
let lastActionId = 0;
const ACTION_STATUS_FIELDS = ['logs', 'currentStatus', 'currentStatusSub', 'isAtDaycare', 'isOuting', 'outingMemo'];

function nextActionId() {
  const ts = Date.now();
  lastActionId = ts > lastActionId ? ts : lastActionId + 1;
  return lastActionId;
}

function resolveEntryDate(customTimeMs) {
  const ts = Number(customTimeMs);
  return Number.isFinite(ts) && ts > 0 ? new Date(ts) : new Date();
}

export function recalcStatusFromLogs() {
  Object.assign(appState, computeStatusFromLogs(appState.logs));
}

export function undoActionRecord(entryId) {
  return runBoardTransaction((state) => {
    const currentLogs = state.logs || [];
    const nextLogs = currentLogs.filter(log => log.id !== entryId);
    if (nextLogs.length === currentLogs.length) return null;
    return {
      logs: nextLogs,
      ...computeStatusFromLogs(nextLogs)
    };
  }).then((res) => {
    if (res) {
      showToast('방금 기록을 취소했어요', { type: 'info', durationMs: 2500 });
    }
    return res;
  });
}

export function recordAction(label, icon, overrides = {}) {
  const hasExplicitTime = Number.isFinite(Number(overrides.timeMs)) && Number(overrides.timeMs) > 0;
  const entryDate = resolveEntryDate(overrides.timeMs);
  const time = formatTimeFromDate(entryDate);
  const dateKey = buildDateKey(entryDate);
  const todayKey = getTodayKey();
  const timeLabel = formatDateTimeLabel(dateKey, time, todayKey);
  const role = getCurrentRole();
  const who = overrides.whoSuffix ? `${role}${overrides.whoSuffix}` : role;
  const entryId = nextActionId();
  const text = `${icon} ${label}`;
  const lastEvent = buildCareEvent('daycare', text, `${timeLabel} · ${role}`, role);

  return runBoardTransaction((state) => {
    const nextLogs = sortActionLogsDesc([
      { id: entryId, text, who, time, dateKey },
      ...(state.logs || [])
    ]).slice(0, MAX_LOGS);

    if (hasExplicitTime || overrides.recomputeStatus) {
      return {
        ...computeStatusFromLogs(nextLogs, todayKey),
        logs: nextLogs,
        lastEvent
      };
    }

    return {
      isAtDaycare: overrides.isAtDaycare !== undefined ? overrides.isAtDaycare : Boolean(state.isAtDaycare),
      isOuting: overrides.isOuting !== undefined ? overrides.isOuting : Boolean(state.isOuting),
      outingMemo: overrides.outingMemo !== undefined ? overrides.outingMemo : (state.outingMemo || ''),
      currentStatus: text,
      currentStatusSub: `${time} · ${who}님이 확인함`,
      logs: nextLogs,
      lastEvent
    };
  });
}

export function recordDaycareAt(isDropoff, options = {}) {
  const hasExplicitTime = Number.isFinite(Number(options.timeMs)) && Number(options.timeMs) > 0;
  const entryDate = resolveEntryDate(options.timeMs);
  const time = formatTimeFromDate(entryDate);
  const dateKey = buildDateKey(entryDate);
  const todayKey = getTodayKey();
  const timeLabel = formatDateTimeLabel(dateKey, time, todayKey);
  const role = getCurrentRole();
  const who = options.whoSuffix ? `${role}${options.whoSuffix}` : role;
  const entryId = nextActionId();
  const label = isDropoff ? '어린이집 등원 완료' : '어린이집 하원 완료';
  const icon = isDropoff ? '🎒' : '🏡';
  const text = `${icon} ${label}`;

  let skipReason = null;
  let lastEventId = null;

  return runBoardTransaction((state) => {
    skipReason = null;
    lastEventId = null;
    if (!hasExplicitTime && Boolean(state.isAtDaycare) === Boolean(isDropoff)) {
      skipReason = isDropoff ? 'already_dropoff' : 'already_pickup';
      return null;
    }

    if (hasExplicitTime && hasDuplicateActionLog(state.logs, { dateKey, text, time })) {
      skipReason = 'duplicate';
      return null;
    }

    const nextLogs = sortActionLogsDesc([
      { id: entryId, text, who, time, dateKey },
      ...(state.logs || [])
    ]).slice(0, MAX_LOGS);
    const evt = buildCareEvent('daycare', text, `${timeLabel} · ${role}`, role);
    lastEventId = evt.id;

    return {
      ...computeStatusFromLogs(nextLogs, todayKey),
      logs: nextLogs,
      lastEvent: evt
    };
  }).then((res) => {
    if (!res && skipReason && !options.silentToast) {
      if (skipReason === 'duplicate') {
        showToast(`같은 시각(${timeLabel})에 동일한 기록이 이미 있어요`, { type: 'info', durationMs: 3500 });
      } else if (skipReason === 'already_dropoff') {
        showToast('이미 어린이집 등원 상태예요', { type: 'info', durationMs: 3000 });
      } else if (skipReason === 'already_pickup') {
        showToast('이미 하원 상태예요', { type: 'info', durationMs: 3000 });
      }
      return null;
    }
    if (res && typeof options.onUndoMeta === 'function') {
      options.onUndoMeta({
        domain: 'daycare',
        recordId: entryId,
        eventId: lastEventId || entryId,
        dateKey,
        timeStr: time
      });
    }
    if (res && !options.silentToast) {
      showToast(`${text} (${timeLabel})`, {
        type: 'success',
        actionLabel: '되돌리기',
        onAction: () => undoActionRecord(entryId)
      });
    }
    return res;
  });
}

export function recordOutingAt(isStart, customMemo = '', options = {}) {
  const hasExplicitTime = Number.isFinite(Number(options.timeMs)) && Number(options.timeMs) > 0;
  const entryDate = resolveEntryDate(options.timeMs);
  const time = formatTimeFromDate(entryDate);
  const dateKey = buildDateKey(entryDate);
  const todayKey = getTodayKey();
  const timeLabel = formatDateTimeLabel(dateKey, time, todayKey);
  const role = getCurrentRole();
  const who = options.whoSuffix ? `${role}${options.whoSuffix}` : role;
  const entryId = nextActionId();
  const inputMemo = String(customMemo || '').trim();

  let skipReason = null;
  let recordedText = '';
  let lastEventId = null;

  return runBoardTransaction((state) => {
    skipReason = null;
    recordedText = '';
    lastEventId = null;

    if (isStart) {
      if (!hasExplicitTime && state.isOuting && !inputMemo) {
        skipReason = 'already_outing';
        return null;
      }
      const label = inputMemo ? `지호랑 외출 중 (${inputMemo})` : '지호랑 외출 중';
      recordedText = `🚶‍♂️ ${label}`;
    } else {
      if (!hasExplicitTime && !state.isOuting) {
        skipReason = 'not_outing';
        return null;
      }
      const prevMemo = dateKey === todayKey
        ? (state.isOuting ? (state.outingMemo || '') : findPriorOutingMemoForDate(state.logs, dateKey, time))
        : findPriorOutingMemoForDate(state.logs, dateKey, time);
      const suffix = prevMemo ? ` (${prevMemo})` : '';
      recordedText = `🏠 지호랑 집 도착${suffix}`;
    }

    if (hasExplicitTime && hasDuplicateActionLog(state.logs, { dateKey, text: recordedText, time })) {
      skipReason = 'duplicate';
      return null;
    }

    const nextLogs = sortActionLogsDesc([
      { id: entryId, text: recordedText, who, time, dateKey },
      ...(state.logs || [])
    ]).slice(0, MAX_LOGS);
    const evt = buildCareEvent('daycare', recordedText, `${timeLabel} · ${role}`, role);
    lastEventId = evt.id;

    return {
      ...computeStatusFromLogs(nextLogs, todayKey),
      logs: nextLogs,
      lastEvent: evt
    };
  }).then((res) => {
    if (!res && skipReason && !options.silentToast) {
      if (skipReason === 'duplicate') {
        showToast(`같은 시각(${timeLabel})에 동일한 기록이 이미 있어요`, { type: 'info', durationMs: 3500 });
      } else if (skipReason === 'already_outing') {
        showToast('이미 외출 중 상태예요', { type: 'info', durationMs: 3000 });
      } else if (skipReason === 'not_outing') {
        showToast('현재 외출 중이 아니에요', { type: 'info', durationMs: 3000 });
      }
      return null;
    }
    if (res && typeof options.onUndoMeta === 'function') {
      options.onUndoMeta({
        domain: 'daycare',
        recordId: entryId,
        eventId: lastEventId || entryId,
        dateKey,
        timeStr: time
      });
    }
    if (res && !options.silentToast) {
      showToast(`${recordedText} (${timeLabel})`, {
        type: 'success',
        actionLabel: '되돌리기',
        onAction: () => undoActionRecord(entryId)
      });
    }
    return res;
  });
}

export function toggleDaycare() {
  const time = getTimeStr();
  const role = getCurrentRole();
  const dateKey = getTodayKey();
  const entryId = nextActionId();
  let recordedText = '';

  return runBoardTransaction((state) => {
    const nextIsAtDaycare = !state.isAtDaycare;
    const label = nextIsAtDaycare ? '어린이집 등원 완료' : '어린이집 하원 완료';
    const icon = nextIsAtDaycare ? '🎒' : '🏡';
    const text = `${icon} ${label}`;
    recordedText = text;
    const nextLogs = sortActionLogsDesc([
      { id: entryId, text, who: role, time, dateKey },
      ...(state.logs || [])
    ]).slice(0, MAX_LOGS);

    return {
      ...computeStatusFromLogs(nextLogs, dateKey),
      logs: nextLogs,
      lastEvent: buildCareEvent('daycare', text, `${time} · ${role}`, role)
    };
  }).then((res) => {
    if (res) {
      showToast(`${recordedText || res.currentStatus} (${time})`, {
        type: 'success',
        actionLabel: '되돌리기',
        onAction: () => undoActionRecord(entryId)
      });
    }
    return res;
  });
}

export function toggleOuting(customMemo) {
  const memoInput = document.getElementById('outingMemoInput');
  const inputMemo = (typeof customMemo === 'string' ? customMemo : (memoInput ? memoInput.value : '')).trim();
  if (memoInput) memoInput.value = '';

  const time = getTimeStr();
  const role = getCurrentRole();
  const dateKey = getTodayKey();
  const entryId = nextActionId();
  let recordedText = '';

  return runBoardTransaction((state) => {
    const nextIsOuting = !state.isOuting;
    let label = '';
    let icon = '';
    if (nextIsOuting) {
      label = inputMemo ? `지호랑 외출 중 (${inputMemo})` : '지호랑 외출 중';
      icon = '🚶‍♂️';
    } else {
      const prevMemo = state.outingMemo ? ` (${state.outingMemo})` : '';
      label = `지호랑 집 도착${prevMemo}`;
      icon = '🏠';
    }
    const text = `${icon} ${label}`;
    recordedText = text;
    const nextLogs = sortActionLogsDesc([
      { id: entryId, text, who: role, time, dateKey },
      ...(state.logs || [])
    ]).slice(0, MAX_LOGS);

    return {
      ...computeStatusFromLogs(nextLogs, dateKey),
      logs: nextLogs,
      lastEvent: buildCareEvent('daycare', text, `${time} · ${role}`, role)
    };
  }).then((res) => {
    if (res) {
      showToast(`${recordedText || res.currentStatus} (${time})`, {
        type: 'success',
        actionLabel: '되돌리기',
        onAction: () => undoActionRecord(entryId)
      });
    }
    return res;
  });
}

export function deleteActionLog(id) {
  if (confirm('이 알림 기록을 삭제할까요?')) {
    appState.logs = (appState.logs || []).filter(log => log.id !== id);
    recalcStatusFromLogs();
    saveState(ACTION_STATUS_FIELDS);
  }
}

export function clearLogs() {
  if (confirm('최근 알림 기록을 모두 지울까요?')) {
    appState.logs = [];
    recalcStatusFromLogs();
    saveState(ACTION_STATUS_FIELDS);
  }
}

export function openActionLogEditModal(id) {
  const log = (appState.logs || []).find(l => l.id === id);
  if (!log) return;
  editingActionLogId = id;
  const role = getCurrentRole();
  document.getElementById('actionLogEditText').value = log.text || '';
  document.getElementById('actionLogEditTime').value = parseKoTimeTo24(log.time) || '';
  const whoSel = document.getElementById('actionLogEditWho');
  const baseWho = (log.who || role).replace(/(?:\(AI음성\)|\(음성\))/g, '');
  whoSel.value = ROLES.includes(baseWho) ? baseWho : role;
  document.getElementById('actionLogEditModal').classList.remove('hidden');
  openManagedModal('actionLogEditModal');
}

export function closeActionLogEditModalDom() {
  editingActionLogId = null;
  document.getElementById('actionLogEditModal')?.classList.add('hidden');
}

export function closeActionLogEditModal() {
  closeManagedModal('actionLogEditModal');
}

export function saveActionLogEdit(e) {
  if (e) e.preventDefault();
  if (editingActionLogId === null) return;
  const log = (appState.logs || []).find(l => l.id === editingActionLogId);
  if (!log) {
    closeActionLogEditModal();
    return;
  }
  const newText = document.getElementById('actionLogEditText').value.trim();
  if (!newText) return;
  log.text = newText;
  const timeVal = document.getElementById('actionLogEditTime').value;
  if (timeVal) {
    const [hh, mm] = timeVal.split(':').map(Number);
    if (!isNaN(hh) && !isNaN(mm)) log.time = formatTime24ToKo(hh, mm);
  }
  log.who = document.getElementById('actionLogEditWho').value || getCurrentRole();
  appState.logs = sortActionLogsDesc(appState.logs);
  closeActionLogEditModal();
  recalcStatusFromLogs();
  saveState(ACTION_STATUS_FIELDS);
}

export function deleteEditingActionLog() {
  if (editingActionLogId === null) return;
  if (!confirm('이 기록을 삭제할까요?')) return;
  appState.logs = (appState.logs || []).filter(l => l.id !== editingActionLogId);
  closeActionLogEditModal();
  recalcStatusFromLogs();
  saveState(ACTION_STATUS_FIELDS);
}
