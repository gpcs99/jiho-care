import { RECENT_DISPLAY_LIMIT } from '../config.js';
import { getEditingDayKey, renderCalendar, renderModalDayLogs } from '../features/schedule.js';
import { appState, isWeekend, weekDates } from '../state.js';
import { escapeHtml, formatDuration, getPersonBadge, getTodayKey } from '../utils.js';

const showPastLogs = {
  sleep: false,
  meal: false,
  action: false
};

let mealViewMode = 'time';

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
    html += `<li class="pt-2 first:pt-1"><div class="text-[11px] font-extrabold text-slate-500 bg-slate-100/80 px-2 py-0.5 rounded inline-block">${label}</div></li>`;
    html += renderGroupContentFn(groupLogs);
  });
  return html;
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
          ${isPast && log.dateKey ? `<span class="mr-1.5 text-[11px] font-bold text-slate-500 bg-slate-200/70 px-1.5 py-0.5 rounded">${formatShortDate(log.dateKey)}</span>` : ''}
          <span class="font-bold text-slate-800">${log.startStr} ~ ${log.endStr}</span>
          <span class="ml-1.5 text-xs font-extrabold text-violet-700 bg-violet-100 px-2 py-0.5 rounded-md">${log.durationStr}</span>
        </div>
        <div class="flex items-center gap-1.5">
          <span class="text-xs text-slate-400">${log.who || ''}</span>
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
  const todayMealLogs = mealLogs.filter(l => l.dateKey === todayKey);
  const pastMealLogs = mealLogs.filter(l => l.dateKey !== todayKey).slice(0, RECENT_DISPLAY_LIMIT);

  const renderMealItem = (log, isPast) => `
      <li onclick="openMealEditModal(${log.id})" class="flex items-center justify-between bg-slate-50 hover:bg-slate-100 cursor-pointer px-3 py-2 rounded-lg transition">
        <div class="flex items-center gap-1.5 flex-wrap">
          <span class="font-bold text-slate-800">${log.icon} ${log.category}</span>
          ${log.note ? `<span class="text-xs font-medium text-slate-600 bg-white px-2 py-0.5 rounded border border-slate-200">${log.note}</span>` : ''}
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <span class="text-xs text-slate-500">${log.who || ''} · ${isPast && log.dateKey ? `${formatShortDate(log.dateKey)} ` : ''}${log.timeStr}</span>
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
      const sorted = [...catLogs].sort((a, b) => (a.timeStr || '').localeCompare(b.timeStr || '') || (a.id || 0) - (b.id || 0));
      const icon = sorted[0]?.icon || '';
      html += `<li class="pt-1.5 first:pt-0 text-[11px] font-bold text-slate-500">${icon} ${category} (${sorted.length})</li>`;
      html += sorted.map(log => renderMealItem(log, false)).join('');
    });
    return html;
  };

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

  renderSleepSection();
  renderMealSection();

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
    const memoSuffix = appState.outingMemo ? ` <span class="text-sm font-bold bg-indigo-100 text-indigo-800 px-2 py-0.5 rounded-md">${appState.outingMemo}</span>` : '';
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
          <div id="todayDropoff" class="text-lg font-extrabold flex items-center gap-1.5">${targetSched.dropoff || '미정'}</div>
        </div>
        <div class="border-l border-white/20 pl-3">
          <div id="targetDayLabel2" class="text-xs text-indigo-100 font-medium mb-0.5">${label2}</div>
          <div id="todayPickup" class="text-lg font-extrabold flex items-center gap-1.5">
            ${targetSched.pickup || '미정'}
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

  const renderActionItem = (log, isPast) => `
      <li onclick="openActionLogEditModal(${log.id})" class="flex items-center justify-between bg-slate-50 hover:bg-slate-100 cursor-pointer px-3 py-2 rounded-lg transition">
        <span class="font-bold text-slate-800">${log.text}</span>
        <div class="flex items-center gap-2 shrink-0">
          <span class="text-xs text-slate-500">${log.who} · ${isPast && log.dateKey ? `${formatShortDate(log.dateKey)} ` : ''}${log.time}</span>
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

  const checkContainer = document.getElementById('checklistContainer');
  if (appState.checklist.length === 0) {
    checkContainer.innerHTML = '<li class="text-center text-slate-400 text-sm py-4">등록된 준비물이나 공지가 없습니다.</li>';
  } else {
    checkContainer.innerHTML = appState.checklist.map(item => `
      <li class="flex items-center justify-between gap-2 p-3 rounded-xl border ${item.done ? 'bg-slate-50 border-slate-200' : 'bg-white border-indigo-100 shadow-xs'}">
        <button type="button" onclick="toggleCheck(${item.id})" aria-label="완료 체크" class="p-1 -m-1 shrink-0 rounded-lg focus:outline-none">
          <span class="w-7 h-7 rounded-lg flex items-center justify-center text-base font-black ${item.done ? 'bg-emerald-500 text-white' : 'border-2 border-slate-300 text-transparent'}">✓</span>
        </button>
        <button type="button" onclick="openChecklistEditModal(${item.id})" class="flex-1 text-left min-w-0 py-0.5 px-1 rounded-lg hover:bg-slate-100/70 transition-colors" title="눌러서 내용 수정">
          <div class="text-base font-bold break-words ${item.done ? 'line-through text-slate-400' : 'text-slate-800'}">${escapeHtml(item.text)}</div>
          <div class="text-xs text-slate-400">${escapeHtml(item.author)} 등록 ${item.done && item.checkedBy ? `· ${escapeHtml(item.checkedBy)} 확인완료` : ''}</div>
        </button>
        <button type="button" onclick="deleteCheck(${item.id})" class="shrink-0 text-slate-300 hover:text-rose-500 px-2 py-1 text-lg font-bold" title="삭제">&times;</button>
      </li>
    `).join('');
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
        ${s.note ? `<div class="mt-2 text-xs font-medium text-slate-600 bg-white px-2.5 py-1.5 rounded-lg border border-slate-200">📌 ${s.note}</div>` : ''}
      </div>
    `;
  }).join('');
}
