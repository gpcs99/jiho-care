import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDateKey,
  compareDateTimeLogsDesc,
  formatDateTimeLabel,
  formatTimeFromDate,
  parseTimeToMinutes
} from '../js/utils.js';
import {
  extractVoicePointTime,
  normalizeKoreanClockText,
  resolveGeminiPointMs,
  stripVoiceTimeExpressions
} from '../js/features/voiceTime.js';

function localMs(y, m, d, h, min, sec = 0) {
  return new Date(y, m - 1, d, h, min, sec, 0).getTime();
}

test('extractVoicePointTime infers nearest past time without AM/PM', () => {
  // 오후 7:49에 "지호 7시에 대변 봤어" -> 오후 7:00
  const eveningRes = extractVoicePointTime('지호 7시에 대변 봤어', localMs(2026, 12, 20, 19, 49));
  assert.equal(eveningRes.hasTime, true);
  assert.equal(eveningRes.ok, true);
  assert.equal(eveningRes.ms, localMs(2026, 12, 20, 19, 0));
  assert.equal(formatTimeFromDate(new Date(eveningRes.ms)), '오후 7:00');
  assert.equal(buildDateKey(new Date(eveningRes.ms)), '2026-12-20');

  // 오후 3:21에 "시호 11시에 대변 봤어" -> 오전 11:00
  const afternoonRes = extractVoicePointTime('시호 11시에 대변 봤어', localMs(2026, 12, 20, 15, 21));
  assert.equal(afternoonRes.hasTime, true);
  assert.equal(afternoonRes.ok, true);
  assert.equal(afternoonRes.ms, localMs(2026, 12, 20, 11, 0));
  assert.equal(formatTimeFromDate(new Date(afternoonRes.ms)), '오전 11:00');

  // 명시적 오전: 오후 7:49에 "아침 7시에 대변 봤어" -> 오전 7:00
  const explicitAm = extractVoicePointTime('아침 7시에 대변 봤어', localMs(2026, 12, 20, 19, 49));
  assert.equal(explicitAm.ok, true);
  assert.equal(explicitAm.ms, localMs(2026, 12, 20, 7, 0));
  assert.equal(formatTimeFromDate(new Date(explicitAm.ms)), '오전 7:00');
});

test('extractVoicePointTime handles native Korean hours, relative times, and yesterday', () => {
  const nativeHalf = extractVoicePointTime('일곱 시 반에 묽은변 봤어', localMs(2026, 12, 20, 19, 49));
  assert.equal(nativeHalf.ok, true);
  assert.equal(nativeHalf.ms, localMs(2026, 12, 20, 19, 30));

  const rel30 = extractVoicePointTime('30분 전에 대변 봤어', localMs(2026, 12, 20, 19, 49));
  assert.equal(rel30.ok, true);
  assert.equal(rel30.ms, localMs(2026, 12, 20, 19, 19));

  const relHourHalf = extractVoicePointTime('한 시간 반 전에 우유 먹었어', localMs(2026, 12, 20, 19, 49));
  assert.equal(relHourHalf.ok, true);
  assert.equal(relHourHalf.ms, localMs(2026, 12, 20, 18, 19));

  const yesterdayNight = extractVoicePointTime('어제 밤 10시에 대변 봤어', localMs(2026, 12, 20, 8, 30));
  assert.equal(yesterdayNight.ok, true);
  assert.equal(yesterdayNight.ms, localMs(2026, 12, 19, 22, 0));
  assert.equal(buildDateKey(new Date(yesterdayNight.ms)), '2026-12-19');
  assert.equal(formatTimeFromDate(new Date(yesterdayNight.ms)), '오후 10:00');
});

test('extractVoicePointTime enforces 8-hour maxPastInferMs for general records and blocks future times', () => {
  // 오전 10:00에 "오후 7시에 밥 먹었어" -> 전날 19:00은 15시간 전(>8시간)이므로 미래 시각 차단
  const morningFuture = extractVoicePointTime('오후 7시에 밥 먹었어', localMs(2026, 12, 20, 10, 0));
  assert.equal(morningFuture.hasTime, true);
  assert.equal(morningFuture.ok, false);
  assert.equal(morningFuture.reason, 'future_time');

  // 오후 2:00에 "저녁 7시에 대변 봤어" -> 미래 시각 차단
  const afternoonFuture = extractVoicePointTime('저녁 7시에 대변 봤어', localMs(2026, 12, 20, 14, 0));
  assert.equal(afternoonFuture.hasTime, true);
  assert.equal(afternoonFuture.ok, false);
  assert.equal(afternoonFuture.reason, 'future_time');

  // 새벽 1:30에 "밤 11시에 대변 봤어" -> 전날 23:00은 2.5시간 전(<8시간)이므로 정상 허용
  const afterMidnight = extractVoicePointTime('밤 11시에 대변 봤어', localMs(2026, 12, 20, 1, 30));
  assert.equal(afterMidnight.ok, true);
  assert.equal(afterMidnight.ms, localMs(2026, 12, 19, 23, 0));

  // 어제를 명시한 경우 오전 10:00에도 어제 오후 7시 정상 허용 (최대 36시간)
  const explicitYesterday = extractVoicePointTime('어제 오후 7시에 밥 먹었어', localMs(2026, 12, 20, 10, 0));
  assert.equal(explicitYesterday.ok, true);
  assert.equal(explicitYesterday.ms, localMs(2026, 12, 19, 19, 0));
});

test('extractVoicePointTime does not misparse temperature or volume numbers as clock times', () => {
  const tempOnly = extractVoicePointTime('지호 체온 38.2도야', localMs(2026, 12, 20, 19, 49));
  assert.equal(tempOnly.hasTime, false);
  assert.equal(tempOnly.ok, true);
  assert.equal(tempOnly.ms, null);

  const milkOnly = extractVoicePointTime('우유 150ml 먹었어', localMs(2026, 12, 20, 19, 49));
  assert.equal(milkOnly.hasTime, false);
  assert.equal(milkOnly.ok, true);

  const doseOnly = extractVoicePointTime('타이레놀 5미리 먹었어', localMs(2026, 12, 20, 19, 49));
  assert.equal(doseOnly.hasTime, false);
  assert.equal(doseOnly.ok, true);
});

test('stripVoiceTimeExpressions cleans clock, native hour, relative, and now cues', () => {
  assert.equal(stripVoiceTimeExpressions('오후 2시에 마트 외출했어'), '마트 외출했어');
  assert.equal(stripVoiceTimeExpressions('두 시에 마트 외출했어'), '마트 외출했어');
  assert.equal(stripVoiceTimeExpressions('30분 전에 공원 외출'), '공원 외출');
  assert.equal(stripVoiceTimeExpressions('2시에 외출했어'), '외출했어');
  assert.equal(stripVoiceTimeExpressions('방금 마트 외출했어'), '마트 외출했어');
  assert.equal(normalizeKoreanClockText('어제저녁 7시에 밥 먹었어'), '어제 저녁 7시에 밥 먹었어');
});

test('resolveGeminiPointMs handles HH:MM, dateOffset, empty, and future-time guard', () => {
  const empty = resolveGeminiPointMs('', localMs(2026, 12, 20, 19, 49));
  assert.deepEqual(empty, { hasTime: false, ok: true, ms: null });

  const hhmm = resolveGeminiPointMs('19:00', localMs(2026, 12, 20, 19, 49));
  assert.equal(hhmm.hasTime, true);
  assert.equal(hhmm.ok, true);
  assert.equal(hhmm.ms, localMs(2026, 12, 20, 19, 0));

  const yest = resolveGeminiPointMs('19:00', localMs(2026, 12, 20, 10, 0), 'yesterday');
  assert.equal(yest.ok, true);
  assert.equal(yest.ms, localMs(2026, 12, 19, 19, 0));

  const blocked = resolveGeminiPointMs('19:00', localMs(2026, 12, 20, 10, 0), null);
  assert.equal(blocked.hasTime, true);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, 'future_time');
});

test('utils parseTimeToMinutes, compareDateTimeLogsDesc, and formatDateTimeLabel work consistently', () => {
  assert.equal(parseTimeToMinutes('오전 12:00'), 0);
  assert.equal(parseTimeToMinutes('오전 9:15'), 9 * 60 + 15);
  assert.equal(parseTimeToMinutes('오후 12:30'), 12 * 60 + 30);
  assert.equal(parseTimeToMinutes('오후 7:00'), 19 * 60);
  assert.equal(parseTimeToMinutes('09:05'), 9 * 60 + 5);
  assert.equal(parseTimeToMinutes('invalid'), -1);

  const meals = [
    { id: 1, dateKey: '2026-12-19', timeStr: '오후 7:00' },
    { id: 2, dateKey: '2026-12-20', timeStr: '오전 8:30' },
    { id: 3, dateKey: '2026-12-20', timeStr: '오후 1:00' }
  ];
  const sorted = [...meals].sort((a, b) => compareDateTimeLogsDesc(a, b, 'timeStr'));
  assert.deepEqual(sorted.map(m => m.id), [3, 2, 1]);

  assert.equal(formatDateTimeLabel('2026-12-20', '오후 7:00', '2026-12-20'), '오후 7:00');
  assert.equal(formatDateTimeLabel('2026-12-19', '오후 7:00', '2026-12-20'), '12/19 오후 7:00');
});
