import { appState, weekDates } from '../../state.js';
import { escapeHtml, getPersonBadge } from '../../utils.js';
import { renderCalendar } from './calendar.js';
import { renderModalDayLogs } from './dayLogs.js';
import { getEditingDayKey } from './state.js';

export function renderScheduleSection() {
  const weekList = document.getElementById('weekScheduleList');
  if (weekList) {
    weekList.innerHTML = weekDates.map((w) => {
      const s = appState.schedules[w.key];
      const title = `${w.month}/${w.date} (${w.dayName})` + (s.isHoliday ? ' 휴원' : '');

      let cardBg = w.isToday ? 'border-indigo-500 bg-indigo-50/40 ring-1 ring-indigo-500' : 'border-slate-200 bg-slate-50/50 hover:bg-slate-100/70';
      if (s.isHoliday) {
        cardBg = w.isToday ? 'border-slate-400 bg-slate-200/80 ring-1 ring-slate-400' : 'border-slate-300 bg-slate-100 text-slate-500';
      }

      return `
      <div onclick="openEditModal('${w.key}', '${w.month}/${w.date} (${w.dayName})')" class="btn-press cursor-pointer rounded-xl p-3.5 border transition ${cardBg}">
        <div class="flex items-center justify-between mb-2">
          <div class="flex items-center gap-2">
            <span class="font-black text-base ${w.isToday && !s.isHoliday ? 'text-indigo-700' : 'text-slate-800'}">${title}</span>
            ${w.isToday ? '<span class="text-[11px] font-black bg-indigo-600 text-white px-2 py-0.5 rounded-full">오늘</span>' : ''}
          </div>
          <div class="flex items-center gap-1.5">
            ${s.extendedCare && !s.isHoliday ? '<span class="text-xs font-extrabold bg-indigo-100 text-indigo-800 border border-indigo-200 px-2 py-0.5 rounded-full">🌙 연장</span>' : ''}
            ${s.parentVacation ? '<span class="text-xs font-extrabold bg-blue-100 text-blue-800 border border-blue-300 px-2 py-0.5 rounded-full">🏖️ 휴가</span>' : ''}
            ${s.parentStay ? '<span class="text-xs font-extrabold bg-amber-100 text-amber-900 border border-amber-300 px-2.5 py-0.5 rounded-full">👵👴 방문</span>' : ''}
            <span class="text-xs text-slate-400">수정 &rsaquo;</span>
          </div>
        </div>
        ${s.isHoliday ? `
          <div class="py-1 text-center font-black text-slate-500 text-sm tracking-wide bg-white/60 rounded-lg border border-slate-200">
            🏠 어린이집 휴원일
          </div>
        ` : (w.isWeekendDay && !s.dropoff && !s.pickup) ? `
          <div class="py-1 text-center font-bold text-slate-500 text-xs bg-white/70 rounded-lg border border-slate-200">
            ✨ 주말 (등·하원 없음)
          </div>
        ` : `
          <div class="flex items-center gap-4 text-sm">
            <div class="flex items-center gap-1.5">
              <span class="text-slate-500 font-medium">등원:</span>
              ${getPersonBadge(s.dropoff)}
            </div>
            <div class="flex items-center gap-1.5">
              <span class="text-slate-500 font-medium">하원:</span>
              ${getPersonBadge(s.pickup)}
            </div>
          </div>
        `}
        ${s.note ? `<div class="mt-2 text-xs font-medium text-slate-600 bg-white px-2.5 py-1.5 rounded-lg border border-slate-200">📌 ${escapeHtml(s.note)}</div>` : ''}
      </div>
    `;
    }).join('');
  }

  const calModal = document.getElementById('calendarModal');
  if (calModal && !calModal.classList.contains('hidden')) {
    renderCalendar();
  }
  const editingDayKey = getEditingDayKey();
  const editModal = document.getElementById('editModal');
  if (editModal && !editModal.classList.contains('hidden') && editingDayKey) {
    renderModalDayLogs(editingDayKey);
  }
}
