import { DAY_NAMES } from '../../config.js';
import { buildDateKey, formatDuration } from '../../utils.js';

const REPORT_DAYS = 7;
const HIGH_FEVER_TEMP_C = 38.0;

export function computeWeeklyReport(state, referenceDate = new Date()) {
  const safeState = state || {};
  const sleepLogs = Array.isArray(safeState.sleepLogs) ? safeState.sleepLogs : [];
  const mealLogs = Array.isArray(safeState.mealLogs) ? safeState.mealLogs : [];
  const actionLogs = Array.isArray(safeState.logs) ? safeState.logs : [];
  const healthLogs = Array.isArray(safeState.healthLogs) ? safeState.healthLogs : [];

  const baseDay = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );

  const days = [];
  const dayMap = new Map();

  for (let i = REPORT_DAYS - 1; i >= 0; i--) {
    const d = new Date(baseDay);
    d.setDate(baseDay.getDate() - i);
    const dateKey = buildDateKey(d);
    const label = `${d.getMonth() + 1}/${d.getDate()}(${DAY_NAMES[d.getDay()]})`;
    const bucket = {
      dateKey,
      label,
      sleepMs: 0,
      mealCount: 0,
      milkCount: 0,
      snackCount: 0,
      hasSupplement: false,
      hasDaycareDropoff: false,
      bowelCount: 0,
      hasFever: false
    };
    days.push(bucket);
    dayMap.set(dateKey, bucket);
  }

  for (const log of sleepLogs) {
    if (!log || !dayMap.has(log.dateKey)) continue;
    const dur = Number(log.durationMs);
    if (Number.isFinite(dur) && dur > 0) {
      dayMap.get(log.dateKey).sleepMs += dur;
    }
  }

  for (const log of mealLogs) {
    if (!log || !dayMap.has(log.dateKey)) continue;
    const bucket = dayMap.get(log.dateKey);
    if (log.category === '식사') bucket.mealCount += 1;
    else if (log.category === '우유') bucket.milkCount += 1;
    else if (log.category === '간식·기타' || log.category === '간식') bucket.snackCount += 1;
    else if (log.category === '영양제') bucket.hasSupplement = true;
  }

  for (const log of actionLogs) {
    if (!log || !dayMap.has(log.dateKey)) continue;
    if (/등원/.test(String(log.text || ''))) {
      dayMap.get(log.dateKey).hasDaycareDropoff = true;
    }
  }

  for (const log of healthLogs) {
    if (!log || !dayMap.has(log.dateKey)) continue;
    const bucket = dayMap.get(log.dateKey);
    if (log.type === 'bowel' && (log.subtype === '대변' || log.subtype === '묽은변')) {
      bucket.bowelCount += 1;
    } else if (log.type === 'temp' && Number(log.tempC) >= HIGH_FEVER_TEMP_C) {
      bucket.hasFever = true;
    }
  }

  let sleepDaysCount = 0;
  let totalSleepMs = 0;
  let mealActiveDays = 0;
  let totalMeals = 0;
  let totalMilk = 0;
  let totalSnacks = 0;
  let supplementDays = 0;
  let daycareDays = 0;
  let bowelTotal = 0;
  let feverDays = 0;
  let maxSleepMs = 0;

  for (const day of days) {
    if (day.sleepMs > 0) {
      sleepDaysCount += 1;
      totalSleepMs += day.sleepMs;
      if (day.sleepMs > maxSleepMs) maxSleepMs = day.sleepMs;
    }
    if (day.mealCount > 0 || day.milkCount > 0 || day.snackCount > 0) {
      mealActiveDays += 1;
      totalMeals += day.mealCount;
      totalMilk += day.milkCount;
      totalSnacks += day.snackCount;
    }
    if (day.hasSupplement) supplementDays += 1;
    if (day.hasDaycareDropoff) daycareDays += 1;
    bowelTotal += day.bowelCount;
    if (day.hasFever) feverDays += 1;
  }

  const avgSleepMs = sleepDaysCount > 0 ? Math.round(totalSleepMs / sleepDaysCount) : 0;
  const mealDivisor = Math.max(1, mealActiveDays);
  const avgMeals = Number((totalMeals / mealDivisor).toFixed(1));
  const avgMilk = Number((totalMilk / mealDivisor).toFixed(1));
  const avgSnacks = Number((totalSnacks / mealDivisor).toFixed(1));

  const dailyBars = days.map((day) => ({
    dateKey: day.dateKey,
    label: day.label,
    sleepMs: day.sleepMs,
    sleepStr: day.sleepMs > 0 ? formatDuration(day.sleepMs) : '0분',
    heightPct: maxSleepMs > 0 && day.sleepMs > 0 ? Math.round((day.sleepMs / maxSleepMs) * 100) : 0
  }));

  return {
    days,
    sleepDaysCount,
    avgSleepMs,
    avgSleepStr: sleepDaysCount > 0 ? formatDuration(avgSleepMs) : '',
    mealActiveDays,
    avgMeals,
    avgMilk,
    avgSnacks,
    supplementDays,
    daycareDays,
    bowelTotal,
    feverDays,
    dailyBars
  };
}
