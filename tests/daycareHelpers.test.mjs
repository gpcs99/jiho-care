import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeStatusFromLogs,
  extractOutingMemo,
  findPriorOutingMemoForDate,
  hasDuplicateActionLog,
  sortActionLogsDesc
} from '../js/features/daycareHelpers.js';

test('backdated drop-off insertion preserves later pick-up as current status', () => {
  const existingLogs = [
    { id: 200, text: '🏡 어린이집 하원 완료', who: '엄마', time: '오후 4:30', dateKey: '2026-12-20' }
  ];
  const backdatedDropoff = {
    id: 201,
    text: '🎒 어린이집 등원 완료',
    who: '아빠(음성)',
    time: '오전 9:00',
    dateKey: '2026-12-20'
  };

  const sorted = sortActionLogsDesc([backdatedDropoff, ...existingLogs]);
  assert.deepEqual(sorted.map(l => l.id), [200, 201]);

  const status = computeStatusFromLogs(sorted, '2026-12-20');
  assert.equal(status.isAtDaycare, false);
  assert.equal(status.currentStatus, '🏡 어린이집 하원 완료');
  assert.equal(status.currentStatusSub, '오후 4:30 · 엄마님이 확인함');
});

test('yesterday action log does not override today status or leak today outingMemo', () => {
  const logsTodayOnly = [
    { id: 300, text: '🚶‍♂️ 지호랑 외출 중 (병원)', who: '엄마', time: '오후 3:00', dateKey: '2026-12-20' }
  ];

  // 어제 날짜에는 이전 외출 기록이 없으므로 오늘의 "(병원)" 메모가 섞이지 않음
  const priorMemoYesterday = findPriorOutingMemoForDate(logsTodayOnly, '2026-12-19', '오후 4:00');
  assert.equal(priorMemoYesterday, '');

  // 어제 외출 시작 기록이 있으면 해당 날짜의 메모만 복원
  const logsWithYesterdayOuting = [
    ...logsTodayOnly,
    { id: 299, text: '🚶‍♂️ 지호랑 외출 중 (공원)', who: '아빠', time: '오후 2:00', dateKey: '2026-12-19' }
  ];
  const priorMemoFromYesterday = findPriorOutingMemoForDate(logsWithYesterdayOuting, '2026-12-19', '오후 4:00');
  assert.equal(priorMemoFromYesterday, '공원');

  // 어제 복귀 기록이 추가된 뒤에도 오늘 상태는 여전히 외출 중(병원)으로 보존
  const logsAfterYesterdayReturn = [
    ...logsWithYesterdayOuting,
    { id: 301, text: '🏠 지호랑 집 도착 (공원)', who: '아빠(음성)', time: '오후 4:00', dateKey: '2026-12-19' }
  ];
  const status = computeStatusFromLogs(logsAfterYesterdayReturn, '2026-12-20');
  assert.equal(status.isOuting, true);
  assert.equal(status.outingMemo, '병원');
  assert.equal(status.currentStatus, '🚶‍♂️ 지호랑 외출 중 (병원)');
});

test('extractOutingMemo strips time expressions cleanly', () => {
  assert.equal(extractOutingMemo('오후 2시에 마트 외출했어'), '마트');
  assert.equal(extractOutingMemo('지호랑 두 시에 공원으로 외출'), '공원');
  assert.equal(extractOutingMemo('30분 전에 병원 외출했어'), '병원');
  assert.equal(extractOutingMemo('2시에 외출했어'), '');
  assert.equal(extractOutingMemo('지호랑 이케아 외출'), '이케아');
});

test('hasDuplicateActionLog detects exact dateKey + text + time match', () => {
  const logs = [
    { id: 1, dateKey: '2026-12-20', text: '🎒 어린이집 등원 완료', time: '오전 9:00' }
  ];
  assert.equal(
    hasDuplicateActionLog(logs, { dateKey: '2026-12-20', text: '🎒 어린이집 등원 완료', time: '오전 9:00' }),
    true
  );
  assert.equal(
    hasDuplicateActionLog(logs, { dateKey: '2026-12-20', text: '🎒 어린이집 등원 완료', time: '오전 9:05' }),
    false
  );
  assert.equal(
    hasDuplicateActionLog(logs, { dateKey: '2026-12-19', text: '🎒 어린이집 등원 완료', time: '오전 9:00' }),
    false
  );
});
