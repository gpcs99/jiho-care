import { MAX_LOGS } from '../../config.js';
import { appState, getCurrentRole, runBoardTransaction } from '../../state.js';
import { closeManagedModal, openManagedModal } from '../../ui/modalManager.js';
import {
  escapeHtml,
  formatDuration,
  formatTime24ToKo,
  formatTimeFromDate,
  getTimeStr,
  toTimeInputValue
} from '../../utils.js';
import { computeStatusFromLogs, sortActionLogsDesc } from '../daycare/helpers.js';
import { HIGH_FEVER_TEMP_C } from '../health/helpers.js';
import { formatHealthLogSummary } from '../health/render.js';
import { sortMealLogsDesc } from '../meal/actions.js';
import { sortSleepLogsDesc } from '../sleep/actions.js';
import { scheduleUiState } from './state.js';

export function renderModalDayLogs(key) {
  const container = document.getElementById('modalDayLogs');
  if (!container) return;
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
  dayHealth.forEach((l) => {
    const summaryText = formatHealthLogSummary(l);
    const isFever = l.type === 'temp' && Number(l.tempC) >= HIGH_FEVER_TEMP_C;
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

export function openDayLogAddModal() {
  if (!scheduleUiState.editingDayKey) return;
  document.getElementById('dayLogAddTitle').textContent = `${scheduleUiState.editingDayKey} 돌봄 기록 추가`;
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
  if (!scheduleUiState.editingDayKey) return;
  const targetDayKey = scheduleUiState.editingDayKey;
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
      mealLogs: sortMealLogsDesc([newEntry, ...(state.mealLogs || [])]).slice(0, MAX_LOGS)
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
      sleepLogs: sortSleepLogsDesc([newEntry, ...(state.sleepLogs || [])]).slice(0, MAX_LOGS)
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
      const nextLogs = sortActionLogsDesc([newEntry, ...(state.logs || [])]).slice(0, MAX_LOGS);
      return {
        logs: nextLogs,
        ...computeStatusFromLogs(nextLogs)
      };
    });
  }
}
