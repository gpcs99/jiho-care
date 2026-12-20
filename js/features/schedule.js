import { DAY_NAMES, MAX_LOGS } from '../config.js';
import { appState, createEmptySchedule, getCurrentRole, now, runBoardTransaction, saveState } from '../state.js';
import { closeManagedModal, openManagedModal } from '../ui/modalManager.js';
import {
  escapeHtml,
  formatDuration,
  formatTime24ToKo,
  formatTimeFromDate,
  getShortRole,
  getTimeStr,
  getTodayKey,
  toTimeInputValue
} from '../utils.js';
import { computeStatusFromLogs } from './daycare.js';

let editingDayKey = null;
let isBatchEditMode = false;
let calendarMultiSelect = false;
const selectedCalendarKeys = new Set();
let calendarYear = now.getFullYear();
let calendarMonth = now.getMonth();

export function getEditingDayKey() {
  return editingDayKey;
}

export function syncCalendarMonthIfClosed() {
  const calModal = document.getElementById('calendarModal');
  if (!calModal || calModal.classList.contains('hidden')) {
    calendarYear = now.getFullYear();
    calendarMonth = now.getMonth();
  }
}

export function renderModalDayLogs(key) {
  const container = document.getElementById('modalDayLogs');
  const countEl = document.getElementById('modalDayLogsCount');
  const dayActions = (appState.logs || []).filter(l => l.dateKey === key);
  const daySleeps = (appState.sleepLogs || []).filter(l => l.dateKey === key);
  const dayMeals = (appState.mealLogs || []).filter(l => l.dateKey === key);
  const dayHealth = (appState.healthLogs || []).filter(l => l.dateKey === key);

  const items = [];
  dayActions.forEach(l => items.push(`
    <button type="button" onclick="openActionLogEditModal(${l.id})" class="w-full text-left bg-slate-50 hover:bg-slate-100 px-2.5 py-2 rounded-lg flex justify-between items-center gap-2 transition">
      <span class="font-bold text-slate-700 truncate">${escapeHtml(l.text)}</span>
      <span class="text-slate-400 shrink-0">${escapeHtml(l.who)} · ${escapeHtml(l.time)} ✏️</span>
    </button>
  `));
  daySleeps.forEach(l => items.push(`
    <button type="button" onclick="openSleepLogEdit(${l.id})" class="w-full text-left bg-violet-50 hover:bg-violet-100 px-2.5 py-2 rounded-lg flex justify-between items-center gap-2 transition">
      <span class="font-bold text-violet-800 truncate">😴 수면 ${escapeHtml(l.startStr)} ~ ${escapeHtml(l.endStr)} (${escapeHtml(l.durationStr)})</span>
      <span class="text-violet-500 shrink-0">${escapeHtml(l.who || '')} ✏️</span>
    </button>
  `));
  dayMeals.forEach(l => items.push(`
    <button type="button" onclick="openMealEditModal(${l.id})" class="w-full text-left bg-emerald-50 hover:bg-emerald-100 px-2.5 py-2 rounded-lg flex justify-between items-center gap-2 transition">
      <span class="font-bold text-emerald-800 truncate">${escapeHtml(l.icon)} ${escapeHtml(l.category)}${l.note ? ` (${escapeHtml(l.note)})` : ''}</span>
      <span class="text-emerald-600 shrink-0">${escapeHtml(l.who || '')} · ${escapeHtml(l.timeStr)} ✏️</span>
    </button>
  `));
  dayHealth.forEach(l => {
    let summaryText = '';
    if (l.type === 'temp') {
      const tempVal = Number.isFinite(Number(l.tempC)) ? `${Number(l.tempC).toFixed(1)}℃` : '';
      summaryText = `🌡️ 체온 ${tempVal}${l.note ? ` (${l.note})` : ''}`;
    } else if (l.type === 'fever_med') {
      const dosePart = l.dose ? ` ${l.dose}` : '';
      summaryText = `💊 해열제 ${l.medName || ''}${dosePart}${l.note ? ` (${l.note})` : ''}`;
    } else if (l.type === 'bowel') {
      summaryText = `${l.icon || '💩'} ${l.subtype || '배변'}${l.note ? ` (${l.note})` : ''}`;
    } else if (l.type === 'condition') {
      summaryText = `${l.icon || '🩺'} ${l.tag || '컨디션'}${l.note ? ` (${l.note})` : ''}`;
    } else {
      summaryText = `🩺 건강 기록${l.note ? ` (${l.note})` : ''}`;
    }
    const isFever = l.type === 'temp' && Number(l.tempC) >= 38.0;
    const rowCls = isFever
      ? 'bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200'
      : 'bg-pink-50/70 hover:bg-pink-100 text-rose-900';
    items.push(`
      <div role="button" tabindex="0" onclick="openHealthEditModal(${l.id})" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openHealthEditModal(${l.id});}" class="w-full ${rowCls} cursor-pointer px-2.5 py-2 rounded-lg flex justify-between items-center gap-2 transition">
        <span class="font-bold truncate">${escapeHtml(summaryText)}</span>
        <div class="flex items-center gap-1.5 shrink-0">
          <span class="text-rose-500">${escapeHtml(l.who || '')} · ${escapeHtml(l.timeStr || '')} ✏️</span>
          <button type="button" onclick="event.stopPropagation(); deleteHealthLog(${l.id})" class="text-rose-300 hover:text-rose-600 px-1 text-sm font-bold" title="삭제">&times;</button>
        </div>
      </div>
    `);
  });

  if (countEl) {
    countEl.textContent = items.length > 0 ? `(총 ${items.length}건 · 눌러서 수정)` : '';
  }

  if (items.length === 0) {
    container.innerHTML = '<p class="text-slate-400 py-1">이 날짜에 기록된 내역이 없습니다.</p>';
  } else {
    container.innerHTML = items.join('');
  }
}

export function openEditModal(key, title) {
  isBatchEditMode = false;
  editingDayKey = key;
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
  if (isBatchEditMode || !editingDayKey) return;
  const [y, m, d] = editingDayKey.split('-').map(Number);
  const nextDate = new Date(y, m - 1, d + offset);
  const newKey = `${nextDate.getFullYear()}-${String(nextDate.getMonth() + 1).padStart(2, '0')}-${String(nextDate.getDate()).padStart(2, '0')}`;
  const newTitle = `${nextDate.getMonth() + 1}/${nextDate.getDate()} (${DAY_NAMES[nextDate.getDay()]})`;
  openEditModal(newKey, newTitle);
}

export function openBatchEditModal() {
  if (selectedCalendarKeys.size === 0) {
    alert('먼저 달력에서 날짜를 하나 이상 선택해 주세요.');
    return;
  }
  isBatchEditMode = true;
  editingDayKey = null;
  document.getElementById('modalDayTitle').textContent = `선택한 ${selectedCalendarKeys.size}개 날짜 일괄 수정`;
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
  isBatchEditMode = false;
  editingDayKey = null;
}

export function closeModal() {
  closeManagedModal('editModal');
}

export function toggleHolidayMode(isHoliday) {
  const normalFields = document.getElementById('modalNormalFields');
  if (isHoliday) {
    normalFields.classList.add('hidden');
  } else {
    normalFields.classList.remove('hidden');
  }
}

export function saveDaySchedule() {
  if (!isBatchEditMode && !editingDayKey) return;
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
  if (isBatchEditMode) {
    const targetKeys = Array.from(selectedCalendarKeys);
    targetKeys.forEach(key => {
      appState.schedules[key] = { ...scheduleData };
    });
    selectedCalendarKeys.clear();
    calendarMultiSelect = false;
    updateCalendarMultiSelectUI();
    changedFields = targetKeys.map(k => `schedules.${k}`);
  } else {
    appState.schedules[editingDayKey] = scheduleData;
    changedFields = [`schedules.${editingDayKey}`];
  }

  closeModal();
  saveState(changedFields);
  const calModal = document.getElementById('calendarModal');
  if (calModal && !calModal.classList.contains('hidden')) {
    renderCalendar();
  }
}

export function openDayLogAddModal() {
  if (!editingDayKey) return;
  document.getElementById('dayLogAddTitle').textContent = `${editingDayKey} 돌봄 기록 추가`;
  const nowTime = toTimeInputValue(Date.now());
  document.getElementById('dayLogAddMealTime').value = nowTime;
  document.getElementById('dayLogAddMealNote').value = '';
  document.getElementById('dayLogAddSleepStart').value = nowTime;
  document.getElementById('dayLogAddSleepEnd').value = nowTime;
  document.getElementById('dayLogAddActionTime').value = nowTime;
  document.getElementById('dayLogAddActionMemo').value = '';
  toggleDayLogAddFields();
  document.getElementById('dayLogAddModal').classList.remove('hidden');
  openManagedModal('dayLogAddModal');
}

export function closeDayLogAddModalDom() {
  document.getElementById('dayLogAddModal')?.classList.add('hidden');
}

export function closeDayLogAddModal() {
  closeManagedModal('dayLogAddModal');
}

export function toggleDayLogAddFields() {
  const type = document.getElementById('dayLogAddType').value;
  document.getElementById('dayLogAddMealFields').classList.toggle('hidden', type !== 'meal');
  document.getElementById('dayLogAddSleepFields').classList.toggle('hidden', type !== 'sleep');
  document.getElementById('dayLogAddActionFields').classList.toggle('hidden', type !== 'action');
}

export function saveDayLogAdd(e) {
  if (e) e.preventDefault();
  if (!editingDayKey) return;
  const targetDayKey = editingDayKey;
  const type = document.getElementById('dayLogAddType').value;
  const role = getCurrentRole();

  if (type === 'meal') {
    const [category, icon] = document.getElementById('dayLogAddMealCat').value.split('|');
    const timeVal = document.getElementById('dayLogAddMealTime').value;
    const note = document.getElementById('dayLogAddMealNote').value.trim();
    let timeStr = getTimeStr();
    if (timeVal) {
      const [hh, mm] = timeVal.split(':').map(Number);
      if (!isNaN(hh) && !isNaN(mm)) timeStr = formatTime24ToKo(hh, mm);
    }
    const newEntry = {
      id: Date.now(),
      category,
      icon,
      note,
      timeStr,
      dateKey: targetDayKey,
      who: role
    };
    closeDayLogAddModal();
    runBoardTransaction((state) => ({
      mealLogs: [newEntry, ...(state.mealLogs || [])].slice(0, MAX_LOGS)
    }));
  } else if (type === 'sleep') {
    const startVal = document.getElementById('dayLogAddSleepStart').value;
    const endVal = document.getElementById('dayLogAddSleepEnd').value;
    if (!startVal || !endVal) {
      alert('시작 시간과 끝 시간을 모두 입력해 주세요.');
      return;
    }
    const [sh, sm] = startVal.split(':').map(Number);
    const [eh, em] = endVal.split(':').map(Number);
    const [y, m, d] = targetDayKey.split('-').map(Number);
    const startD = new Date(y, m - 1, d, sh, sm, 0);
    const endD = new Date(y, m - 1, d, eh, em, 0);
    if (endD < startD) endD.setDate(endD.getDate() + 1);
    const durationMs = Math.max(0, endD.getTime() - startD.getTime());
    const newEntry = {
      id: Date.now(),
      startTime: startD.getTime(),
      endTime: endD.getTime(),
      startStr: formatTimeFromDate(startD),
      endStr: formatTimeFromDate(endD),
      durationMs,
      durationStr: formatDuration(durationMs),
      dateKey: targetDayKey,
      who: role
    };
    closeDayLogAddModal();
    runBoardTransaction((state) => ({
      sleepLogs: [newEntry, ...(state.sleepLogs || [])].slice(0, MAX_LOGS)
    }));
  } else if (type === 'action') {
    const baseText = document.getElementById('dayLogAddActionPreset').value;
    const timeVal = document.getElementById('dayLogAddActionTime').value;
    const memo = document.getElementById('dayLogAddActionMemo').value.trim();
    let timeStr = getTimeStr();
    if (timeVal) {
      const [hh, mm] = timeVal.split(':').map(Number);
      if (!isNaN(hh) && !isNaN(mm)) timeStr = formatTime24ToKo(hh, mm);
    }
    const finalText = memo ? `${baseText} (${memo})` : baseText;
    const newEntry = {
      id: Date.now(),
      text: finalText,
      who: role,
      time: timeStr,
      dateKey: targetDayKey
    };
    closeDayLogAddModal();
    runBoardTransaction((state) => {
      const nextLogs = [newEntry, ...(state.logs || [])].slice(0, MAX_LOGS);
      return {
        logs: nextLogs,
        ...computeStatusFromLogs(nextLogs)
      };
    });
  }
}

export function renderCalendar() {
  document.getElementById('calendarMonthTitle').textContent = `${calendarYear}년 ${calendarMonth + 1}월`;
  const grid = document.getElementById('calendarGrid');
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

function updateCalendarMultiSelectUI() {
  const btn = document.getElementById('calendarMultiSelectBtn');
  const bar = document.getElementById('calendarMultiSelectBar');
  const countEl = document.getElementById('calendarSelectedCount');
  if (btn) {
    btn.textContent = calendarMultiSelect ? '선택 모드 끄기' : '여러 날짜 선택';
    btn.className = calendarMultiSelect
      ? 'btn-press text-xs font-bold px-2.5 py-1.5 rounded-lg border border-indigo-500 bg-indigo-600 text-white hover:bg-indigo-700 transition'
      : 'btn-press text-xs font-bold px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200 transition';
  }
  if (bar) {
    bar.classList.toggle('hidden', !calendarMultiSelect);
  }
  if (countEl) {
    countEl.textContent = `${selectedCalendarKeys.size}일 선택됨`;
  }
}

export function toggleCalendarMultiSelect() {
  calendarMultiSelect = !calendarMultiSelect;
  if (!calendarMultiSelect) {
    selectedCalendarKeys.clear();
  }
  updateCalendarMultiSelectUI();
  renderCalendar();
}

export function clearCalendarSelection() {
  selectedCalendarKeys.clear();
  updateCalendarMultiSelectUI();
  renderCalendar();
}

export function toggleCalendarDateSelection(key) {
  if (selectedCalendarKeys.has(key)) {
    selectedCalendarKeys.delete(key);
  } else {
    selectedCalendarKeys.add(key);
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
  calendarMultiSelect = false;
  selectedCalendarKeys.clear();
  updateCalendarMultiSelectUI();
  document.getElementById('calendarModal')?.classList.add('hidden');
}

export function closeCalendarModal() {
  closeManagedModal('calendarModal');
}

export function changeCalendarMonth(delta) {
  calendarMonth += delta;
  if (calendarMonth < 0) {
    calendarMonth = 11;
    calendarYear -= 1;
  } else if (calendarMonth > 11) {
    calendarMonth = 0;
    calendarYear += 1;
  }
  renderCalendar();
}
