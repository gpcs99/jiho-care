import { appState } from '../../state.js';
import { renderDailyLogListHtml } from '../../ui/logList.js';
import { escapeHtml, formatShortDate, getTodayKey } from '../../utils.js';

export function renderDaycareSection() {
  const daycareLabel = document.getElementById('daycareBtnLabel');
  const daycareBadge = document.getElementById('daycareBtnBadge');
  const daycareBtn = document.getElementById('daycareBtn');
  if (daycareBtn && daycareLabel && daycareBadge) {
    if (appState.isAtDaycare) {
      daycareLabel.innerHTML = '<span class="text-2xl">🏡</span> 어린이집 하원';
      daycareBadge.textContent = '하원 누르기';
      daycareBtn.className = 'btn-press w-full bg-sky-50 hover:bg-sky-100 border-2 border-sky-500 text-sky-900 rounded-xl py-4 px-5 flex items-center justify-between transition';
      daycareBadge.className = 'text-xs font-bold bg-sky-500 text-white px-2.5 py-1 rounded-lg';
    } else {
      daycareLabel.innerHTML = '<span class="text-2xl">🎒</span> 어린이집 등원';
      daycareBadge.textContent = '등원 누르기';
      daycareBtn.className = 'btn-press w-full bg-emerald-50 hover:bg-emerald-100 border-2 border-emerald-500 text-emerald-900 rounded-xl py-4 px-5 flex items-center justify-between transition';
      daycareBadge.className = 'text-xs font-bold bg-emerald-500 text-white px-2.5 py-1 rounded-lg';
    }
  }

  const outingLabel = document.getElementById('outingBtnLabel');
  const outingBadge = document.getElementById('outingBtnBadge');
  const outingBtn = document.getElementById('outingBtn');
  const outingMemoInput = document.getElementById('outingMemoInput');
  if (outingBtn && outingLabel && outingBadge) {
    if (appState.isOuting) {
      const memoSuffix = appState.outingMemo ? ` <span class="text-sm font-bold bg-indigo-100 text-indigo-800 px-2 py-0.5 rounded-md">${escapeHtml(appState.outingMemo)}</span>` : '';
      outingLabel.innerHTML = `<span class="text-2xl">🏠</span> 지호랑 집 도착${memoSuffix}`;
      outingBadge.textContent = '도착 누르기';
      outingBtn.className = 'btn-press w-full bg-indigo-50 hover:bg-indigo-100 border-2 border-indigo-500 text-indigo-950 rounded-xl py-4 px-5 flex items-center justify-between transition';
      outingBadge.className = 'text-xs font-bold bg-indigo-600 text-white px-2.5 py-1 rounded-lg';
      if (outingMemoInput) outingMemoInput.classList.add('hidden');
    } else {
      outingLabel.innerHTML = '<span class="text-2xl">🚶‍♂️</span> 지호랑 외출';
      outingBadge.textContent = '누르기';
      outingBtn.className = 'btn-press w-full bg-amber-50 hover:bg-amber-100 border-2 border-amber-500 text-amber-950 rounded-xl py-4 px-5 flex items-center justify-between transition';
      outingBadge.className = 'text-xs font-bold bg-amber-500 text-white px-2.5 py-1 rounded-lg';
      if (outingMemoInput) outingMemoInput.classList.remove('hidden');
    }
  }

  const logs = appState.logs || [];
  const todayKey = getTodayKey();
  const todayLogs = logs.filter(l => l.dateKey === todayKey);

  const daycareHeaderBadge = document.getElementById('daycareHeaderBadge');
  if (daycareHeaderBadge) {
    if (appState.isOuting) {
      daycareHeaderBadge.textContent = '🚶 외출 중';
      daycareHeaderBadge.className = 'text-xs font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full shrink-0';
    } else if (appState.isAtDaycare) {
      daycareHeaderBadge.textContent = '🏫 등원 중';
      daycareHeaderBadge.className = 'text-xs font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full shrink-0';
    } else if (todayLogs.some(l => /하원/.test(l.text || ''))) {
      daycareHeaderBadge.textContent = '🏠 하원 완료';
      daycareHeaderBadge.className = 'text-xs font-bold text-sky-700 bg-sky-50 px-2 py-0.5 rounded-full shrink-0';
    } else {
      daycareHeaderBadge.textContent = '대기 중';
      daycareHeaderBadge.className = 'text-xs font-bold text-slate-400 bg-slate-100 px-2 py-0.5 rounded-full shrink-0';
    }
  }

  const logList = document.getElementById('actionLogList');
  if (!logList) return;

  const renderActionItem = (log, isPast) => `
      <li onclick="openActionLogEditModal(${log.id})" class="flex items-center justify-between bg-slate-50 hover:bg-slate-100 cursor-pointer px-3 py-2 rounded-lg transition">
        <span class="font-bold text-slate-800">${escapeHtml(log.text)}</span>
        <div class="flex items-center gap-2 shrink-0">
          <span class="text-xs text-slate-500">${escapeHtml(log.who)} · ${isPast && log.dateKey ? `${escapeHtml(formatShortDate(log.dateKey))} ` : ''}${escapeHtml(log.time)}</span>
          <button onclick="event.stopPropagation(); deleteActionLog(${log.id})" class="text-slate-300 hover:text-rose-500 px-1 text-base font-bold" title="삭제">&times;</button>
        </div>
      </li>
    `;

  logList.innerHTML = renderDailyLogListHtml({
    logs,
    todayKey,
    pastKey: 'action',
    emptyText: '오늘 기록된 알림이 없습니다.',
    renderGroup: groupLogs => groupLogs.map(log => renderActionItem(log, false)).join('')
  });
}
