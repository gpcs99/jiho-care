import { appState, getCurrentRole, saveState } from '../state.js';

let editingChecklistId = null;

export function addChecklistItem(e) {
  if (e) e.preventDefault();
  const input = document.getElementById('memoInput');
  const text = input.value.trim();
  if (!text) return;
  appState.checklist.unshift({
    id: Date.now(),
    text,
    done: false,
    author: getCurrentRole()
  });
  input.value = '';
  saveState();
}

export function toggleCheck(id) {
  const item = appState.checklist.find(i => i.id === id);
  if (item) {
    item.done = !item.done;
    item.checkedBy = item.done ? getCurrentRole() : null;
    saveState();
  }
}

export function openChecklistEditModal(id) {
  const item = (appState.checklist || []).find(i => i.id === id);
  if (!item) return;
  editingChecklistId = id;
  const input = document.getElementById('checklistEditInput');
  input.value = item.text || '';
  document.getElementById('checklistEditModal').classList.remove('hidden');
  setTimeout(() => {
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  }, 50);
}

export function closeChecklistEditModal() {
  editingChecklistId = null;
  document.getElementById('checklistEditModal').classList.add('hidden');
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
  closeChecklistEditModal();
  saveState();
}

export function deleteCheck(id) {
  appState.checklist = appState.checklist.filter(i => i.id !== id);
  saveState();
}
