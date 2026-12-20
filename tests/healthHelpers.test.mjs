import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildTimeMsForDateKey,
  parseTimeInputHHMM,
  sortHealthLogsDesc
} from '../js/features/healthHelpers.js';

function localMs(y, m, d, h, min, sec = 0) {
  return new Date(y, m - 1, d, h, min, sec, 0).getTime();
}

test('parseTimeInputHHMM validates strict HH:MM values', () => {
  assert.deepEqual(parseTimeInputHHMM('09:05'), { hh: 9, mm: 5 });
  assert.deepEqual(parseTimeInputHHMM('23:59'), { hh: 23, mm: 59 });
  assert.deepEqual(parseTimeInputHHMM('00:00'), { hh: 0, mm: 0 });
  assert.equal(parseTimeInputHHMM('24:00'), null);
  assert.equal(parseTimeInputHHMM('12:60'), null);
  assert.equal(parseTimeInputHHMM('9:05'), null);
  assert.equal(parseTimeInputHHMM(''), null);
  assert.equal(parseTimeInputHHMM(null), null);
});

test('buildTimeMsForDateKey preserves original dateKey boundary', () => {
  const pastMs = buildTimeMsForDateKey('2026-12-18', 14, 30, 999);
  assert.equal(pastMs, localMs(2026, 12, 18, 14, 30));

  // Invalid dateKey or calendar rollover falls back safely
  assert.equal(buildTimeMsForDateKey('invalid', 14, 30, 12345), 12345);
  assert.equal(buildTimeMsForDateKey('2026-02-31', 14, 30, 67890), 67890);
  assert.equal(buildTimeMsForDateKey('2026-12-18', 25, 0, 54321), 54321);
});

test('sortHealthLogsDesc sorts by dateKey desc, timeMs desc, timeStr fallback, and id desc', () => {
  const logs = [
    { id: 1, dateKey: '2026-12-19', timeMs: localMs(2026, 12, 19, 22, 0), timeStr: '오후 10:00' },
    { id: 2, dateKey: '2026-12-20', timeMs: localMs(2026, 12, 20, 8, 10), timeStr: '오전 8:10' },
    { id: 3, dateKey: '2026-12-20', timeMs: localMs(2026, 12, 20, 14, 30), timeStr: '오후 2:30' },
    { id: 4, dateKey: '2026-12-20', timeMs: localMs(2026, 12, 20, 14, 30), timeStr: '오후 2:30' }
  ];

  const sorted = sortHealthLogsDesc(logs);
  assert.deepEqual(
    sorted.map(l => l.id),
    [4, 3, 2, 1]
  );
  // Does not mutate input array
  assert.deepEqual(logs.map(l => l.id), [1, 2, 3, 4]);
});

test('sortHealthLogsDesc uses timeStr fallback when timeMs is missing', () => {
  const logs = [
    { id: 10, dateKey: '2026-12-20', timeStr: '오전 9:00' },
    { id: 11, dateKey: '2026-12-20', timeStr: '오후 1:15' },
    { id: 12, dateKey: '2026-12-20', timeStr: '오후 12:00' }
  ];

  const sorted = sortHealthLogsDesc(logs);
  assert.deepEqual(
    sorted.map(l => l.id),
    [11, 12, 10]
  );
});
