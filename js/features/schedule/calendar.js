import { DAY_NAMES } from '../../config.js';
import { appState, now } from '../../state.js';
import { closeManagedModal, openManagedModal } from '../../ui/modalManager.js';
import { getShortRole, getTodayKey } from '../../utils.js';
import { scheduleUiState } from './state.js';

export function syncCalendarMonthIfClosed() {
  const calModal = document.getElementById('calendarModal');
  if (!calModal || calModal.classList.contains('hidden')) {
    scheduleUiState.calendarYear = now.getFullYear();
    scheduleUiState.calendarMonth = now.getMonth();
  }
}

export function updateCalendarMultiSelectUI() {
  const btn = document.getElementById('calendarMultiSelectBtn');
  const bar = document.getElementById('calendarMultiSelectBar');
  const countEl = document.getElementById('calendarSelectedCount');
  if (btn) {
    btn.textContent = scheduleUiState.calendarMultiSelect ? '선택 모드 끄기' : '여러 날짜 선택';
    btn.className = scheduleUiState.calendarMultiSelect
      ? 'btn-press text-xs font-bold px-2.5 py-1.5 rounded-lg border border-indigo-500 bg-indigo-600 text-white hover:bg-indigo-700 transition'
      : 'btn-press text-xs font-bold px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200 transition';
  }
  if (bar) {
    bar.classList.toggle('hidden', !scheduleUiState.calendarMultiSelect);
  }
  if (countEl) {
    countEl.textContent = `${scheduleUiState.selectedCalendarKeys.size}일 선택됨`;
  }
}

export function renderCalendar() {
  const titleEl = document.getElementById('calendarMonthTitle');
  const grid = document.getElementById('calendarGrid');
  if (!titleEl || !grid) return;

  const { calendarYear, calendarMonth, calendarMultiSelect, selectedCalendarKeys } = scheduleUiState;
  titleEl.textContent = `${calendarYear}년 ${calendarMonth + 1}월`;
  const firstDay = new Date(calendarYear, calendarMonth, 1).getDay();
  const daysInMonth = new Date(calendarYear, calendarMonth + 1, 0).getDate();
  const todayKey = getTodayKey();

  let html = '';
  for (let i = 0; i < firstDay; i++) {
    html += '<div class="min-h-[58px] rounded-xl bg-slate-50/50"></div>';
  }

  for (let d = 1; d <= daysInMonth; d++) {
    const key = `${calendarYear}-${String(calendarMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const dayOfWeek = new Date(calendarYear, calendarMonth, d).getDay();
    const s = appState.schedules[key];
    const isToday = key === todayKey;

    let cellBg = 'bg-white border-slate-200 hover:bg-slate-50';
    if (s?.isHoliday) {
      cellBg = 'bg-slate-100 border-slate-300 text-slate-500';
    } else if (s?.parentVacation) {
      cellBg = 'bg-blue-50 border-blue-300 hover:bg-blue-100/70';
    } else if (s?.parentStay) {
      cellBg = 'bg-amber-50 border-amber-300 hover:bg-amber-100/70';
    }
    if (isToday) {
      cellBg += ' ring-2 ring-indigo-600';
    }
    const isSelected = calendarMultiSelect && selectedCalendarKeys.has(key);
    if (isSelected) {
      cellBg = 'bg-indigo-100 border-indigo-500 ring-2 ring-indigo-500';
    }

    let numColor = 'text-slate-800';
    if (dayOfWeek === 0) numColor = 'text-rose-500';
    else if (dayOfWeek === 6) numColor = 'text-blue-500';

    let badges = '';
    if (s?.isHoliday) badges += '🏠';
    else if (s?.extendedCare) badges += '🌙';
    if (s?.note) badges += '📌';

    let roleText = '';
    if (s && !s.isHoliday && (s.dropoff || s.pickup)) {
      roleText = `${getShortRole(s.dropoff)}/${getShortRole(s.pickup)}`;
    }

    const title = `${calendarMonth + 1}/${d} (${DAY_NAMES[dayOfWeek]})`;
    const clickHandler = calendarMultiSelect
      ? `toggleCalendarDateSelection('${key}')`
      : `openEditModal('${key}', '${title}')`;
    html += `
      <button onclick="${clickHandler}" class="btn-press min-h-[58px] p-1 rounded-xl border flex flex-col justify-between text-left transition ${cellBg}">
        <div class="flex items-center justify-between w-full">
          <span class="text-xs font-black ${numColor}">${d}</span>
          <span class="text-[10px] leading-none">${badges}</span>
        </div>
        <div class="text-[10px] font-extrabold text-slate-600 truncate w-full text-center mt-1">${roleText}</div>
      </button>
    `;
  }

  grid.innerHTML = html;
}

export function toggleCalendarMultiSelect() {
  scheduleUiState.calendarMultiSelect = !scheduleUiState.calendarMultiSelect;
  if (!scheduleUiState.calendarMultiSelect) {
    scheduleUiState.selectedCalendarKeys.clear();
  }
  updateCalendarMultiSelectUI();
  renderCalendar();
}

export function clearCalendarSelection() {
  scheduleUiState.selectedCalendarKeys.clear();
  updateCalendarMultiSelectUI();
  renderCalendar();
}

export function toggleCalendarDateSelection(key) {
  if (scheduleUiState.selectedCalendarKeys.has(key)) {
    scheduleUiState.selectedCalendarKeys.delete(key);
  } else {
    scheduleUiState.selectedCalendarKeys.add(key);
  }
  updateCalendarMultiSelectUI();
  renderCalendar();
}

export function openCalendarModal() {
  updateCalendarMultiSelectUI();
  renderCalendar();
  document.getElementById('calendarModal').classList.remove('hidden');
  openManagedModal('calendarModal');
}

export function closeCalendarModalDom() {
  scheduleUiState.calendarMultiSelect = false;
  scheduleUiState.selectedCalendarKeys.clear();
  updateCalendarMultiSelectUI();
  document.getElementById('calendarModal')?.classList.add('hidden');
}

export function closeCalendarModal() {
  closeManagedModal('calendarModal');
}

export function changeCalendarMonth(delta) {
  scheduleUiState.calendarMonth += delta;
  if (scheduleUiState.calendarMonth < 0) {
    scheduleUiState.calendarMonth = 11;
    scheduleUiState.calendarYear -= 1;
  } else if (scheduleUiState.calendarMonth > 11) {
    scheduleUiState.calendarMonth = 0;
    scheduleUiState.calendarYear += 1;
  }
  renderCalendar();
}
