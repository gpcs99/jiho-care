import { compareDateTimeLogsDesc, getTodayKey, parseTimeToMinutes } from '../../utils.js';
import { stripVoiceTimeExpressions } from '../voice/timeParser.js';

export function sortActionLogsDesc(logs) {
  const list = Array.isArray(logs) ? [...logs] : [];
  return list.sort((a, b) => compareDateTimeLogsDesc(a, b, 'time'));
}

export function computeStatusFromLogs(logs, todayKey = getTodayKey()) {
  const sorted = sortActionLogsDesc(logs);
  const todayLogs = sorted.filter(l => l.dateKey === todayKey);

  if (todayLogs.length === 0) {
    return {
      currentStatus: '아직 오늘 기록이 없어요',
      currentStatusSub: '아래 버튼을 누르면 가족 모두에게 바로 표시됩니다.',
      isAtDaycare: false,
      isOuting: false,
      outingMemo: ''
    };
  }

  const latest = todayLogs[0];
  const latestDaycare = todayLogs.find(l => /등원|하원/.test(l.text || ''));
  const isAtDaycare = latestDaycare ? /등원/.test(latestDaycare.text) : false;

  const latestOuting = todayLogs.find(l => /외출|집 도착/.test(l.text || ''));
  let isOuting = false;
  let outingMemo = '';
  if (latestOuting && /외출 중/.test(latestOuting.text)) {
    isOuting = true;
    const m = latestOuting.text.match(/\(([^)]+)\)/);
    outingMemo = m ? m[1] : '';
  }

  return {
    currentStatus: latest.text,
    currentStatusSub: `${latest.time} · ${latest.who}님이 확인함`,
    isAtDaycare,
    isOuting,
    outingMemo
  };
}

export function extractOutingMemo(text) {
  let cleaned = stripVoiceTimeExpressions(text)
    .replace(/^(지호랑|지호와|지호)\s*/g, '')
    .replace(/(외출했어|외출중|외출 중|외출해요|외출|갑니다|가는\s*중|갔어|다녀올게|나갔어).*$/g, '')
    .trim();
  cleaned = cleaned.replace(/(으?로|에|에서)$/, '').trim();
  return cleaned;
}

export function hasDuplicateActionLog(logs, { dateKey, text, time }) {
  return (logs || []).some(
    l => l && l.dateKey === dateKey && l.text === text && l.time === time
  );
}

export function findPriorOutingMemoForDate(logs, dateKey, beforeTimeStr) {
  if (!dateKey) return '';
  const beforeMin = parseTimeToMinutes(beforeTimeStr);
  const sameDayOutingLogs = sortActionLogsDesc(logs).filter(
    l => l && l.dateKey === dateKey && /외출|집 도착/.test(l.text || '')
  );

  const prior = sameDayOutingLogs.find((l) => {
    if (beforeMin < 0) return true;
    const logMin = parseTimeToMinutes(l.time);
    return logMin < 0 || logMin <= beforeMin;
  });

  if (!prior || !/외출 중/.test(prior.text || '')) return '';
  const m = prior.text.match(/\(([^)]+)\)/);
  return m ? m[1] : '';
}
