import { MEAL_ICON_MAP } from '../../config.js';
import { appState } from '../../state.js';
import { showToast } from '../../ui/toast.js';
import { buildDateKey, formatTimeFromDate } from '../../utils.js';
import { addChecklistEntry } from '../checklist/actions.js';
import { recordDaycareAt, recordOutingAt } from '../daycare/actions.js';
import { recordBowel, recordCondition, recordFeverMed, recordTemperature } from '../health/actions.js';
import { BOWEL_ICON_MAP, CONDITION_ICON_MAP, FEVER_MED_GROUPS } from '../health/helpers.js';
import { recordMealWithNote } from '../meal/actions.js';
import { applyVoiceScheduleUpdate } from '../schedule/actions.js';
import { endSleepAt, recordSleepRange, startSleepAt, toggleSleep } from '../sleep/actions.js';
import { resolveGeminiSleepAction } from '../sleep/voiceParser.js';
import { parseVoiceIntent } from './intentParser.js';
import { formatVoiceCommittedSummary, formatVoiceUndoLabel } from './summaryFormatter.js';
import { resolveGeminiPointMs } from './timeParser.js';

function normalizeLocalIntent(intent, rawText) {
  if (!intent) return [];
  if (intent.kind === 'error') {
    return [{ type: 'error', message: intent.message }];
  }

  if (intent.kind === 'schedule') {
    const text = intent.text || '';
    return [{
      type: 'schedule',
      day: intent.dayChar,
      extendedCare: /연장\s*보육|연장/.test(text),
      parentVacation: /휴가/.test(text),
      isHoliday: /휴원/.test(text),
      parentStay: /부모님\s*방문|조부모님\s*방문|방문/.test(text),
      note: text,
      localToast: `${intent.dayChar}요일 일정에 반영됨: ${text}`
    }];
  }

  if (intent.kind === 'sleep') {
    return [{ type: 'sleep', sleepCmd: intent.sleepCmd }];
  }

  if (intent.kind === 'daycare') {
    return [{
      type: 'daycare',
      action: intent.action,
      timeMs: intent.hasExplicitTime ? intent.timeMs : undefined
    }];
  }

  if (intent.kind === 'outing') {
    return [{
      type: 'outing',
      action: intent.action,
      memo: intent.memo || '',
      timeMs: intent.hasExplicitTime ? intent.timeMs : undefined
    }];
  }

  if (intent.kind === 'meal') {
    return [{
      type: 'meal',
      category: intent.category,
      icon: intent.icon,
      note: intent.note,
      timeMs: intent.hasExplicitTime && intent.timeMs ? intent.timeMs : undefined
    }];
  }

  if (intent.kind === 'health') {
    return [{
      type: 'health',
      healthType: intent.healthType,
      tempC: intent.tempC,
      medGroup: intent.medGroup,
      dose: intent.dose,
      subtype: intent.subtype,
      tag: intent.tag,
      icon: intent.icon,
      note: intent.note,
      timeMs: intent.hasExplicitTime && intent.timeMs ? intent.timeMs : undefined
    }];
  }

  const fallbackText = intent.text || String(rawText || '').trim();
  if (!fallbackText) return [];
  return [{
    type: 'checklist',
    text: fallbackText,
    localToast: `📋 준비물 메모 등록됨: ${fallbackText}`
  }];
}

function normalizeGeminiAction(act, nowMs) {
  if (!act || !act.type) return null;

  if (act.type === 'schedule') {
    if (!act.day) return null;
    return {
      type: 'schedule',
      day: act.day,
      extendedCare: Boolean(act.extendedCare),
      parentVacation: Boolean(act.parentVacation),
      isHoliday: Boolean(act.isHoliday),
      parentStay: Boolean(act.parentStay),
      note: act.note || ''
    };
  }

  if (act.type === 'sleep') {
    const sleepCmd = resolveGeminiSleepAction(act, nowMs);
    if (!sleepCmd) return null;
    return { type: 'sleep', sleepCmd };
  }

  if (act.type === 'daycare') {
    if (act.action !== 'drop_off' && act.action !== 'pick_up') return null;
    const timeRes = resolveGeminiPointMs(act.time, nowMs, act.dateOffset || null);
    if (timeRes.hasTime && !timeRes.ok) {
      return { type: 'error', message: timeRes.message };
    }
    return {
      type: 'daycare',
      action: act.action,
      timeMs: timeRes.hasTime ? timeRes.ms : undefined
    };
  }

  if (act.type === 'outing') {
    if (act.action !== 'start' && act.action !== 'end') return null;
    const timeRes = resolveGeminiPointMs(act.time, nowMs, act.dateOffset || null);
    if (timeRes.hasTime && !timeRes.ok) {
      return { type: 'error', message: timeRes.message };
    }
    return {
      type: 'outing',
      action: act.action,
      memo: act.memo || '',
      timeMs: timeRes.hasTime ? timeRes.ms : undefined
    };
  }

  if (act.type === 'meal') {
    const category = MEAL_ICON_MAP[act.category] ? act.category : '식사';
    const timeRes = resolveGeminiPointMs(act.time, nowMs, act.dateOffset || null);
    if (timeRes.hasTime && !timeRes.ok) {
      return { type: 'error', message: timeRes.message };
    }
    return {
      type: 'meal',
      category,
      icon: MEAL_ICON_MAP[category],
      note: act.note || category,
      summaryNote: act.note || '기록',
      timeMs: timeRes.hasTime && timeRes.ms ? timeRes.ms : undefined
    };
  }

  if (act.type === 'health') {
    const timeRes = resolveGeminiPointMs(act.time, nowMs, act.dateOffset || null);
    if (timeRes.hasTime && !timeRes.ok) {
      return { type: 'error', message: timeRes.message };
    }
    const base = {
      type: 'health',
      healthType: act.healthType,
      note: act.note || '',
      timeMs: timeRes.hasTime && timeRes.ms ? timeRes.ms : undefined
    };

    if (act.healthType === 'temp') {
      return { ...base, tempC: act.tempC };
    }
    if (act.healthType === 'bowel') {
      const subtype = BOWEL_ICON_MAP[act.subtype] ? act.subtype : '대변';
      return { ...base, subtype, icon: BOWEL_ICON_MAP[subtype] };
    }
    if (act.healthType === 'condition') {
      const tag = CONDITION_ICON_MAP[act.tag] ? act.tag : null;
      if (!tag) return null;
      return { ...base, tag, icon: CONDITION_ICON_MAP[tag] };
    }
    if (act.healthType === 'fever_med') {
      const medGroup = FEVER_MED_GROUPS[act.medGroup] ? act.medGroup : null;
      if (!medGroup) return null;
      return { ...base, medGroup, dose: act.dose || '' };
    }
    return null;
  }

  if (act.type === 'checklist' && act.text) {
    return { type: 'checklist', text: act.text };
  }

  return null;
}

async function executeSleepAction(sleepCmd, { whoSuffix, silentToast }) {
  if (!sleepCmd) return { committed: false, feedbackShown: false, feedbackMessage: '', undoEntry: null };
  if (sleepCmd.kind === 'error') {
    if (!silentToast) {
      showToast(sleepCmd.message, { type: 'error', durationMs: 4500 });
    }
    return { committed: false, feedbackShown: true, feedbackMessage: sleepCmd.message || '', undoEntry: null };
  }

  let res = null;
  let baseLabel = '';
  let detailText = '';
  let feedbackShown = false;
  let feedbackMessage = '';
  let undoEntry = null;
  const onUndoMeta = (meta) => {
    if (meta) undoEntry = meta;
  };

  if (sleepCmd.kind === 'start') {
    if (sleepCmd.hasExplicitTime) {
      res = await startSleepAt(sleepCmd.startMs, { whoSuffix, silentToast, onUndoMeta });
      baseLabel = undoEntry?.adjusted ? '수면 시작 수정' : '수면 시작';
    } else if (!appState.sleepState?.isSleeping) {
      res = await toggleSleep({ silentToast, onUndoMeta });
      baseLabel = undoEntry?.domain === 'sleep_end' ? '기상' : '수면 시작';
      if (undoEntry?.domain === 'sleep_end') {
        detailText = undoEntry.durationStr || '';
      }
    } else {
      feedbackMessage = `이미 ${appState.sleepState.startStr || ''}부터 수면 중이에요`;
      if (!silentToast) {
        showToast(feedbackMessage, { type: 'info', durationMs: 3500 });
      }
      feedbackShown = true;
    }
  } else if (sleepCmd.kind === 'end') {
    if (sleepCmd.hasExplicitTime) {
      res = await endSleepAt(sleepCmd.endMs, { whoSuffix, silentToast, onUndoMeta });
      baseLabel = '기상';
      detailText = undoEntry?.durationStr || '';
      if (!res) {
        feedbackShown = true;
        feedbackMessage = '진행 중인 수면이 없거나 기상 시간을 기록할 수 없어요.';
      }
    } else if (appState.sleepState?.isSleeping) {
      res = await toggleSleep({ silentToast, onUndoMeta });
      baseLabel = undoEntry?.domain === 'sleep_start' ? '수면 시작' : '기상';
      if (undoEntry?.domain !== 'sleep_start') {
        detailText = undoEntry?.durationStr || '';
      }
    } else {
      feedbackMessage = "진행 중인 수면이 없어요. '2시부터 4시까지 잤어'처럼 시작과 끝 시간을 함께 말씀해 주세요.";
      if (!silentToast) {
        showToast(feedbackMessage, { type: 'info', durationMs: 4500 });
      }
      feedbackShown = true;
    }
  } else if (sleepCmd.kind === 'range') {
    res = await recordSleepRange(sleepCmd.startMs, sleepCmd.endMs, { whoSuffix, silentToast, onUndoMeta });
    baseLabel = '수면';
    detailText = undoEntry?.durationStr || '';
    if (!res) {
      feedbackShown = true;
      feedbackMessage = '수면 구간 시간이 올바르지 않아 기록하지 못했어요.';
    }
  } else if (sleepCmd.kind === 'toggle') {
    res = await toggleSleep({ silentToast, onUndoMeta });
    baseLabel = undoEntry?.domain === 'sleep_end' ? '기상' : '수면 시작';
    if (undoEntry?.domain === 'sleep_end') {
      detailText = undoEntry.durationStr || '';
    }
  }

  const undoSummary = formatVoiceUndoLabel(baseLabel, undoEntry);
  const committedSummary = formatVoiceCommittedSummary(baseLabel, detailText, undoEntry);

  return {
    committed: Boolean(res),
    summary: committedSummary,
    shownOwnToast: Boolean(res) && !silentToast,
    feedbackShown,
    feedbackMessage,
    undoEntry: res && undoEntry ? { ...undoEntry, summary: undoSummary } : null
  };
}

async function executeHealthAction(act, { whoSuffix, silentToast }) {
  let undoEntry = null;
  const healthOpts = {
    note: act.note || '',
    whoSuffix,
    silentToast,
    onUndoMeta: (meta) => {
      if (meta) undoEntry = meta;
    },
    ...(act.timeMs ? { timeMs: act.timeMs } : {})
  };

  if (act.healthType === 'temp') {
    const res = await recordTemperature(act.tempC, healthOpts);
    if (!res) return { committed: false, feedbackShown: true, undoEntry: null };
    const tempLabel = Number.isFinite(Number(act.tempC)) ? `${Number(act.tempC).toFixed(1)}℃` : '';
    const baseLabel = `체온 ${tempLabel}`.trim();
    const undoSummary = formatVoiceUndoLabel(baseLabel, undoEntry);
    return {
      committed: true,
      summary: undoSummary,
      shownOwnToast: !silentToast,
      feedbackShown: false,
      undoEntry: undoEntry ? { ...undoEntry, summary: undoSummary } : null
    };
  }

  if (act.healthType === 'bowel') {
    const icon = act.icon || BOWEL_ICON_MAP[act.subtype] || '💩';
    const res = await recordBowel(act.subtype, icon, healthOpts);
    const undoSummary = formatVoiceUndoLabel(act.subtype, undoEntry);
    return {
      committed: Boolean(res),
      summary: undoSummary,
      shownOwnToast: Boolean(res) && !silentToast,
      feedbackShown: false,
      undoEntry: res && undoEntry ? { ...undoEntry, summary: undoSummary } : null
    };
  }

  if (act.healthType === 'condition') {
    const icon = act.icon || CONDITION_ICON_MAP[act.tag] || '🩺';
    const res = await recordCondition(act.tag, icon, healthOpts);
    const undoSummary = formatVoiceUndoLabel(act.tag, undoEntry);
    return {
      committed: Boolean(res),
      summary: undoSummary,
      shownOwnToast: Boolean(res) && !silentToast,
      feedbackShown: false,
      undoEntry: res && undoEntry ? { ...undoEntry, summary: undoSummary } : null
    };
  }

  if (act.healthType === 'fever_med') {
    const res = await recordFeverMed(act.medGroup, { ...healthOpts, dose: act.dose || '' });
    const medName = FEVER_MED_GROUPS[act.medGroup]?.name || '해열제';
    const baseLabel = `해열제(${medName})`;
    const undoSummary = formatVoiceUndoLabel(baseLabel, undoEntry);
    const dose = String(act.dose || '').trim();
    const committedSummary = dose ? `${undoSummary} ${dose}` : undoSummary;
    return {
      committed: Boolean(res),
      summary: committedSummary,
      shownOwnToast: Boolean(res) && !silentToast,
      feedbackShown: false,
      undoEntry: res && undoEntry ? { ...undoEntry, summary: undoSummary } : null
    };
  }

  return { committed: false, feedbackShown: false, undoEntry: null };
}

export async function executeVoiceActions(actions, { whoSuffix, source, headless = false }) {
  const validActions = (Array.isArray(actions) ? actions : []).filter(Boolean);
  const isAi = source === 'gemini';
  const isMultiAction = isAi && validActions.length >= 2;
  const silentToast = headless || isMultiAction;

  const committedSummaries = [];
  const undoEntries = [];
  const feedbackMessages = [];
  let singleTxShownToast = false;
  let feedbackShown = false;

  for (const act of validActions) {
    if (act.type === 'error') {
      if (!headless) {
        showToast(act.message, { type: 'error', durationMs: 4500 });
      }
      if (act.message) feedbackMessages.push(act.message);
      feedbackShown = true;
      continue;
    }

    if (act.type === 'schedule' && act.day) {
      const res = await applyVoiceScheduleUpdate(act.day, {
        extendedCare: act.extendedCare,
        parentVacation: act.parentVacation,
        isHoliday: act.isHoliday,
        parentStay: act.parentStay,
        note: act.note
      });
      if (res) {
        committedSummaries.push(`${act.day}요일 일정`);
        if (!isAi && !headless && act.localToast) {
          showToast(act.localToast, { type: 'success', durationMs: 5000 });
          singleTxShownToast = true;
        }
      }
      continue;
    }

    if (act.type === 'sleep') {
      const outcome = await executeSleepAction(act.sleepCmd, { whoSuffix, silentToast });
      if (outcome.committed) {
        committedSummaries.push(outcome.summary);
        if (outcome.undoEntry) undoEntries.push(outcome.undoEntry);
        if (outcome.shownOwnToast) singleTxShownToast = true;
      }
      if (outcome.feedbackShown) feedbackShown = true;
      if (outcome.feedbackMessage) feedbackMessages.push(outcome.feedbackMessage);
      continue;
    }

    if (act.type === 'daycare') {
      const isDropoff = act.action === 'drop_off';
      let undoMeta = null;
      const res = await recordDaycareAt(isDropoff, {
        timeMs: act.timeMs,
        whoSuffix,
        silentToast,
        onUndoMeta: (meta) => {
          if (meta) undoMeta = meta;
        }
      });
      if (res) {
        const baseLabel = isDropoff ? '등원' : '하원';
        const undoSummary = formatVoiceUndoLabel(baseLabel, undoMeta);
        committedSummaries.push(undoSummary);
        if (undoMeta) undoEntries.push({ ...undoMeta, summary: undoSummary });
        if (!silentToast) singleTxShownToast = true;
      } else {
        if (!silentToast) feedbackShown = true;
        feedbackMessages.push(isDropoff ? '등원 기록을 저장하지 못했어요.' : '하원 기록을 저장하지 못했어요.');
      }
      continue;
    }

    if (act.type === 'outing') {
      const isStart = act.action === 'start';
      let undoMeta = null;
      const res = await recordOutingAt(isStart, act.memo || '', {
        timeMs: act.timeMs,
        whoSuffix,
        silentToast,
        onUndoMeta: (meta) => {
          if (meta) undoMeta = meta;
        }
      });
      if (res) {
        const baseLabel = isStart ? '외출' : '외출 복귀';
        const undoSummary = formatVoiceUndoLabel(baseLabel, undoMeta);
        const committedSummary = formatVoiceCommittedSummary(baseLabel, act.memo || '', undoMeta);
        committedSummaries.push(committedSummary);
        if (undoMeta) undoEntries.push({ ...undoMeta, summary: undoSummary });
        if (!silentToast) singleTxShownToast = true;
      } else {
        if (!silentToast) feedbackShown = true;
        feedbackMessages.push(isStart ? '외출 기록을 저장하지 못했어요.' : '외출 복귀 기록을 저장하지 못했어요.');
      }
      continue;
    }

    if (act.type === 'meal') {
      const dt = act.timeMs ? new Date(act.timeMs) : null;
      const timeStr = dt ? formatTimeFromDate(dt) : '';
      const dateKey = dt ? buildDateKey(dt) : undefined;
      const icon = act.icon || MEAL_ICON_MAP[act.category] || '🍚';
      let undoMeta = null;
      const res = await recordMealWithNote(act.category, icon, act.note, timeStr, {
        dateKey,
        whoSuffix,
        silentToast,
        onUndoMeta: (meta) => {
          if (meta) undoMeta = meta;
        }
      });
      if (res) {
        const undoSummary = formatVoiceUndoLabel(act.category, undoMeta);
        const committedSummary = formatVoiceCommittedSummary(
          act.category,
          act.summaryNote || act.note || '',
          undoMeta
        );
        committedSummaries.push(committedSummary);
        if (undoMeta) undoEntries.push({ ...undoMeta, summary: undoSummary });
        if (!silentToast) singleTxShownToast = true;
      }
      continue;
    }

    if (act.type === 'health') {
      const outcome = await executeHealthAction(act, { whoSuffix, silentToast });
      if (outcome.committed) {
        committedSummaries.push(outcome.summary);
        if (outcome.undoEntry) undoEntries.push(outcome.undoEntry);
        if (outcome.shownOwnToast) singleTxShownToast = true;
      }
      if (outcome.feedbackShown) {
        feedbackShown = true;
        if (act.healthType === 'temp') {
          feedbackMessages.push('체온 값이 올바르지 않아 기록하지 못했어요.');
        }
      }
      continue;
    }

    if (act.type === 'checklist' && act.text) {
      let undoMeta = null;
      const res = await addChecklistEntry(act.text, {
        whoSuffix,
        onUndoMeta: (meta) => {
          if (meta) undoMeta = meta;
        }
      });
      if (res) {
        committedSummaries.push(`체크리스트: ${act.text}`);
        if (undoMeta) undoEntries.push({ ...undoMeta, summary: '체크리스트' });
        if (!isAi && !headless && act.localToast) {
          showToast(act.localToast, { type: 'success', durationMs: 4000 });
          singleTxShownToast = true;
        }
      }
    }
  }

  const ok = committedSummaries.length > 0;
  let message = '';
  if (ok) {
    message = committedSummaries.join(' · ');
  } else if (feedbackMessages.length > 0) {
    message = feedbackMessages[0];
  } else {
    message = '음성에서 기록할 내용을 찾지 못했습니다. 다시 말씀해 주세요.';
  }

  if (isAi && !headless) {
    if (ok) {
      if (isMultiAction || !singleTxShownToast) {
        showToast(`AI 음성 기록 완료: ${message}`, { type: 'success', durationMs: 5000 });
      }
    } else if (!feedbackShown) {
      showToast(message, { type: 'info', durationMs: 4500 });
    }
  }

  return { ok, committedSummaries, message, undoEntries };
}

export function handleVoiceTranscript(rawText) {
  const intent = parseVoiceIntent(rawText);
  if (!intent) return Promise.resolve({ ok: false, committedSummaries: [], message: '', undoEntries: [] });
  const normalized = normalizeLocalIntent(intent, rawText);
  return executeVoiceActions(normalized, { whoSuffix: '(음성)', source: 'local' });
}

export async function applyGeminiActions(actions, options = {}) {
  const nowMs = Date.now();
  const rawList = Array.isArray(actions) ? actions : [];
  const normalized = rawList
    .map(act => normalizeGeminiAction(act, nowMs))
    .filter(Boolean);
  return executeVoiceActions(normalized, {
    whoSuffix: '(AI음성)',
    source: 'gemini',
    headless: Boolean(options?.headless)
  });
}
