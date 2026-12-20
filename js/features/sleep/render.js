import { appState } from '../../state.js';
import { renderDailyLogListHtml } from '../../ui/logList.js';
import { escapeHtml, formatDuration, formatShortDate, getTodayKey } from '../../utils.js';

export function renderSleepSection() {
  const sleepState = appState.sleepState || { isSleeping: false, startTime: null, startStr: '' };
  const sleepLogs = appState.sleepLogs || [];

  const sleepBtn = document.getElementById('sleepBtn');
  const sleepLabel = document.getElementById('sleepBtnLabel');
  const sleepBadge = document.getElementById('sleepBtnBadge');
  const sleepStatusBadge = document.getElementById('sleepStatusBadge');
  const sleepProgressInfo = document.getElementById('sleepProgressInfo');
  const sleepStartTimeText = document.getElementById('sleepStartTimeText');
  const sleepElapsedText = document.getElementById('sleepElapsedText');

  if (sleepBtn && sleepLabel && sleepBadge && sleepStatusBadge && sleepProgressInfo) {
    if (sleepState.isSleeping) {
      sleepLabel.innerHTML = '<span class="text-2xl">☀️</span> 수면 끝';
      sleepBadge.textContent = '일어났어요';
      sleepBtn.className = 'btn-press w-full bg-rose-50 hover:bg-rose-100 border-2 border-rose-500 text-rose-950 rounded-xl py-4 px-5 flex items-center justify-between transition';
      sleepBadge.className = 'text-xs font-bold bg-rose-500 text-white px-2.5 py-1 rounded-lg';
      sleepStatusBadge.textContent = '💤 수면 중';
      sleepStatusBadge.className = 'text-xs font-bold text-violet-600 bg-violet-100 px-2 py-0.5 rounded-full';

      sleepProgressInfo.classList.remove('hidden');
      if (sleepStartTimeText) sleepStartTimeText.textContent = `시작: ${sleepState.startStr}`;
      const elapsedMs = Math.max(0, Date.now() - (sleepState.startTime || Date.now()));
      if (sleepElapsedText) sleepElapsedText.textContent = `${formatDuration(elapsedMs)} 경과`;
    } else {
      sleepLabel.innerHTML = '<span class="text-2xl">🌙</span> 수면 시작';
      sleepBadge.textContent = '시작하기';
      sleepBtn.className = 'btn-press w-full bg-violet-50 hover:bg-violet-100 border-2 border-violet-500 text-violet-950 rounded-xl py-4 px-5 flex items-center justify-between transition';
      sleepBadge.className = 'text-xs font-bold bg-violet-600 text-white px-2.5 py-1 rounded-lg';
      sleepStatusBadge.textContent = '대기 중';
      sleepStatusBadge.className = 'text-xs font-bold text-slate-400';

      sleepProgressInfo.classList.add('hidden');
    }
  }

  const todayKey = getTodayKey();
  const todayTotalMs = sleepLogs
    .filter(l => l.dateKey === todayKey)
    .reduce((acc, l) => acc + (l.durationMs || 0), 0);
  const sleepTotalToday = document.getElementById('sleepTotalToday');
  if (sleepTotalToday) {
    sleepTotalToday.textContent = todayTotalMs > 0 ? `오늘 총 ${formatDuration(todayTotalMs)}` : '';
  }

  const sleepLogList = document.getElementById('sleepLogList');
  if (!sleepLogList) return;

  const renderSleepItem = (log, isPast) => `
      <li class="flex items-center justify-between bg-slate-50 px-3 py-2 rounded-lg">
        <div>
          ${isPast && log.dateKey ? `<span class="mr-1.5 text-[11px] font-bold text-slate-500 bg-slate-200/70 px-1.5 py-0.5 rounded">${escapeHtml(formatShortDate(log.dateKey))}</span>` : ''}
          <span class="font-bold text-slate-800">${escapeHtml(log.startStr)} ~ ${escapeHtml(log.endStr)}</span>
          <span class="ml-1.5 text-xs font-extrabold text-violet-700 bg-violet-100 px-2 py-0.5 rounded-md">${escapeHtml(log.durationStr)}</span>
        </div>
        <div class="flex items-center gap-1.5">
          <span class="text-xs text-slate-400">${escapeHtml(log.who || '')}</span>
          <button onclick="openSleepLogEdit(${log.id})" class="text-slate-400 hover:text-violet-600 px-1 text-xs font-bold" title="시간 수정">✏️</button>
          <button onclick="deleteSleepLog(${log.id})" class="text-slate-300 hover:text-rose-500 px-1 text-base font-bold" title="삭제">&times;</button>
        </div>
      </li>
    `;

  sleepLogList.innerHTML = renderDailyLogListHtml({
    logs: sleepLogs,
    todayKey,
    pastKey: 'sleep',
    emptyText: '오늘 기록된 수면 내역이 없습니다.',
    renderGroup: groupLogs => groupLogs.map(log => renderSleepItem(log, false)).join('')
  });
}
