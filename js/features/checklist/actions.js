import { appState, getCurrentRole, runBoardTransaction, saveState } from '../../state.js';
import { closeManagedModal, openManagedModal } from '../../ui/modalManager.js';
import { buildDateKey } from '../../utils.js';

let editingChecklistId = null;
let addRepeatType = 'none';
const addRepeatDays = new Set();
let editRepeatType = 'none';
const editRepeatDays = new Set();
let lastChecklistId = 0;

const VALID_REPEAT_TYPES = ['none', 'daily', 'weekly'];
const DAY_DISPLAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

function nextChecklistId() {
  const ts = Date.now();
  lastChecklistId = ts > lastChecklistId ? ts : lastChecklistId + 1;
  return lastChecklistId;
}

function normalizeRepeatConfig(type, daysIterable) {
  const safeType = VALID_REPEAT_TYPES.includes(type) ? type : 'none';
  if (safeType === 'daily') {
    return { repeat: 'daily', repeatDays: [] };
  }
  if (safeType === 'weekly') {
    const daySet = new Set();
    for (const d of daysIterable || []) {
      const n = Number(d);
      if (Number.isInteger(n) && n >= 0 && n <= 6) {
        daySet.add(n);
      }
    }
    const sorted = DAY_DISPLAY_ORDER.filter(d => daySet.has(d));
    if (sorted.length === 0) {
      return { repeat: 'none', repeatDays: [] };
    }
    return { repeat: 'weekly', repeatDays: sorted };
  }
  return { repeat: 'none', repeatDays: [] };
}

function syncRepeatUI(isEdit = false) {
  const typeContainerId = isEdit ? 'checklistEditRepeatType' : 'checklistRepeatType';
  const daysContainerId = isEdit ? 'checklistEditRepeatDays' : 'checklistRepeatDays';
  const currentType = isEdit ? editRepeatType : addRepeatType;
  const currentDays = isEdit ? editRepeatDays : addRepeatDays;

  const typeContainer = document.getElementById(typeContainerId);
  if (typeContainer) {
    const activeCls = 'btn-press px-2.5 py-1 rounded-lg text-xs font-extrabold bg-indigo-600 text-white border border-indigo-600 transition';
    const inactiveCls = 'btn-press px-2.5 py-1 rounded-lg text-xs font-bold bg-slate-50 text-slate-600 border border-slate-200 hover:bg-slate-100 transition';
    typeContainer.querySelectorAll('[data-repeat-type]').forEach((btn) => {
      const isSelected = btn.dataset.repeatType === currentType;
      btn.className = isSelected ? activeCls : inactiveCls;
      btn.setAttribute('aria-pressed', String(isSelected));
    });
  }

  const daysContainer = document.getElementById(daysContainerId);
  if (daysContainer) {
    daysContainer.classList.toggle('hidden', currentType !== 'weekly');
    const activeDayCls = 'btn-press w-8 h-8 rounded-lg text-xs font-black bg-indigo-600 text-white border border-indigo-600 transition';
    const inactiveDayCls = 'btn-press w-8 h-8 rounded-lg text-xs font-bold bg-white text-slate-600 border border-slate-300 hover:bg-slate-100 transition';
    daysContainer.querySelectorAll('[data-repeat-day]').forEach((btn) => {
      const dayNum = Number(btn.dataset.repeatDay);
      const isSelected = currentDays.has(dayNum);
      btn.className = isSelected ? activeDayCls : inactiveDayCls;
      btn.setAttribute('aria-pressed', String(isSelected));
    });
  }
}

export function setChecklistRepeatType(mode, isEdit = false) {
  const safeMode = VALID_REPEAT_TYPES.includes(mode) ? mode : 'none';
  if (isEdit) {
    editRepeatType = safeMode;
  } else {
    addRepeatType = safeMode;
  }
  syncRepeatUI(isEdit);
}

export function toggleChecklistRepeatDay(dayIdx, isEdit = false) {
  const n = Number(dayIdx);
  if (!Number.isInteger(n) || n < 0 || n > 6) return;
  const targetSet = isEdit ? editRepeatDays : addRepeatDays;
  if (targetSet.has(n)) {
    targetSet.delete(n);
  } else {
    targetSet.add(n);
  }
  syncRepeatUI(isEdit);
}

export function addChecklistEntry(rawText, options = {}) {
  const text = String(rawText ?? '').trim();
  if (!text) return Promise.resolve(null);

  const role = getCurrentRole();
  const author = options.author || (options.whoSuffix ? `${role}${options.whoSuffix}` : role);
  const newItem = {
    id: nextChecklistId(),
    text,
    done: false,
    author
  };

  return runBoardTransaction((state) => ({
    checklist: [newItem, ...(state.checklist || [])]
  })).then((res) => {
    if (res && typeof options.onUndoMeta === 'function') {
      options.onUndoMeta({
        domain: 'checklist',
        recordId: newItem.id,
        eventId: newItem.id
      });
    }
    return res;
  });
}

export function addChecklistItem(e) {
  if (e) e.preventDefault();
  const input = document.getElementById('memoInput');
  const text = input.value.trim();
  if (!text) return;
  if (!appState.checklist) appState.checklist = [];

  const config = normalizeRepeatConfig(addRepeatType, addRepeatDays);
  const newItem = {
    id: nextChecklistId(),
    text,
    done: false,
    author: getCurrentRole(),
    repeat: config.repeat
  };
  if (config.repeat === 'weekly') {
    newItem.repeatDays = config.repeatDays;
  }

  appState.checklist.unshift(newItem);
  input.value = '';
  addRepeatType = 'none';
  addRepeatDays.clear();
  syncRepeatUI(false);
  saveState(['checklist']);
}

export function toggleCheck(id) {
  const item = (appState.checklist || []).find(i => i.id === id);
  if (item) {
    item.done = !item.done;
    item.checkedBy = item.done ? getCurrentRole() : null;
    item.checkedDateKey = item.done ? buildDateKey(new Date()) : null;
    saveState(['checklist']);
  }
}

export function openChecklistEditModal(id) {
  const item = (appState.checklist || []).find(i => i.id === id);
  if (!item) return;
  editingChecklistId = id;
  const input = document.getElementById('checklistEditInput');
  input.value = item.text || '';

  const config = normalizeRepeatConfig(item.repeat || 'none', item.repeatDays || []);
  editRepeatType = config.repeat;
  editRepeatDays.clear();
  config.repeatDays.forEach(d => editRepeatDays.add(d));
  syncRepeatUI(true);

  document.getElementById('checklistEditModal').classList.remove('hidden');
  openManagedModal('checklistEditModal');
  setTimeout(() => {
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  }, 50);
}

export function closeChecklistEditModalDom() {
  editingChecklistId = null;
  document.getElementById('checklistEditModal')?.classList.add('hidden');
}

export function closeChecklistEditModal() {
  closeManagedModal('checklistEditModal');
}

export function saveChecklistEdit(e) {
  if (e) e.preventDefault();
  if (editingChecklistId === null) return;
  const item = (appState.checklist || []).find(i => i.id === editingChecklistId);
  if (!item) {
    closeChecklistEditModal();
    return;
  }
  const newText = document.getElementById('checklistEditInput').value.trim();
  if (!newText) return;
  item.text = newText;

  const config = normalizeRepeatConfig(editRepeatType, editRepeatDays);
  item.repeat = config.repeat;
  if (config.repeat === 'weekly') {
    item.repeatDays = config.repeatDays;
  } else {
    delete item.repeatDays;
  }
  if (config.repeat === 'none') {
    delete item.lastResetDateKey;
  }

  closeChecklistEditModal();
  saveState(['checklist']);
}

export function deleteCheck(id) {
  appState.checklist = (appState.checklist || []).filter(i => i.id !== id);
  saveState(['checklist']);
}

function shouldResetRecurringItem(item, todayKey, dow) {
  if (!item || !item.done) return false;
  if (item.lastResetDateKey === todayKey) return false;
  if (item.checkedDateKey === todayKey) return false;
  if (item.repeat === 'daily') return true;
  if (item.repeat === 'weekly' && Array.isArray(item.repeatDays) && item.repeatDays.includes(dow)) {
    return true;
  }
  return false;
}

export function resetRecurringChecklistIfNeeded(referenceDate = new Date()) {
  const todayKey = buildDateKey(referenceDate);
  const dow = referenceDate.getDay();
  const localChecklist = appState.checklist || [];
  const hasCandidate = localChecklist.some(item => shouldResetRecurringItem(item, todayKey, dow));
  if (!hasCandidate) return Promise.resolve(null);

  return runBoardTransaction((state) => {
    const list = state.checklist || [];
    let changed = false;
    const nextChecklist = list.map((item) => {
      if (!shouldResetRecurringItem(item, todayKey, dow)) return item;
      changed = true;
      return {
        ...item,
        done: false,
        checkedBy: null,
        checkedDateKey: null,
        lastResetDateKey: todayKey
      };
    });
    if (!changed) return null;
    return { checklist: nextChecklist };
  });
}
