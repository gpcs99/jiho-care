import { appState, getCurrentRole, saveState, weekDates } from '../state.js';
import { showToast } from '../ui/toast.js';
import { buildDateKey, formatTimeFromDate, toTimeInputValue } from '../utils.js';
import { recordDaycareAt, recordOutingAt } from './daycare.js';
import { recordBowel, recordCondition, recordFeverMed, recordTemperature } from './health.js';
import { BOWEL_ICON_MAP, CONDITION_ICON_MAP, FEVER_MED_GROUPS } from './healthHelpers.js';
import { recordMealWithNote } from './meal.js';
import { endSleepAt, recordSleepRange, startSleepAt, toggleSleep } from './sleep.js';
import { resolveGeminiSleepAction } from './sleepVoice.js';
import { parseVoiceIntent } from './voiceIntent.js';
import { resolveGeminiPointMs } from './voiceTime.js';

export function handleVoiceTranscript(rawText) {
  const intent = parseVoiceIntent(rawText);
  if (!intent) return;

  if (intent.kind === 'error') {
    showToast(intent.message, { type: 'error', durationMs: 4500 });
    return;
  }

  // 1. 요일 일정 메모 및 연장보육/휴원/방문 체크 (월~일)
  if (intent.kind === 'schedule') {
    const targetDayChar = intent.dayChar;
    const text = intent.text;
    const targetWeekDay = weekDates.find(w => w.dayName === targetDayChar);
    if (targetWeekDay && appState.schedules[targetWeekDay.key]) {
      const sched = appState.schedules[targetWeekDay.key];
      if (/연장\s*보육|연장/.test(text)) sched.extendedCare = true;
      if (/휴가/.test(text)) sched.parentVacation = true;
      if (/휴원/.test(text)) sched.isHoliday = true;
      if (/부모님\s*방문|조부모님\s*방문|방문/.test(text)) sched.parentStay = true;
      sched.note = sched.note ? `${sched.note} / ${text}` : text;
      saveState([`schedules.${targetWeekDay.key}`]);
      showToast(`${targetDayChar}요일 일정에 반영됨: ${text}`, { type: 'success', durationMs: 5000 });
      return;
    }
  }

  // 2. 수면 시작/끝/구간 (시각 파싱 포함)
  if (intent.kind === 'sleep') {
    const { sleepCmd } = intent;
    if (sleepCmd.kind === 'error') {
      showToast(sleepCmd.message, { type: 'error', durationMs: 4500 });
      return;
    }
    if (sleepCmd.kind === 'start') {
      if (sleepCmd.hasExplicitTime) {
        startSleepAt(sleepCmd.startMs, { whoSuffix: '(음성)' });
      } else if (!appState.sleepState?.isSleeping) {
        toggleSleep();
      } else {
        showToast(`이미 ${appState.sleepState.startStr || ''}부터 수면 중이에요`, { type: 'info', durationMs: 3500 });
      }
      return;
    }
    if (sleepCmd.kind === 'end') {
      if (sleepCmd.hasExplicitTime) {
        endSleepAt(sleepCmd.endMs, { whoSuffix: '(음성)' });
      } else if (appState.sleepState?.isSleeping) {
        toggleSleep();
      } else {
        showToast("진행 중인 수면이 없어요. '2시부터 4시까지 잤어'처럼 시작과 끝 시간을 함께 말씀해 주세요.", { type: 'info', durationMs: 4500 });
      }
      return;
    }
    if (sleepCmd.kind === 'range') {
      recordSleepRange(sleepCmd.startMs, sleepCmd.endMs, { whoSuffix: '(음성)' });
      return;
    }
    if (sleepCmd.kind === 'toggle') {
      toggleSleep();
      return;
    }
    return;
  }

  // 3. 등원 / 하원
  if (intent.kind === 'daycare') {
    recordDaycareAt(intent.action === 'drop_off', {
      timeMs: intent.hasExplicitTime ? intent.timeMs : undefined,
      whoSuffix: '(음성)'
    });
    return;
  }

  // 4. 외출 시작 / 복귀
  if (intent.kind === 'outing') {
    recordOutingAt(intent.action === 'start', intent.memo || '', {
      timeMs: intent.hasExplicitTime ? intent.timeMs : undefined,
      whoSuffix: '(음성)'
    });
    return;
  }

  // 5. 식사·우유·간식·약·영양제
  if (intent.kind === 'meal') {
    if (intent.hasExplicitTime && intent.timeMs) {
      const dt = new Date(intent.timeMs);
      recordMealWithNote(intent.category, intent.icon, intent.note, formatTimeFromDate(dt), {
        dateKey: buildDateKey(dt),
        whoSuffix: '(음성)'
      });
    } else {
      recordMealWithNote(intent.category, intent.icon, intent.note, '', {
        whoSuffix: '(음성)'
      });
    }
    return;
  }

  // 6. 건강 (체온 · 해열제 계열 · 배변 · 컨디션)
  if (intent.kind === 'health') {
    const healthOpts = {
      note: intent.note,
      whoSuffix: '(음성)',
      ...(intent.hasExplicitTime && intent.timeMs ? { timeMs: intent.timeMs } : {})
    };
    if (intent.healthType === 'temp') {
      recordTemperature(intent.tempC, healthOpts);
      return;
    }
    if (intent.healthType === 'fever_med') {
      recordFeverMed(intent.medGroup, { ...healthOpts, dose: intent.dose });
      return;
    }
    if (intent.healthType === 'bowel') {
      recordBowel(intent.subtype, intent.icon, healthOpts);
      return;
    }
    if (intent.healthType === 'condition') {
      recordCondition(intent.tag, intent.icon, healthOpts);
      return;
    }
  }

  // 7. 그 외 일반 메모는 공지 & 준비물 체크리스트에 등록
  const fallbackText = intent.text || String(rawText || '').trim();
  if (!fallbackText) return;
  if (!appState.checklist) appState.checklist = [];
  appState.checklist.unshift({
    id: Date.now(),
    text: fallbackText,
    done: false,
    author: `${getCurrentRole()}(음성)`
  });
  saveState(['checklist']);
  showToast(`📋 준비물 메모 등록됨: ${fallbackText}`, { type: 'success', durationMs: 4000 });
}

const GEMINI_KEY_STORAGE = 'jiho_gemini_api_key';
const GEMINI_MODELS = ['gemini-2.5-flash-lite', 'gemini-2.5-flash'];
const MAX_RECORDING_MS = 60000;

let activeRecorder = null;
let activeRecognition = null;
let activeNativeRecording = false;
let nativeBridgeBound = false;
let recordingTimer = null;

export function configureGeminiKey() {
  const current = appState.geminiApiKey || localStorage.getItem(GEMINI_KEY_STORAGE) || '';
  const masked = current ? `현재 키: ${current.slice(0, 6)}...${current.slice(-4)}\n` : '현재 등록된 키가 없습니다.\n';
  const input = prompt(
    `${masked}Google AI Studio에서 발급받은 Gemini API 키를 입력하세요.\n(비우고 확인을 누르면 키가 삭제되어 기본 브라우저 음성 인식으로 동작합니다)`,
    current
  );
  if (input === null) return;
  const trimmed = input.trim();
  if (trimmed) {
    appState.geminiApiKey = trimmed;
    localStorage.setItem(GEMINI_KEY_STORAGE, trimmed);
    saveState(['geminiApiKey']);
    showToast('Gemini API 키가 저장되었습니다. 모든 기기(가족)에 자동 공유됩니다.', { type: 'success', durationMs: 4500 });
  } else {
    delete appState.geminiApiKey;
    localStorage.removeItem(GEMINI_KEY_STORAGE);
    saveState(['geminiApiKey']);
    showToast('Gemini API 키가 삭제되었습니다. 기본 브라우저 음성 인식으로 동작합니다.', { type: 'info', durationMs: 4500 });
  }
}

function setVoiceBtnText(text) {
  const btnText = document.getElementById('voiceBtnText');
  if (btnText) btnText.textContent = text;
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const base64 = result.split(',')[1];
      if (base64) resolve(base64);
      else reject(new Error('Failed to encode audio'));
    };
    reader.onerror = () => reject(reader.error || new Error('FileReader error'));
    reader.readAsDataURL(blob);
  });
}

async function analyzeAudioWithGemini(audioBlob, apiKey) {
  const base64Audio = await blobToBase64(audioBlob);
  const rawMime = audioBlob.type || 'audio/webm';
  const mimeType = rawMime.split(';')[0].trim();
  return analyzeInlineAudioWithGemini(base64Audio, mimeType, apiKey);
}

async function analyzeInlineAudioWithGemini(base64Audio, mimeType, apiKey) {

  const nowDate = new Date();
  const currentLocalDateTime = `${buildDateKey(nowDate)} ${toTimeInputValue(nowDate.getTime())}`;

  const systemPrompt = `<role>
당신은 육아/돌봄 기록 앱(지호케어)의 음성 비서입니다.
</role>

<context>
현재 기준 시각: ${currentLocalDateTime}
</context>

<instructions>
사용자의 한국어 음성을 듣고, 해당하는 돌봄 기록을 JSON 배열로 추출하세요.
여러 지시가 섞여 있으면 각각 별도의 객체로 분리하세요.
상대 시간("30분 전에 대변 봤어")이나 오전/오후 생략("7시에 대변 봤어")은 현재 기준 시각을 바탕으로 24시간 "HH:MM" 형식으로 변환하세요.
어제/전날 발화면 dateOffset에 "yesterday"를, 오늘 명시 시 "today"를 넣으세요.

지원하는 액션 타입:
1. 요일 일정 (type: "schedule"): day("월"|"화"|"수"|"목"|"금"|"토"|"일"), extendedCare(boolean), parentVacation(boolean), isHoliday(boolean), parentStay(boolean), note(string)
2. 수면 (type: "sleep"): action("start"|"end"|"range"|"toggle"), time(시작 시각 또는 end일 때 기상 시각, "HH:MM" 24시간 형식, 언급 시만), endTime(range일 때 기상 시각, "HH:MM" 24시간 형식), dateOffset("today"|"yesterday", 선택)
3. 등원/하원 (type: "daycare"): action("drop_off"|"pick_up"), time("HH:MM" 24시간 형식, 언급 시만), dateOffset("today"|"yesterday", 선택)
4. 외출 (type: "outing"): action("start"|"end"), memo(외출 장소/목적, 있으면), time("HH:MM" 24시간 형식, 언급 시만), dateOffset("today"|"yesterday", 선택)
5. 식사/수유/약/간식 (type: "meal"): category("식사"|"우유"|"간식·기타"|"약"|"영양제"), note(내용, 예: "우유 150ml"), time("HH:MM" 24시간 형식, 언급된 경우만), dateOffset("today"|"yesterday", 선택)
   - 계열이 불명확한 일반 감기약/해열제는 meal(category: "약")으로 기록하세요.
6. 건강 (type: "health"): healthType("temp"|"bowel"|"condition"|"fever_med"), time("HH:MM" 24시간 형식, 언급 시만), dateOffset("today"|"yesterday", 선택), note(선택)
   - 체온(healthType: "temp"): tempC(숫자, 예: 38.2)
   - 배변(healthType: "bowel"): subtype("대변"|"소변"|"묽은변")
   - 컨디션(healthType: "condition"): tag("콧물"|"기침"|"보챔"|"구토"|"컨디션 좋음")
   - 해열제(healthType: "fever_med"): medGroup("acetaminophen"|"ibuprofen"), dose(예: "5ml", 있으면)
     * 타이레놀/세토펜/아세트아미노펜/빨간 챔프/콜대원 키즈 펜 → "acetaminophen"
     * 부루펜/맥시부펜/이부프로펜/덱시부프로펜/이지엔/파란 챔프/콜대원 키즈 이부 → "ibuprofen"
7. 그 외 일반 메모/준비물 (type: "checklist"): text(메모 내용)
</instructions>

<examples>
입력: "우유 150ml 먹고 지금 낮잠 시작했어"
출력: [{"type":"meal","category":"우유","note":"우유 150ml"},{"type":"sleep","action":"start"}]

입력: "밤 10시에 자서 아침 7시에 일어났어"
출력: [{"type":"sleep","action":"range","time":"22:00","endTime":"07:00"}]

입력: "지호 7시에 대변 봤어" (현재 19:49 기준)
출력: [{"type":"health","healthType":"bowel","subtype":"대변","time":"19:00","note":"지호 7시에 대변 봤어"}]

입력: "30분 전에 체온 38.2도였고 타이레놀 5ml 먹었어" (현재 19:49 기준)
출력: [{"type":"health","healthType":"temp","tempC":38.2,"time":"19:19"},{"type":"health","healthType":"fever_med","medGroup":"acetaminophen","dose":"5ml","time":"19:19"}]

입력: "아침 9시에 등원했고 오후 2시에 공원 외출했어"
출력: [{"type":"daycare","action":"drop_off","time":"09:00"},{"type":"outing","action":"start","memo":"공원","time":"14:00"}]

입력: "수요일은 연장보육이고 물티슈 챙겨야 해"
출력: [{"type":"schedule","day":"수","extendedCare":true},{"type":"checklist","text":"물티슈 챙기기"}]
</examples>`;

  const requestBody = JSON.stringify({
    systemInstruction: {
      parts: [{ text: systemPrompt }]
    },
    contents: [
      {
        parts: [
          { inlineData: { mimeType, data: base64Audio } }
        ]
      }
    ],
    generationConfig: {
      temperature: 0.1,
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            type: { type: 'STRING', enum: ['schedule', 'sleep', 'daycare', 'outing', 'meal', 'health', 'checklist'] },
            day: { type: 'STRING', enum: ['월', '화', '수', '목', '금', '토', '일'] },
            extendedCare: { type: 'BOOLEAN' },
            parentVacation: { type: 'BOOLEAN' },
            isHoliday: { type: 'BOOLEAN' },
            parentStay: { type: 'BOOLEAN' },
            note: { type: 'STRING' },
            action: { type: 'STRING', enum: ['start', 'end', 'range', 'toggle', 'drop_off', 'pick_up'] },
            memo: { type: 'STRING' },
            category: { type: 'STRING', enum: ['식사', '우유', '간식·기타', '약', '영양제'] },
            healthType: { type: 'STRING', enum: ['temp', 'bowel', 'condition', 'fever_med'] },
            tempC: { type: 'NUMBER' },
            subtype: { type: 'STRING', enum: ['대변', '소변', '묽은변'] },
            tag: { type: 'STRING', enum: ['콧물', '기침', '보챔', '구토', '컨디션 좋음'] },
            medGroup: { type: 'STRING', enum: ['acetaminophen', 'ibuprofen'] },
            dose: { type: 'STRING' },
            time: { type: 'STRING' },
            endTime: { type: 'STRING' },
            dateOffset: { type: 'STRING', enum: ['today', 'yesterday'] },
            text: { type: 'STRING' }
          },
          required: ['type']
        }
      }
    }
  });

  let lastError = null;
  for (let i = 0; i < GEMINI_MODELS.length; i++) {
    const model = GEMINI_MODELS[i];
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey
        },
        body: requestBody
      }
    );

    if (!response.ok) {
      let detail = '';
      try {
        const errJson = await response.json();
        detail = errJson?.error?.message || '';
      } catch (_) {}
      const err = new Error(`Gemini API error: ${response.status}${detail ? ` (${detail})` : ''}`);
      lastError = err;
      const isModelUnsupported =
        response.status === 404 ||
        /not found|not supported|unsupported|deprecated|unknown model/i.test(detail);
      if (isModelUnsupported && i < GEMINI_MODELS.length - 1) {
        console.warn(`Gemini 모델(${model}) 미지원(${response.status}), 폴백 모델(${GEMINI_MODELS[i + 1]})로 재시도합니다.`);
        continue;
      }
      throw err;
    }

    const data = await response.json();
    const rawJson = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawJson) throw new Error('Empty Gemini response');

    const actions = JSON.parse(rawJson);
    return Array.isArray(actions) ? actions : [actions];
  }

  throw lastError || new Error('Gemini API error');
}

async function applyGeminiActions(actions) {
  const nowMs = Date.now();
  const validActions = (Array.isArray(actions) ? actions : []).filter(act => act && act.type);
  const isMultiAction = validActions.length >= 2;
  const silentToast = isMultiAction;

  const committedSummaries = [];
  let singleTxShownToast = false;
  let feedbackShown = false;

  for (const act of validActions) {
    if (act.type === 'schedule' && act.day) {
      const targetWeekDay = weekDates.find(w => w.dayName === act.day);
      if (targetWeekDay && appState.schedules[targetWeekDay.key]) {
        const sched = appState.schedules[targetWeekDay.key];
        if (act.extendedCare) sched.extendedCare = true;
        if (act.parentVacation) sched.parentVacation = true;
        if (act.isHoliday) sched.isHoliday = true;
        if (act.parentStay) sched.parentStay = true;
        if (act.note) sched.note = sched.note ? `${sched.note} / ${act.note}` : act.note;
        saveState([`schedules.${targetWeekDay.key}`]);
        committedSummaries.push(`${act.day}요일 일정`);
      }
      continue;
    }

    if (act.type === 'sleep') {
      const sleepCmd = resolveGeminiSleepAction(act, nowMs);
      if (!sleepCmd) continue;
      if (sleepCmd.kind === 'error') {
        showToast(sleepCmd.message, { type: 'error', durationMs: 4500 });
        feedbackShown = true;
        continue;
      }

      let res = null;
      let label = '';
      if (sleepCmd.kind === 'start') {
        if (sleepCmd.hasExplicitTime) {
          label = appState.sleepState?.isSleeping ? '수면 시작 시간 수정' : '수면 시작';
          res = await startSleepAt(sleepCmd.startMs, { whoSuffix: '(AI음성)', silentToast });
        } else if (!appState.sleepState?.isSleeping) {
          label = '수면 시작';
          res = await toggleSleep({ silentToast });
        } else {
          if (!silentToast) {
            showToast(`이미 ${appState.sleepState.startStr || ''}부터 수면 중이에요`, { type: 'info', durationMs: 3500 });
          }
          feedbackShown = true;
        }
      } else if (sleepCmd.kind === 'end') {
        if (sleepCmd.hasExplicitTime) {
          label = '수면 끝';
          res = await endSleepAt(sleepCmd.endMs, { whoSuffix: '(AI음성)', silentToast });
          if (!res) feedbackShown = true;
        } else if (appState.sleepState?.isSleeping) {
          label = '수면 끝';
          res = await toggleSleep({ silentToast });
        } else {
          if (!silentToast) {
            showToast("진행 중인 수면이 없어요. '2시부터 4시까지 잤어'처럼 시작과 끝 시간을 함께 말씀해 주세요.", { type: 'info', durationMs: 4500 });
          }
          feedbackShown = true;
        }
      } else if (sleepCmd.kind === 'range') {
        label = '수면 구간 기록';
        res = await recordSleepRange(sleepCmd.startMs, sleepCmd.endMs, { whoSuffix: '(AI음성)', silentToast });
        if (!res) feedbackShown = true;
      } else if (sleepCmd.kind === 'toggle') {
        label = appState.sleepState?.isSleeping ? '수면 끝' : '수면 시작';
        res = await toggleSleep({ silentToast });
      }

      if (res) {
        committedSummaries.push(label);
        if (!silentToast) singleTxShownToast = true;
      }
      continue;
    }

    if (act.type === 'daycare') {
      if (act.action !== 'drop_off' && act.action !== 'pick_up') continue;
      const timeRes = resolveGeminiPointMs(act.time, nowMs, act.dateOffset || null);
      if (timeRes.hasTime && !timeRes.ok) {
        showToast(timeRes.message, { type: 'error', durationMs: 4500 });
        feedbackShown = true;
        continue;
      }
      const isDropoff = act.action === 'drop_off';
      const res = await recordDaycareAt(isDropoff, {
        timeMs: timeRes.hasTime ? timeRes.ms : undefined,
        whoSuffix: '(AI음성)',
        silentToast
      });
      if (res) {
        committedSummaries.push(isDropoff ? '등원' : '하원');
        if (!silentToast) singleTxShownToast = true;
      } else if (!silentToast) {
        feedbackShown = true;
      }
      continue;
    }

    if (act.type === 'outing') {
      if (act.action !== 'start' && act.action !== 'end') continue;
      const timeRes = resolveGeminiPointMs(act.time, nowMs, act.dateOffset || null);
      if (timeRes.hasTime && !timeRes.ok) {
        showToast(timeRes.message, { type: 'error', durationMs: 4500 });
        feedbackShown = true;
        continue;
      }
      const isStart = act.action === 'start';
      const res = await recordOutingAt(isStart, act.memo || '', {
        timeMs: timeRes.hasTime ? timeRes.ms : undefined,
        whoSuffix: '(AI음성)',
        silentToast
      });
      if (res) {
        committedSummaries.push(isStart ? '외출' : '외출 복귀');
        if (!silentToast) singleTxShownToast = true;
      } else if (!silentToast) {
        feedbackShown = true;
      }
      continue;
    }

    if (act.type === 'meal') {
      const iconMap = {
        '영양제': '🌿',
        '우유': '🍼',
        '약': '💊',
        '간식·기타': '🍪',
        '식사': '🍚'
      };
      const category = iconMap[act.category] ? act.category : '식사';
      const timeRes = resolveGeminiPointMs(act.time, nowMs, act.dateOffset || null);
      if (timeRes.hasTime && !timeRes.ok) {
        showToast(timeRes.message, { type: 'error', durationMs: 4500 });
        feedbackShown = true;
        continue;
      }
      const dt = timeRes.hasTime && timeRes.ms ? new Date(timeRes.ms) : null;
      const timeStr = dt ? formatTimeFromDate(dt) : '';
      const dateKey = dt ? buildDateKey(dt) : undefined;
      const res = await recordMealWithNote(category, iconMap[category], act.note || category, timeStr, {
        dateKey,
        whoSuffix: '(AI음성)',
        silentToast
      });
      if (res) {
        committedSummaries.push(`${category}(${act.note || '기록'})`);
        if (!silentToast) singleTxShownToast = true;
      }
      continue;
    }

    if (act.type === 'health') {
      const timeRes = resolveGeminiPointMs(act.time, nowMs, act.dateOffset || null);
      if (timeRes.hasTime && !timeRes.ok) {
        showToast(timeRes.message, { type: 'error', durationMs: 4500 });
        feedbackShown = true;
        continue;
      }
      const healthOpts = {
        note: act.note || '',
        whoSuffix: '(AI음성)',
        silentToast,
        ...(timeRes.hasTime && timeRes.ms ? { timeMs: timeRes.ms } : {})
      };

      if (act.healthType === 'temp') {
        const res = await recordTemperature(act.tempC, healthOpts);
        if (res) {
          const tempLabel = Number.isFinite(Number(act.tempC)) ? `${Number(act.tempC).toFixed(1)}℃` : '';
          committedSummaries.push(`체온 ${tempLabel}`.trim());
          if (!silentToast) singleTxShownToast = true;
        } else {
          feedbackShown = true;
        }
      } else if (act.healthType === 'bowel') {
        const subtype = BOWEL_ICON_MAP[act.subtype] ? act.subtype : '대변';
        const res = await recordBowel(subtype, BOWEL_ICON_MAP[subtype], healthOpts);
        if (res) {
          committedSummaries.push(subtype);
          if (!silentToast) singleTxShownToast = true;
        }
      } else if (act.healthType === 'condition') {
        const tag = CONDITION_ICON_MAP[act.tag] ? act.tag : null;
        if (!tag) continue;
        const res = await recordCondition(tag, CONDITION_ICON_MAP[tag], healthOpts);
        if (res) {
          committedSummaries.push(tag);
          if (!silentToast) singleTxShownToast = true;
        }
      } else if (act.healthType === 'fever_med') {
        const medGroup = FEVER_MED_GROUPS[act.medGroup] ? act.medGroup : null;
        if (!medGroup) continue;
        const res = await recordFeverMed(medGroup, { ...healthOpts, dose: act.dose || '' });
        if (res) {
          committedSummaries.push(`해열제(${FEVER_MED_GROUPS[medGroup].name})`);
          if (!silentToast) singleTxShownToast = true;
        }
      }
      continue;
    }

    if (act.type === 'checklist' && act.text) {
      if (!appState.checklist) appState.checklist = [];
      appState.checklist.unshift({
        id: Date.now() + Math.floor(Math.random() * 1000),
        text: act.text,
        done: false,
        author: `${getCurrentRole()}(AI음성)`
      });
      saveState(['checklist']);
      committedSummaries.push(`체크리스트: ${act.text}`);
    }
  }

  if (committedSummaries.length > 0) {
    if (isMultiAction || !singleTxShownToast) {
      showToast(`AI 음성 기록 완료: ${committedSummaries.join(' · ')}`, { type: 'success', durationMs: 5000 });
    }
  } else if (!feedbackShown) {
    showToast('음성에서 기록할 내용을 찾지 못했습니다. 다시 말씀해 주세요.', { type: 'info', durationMs: 4500 });
  }
}

function stopActiveRecognition() {
  if (!activeRecognition) return;
  try {
    activeRecognition.abort();
  } catch (_) {}
  activeRecognition = null;
}

function startWebSpeechFallback() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    showToast('현재 브라우저에서는 음성 인식을 지원하지 않습니다. 스마트폰 크롬 또는 사파리에서 이용해 주세요.', { type: 'error', durationMs: 5000 });
    return;
  }
  stopActiveRecognition();
  const recognition = new SpeechRecognition();
  activeRecognition = recognition;
  recognition.lang = 'ko-KR';
  recognition.interimResults = false;

  setVoiceBtnText('말씀하세요... 듣고 있어요 🎙️');

  recognition.onresult = (event) => {
    const transcript = event.results[0][0].transcript;
    handleVoiceTranscript(transcript);
  };

  recognition.onerror = () => {
    showToast('음성을 인식하지 못했습니다. 다시 한 번 말씀해 주세요.', { type: 'error', durationMs: 4500 });
  };

  recognition.onend = () => {
    if (activeRecognition === recognition) activeRecognition = null;
    setVoiceBtnText('터치하고 말씀하세요 (음성 입력)');
  };

  recognition.start();
}

function bindNativeAudioCallbacks() {
  if (nativeBridgeBound) return;
  nativeBridgeBound = true;

  window.__onNativeAudioStarted = () => {
    activeNativeRecording = true;
    setVoiceBtnText('녹음 중... (완료 시 다시 터치 / 최대 60초) 🔴');
  };

  window.__onNativeAudioResult = async (base64Audio, mimeType) => {
    activeNativeRecording = false;
    const apiKey = appState.geminiApiKey || localStorage.getItem(GEMINI_KEY_STORAGE);
    if (!apiKey || !base64Audio) {
      setVoiceBtnText('터치하고 말씀하세요 (음성 입력)');
      return;
    }

    setVoiceBtnText('AI가 음성을 분석하고 있어요... ⏳');
    try {
      const actions = await analyzeInlineAudioWithGemini(base64Audio, mimeType || 'audio/mp4', apiKey);
      await applyGeminiActions(actions);
    } catch (err) {
      console.warn('Gemini 음성 분석 실패, 기본 음성 인식으로 전환합니다:', err);
      showToast(`AI 분석 실패로 기본 음성 인식으로 전환합니다. (${err?.message || '알 수 없는 오류'})`, { type: 'error', durationMs: 5000 });
      startWebSpeechFallback();
      return;
    }
    setVoiceBtnText('터치하고 말씀하세요 (음성 입력)');
  };

  window.__onNativeAudioError = (message) => {
    activeNativeRecording = false;
    const detail = message || '알 수 없는 오류';
    showToast(`AI 마이크 녹음 실패(${detail})로 기본 음성 인식으로 전환합니다.`, { type: 'error', durationMs: 5000 });
    startWebSpeechFallback();
  };
}

export async function startVoiceInput() {
  const nativeAudio = window.JihoNativeAudio;
  const hasNativeAudio = Boolean(nativeAudio && typeof nativeAudio.isAvailable === 'function' && nativeAudio.isAvailable());
  if (hasNativeAudio) {
    bindNativeAudioCallbacks();
    if (activeNativeRecording || (typeof nativeAudio.isRecording === 'function' && nativeAudio.isRecording())) {
      activeNativeRecording = false;
      setVoiceBtnText('AI가 음성을 분석하고 있어요... ⏳');
      nativeAudio.stopRecording();
      return;
    }
  }

  // 녹음 중이면 다시 눌러서 즉시 종료 및 전송
  if (activeRecorder && activeRecorder.state === 'recording') {
    clearTimeout(recordingTimer);
    activeRecorder.stop();
    return;
  }

  const apiKey = appState.geminiApiKey || localStorage.getItem(GEMINI_KEY_STORAGE);
  if (!apiKey) {
    startWebSpeechFallback();
    return;
  }

  if (hasNativeAudio) {
    stopActiveRecognition();
    nativeAudio.startRecording();
    return;
  }

  if (!navigator.mediaDevices?.getUserMedia) {
    showToast('AI 녹음 미지원(getUserMedia 없음)으로 기본 음성 인식으로 전환합니다.', { type: 'info', durationMs: 4500 });
    startWebSpeechFallback();
    return;
  }
  if (typeof MediaRecorder === 'undefined') {
    showToast('AI 녹음 미지원(MediaRecorder 없음)으로 기본 음성 인식으로 전환합니다.', { type: 'info', durationMs: 4500 });
    startWebSpeechFallback();
    return;
  }

  stopActiveRecognition();
  let stream = null;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const chunks = [];
    const recorder = new MediaRecorder(stream);
    activeRecorder = recorder;

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    recorder.onstop = async () => {
      clearTimeout(recordingTimer);
      stream.getTracks().forEach(t => t.stop());
      activeRecorder = null;

      if (chunks.length === 0) {
        setVoiceBtnText('터치하고 말씀하세요 (음성 입력)');
        return;
      }

      setVoiceBtnText('AI가 음성을 분석하고 있어요... ⏳');
      try {
        const audioBlob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        const actions = await analyzeAudioWithGemini(audioBlob, apiKey);
        await applyGeminiActions(actions);
      } catch (err) {
        console.warn('Gemini 음성 분석 실패, 기본 음성 인식으로 전환합니다:', err);
        showToast(`AI 분석 실패로 기본 음성 인식으로 전환합니다. (${err?.message || '알 수 없는 오류'})`, { type: 'error', durationMs: 5000 });
        startWebSpeechFallback();
        return;
      }
      setVoiceBtnText('터치하고 말씀하세요 (음성 입력)');
    };

    recorder.start();
    setVoiceBtnText('녹음 중... (완료 시 다시 터치 / 최대 60초) 🔴');
    recordingTimer = setTimeout(() => {
      if (recorder.state === 'recording') recorder.stop();
    }, MAX_RECORDING_MS);
  } catch (err) {
    if (stream) {
      stream.getTracks().forEach(t => t.stop());
    }
    activeRecorder = null;
    console.warn('마이크 녹음 시작 실패, 기본 음성 인식으로 전환합니다:', err);
    const errDetail = [err?.name, err?.message].filter(Boolean).join(': ') || '알 수 없는 오류';
    const toastMsg = err?.name === 'NotReadableError'
      ? '다른 앱/음성 인식이 마이크를 사용 중이라(NotReadableError) 기본 음성 인식으로 전환합니다.'
      : `AI 마이크 녹음 실패(${errDetail})로 기본 음성 인식으로 전환합니다.`;
    showToast(toastMsg, { type: 'error', durationMs: 5000 });
    startWebSpeechFallback();
  }
}
