import { MAX_LOGS, ROLES } from '../config.js';
import { appState, emitCareEvent, getCurrentRole, saveState } from '../state.js';
import { formatTime24ToKo, getTodayKey, getTimeStr, parseKoTimeTo24 } from '../utils.js';

let editingActionLogId = null;

export function recalcStatusFromLogs() {
  const todayKey = getTodayKey();
  const todayLogs = (appState.logs || []).filter(l => l.dateKey === todayKey);

  if (todayLogs.length === 0) {
    appState.currentStatus = '아직 오늘 기록이 없어요';
    appState.currentStatusSub = '아래 버튼을 누르면 가족 모두에게 바로 표시됩니다.';
    appState.isAtDaycare = false;
    appState.isOuting = false;
    appState.outingMemo = '';
    return;
  }

  const latest = todayLogs[0];
  appState.currentStatus = latest.text;
  appState.currentStatusSub = `${latest.time} · ${latest.who}님이 확인함`;

  const latestDaycare = todayLogs.find(l => /등원|하원/.test(l.text || ''));
  appState.isAtDaycare = latestDaycare ? /등원/.test(latestDaycare.text) : false;

  const latestOuting = todayLogs.find(l => /외출|집 도착/.test(l.text || ''));
  if (latestOuting && /외출 중/.test(latestOuting.text)) {
    appState.isOuting = true;
    const m = latestOuting.text.match(/\(([^)]+)\)/);
    appState.outingMemo = m ? m[1] : '';
  } else {
    appState.isOuting = false;
    appState.outingMemo = '';
  }
}

export function recordAction(label, icon) {
  const time = getTimeStr();
  const role = getCurrentRole();
  appState.currentStatus = `${icon} ${label}`;
  appState.currentStatusSub = `${time} · ${role}님이 확인함`;
  appState.logs.unshift({
    id: Date.now(),
    text: `${icon} ${label}`,
    who: role,
    time,
    dateKey: getTodayKey()
  });
  if (appState.logs.length > MAX_LOGS) appState.logs.pop();
  emitCareEvent('daycare', `${icon} ${label}`, `${time} · ${role}`, role);
  saveState();
}

export function toggleDaycare() {
  if (!appState.isAtDaycare) {
    appState.isAtDaycare = true;
    recordAction('어린이집 등원 완료', '🎒');
  } else {
    appState.isAtDaycare = false;
    recordAction('어린이집 하원 완료', '🏡');
  }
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
  if (!appState.isOuting) {
    const memo = (typeof customMemo === 'string' ? customMemo : (memoInput ? memoInput.value : '')).trim();
    appState.isOuting = true;
    appState.outingMemo = memo;
    if (memoInput) memoInput.value = '';
    recordAction(memo ? `지호랑 외출 중 (${memo})` : '지호랑 외출 중', '🚶‍♂️');
  } else {
    const prevMemo = appState.outingMemo ? ` (${appState.outingMemo})` : '';
    appState.isOuting = false;
    appState.outingMemo = '';
    if (memoInput) memoInput.value = '';
    recordAction(`지호랑 집 도착${prevMemo}`, '🏠');
  }
}

export function deleteActionLog(id) {
  if (confirm('이 알림 기록을 삭제할까요?')) {
    appState.logs = (appState.logs || []).filter(log => log.id !== id);
    recalcStatusFromLogs();
    saveState();
  }
}

export function clearLogs() {
  if (confirm('최근 알림 기록을 모두 지울까요?')) {
    appState.logs = [];
    recalcStatusFromLogs();
    saveState();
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
}

export function closeActionLogEditModal() {
  editingActionLogId = null;
  document.getElementById('actionLogEditModal').classList.add('hidden');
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
  saveState();
}

export function deleteEditingActionLog() {
  if (editingActionLogId === null) return;
  if (!confirm('이 기록을 삭제할까요?')) return;
  appState.logs = (appState.logs || []).filter(l => l.id !== editingActionLogId);
  closeActionLogEditModal();
  recalcStatusFromLogs();
  saveState();
}
