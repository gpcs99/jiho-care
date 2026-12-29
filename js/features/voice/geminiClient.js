import { appState, saveState } from '../../state.js';
import { showToast } from '../../ui/toast.js';
import { buildDateKey, toTimeInputValue } from '../../utils.js';

export const GEMINI_KEY_STORAGE = 'jiho_gemini_api_key';
export const GEMINI_MODELS = ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'];

export function getStoredGeminiApiKey() {
  return appState.geminiApiKey || localStorage.getItem(GEMINI_KEY_STORAGE) || '';
}

export function configureGeminiKey() {
  const current = getStoredGeminiApiKey();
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

export async function analyzeAudioWithGemini(audioBlob, apiKey) {
  const base64Audio = await blobToBase64(audioBlob);
  const rawMime = audioBlob.type || 'audio/webm';
  const mimeType = rawMime.split(';')[0].trim();
  return analyzeInlineAudioWithGemini(base64Audio, mimeType, apiKey);
}

export async function analyzeInlineAudioWithGemini(base64Audio, mimeType, apiKey, options = {}) {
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

  const responseSchema = {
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
  };

  const basePayload = {
    systemInstruction: {
      parts: [{ text: systemPrompt }]
    },
    contents: [
      {
        parts: [
          { inlineData: { mimeType, data: base64Audio } }
        ]
      }
    ]
  };

  let lastError = null;
  for (let i = 0; i < GEMINI_MODELS.length; i++) {
    const model = GEMINI_MODELS[i];
    const isGemini4 = model.startsWith('gemini-4-') || model === 'gemini-helium';
    const generationConfig = isGemini4
      ? {
          thinkingConfig: { thinkingLevel: 'LOW' },
          responseMimeType: 'application/json',
          responseSchema
        }
      : {
          temperature: 0.1,
          responseMimeType: 'application/json',
          responseSchema
        };

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey
        },
        body: JSON.stringify({ ...basePayload, generationConfig }),
        ...(options?.signal ? { signal: options.signal } : {})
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
      const shouldFallback =
        response.status === 404 ||
        response.status === 429 ||
        response.status === 503 ||
        /not found|not supported|unsupported|deprecated|unknown model|quota|resource_exhausted|overloaded|unavailable/i.test(detail);
      if (shouldFallback && i < GEMINI_MODELS.length - 1) {
        console.warn(`Gemini 모델(${model}) 실패(${response.status}), 폴백 모델(${GEMINI_MODELS[i + 1]})로 재시도합니다.`);
        continue;
      }
      throw err;
    }

    const data = await response.json();
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const rawJson = parts
      .filter((part) => !part?.thought && typeof part?.text === 'string')
      .map((part) => part.text)
      .join('')
      .trim();
    if (!rawJson) throw new Error('Empty Gemini response');

    const actions = JSON.parse(rawJson);
    return Array.isArray(actions) ? actions : [actions];
  }

  throw lastError || new Error('Gemini API error');
}
