import { appState, isWeekend, weekDates } from '../../state.js';
import { escapeHtml, formatDuration, getTodayKey } from '../../utils.js';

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

export function renderSummarySection() {
  const statusDisplay = document.getElementById('currentStatusDisplay');
  const statusSub = document.getElementById('currentStatusSub');
  if (statusDisplay) statusDisplay.textContent = appState.currentStatus;
  if (statusSub) statusSub.textContent = appState.currentStatusSub;

  const targetDay = weekDates.find(w => w.isToday) || weekDates[0];
  const targetSched = appState.schedules[targetDay.key];
  const summaryBox = document.getElementById('todaySummaryBox');

  if (targetSched && summaryBox) {
    const stayBadge = document.getElementById('parentStayBadge');
    if (stayBadge) {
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

  renderTodayCareStats();
}
