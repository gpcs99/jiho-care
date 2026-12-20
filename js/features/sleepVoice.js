import {
  HOUR_MS,
  MINUTE_MS,
  NOW_CUE_RE,
  SLEEP_MAX_PAST_INFER_MS,
  isExplicit24HourToken,
  makeDayCandidate,
  normalizeKoreanClockText,
  parseClockTokens,
  parseHHMMToToken,
  parseRelativeMinutes,
  resolveVoicePointMs,
  toExplicitHour24
} from './voiceTime.js';

export { normalizeKoreanClockText };

const MAX_SLEEP_DURATION_MS = 18 * HOUR_MS;

const START_RE = /수면\s*시작|낮잠\s*(?:시작|잤|들었|자고|자러)|잠들어(?:서)?|잠들었|잠\s*들어(?:서)?|잠\s*들었|잠잤|취침|자러|(?:^|\s)(?:잠\s*)?자고|잤어|잤다|잤음|잤어요|잤습니다|재웠|(?:^|\s)(?:잠\s*)?자서/;
const END_RE = /수면\s*(?:끝|종료)|낮잠\s*(?:끝|종료)|일어났|일어나|깼어|깼다|깼어요|기상/;
const TOGGLE_RE = /^(?:지호\s*)?(?:수면|낮잠)$/;
const RANGE_CUE_RE = /(?:부터\s*.*?까지|에서\s*.*?까지|\d{1,2}\s*(?:시(?:\s*(?:반|\d{1,2}\s*분))?|:\s*\d{2})\s*[~～-]\s*\d{1,2}\s*(?:시|:\s*\d{2}))/;
const RANGE_SLEEP_CONTEXT_RE = /잤|낮잠\s*(?:잤|들었|시간|수면)|수면|잠들|잠잤|취침|재웠|일어났|깼|잠\b/;

export function resolveSleepPointMs(token, nowMs = Date.now()) {
  return resolveVoicePointMs(token, nowMs, {
    maxPastInferMs: SLEEP_MAX_PAST_INFER_MS,
    invalidMessage: '수면 시각을 이해하지 못했어요.'
  });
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

export function resolveGeminiSleepAction(act, nowMs = Date.now()) {
  if (!act || act.type !== 'sleep') return null;
  const action = act.action;
  const safeDayOffset = (act.dateOffset === 'today' || act.dateOffset === 'yesterday') ? act.dateOffset : null;

  if (action === 'toggle') {
    return { kind: 'toggle' };
  }

  if (action === 'range') {
    const startToken = parseHHMMToToken(act.time, safeDayOffset);
    const endToken = parseHHMMToToken(act.endTime, null);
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
    const startToken = parseHHMMToToken(act.time, safeDayOffset);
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
    const endToken = parseHHMMToToken(act.time, safeDayOffset);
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
