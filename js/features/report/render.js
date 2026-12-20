import { appState } from '../../state.js';
import { escapeHtml } from '../../utils.js';
import { computeWeeklyReport } from './compute.js';

function formatCompactSleepHours(ms) {
  if (!ms || ms <= 0) return '-';
  const hours = ms / 3600000;
  if (hours >= 1) return `${Number(hours.toFixed(1))}h`;
  return `${Math.max(1, Math.round(ms / 60000))}m`;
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
