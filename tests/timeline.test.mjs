import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildWeeklyTimeline,
  TIMELINE_DAYS,
  TIMELINE_FILTER_CATEGORIES
} from '../js/features/timeline/compute.js';

function localDate(y, m, d, h = 12, min = 0, sec = 0) {
  return new Date(y, m - 1, d, h, min, sec, 0);
}

function localMs(y, m, d, h = 12, min = 0, sec = 0) {
  return localDate(y, m, d, h, min, sec).getTime();
}

// 2026-12-29 is Tuesday (화)
const REF_DATE = localDate(2026, 12, 29, 15, 30);
const REF_MS = REF_DATE.getTime();

test('builds 7-day date buckets with Korean labels, preserves empty days, and excludes logs outside range', () => {
  const state = {
    logs: [
      { id: 1, dateKey: '2026-12-29', time: '오전 8:30', text: '🎒 어린이집 등원 완료', who: '엄마' },
      { id: 2, dateKey: '2026-12-23', time: '오후 4:00', text: '🏡 어린이집 하원 완료', who: '할머니' }, // 6일 전 (7일째 포함)
      { id: 3, dateKey: '2026-12-22', time: '오전 9:00', text: '🎒 8일 전 기록', who: '아빠' }, // 제외
      { id: 4, dateKey: '2026-12-30', time: '오전 9:00', text: '🎒 미래 기록', who: '아빠' } // 제외
    ],
    sleepLogs: [
      { id: 10, dateKey: '2026-12-22', startTime: localMs(2026, 12, 22, 13, 0), endTime: localMs(2026, 12, 22, 14, 0), durationMs: 3600000, who: '할머니' }
    ],
    mealLogs: [
      { id: 20, dateKey: '2026-12-22', category: '식사', icon: '🍚', timeStr: '오후 12:00', note: '오래된 식사', who: '엄마' }
    ],
    healthLogs: [
      { id: 30, dateKey: '2026-12-22', type: 'temp', tempC: 38.5, timeMs: localMs(2026, 12, 22, 18, 0), timeStr: '오후 6:00', who: '아빠' }
    ]
  };

  const timeline = buildWeeklyTimeline(state, { referenceDate: REF_DATE, nowMs: REF_MS });

  assert.equal(timeline.days.length, TIMELINE_DAYS);
  assert.equal(TIMELINE_DAYS, 7);
  assert.equal(timeline.todayKey, '2026-12-29');
  assert.equal(timeline.totalCount, 2);
  assert.equal(timeline.todayCount, 1);

  assert.deepEqual(
    timeline.days.map(d => ({
      dateKey: d.dateKey,
      label: d.label,
      isToday: d.isToday,
      isYesterday: d.isYesterday
    })),
    [
      { dateKey: '2026-12-29', label: '오늘 · 12/29 (화)', isToday: true, isYesterday: false },
      { dateKey: '2026-12-28', label: '어제 · 12/28 (월)', isToday: false, isYesterday: true },
      { dateKey: '2026-12-27', label: '12/27 (일)', isToday: false, isYesterday: false },
      { dateKey: '2026-12-26', label: '12/26 (토)', isToday: false, isYesterday: false },
      { dateKey: '2026-12-25', label: '12/25 (금)', isToday: false, isYesterday: false },
      { dateKey: '2026-12-24', label: '12/24 (목)', isToday: false, isYesterday: false },
      { dateKey: '2026-12-23', label: '12/23 (수)', isToday: false, isYesterday: false }
    ]
  );

  // Empty days preserved with totalCount === 0
  for (const idx of [1, 2, 3, 4, 5]) {
    assert.equal(timeline.days[idx].summary.totalCount, 0);
    assert.deepEqual(timeline.days[idx].items, []);
    assert.deepEqual(timeline.days[idx].filteredItems, []);
  }
  assert.equal(timeline.days[6].summary.totalCount, 1);
});

test('handles empty or nullish state by returning 7 empty day buckets', () => {
  const timeline = buildWeeklyTimeline(null, { referenceDate: REF_DATE, nowMs: REF_MS });
  assert.equal(timeline.days.length, 7);
  assert.equal(timeline.totalCount, 0);
  assert.equal(timeline.filteredTotalCount, 0);
  assert.equal(timeline.todayCount, 0);
  assert.equal(timeline.todayFilteredCount, 0);
  assert.equal(timeline.sortOrder, 'asc');
  assert.equal(timeline.categoryFilter, 'ALL');
  assert.ok(timeline.days.every(d => d.summary.totalCount === 0 && d.items.length === 0));
});

test('merges all 4 domains and sorts asc and desc with deterministic tie-breaking', () => {
  const state = {
    logs: [
      { id: 100, dateKey: '2026-12-29', time: '오전 9:00', text: '🎒 어린이집 등원 완료', who: '엄마' },
      { id: 101, dateKey: '2026-12-29', time: '오후 5:00', text: '하원 완료', who: '할머니' },
      { id: 102, dateKey: '2026-12-29', time: '오후 6:00', text: '지호랑 외출 중 (공원)', who: '아빠' }
    ],
    sleepLogs: [
      {
        id: 200,
        dateKey: '2026-12-29',
        startTime: localMs(2026, 12, 29, 13, 0),
        endTime: localMs(2026, 12, 29, 14, 30),
        startStr: '오후 1:00',
        endStr: '오후 2:30',
        durationMs: 90 * 60 * 1000,
        durationStr: '1시간 30분',
        who: '할머니'
      }
    ],
    mealLogs: [
      // Same minute (오전 9:00) as daycare id=100 -> tie-break by id
      { id: 150, dateKey: '2026-12-29', category: '우유', icon: '🍼', note: '200ml', timeStr: '오전 9:00', who: '할아버지' },
      { id: 160, dateKey: '2026-12-29', category: '식사', icon: '🍚', note: '밥 반공기', timeStr: '오후 12:00', who: '할머니' }
    ],
    healthLogs: [
      // Same minute (오전 9:00) as daycare id=100 & meal id=150 -> tie-break by id
      { id: 180, dateKey: '2026-12-29', type: 'temp', tempC: 37.2, timeStr: '오전 9:00', timeMs: localMs(2026, 12, 29, 9, 0), note: '정상', who: '엄마' },
      { id: 190, dateKey: '2026-12-29', type: 'fever_med', medGroup: 'ibuprofen', medName: '이부/덱시부프로펜', dose: '5ml', timeStr: '오후 3:00', timeMs: localMs(2026, 12, 29, 15, 0), who: '엄마' },
      { id: 195, dateKey: '2026-12-29', type: 'condition', tag: '컨디션 좋음', icon: '😊', timeStr: '오후 4:00', timeMs: localMs(2026, 12, 29, 16, 0), who: '아빠' }
    ]
  };

  const asc = buildWeeklyTimeline(state, { referenceDate: REF_DATE, nowMs: REF_MS, sortOrder: 'asc' });
  const ascToday = asc.days[0].items;
  assert.deepEqual(
    ascToday.map(i => `${i.domain}:${i.id}`),
    [
      'daycare:100',
      'meal:150',
      'health:180',
      'meal:160',
      'sleep:200',
      'health:190',
      'health:195',
      'daycare:101',
      'daycare:102'
    ]
  );

  // Leading emoji suppresses duplicate icon on daycare log; missing emoji adds one
  assert.equal(ascToday[0].icon, '');
  assert.equal(ascToday[0].accent, 'emerald');
  assert.equal(ascToday[7].icon, '🏡');
  assert.equal(ascToday[7].accent, 'sky');
  assert.equal(ascToday[8].icon, '🚶‍♂️');
  assert.equal(ascToday[8].accent, 'amber');

  const desc = buildWeeklyTimeline(state, { referenceDate: REF_DATE, nowMs: REF_MS, sortOrder: 'desc' });
  assert.deepEqual(
    desc.days[0].items.map(i => `${i.domain}:${i.id}`),
    [...ascToday].reverse().map(i => `${i.domain}:${i.id}`)
  );
  assert.equal(desc.sortOrder, 'desc');
});

test('places same-day sleep at startTime and overnight sleep at endTime with 전날 range note', () => {
  const state = {
    sleepLogs: [
      {
        id: 1,
        dateKey: '2026-12-29',
        startTime: localMs(2026, 12, 28, 22, 30),
        endTime: localMs(2026, 12, 29, 7, 15),
        startStr: '오후 10:30',
        endStr: '오전 7:15',
        durationMs: (8 * 60 + 45) * 60 * 1000,
        durationStr: '8시간 45분',
        who: '엄마'
      },
      {
        id: 2,
        dateKey: '2026-12-29',
        startTime: localMs(2026, 12, 29, 13, 0),
        endTime: localMs(2026, 12, 29, 14, 30),
        // Intentionally omit startStr/endStr/durationStr to test formatting fallbacks
        durationMs: 90 * 60 * 1000,
        who: '할머니'
      }
    ]
  };

  const timeline = buildWeeklyTimeline(state, { referenceDate: REF_DATE, nowMs: REF_MS, sortOrder: 'asc' });
  const items = timeline.days[0].items;
  assert.equal(items.length, 2);

  // Overnight sleep -> placed at endTime (7:15), ☀️ 기상
  assert.equal(items[0].id, 1);
  assert.equal(items[0].sortMinute, 7 * 60 + 15);
  assert.equal(items[0].timeLabel, '오전 7:15');
  assert.equal(items[0].icon, '☀️');
  assert.equal(items[0].title, '기상');
  assert.equal(items[0].note, '전날 오후 10:30 ~ 오전 7:15');
  assert.equal(items[0].badgeText, '8시간 45분');
  assert.equal(items[0].badgeTone, 'violet');

  // Same-day sleep -> placed at startTime (13:00), 😴 수면
  assert.equal(items[1].id, 2);
  assert.equal(items[1].sortMinute, 13 * 60);
  assert.equal(items[1].timeLabel, '오후 1:00');
  assert.equal(items[1].icon, '😴');
  assert.equal(items[1].title, '수면');
  assert.equal(items[1].note, '오후 1:00 ~ 오후 2:30');
  assert.equal(items[1].badgeText, '1시간 30분');
  assert.equal(items[1].badgeTone, 'violet');
});

test('includes active ongoing sleep in today bucket for both same-day start and overnight start', () => {
  // Same-day active sleep (started 14:00, now 15:30)
  const sameDay = buildWeeklyTimeline(
    {
      sleepState: {
        isSleeping: true,
        startTime: localMs(2026, 12, 29, 14, 0),
        startStr: '오후 2:00'
      },
      mealLogs: [
        { id: 1, dateKey: '2026-12-29', category: '식사', icon: '🍚', timeStr: '오후 12:30' }
      ]
    },
    { referenceDate: REF_DATE, nowMs: REF_MS, sortOrder: 'asc' }
  );

  const sameDayBucket = sameDay.days[0];
  assert.equal(sameDayBucket.summary.hasActiveSleep, true);
  assert.equal(sameDayBucket.summary.totalCount, 2);
  const activeSameDay = sameDayBucket.items[1];
  assert.equal(activeSameDay.id, 'ACTIVE');
  assert.equal(activeSameDay.isActiveSleep, true);
  assert.equal(activeSameDay.sortMinute, 14 * 60);
  assert.equal(activeSameDay.timeLabel, '오후 2:00');
  assert.equal(activeSameDay.icon, '🌙');
  assert.equal(activeSameDay.title, '수면 중');
  assert.equal(activeSameDay.badgeText, '1시간 30분 경과');
  assert.equal(activeSameDay.badgeTone, 'violet-active');
  assert.equal(activeSameDay.note, '오후 2:00 ~ 진행 중');

  // Overnight active sleep (started yesterday 22:00, now today 15:30) -> sortMinute: 0
  const overnight = buildWeeklyTimeline(
    {
      sleepState: {
        isSleeping: true,
        startTime: localMs(2026, 12, 28, 22, 0),
        startStr: '오후 10:00'
      },
      logs: [
        { id: 2, dateKey: '2026-12-29', time: '오전 8:00', text: '🎒 어린이집 등원 완료' }
      ]
    },
    { referenceDate: REF_DATE, nowMs: REF_MS, sortOrder: 'asc' }
  );

  const overnightBucket = overnight.days[0];
  assert.equal(overnightBucket.summary.hasActiveSleep, true);
  assert.equal(overnightBucket.items[0].id, 'ACTIVE');
  assert.equal(overnightBucket.items[0].sortMinute, 0);
  assert.equal(overnightBucket.items[0].timeLabel, '수면 중');
  assert.equal(overnightBucket.items[0].note, '전날 오후 10:00 ~ 진행 중');
  assert.equal(overnightBucket.items[0].badgeText, '17시간 30분 경과');

  // Past day (yesterday) should NOT contain active sleep
  assert.equal(overnight.days[1].summary.hasActiveSleep, false);
  assert.equal(overnight.days[1].items.length, 0);
});

test('category filtering filters filteredItems while preserving full summary counts', () => {
  const state = {
    logs: [
      { id: 1, dateKey: '2026-12-29', time: '오전 8:30', text: '🎒 등원' }
    ],
    sleepLogs: [
      { id: 2, dateKey: '2026-12-29', startTime: localMs(2026, 12, 29, 13, 0), endTime: localMs(2026, 12, 29, 14, 0), durationMs: 3600000 }
    ],
    mealLogs: [
      { id: 3, dateKey: '2026-12-29', category: '식사', icon: '🍚', timeStr: '오후 12:00' },
      { id: 4, dateKey: '2026-12-28', category: '우유', icon: '🍼', timeStr: '오전 10:00' }
    ],
    healthLogs: [
      { id: 5, dateKey: '2026-12-29', type: 'temp', tempC: 38.2, timeStr: '오후 3:00' },
      { id: 6, dateKey: '2026-12-29', type: 'bowel', subtype: '대변', icon: '💩', timeStr: '오후 4:00' }
    ]
  };

  assert.deepEqual(TIMELINE_FILTER_CATEGORIES, ['ALL', 'daycare', 'sleep', 'meal', 'health']);

  const healthOnly = buildWeeklyTimeline(state, { referenceDate: REF_DATE, nowMs: REF_MS, categoryFilter: 'health' });
  assert.equal(healthOnly.categoryFilter, 'health');
  assert.equal(healthOnly.totalCount, 6);
  assert.equal(healthOnly.filteredTotalCount, 2);
  assert.equal(healthOnly.todayCount, 5);
  assert.equal(healthOnly.todayFilteredCount, 2);
  assert.ok(healthOnly.days[0].filteredItems.every(item => item.domain === 'health'));
  // Full summary stays intact despite filter
  assert.equal(healthOnly.days[0].summary.totalCount, 5);
  assert.equal(healthOnly.days[0].summary.sleepStr, '1시간');
  assert.equal(healthOnly.days[0].summary.mealCount, 1);
  assert.equal(healthOnly.days[0].summary.bowelCount, 1);
  assert.equal(healthOnly.days[0].summary.hasFever, true);
  // Yesterday has 1 meal log -> filteredItems is 0 while summary.totalCount is 1
  assert.equal(healthOnly.days[1].summary.totalCount, 1);
  assert.equal(healthOnly.days[1].filteredItems.length, 0);

  for (const cat of ['daycare', 'sleep', 'meal']) {
    const res = buildWeeklyTimeline(state, { referenceDate: REF_DATE, nowMs: REF_MS, categoryFilter: cat });
    assert.equal(res.categoryFilter, cat);
    assert.equal(res.days[0].summary.totalCount, 5);
    assert.equal(res.days[0].filteredItems.length, 1);
    assert.equal(res.days[0].filteredItems[0].domain, cat);
  }

  // Invalid filter defaults back to ALL
  const fallback = buildWeeklyTimeline(state, { referenceDate: REF_DATE, nowMs: REF_MS, categoryFilter: 'unknown' });
  assert.equal(fallback.categoryFilter, 'ALL');
  assert.equal(fallback.filteredTotalCount, 6);
});

test('aggregates daily summary accurately (sleep, meals, milk, snacks, bowel, fever threshold >= 38.0℃)', () => {
  const state = {
    sleepLogs: [
      { id: 1, dateKey: '2026-12-29', startTime: localMs(2026, 12, 29, 10, 0), endTime: localMs(2026, 12, 29, 11, 30), durationMs: 90 * 60 * 1000 },
      { id: 2, dateKey: '2026-12-29', startTime: localMs(2026, 12, 29, 14, 0), endTime: localMs(2026, 12, 29, 14, 45), durationMs: 45 * 60 * 1000 }
    ],
    mealLogs: [
      { id: 10, dateKey: '2026-12-29', category: '식사', icon: '🍚', timeStr: '오전 8:00' },
      { id: 11, dateKey: '2026-12-29', category: '식사', icon: '🍚', timeStr: '오후 12:00' },
      { id: 12, dateKey: '2026-12-29', category: '우유', icon: '🍼', timeStr: '오전 10:00' },
      { id: 13, dateKey: '2026-12-29', category: '간식·기타', icon: '🍪', timeStr: '오후 3:00' },
      { id: 14, dateKey: '2026-12-29', category: '간식', icon: '🍪', timeStr: '오후 4:00' },
      { id: 15, dateKey: '2026-12-29', category: '약', icon: '💊', timeStr: '오후 4:30' },
      { id: 16, dateKey: '2026-12-29', category: '영양제', icon: '🌿', timeStr: '오전 9:00' }
    ],
    healthLogs: [
      { id: 20, dateKey: '2026-12-29', type: 'temp', tempC: 37.9, timeStr: '오전 9:00' }, // not fever
      { id: 21, dateKey: '2026-12-29', type: 'bowel', subtype: '대변', icon: '💩', timeStr: '오전 11:00' },
      { id: 22, dateKey: '2026-12-29', type: 'bowel', subtype: '묽은변', icon: '⚠️', timeStr: '오후 2:00' },
      { id: 23, dateKey: '2026-12-29', type: 'bowel', subtype: '소변', icon: '💧', timeStr: '오후 3:00' }, // excluded from bowelCount
      { id: 24, dateKey: '2026-12-28', type: 'temp', tempC: 38.0, timeStr: '오후 9:00' } // exactly 38.0 -> fever!
    ]
  };

  const timeline = buildWeeklyTimeline(state, { referenceDate: REF_DATE, nowMs: REF_MS });
  const today = timeline.days[0];
  assert.equal(today.summary.sleepMs, 135 * 60 * 1000);
  assert.equal(today.summary.sleepStr, '2시간 15분');
  assert.equal(today.summary.mealCount, 2);
  assert.equal(today.summary.milkCount, 1);
  assert.equal(today.summary.snackCount, 2);
  assert.equal(today.summary.bowelCount, 2);
  assert.equal(today.summary.hasFever, false);
  assert.equal(today.summary.hasActiveSleep, false);
  assert.equal(today.summary.totalCount, 13);

  const looseItem = today.items.find(i => i.id === 22);
  assert.equal(looseItem.badgeText, '주의');
  assert.equal(looseItem.badgeTone, 'rose-strong');

  const yesterday = timeline.days[1];
  assert.equal(yesterday.summary.hasFever, true);
  assert.equal(yesterday.items[0].badgeText, '발열');
  assert.equal(yesterday.items[0].badgeTone, 'rose-strong');
});

test('handles missing or malformed string/numeric time fields gracefully and sinks unknown times last', () => {
  const state = {
    logs: [
      { id: 1, dateKey: '2026-12-29', time: '', text: '' },
      { id: 2, dateKey: '2026-12-29', time: 'invalid', text: '🎒 오전 기록' }
    ],
    sleepLogs: [
      { id: 3, dateKey: '2026-12-29', startTime: NaN, endTime: null, startStr: 'bad', endStr: '', durationMs: -100 }
    ],
    mealLogs: [
      { id: 4, dateKey: '2026-12-29', category: '식사', timeStr: '25:99', note: '시간오류' },
      { id: 5, dateKey: '2026-12-29', category: '우유', timeStr: '오전 8:00', note: '정상시간' }
    ],
    healthLogs: [
      { id: 6, dateKey: '2026-12-29', type: 'temp', tempC: 37.0, timeStr: 'bad', timeMs: localMs(2026, 12, 29, 10, 15) }
    ],
    sleepState: {
      isSleeping: true,
      startTime: null,
      startStr: ''
    }
  };

  const asc = buildWeeklyTimeline(state, { referenceDate: REF_DATE, nowMs: REF_MS, sortOrder: 'asc' });
  const ascItems = asc.days[0].items;
  assert.equal(ascItems[0].id, 5); // 오전 8:00
  assert.equal(ascItems[1].id, 6); // timeMs fallback 10:15
  assert.equal(ascItems[1].sortMinute, 10 * 60 + 15);
  assert.equal(ascItems[1].timeLabel, 'bad');
  assert.ok(ascItems.slice(2).every(i => i.sortMinute === -1));

  // Missing daycare text defaults to '등·하원 알림'
  const emptyDaycare = ascItems.find(i => i.id === 1);
  assert.equal(emptyDaycare.title, '등·하원 알림');

  // Negative durationMs does not contribute to sleepMs
  assert.equal(asc.days[0].summary.sleepMs, 0);
  assert.equal(asc.days[0].summary.sleepStr, '');

  // Active sleep with missing startTime shows '1분 미만 경과'
  const active = ascItems.find(i => i.id === 'ACTIVE');
  assert.equal(active.timeLabel, '수면 중');
  assert.equal(active.badgeText, '1분 미만 경과');

  // In desc order, valid times stay first and unknown times (-1) stay last
  const desc = buildWeeklyTimeline(state, { referenceDate: REF_DATE, nowMs: REF_MS, sortOrder: 'desc' });
  const descItems = desc.days[0].items;
  assert.equal(descItems[0].id, 6); // 10:15
  assert.equal(descItems[1].id, 5); // 08:00
  assert.ok(descItems.slice(2).every(i => i.sortMinute === -1));
});

test('regression: non-string time field does not throw TypeError', () => {
  const state = {
    logs: [
      { id: 1, dateKey: '2026-12-29', time: 12345, text: '🎒 잘못된 시간 타입' }
    ]
  };
  assert.doesNotThrow(() => {
    const res = buildWeeklyTimeline(state, { referenceDate: REF_DATE, nowMs: REF_MS });
    assert.equal(res.days[0].items[0].sortMinute, -1);
  });
});

test('regression: malformed Korean clock string out of range resolves to -1', () => {
  const state = {
    mealLogs: [
      { id: 1, dateKey: '2026-12-29', category: '식사', timeStr: '오전 15:99' }
    ]
  };
  const res = buildWeeklyTimeline(state, { referenceDate: REF_DATE, nowMs: REF_MS });
  assert.equal(res.days[0].items[0].sortMinute, -1);
});

test('regression: null or empty tempC does not render as 체온 0.0℃', () => {
  const state = {
    healthLogs: [
      { id: 1, dateKey: '2026-12-29', type: 'temp', tempC: null, timeStr: '오전 9:00' },
      { id: 2, dateKey: '2026-12-29', type: 'temp', tempC: '', timeStr: '오전 9:10' }
    ]
  };
  const res = buildWeeklyTimeline(state, { referenceDate: REF_DATE, nowMs: REF_MS });
  assert.equal(res.days[0].items[0].title, '체온');
  assert.equal(res.days[0].items[1].title, '체온');
});

test('regression: trims whitespace labels, computes multi-day sleep prefix, and falls back to endTime - startTime', () => {
  const state = {
    sleepLogs: [
      {
        id: 1,
        dateKey: '2026-12-29',
        startTime: localMs(2026, 12, 27, 22, 0),
        endTime: localMs(2026, 12, 29, 7, 0),
        // durationMs omitted -> falls back to endTime - startTime (33 hours)
        who: '엄마'
      }
    ],
    mealLogs: [
      { id: 2, dateKey: '2026-12-29', category: '   ', icon: '   ', timeStr: '오전 8:00' }
    ],
    healthLogs: [
      { id: 3, dateKey: '2026-12-29', type: 'fever_med', medGroup: 'other', medName: '   ', timeStr: '오전 9:00' }
    ]
  };
  const res = buildWeeklyTimeline(state, { referenceDate: REF_DATE, nowMs: REF_MS });
  const items = res.days[0].items;
  const sleep = items.find(i => i.id === 1);
  assert.equal(sleep.note, '12/27 오후 10:00 ~ 오전 7:00');
  assert.equal(sleep.badgeText, '33시간');
  assert.equal(res.days[0].summary.sleepMs, 33 * 60 * 60 * 1000);

  const meal = items.find(i => i.id === 2);
  assert.equal(meal.title, '식사');
  assert.equal(meal.icon, '🍽️');

  const med = items.find(i => i.id === 3);
  assert.equal(med.title, '해열제');
  assert.equal(med.icon, '💊');
});
