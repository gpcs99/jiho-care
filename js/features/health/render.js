import { appState } from '../../state.js';
import { renderDailyLogListHtml } from '../../ui/logList.js';
import { escapeHtml, formatDuration, formatShortDate, getTodayKey } from '../../utils.js';
import { computeFeverMedStatus, HIGH_FEVER_TEMP_C } from './helpers.js';

const SIX_HOURS_MS = 6 * 60 * 60 * 1000;

export function formatHealthLogSummary(log) {
  if (!log) return '🩺 건강 기록';
  const noteSuffix = log.note ? ` (${log.note})` : '';
  if (log.type === 'temp') {
    const tempVal = Number.isFinite(Number(log.tempC)) ? `${Number(log.tempC).toFixed(1)}℃` : '';
    return `🌡️ 체온 ${tempVal}${noteSuffix}`;
  }
  if (log.type === 'fever_med') {
    const dosePart = log.dose ? ` ${log.dose}` : '';
    return `💊 해열제 ${log.medName || ''}${dosePart}${noteSuffix}`;
  }
  if (log.type === 'bowel') {
    return `${log.icon || '💩'} ${log.subtype || '배변'}${noteSuffix}`;
  }
  if (log.type === 'condition') {
    return `${log.icon || '🩺'} ${log.tag || '컨디션'}${noteSuffix}`;
  }
  return `🩺 건강 기록${noteSuffix}`;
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

  healthLogList.innerHTML = renderDailyLogListHtml({
    logs: healthLogs,
    todayKey,
    pastKey: 'health',
    emptyText: '오늘 기록된 건강 내역이 없습니다.',
    renderGroup: groupLogs => groupLogs.map(log => renderHealthItem(log, false)).join('')
  });
}
