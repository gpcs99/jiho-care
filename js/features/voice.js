import { appState, getCurrentRole, saveState, weekDates } from '../state.js';
import { parseVoiceTime } from '../utils.js';
import { extractOutingMemo, recordAction, toggleDaycare, toggleOuting } from './daycare.js';
import { recordMealWithNote } from './meal.js';
import { toggleSleep } from './sleep.js';

export function handleVoiceTranscript(rawText) {
  const text = rawText.trim();
  if (!text) return;

  // 1. 요일 일정 메모 및 연장보육/휴원/방문 체크 (월~일)
  const dayMatch = text.match(/(월|화|수|목|금|토|일)요일/);
  if (dayMatch) {
    const targetDayChar = dayMatch[1];
    const targetWeekDay = weekDates.find(w => w.dayName === targetDayChar);
    if (targetWeekDay && appState.schedules[targetWeekDay.key]) {
      const sched = appState.schedules[targetWeekDay.key];
      if (/연장\s*보육|연장/.test(text)) sched.extendedCare = true;
      if (/휴가/.test(text)) sched.parentVacation = true;
      if (/휴원/.test(text)) sched.isHoliday = true;
      if (/부모님\s*방문|조부모님\s*방문|방문/.test(text)) sched.parentStay = true;
      sched.note = sched.note ? `${sched.note} / ${text}` : text;
      saveState();
      alert(`${targetDayChar}요일 일정에 반영되었습니다:\n"${text}"`);
      return;
    }
  }

  // 2. 수면 시작/끝
  if (/수면\s*시작|잠들었|낮잠\s*시작|자러/.test(text)) {
    if (!appState.sleepState?.isSleeping) toggleSleep();
    return;
  }
  if (/수면\s*끝|일어났|깼어/.test(text)) {
    if (appState.sleepState?.isSleeping) toggleSleep();
    return;
  }

  // 3. 등원/하원
  if (/등원/.test(text)) {
    if (!appState.isAtDaycare) toggleDaycare();
    return;
  }
  if (/하원/.test(text)) {
    if (appState.isAtDaycare) toggleDaycare();
    return;
  }

  // 3-1. 지호랑 외출 / 외출에서 돌아옴
  if (/외출.*(돌아왔|복귀|도착|끝|마쳤)|집\s*도착/.test(text)) {
    if (appState.isOuting) toggleOuting();
    return;
  }
  if (/외출/.test(text)) {
    const memo = extractOutingMemo(text);
    if (!appState.isOuting) {
      toggleOuting(memo);
    } else if (memo) {
      appState.outingMemo = memo;
      recordAction(`지호랑 외출 중 (${memo})`, '🚶‍♂️');
    }
    return;
  }

  // 4. 식사·우유·간식·약·영양제 (유산균/영양제·우유·약·간식 분기를 식사보다 먼저 검사)
  const voiceTimeStr = parseVoiceTime(text);
  if (/유산균|영양제|비타민|프로바이오틱스/.test(text)) {
    recordMealWithNote('영양제', '🌿', text, voiceTimeStr);
    return;
  }
  if (/우유|분유/.test(text)) {
    recordMealWithNote('우유', '🍼', text, voiceTimeStr);
    return;
  }
  if (/약|해열제|시럽/.test(text)) {
    recordMealWithNote('약', '💊', text, voiceTimeStr);
    return;
  }
  if (/간식|과일|과자/.test(text)) {
    recordMealWithNote('간식·기타', '🍪', text, voiceTimeStr);
    return;
  }
  if (/밥|식사|이유식|아침|점심|저녁/.test(text)) {
    recordMealWithNote('식사', '🍚', text, voiceTimeStr);
    return;
  }

  // 5. 그 외 일반 메모는 공지 & 준비물 체크리스트에 등록
  appState.checklist.unshift({
    id: Date.now(),
    text,
    done: false,
    author: `${getCurrentRole()}(음성)`
  });
  saveState();
}

const GEMINI_KEY_STORAGE = 'jiho_gemini_api_key';
const GEMINI_MODEL = 'gemini-3.5-flash-lite';
const MAX_RECORDING_MS = 60000;

let activeRecorder = null;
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
    saveState();
    alert('Gemini API 키가 저장되었습니다. 모든 기기(가족)에 자동 공유됩니다.');
  } else {
    delete appState.geminiApiKey;
    localStorage.removeItem(GEMINI_KEY_STORAGE);
    saveState();
    alert('Gemini API 키가 삭제되었습니다. 기본 브라우저 음성 인식으로 동작합니다.');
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

  const systemPrompt = `<role>
당신은 육아/돌봄 기록 앱(지호케어)의 음성 비서입니다.
</role>

<instructions>
사용자의 한국어 음성을 듣고, 해당하는 돌봄 기록을 JSON 배열로 추출하세요.
여러 지시가 섞여 있으면 각각 별도의 객체로 분리하세요.

지원하는 액션 타입:
1. 요일 일정 (type: "schedule"): day("월"|"화"|"수"|"목"|"금"|"토"|"일"), extendedCare(boolean), parentVacation(boolean), isHoliday(boolean), parentStay(boolean), note(string)
2. 수면 (type: "sleep"): action("start"|"end")
3. 등원/하원 (type: "daycare"): action("drop_off"|"pick_up")
4. 외출 (type: "outing"): action("start"|"end"), memo(외출 장소/목적, 있으면)
5. 식사/수유/약/간식 (type: "meal"): category("식사"|"우유"|"간식·기타"|"약"|"영양제"), note(내용, 예: "우유 150ml"), time("HH:MM" 24시간 형식, 언급된 경우만)
6. 그 외 일반 메모/준비물 (type: "checklist"): text(메모 내용)
</instructions>

<examples>
입력: "우유 150ml 먹고 지금 낮잠 시작했어"
출력: [{"type":"meal","category":"우유","note":"우유 150ml"},{"type":"sleep","action":"start"}]

입력: "수요일은 연장보육이고 물티슈 챙겨야 해"
출력: [{"type":"schedule","day":"수","extendedCare":true},{"type":"checklist","text":"물티슈 챙기기"}]
</examples>`;

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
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
                type: { type: 'STRING', enum: ['schedule', 'sleep', 'daycare', 'outing', 'meal', 'checklist'] },
                day: { type: 'STRING', enum: ['월', '화', '수', '목', '금', '토', '일'] },
                extendedCare: { type: 'BOOLEAN' },
                parentVacation: { type: 'BOOLEAN' },
                isHoliday: { type: 'BOOLEAN' },
                parentStay: { type: 'BOOLEAN' },
                note: { type: 'STRING' },
                action: { type: 'STRING', enum: ['start', 'end', 'drop_off', 'pick_up'] },
                memo: { type: 'STRING' },
                category: { type: 'STRING', enum: ['식사', '우유', '간식·기타', '약', '영양제'] },
                time: { type: 'STRING' },
                text: { type: 'STRING' }
              },
              required: ['type']
            }
          }
        }
      })
    }
  );

  if (!response.ok) {
    let detail = '';
    try {
      const errJson = await response.json();
      detail = errJson?.error?.message || '';
    } catch (_) {}
    throw new Error(`Gemini API error: ${response.status}${detail ? ` (${detail})` : ''}`);
  }

  const data = await response.json();
  const rawJson = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawJson) throw new Error('Empty Gemini response');

  const actions = JSON.parse(rawJson);
  return Array.isArray(actions) ? actions : [actions];
}

function applyGeminiActions(actions) {
  const summaries = [];

  for (const act of actions) {
    if (!act || !act.type) continue;

    if (act.type === 'schedule' && act.day) {
      const targetWeekDay = weekDates.find(w => w.dayName === act.day);
      if (targetWeekDay && appState.schedules[targetWeekDay.key]) {
        const sched = appState.schedules[targetWeekDay.key];
        if (act.extendedCare) sched.extendedCare = true;
        if (act.parentVacation) sched.parentVacation = true;
        if (act.isHoliday) sched.isHoliday = true;
        if (act.parentStay) sched.parentStay = true;
        if (act.note) sched.note = sched.note ? `${sched.note} / ${act.note}` : act.note;
        saveState();
        summaries.push(`${act.day}요일 일정`);
      }
      continue;
    }

    if (act.type === 'sleep') {
      if (act.action === 'start' && !appState.sleepState?.isSleeping) {
        toggleSleep();
        summaries.push('수면 시작');
      } else if (act.action === 'end' && appState.sleepState?.isSleeping) {
        toggleSleep();
        summaries.push('수면 끝');
      }
      continue;
    }

    if (act.type === 'daycare') {
      if (act.action === 'drop_off' && !appState.isAtDaycare) {
        toggleDaycare();
        summaries.push('등원');
      } else if (act.action === 'pick_up' && appState.isAtDaycare) {
        toggleDaycare();
        summaries.push('하원');
      }
      continue;
    }

    if (act.type === 'outing') {
      if (act.action === 'end') {
        if (appState.isOuting) {
          toggleOuting();
          summaries.push('외출 복귀');
        }
      } else if (act.action === 'start') {
        const memo = act.memo || '';
        if (!appState.isOuting) {
          toggleOuting(memo);
        } else if (memo) {
          appState.outingMemo = memo;
          recordAction(`지호랑 외출 중 (${memo})`, '🚶‍♂️');
        }
        summaries.push('외출');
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
      recordMealWithNote(category, iconMap[category], act.note || category, act.time || '');
      summaries.push(`${category}(${act.note || '기록'})`);
      continue;
    }

    if (act.type === 'checklist' && act.text) {
      appState.checklist.unshift({
        id: Date.now() + Math.floor(Math.random() * 1000),
        text: act.text,
        done: false,
        author: `${getCurrentRole()}(AI음성)`
      });
      saveState();
      summaries.push(`체크리스트: ${act.text}`);
    }
  }

  if (summaries.length > 0) {
    alert(`AI 음성 기록 완료:\n• ${summaries.join('\n• ')}`);
  } else {
    alert('음성에서 기록할 내용을 찾지 못했습니다. 다시 말씀해 주세요.');
  }
}

function startWebSpeechFallback() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    alert('현재 브라우저에서는 음성 인식을 지원하지 않습니다. 스마트폰 크롬 또는 사파리에서 이용해 주세요.');
    return;
  }
  const recognition = new SpeechRecognition();
  recognition.lang = 'ko-KR';
  recognition.interimResults = false;

  setVoiceBtnText('말씀하세요... 듣고 있어요 🎙️');

  recognition.onresult = (event) => {
    const transcript = event.results[0][0].transcript;
    handleVoiceTranscript(transcript);
  };

  recognition.onerror = () => {
    alert('음성을 인식하지 못했습니다. 다시 한 번 말씀해 주세요.');
  };

  recognition.onend = () => {
    setVoiceBtnText('터치하고 말씀하세요 (음성 입력)');
  };

  recognition.start();
}

export async function startVoiceInput() {
  // 녹음 중이면 다시 눌러서 즉시 종료 및 전송
  if (activeRecorder && activeRecorder.state === 'recording') {
    clearTimeout(recordingTimer);
    activeRecorder.stop();
    return;
  }

  const apiKey = appState.geminiApiKey || localStorage.getItem(GEMINI_KEY_STORAGE);
  if (!apiKey || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
    startWebSpeechFallback();
    return;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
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
        applyGeminiActions(actions);
      } catch (err) {
        console.warn('Gemini 음성 분석 실패, 기본 음성 인식으로 전환합니다:', err);
        alert(`AI 분석에 실패하여 기본 음성 인식으로 전환합니다.\n사유: ${err?.message || '알 수 없는 오류'}\n\n다시 말씀해 주세요.`);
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
    console.warn('마이크 녹음 시작 실패, 기본 음성 인식으로 전환합니다:', err);
    startWebSpeechFallback();
  }
}
