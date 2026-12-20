import assert from 'node:assert/strict';
import test from 'node:test';
import {
  normalizeKoreanClockText,
  parseSleepVoiceCommand,
  resolveGeminiSleepAction
} from '../js/features/sleepVoice.js';

function localMs(y, m, d, h, min, sec = 0) {
  return new Date(y, m - 1, d, h, min, sec, 0).getTime();
}

test('normalizeKoreanClockText handles native hours, midnight/noon, relative durations, and yesterday aliases', () => {
  assert.equal(normalizeKoreanClockText('아홉 시 반에 잤어'), '9시 반에 잤어');
  assert.equal(normalizeKoreanClockText('열한 시에 잤어'), '11시에 잤어');
  assert.equal(normalizeKoreanClockText('열두 시에 일어났어'), '12시에 일어났어');
  assert.equal(normalizeKoreanClockText('한 시간 전에 잠들었어'), '1시간 전에 잠들었어');
  assert.equal(normalizeKoreanClockText('한 시간 반 전에 잤어'), '1시간 30분 전에 잤어');
  assert.equal(normalizeKoreanClockText('반 시간 전에 잤어'), '30분 전에 잤어');
  assert.equal(normalizeKoreanClockText('자정에 잤어'), '밤 12시에 잤어');
  assert.equal(normalizeKoreanClockText('정오에 낮잠 잤어'), '낮 12시에 낮잠 잤어');
  assert.equal(normalizeKoreanClockText('어젯밤 10시에 잤어'), '어제 밤 10시에 잤어');
});

test('start time inference without AM/PM picks nearest past candidate', () => {
  const resNight = parseSleepVoiceCommand('9시에 잤어', localMs(2026, 12, 20, 21, 30));
  assert.deepEqual(resNight, {
    kind: 'start',
    startMs: localMs(2026, 12, 20, 21, 0),
    hasExplicitTime: true
  });

  const resAfternoon = parseSleepVoiceCommand('2시에 잤어', localMs(2026, 12, 20, 15, 0));
  assert.deepEqual(resAfternoon, {
    kind: 'start',
    startMs: localMs(2026, 12, 20, 14, 0),
    hasExplicitTime: true
  });

  const resExplicitPm = parseSleepVoiceCommand('오후 2시 15분에 낮잠 잤어', localMs(2026, 12, 20, 15, 0));
  assert.deepEqual(resExplicitPm, {
    kind: 'start',
    startMs: localMs(2026, 12, 20, 14, 15),
    hasExplicitTime: true
  });

  const resMorning = parseSleepVoiceCommand('9시에 잤어', localMs(2026, 12, 20, 9, 30));
  assert.deepEqual(resMorning, {
    kind: 'start',
    startMs: localMs(2026, 12, 20, 9, 0),
    hasExplicitTime: true
  });
});

test('start time crosses midnight to previous day when after midnight', () => {
  const res1 = parseSleepVoiceCommand('11시에 잤어', localMs(2026, 12, 20, 0, 30));
  assert.deepEqual(res1, {
    kind: 'start',
    startMs: localMs(2026, 12, 19, 23, 0),
    hasExplicitTime: true
  });

  const res2 = parseSleepVoiceCommand('밤 11시 반에 잠들었어', localMs(2026, 12, 20, 0, 30));
  assert.deepEqual(res2, {
    kind: 'start',
    startMs: localMs(2026, 12, 19, 23, 30),
    hasExplicitTime: true
  });

  const res3 = parseSleepVoiceCommand('밤 10시에 잤어', localMs(2026, 12, 20, 8, 0));
  assert.deepEqual(res3, {
    kind: 'start',
    startMs: localMs(2026, 12, 19, 22, 0),
    hasExplicitTime: true
  });
});

test('24-hour, native Korean hours, midnight/noon, and colon times', () => {
  const res24 = parseSleepVoiceCommand('21시에 잠들었어', localMs(2026, 12, 20, 22, 0));
  assert.deepEqual(res24, {
    kind: 'start',
    startMs: localMs(2026, 12, 20, 21, 0),
    hasExplicitTime: true
  });

  const resNative = parseSleepVoiceCommand('아홉 시 반에 잤어', localMs(2026, 12, 20, 22, 0));
  assert.deepEqual(resNative, {
    kind: 'start',
    startMs: localMs(2026, 12, 20, 21, 30),
    hasExplicitTime: true
  });

  const resMidnight = parseSleepVoiceCommand('자정에 잤어', localMs(2026, 12, 20, 2, 0));
  assert.deepEqual(resMidnight, {
    kind: 'start',
    startMs: localMs(2026, 12, 20, 0, 0),
    hasExplicitTime: true
  });

  const resNoon = parseSleepVoiceCommand('정오에 낮잠 잤어', localMs(2026, 12, 20, 14, 0));
  assert.deepEqual(resNoon, {
    kind: 'start',
    startMs: localMs(2026, 12, 20, 12, 0),
    hasExplicitTime: true
  });

  const resColon = parseSleepVoiceCommand('21:30에 잠들었어', localMs(2026, 12, 20, 22, 0));
  assert.deepEqual(resColon, {
    kind: 'start',
    startMs: localMs(2026, 12, 20, 21, 30),
    hasExplicitTime: true
  });
});

test('relative times and everyday expressions (방금 잤어, 방금 일어났어, 어제 밤 10시에 잤어)', () => {
  const now2130 = localMs(2026, 12, 20, 21, 30, 40);

  const res30m = parseSleepVoiceCommand('30분 전에 잤어', now2130);
  assert.deepEqual(res30m, {
    kind: 'start',
    startMs: localMs(2026, 12, 20, 21, 0),
    hasExplicitTime: true
  });

  const res1h = parseSleepVoiceCommand('한 시간 전에 잠들었어', now2130);
  assert.deepEqual(res1h, {
    kind: 'start',
    startMs: localMs(2026, 12, 20, 20, 30),
    hasExplicitTime: true
  });

  const res2hHalf = parseSleepVoiceCommand('2시간 반 전에 잤어', now2130);
  assert.deepEqual(res2hHalf, {
    kind: 'start',
    startMs: localMs(2026, 12, 20, 19, 0),
    hasExplicitTime: true
  });

  const res2hWake = parseSleepVoiceCommand('두 시간 전에 일어났어', now2130);
  assert.deepEqual(res2hWake, {
    kind: 'end',
    endMs: localMs(2026, 12, 20, 19, 30),
    hasExplicitTime: true
  });

  const resJustSlept = parseSleepVoiceCommand('방금 잤어', now2130);
  assert.deepEqual(resJustSlept, {
    kind: 'start',
    startMs: now2130,
    hasExplicitTime: true
  });

  const resJustWoke = parseSleepVoiceCommand('방금 일어났어', now2130);
  assert.deepEqual(resJustWoke, {
    kind: 'end',
    endMs: now2130,
    hasExplicitTime: true
  });

  const resYestMorning = parseSleepVoiceCommand('어제 밤 10시에 잤어', localMs(2026, 12, 20, 8, 30));
  assert.deepEqual(resYestMorning, {
    kind: 'start',
    startMs: localMs(2026, 12, 19, 22, 0),
    hasExplicitTime: true
  });

  const resYestLate = parseSleepVoiceCommand('어젯밤 10시에 잤어', localMs(2026, 12, 20, 23, 0));
  assert.deepEqual(resYestLate, {
    kind: 'start',
    startMs: localMs(2026, 12, 19, 22, 0),
    hasExplicitTime: true
  });
});

test('future time defense rejects clearly future utterances', () => {
  const res1 = parseSleepVoiceCommand('오후 5시에 잤어', localMs(2026, 12, 20, 15, 0));
  assert.equal(res1.kind, 'error');
  assert.equal(res1.reason, 'future_time');

  const res2 = parseSleepVoiceCommand('23시에 잤어', localMs(2026, 12, 20, 15, 0));
  assert.equal(res2.kind, 'error');
  assert.equal(res2.reason, 'future_time');
});

test('wake time utterances (explicit, period, relative)', () => {
  const now0745 = localMs(2026, 12, 20, 7, 45);
  assert.deepEqual(parseSleepVoiceCommand('7시에 일어났어', now0745), {
    kind: 'end',
    endMs: localMs(2026, 12, 20, 7, 0),
    hasExplicitTime: true
  });
  assert.deepEqual(parseSleepVoiceCommand('아침 7시 30분에 깼어', now0745), {
    kind: 'end',
    endMs: localMs(2026, 12, 20, 7, 30),
    hasExplicitTime: true
  });
  assert.deepEqual(parseSleepVoiceCommand('10분 전에 일어났어', now0745), {
    kind: 'end',
    endMs: localMs(2026, 12, 20, 7, 35),
    hasExplicitTime: true
  });
});

test('range utterances handle nap, noon crossing, overnight, and period inheritance', () => {
  assert.deepEqual(parseSleepVoiceCommand('2시부터 4시까지 잤어', localMs(2026, 12, 20, 17, 0)), {
    kind: 'range',
    startMs: localMs(2026, 12, 20, 14, 0),
    endMs: localMs(2026, 12, 20, 16, 0)
  });

  assert.deepEqual(parseSleepVoiceCommand('오후 1시 반부터 3시까지 낮잠 잤어', localMs(2026, 12, 20, 17, 0)), {
    kind: 'range',
    startMs: localMs(2026, 12, 20, 13, 30),
    endMs: localMs(2026, 12, 20, 15, 0)
  });

  assert.deepEqual(parseSleepVoiceCommand('11시부터 1시까지 잤어', localMs(2026, 12, 20, 14, 0)), {
    kind: 'range',
    startMs: localMs(2026, 12, 20, 11, 0),
    endMs: localMs(2026, 12, 20, 13, 0)
  });

  assert.deepEqual(parseSleepVoiceCommand('오전 11시부터 1시까지 잤어', localMs(2026, 12, 20, 14, 0)), {
    kind: 'range',
    startMs: localMs(2026, 12, 20, 11, 0),
    endMs: localMs(2026, 12, 20, 13, 0)
  });

  assert.deepEqual(parseSleepVoiceCommand('밤 10시에 자서 아침 7시에 일어났어', localMs(2026, 12, 20, 9, 0)), {
    kind: 'range',
    startMs: localMs(2026, 12, 19, 22, 0),
    endMs: localMs(2026, 12, 20, 7, 0)
  });

  assert.deepEqual(parseSleepVoiceCommand('오전 10시부터 11시까지 잤어', localMs(2026, 12, 20, 18, 0)), {
    kind: 'range',
    startMs: localMs(2026, 12, 20, 10, 0),
    endMs: localMs(2026, 12, 20, 11, 0)
  });

  assert.deepEqual(parseSleepVoiceCommand('9시에 자서 방금 일어났어', localMs(2026, 12, 20, 10, 30)), {
    kind: 'range',
    startMs: localMs(2026, 12, 20, 9, 0),
    endMs: localMs(2026, 12, 20, 10, 30)
  });

  assert.deepEqual(parseSleepVoiceCommand('30분 전에 자서 방금 일어났어', localMs(2026, 12, 20, 10, 30, 15)), {
    kind: 'range',
    startMs: localMs(2026, 12, 20, 10, 0),
    endMs: localMs(2026, 12, 20, 10, 30, 15)
  });

  assert.deepEqual(parseSleepVoiceCommand('1시 반에 잠들어서 3시 반에 일어났어', localMs(2026, 12, 20, 16, 0)), {
    kind: 'range',
    startMs: localMs(2026, 12, 20, 13, 30),
    endMs: localMs(2026, 12, 20, 15, 30)
  });

  assert.deepEqual(parseSleepVoiceCommand('2시에 자고 4시에 일어났어', localMs(2026, 12, 20, 17, 0)), {
    kind: 'range',
    startMs: localMs(2026, 12, 20, 14, 0),
    endMs: localMs(2026, 12, 20, 16, 0)
  });

  assert.deepEqual(parseSleepVoiceCommand('어제 오후 2시부터 4시까지 잤어', localMs(2026, 12, 20, 17, 0)), {
    kind: 'range',
    startMs: localMs(2026, 12, 19, 14, 0),
    endMs: localMs(2026, 12, 19, 16, 0)
  });

  assert.deepEqual(parseSleepVoiceCommand('어제 오후 2시부터 2시 30분까지 잤어', localMs(2026, 12, 20, 17, 0)), {
    kind: 'range',
    startMs: localMs(2026, 12, 19, 14, 0),
    endMs: localMs(2026, 12, 19, 14, 30)
  });

  assert.deepEqual(parseSleepVoiceCommand('어제 밤 8시부터 아침 9시까지 잤어', localMs(2026, 12, 20, 11, 0)), {
    kind: 'range',
    startMs: localMs(2026, 12, 19, 20, 0),
    endMs: localMs(2026, 12, 20, 9, 0)
  });

  assert.deepEqual(parseSleepVoiceCommand('어제 저녁 7시에 자서 아침 8시에 일어났어', localMs(2026, 12, 20, 11, 0)), {
    kind: 'range',
    startMs: localMs(2026, 12, 19, 19, 0),
    endMs: localMs(2026, 12, 20, 8, 0)
  });

  assert.deepEqual(parseSleepVoiceCommand('어제 밤 9시에 자서 오전 10시에 일어났어', localMs(2026, 12, 20, 11, 0)), {
    kind: 'range',
    startMs: localMs(2026, 12, 19, 21, 0),
    endMs: localMs(2026, 12, 20, 10, 0)
  });

  assert.deepEqual(parseSleepVoiceCommand('어제 밤 10시부터 아침 7시까지 잤어', localMs(2026, 12, 20, 11, 0)), {
    kind: 'range',
    startMs: localMs(2026, 12, 19, 22, 0),
    endMs: localMs(2026, 12, 20, 7, 0)
  });

  assert.deepEqual(parseSleepVoiceCommand('어제 오전 10시부터 오후 1시까지 잤어', localMs(2026, 12, 20, 11, 0)), {
    kind: 'range',
    startMs: localMs(2026, 12, 19, 10, 0),
    endMs: localMs(2026, 12, 19, 13, 0)
  });

  assert.deepEqual(parseSleepVoiceCommand('어제 자정부터 아침 7시까지 잤어', localMs(2026, 12, 20, 11, 0)), {
    kind: 'range',
    startMs: localMs(2026, 12, 19, 0, 0),
    endMs: localMs(2026, 12, 19, 7, 0)
  });

  assert.deepEqual(parseSleepVoiceCommand('2시에 잠자고 4시에 일어났어', localMs(2026, 12, 20, 17, 0)), {
    kind: 'range',
    startMs: localMs(2026, 12, 20, 14, 0),
    endMs: localMs(2026, 12, 20, 16, 0)
  });
});

test('implicit time and toggle utterances', () => {
  const now = localMs(2026, 12, 20, 12, 0);
  assert.deepEqual(parseSleepVoiceCommand('잤어', now), {
    kind: 'start',
    startMs: null,
    hasExplicitTime: false
  });
  assert.deepEqual(parseSleepVoiceCommand('수면 시작', now), {
    kind: 'start',
    startMs: null,
    hasExplicitTime: false
  });
  assert.deepEqual(parseSleepVoiceCommand('일어났어', now), {
    kind: 'end',
    endMs: null,
    hasExplicitTime: false
  });
  assert.deepEqual(parseSleepVoiceCommand('기상', now), {
    kind: 'end',
    endMs: null,
    hasExplicitTime: false
  });
  assert.deepEqual(parseSleepVoiceCommand('수면', now), { kind: 'toggle' });
  assert.deepEqual(parseSleepVoiceCommand('지호 낮잠', now), { kind: 'toggle' });
});

test('false-positive prevention returns null for non-sleep phrases', () => {
  const now = localMs(2026, 12, 20, 12, 0);
  assert.equal(parseSleepVoiceCommand('낮잠이불 보내기', now), null);
  assert.equal(parseSleepVoiceCommand('수요일 낮잠이불', now), null);
  assert.equal(parseSleepVoiceCommand('낮잠 패드 챙기기', now), null);
  assert.equal(parseSleepVoiceCommand('잠옷 챙기기', now), null);
  assert.equal(parseSleepVoiceCommand('아침 8시에 밥 먹었어', now), null);
  assert.equal(parseSleepVoiceCommand('밤에 기침했어', now), null);
  assert.equal(parseSleepVoiceCommand('지호 혼자서 밥 먹었어', now), null);
  assert.equal(parseSleepVoiceCommand('혼자서 놀았어', now), null);
  assert.equal(parseSleepVoiceCommand('피자고구마 먹었어', now), null);
});

test('resolveGeminiSleepAction computes timestamps consistently and guards future times', () => {
  const startRes = resolveGeminiSleepAction(
    { type: 'sleep', action: 'start', time: '21:00' },
    localMs(2026, 12, 20, 21, 30)
  );
  assert.deepEqual(startRes, {
    kind: 'start',
    startMs: localMs(2026, 12, 20, 21, 0),
    hasExplicitTime: true
  });

  const rangeRes = resolveGeminiSleepAction(
    { type: 'sleep', action: 'range', time: '22:00', endTime: '07:00' },
    localMs(2026, 12, 20, 9, 0)
  );
  assert.deepEqual(rangeRes, {
    kind: 'range',
    startMs: localMs(2026, 12, 19, 22, 0),
    endMs: localMs(2026, 12, 20, 7, 0)
  });

  const futureRes = resolveGeminiSleepAction(
    { type: 'sleep', action: 'start', time: '17:00' },
    localMs(2026, 12, 20, 15, 0)
  );
  assert.equal(futureRes.kind, 'error');
  assert.equal(futureRes.reason, 'future_time');

  assert.deepEqual(
    resolveGeminiSleepAction({ type: 'sleep', action: 'toggle' }, localMs(2026, 12, 20, 15, 0)),
    { kind: 'toggle' }
  );

  assert.deepEqual(
    resolveGeminiSleepAction({ type: 'sleep', action: 'end' }, localMs(2026, 12, 20, 15, 0)),
    { kind: 'end', endMs: null, hasExplicitTime: false }
  );
});
