import { formatTimeFromDate, parseTimeToMinutes } from '../../utils.js';

export const FEVER_MED_GROUPS = {
  acetaminophen: {
    name: '아세트아미노펜',
    sameIntervalMs: 4 * 60 * 60 * 1000 // 4시간 (240분)
  },
  ibuprofen: {
    name: '이부/덱시부프로펜',
    sameIntervalMs: 6 * 60 * 60 * 1000 // 6시간 (360분)
  }
};

export const CROSS_GROUP_INTERVAL_MS = 2 * 60 * 60 * 1000; // 타 계열 교차 2시간 (120분)
export const FEVER_MED_WINDOW_MS = 24 * 60 * 60 * 1000; // 최근 24시간
export const HIGH_FEVER_TEMP_C = 38.0;
export const MIN_TEMP_C = 34.0;
export const MAX_TEMP_C = 42.5;

export const BOWEL_ICON_MAP = {
  '대변': '💩',
  '소변': '💧',
  '묽은변': '⚠️'
};

export const CONDITION_ICON_MAP = {
  '콧물': '🤧',
  '기침': '😷',
  '보챔': '🤒',
  '구토': '🤢',
  '컨디션 좋음': '😊'
};

export function parseTimeInputHHMM(timeVal) {
  if (typeof timeVal !== 'string') return null;
  const trimmed = timeVal.trim();
  const match = trimmed.match(/^(\d{2}):(\d{2})$/);
  if (!match) return null;
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  if (!Number.isInteger(hh) || !Number.isInteger(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    return null;
  }
  return { hh, mm };
}

export function buildTimeMsForDateKey(dateKey, hh, mm, fallbackMs = Date.now()) {
  if (
    typeof dateKey === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(dateKey) &&
    Number.isInteger(hh) && hh >= 0 && hh <= 23 &&
    Number.isInteger(mm) && mm >= 0 && mm <= 59
  ) {
    const [y, m, d] = dateKey.split('-').map(Number);
    const dt = new Date(y, m - 1, d, hh, mm, 0, 0);
    if (
      dt.getFullYear() === y &&
      dt.getMonth() === m - 1 &&
      dt.getDate() === d
    ) {
      return dt.getTime();
    }
  }
  const fb = Number(fallbackMs);
  return Number.isFinite(fb) ? fb : Date.now();
}

function getComparableMinutes(log) {
  const fromStr = parseTimeToMinutes(log?.timeStr);
  if (fromStr >= 0) return fromStr;
  const ms = Number(log?.timeMs);
  if (Number.isFinite(ms) && ms > 0) {
    const d = new Date(ms);
    return d.getHours() * 60 + d.getMinutes();
  }
  return -1;
}

export function sortHealthLogsDesc(logs) {
  const list = Array.isArray(logs) ? [...logs] : [];
  return list.sort((a, b) => {
    const dateA = String(a?.dateKey || '');
    const dateB = String(b?.dateKey || '');
    if (dateA !== dateB) {
      return dateB.localeCompare(dateA);
    }

    const msA = Number(a?.timeMs);
    const msB = Number(b?.timeMs);
    const hasMsA = Number.isFinite(msA) && msA > 0;
    const hasMsB = Number.isFinite(msB) && msB > 0;
    if (hasMsA && hasMsB && msA !== msB) {
      return msB - msA;
    }

    const minA = getComparableMinutes(a);
    const minB = getComparableMinutes(b);
    if (minA !== minB) {
      return minB - minA;
    }

    return (Number(b?.id) || 0) - (Number(a?.id) || 0);
  });
}

export function computeFeverMedStatus(healthLogs, nowMs = Date.now()) {
  const list = Array.isArray(healthLogs) ? healthLogs : [];
  let lastAceta = null;
  let lastIbu = null;

  for (const log of list) {
    if (!log || log.type !== 'fever_med') continue;
    const timeMs = Number(log.timeMs);
    if (!Number.isFinite(timeMs)) continue;
    const ageMs = nowMs - timeMs;
    if (ageMs < -60000 || ageMs > FEVER_MED_WINDOW_MS) continue;

    if (log.medGroup === 'acetaminophen') {
      if (!lastAceta || timeMs > lastAceta.timeMs) lastAceta = log;
    } else if (log.medGroup === 'ibuprofen') {
      if (!lastIbu || timeMs > lastIbu.timeMs) lastIbu = log;
    }
  }

  const buildGroupStatus = (groupKey, sameLast, otherLast) => {
    const meta = FEVER_MED_GROUPS[groupKey];
    const candidates = [];
    if (sameLast) {
      candidates.push(Number(sameLast.timeMs) + meta.sameIntervalMs);
    }
    if (otherLast) {
      candidates.push(Number(otherLast.timeMs) + CROSS_GROUP_INTERVAL_MS);
    }

    const nextAvailableMs = candidates.length > 0 ? Math.max(...candidates) : null;
    const remainingMs = nextAvailableMs !== null ? Math.max(0, nextAvailableMs - nowMs) : 0;
    const canTakeNow = remainingMs === 0;
    const nextTimeStr = nextAvailableMs !== null ? formatTimeFromDate(new Date(nextAvailableMs)) : '';

    return {
      medGroup: groupKey,
      medName: meta.name,
      lastTimeMs: sameLast ? Number(sameLast.timeMs) : null,
      lastTimeStr: sameLast
        ? (sameLast.timeStr || formatTimeFromDate(new Date(Number(sameLast.timeMs))))
        : '',
      dose: sameLast ? (sameLast.dose || '') : '',
      nextAvailableMs,
      nextTimeStr,
      remainingMs,
      canTakeNow
    };
  };

  return {
    hasRecentLogs: Boolean(lastAceta || lastIbu),
    acetaminophen: buildGroupStatus('acetaminophen', lastAceta, lastIbu),
    ibuprofen: buildGroupStatus('ibuprofen', lastIbu, lastAceta)
  };
}
