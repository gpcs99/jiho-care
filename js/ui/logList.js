import { RECENT_DISPLAY_LIMIT } from '../config.js';
import { escapeHtml, formatShortDate } from '../utils.js';

export const showPastLogs = {
  sleep: false,
  meal: false,
  action: false,
  health: false
};

export function renderPastLogsByDate(logs, renderGroupContentFn) {
  const groups = new Map();
  logs.forEach((log) => {
    const key = log.dateKey || 'unknown';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(log);
  });

  let html = '';
  groups.forEach((groupLogs, dateKey) => {
    const label = dateKey === 'unknown' ? '날짜 미상' : formatShortDate(dateKey);
    html += `<li class="pt-2 first:pt-1"><div class="text-[11px] font-extrabold text-slate-500 bg-slate-100/80 px-2 py-0.5 rounded inline-block">${escapeHtml(label)}</div></li>`;
    html += renderGroupContentFn(groupLogs);
  });
  return html;
}

export function renderDailyLogListHtml({
  logs,
  todayKey,
  pastKey,
  emptyText,
  renderGroup,
  pastLimit = RECENT_DISPLAY_LIMIT
}) {
  const list = Array.isArray(logs) ? logs : [];
  const todayLogs = list.filter(l => l.dateKey === todayKey);
  const pastLogs = list.filter(l => l.dateKey !== todayKey).slice(0, pastLimit);

  let html = '';
  if (todayLogs.length === 0) {
    html = `<li class="text-slate-400 text-xs py-1">${escapeHtml(emptyText)}</li>`;
  } else {
    html = renderGroup(todayLogs);
  }

  if (pastLogs.length > 0) {
    const isOpen = Boolean(showPastLogs[pastKey]);
    if (isOpen) {
      html += '<li class="pt-1 text-[11px] font-bold text-slate-400">이전 기록</li>';
      html += renderPastLogsByDate(pastLogs, renderGroup);
    }
    html += `
      <li class="pt-1">
        <button type="button" onclick="togglePastLogs('${pastKey}')" class="w-full text-center text-xs font-bold text-slate-500 hover:text-slate-700 bg-slate-100 hover:bg-slate-200/70 py-1.5 rounded-lg transition">
          ${isOpen ? '이전 기록 접기 ▲' : `이전 기록 보기 (${pastLogs.length}건) ▼`}
        </button>
      </li>
    `;
  }

  return html;
}
