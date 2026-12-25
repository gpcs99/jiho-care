import { MAX_LOGS } from '../../config.js';
import { appState, buildCareEvent, getCurrentRole, runBoardTransaction, saveState } from '../../state.js';
import { closeManagedModal, openManagedModal } from '../../ui/modalManager.js';
import { showToast } from '../../ui/toast.js';
import {
  compareDateTimeLogsDesc,
  formatDateTimeLabel,
  formatTime24ToKo,
  getTimeStr,
  getTodayKey,
  parseKoTimeTo24
} from '../../utils.js';

let editingMealId = null;
let lastMealId = 0;

function nextMealId() {
  const ts = Date.now();
  lastMealId = ts > lastMealId ? ts : lastMealId + 1;
  return lastMealId;
}

export function sortMealLogsDesc(logs) {
  const list = Array.isArray(logs) ? [...logs] : [];
  return list.sort((a, b) => compareDateTimeLogsDesc(a, b, 'timeStr'));
}

export function undoMealRecord(entryId) {
  return runBoardTransaction((state) => {
    const currentLogs = state.mealLogs || [];
    const nextLogs = currentLogs.filter(log => log.id !== entryId);
    if (nextLogs.length === currentLogs.length) return null;
    return { mealLogs: nextLogs };
  }).then((res) => {
    if (res) {
      showToast('방금 기록을 취소했어요', { type: 'info', durationMs: 2500 });
    }
    return res;
  });
}

export function recordMeal(category, icon) {
  const noteInput = document.getElementById('mealNoteInput');
  const timeInput = document.getElementById('mealTimeInput');
  const note = noteInput ? noteInput.value.trim() : '';

  let timeStr = getTimeStr();
  if (timeInput && timeInput.value) {
    const [hh, mm] = timeInput.value.split(':').map(Number);
    if (!isNaN(hh) && !isNaN(mm)) {
      timeStr = formatTime24ToKo(hh, mm);
    }
  }

  const role = getCurrentRole();
  const newEntry = {
    id: nextMealId(),
    category,
    icon,
    note,
    timeStr,
    dateKey: getTodayKey(),
    who: role
  };
  if (noteInput) noteInput.value = '';
  if (timeInput) timeInput.value = '';

  const bodyText = note ? `${timeStr} · ${note} · ${role}` : `${timeStr} · ${role}`;
  const lastEvent = buildCareEvent('meal', `${icon} 지호 ${category}`, bodyText, role);

  return runBoardTransaction((state) => ({
    mealLogs: sortMealLogsDesc([newEntry, ...(state.mealLogs || [])]).slice(0, MAX_LOGS),
    lastEvent
  })).then((res) => {
    if (res) {
      showToast(`${icon} ${category} 기록됨 (${timeStr})`, {
        type: 'success',
        actionLabel: '되돌리기',
        onAction: () => undoMealRecord(newEntry.id)
      });
    }
    return res;
  });
}

export function recordMealWithNote(category, icon, noteText, customTimeStr, options = {}) {
  const role = getCurrentRole();
  const finalTimeStr = customTimeStr || getTimeStr();
  const dateKey = (typeof options.dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(options.dateKey))
    ? options.dateKey
    : getTodayKey();
  const whoSuffix = options.whoSuffix !== undefined ? options.whoSuffix : '(음성)';
  const who = whoSuffix ? `${role}${whoSuffix}` : role;
  const timeLabel = formatDateTimeLabel(dateKey, finalTimeStr);

  const newEntry = {
    id: nextMealId(),
    category,
    icon,
    note: noteText || '',
    timeStr: finalTimeStr,
    dateKey,
    who
  };
  const bodyText = noteText ? `${timeLabel} · ${noteText} · ${role}` : `${timeLabel} · ${role}`;
  const lastEvent = buildCareEvent('meal', `${icon} 지호 ${category}`, bodyText, role);

  return runBoardTransaction((state) => ({
    mealLogs: sortMealLogsDesc([newEntry, ...(state.mealLogs || [])]).slice(0, MAX_LOGS),
    lastEvent
  })).then((res) => {
    if (res && typeof options.onUndoMeta === 'function') {
      options.onUndoMeta({
        domain: 'meal',
        recordId: newEntry.id,
        eventId: lastEvent.id,
        dateKey,
        timeStr: finalTimeStr
      });
    }
    if (res && !options.silentToast) {
      showToast(`${icon} ${category} 기록됨 (${timeLabel})`, {
        type: 'success',
        actionLabel: '되돌리기',
        onAction: () => undoMealRecord(newEntry.id)
      });
    }
    return res;
  });
}

export function openMealEditModal(id) {
  const log = (appState.mealLogs || []).find(l => l.id === id);
  if (!log) return;
  editingMealId = id;
  document.getElementById('mealEditCategory').value = `${log.category}|${log.icon}`;
  document.getElementById('mealEditTime').value = parseKoTimeTo24(log.timeStr);
  document.getElementById('mealEditNote').value = log.note || '';
  document.getElementById('mealEditModal').classList.remove('hidden');
  openManagedModal('mealEditModal');
}

export function closeMealEditModalDom() {
  editingMealId = null;
  document.getElementById('mealEditModal')?.classList.add('hidden');
}

export function closeMealEditModal() {
  closeManagedModal('mealEditModal');
}

export function saveMealEdit() {
  if (editingMealId === null) return;
  const log = (appState.mealLogs || []).find(l => l.id === editingMealId);
  if (!log) {
    closeMealEditModal();
    return;
  }

  const [category, icon] = document.getElementById('mealEditCategory').value.split('|');
  const timeVal = document.getElementById('mealEditTime').value;
  const noteVal = document.getElementById('mealEditNote').value.trim();

  log.category = category;
  log.icon = icon;
  log.note = noteVal;
  if (timeVal) {
    const [hh, mm] = timeVal.split(':').map(Number);
    if (!isNaN(hh) && !isNaN(mm)) {
      log.timeStr = formatTime24ToKo(hh, mm);
    }
  }

  appState.mealLogs = sortMealLogsDesc(appState.mealLogs);
  closeMealEditModal();
  saveState(['mealLogs']);
}

export function deleteMealLog(id) {
  if (confirm('이 기록을 삭제할까요?')) {
    appState.mealLogs = (appState.mealLogs || []).filter(log => log.id !== id);
    saveState(['mealLogs']);
  }
}
