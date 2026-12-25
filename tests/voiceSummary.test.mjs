import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildVoiceUndoPayload,
  formatHeadlessPopupMessage,
  formatRelativeDatePrefix,
  formatVoiceCommittedSummary,
  formatVoicePointTime,
  formatVoiceRangeTime,
  formatVoiceUndoLabel
} from '../js/features/voice/summaryFormatter.js';

const TODAY = '2026-12-25';

test('formatRelativeDatePrefix distinguishes today, yesterday, year boundary, and older dates', () => {
  assert.equal(formatRelativeDatePrefix('2026-12-25', TODAY), '');
  assert.equal(formatRelativeDatePrefix('2026-12-24', TODAY), '어제');
  assert.equal(formatRelativeDatePrefix('2026-12-23', TODAY), '12/23');
  assert.equal(formatRelativeDatePrefix('2025-12-31', '2026-01-01'), '어제');
  assert.equal(formatRelativeDatePrefix('', TODAY), '');
  assert.equal(formatRelativeDatePrefix('invalid', TODAY), '');
});

test('formatVoicePointTime formats Korean AM/PM, legacy 24h, and relative date prefixes', () => {
  assert.equal(formatVoicePointTime('오전 8:30', TODAY, TODAY), '오전 8:30');
  assert.equal(formatVoicePointTime('오후  7:05', TODAY, TODAY), '오후 7:05');
  assert.equal(formatVoicePointTime('08:30', TODAY, TODAY), '오전 8:30');
  assert.equal(formatVoicePointTime('20:30', TODAY, TODAY), '오후 8:30');
  assert.equal(formatVoicePointTime('오후 7:00', '2026-12-24', TODAY), '어제 오후 7:00');
  assert.equal(formatVoicePointTime('오후 10:00', '2026-12-23', TODAY), '12/23 오후 10:00');
  assert.equal(formatVoicePointTime('', TODAY, TODAY), '');
});

test('formatVoiceRangeTime handles same period, AM-to-PM, cross-midnight, and multi-day ranges', () => {
  // Same day, same AM/PM -> compact second period
  assert.equal(
    formatVoiceRangeTime('오후 2:00', '오후 4:00', TODAY, TODAY, TODAY),
    '오후 2:00~4:00'
  );
  // Same day, AM -> PM -> keep both periods
  assert.equal(
    formatVoiceRangeTime('오전 11:00', '오후 1:00', TODAY, TODAY, TODAY),
    '오전 11:00~오후 1:00'
  );
  // Yesterday nap -> prefix once
  assert.equal(
    formatVoiceRangeTime('오후 2:00', '오후 4:00', '2026-12-24', '2026-12-24', TODAY),
    '어제 오후 2:00~4:00'
  );
  // Yesterday night -> today morning
  assert.equal(
    formatVoiceRangeTime('오후 10:00', '오전 7:00', '2026-12-24', TODAY, TODAY),
    '어제 오후 10:00~오전 7:00'
  );
  // Two older dates
  assert.equal(
    formatVoiceRangeTime('오후 10:00', '오전 7:00', '2026-12-22', '2026-12-23', TODAY),
    '12/22 오후 10:00~12/23 오전 7:00'
  );
  // Missing one endpoint -> point fallback
  assert.equal(
    formatVoiceRangeTime('오후 2:00', '', TODAY, TODAY, TODAY),
    '오후 2:00'
  );
});

test('formatVoiceUndoLabel and formatVoiceCommittedSummary format all care domains cleanly', () => {
  // Meal without redundant note
  const mealMeta = { dateKey: TODAY, timeStr: '오전 8:30' };
  assert.equal(formatVoiceUndoLabel('식사', mealMeta, TODAY), '오전 8:30 식사');
  assert.equal(formatVoiceCommittedSummary('식사', '식사', mealMeta, TODAY), '오전 8:30 식사');
  assert.equal(formatVoiceCommittedSummary('식사', '기록', mealMeta, TODAY), '오전 8:30 식사');

  // Milk with note
  assert.equal(
    formatVoiceCommittedSummary('우유', '우유 150ml', mealMeta, TODAY),
    '오전 8:30 우유 (우유 150ml)'
  );

  // Sleep wake (sleep_end has startStr + timeStr, NOT endStr -> must use point time, not range)
  const wakeMeta = {
    dateKey: TODAY,
    timeStr: '오후 4:00',
    startStr: '오후 2:00',
    durationStr: '2시간'
  };
  assert.equal(formatVoiceUndoLabel('기상', wakeMeta, TODAY), '오후 4:00 기상');
  assert.equal(
    formatVoiceCommittedSummary('기상', wakeMeta.durationStr, wakeMeta, TODAY),
    '오후 4:00 기상 (2시간)'
  );

  // Sleep range
  const rangeMeta = {
    isRange: true,
    startDateKey: '2026-12-24',
    dateKey: TODAY,
    startStr: '오후 10:00',
    endStr: '오전 7:00',
    durationStr: '9시간'
  };
  assert.equal(formatVoiceUndoLabel('수면', rangeMeta, TODAY), '어제 오후 10:00~오전 7:00 수면');
  assert.equal(
    formatVoiceCommittedSummary('수면', rangeMeta.durationStr, rangeMeta, TODAY),
    '어제 오후 10:00~오전 7:00 수면 (9시간)'
  );

  // Outing with memo
  const outingMeta = { dateKey: TODAY, timeStr: '오후 2:00' };
  assert.equal(formatVoiceUndoLabel('외출', outingMeta, TODAY), '오후 2:00 외출');
  assert.equal(formatVoiceCommittedSummary('외출', '공원', outingMeta, TODAY), '오후 2:00 외출 (공원)');

  // Health (temp / bowel)
  assert.equal(
    formatVoiceUndoLabel('체온 38.2℃', { dateKey: TODAY, timeStr: '오후 7:00' }, TODAY),
    '오후 7:00 체온 38.2℃'
  );
  assert.equal(
    formatVoiceUndoLabel('대변', { dateKey: '2026-12-24', timeStr: '오후 7:00' }, TODAY),
    '어제 오후 7:00 대변'
  );

  // Checklist (no time)
  assert.equal(formatVoiceUndoLabel('체크리스트', null, TODAY), '체크리스트');
});

test('buildVoiceUndoPayload emits time-prefixed summary and multi-action detail', () => {
  // Single action: no detail field
  const single = buildVoiceUndoPayload({
    ok: true,
    message: '오전 8:30 식사',
    undoEntries: [
      { domain: 'meal', recordId: 1001, eventId: 1002, summary: '오전 8:30 식사' }
    ]
  });
  assert.deepEqual(single, {
    summary: '오전 8:30 식사',
    targets: [{ domain: 'meal', recordId: 1001, eventId: 1002 }]
  });
  assert.equal('detail' in single, false);

  // Multi action: summary + full detail + prevSleepState preserved + invalid filtered
  const multi = buildVoiceUndoPayload({
    ok: true,
    message: '오전 8:30 우유 (우유 150ml) · 오전 9:00 수면 시작',
    undoEntries: [
      { domain: 'meal', recordId: 2001, eventId: 2011, summary: '오전 8:30 우유' },
      { domain: 'invalid', recordId: 0, summary: '무시됨' },
      {
        domain: 'sleep_start',
        recordId: 2002,
        eventId: 2012,
        summary: '오전 9:00 수면 시작',
        prevSleepState: { isSleeping: false, startTime: null, startStr: '' }
      }
    ]
  });
  assert.deepEqual(multi, {
    summary: '오전 8:30 우유 외 1건',
    detail: '오전 8:30 우유 · 오전 9:00 수면 시작',
    targets: [
      { domain: 'meal', recordId: 2001, eventId: 2011 },
      {
        domain: 'sleep_start',
        recordId: 2002,
        eventId: 2012,
        prevSleepState: { isSleeping: false, startTime: null, startStr: '' }
      }
    ]
  });

  // Failure / empty
  assert.equal(buildVoiceUndoPayload({ ok: false, undoEntries: [] }), null);
  assert.equal(buildVoiceUndoPayload({ ok: true, undoEntries: [{ domain: 'meal', recordId: 0 }] }), null);
});

test('formatHeadlessPopupMessage joins multi-action summaries by newline', () => {
  assert.equal(
    formatHeadlessPopupMessage({
      ok: true,
      committedSummaries: ['오전 8:30 식사'],
      message: '오전 8:30 식사'
    }),
    '오전 8:30 식사'
  );
  assert.equal(
    formatHeadlessPopupMessage({
      ok: true,
      committedSummaries: ['오전 8:30 우유 (우유 150ml)', '오전 9:00 수면 시작'],
      message: '오전 8:30 우유 (우유 150ml) · 오전 9:00 수면 시작'
    }),
    '오전 8:30 우유 (우유 150ml)\n오전 9:00 수면 시작'
  );
  assert.equal(
    formatHeadlessPopupMessage({
      ok: false,
      committedSummaries: [],
      message: '기록할 내용을 찾지 못했어요.'
    }),
    '기록할 내용을 찾지 못했어요.'
  );
});
