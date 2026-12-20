import { DAY_NAMES } from '../../config.js';
import { appState, createEmptySchedule, runBoardTransaction, saveState, weekDates } from '../../state.js';
import { closeManagedModal, openManagedModal } from '../../ui/modalManager.js';
import { renderCalendar, updateCalendarMultiSelectUI } from './calendar.js';
import { renderModalDayLogs } from './dayLogs.js';
import { scheduleUiState } from './state.js';

export function openEditModal(key, title) {
  scheduleUiState.isBatchEditMode = false;
  scheduleUiState.editingDayKey = key;
  const data = appState.schedules[key] || createEmptySchedule();
  document.getElementById('modalDayTitle').textContent = `${title} 일정 수정`;
  document.getElementById('modalPrevDayBtn')?.classList.remove('hidden');
  document.getElementById('modalNextDayBtn')?.classList.remove('hidden');
  document.getElementById('modalDayLogsSection')?.classList.remove('hidden');
  document.getElementById('modalParentStay').checked = !!data.parentStay;
  document.getElementById('modalParentVacation').checked = !!data.parentVacation;
  document.getElementById('modalIsHoliday').checked = !!data.isHoliday;
  document.getElementById('modalExtendedCare').checked = !!data.extendedCare;
  document.getElementById('modalDropoff').value = data.dropoff || '';
  document.getElementById('modalPickup').value = data.pickup || '';
  document.getElementById('modalNote').value = data.note || '';

  renderModalDayLogs(key);
  toggleHolidayMode(!!data.isHoliday);
  document.getElementById('editModal').classList.remove('hidden');
  openManagedModal('editModal');
}

export function navigateEditDay(offset) {
  if (scheduleUiState.isBatchEditMode || !scheduleUiState.editingDayKey) return;
  const [y, m, d] = scheduleUiState.editingDayKey.split('-').map(Number);
  const nextDate = new Date(y, m - 1, d + offset);
  const newKey = `${nextDate.getFullYear()}-${String(nextDate.getMonth() + 1).padStart(2, '0')}-${String(nextDate.getDate()).padStart(2, '0')}`;
  const newTitle = `${nextDate.getMonth() + 1}/${nextDate.getDate()} (${DAY_NAMES[nextDate.getDay()]})`;
  openEditModal(newKey, newTitle);
}

export function openBatchEditModal() {
  if (scheduleUiState.selectedCalendarKeys.size === 0) {
    alert('먼저 달력에서 날짜를 하나 이상 선택해 주세요.');
    return;
  }
  scheduleUiState.isBatchEditMode = true;
  scheduleUiState.editingDayKey = null;
  document.getElementById('modalDayTitle').textContent = `선택한 ${scheduleUiState.selectedCalendarKeys.size}개 날짜 일괄 수정`;
  document.getElementById('modalPrevDayBtn')?.classList.add('hidden');
  document.getElementById('modalNextDayBtn')?.classList.add('hidden');
  document.getElementById('modalDayLogsSection')?.classList.add('hidden');
  document.getElementById('modalParentStay').checked = false;
  document.getElementById('modalParentVacation').checked = false;
  document.getElementById('modalIsHoliday').checked = false;
  document.getElementById('modalExtendedCare').checked = false;
  document.getElementById('modalDropoff').value = '';
  document.getElementById('modalPickup').value = '';
  document.getElementById('modalNote').value = '';
  toggleHolidayMode(false);
  document.getElementById('editModal').classList.remove('hidden');
  openManagedModal('editModal');
}

export function closeModalDom() {
  document.getElementById('editModal')?.classList.add('hidden');
  scheduleUiState.isBatchEditMode = false;
  scheduleUiState.editingDayKey = null;
}

export function closeModal() {
  closeManagedModal('editModal');
}

export function toggleHolidayMode(isHoliday) {
  const normalFields = document.getElementById('modalNormalFields');
  if (!normalFields) return;
  if (isHoliday) {
    normalFields.classList.add('hidden');
  } else {
    normalFields.classList.remove('hidden');
  }
}

export function saveDaySchedule() {
  if (!scheduleUiState.isBatchEditMode && !scheduleUiState.editingDayKey) return;
  const isHoliday = document.getElementById('modalIsHoliday').checked;
  const scheduleData = {
    parentStay: document.getElementById('modalParentStay').checked,
    parentVacation: document.getElementById('modalParentVacation').checked,
    isHoliday,
    extendedCare: isHoliday ? false : document.getElementById('modalExtendedCare').checked,
    dropoff: isHoliday ? '' : document.getElementById('modalDropoff').value,
    pickup: isHoliday ? '' : document.getElementById('modalPickup').value,
    note: document.getElementById('modalNote').value.trim()
  };

  let changedFields;
  if (scheduleUiState.isBatchEditMode) {
    const targetKeys = Array.from(scheduleUiState.selectedCalendarKeys);
    targetKeys.forEach((key) => {
      appState.schedules[key] = { ...scheduleData };
    });
    scheduleUiState.selectedCalendarKeys.clear();
    scheduleUiState.calendarMultiSelect = false;
    updateCalendarMultiSelectUI();
    changedFields = targetKeys.map(k => `schedules.${k}`);
  } else {
    appState.schedules[scheduleUiState.editingDayKey] = scheduleData;
    changedFields = [`schedules.${scheduleUiState.editingDayKey}`];
  }

  closeModal();
  saveState(changedFields);
  const calModal = document.getElementById('calendarModal');
  if (calModal && !calModal.classList.contains('hidden')) {
    renderCalendar();
  }
}

export function applyVoiceScheduleUpdate(dayChar, patch = {}) {
  const targetWeekDay = weekDates.find(w => w.dayName === dayChar);
  if (!targetWeekDay) return Promise.resolve(null);
  const dateKey = targetWeekDay.key;

  return runBoardTransaction((state) => {
    const base = state.schedules?.[dateKey]
      ? { ...createEmptySchedule(), ...state.schedules[dateKey] }
      : createEmptySchedule();

    if (patch.extendedCare) base.extendedCare = true;
    if (patch.parentVacation) base.parentVacation = true;
    if (patch.isHoliday) base.isHoliday = true;
    if (patch.parentStay) base.parentStay = true;
    const noteText = String(patch.note || '').trim();
    if (noteText) {
      base.note = base.note ? `${base.note} / ${noteText}` : noteText;
    }

    return { [`schedules.${dateKey}`]: base };
  });
}
