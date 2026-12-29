import { appState } from '../../state.js';
import { escapeHtml, getTodayKey } from '../../utils.js';
import { buildWeeklyTimeline, TIMELINE_FILTER_CATEGORIES } from './compute.js';

let timelineSortOrder = 'asc';
let timelineCategoryFilter = 'ALL';
const expandedDateKeys = new Set();
let lastAutoOpenedTodayKey = '';
let cachedDayKeys = [];

const ACCENT_DOT_MAP = {
  emerald: 'bg-emerald-500 ring-emerald-100',
  sky: 'bg-sky-500 ring-sky-100',
  amber: 'bg-amber-500 ring-amber-100',
  violet: 'bg-violet-500 ring-violet-100',
  rose: 'bg-rose-500 ring-rose-100',
  teal: 'bg-teal-500 ring-teal-100'
};

const BADGE_CLASS_MAP = {
  violet: 'text-[11px] font-extrabold text-violet-700 bg-violet-100 px-1.5 py-0.5 rounded-md',
  'violet-active': 'text-[11px] font-extrabold text-white bg-violet-600 px-1.5 py-0.5 rounded-md animate-pulse',
  'rose-strong': 'text-[11px] font-black text-rose-700 bg-rose-100 px-1.5 py-0.5 rounded-md',
  slate: 'text-[11px] font-bold text-slate-700 bg-white border border-slate-200 px-1.5 py-0.5 rounded-md'
};

function ensureDefaultExpandedToday(todayKey, validDateKeys) {
  const validSet = new Set(validDateKeys);
  for (const key of [...expandedDateKeys]) {
    if (!validSet.has(key)) {
      expandedDateKeys.delete(key);
    }
  }
  if (lastAutoOpenedTodayKey !== todayKey) {
    expandedDateKeys.add(todayKey);
    lastAutoOpenedTodayKey = todayKey;
  }
}

function syncTimelineControlsUI(allExpanded) {
  const ascBtn = document.getElementById('timelineSortAscBtn');
  const descBtn = document.getElementById('timelineSortDescBtn');
  const activeSortCls = 'px-2.5 py-1 rounded-md bg-white text-slate-800 shadow-sm font-extrabold transition';
  const inactiveSortCls = 'px-2.5 py-1 rounded-md text-slate-500 hover:text-slate-700 font-bold transition';
  if (ascBtn) {
    ascBtn.className = timelineSortOrder === 'asc' ? activeSortCls : inactiveSortCls;
    ascBtn.setAttribute('aria-pressed', String(timelineSortOrder === 'asc'));
  }
  if (descBtn) {
    descBtn.className = timelineSortOrder === 'desc' ? activeSortCls : inactiveSortCls;
    descBtn.setAttribute('aria-pressed', String(timelineSortOrder === 'desc'));
  }

  const toggleAllBtn = document.getElementById('timelineToggleAllBtn');
  if (toggleAllBtn) {
    toggleAllBtn.textContent = allExpanded ? '오늘만 보기' : '모두 펼치기';
  }

  const chipsContainer = document.getElementById('timelineFilterChips');
  if (chipsContainer) {
    const activeChipCls = 'btn-press shrink-0 px-2.5 py-1 rounded-full text-xs font-extrabold border transition bg-indigo-600 text-white border-indigo-600';
    const inactiveChipCls = 'btn-press shrink-0 px-2.5 py-1 rounded-full text-xs font-bold border transition bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100';
    chipsContainer.querySelectorAll('[data-timeline-filter]').forEach((btn) => {
      const target = btn.dataset.timelineFilter;
      const isSelected = target === timelineCategoryFilter;
      btn.className = isSelected ? activeChipCls : inactiveChipCls;
      btn.setAttribute('aria-pressed', String(isSelected));
    });
  }
}

function isValidNumericId(id) {
  if (id === null || id === undefined || typeof id === 'boolean') return false;
  if (typeof id === 'string' && id.trim() === '') return false;
  return Number.isFinite(Number(id));
}

function getRowActionMarkup(item, deleteAriaLabel) {
  const safeAria = escapeHtml(deleteAriaLabel || '기록 삭제');
  if (item.domain === 'sleep' && item.isActiveSleep) {
    return {
      rowClick: 'openSleepStartEdit()',
      deleteBtn: ''
    };
  }
  if (!isValidNumericId(item.id)) {
    return { rowClick: '', deleteBtn: '' };
  }
  const safeId = Number(item.id);
  if (item.domain === 'daycare') {
    return {
      rowClick: `openActionLogEditModal(${safeId})`,
      deleteBtn: `<button type="button" onclick="event.stopPropagation(); deleteActionLog(${safeId})" onkeydown="event.stopPropagation()" class="text-slate-300 hover:text-rose-500 px-1 text-base font-bold leading-none" title="삭제" aria-label="${safeAria}">&times;</button>`
    };
  }
  if (item.domain === 'sleep') {
    return {
      rowClick: `openSleepLogEdit(${safeId})`,
      deleteBtn: `<button type="button" onclick="event.stopPropagation(); deleteSleepLog(${safeId})" onkeydown="event.stopPropagation()" class="text-slate-300 hover:text-rose-500 px-1 text-base font-bold leading-none" title="삭제" aria-label="${safeAria}">&times;</button>`
    };
  }
  if (item.domain === 'meal') {
    return {
      rowClick: `openMealEditModal(${safeId})`,
      deleteBtn: `<button type="button" onclick="event.stopPropagation(); deleteMealLog(${safeId})" onkeydown="event.stopPropagation()" class="text-slate-300 hover:text-rose-500 px-1 text-base font-bold leading-none" title="삭제" aria-label="${safeAria}">&times;</button>`
    };
  }
  return {
    rowClick: `openHealthEditModal(${safeId})`,
    deleteBtn: `<button type="button" onclick="event.stopPropagation(); deleteHealthLog(${safeId})" onkeydown="event.stopPropagation()" class="text-slate-300 hover:text-rose-500 px-1 text-base font-bold leading-none" title="삭제" aria-label="${safeAria}">&times;</button>`
  };
}

function renderDaySummaryBadges(day, isFilterActive) {
  const { summary, filteredItems } = day;
  if (summary.totalCount === 0) {
    return '<span class="text-[11px] font-bold text-slate-400 bg-slate-100 px-2 py-0.5 rounded-full">기록 없음</span>';
  }

  const chips = [];
  if (isFilterActive) {
    chips.push(`<span class="text-[11px] font-extrabold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-full">${filteredItems.length}/${summary.totalCount}건</span>`);
  } else {
    chips.push(`<span class="text-[11px] font-extrabold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-full">${summary.totalCount}건</span>`);
  }

  if (summary.hasActiveSleep) {
    chips.push('<span class="text-[11px] font-bold text-violet-700 bg-violet-100 px-1.5 py-0.5 rounded-full">🌙 수면 중</span>');
  }
  if (summary.sleepStr) {
    chips.push(`<span class="text-[11px] font-bold text-violet-700 bg-violet-50 px-1.5 py-0.5 rounded-full">😴 ${escapeHtml(summary.sleepStr)}</span>`);
  }

  if (summary.mealCount > 0) {
    chips.push(`<span class="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded-full">🍚 ${summary.mealCount}</span>`);
  }
  if (summary.bowelCount > 0) {
    chips.push(`<span class="text-[11px] font-bold text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded-full">💩 ${summary.bowelCount}</span>`);
  }
  if (summary.hasFever) {
    chips.push('<span class="text-[11px] font-black text-rose-700 bg-rose-100 px-1.5 py-0.5 rounded-full">🌡️ 발열</span>');
  }

  return chips.join('');
}

function renderTimelineItem(item, isLast) {
  const dotCls = ACCENT_DOT_MAP[item.accent] || 'bg-slate-400 ring-slate-100';
  const badgeCls = BADGE_CLASS_MAP[item.badgeTone] || BADGE_CLASS_MAP.slate;
  const titleText = item.icon ? `${item.icon} ${item.title}` : item.title;
  const deleteAriaLabel = `${item.timeLabel ? `${item.timeLabel} ` : ''}${titleText} 기록 삭제`;
  const { rowClick, deleteBtn } = getRowActionMarkup(item, deleteAriaLabel);
  const cardBg = item.isActiveSleep
    ? 'bg-violet-50/90 hover:bg-violet-100/80 border border-violet-200'
    : 'bg-slate-50/90 hover:bg-slate-100 border border-slate-100';
  const badgeAttr = item.isActiveSleep ? ' data-timeline-sleep-elapsed="true"' : '';
  const interactiveAttrs = rowClick
    ? `role="button" tabindex="0" onclick="${rowClick}" onkeydown="if(event.target===this&&(event.key==='Enter'||event.key===' ')){event.preventDefault();${rowClick};}"`
    : '';
  const cursorCls = rowClick ? 'cursor-pointer' : '';

  return `
    <li class="relative flex items-stretch gap-2.5">
      <div class="w-[62px] shrink-0 text-right pt-2.5">
        <span class="text-[11px] font-bold text-slate-500 whitespace-nowrap">${escapeHtml(item.timeLabel || '-')}</span>
      </div>
      <div class="relative flex flex-col items-center shrink-0 w-3">
        <span class="w-2.5 h-2.5 rounded-full ring-4 mt-3 shrink-0 z-10 ${dotCls}"></span>
        ${isLast ? '' : '<span class="w-0.5 flex-1 bg-slate-200 mt-1"></span>'}
      </div>
      <div class="flex-1 min-w-0 ${isLast ? 'pb-0.5' : 'pb-2'}">
        <div ${interactiveAttrs} class="${cardBg} ${cursorCls} rounded-xl px-3 py-2 flex items-start justify-between gap-2 transition">
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-1.5 flex-wrap">
              <span class="text-sm font-bold text-slate-800 break-words">${escapeHtml(titleText)}</span>
              ${item.badgeText ? `<span class="${badgeCls}"${badgeAttr}>${escapeHtml(item.badgeText)}</span>` : ''}
            </div>
            ${item.note ? `<div class="text-xs text-slate-600 mt-0.5 break-words">${escapeHtml(item.note)}</div>` : ''}
          </div>
          <div class="flex items-center gap-1 shrink-0 pt-0.5">
            ${item.who ? `<span class="text-[11px] font-medium text-slate-400">${escapeHtml(item.who)}</span>` : ''}
            ${deleteBtn}
          </div>
        </div>
      </div>
    </li>
  `;
}

export function toggleTimelineDay(dateKey) {
  if (!dateKey) return;
  if (expandedDateKeys.has(dateKey)) {
    expandedDateKeys.delete(dateKey);
  } else {
    expandedDateKeys.add(dateKey);
  }
  renderTimelineSection();
}

export function toggleAllTimelineDays() {
  const todayKey = cachedDayKeys[0] || getTodayKey();
  const keys = cachedDayKeys.length > 0 ? cachedDayKeys : [todayKey];
  const allExpanded = keys.every(k => expandedDateKeys.has(k));
  expandedDateKeys.clear();
  if (allExpanded) {
    expandedDateKeys.add(todayKey);
  } else {
    keys.forEach(k => expandedDateKeys.add(k));
  }
  renderTimelineSection();
}

export function setTimelineSortOrder(order) {
  if (order !== 'asc' && order !== 'desc') return;
  timelineSortOrder = order;
  renderTimelineSection();
}

export function setTimelineCategoryFilter(category) {
  timelineCategoryFilter = TIMELINE_FILTER_CATEGORIES.includes(category) ? category : 'ALL';
  renderTimelineSection();
}

export function renderTimelineSection(referenceDate = new Date()) {
  const timeline = buildWeeklyTimeline(appState, {
    referenceDate,
    nowMs: Date.now(),
    sortOrder: timelineSortOrder,
    categoryFilter: timelineCategoryFilter
  });

  cachedDayKeys = timeline.days.map(d => d.dateKey);
  ensureDefaultExpandedToday(timeline.todayKey, cachedDayKeys);

  const allExpanded = cachedDayKeys.length > 0 && cachedDayKeys.every(k => expandedDateKeys.has(k));
  syncTimelineControlsUI(allExpanded);

  const isFilterActive = timelineCategoryFilter !== 'ALL';
  const headerBadge = document.getElementById('timelineHeaderBadge');
  if (headerBadge) {
    if (timeline.todayCount > 0) {
      headerBadge.textContent = isFilterActive
        ? `오늘 ${timeline.todayFilteredCount}/${timeline.todayCount}건`
        : `오늘 ${timeline.todayCount}건`;
      headerBadge.className = 'text-xs font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-full shrink-0';
    } else if (timeline.totalCount > 0) {
      headerBadge.textContent = isFilterActive
        ? `7일 ${timeline.filteredTotalCount}/${timeline.totalCount}건`
        : `7일 ${timeline.totalCount}건`;
      headerBadge.className = 'text-xs font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-full shrink-0';
    } else {
      headerBadge.textContent = '오늘 기록 없음';
      headerBadge.className = 'text-xs font-bold text-slate-400 bg-slate-100 px-2 py-0.5 rounded-full shrink-0';
    }
  }

  const listEl = document.getElementById('timelineList');
  if (!listEl) return;

  listEl.innerHTML = timeline.days.map((day) => {
    const isExpanded = expandedDateKeys.has(day.dateKey);
    const hasAnyLog = day.summary.totalCount > 0;
    const hasFilteredLogs = day.filteredItems.length > 0;
    const safeDateKey = escapeHtml(day.dateKey);

    const cardBorder = day.isToday
      ? 'border-indigo-200 bg-indigo-50/20'
      : 'border-slate-200 bg-white';
    const headerBg = day.isToday
      ? 'bg-indigo-50/60 hover:bg-indigo-50'
      : 'bg-slate-50/80 hover:bg-slate-100/80';
    const labelColor = day.isToday
      ? 'text-indigo-900'
      : (hasAnyLog ? 'text-slate-800' : 'text-slate-400');

    let bodyHtml = '';
    if (isExpanded) {
      if (!hasAnyLog) {
        bodyHtml = `
          <div class="px-3 py-3 text-xs text-slate-400 text-center bg-white border-t border-slate-100">
            이 날은 기록된 내역이 없습니다.
          </div>
        `;
      } else if (!hasFilteredLogs) {
        bodyHtml = `
          <div class="px-3 py-3 text-xs text-slate-400 text-center bg-white border-t border-slate-100">
            선택한 항목의 기록이 없습니다.
          </div>
        `;
      } else {
        const itemsHtml = day.filteredItems
          .map((item, idx) => renderTimelineItem(item, idx === day.filteredItems.length - 1))
          .join('');
        bodyHtml = `
          <div class="px-3 py-2.5 bg-white border-t border-slate-100">
            <ul class="space-y-0">
              ${itemsHtml}
            </ul>
          </div>
        `;
      }
    }

    return `
      <div class="rounded-xl border overflow-hidden ${cardBorder}">
        <button type="button" onclick="toggleTimelineDay('${safeDateKey}')" aria-expanded="${isExpanded}" class="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left transition ${headerBg}">
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-1.5 flex-wrap">
              <span class="text-sm font-extrabold ${labelColor}">${escapeHtml(day.label)}</span>
              <div class="flex items-center gap-1 flex-wrap">
                ${renderDaySummaryBadges(day, isFilterActive)}
              </div>
            </div>
          </div>
          <span class="text-slate-400 text-xs font-bold shrink-0">${isExpanded ? '▾' : '▸'}</span>
        </button>
        ${bodyHtml}
      </div>
    `;
  }).join('');
}
