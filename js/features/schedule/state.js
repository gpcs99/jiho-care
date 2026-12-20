import { now } from '../../state.js';

export const scheduleUiState = {
  editingDayKey: null,
  isBatchEditMode: false,
  calendarMultiSelect: false,
  selectedCalendarKeys: new Set(),
  calendarYear: now.getFullYear(),
  calendarMonth: now.getMonth()
};

export function getEditingDayKey() {
  return scheduleUiState.editingDayKey;
}
