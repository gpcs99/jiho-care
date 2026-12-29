import { DAY_NAMES } from '../../config.js';
import {
  buildDateKey,
  formatDuration,
  formatTimeFromDate,
  parseTimeToMinutes
} from '../../utils.js';
import { HIGH_FEVER_TEMP_C } from '../health/helpers.js';

export const TIMELINE_DAYS = 7;
export const TIMELINE_FILTER_CATEGORIES = ['ALL', 'daycare', 'sleep', 'meal', 'health'];

const LEADING_EMOJI_RE = /^[\p{Extended_Pictographic}]/u;

function resolveMinutes(timeStr, timeMs) {
  if (typeof timeStr === 'string') {
    const parsed = parseTimeToMinutes(timeStr);
    if (parsed >= 0) return parsed;
  }
  const numMs = Number(timeMs);
  if (Number.isFinite(numMs) && numMs > 0) {
    const d = new Date(numMs);
    return d.getHours() * 60 + d.getMinutes();
  }
  return -1;
}

function parseDateKeyUtcDays(dateKey) {
  if (typeof dateKey !== 'string') return null;
  const m = dateKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  return Math.floor(Date.UTC(y, mo - 1, d) / 86400000);
}

function getPriorDatePrefix(startDateKey, targetDateKey) {
  const startDays = parseDateKeyUtcDays(startDateKey);
  const targetDays = parseDateKeyUtcDays(targetDateKey);
  if (startDays === null || targetDays === null || startDays >= targetDays) {
    return '';
  }
  const diff = targetDays - startDays;
  if (diff === 1) return '전날';
  const [, mo, d] = startDateKey.split('-');
  return `${Number(mo)}/${Number(d)}`;
}

function parseOptionalNumber(raw) {
  if (raw === null || raw === undefined || typeof raw === 'boolean') return NaN;
  if (typeof raw === 'string' && raw.trim() === '') return NaN;
  return Number(raw);
}

function getMealAccent(category) {
  if (category === '식사') return 'emerald';
  if (category === '우유') return 'sky';
  if (category === '약') return 'rose';
  if (category === '영양제') return 'teal';
  return 'amber';
}

function getDaycareMeta(text) {
  const safeText = String(text || '').trim();
  const hasLeadingEmoji = LEADING_EMOJI_RE.test(safeText);
  if (/외출|집 도착/.test(safeText)) {
    return {
      icon: hasLeadingEmoji ? '' : '🚶‍♂️',
      accent: 'amber'
    };
  }
  if (/하원/.test(safeText)) {
    return {
      icon: hasLeadingEmoji ? '' : '🏡',
      accent: 'sky'
    };
  }
  return {
    icon: hasLeadingEmoji ? '' : '🎒',
    accent: 'emerald'
  };
}

function compareTimelineItems(a, b, sortOrder) {
  if (sortOrder === 'desc') {
    const minA = a.sortMinute >= 0 ? a.sortMinute : -1;
    const minB = b.sortMinute >= 0 ? b.sortMinute : -1;
    if (minA !== minB) return minB - minA;
    return (b.sortTieBreaker || 0) - (a.sortTieBreaker || 0);
  }
  const minA = a.sortMinute >= 0 ? a.sortMinute : 9999;
  const minB = b.sortMinute >= 0 ? b.sortMinute : 9999;
  if (minA !== minB) return minA - minB;
  return (a.sortTieBreaker || 0) - (b.sortTieBreaker || 0);
}

export function buildWeeklyTimeline(state, options = {}) {
  const safeState = state || {};
  const referenceDate = options.referenceDate instanceof Date ? options.referenceDate : new Date();
  const nowMs = Number.isFinite(Number(options.nowMs)) ? Number(options.nowMs) : referenceDate.getTime();
  const daysCount = Number.isInteger(options.daysCount) && options.daysCount > 0 ? options.daysCount : TIMELINE_DAYS;
  const sortOrder = options.sortOrder === 'desc' ? 'desc' : 'asc';
  const categoryFilter = TIMELINE_FILTER_CATEGORIES.includes(options.categoryFilter)
    ? options.categoryFilter
    : 'ALL';

  const baseDay = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );

  const days = [];
  const dayMap = new Map();

  for (let i = 0; i < daysCount; i++) {
    const d = new Date(baseDay);
    d.setDate(baseDay.getDate() - i);
    const dateKey = buildDateKey(d);
    const shortDate = `${d.getMonth() + 1}/${d.getDate()} (${DAY_NAMES[d.getDay()]})`;
    const label = i === 0
      ? `오늘 · ${shortDate}`
      : (i === 1 ? `어제 · ${shortDate}` : shortDate);

    const bucket = {
      dateKey,
      shortDate,
      label,
      isToday: i === 0,
      isYesterday: i === 1,
      items: [],
      filteredItems: [],
      summary: {
        totalCount: 0,
        sleepMs: 0,
        sleepStr: '',
        mealCount: 0,
        milkCount: 0,
        snackCount: 0,
        bowelCount: 0,
        hasFever: false,
        hasActiveSleep: false
      }
    };

    days.push(bucket);
    dayMap.set(dateKey, bucket);
  }

  const todayKey = days[0]?.dateKey || buildDateKey(baseDay);

  // 1. 등·하원 / 외출 알림 로그
  const actionLogs = Array.isArray(safeState.logs) ? safeState.logs : [];
  for (const log of actionLogs) {
    if (!log || !dayMap.has(log.dateKey)) continue;
    const bucket = dayMap.get(log.dateKey);
    const text = String(log.text || '').trim();
    const { icon, accent } = getDaycareMeta(text);
    const timeLabel = typeof log.time === 'string' ? log.time.trim() : '';
    bucket.items.push({
      domain: 'daycare',
      id: log.id,
      isActiveSleep: false,
      dateKey: log.dateKey,
      sortMinute: resolveMinutes(log.time, null),
      sortTieBreaker: Number(log.id) || 0,
      timeLabel,
      icon,
      title: text || '등·하원 알림',
      badgeText: '',
      badgeTone: '',
      note: '',
      who: String(log.who || '').trim(),
      accent
    });
  }

  // 2. 완료된 수면 기록
  const sleepLogs = Array.isArray(safeState.sleepLogs) ? safeState.sleepLogs : [];
  for (const log of sleepLogs) {
    if (!log || !dayMap.has(log.dateKey)) continue;
    const bucket = dayMap.get(log.dateKey);
    const startMs = parseOptionalNumber(log.startTime);
    const endMs = parseOptionalNumber(log.endTime);
    const hasStartMs = Number.isFinite(startMs) && startMs > 0;
    const hasEndMs = Number.isFinite(endMs) && endMs > 0;
    const startDateKey = hasStartMs ? buildDateKey(new Date(startMs)) : log.dateKey;
    const priorPrefix = getPriorDatePrefix(startDateKey, log.dateKey);
    const isOvernight = Boolean(priorPrefix);

    const startStr = (typeof log.startStr === 'string' ? log.startStr.trim() : '')
      || (hasStartMs ? formatTimeFromDate(new Date(startMs)) : '');
    const endStr = (typeof log.endStr === 'string' ? log.endStr.trim() : '')
      || (hasEndMs ? formatTimeFromDate(new Date(endMs)) : '');
    const explicitDurMs = parseOptionalNumber(log.durationMs);
    const durMs = log.durationMs === undefined || log.durationMs === null
      ? (hasStartMs && hasEndMs && endMs > startMs ? endMs - startMs : 0)
      : explicitDurMs;
    const durationStr = (typeof log.durationStr === 'string' ? log.durationStr.trim() : '')
      || (Number.isFinite(durMs) && durMs > 0 ? formatDuration(durMs) : '');

    if (Number.isFinite(durMs) && durMs > 0) {
      bucket.summary.sleepMs += durMs;
    }

    const rangeNote = startStr && endStr
      ? (isOvernight ? `${priorPrefix} ${startStr} ~ ${endStr}` : `${startStr} ~ ${endStr}`)
      : (startStr || endStr);

    bucket.items.push({
      domain: 'sleep',
      id: log.id,
      isActiveSleep: false,
      dateKey: log.dateKey,
      sortMinute: isOvernight
        ? resolveMinutes(endStr, endMs)
        : resolveMinutes(startStr, startMs),
      sortTieBreaker: Number(log.id) || (hasEndMs ? endMs : (hasStartMs ? startMs : 0)),
      timeLabel: isOvernight ? (endStr || startStr) : (startStr || endStr),
      icon: isOvernight ? '☀️' : '😴',
      title: isOvernight ? '기상' : '수면',
      badgeText: durationStr,
      badgeTone: 'violet',
      note: rangeNote,
      who: String(log.who || '').trim(),
      accent: 'violet'
    });
  }

  // 3. 현재 진행 중인 수면 상태
  const sleepState = safeState.sleepState;
  if (sleepState && sleepState.isSleeping && dayMap.has(todayKey)) {
    const todayBucket = dayMap.get(todayKey);
    const startMs = parseOptionalNumber(sleepState.startTime);
    const hasStartMs = Number.isFinite(startMs) && startMs > 0;
    const startDateKey = hasStartMs ? buildDateKey(new Date(startMs)) : todayKey;
    const priorPrefix = getPriorDatePrefix(startDateKey, todayKey);
    const isOvernightActive = Boolean(priorPrefix);
    const startStr = (typeof sleepState.startStr === 'string' ? sleepState.startStr.trim() : '')
      || (hasStartMs ? formatTimeFromDate(new Date(startMs)) : '');
    const elapsedMs = hasStartMs ? Math.max(0, nowMs - startMs) : 0;
    const elapsedStr = formatDuration(elapsedMs);

    todayBucket.summary.hasActiveSleep = true;
    todayBucket.items.push({
      domain: 'sleep',
      id: 'ACTIVE',
      isActiveSleep: true,
      dateKey: todayKey,
      sortMinute: isOvernightActive ? 0 : resolveMinutes(startStr, startMs),
      sortTieBreaker: hasStartMs ? startMs : nowMs,
      timeLabel: isOvernightActive ? '수면 중' : (startStr || '수면 중'),
      icon: '🌙',
      title: '수면 중',
      badgeText: `${elapsedStr} 경과`,
      badgeTone: 'violet-active',
      note: startStr
        ? (isOvernightActive ? `${priorPrefix} ${startStr} ~ 진행 중` : `${startStr} ~ 진행 중`)
        : '진행 중',
      who: '',
      accent: 'violet'
    });
  }

  // 4. 식사·우유·간식·약·영양제 기록
  const mealLogs = Array.isArray(safeState.mealLogs) ? safeState.mealLogs : [];
  for (const log of mealLogs) {
    if (!log || !dayMap.has(log.dateKey)) continue;
    const bucket = dayMap.get(log.dateKey);
    const category = String(log.category || '').trim() || '식사';

    if (category === '식사') bucket.summary.mealCount += 1;
    else if (category === '우유') bucket.summary.milkCount += 1;
    else if (category === '간식·기타' || category === '간식') bucket.summary.snackCount += 1;

    bucket.items.push({
      domain: 'meal',
      id: log.id,
      isActiveSleep: false,
      dateKey: log.dateKey,
      sortMinute: resolveMinutes(log.timeStr, null),
      sortTieBreaker: Number(log.id) || 0,
      timeLabel: typeof log.timeStr === 'string' ? log.timeStr.trim() : '',
      icon: String(log.icon || '').trim() || '🍽️',
      title: category,
      badgeText: '',
      badgeTone: '',
      note: String(log.note || '').trim(),
      who: String(log.who || '').trim(),
      accent: getMealAccent(category)
    });
  }

  // 5. 건강 (체온·해열제·배변·컨디션) 기록
  const healthLogs = Array.isArray(safeState.healthLogs) ? safeState.healthLogs : [];
  for (const log of healthLogs) {
    if (!log || !dayMap.has(log.dateKey)) continue;
    const bucket = dayMap.get(log.dateKey);
    const timeMs = parseOptionalNumber(log.timeMs);
    const hasTimeMs = Number.isFinite(timeMs) && timeMs > 0;
    const timeLabel = (typeof log.timeStr === 'string' ? log.timeStr.trim() : '')
      || (hasTimeMs ? formatTimeFromDate(new Date(timeMs)) : '');

    let icon = '🩺';
    let title = '건강 기록';
    let badgeText = '';
    let badgeTone = '';
    let accent = 'rose';

    if (log.type === 'temp') {
      const tempVal = parseOptionalNumber(log.tempC);
      const isFever = Number.isFinite(tempVal) && tempVal >= HIGH_FEVER_TEMP_C;
      icon = '🌡️';
      title = Number.isFinite(tempVal) ? `체온 ${tempVal.toFixed(1)}℃` : '체온';
      if (isFever) {
        badgeText = '발열';
        badgeTone = 'rose-strong';
        bucket.summary.hasFever = true;
      }
      accent = 'rose';
    } else if (log.type === 'fever_med') {
      const medName = String(log.medName || '').trim();
      if (log.medGroup === 'ibuprofen') {
        icon = '🔵';
        accent = 'sky';
      } else if (log.medGroup === 'acetaminophen') {
        icon = '🔴';
        accent = 'rose';
      } else {
        icon = '💊';
        accent = 'rose';
      }
      title = medName ? `해열제 · ${medName}` : '해열제';
      badgeText = String(log.dose || '').trim();
      badgeTone = badgeText ? 'slate' : '';
    } else if (log.type === 'bowel') {
      const subtype = String(log.subtype || '').trim() || '배변';
      const isLoose = subtype === '묽은변';
      icon = String(log.icon || '').trim() || '💩';
      title = subtype;
      if (isLoose) {
        badgeText = '주의';
        badgeTone = 'rose-strong';
      }
      if (subtype === '대변' || isLoose) {
        bucket.summary.bowelCount += 1;
      }
      accent = isLoose ? 'rose' : (subtype === '소변' ? 'sky' : 'amber');
    } else if (log.type === 'condition') {
      const tag = String(log.tag || '').trim() || '컨디션';
      icon = String(log.icon || '').trim() || '🩺';
      title = tag;
      accent = tag === '컨디션 좋음' ? 'emerald' : 'rose';
    }

    bucket.items.push({
      domain: 'health',
      id: log.id,
      isActiveSleep: false,
      dateKey: log.dateKey,
      sortMinute: resolveMinutes(log.timeStr, timeMs),
      sortTieBreaker: Number(log.id) || (hasTimeMs ? timeMs : 0),
      timeLabel,
      icon,
      title,
      badgeText,
      badgeTone,
      note: String(log.note || '').trim(),
      who: String(log.who || '').trim(),
      accent
    });
  }

  let totalCount = 0;
  let filteredTotalCount = 0;

  for (const bucket of days) {
    bucket.items.sort((a, b) => compareTimelineItems(a, b, sortOrder));
    bucket.summary.totalCount = bucket.items.length;
    bucket.summary.sleepStr = bucket.summary.sleepMs > 0 ? formatDuration(bucket.summary.sleepMs) : '';
    bucket.filteredItems = categoryFilter === 'ALL'
      ? bucket.items
      : bucket.items.filter(item => item.domain === categoryFilter);

    totalCount += bucket.items.length;
    filteredTotalCount += bucket.filteredItems.length;
  }

  const todayBucket = days[0];

  return {
    days,
    todayKey,
    totalCount,
    filteredTotalCount,
    todayCount: todayBucket ? todayBucket.items.length : 0,
    todayFilteredCount: todayBucket ? todayBucket.filteredItems.length : 0,
    sortOrder,
    categoryFilter
  };
}
