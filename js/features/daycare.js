import { MAX_LOGS, ROLES } from '../config.js';
import { appState, buildCareEvent, getCurrentRole, runBoardTransaction, saveState } from '../state.js';
import { closeManagedModal, openManagedModal } from '../ui/modalManager.js';
import { showToast } from '../ui/toast.js';
import { formatTime24ToKo, getTodayKey, getTimeStr, parseKoTimeTo24 } from '../utils.js';

let editingActionLogId = null;
let lastActionId = 0;
const ACTION_STATUS_FIELDS = ['logs', 'currentStatus', 'currentStatusSub', 'isAtDaycare', 'isOuting', 'outingMemo'];

function nextActionId() {
  const ts = Date.now();
  lastActionId = ts > lastActionId ? ts : lastActionId + 1;
  return lastActionId;
}

export function computeStatusFromLogs(logs) {
  const todayKey = getTodayKey();
  const todayLogs = (logs || []).filter(l => l.dateKey === todayKey);

  if (todayLogs.length === 0) {
    return {
      currentStatus: '아직 오늘 기록이 없어요',
      currentStatusSub: '아래 버튼을 누르면 가족 모두에게 바로 표시됩니다.',
      isAtDaycare: false,
      isOuting: false,
      outingMemo: ''
    };
  }

  const latest = todayLogs[0];
  const latestDaycare = todayLogs.find(l => /등원|하원/.test(l.text || ''));
  const isAtDaycare = latestDaycare ? /등원/.test(latestDaycare.text) : false;

  const latestOuting = todayLogs.find(l => /외출|집 도착/.test(l.text || ''));
  let isOuting = false;
  let outingMemo = '';
  if (latestOuting && /외출 중/.test(latestOuting.text)) {
    isOuting = true;
    const m = latestOuting.text.match(/\(([^)]+)\)/);
    outingMemo = m ? m[1] : '';
  }

  return {
    currentStatus: latest.text,
    currentStatusSub: `${latest.time} · ${latest.who}님이 확인함`,
    isAtDaycare,
    isOuting,
    outingMemo
  };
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
  const time = getTimeStr();
  const role = getCurrentRole();
  const dateKey = getTodayKey();
  const entryId = nextActionId();
  const text = `${icon} ${label}`;
  const lastEvent = buildCareEvent('daycare', text, `${time} · ${role}`, role);

  return runBoardTransaction((state) => {
    const nextLogs = [
      { id: entryId, text, who: role, time, dateKey },
      ...(state.logs || [])
    ].slice(0, MAX_LOGS);

    return {
      isAtDaycare: overrides.isAtDaycare !== undefined ? overrides.isAtDaycare : Boolean(state.isAtDaycare),
      isOuting: overrides.isOuting !== undefined ? overrides.isOuting : Boolean(state.isOuting),
      outingMemo: overrides.outingMemo !== undefined ? overrides.outingMemo : (state.outingMemo || ''),
      currentStatus: text,
      currentStatusSub: `${time} · ${role}님이 확인함`,
      logs: nextLogs,
      lastEvent
    };
  });
}

export function toggleDaycare() {
  const time = getTimeStr();
  const role = getCurrentRole();
  const dateKey = getTodayKey();
  const entryId = nextActionId();

  return runBoardTransaction((state) => {
    const nextIsAtDaycare = !state.isAtDaycare;
    const label = nextIsAtDaycare ? '어린이집 등원 완료' : '어린이집 하원 완료';
    const icon = nextIsAtDaycare ? '🎒' : '🏡';
    const text = `${icon} ${label}`;
    const nextLogs = [
      { id: entryId, text, who: role, time, dateKey },
      ...(state.logs || [])
    ].slice(0, MAX_LOGS);

    return {
      isAtDaycare: nextIsAtDaycare,
      isOuting: Boolean(state.isOuting),
      outingMemo: state.outingMemo || '',
      currentStatus: text,
      currentStatusSub: `${time} · ${role}님이 확인함`,
      logs: nextLogs,
      lastEvent: buildCareEvent('daycare', text, `${time} · ${role}`, role)
    };
  }).then((res) => {
    if (res) {
      showToast(`${res.currentStatus} (${time})`, {
        type: 'success',
        actionLabel: '되돌리기',
        onAction: () => undoActionRecord(entryId)
      });
    }
    return res;
  });
}

export function extractOutingMemo(text) {
  let cleaned = text
    .replace(/^(지호랑|지호와|지호)\s*/g, '')
    .replace(/(외출했어|외출중|외출 중|외출해요|외출|갑니다|가는\s*중|갔어|다녀올게|나갔어).*$/g, '')
    .trim();
  cleaned = cleaned.replace(/(으?로|에|에서)$/, '').trim();
  return cleaned;
}

export function toggleOuting(customMemo) {
  const memoInput = document.getElementById('outingMemoInput');
  const inputMemo = (typeof customMemo === 'string' ? customMemo : (memoInput ? memoInput.value : '')).trim();
  if (memoInput) memoInput.value = '';

  const time = getTimeStr();
  const role = getCurrentRole();
  const dateKey = getTodayKey();
  const entryId = nextActionId();

  return runBoardTransaction((state) => {
    const nextIsOuting = !state.isOuting;
    let nextMemo = '';
    let label = '';
    let icon = '';
    if (nextIsOuting) {
      nextMemo = inputMemo;
      label = nextMemo ? `지호랑 외출 중 (${nextMemo})` : '지호랑 외출 중';
      icon = '🚶‍♂️';
    } else {
      const prevMemo = state.outingMemo ? ` (${state.outingMemo})` : '';
      nextMemo = '';
      label = `지호랑 집 도착${prevMemo}`;
      icon = '🏠';
    }
    const text = `${icon} ${label}`;
    const nextLogs = [
      { id: entryId, text, who: role, time, dateKey },
      ...(state.logs || [])
    ].slice(0, MAX_LOGS);

    return {
      isAtDaycare: Boolean(state.isAtDaycare),
      isOuting: nextIsOuting,
      outingMemo: nextMemo,
      currentStatus: text,
      currentStatusSub: `${time} · ${role}님이 확인함`,
      logs: nextLogs,
      lastEvent: buildCareEvent('daycare', text, `${time} · ${role}`, role)
    };
  }).then((res) => {
    if (res) {
      showToast(`${res.currentStatus} (${time})`, {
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
  const baseWho = (log.who || role).replace(/\(음성\)/g, '');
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
