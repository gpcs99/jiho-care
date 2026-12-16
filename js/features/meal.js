import { MAX_LOGS } from '../config.js';
import { appState, emitCareEvent, getCurrentRole, saveState } from '../state.js';
import { formatTime24ToKo, getTimeStr, getTodayKey, parseKoTimeTo24 } from '../utils.js';

let editingMealId = null;

export function recordMeal(category, icon) {
  if (!appState.mealLogs) appState.mealLogs = [];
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
  appState.mealLogs.unshift({
    id: Date.now(),
    category,
    icon,
    note,
    timeStr,
    dateKey: getTodayKey(),
    who: role
  });
  if (appState.mealLogs.length > MAX_LOGS) appState.mealLogs.pop();
  if (noteInput) noteInput.value = '';
  if (timeInput) timeInput.value = '';
  const bodyText = note ? `${timeStr} · ${note} · ${role}` : `${timeStr} · ${role}`;
  emitCareEvent('meal', `${icon} 지호 ${category}`, bodyText, role);
  saveState();
}

export function recordMealWithNote(category, icon, noteText, customTimeStr) {
  if (!appState.mealLogs) appState.mealLogs = [];
  const role = getCurrentRole();
  const finalTimeStr = customTimeStr || getTimeStr();
  appState.mealLogs.unshift({
    id: Date.now(),
    category,
    icon,
    note: noteText || '',
    timeStr: finalTimeStr,
    dateKey: getTodayKey(),
    who: `${role}(음성)`
  });
  if (appState.mealLogs.length > MAX_LOGS) appState.mealLogs.pop();
  const bodyText = noteText ? `${finalTimeStr} · ${noteText} · ${role}` : `${finalTimeStr} · ${role}`;
  emitCareEvent('meal', `${icon} 지호 ${category}`, bodyText, role);
  saveState();
}

export function openMealEditModal(id) {
  const log = (appState.mealLogs || []).find(l => l.id === id);
  if (!log) return;
  editingMealId = id;
  document.getElementById('mealEditCategory').value = `${log.category}|${log.icon}`;
  document.getElementById('mealEditTime').value = parseKoTimeTo24(log.timeStr);
  document.getElementById('mealEditNote').value = log.note || '';
  document.getElementById('mealEditModal').classList.remove('hidden');
}

export function closeMealEditModal() {
  editingMealId = null;
  document.getElementById('mealEditModal').classList.add('hidden');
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

  closeMealEditModal();
  saveState();
}

export function deleteMealLog(id) {
  if (confirm('이 기록을 삭제할까요?')) {
    appState.mealLogs = (appState.mealLogs || []).filter(log => log.id !== id);
    saveState();
  }
}
