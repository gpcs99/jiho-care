import { DAY_NAMES, RECENT_DISPLAY_LIMIT } from '../config.js';
import { computeFeverMedStatus, HIGH_FEVER_TEMP_C } from '../features/health.js';
import { computeWeeklyReport } from '../features/report.js';
import { getEditingDayKey, renderCalendar, renderModalDayLogs } from '../features/schedule.js';
import { appState, isWeekend, weekDates } from '../state.js';
import { escapeHtml, formatDuration, getPersonBadge, getTodayKey, parseKoTimeTo24 } from '../utils.js';

export function getSortableTime(timeStr) {
  const t24 = parseKoTimeTo24(timeStr);
  if (t24) return t24;
  // 기존에 저장된 HH:MM 레거시 데이터 방어
  const m = String(timeStr || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (m) return `${String(Number(m[1])).padStart(2, '0')}:${m[2]}`;
  return '99:99';
}

const showPastLogs = {
  sleep: false,
  meal: false,
  action: false,
  health: false
};

const MEAL_FILTER_CATEGORIES = ['ALL', '식사', '우유', '간식·기타', '약', '영양제'];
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

export function togglePastLogs(type) {
  if (!(type in showPastLogs)) return;
  showPastLogs[type] = !showPastLogs[type];
  if (type === 'sleep') renderSleepSection();
  else if (type === 'meal') renderMealSection();
  else if (type === 'health') renderHealthSection();
  else renderAll();
}

function formatShortDate(dateKey) {
  if (!dateKey || typeof dateKey !== 'string') return '';
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  return `${Number(parts[1])}/${Number(parts[2])}`;
}

function renderPastLogsByDate(logs, renderGroupContentFn) {
  const groups = new Map();
  logs.forEach(log => {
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

export function renderTodayCareStats() {
  const container = document.getElementById('todayCareStats');
  if (!container) return;

  const todayKey = getTodayKey();
  const todayMeals = (appState.mealLogs || []).filter(l => l.dateKey === todayKey);
  const mealCount = todayMeals.filter(l => l.category === '식사').length;
  const milkCount = todayMeals.filter(l => l.category === '우유').length;
  const snackCount = todayMeals.filter(l => l.category === '간식·기타').length;
  const hasSupplement = todayMeals.some(l => l.category === '영양제');

  const sleepState = appState.sleepState || { isSleeping: false };
  const todaySleepLogs = (appState.sleepLogs || []).filter(l => l.dateKey === todayKey);
  const todaySleepMs = todaySleepLogs.reduce((acc, l) => acc + (l.durationMs || 0), 0);

  const sleepChipClass = sleepState.isSleeping
    ? 'btn-press inline-flex items-center gap-1 whitespace-nowrap px-2.5 py-1.5 rounded-lg text-xs font-black bg-violet-300 hover:bg-violet-200 text-slate-900 border border-violet-200 shadow-xs transition'
    : 'btn-press inline-flex items-center gap-1 whitespace-nowrap px-2.5 py-1.5 rounded-lg text-xs font-extrabold bg-white/15 hover:bg-white/25 text-white border border-white/20 transition';
  const sleepLabel = sleepState.isSleeping
    ? '💤 수면 중'
    : `💤 ${todaySleepLogs.length > 0 ? formatDuration(todaySleepMs) : '0분'}`;

  const supplementChipClass = hasSupplement
    ? 'btn-press inline-flex items-center gap-1 whitespace-nowrap px-2.5 py-1.5 rounded-lg text-xs font-black bg-emerald-400/25 hover:bg-emerald-400/35 text-emerald-100 border border-emerald-300/40 transition'
    : 'btn-press inline-flex items-center gap-1 whitespace-nowrap px-2.5 py-1.5 rounded-lg text-xs font-black bg-amber-400 hover:bg-amber-300 text-slate-900 border border-amber-300 shadow-xs transition';
  const supplementLabel = hasSupplement ? '✅ 영양제' : '🌿 미복용';

  const baseChipClass = 'btn-press inline-flex items-center gap-1 whitespace-nowrap px-2.5 py-1.5 rounded-lg text-xs font-extrabold bg-white/15 hover:bg-white/25 text-white border border-white/20 transition';

  container.innerHTML = `
    <button type="button" onclick="jumpToSection('sec-meal')" class="${baseChipClass}">🍚 밥 ${mealCount}</button>
    <button type="button" onclick="jumpToSection('sec-meal')" class="${baseChipClass}">🍼 우유 ${milkCount}</button>
    <button type="button" onclick="jumpToSection('sec-meal')" class="${baseChipClass}">🍪 간식 ${snackCount}</button>
    <button type="button" onclick="jumpToSection('sec-sleep')" class="${sleepChipClass}">${escapeHtml(sleepLabel)}</button>
    <button type="button" onclick="jumpToSection('sec-meal')" class="${supplementChipClass}">${supplementLabel}</button>
  `;
}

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

  if (sleepState.isSleeping) {
    sleepLabel.innerHTML = '<span class="text-2xl">☀️</span> 수면 끝';
    sleepBadge.textContent = '일어났어요';
    sleepBtn.className = 'btn-press w-full bg-rose-50 hover:bg-rose-100 border-2 border-rose-500 text-rose-950 rounded-xl py-4 px-5 flex items-center justify-between transition';
    sleepBadge.className = 'text-xs font-bold bg-rose-500 text-white px-2.5 py-1 rounded-lg';
    sleepStatusBadge.textContent = '💤 수면 중';
    sleepStatusBadge.className = 'text-xs font-bold text-violet-600 bg-violet-100 px-2 py-0.5 rounded-full';

    sleepProgressInfo.classList.remove('hidden');
    sleepStartTimeText.textContent = `시작: ${sleepState.startStr}`;
    const elapsedMs = Math.max(0, Date.now() - (sleepState.startTime || Date.now()));
    sleepElapsedText.textContent = `${formatDuration(elapsedMs)} 경과`;
  } else {
    sleepLabel.innerHTML = '<span class="text-2xl">🌙</span> 수면 시작';
    sleepBadge.textContent = '시작하기';
    sleepBtn.className = 'btn-press w-full bg-violet-50 hover:bg-violet-100 border-2 border-violet-500 text-violet-950 rounded-xl py-4 px-5 flex items-center justify-between transition';
    sleepBadge.className = 'text-xs font-bold bg-violet-600 text-white px-2.5 py-1 rounded-lg';
    sleepStatusBadge.textContent = '대기 중';
    sleepStatusBadge.className = 'text-xs font-bold text-slate-400';

    sleepProgressInfo.classList.add('hidden');
  }

  const todayKey = getTodayKey();
  const todayTotalMs = sleepLogs
    .filter(l => l.dateKey === todayKey)
    .reduce((acc, l) => acc + (l.durationMs || 0), 0);
  const sleepTotalToday = document.getElementById('sleepTotalToday');
  sleepTotalToday.textContent = todayTotalMs > 0 ? `오늘 총 ${formatDuration(todayTotalMs)}` : '';

  const sleepLogList = document.getElementById('sleepLogList');
  const todaySleepLogs = sleepLogs.filter(l => l.dateKey === todayKey);
  const pastSleepLogs = sleepLogs.filter(l => l.dateKey !== todayKey).slice(0, RECENT_DISPLAY_LIMIT);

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

  let sleepHtml = '';
  if (todaySleepLogs.length === 0) {
    sleepHtml = '<li class="text-slate-400 text-xs py-1">오늘 기록된 수면 내역이 없습니다.</li>';
  } else {
    sleepHtml = todaySleepLogs.map(log => renderSleepItem(log, false)).join('');
  }

  if (pastSleepLogs.length > 0) {
    if (showPastLogs.sleep) {
      sleepHtml += `<li class="pt-1 text-[11px] font-bold text-slate-400">이전 기록</li>`;
      sleepHtml += renderPastLogsByDate(pastSleepLogs, groupLogs =>
        groupLogs.map(log => renderSleepItem(log, false)).join('')
      );
    }
    sleepHtml += `
      <li class="pt-1">
        <button type="button" onclick="togglePastLogs('sleep')" class="w-full text-center text-xs font-bold text-slate-500 hover:text-slate-700 bg-slate-100 hover:bg-slate-200/70 py-1.5 rounded-lg transition">
          ${showPastLogs.sleep ? '이전 기록 접기 ▲' : `이전 기록 보기 (${pastSleepLogs.length}건) ▼`}
        </button>
      </li>
    `;
  }
  sleepLogList.innerHTML = sleepHtml;
}

export function renderMealSection() {
  const mealLogs = appState.mealLogs || [];
  const lastMealBadge = document.getElementById('lastMealBadge');
  if (mealLogs.length > 0) {
    const latest = mealLogs[0];
    lastMealBadge.textContent = `마지막: ${latest.icon} ${latest.category} (${latest.timeStr})`;
    lastMealBadge.className = 'text-xs font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full';
  } else {
    lastMealBadge.textContent = '기록 없음';
    lastMealBadge.className = 'text-xs font-bold text-slate-400';
  }

  const mealLogList = document.getElementById('mealLogList');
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
    dayLogs.forEach(log => {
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

  const todayMealLogs = mealLogs.filter(l => l.dateKey === todayKey);
  const pastMealLogs = mealLogs.filter(l => l.dateKey !== todayKey).slice(0, RECENT_DISPLAY_LIMIT);

  let mealHtml = '';
  if (todayMealLogs.length === 0) {
    mealHtml = '<li class="text-slate-400 text-xs py-1">오늘 기록된 내역이 없습니다.</li>';
  } else {
    mealHtml = renderMealDayLogs(todayMealLogs);
  }

  if (pastMealLogs.length > 0) {
    if (showPastLogs.meal) {
      mealHtml += `<li class="pt-1 text-[11px] font-bold text-slate-400">이전 기록</li>`;
      mealHtml += renderPastLogsByDate(pastMealLogs, renderMealDayLogs);
    }
    mealHtml += `
      <li class="pt-1">
        <button type="button" onclick="togglePastLogs('meal')" class="w-full text-center text-xs font-bold text-slate-500 hover:text-slate-700 bg-slate-100 hover:bg-slate-200/70 py-1.5 rounded-lg transition">
          ${showPastLogs.meal ? '이전 기록 접기 ▲' : `이전 기록 보기 (${pastMealLogs.length}건) ▼`}
        </button>
      </li>
    `;
  }
  mealLogList.innerHTML = mealHtml;
}

const SIX_HOURS_MS = 6 * 60 * 60 * 1000;
const CHECKLIST_DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

function formatChecklistRepeatBadge(item) {
  if (!item || !item.repeat || item.repeat === 'none') return '';
  if (item.repeat === 'daily') return '🔁 매일';
  if (item.repeat === 'weekly' && Array.isArray(item.repeatDays) && item.repeatDays.length > 0) {
    const daySet = new Set(item.repeatDays.map(Number));
    const names = CHECKLIST_DAY_ORDER.filter(d => daySet.has(d)).map(d => DAY_NAMES[d]);
    if (names.length > 0) return `🔁 ${names.join('·')}`;
  }
  return '';
}

function formatCompactSleepHours(ms) {
  if (!ms || ms <= 0) return '-';
  const hours = ms / 3600000;
  if (hours >= 1) return `${Number(hours.toFixed(1))}h`;
  return `${Math.max(1, Math.round(ms / 60000))}m`;
}

export function renderHealthSection(nowMs = Date.now()) {
  const healthLogs = appState.healthLogs || [];
  const todayKey = getTodayKey();

  const headerBadge = document.getElementById('healthHeaderBadge');
  if (headerBadge) {
    let recentHighFever = null;
    for (const log of healthLogs) {
      if (!log || log.type !== 'temp') continue;
      const tempVal = Number(log.tempC);
      const tMs = Number(log.timeMs);
      if (!Number.isFinite(tempVal) || tempVal < HIGH_FEVER_TEMP_C) continue;
      if (Number.isFinite(tMs) && (nowMs - tMs) >= -60000 && (nowMs - tMs) <= SIX_HOURS_MS) {
        if (!recentHighFever || tMs > Number(recentHighFever.timeMs || 0)) {
          recentHighFever = log;
        }
      }
    }

    if (recentHighFever) {
      headerBadge.textContent = `🌡️ ${Number(recentHighFever.tempC).toFixed(1)}℃`;
      headerBadge.className = 'text-xs font-black text-rose-700 bg-rose-100 border border-rose-200 px-2 py-0.5 rounded-full shrink-0';
    } else {
      const todayHealth = healthLogs.filter(l => l.dateKey === todayKey);
      const latestTemp = todayHealth.find(l => l.type === 'temp');
      const stoolCount = todayHealth.filter(l => l.type === 'bowel' && (l.subtype === '대변' || l.subtype === '묽은변')).length;
      const urineCount = todayHealth.filter(l => l.type === 'bowel' && l.subtype === '소변').length;
      const parts = [];
      if (latestTemp && Number.isFinite(Number(latestTemp.tempC))) {
        parts.push(`🌡️ ${Number(latestTemp.tempC).toFixed(1)}℃`);
      }
      if (stoolCount > 0) {
        parts.push(`💩 ${stoolCount}`);
      } else if (urineCount > 0) {
        parts.push(`💧 ${urineCount}`);
      }
      if (parts.length === 0 && todayHealth.length > 0) {
        const first = todayHealth[0];
        if (first.type === 'fever_med') parts.push(`💊 ${first.medName || '해열제'}`);
        else if (first.type === 'condition') parts.push(`${first.icon || '🩺'} ${first.tag || '컨디션'}`);
      }

      if (parts.length > 0) {
        headerBadge.textContent = parts.join(' · ');
        headerBadge.className = 'text-xs font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded-full shrink-0';
      } else {
        headerBadge.textContent = '기록 없음';
        headerBadge.className = 'text-xs font-bold text-slate-400 shrink-0';
      }
    }
  }

  const feverBox = document.getElementById('feverMedStatusBox');
  if (feverBox) {
    const status = computeFeverMedStatus(healthLogs, nowMs);
    if (!status.hasRecentLogs) {
      feverBox.classList.add('hidden');
      feverBox.innerHTML = '';
    } else {
      feverBox.classList.remove('hidden');
      const renderMedRow = (info, dotIcon, accentText) => {
        const lastInfo = info.lastTimeMs
          ? `마지막: ${escapeHtml(info.lastTimeStr)}${info.dose ? ` (${escapeHtml(info.dose)})` : ''}`
          : '최근 24시간 복용 없음';
        const availBadge = info.canTakeNow
          ? '<span class="font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">✅ 지금 복용 가능</span>'
          : `<span class="font-extrabold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md">⏳ ${escapeHtml(info.nextTimeStr)} (${escapeHtml(formatDuration(info.remainingMs))} 후)</span>`;
        return `
          <div class="flex flex-col gap-1 bg-slate-50 rounded-lg p-2.5 border border-slate-100">
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <span class="font-black ${accentText}">${dotIcon} ${escapeHtml(info.medName)}</span>
              ${availBadge}
            </div>
            <div class="text-[11px] text-slate-500">${lastInfo}</div>
          </div>
        `;
      };
      feverBox.innerHTML = `
        <div class="font-extrabold text-rose-800">⏱️ 해열제 교차복용 상태 (최근 24시간)</div>
        <div class="space-y-1.5">
          ${renderMedRow(status.acetaminophen, '🔴', 'text-rose-800')}
          ${renderMedRow(status.ibuprofen, '🔵', 'text-sky-800')}
        </div>
        <p class="text-[11px] leading-relaxed text-slate-400 pt-1">※ 복용 간격은 일반 참고 기준이며, 실제 용량·간격은 처방전 및 소아과 지침을 따르세요.</p>
      `;
    }
  }

  const healthLogList = document.getElementById('healthLogList');
  if (!healthLogList) return;

  const todayHealthLogs = healthLogs.filter(l => l.dateKey === todayKey);
  const pastHealthLogs = healthLogs.filter(l => l.dateKey !== todayKey).slice(0, RECENT_DISPLAY_LIMIT);

  const renderHealthItem = (log, isPast) => {
    let icon = '🩺';
    let label = '건강 기록';
    let extraBadge = '';
    if (log.type === 'temp') {
      const tempVal = Number(log.tempC);
      const tempStr = Number.isFinite(tempVal) ? `${tempVal.toFixed(1)}℃` : '';
      icon = '🌡️';
      label = `체온 ${tempStr}`;
      if (Number.isFinite(tempVal) && tempVal >= HIGH_FEVER_TEMP_C) {
        extraBadge = '<span class="text-[11px] font-black text-rose-700 bg-rose-100 px-1.5 py-0.5 rounded">발열</span>';
      }
    } else if (log.type === 'fever_med') {
      icon = log.medGroup === 'ibuprofen' ? '🔵' : '🔴';
      label = `해열제 · ${log.medName || ''}`;
      if (log.dose) {
        extraBadge = `<span class="text-xs font-bold text-slate-700 bg-white px-1.5 py-0.5 rounded border border-slate-200">${escapeHtml(log.dose)}</span>`;
      }
    } else if (log.type === 'bowel') {
      icon = log.icon || '💩';
      label = log.subtype || '배변';
    } else if (log.type === 'condition') {
      icon = log.icon || '🩺';
      label = log.tag || '컨디션';
    }

    return `
      <li onclick="openHealthEditModal(${log.id})" class="flex items-center justify-between bg-slate-50 hover:bg-slate-100 cursor-pointer px-3 py-2 rounded-lg gap-2 transition">
        <div class="flex items-center gap-1.5 flex-wrap min-w-0">
          <span class="font-bold text-slate-800">${escapeHtml(icon)} ${escapeHtml(label)}</span>
          ${extraBadge}
          ${log.note ? `<span class="text-xs font-medium text-slate-600 bg-white px-2 py-0.5 rounded border border-slate-200">${escapeHtml(log.note)}</span>` : ''}
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <span class="text-xs text-slate-500">${escapeHtml(log.who || '')} · ${isPast && log.dateKey ? `${escapeHtml(formatShortDate(log.dateKey))} ` : ''}${escapeHtml(log.timeStr || '')}</span>
          <button type="button" onclick="event.stopPropagation(); deleteHealthLog(${log.id})" class="text-slate-300 hover:text-rose-500 px-1 text-base font-bold" title="삭제">&times;</button>
        </div>
      </li>
    `;
  };

  let healthHtml = '';
  if (todayHealthLogs.length === 0) {
    healthHtml = '<li class="text-slate-400 text-xs py-1">오늘 기록된 건강 내역이 없습니다.</li>';
  } else {
    healthHtml = todayHealthLogs.map(log => renderHealthItem(log, false)).join('');
  }

  if (pastHealthLogs.length > 0) {
    if (showPastLogs.health) {
      healthHtml += '<li class="pt-1 text-[11px] font-bold text-slate-400">이전 기록</li>';
      healthHtml += renderPastLogsByDate(pastHealthLogs, groupLogs =>
        groupLogs.map(log => renderHealthItem(log, false)).join('')
      );
    }
    healthHtml += `
      <li class="pt-1">
        <button type="button" onclick="togglePastLogs('health')" class="w-full text-center text-xs font-bold text-slate-500 hover:text-slate-700 bg-slate-100 hover:bg-slate-200/70 py-1.5 rounded-lg transition">
          ${showPastLogs.health ? '이전 기록 접기 ▲' : `이전 기록 보기 (${pastHealthLogs.length}건) ▼`}
        </button>
      </li>
    `;
  }
  healthLogList.innerHTML = healthHtml;
}

export function renderWeeklyReport(referenceDate = new Date()) {
  const report = computeWeeklyReport(appState, referenceDate);

  const badge = document.getElementById('reportHeaderBadge');
  if (badge) {
    if (report.sleepDaysCount > 0) {
      badge.textContent = `평균 수면 ${report.avgSleepStr}`;
      badge.className = 'text-xs font-bold text-cyan-800 bg-cyan-50 px-2 py-0.5 rounded-full shrink-0';
    } else {
      badge.textContent = '데이터 수집 중';
      badge.className = 'text-xs font-bold text-slate-400 shrink-0';
    }
  }

  const body = document.getElementById('weeklyReportBody');
  if (!body) return;

  const sleepCardMain = report.sleepDaysCount > 0 ? report.avgSleepStr : '기록 없음';
  const sleepCardSub = report.sleepDaysCount > 0 ? `${report.sleepDaysCount}일 수면 기록 기준` : '최근 7일 수면 기록 없음';
  const mealCardMain = `밥 ${report.avgMeals} · 우유 ${report.avgMilk} · 간식 ${report.avgSnacks}`;
  const mealCardSub = report.mealActiveDays > 0 ? `기록일 ${report.mealActiveDays}일 기준 일평균` : '최근 7일 식사 기록 없음';
  const feverClass = report.feverDays > 0 ? 'text-rose-600 font-extrabold' : 'text-slate-500';

  const barsHtml = report.dailyBars.map((bar) => {
    const visualPct = bar.sleepMs > 0 ? Math.max(12, bar.heightPct) : 0;
    const barClass = bar.sleepMs > 0
      ? 'w-full max-w-[26px] rounded-t-md bg-violet-500 transition-all'
      : 'w-full max-w-[26px] h-[2px] rounded bg-slate-200';
    const barStyle = bar.sleepMs > 0 ? `style="height: ${visualPct}%"` : '';
    return `
      <div class="flex-1 flex flex-col items-center gap-1 min-w-0">
        <span class="text-[10px] font-bold text-violet-700 truncate">${escapeHtml(formatCompactSleepHours(bar.sleepMs))}</span>
        <div class="w-full h-24 flex items-end justify-center bg-slate-50/80 rounded-lg px-1 pt-1">
          <div class="${barClass}" ${barStyle} title="${escapeHtml(bar.label)}: ${escapeHtml(bar.sleepStr)}"></div>
        </div>
        <span class="text-[10px] font-bold text-slate-500 truncate">${escapeHtml(bar.label)}</span>
      </div>
    `;
  }).join('');

  body.innerHTML = `
    <div class="grid grid-cols-2 gap-2.5">
      <div class="bg-violet-50/70 border border-violet-100 rounded-xl p-3">
        <div class="text-[11px] font-bold text-violet-600">😴 평균 수면</div>
        <div class="text-base font-black text-slate-900 mt-1">${escapeHtml(sleepCardMain)}</div>
        <div class="text-[11px] text-slate-500 mt-0.5">${escapeHtml(sleepCardSub)}</div>
      </div>
      <div class="bg-amber-50/70 border border-amber-100 rounded-xl p-3">
        <div class="text-[11px] font-bold text-amber-700">🍚 일평균 식사</div>
        <div class="text-xs sm:text-sm font-black text-slate-900 mt-1.5 leading-snug">${escapeHtml(mealCardMain)}</div>
        <div class="text-[11px] text-slate-500 mt-0.5">${escapeHtml(mealCardSub)}</div>
      </div>
      <div class="bg-teal-50/70 border border-teal-100 rounded-xl p-3">
        <div class="text-[11px] font-bold text-teal-700">🌿 영양제 복용</div>
        <div class="text-base font-black text-slate-900 mt-1">${report.supplementDays}/7일</div>
        <div class="text-[11px] text-slate-500 mt-0.5">최근 7일 복용 일수</div>
      </div>
      <div class="bg-sky-50/70 border border-sky-100 rounded-xl p-3">
        <div class="text-[11px] font-bold text-sky-700">🏫 등원 · 🩺 건강</div>
        <div class="text-base font-black text-slate-900 mt-1">등원 ${report.daycareDays}일</div>
        <div class="text-[11px] text-slate-500 mt-0.5">대변 ${report.bowelTotal}회 · <span class="${feverClass}">발열 ${report.feverDays}일</span></div>
      </div>
    </div>

    <div class="bg-white border border-slate-200 rounded-xl p-3">
      <div class="flex items-center justify-between mb-2">
        <span class="text-xs font-extrabold text-slate-700">🌙 최근 7일 일별 수면 시간</span>
        <span class="text-[11px] text-slate-400">오늘 포함 7일</span>
      </div>
      <div class="flex items-end justify-between gap-1.5">
        ${barsHtml}
      </div>
    </div>
  `;
}

export function renderAll() {
  document.getElementById('currentStatusDisplay').textContent = appState.currentStatus;
  document.getElementById('currentStatusSub').textContent = appState.currentStatusSub;

  const daycareLabel = document.getElementById('daycareBtnLabel');
  const daycareBadge = document.getElementById('daycareBtnBadge');
  const daycareBtn = document.getElementById('daycareBtn');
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

  renderTodayCareStats();
  renderSleepSection();
  renderMealSection();
  renderHealthSection();
  renderWeeklyReport();

  if (!document.getElementById('calendarModal').classList.contains('hidden')) {
    renderCalendar();
  }
  const editingDayKey = getEditingDayKey();
  if (!document.getElementById('editModal').classList.contains('hidden') && editingDayKey) {
    renderModalDayLogs(editingDayKey);
  }

  const outingLabel = document.getElementById('outingBtnLabel');
  const outingBadge = document.getElementById('outingBtnBadge');
  const outingBtn = document.getElementById('outingBtn');
  const outingMemoInput = document.getElementById('outingMemoInput');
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

  const targetDay = weekDates.find(w => w.isToday) || weekDates[0];
  const targetSched = appState.schedules[targetDay.key];
  const summaryBox = document.getElementById('todaySummaryBox');

  if (targetSched) {
    const stayBadge = document.getElementById('parentStayBadge');
    if (isWeekend) {
      stayBadge.textContent = '주말 (가족 함께)';
      stayBadge.className = 'text-xs font-bold bg-white/25 text-white px-2.5 py-1 rounded-full';
    } else if (targetSched.parentVacation) {
      stayBadge.textContent = '🏖️ 부모 휴가';
      stayBadge.className = 'text-xs font-bold bg-sky-300 text-slate-900 px-2.5 py-1 rounded-full';
    } else if (targetSched.parentStay) {
      const todayIdx = weekDates.findIndex(w => w.key === targetDay.key);
      const nextDay = weekDates[todayIdx + 1];
      const nextStay = nextDay && appState.schedules[nextDay.key]?.parentStay;
      stayBadge.textContent = nextStay ? '📍 조부모님 방문·체류 중' : '📍 조부모님 체류 (오늘 귀가 예정)';
      stayBadge.className = 'text-xs font-bold bg-amber-400 text-slate-900 px-2.5 py-1 rounded-full';
    } else {
      stayBadge.textContent = '부부 돌봄일';
      stayBadge.className = 'text-xs font-bold bg-white/20 text-white px-2.5 py-1 rounded-full';
    }

    const label1 = isWeekend ? '다음 주 월요일 등원' : '오늘 등원 담당';
    const label2 = isWeekend ? '다음 주 월요일 하원' : '오늘 하원 담당';

    if (targetSched.isHoliday) {
      summaryBox.innerHTML = `
        <div class="col-span-2 text-center py-2">
          <span class="text-xs font-bold text-slate-200 uppercase tracking-widest block mb-0.5">${isWeekend ? '어린이집 일정' : '오늘 어린이집 일정'}</span>
          <span class="text-xl font-black text-amber-300">🏠 어린이집 휴원일</span>
        </div>
      `;
    } else if (!targetSched.dropoff && !targetSched.pickup) {
      summaryBox.innerHTML = `
        <div class="col-span-2 text-center py-2">
          <span class="text-xs font-bold text-indigo-100 block mb-0.5">${isWeekend ? '다음 주 월요일 등·하원' : '오늘 등·하원 담당'}</span>
          <span class="text-sm font-bold text-white/80">아직 등록된 등·하원 담당이 없어요</span>
        </div>
      `;
    } else {
      summaryBox.innerHTML = `
        <div>
          <div id="targetDayLabel1" class="text-xs text-indigo-100 font-medium mb-0.5">${label1}</div>
          <div id="todayDropoff" class="text-lg font-extrabold flex items-center gap-1.5">${escapeHtml(targetSched.dropoff || '미정')}</div>
        </div>
        <div class="border-l border-white/20 pl-3">
          <div id="targetDayLabel2" class="text-xs text-indigo-100 font-medium mb-0.5">${label2}</div>
          <div id="todayPickup" class="text-lg font-extrabold flex items-center gap-1.5">
            ${escapeHtml(targetSched.pickup || '미정')}
            ${targetSched.extendedCare ? '<span class="text-[11px] font-black bg-amber-400 text-slate-900 px-2 py-0.5 rounded-full">🌙 연장보육</span>' : ''}
          </div>
        </div>
      `;
    }
  }

  const logList = document.getElementById('actionLogList');
  const todayKey = getTodayKey();
  const todayLogs = (appState.logs || []).filter(l => l.dateKey === todayKey);
  const pastLogs = (appState.logs || []).filter(l => l.dateKey !== todayKey).slice(0, RECENT_DISPLAY_LIMIT);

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

  const renderActionItem = (log, isPast) => `
      <li onclick="openActionLogEditModal(${log.id})" class="flex items-center justify-between bg-slate-50 hover:bg-slate-100 cursor-pointer px-3 py-2 rounded-lg transition">
        <span class="font-bold text-slate-800">${escapeHtml(log.text)}</span>
        <div class="flex items-center gap-2 shrink-0">
          <span class="text-xs text-slate-500">${escapeHtml(log.who)} · ${isPast && log.dateKey ? `${escapeHtml(formatShortDate(log.dateKey))} ` : ''}${escapeHtml(log.time)}</span>
          <button onclick="event.stopPropagation(); deleteActionLog(${log.id})" class="text-slate-300 hover:text-rose-500 px-1 text-base font-bold" title="삭제">&times;</button>
        </div>
      </li>
    `;

  let actionHtml = '';
  if (todayLogs.length === 0) {
    actionHtml = '<li class="text-slate-400 text-xs py-1">오늘 기록된 알림이 없습니다.</li>';
  } else {
    actionHtml = todayLogs.map(log => renderActionItem(log, false)).join('');
  }

  if (pastLogs.length > 0) {
    if (showPastLogs.action) {
      actionHtml += `<li class="pt-1 text-[11px] font-bold text-slate-400">이전 기록</li>`;
      actionHtml += renderPastLogsByDate(pastLogs, groupLogs =>
        groupLogs.map(log => renderActionItem(log, false)).join('')
      );
    }
    actionHtml += `
      <li class="pt-1">
        <button type="button" onclick="togglePastLogs('action')" class="w-full text-center text-xs font-bold text-slate-500 hover:text-slate-700 bg-slate-100 hover:bg-slate-200/70 py-1.5 rounded-lg transition">
          ${showPastLogs.action ? '이전 기록 접기 ▲' : `이전 기록 보기 (${pastLogs.length}건) ▼`}
        </button>
      </li>
    `;
  }
  logList.innerHTML = actionHtml;

  const checklistPendingBadge = document.getElementById('checklistPendingBadge');
  if (checklistPendingBadge) {
    const checklistItems = appState.checklist || [];
    const pendingCount = checklistItems.filter(item => !item.done).length;
    if (checklistItems.length === 0) {
      checklistPendingBadge.textContent = '비어 있음';
      checklistPendingBadge.className = 'text-xs font-bold text-slate-400 bg-slate-100 px-2 py-0.5 rounded-full shrink-0';
    } else if (pendingCount > 0) {
      checklistPendingBadge.textContent = `미완료 ${pendingCount}건`;
      checklistPendingBadge.className = 'text-xs font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-full shrink-0';
    } else {
      checklistPendingBadge.textContent = '모두 완료';
      checklistPendingBadge.className = 'text-xs font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full shrink-0';
    }
  }

  const checkContainer = document.getElementById('checklistContainer');
  if (appState.checklist.length === 0) {
    checkContainer.innerHTML = '<li class="text-center text-slate-400 text-sm py-4">등록된 준비물이나 공지가 없습니다.</li>';
  } else {
    checkContainer.innerHTML = appState.checklist.map(item => {
      const repeatBadge = formatChecklistRepeatBadge(item);
      return `
      <li class="flex items-center justify-between gap-2 p-3 rounded-xl border ${item.done ? 'bg-slate-50 border-slate-200' : 'bg-white border-indigo-100 shadow-xs'}">
        <button type="button" onclick="toggleCheck(${item.id})" aria-label="완료 체크" class="p-1 -m-1 shrink-0 rounded-lg focus:outline-none">
          <span class="w-7 h-7 rounded-lg flex items-center justify-center text-base font-black ${item.done ? 'bg-emerald-500 text-white' : 'border-2 border-slate-300 text-transparent'}">✓</span>
        </button>
        <button type="button" onclick="openChecklistEditModal(${item.id})" class="flex-1 text-left min-w-0 py-0.5 px-1 rounded-lg hover:bg-slate-100/70 transition-colors" title="눌러서 내용 수정">
          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="text-base font-bold break-words ${item.done ? 'line-through text-slate-400' : 'text-slate-800'}">${escapeHtml(item.text)}</span>
            ${repeatBadge ? `<span class="text-[11px] font-extrabold text-indigo-700 bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 rounded-md shrink-0">${escapeHtml(repeatBadge)}</span>` : ''}
          </div>
          <div class="text-xs text-slate-400">${escapeHtml(item.author)} 등록 ${item.done && item.checkedBy ? `· ${escapeHtml(item.checkedBy)} 확인완료` : ''}</div>
        </button>
        <button type="button" onclick="deleteCheck(${item.id})" class="shrink-0 text-slate-300 hover:text-rose-500 px-2 py-1 text-lg font-bold" title="삭제">&times;</button>
      </li>
    `;
    }).join('');
  }

  const weekList = document.getElementById('weekScheduleList');
  weekList.innerHTML = weekDates.map(w => {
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
