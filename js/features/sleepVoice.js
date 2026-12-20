const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const MAX_PAST_INFER_MS = 16 * HOUR_MS;
const MAX_EXPLICIT_YESTERDAY_MS = 36 * HOUR_MS;
const MAX_SLEEP_DURATION_MS = 18 * HOUR_MS;
const FUTURE_GRACE_MS = MINUTE_MS;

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

const START_RE = /수면\s*시작|낮잠\s*(?:시작|잤|들었|자고|자러)|잠들어(?:서)?|잠들었|잠\s*들어(?:서)?|잠\s*들었|잠잤|취침|자러|(?:^|\s)(?:잠\s*)?자고|잤어|잤다|잤음|잤어요|잤습니다|재웠|(?:^|\s)(?:잠\s*)?자서/;
const END_RE = /수면\s*(?:끝|종료)|낮잠\s*(?:끝|종료)|일어났|일어나|깼어|깼다|깼어요|기상/;
const TOGGLE_RE = /^(?:지호\s*)?(?:수면|낮잠)$/;
const RANGE_CUE_RE = /(?:부터\s*.*?까지|에서\s*.*?까지|\d{1,2}\s*(?:시(?:\s*(?:반|\d{1,2}\s*분))?|:\s*\d{2})\s*[~～-]\s*\d{1,2}\s*(?:시|:\s*\d{2}))/;
const RANGE_SLEEP_CONTEXT_RE = /잤|낮잠\s*(?:잤|들었|시간|수면)|수면|잠들|잠잤|취침|재웠|일어났|깼|잠\b/;
const NOW_CUE_RE = /(?:방금(?:\s*전)?|지금(?:\s*막)?|막)(?=\s|$|에)/;

const CLOCK_TOKEN_RE = /(?:(어제|전날|오늘)\s*)?(?:(오전|오후|어후|아침|새벽|낮|점심|저녁|밤)\s*)?(?:(\d{1,2})\s*:\s*(\d{2})|(\d{1,2})\s*시(?!간)(?:\s*(반|\d{1,2}\s*분))?)/g;
const RELATIVE_TIME_RE = /(?:(\d+)\s*시간)?\s*(?:(\d+)\s*분|(반))?\s*전(?:에|쯤)?/;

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

function makeDayCandidate(baseDate, hour24, minute, dayDelta = 0) {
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

function isExplicit24HourToken(token) {
  if (!token) return false;
  if (token.isExplicit24h) return true;
  if (token.hour >= 13 || token.hour === 0) return true;
  if (token.isColon && !token.period && token.rawHour && token.rawHour.length === 2 && token.rawHour.startsWith('0')) {
    return true;
  }
  return false;
}

function toExplicitHour24(token) {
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

function parseClockTokens(normalizedText) {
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
      rawLength: m[0].length
    });
  }
  return tokens;
}

function parseRelativeMinutes(normalizedText) {
  const m = normalizedText.match(RELATIVE_TIME_RE);
  if (!m) return null;
  if (!m[1] && !m[2] && !m[3]) return null;
  const hours = m[1] ? parseInt(m[1], 10) : 0;
  const mins = m[3] ? 30 : (m[2] ? parseInt(m[2], 10) : 0);
  if (!Number.isFinite(hours) || !Number.isFinite(mins)) return null;
  const totalMins = hours * 60 + mins;
  if (totalMins <= 0) return null;
  return totalMins;
}

export function resolveSleepPointMs(token, nowMs = Date.now()) {
  if (!token || !Number.isFinite(token.hour) || !Number.isFinite(token.minute)) {
    return { ok: false, reason: 'invalid_range', message: '수면 시각을 이해하지 못했어요.' };
  }
  if (token.hour < 0 || token.hour > 23 || token.minute < 0 || token.minute > 59) {
    return { ok: false, reason: 'invalid_range', message: '수면 시각을 이해하지 못했어요.' };
  }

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
    if (nowMs - yesterdayCand < MAX_PAST_INFER_MS) {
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

  const cands = [
    makeDayCandidate(nowDate, hAM, token.minute, 0),
    makeDayCandidate(nowDate, hPM, token.minute, 0),
    makeDayCandidate(nowDate, hAM, token.minute, -1),
    makeDayCandidate(nowDate, hPM, token.minute, -1)
  ].filter(ms => ms <= nowMs + FUTURE_GRACE_MS);

  if (cands.length === 0) {
    return { ok: false, reason: 'future_time', message: '아직 지나지 않은 미래 시각은 기록할 수 없어요.' };
  }
  return { ok: true, ms: Math.min(Math.max(...cands), nowMs) };
}

function buildStartCandidates(startToken, nowDate) {
  const explicitH24 = toExplicitHour24(startToken);
  if (explicitH24 !== null) {
    if (startToken.dayOffset === 'yesterday') {
      return [makeDayCandidate(nowDate, explicitH24, startToken.minute, -1)];
    }
    if (startToken.dayOffset === 'today') {
      return [makeDayCandidate(nowDate, explicitH24, startToken.minute, 0)];
    }
    return [
      makeDayCandidate(nowDate, explicitH24, startToken.minute, 0),
      makeDayCandidate(nowDate, explicitH24, startToken.minute, -1),
      makeDayCandidate(nowDate, explicitH24, startToken.minute, -2)
    ];
  }

  const hAM = startToken.hour % 12;
  const hPM = hAM + 12;
  if (startToken.dayOffset === 'yesterday') {
    return [
      makeDayCandidate(nowDate, hAM, startToken.minute, -1),
      makeDayCandidate(nowDate, hPM, startToken.minute, -1)
    ];
  }
  if (startToken.dayOffset === 'today') {
    return [
      makeDayCandidate(nowDate, hAM, startToken.minute, 0),
      makeDayCandidate(nowDate, hPM, startToken.minute, 0)
    ];
  }
  return [
    makeDayCandidate(nowDate, hAM, startToken.minute, 0),
    makeDayCandidate(nowDate, hPM, startToken.minute, 0),
    makeDayCandidate(nowDate, hAM, startToken.minute, -1),
    makeDayCandidate(nowDate, hPM, startToken.minute, -1),
    makeDayCandidate(nowDate, hAM, startToken.minute, -2),
    makeDayCandidate(nowDate, hPM, startToken.minute, -2)
  ];
}

export function resolveSleepRangeMs(startToken, endToken, nowMs = Date.now()) {
  if (!startToken || !endToken) {
    return { ok: false, reason: 'invalid_range', message: '수면 시작과 끝 시각을 확인해 주세요.' };
  }

  const startMins12 = startToken.hour * 60 + startToken.minute;
  const endMins12 = endToken.hour * 60 + endToken.minute;
  const inheritPeriod =
    Boolean(startToken.period) &&
    !endToken.period &&
    !isExplicit24HourToken(endToken) &&
    startMins12 < endMins12;
  const startH24 = toExplicitHour24(startToken);
  const endH24 = toExplicitHour24(inheritPeriod ? { ...endToken, period: startToken.period } : endToken);
  const isSameDayOrder = (startH24 !== null && endH24 !== null)
    ? (startH24 * 60 + startToken.minute) < (endH24 * 60 + endToken.minute)
    : startMins12 < endMins12;
  const inheritYesterday =
    startToken.dayOffset === 'yesterday' &&
    !endToken.dayOffset &&
    isSameDayOrder;

  let endResolved = null;
  if (inheritPeriod || inheritYesterday) {
    const inheritedEnd = {
      ...endToken,
      period: inheritPeriod ? startToken.period : endToken.period,
      dayOffset: inheritYesterday ? 'yesterday' : endToken.dayOffset
    };
    const candidateRes = resolveSleepPointMs(inheritedEnd, nowMs);
    if (candidateRes.ok) {
      endResolved = candidateRes;
    }
  }
  if (!endResolved && inheritYesterday && !inheritPeriod) {
    const fallbackEnd = resolveSleepPointMs(endToken, nowMs);
    if (fallbackEnd.ok) endResolved = fallbackEnd;
  } else if (!endResolved && inheritPeriod) {
    const fallbackEndToken = inheritYesterday
      ? { ...endToken, dayOffset: 'yesterday' }
      : endToken;
    const candidateRes = resolveSleepPointMs(fallbackEndToken, nowMs);
    if (candidateRes.ok) endResolved = candidateRes;
  }
  if (!endResolved) {
    endResolved = resolveSleepPointMs(endToken, nowMs);
  }
  if (!endResolved.ok) {
    return endResolved;
  }

  const endMs = endResolved.ms;
  const nowDate = new Date(nowMs);
  const startCandidates = buildStartCandidates(startToken, nowDate).filter(ms => ms < endMs);
  if (startCandidates.length === 0) {
    return { ok: false, reason: 'invalid_range', message: '수면 시작 시각이 기상 시각보다 늦어요.' };
  }

  const startMs = Math.max(...startCandidates);
  const durationMs = endMs - startMs;
  if (durationMs < MINUTE_MS || durationMs > MAX_SLEEP_DURATION_MS) {
    return { ok: false, reason: 'invalid_range', message: '수면 시간은 1분 이상 18시간 이내로 말씀해 주세요.' };
  }

  return { ok: true, startMs, endMs };
}

export function parseSleepVoiceCommand(rawText, nowMs = Date.now()) {
  const norm = normalizeKoreanClockText(rawText);
  if (!norm) return null;

  const hasStart = START_RE.test(norm);
  const hasEnd = END_RE.test(norm);
  const hasToggle = TOGGLE_RE.test(norm);
  const hasRangeCue = RANGE_CUE_RE.test(norm);
  const hasRangeContext = hasRangeCue && RANGE_SLEEP_CONTEXT_RE.test(norm);

  if (!hasStart && !hasEnd && !hasToggle && !hasRangeContext) {
    return null;
  }

  if (hasToggle && !hasStart && !hasEnd) {
    return { kind: 'toggle' };
  }

  const tokens = parseClockTokens(norm);
  const relMins = parseRelativeMinutes(norm);
  const hasNowCue = NOW_CUE_RE.test(norm);

  // 1. 구간 발화 ("2시부터 4시까지 잤어", "밤 10시에 자서 아침 7시에 일어났어")
  if (tokens.length >= 2 && (hasRangeCue || (hasStart && hasEnd))) {
    const res = resolveSleepRangeMs(tokens[0], tokens[1], nowMs);
    if (!res.ok) {
      return { kind: 'error', reason: res.reason, message: res.message };
    }
    return { kind: 'range', startMs: res.startMs, endMs: res.endMs };
  }

  // 1-1. 시작 시각 + "방금 일어났어" 혼합 구간 발화
  if (tokens.length === 1 && hasStart && hasEnd && hasNowCue) {
    const endMs = nowMs;
    const startCandidates = buildStartCandidates(tokens[0], new Date(nowMs)).filter(ms => ms < endMs);
    if (startCandidates.length === 0) {
      return { kind: 'error', reason: 'invalid_range', message: '수면 시작 시각이 기상 시각보다 늦어요.' };
    }
    const startMs = Math.max(...startCandidates);
    const durationMs = endMs - startMs;
    if (durationMs < MINUTE_MS || durationMs > MAX_SLEEP_DURATION_MS) {
      return { kind: 'error', reason: 'invalid_range', message: '수면 시간은 1분 이상 18시간 이내로 말씀해 주세요.' };
    }
    return { kind: 'range', startMs, endMs };
  }

  // 1-2. 상대 시각 + "방금 일어났어" 혼합 구간 발화 ("30분 전에 자서 방금 일어났어")
  if (tokens.length === 0 && relMins !== null && hasStart && hasEnd && hasNowCue) {
    if (relMins * MINUTE_MS > MAX_SLEEP_DURATION_MS) {
      return { kind: 'error', reason: 'invalid_range', message: '수면 시간은 1분 이상 18시간 이내로 말씀해 주세요.' };
    }
    const endMs = nowMs;
    const startMs = Math.floor((nowMs - relMins * MINUTE_MS) / MINUTE_MS) * MINUTE_MS;
    const durationMs = endMs - startMs;
    if (durationMs < MINUTE_MS || durationMs > MAX_SLEEP_DURATION_MS) {
      return { kind: 'error', reason: 'invalid_range', message: '수면 시간은 1분 이상 18시간 이내로 말씀해 주세요.' };
    }
    return { kind: 'range', startMs, endMs };
  }

  // 2. 종료 발화 (우선순위: 시작+종료 동시 출현이 아니고 종료 키워드가 있을 때)
  if (hasEnd && !hasStart) {
    if (tokens.length >= 1) {
      const res = resolveSleepPointMs(tokens[0], nowMs);
      if (!res.ok) return { kind: 'error', reason: res.reason, message: res.message };
      return { kind: 'end', endMs: res.ms, hasExplicitTime: true };
    }
    if (relMins !== null) {
      if (relMins * MINUTE_MS > MAX_SLEEP_DURATION_MS) {
        return { kind: 'error', reason: 'invalid_range', message: '상대 시각은 18시간 이내로 말씀해 주세요.' };
      }
      const endMs = Math.floor((nowMs - relMins * MINUTE_MS) / MINUTE_MS) * MINUTE_MS;
      return { kind: 'end', endMs, hasExplicitTime: true };
    }
    if (hasNowCue) {
      return { kind: 'end', endMs: nowMs, hasExplicitTime: true };
    }
    return { kind: 'end', endMs: null, hasExplicitTime: false };
  }

  // 3. 시작 발화
  if (hasStart) {
    if (tokens.length >= 1) {
      const res = resolveSleepPointMs(tokens[0], nowMs);
      if (!res.ok) return { kind: 'error', reason: res.reason, message: res.message };
      return { kind: 'start', startMs: res.ms, hasExplicitTime: true };
    }
    if (relMins !== null) {
      if (relMins * MINUTE_MS > MAX_SLEEP_DURATION_MS) {
        return { kind: 'error', reason: 'invalid_range', message: '상대 시각은 18시간 이내로 말씀해 주세요.' };
      }
      const startMs = Math.floor((nowMs - relMins * MINUTE_MS) / MINUTE_MS) * MINUTE_MS;
      return { kind: 'start', startMs, hasExplicitTime: true };
    }
    if (hasNowCue) {
      return { kind: 'start', startMs: nowMs, hasExplicitTime: true };
    }
    return { kind: 'start', startMs: null, hasExplicitTime: false };
  }

  return null;
}

function parseHHMMToToken(rawTime) {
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
  return {
    hour,
    minute,
    period: '',
    dayOffset: null,
    isColon: true,
    isExplicit24h: true,
    rawHour: m[1]
  };
}

export function resolveGeminiSleepAction(act, nowMs = Date.now()) {
  if (!act || act.type !== 'sleep') return null;
  const action = act.action;

  if (action === 'toggle') {
    return { kind: 'toggle' };
  }

  if (action === 'range') {
    const startToken = parseHHMMToToken(act.time);
    const endToken = parseHHMMToToken(act.endTime);
    if (!startToken || !endToken) {
      return { kind: 'error', reason: 'invalid_range', message: '수면 구간 시각을 확인해 주세요.' };
    }
    const res = resolveSleepRangeMs(startToken, endToken, nowMs);
    if (!res.ok) {
      return { kind: 'error', reason: res.reason, message: res.message };
    }
    return { kind: 'range', startMs: res.startMs, endMs: res.endMs };
  }

  if (action === 'start') {
    if (!act.time || !String(act.time).trim()) {
      return { kind: 'start', startMs: null, hasExplicitTime: false };
    }
    const startToken = parseHHMMToToken(act.time);
    if (!startToken) {
      return { kind: 'error', reason: 'invalid_range', message: '수면 시작 시각을 이해하지 못했어요.' };
    }
    const res = resolveSleepPointMs(startToken, nowMs);
    if (!res.ok) {
      return { kind: 'error', reason: res.reason, message: res.message };
    }
    return { kind: 'start', startMs: res.ms, hasExplicitTime: true };
  }

  if (action === 'end') {
    if (!act.time || !String(act.time).trim()) {
      return { kind: 'end', endMs: null, hasExplicitTime: false };
    }
    const endToken = parseHHMMToToken(act.time);
    if (!endToken) {
      return { kind: 'error', reason: 'invalid_range', message: '기상 시각을 이해하지 못했어요.' };
    }
    const res = resolveSleepPointMs(endToken, nowMs);
    if (!res.ok) {
      return { kind: 'error', reason: res.reason, message: res.message };
    }
    return { kind: 'end', endMs: res.ms, hasExplicitTime: true };
  }

  return null;
}
