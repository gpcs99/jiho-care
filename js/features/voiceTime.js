export const MINUTE_MS = 60 * 1000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DEFAULT_MAX_PAST_INFER_MS = 8 * HOUR_MS;
export const SLEEP_MAX_PAST_INFER_MS = 16 * HOUR_MS;
export const MAX_EXPLICIT_YESTERDAY_MS = 36 * HOUR_MS;
export const MAX_RELATIVE_TIME_MS = 18 * HOUR_MS;
export const FUTURE_GRACE_MS = MINUTE_MS;

const NATIVE_HOUR_MAP = [
  ['열두', 12],
  ['열한', 11],
  ['열', 10],
  ['아홉', 9],
  ['여덟', 8],
  ['일곱', 7],
  ['여섯', 6],
  ['다섯', 5],
  ['네', 4],
  ['세', 3],
  ['두', 2],
  ['한', 1]
];

const PM_PERIOD_RE = /^(오후|어후|낮|점심|저녁|밤)$/;
const AM_PERIOD_RE = /^(오전|아침|새벽)$/;

export const NOW_CUE_RE = /(?:방금(?:\s*전)?|지금(?:\s*막)?|막)(?=\s|$|에)/;
export const CLOCK_TOKEN_RE = /(?:(어제|전날|오늘)\s*)?(?:(오전|오후|어후|아침|새벽|낮|점심|저녁|밤)\s*)?(?:(\d{1,2})\s*:\s*(\d{2})|(\d{1,2})\s*시(?!간)(?:\s*(반|\d{1,2}\s*분))?)/g;
export const RELATIVE_TIME_RE = /(?:(\d+)\s*시간)?\s*(?:(\d+)\s*분|(반))?\s*전(?:에|쯤)?/;

const STRIP_CLOCK_RE = /(?:(?:어제|전날|오늘)\s*)?(?:(?:오전|오후|어후|아침|새벽|낮|점심|저녁|밤)\s*)?(?:\d{1,2}\s*:\s*\d{2}|\d{1,2}\s*시(?!간)(?:\s*(?:반|\d{1,2}\s*분))?)(?:에|쯤|부터|경)?/g;
const STRIP_RELATIVE_RE = /(?:\d+\s*시간(?:\s*(?:\d+\s*분|반))?|\d+\s*분|반)\s*전(?:에|쯤)?/g;
const STRIP_NOW_RE = /(?:방금(?:\s*전)?|지금(?:\s*막)?|막)(?:에)?(?=\s|$)/g;

export function normalizeKoreanClockText(rawText) {
  let text = String(rawText ?? '').trim().replace(/\s+/g, ' ');
  if (!text) return '';

  text = text
    .replace(/어젯밤/g, '어제 밤')
    .replace(/어제저녁/g, '어제 저녁')
    .replace(/어제아침/g, '어제 아침')
    .replace(/오늘아침/g, '오늘 아침')
    .replace(/오늘밤/g, '오늘 밤')
    .replace(/자정/g, '밤 12시')
    .replace(/정오/g, '낮 12시')
    .replace(/반\s*시간\s*전/g, '30분 전');

  for (const [word, num] of NATIVE_HOUR_MAP) {
    const durHalfRe = new RegExp(`${word}\\s*시간\\s*반\\s*전`, 'g');
    const durRe = new RegExp(`${word}\\s*시간\\s*전`, 'g');
    text = text.replace(durHalfRe, `${num}시간 30분 전`).replace(durRe, `${num}시간 전`);
  }

  text = text.replace(/(\d+)\s*시간\s*반\s*전/g, '$1시간 30분 전');

  for (const [word, num] of NATIVE_HOUR_MAP) {
    const clockRe = new RegExp(`${word}\\s*시(?!간)`, 'g');
    text = text.replace(clockRe, `${num}시`);
  }

  return text;
}

export function makeDayCandidate(baseDate, hour24, minute, dayDelta = 0) {
  return new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate() + dayDelta,
    hour24,
    minute,
    0,
    0
  ).getTime();
}

export function isExplicit24HourToken(token) {
  if (!token) return false;
  if (token.isExplicit24h) return true;
  if (token.hour >= 13 || token.hour === 0) return true;
  if (token.isColon && !token.period && token.rawHour && token.rawHour.length === 2 && token.rawHour.startsWith('0')) {
    return true;
  }
  return false;
}

export function toExplicitHour24(token) {
  const { hour, period } = token;
  if (isExplicit24HourToken(token)) {
    return hour;
  }
  if (PM_PERIOD_RE.test(period)) {
    if (hour === 12) return period === '밤' ? 0 : 12;
    return (hour % 12) + 12;
  }
  if (AM_PERIOD_RE.test(period)) {
    return hour === 12 ? 0 : hour;
  }
  return null;
}

export function parseClockTokens(normalizedText) {
  const tokens = [];
  CLOCK_TOKEN_RE.lastIndex = 0;
  let m;
  while ((m = CLOCK_TOKEN_RE.exec(normalizedText)) !== null) {
    const dayWord = m[1] || '';
    const period = m[2] || '';
    const isColon = m[3] !== undefined;
    const rawHour = isColon ? m[3] : m[5];
    const hour = parseInt(rawHour, 10);
    if (!Number.isFinite(hour) || hour < 0 || hour > 23) continue;

    let minute = 0;
    if (isColon) {
      minute = parseInt(m[4], 10);
    } else if (m[6]) {
      minute = m[6] === '반' ? 30 : parseInt(m[6], 10);
    }
    if (!Number.isFinite(minute) || minute < 0 || minute > 59) continue;

    const dayOffset = (dayWord === '어제' || dayWord === '전날')
      ? 'yesterday'
      : (dayWord === '오늘' ? 'today' : null);

    tokens.push({
      hour,
      minute,
      period,
      dayOffset,
      isColon,
      rawHour,
      rawIndex: m.index,
      rawLength: m[0].length,
      rawText: m[0]
    });
  }
  return tokens;
}

export function parseRelativeMinutesMatch(normalizedText) {
  const m = normalizedText.match(RELATIVE_TIME_RE);
  if (!m) return null;
  if (!m[1] && !m[2] && !m[3]) return null;
  const hours = m[1] ? parseInt(m[1], 10) : 0;
  const mins = m[3] ? 30 : (m[2] ? parseInt(m[2], 10) : 0);
  if (!Number.isFinite(hours) || !Number.isFinite(mins)) return null;
  const totalMins = hours * 60 + mins;
  if (totalMins <= 0) return null;
  return {
    totalMins,
    matchedText: m[0].trim(),
    matchIndex: m.index,
    matchLength: m[0].length
  };
}

export function parseRelativeMinutes(normalizedText) {
  const match = parseRelativeMinutesMatch(normalizedText);
  return match ? match.totalMins : null;
}

export function resolveVoicePointMs(token, nowMs = Date.now(), options = {}) {
  const invalidMessage = options.invalidMessage || '기록 시각을 이해하지 못했어요.';
  if (!token || !Number.isFinite(token.hour) || !Number.isFinite(token.minute)) {
    return { ok: false, reason: 'invalid_range', message: invalidMessage };
  }
  if (token.hour < 0 || token.hour > 23 || token.minute < 0 || token.minute > 59) {
    return { ok: false, reason: 'invalid_range', message: invalidMessage };
  }

  const maxPastInferMs = Number.isFinite(options.maxPastInferMs)
    ? options.maxPastInferMs
    : DEFAULT_MAX_PAST_INFER_MS;

  const nowDate = new Date(nowMs);
  const explicitH24 = toExplicitHour24(token);

  if (explicitH24 !== null) {
    const todayCand = makeDayCandidate(nowDate, explicitH24, token.minute, 0);
    const yesterdayCand = makeDayCandidate(nowDate, explicitH24, token.minute, -1);

    if (token.dayOffset === 'yesterday') {
      if (nowMs - yesterdayCand > MAX_EXPLICIT_YESTERDAY_MS) {
        return { ok: false, reason: 'future_time', message: '너무 오래된 시각이라 기록하지 않았어요.' };
      }
      return { ok: true, ms: yesterdayCand };
    }

    if (token.dayOffset === 'today') {
      if (todayCand > nowMs + FUTURE_GRACE_MS) {
        return { ok: false, reason: 'future_time', message: '아직 지나지 않은 미래 시각은 기록할 수 없어요.' };
      }
      return { ok: true, ms: Math.min(todayCand, nowMs) };
    }

    if (todayCand <= nowMs + FUTURE_GRACE_MS) {
      return { ok: true, ms: Math.min(todayCand, nowMs) };
    }
    if (nowMs - yesterdayCand < maxPastInferMs) {
      return { ok: true, ms: yesterdayCand };
    }
    return { ok: false, reason: 'future_time', message: '아직 지나지 않은 미래 시각은 기록할 수 없어요.' };
  }

  // 오전/오후 생략 (1~12시)
  const hAM = token.hour % 12;
  const hPM = hAM + 12;

  if (token.dayOffset === 'yesterday') {
    const cands = [
      makeDayCandidate(nowDate, hAM, token.minute, -1),
      makeDayCandidate(nowDate, hPM, token.minute, -1)
    ].filter(ms => ms <= nowMs + FUTURE_GRACE_MS);
    if (cands.length === 0) {
      return { ok: false, reason: 'future_time', message: '아직 지나지 않은 미래 시각은 기록할 수 없어요.' };
    }
    return { ok: true, ms: Math.min(Math.max(...cands), nowMs) };
  }

  if (token.dayOffset === 'today') {
    const cands = [
      makeDayCandidate(nowDate, hAM, token.minute, 0),
      makeDayCandidate(nowDate, hPM, token.minute, 0)
    ].filter(ms => ms <= nowMs + FUTURE_GRACE_MS);
    if (cands.length === 0) {
      return { ok: false, reason: 'future_time', message: '아직 지나지 않은 미래 시각은 기록할 수 없어요.' };
    }
    return { ok: true, ms: Math.min(Math.max(...cands), nowMs) };
  }

  const todayCands = [
    makeDayCandidate(nowDate, hAM, token.minute, 0),
    makeDayCandidate(nowDate, hPM, token.minute, 0)
  ].filter(ms => ms <= nowMs + FUTURE_GRACE_MS);

  const yesterdayCands = [
    makeDayCandidate(nowDate, hAM, token.minute, -1),
    makeDayCandidate(nowDate, hPM, token.minute, -1)
  ].filter(ms => ms <= nowMs + FUTURE_GRACE_MS && (nowMs - ms) < maxPastInferMs);

  const cands = [...todayCands, ...yesterdayCands];
  if (cands.length === 0) {
    return { ok: false, reason: 'future_time', message: '아직 지나지 않은 미래 시각은 기록할 수 없어요.' };
  }
  return { ok: true, ms: Math.min(Math.max(...cands), nowMs) };
}

export function extractVoicePointTime(rawText, nowMs = Date.now(), options = {}) {
  const norm = normalizeKoreanClockText(rawText);
  if (!norm) {
    return { hasTime: false, ok: true, ms: null, matchedText: '' };
  }

  const maxPastInferMs = Number.isFinite(options.maxPastInferMs)
    ? options.maxPastInferMs
    : DEFAULT_MAX_PAST_INFER_MS;
  const maxRelativeMs = Number.isFinite(options.maxRelativeMs)
    ? options.maxRelativeMs
    : MAX_RELATIVE_TIME_MS;

  const tokens = parseClockTokens(norm);
  if (tokens.length >= 1) {
    const token = tokens[0];
    const resolved = resolveVoicePointMs(token, nowMs, { ...options, maxPastInferMs });
    if (!resolved.ok) {
      return {
        hasTime: true,
        ok: false,
        ms: null,
        reason: resolved.reason,
        message: resolved.message,
        matchedText: token.rawText
      };
    }
    return {
      hasTime: true,
      ok: true,
      ms: resolved.ms,
      matchedText: token.rawText
    };
  }

  const relMatch = parseRelativeMinutesMatch(norm);
  if (relMatch) {
    if (relMatch.totalMins * MINUTE_MS > maxRelativeMs) {
      return {
        hasTime: true,
        ok: false,
        ms: null,
        reason: 'invalid_range',
        message: '상대 시각은 18시간 이내로 말씀해 주세요.',
        matchedText: relMatch.matchedText
      };
    }
    const resolvedMs = Math.floor((nowMs - relMatch.totalMins * MINUTE_MS) / MINUTE_MS) * MINUTE_MS;
    return {
      hasTime: true,
      ok: true,
      ms: resolvedMs,
      matchedText: relMatch.matchedText
    };
  }

  const nowMatch = norm.match(NOW_CUE_RE);
  if (nowMatch) {
    return {
      hasTime: true,
      ok: true,
      ms: nowMs,
      matchedText: nowMatch[0]
    };
  }

  return { hasTime: false, ok: true, ms: null, matchedText: '' };
}

export function stripVoiceTimeExpressions(rawText) {
  const norm = normalizeKoreanClockText(rawText);
  if (!norm) return '';

  return norm
    .replace(STRIP_CLOCK_RE, ' ')
    .replace(STRIP_RELATIVE_RE, ' ')
    .replace(STRIP_NOW_RE, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseHHMMToToken(rawTime, dayOffset = null) {
  if (typeof rawTime !== 'string') return null;
  const trimmed = rawTime.trim();
  if (!trimmed) return null;
  const m = trimmed.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const hour = parseInt(m[1], 10);
  const minute = parseInt(m[2], 10);
  if (!Number.isFinite(hour) || !Number.isFinite(minute) || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    return null;
  }
  const safeDayOffset = (dayOffset === 'today' || dayOffset === 'yesterday') ? dayOffset : null;
  return {
    hour,
    minute,
    period: '',
    dayOffset: safeDayOffset,
    isColon: true,
    isExplicit24h: true,
    rawHour: m[1],
    rawText: trimmed
  };
}

export function resolveGeminiPointMs(rawTime, nowMs = Date.now(), dayOffset = null, options = {}) {
  if (rawTime === null || rawTime === undefined || !String(rawTime).trim()) {
    return { hasTime: false, ok: true, ms: null };
  }

  const text = String(rawTime).trim();
  const safeDayOffset = (dayOffset === 'today' || dayOffset === 'yesterday') ? dayOffset : null;
  const maxPastInferMs = Number.isFinite(options.maxPastInferMs)
    ? options.maxPastInferMs
    : DEFAULT_MAX_PAST_INFER_MS;

  const hhmmToken = parseHHMMToToken(text, safeDayOffset);
  if (hhmmToken) {
    const res = resolveVoicePointMs(hhmmToken, nowMs, { ...options, maxPastInferMs });
    if (!res.ok) {
      return { hasTime: true, ok: false, ms: null, reason: res.reason, message: res.message };
    }
    return { hasTime: true, ok: true, ms: res.ms };
  }

  const norm = normalizeKoreanClockText(text);
  const tokens = parseClockTokens(norm);
  if (tokens.length >= 1) {
    const token = {
      ...tokens[0],
      dayOffset: tokens[0].dayOffset || safeDayOffset
    };
    const res = resolveVoicePointMs(token, nowMs, { ...options, maxPastInferMs });
    if (!res.ok) {
      return { hasTime: true, ok: false, ms: null, reason: res.reason, message: res.message };
    }
    return { hasTime: true, ok: true, ms: res.ms };
  }

  const extracted = extractVoicePointTime(text, nowMs, { ...options, maxPastInferMs });
  if (extracted.hasTime) {
    return extracted;
  }

  return {
    hasTime: true,
    ok: false,
    ms: null,
    reason: 'invalid_range',
    message: options.invalidMessage || '기록 시각을 이해하지 못했어요.'
  };
}
