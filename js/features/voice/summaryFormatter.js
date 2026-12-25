import {
  buildDateKey,
  formatShortDate,
  formatTime24ToKo,
  getTodayKey
} from '../../utils.js';

const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const KO_TIME_RE = /^(오전|오후)\s*(\d{1,2}):(\d{2})$/;
const H24_TIME_RE = /^(\d{1,2}):(\d{2})$/;

function normalizeKoTimeStr(timeStr) {
  const trimmed = String(timeStr ?? '').trim();
  if (!trimmed) return '';

  const koMatch = trimmed.match(KO_TIME_RE);
  if (koMatch) {
    return `${koMatch[1]} ${Number(koMatch[2])}:${koMatch[3]}`;
  }

  const h24Match = trimmed.match(H24_TIME_RE);
  if (h24Match) {
    const hh = Number(h24Match[1]);
    const mm = Number(h24Match[2]);
    if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
      return formatTime24ToKo(hh, mm);
    }
  }

  return trimmed;
}

export function formatRelativeDatePrefix(dateKey, todayKey = getTodayKey()) {
  if (typeof dateKey !== 'string' || !DATE_KEY_RE.test(dateKey)) return '';
  if (dateKey === todayKey) return '';

  const todayMatch = typeof todayKey === 'string' ? todayKey.match(DATE_KEY_RE) : null;
  if (todayMatch) {
    const y = Number(todayMatch[1]);
    const m = Number(todayMatch[2]);
    const d = Number(todayMatch[3]);
    const yesterdayKey = buildDateKey(new Date(y, m - 1, d - 1));
    if (dateKey === yesterdayKey) return '어제';
  }

  return formatShortDate(dateKey);
}

export function formatVoicePointTime(timeStr, dateKey = '', todayKey = getTodayKey()) {
  const cleanTime = normalizeKoTimeStr(timeStr);
  if (!cleanTime) return '';
  const datePrefix = formatRelativeDatePrefix(dateKey, todayKey);
  return datePrefix ? `${datePrefix} ${cleanTime}` : cleanTime;
}

export function formatVoiceRangeTime(
  startStr,
  endStr,
  startDateKey = '',
  endDateKey = '',
  todayKey = getTodayKey()
) {
  const cleanStart = normalizeKoTimeStr(startStr);
  const cleanEnd = normalizeKoTimeStr(endStr);
  if (!cleanStart && !cleanEnd) return '';
  if (!cleanEnd) return formatVoicePointTime(cleanStart, startDateKey || endDateKey, todayKey);
  if (!cleanStart) return formatVoicePointTime(cleanEnd, endDateKey || startDateKey, todayKey);

  const effStartDate = startDateKey || endDateKey || '';
  const effEndDate = endDateKey || startDateKey || '';
  const startPrefix = formatRelativeDatePrefix(effStartDate, todayKey);
  const endPrefix = formatRelativeDatePrefix(effEndDate, todayKey);
  const sameDay = !effStartDate || !effEndDate || effStartDate === effEndDate;

  if (sameDay) {
    const startMatch = cleanStart.match(KO_TIME_RE);
    const endMatch = cleanEnd.match(KO_TIME_RE);
    const rangeText = (startMatch && endMatch && startMatch[1] === endMatch[1])
      ? `${cleanStart}~${Number(endMatch[2])}:${endMatch[3]}`
      : `${cleanStart}~${cleanEnd}`;
    return startPrefix ? `${startPrefix} ${rangeText}` : rangeText;
  }

  const left = startPrefix ? `${startPrefix} ${cleanStart}` : cleanStart;
  const right = endPrefix ? `${endPrefix} ${cleanEnd}` : cleanEnd;
  return `${left}~${right}`;
}

function formatTimeMetaLabel(timeMeta, todayKey = getTodayKey()) {
  if (!timeMeta || typeof timeMeta !== 'object') return '';
  if (timeMeta.isRange || (timeMeta.startStr && timeMeta.endStr)) {
    return formatVoiceRangeTime(
      timeMeta.startStr,
      timeMeta.endStr,
      timeMeta.startDateKey || timeMeta.dateKey || '',
      timeMeta.dateKey || '',
      todayKey
    );
  }
  if (timeMeta.timeStr) {
    return formatVoicePointTime(timeMeta.timeStr, timeMeta.dateKey || '', todayKey);
  }
  return '';
}

export function formatVoiceUndoLabel(baseLabel, timeMeta = null, todayKey = getTodayKey()) {
  const cleanBase = String(baseLabel ?? '').trim();
  const timeLabel = formatTimeMetaLabel(timeMeta, todayKey);
  if (!cleanBase) return timeLabel;
  return timeLabel ? `${timeLabel} ${cleanBase}` : cleanBase;
}

export function formatVoiceCommittedSummary(
  baseLabel,
  detailText = '',
  timeMeta = null,
  todayKey = getTodayKey()
) {
  const cleanBase = String(baseLabel ?? '').trim();
  const cleanDetail = String(detailText ?? '').trim();
  const head = formatVoiceUndoLabel(cleanBase, timeMeta, todayKey);
  if (!cleanDetail || cleanDetail === cleanBase || cleanDetail === '기록') {
    return head;
  }
  return head ? `${head} (${cleanDetail})` : cleanDetail;
}

export function buildVoiceUndoPayload(result) {
  if (!result?.ok || !Array.isArray(result.undoEntries) || result.undoEntries.length === 0) {
    return null;
  }
  const validEntries = result.undoEntries.filter(
    item => item && typeof item.domain === 'string' && Number(item.recordId) > 0
  );
  if (validEntries.length === 0) return null;

  const targets = validEntries.map((item) => {
    const target = {
      domain: item.domain,
      recordId: Number(item.recordId),
      eventId: Number(item.eventId) || Number(item.recordId)
    };
    if (item.prevSleepState && typeof item.prevSleepState === 'object') {
      target.prevSleepState = {
        isSleeping: Boolean(item.prevSleepState.isSleeping),
        startTime: item.prevSleepState.startTime != null ? Number(item.prevSleepState.startTime) : null,
        startStr: String(item.prevSleepState.startStr || '')
      };
    }
    return target;
  });

  const entrySummaries = validEntries
    .map(item => String(item.summary || '').trim())
    .filter(Boolean);
  const firstSummary = entrySummaries[0] || '';
  const summary = targets.length === 1
    ? (firstSummary || String(result.message || '음성 기록').trim())
    : `${firstSummary || '음성 기록'} 외 ${targets.length - 1}건`;

  const payload = { summary, targets };
  if (targets.length > 1 && entrySummaries.length > 0) {
    payload.detail = entrySummaries.join(' · ');
  }
  return payload;
}

export function formatHeadlessPopupMessage(result) {
  if (result?.ok && Array.isArray(result.committedSummaries)) {
    const lines = result.committedSummaries
      .map(item => String(item || '').trim())
      .filter(Boolean);
    if (lines.length > 1) return lines.join('\n');
    if (lines.length === 1) return lines[0];
  }
  return String(result?.message || '').trim();
}
