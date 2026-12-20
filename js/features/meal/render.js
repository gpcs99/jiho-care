import { MEAL_CATEGORIES } from '../../config.js';
import { appState } from '../../state.js';
import { renderDailyLogListHtml, renderPastLogsByDate } from '../../ui/logList.js';
import { escapeHtml, formatShortDate, getSortableTime, getTodayKey } from '../../utils.js';

const MEAL_FILTER_CATEGORIES = ['ALL', ...MEAL_CATEGORIES];
const MEAL_FILTER_RESULT_LIMIT = 30;

let mealViewMode = 'time';
let mealCategoryFilter = 'ALL';
let mealSearchQuery = '';

function syncMealFilterUI() {
  const chipsContainer = document.getElementById('mealFilterChips');
  if (chipsContainer) {
    const activeCls = 'btn-press shrink-0 px-2.5 py-1 rounded-full text-xs font-extrabold border transition bg-emerald-600 text-white border-emerald-600';
    const inactiveCls = 'btn-press shrink-0 px-2.5 py-1 rounded-full text-xs font-bold border transition bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100';
    chipsContainer.querySelectorAll('[data-meal-filter]').forEach((btn) => {
      const target = btn.dataset.mealFilter;
      btn.className = target === mealCategoryFilter ? activeCls : inactiveCls;
    });
  }

  const searchInput = document.getElementById('mealSearchInput');
  if (searchInput && searchInput.value !== mealSearchQuery) {
    searchInput.value = mealSearchQuery;
  }

  const clearBtn = document.getElementById('mealSearchClearBtn');
  if (clearBtn) {
    clearBtn.classList.toggle('hidden', !mealSearchQuery.trim());
  }
}

export function setMealCategoryFilter(category) {
  const next = MEAL_FILTER_CATEGORIES.includes(category) ? category : 'ALL';
  mealCategoryFilter = next;
  syncMealFilterUI();
  renderMealSection();
}

export function setMealSearchQuery(query) {
  mealSearchQuery = String(query ?? '');
  syncMealFilterUI();
  renderMealSection();
}

export function resetMealFilters() {
  mealCategoryFilter = 'ALL';
  mealSearchQuery = '';
  syncMealFilterUI();
  renderMealSection();
}

export function setMealViewMode(mode) {
  if (mode !== 'time' && mode !== 'category') return;
  mealViewMode = mode;
  const timeBtn = document.getElementById('mealViewTimeBtn');
  const categoryBtn = document.getElementById('mealViewCategoryBtn');
  const activeClass = 'px-2 py-0.5 rounded-md bg-white text-slate-800 shadow-xs transition';
  const inactiveClass = 'px-2 py-0.5 rounded-md text-slate-500 hover:text-slate-700 transition';
  if (timeBtn) timeBtn.className = mode === 'time' ? activeClass : inactiveClass;
  if (categoryBtn) categoryBtn.className = mode === 'category' ? activeClass : inactiveClass;
  renderMealSection();
}

export function renderMealSection() {
  const mealLogs = appState.mealLogs || [];
  const lastMealBadge = document.getElementById('lastMealBadge');
  if (lastMealBadge) {
    if (mealLogs.length > 0) {
      const latest = mealLogs[0];
      lastMealBadge.textContent = `마지막: ${latest.icon} ${latest.category} (${latest.timeStr})`;
      lastMealBadge.className = 'text-xs font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full';
    } else {
      lastMealBadge.textContent = '기록 없음';
      lastMealBadge.className = 'text-xs font-bold text-slate-400';
    }
  }

  const mealLogList = document.getElementById('mealLogList');
  if (!mealLogList) return;

  const todayKey = getTodayKey();
  const trimmedQuery = mealSearchQuery.trim().toLowerCase();
  const isFilterActive = mealCategoryFilter !== 'ALL' || trimmedQuery.length > 0;
  syncMealFilterUI();

  const renderMealItem = (log, isPast) => `
      <li onclick="openMealEditModal(${log.id})" class="flex items-center justify-between bg-slate-50 hover:bg-slate-100 cursor-pointer px-3 py-2 rounded-lg transition">
        <div class="flex items-center gap-1.5 flex-wrap">
          <span class="font-bold text-slate-800">${escapeHtml(log.icon)} ${escapeHtml(log.category)}</span>
          ${log.note ? `<span class="text-xs font-medium text-slate-600 bg-white px-2 py-0.5 rounded border border-slate-200">${escapeHtml(log.note)}</span>` : ''}
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <span class="text-xs text-slate-500">${escapeHtml(log.who || '')} · ${isPast && log.dateKey ? `${escapeHtml(formatShortDate(log.dateKey))} ` : ''}${escapeHtml(log.timeStr)}</span>
          <button onclick="event.stopPropagation(); deleteMealLog(${log.id})" class="text-slate-300 hover:text-rose-500 px-1 text-base font-bold" title="삭제">&times;</button>
        </div>
      </li>
    `;

  const renderMealDayLogs = (dayLogs) => {
    if (mealViewMode !== 'category') {
      return dayLogs.map(log => renderMealItem(log, false)).join('');
    }
    const categoryGroups = new Map();
    dayLogs.forEach((log) => {
      const key = log.category || '기타';
      if (!categoryGroups.has(key)) categoryGroups.set(key, []);
      categoryGroups.get(key).push(log);
    });
    let html = '';
    categoryGroups.forEach((catLogs, category) => {
      const sorted = [...catLogs].sort((a, b) => getSortableTime(a.timeStr).localeCompare(getSortableTime(b.timeStr)) || (a.id || 0) - (b.id || 0));
      const icon = sorted[0]?.icon || '';
      html += `<li class="pt-1.5 first:pt-0 text-[11px] font-bold text-slate-500">${escapeHtml(icon)} ${escapeHtml(category)} (${sorted.length})</li>`;
      html += sorted.map(log => renderMealItem(log, false)).join('');
    });
    return html;
  };

  if (isFilterActive) {
    const filteredLogs = mealLogs.filter((log) => {
      if (mealCategoryFilter !== 'ALL' && log.category !== mealCategoryFilter) return false;
      if (!trimmedQuery) return true;
      const haystack = [
        log.category || '',
        log.note || '',
        log.who || '',
        log.timeStr || '',
        log.dateKey || ''
      ].join(' ').toLowerCase();
      return haystack.includes(trimmedQuery);
    });

    const displayedLogs = filteredLogs.slice(0, MEAL_FILTER_RESULT_LIMIT);
    const countLabel = filteredLogs.length > MEAL_FILTER_RESULT_LIMIT
      ? `검색 결과 ${filteredLogs.length}건 (최근 ${MEAL_FILTER_RESULT_LIMIT}건 표시)`
      : `검색 결과 ${filteredLogs.length}건`;

    let filteredHtml = `
      <li class="flex items-center justify-between bg-emerald-50/80 border border-emerald-200 px-2.5 py-1.5 rounded-lg text-xs">
        <span class="font-bold text-emerald-800">${escapeHtml(countLabel)}</span>
        <button type="button" onclick="resetMealFilters()" class="btn-press font-extrabold text-emerald-700 hover:text-emerald-900 bg-white border border-emerald-200 px-2 py-0.5 rounded-md">필터 초기화</button>
      </li>
    `;

    if (displayedLogs.length === 0) {
      filteredHtml += '<li class="text-slate-400 text-xs py-3 text-center">조건에 맞는 기록이 없습니다.</li>';
    } else {
      filteredHtml += renderPastLogsByDate(displayedLogs, renderMealDayLogs);
    }
    mealLogList.innerHTML = filteredHtml;
    return;
  }

  mealLogList.innerHTML = renderDailyLogListHtml({
    logs: mealLogs,
    todayKey,
    pastKey: 'meal',
    emptyText: '오늘 기록된 내역이 없습니다.',
    renderGroup: renderMealDayLogs
  });
}
