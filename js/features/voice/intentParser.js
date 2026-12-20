import { extractOutingMemo } from '../daycare/helpers.js';
import { parseSleepVoiceCommand } from '../sleep/voiceParser.js';
import { extractVoicePointTime } from './timeParser.js';

const ACETA_RE = /(?:아세트아미노[펜팬]|타이레놀|세토펜|콜대원\s*키즈\s*펜|챔프\s*(?:빨강|빨간|레드)|빨간\s*(?:챔프|해열제))/;
const IBU_RE = /(?:덱시부프로[펜팬]|이부프로[펜팬]|맥시부[펜팬]|부[루르]펜|이지엔|콜대원\s*키즈\s*이부|챔프\s*(?:이부|파랑|파란|블루)|파란\s*(?:챔프|해열제))/;
const DOSE_RE = /(\d+(?:\.\d+)?)\s*(?:ml|미리|밀리리터|밀리|cc|씨씨)(?=\s|$|[을를이가은는도만먹줬])/i;

const GENERAL_MED_RE = /(?:해열제|시럽|(?<!예|절)약(?=\s|$|[을를이가은는도만먹줬]))/;
const TEMP_WITH_CUE_RE = /(?:체온|열)(?:이|은|는|도)?\s*(3[4-9]|4[0-2])(?:\.(\d))?\s*(?:도|℃)?/;
const TEMP_STANDALONE_RE = /(?:^|\s)(3[4-9]|4[0-2])\.(\d)\s*(?:도|℃)/;

export function parseFeverMedFromText(rawText) {
  const text = String(rawText ?? '').trim();
  if (!text) return null;

  const hasAceta = ACETA_RE.test(text);
  const hasIbu = IBU_RE.test(text);
  if (hasAceta === hasIbu) {
    // 둘 다 없거나(미특정) 둘 다 포함(모호) 시 일반 약 분기로 폴백
    return null;
  }

  const doseMatch = text.match(DOSE_RE);
  const dose = doseMatch ? `${doseMatch[1]}ml` : '';

  return {
    medGroup: hasAceta ? 'acetaminophen' : 'ibuprofen',
    dose
  };
}

export function parseTemperatureFromText(rawText) {
  const text = String(rawText ?? '').trim();
  if (!text) return null;

  const match = text.match(TEMP_WITH_CUE_RE) || text.match(TEMP_STANDALONE_RE);
  if (!match) return null;

  const numStr = match[2] !== undefined ? `${match[1]}.${match[2]}` : match[1];
  const parsed = parseFloat(numStr);
  return Number.isFinite(parsed) ? parsed : null;
}

export function parseVoiceIntent(rawText, nowMs = Date.now()) {
  const text = String(rawText ?? '').trim();
  if (!text) return null;

  // 1. 요일 일정 (월~일요일)
  const dayMatch = text.match(/(월|화|수|목|금|토|일)요일/);
  if (dayMatch) {
    return { kind: 'schedule', dayChar: dayMatch[1], text };
  }

  // 2. 수면 시작/끝/구간
  const sleepCmd = parseSleepVoiceCommand(text, nowMs);
  if (sleepCmd) {
    return { kind: 'sleep', sleepCmd };
  }

  let cachedTimeRes = null;
  const resolvePointTime = () => {
    if (!cachedTimeRes) {
      cachedTimeRes = extractVoicePointTime(text, nowMs);
    }
    return cachedTimeRes;
  };

  const withTime = (payload) => {
    const timeRes = resolvePointTime();
    if (timeRes.hasTime && !timeRes.ok) {
      return { kind: 'error', reason: timeRes.reason, message: timeRes.message };
    }
    return {
      ...payload,
      hasExplicitTime: timeRes.hasTime,
      timeMs: timeRes.hasTime ? timeRes.ms : null
    };
  };

  // 3. 등원 / 하원
  if (/등원/.test(text)) {
    return withTime({ kind: 'daycare', action: 'drop_off' });
  }
  if (/하원/.test(text)) {
    return withTime({ kind: 'daycare', action: 'pick_up' });
  }

  // 4. 외출 복귀 / 외출 시작
  if (/외출.*(?:돌아왔|복귀|도착|끝|마쳤)|집\s*도착/.test(text)) {
    return withTime({ kind: 'outing', action: 'end', memo: '' });
  }
  if (/외출/.test(text)) {
    return withTime({ kind: 'outing', action: 'start', memo: extractOutingMemo(text) });
  }

  // 5. 식사 전 우선 분류 (영양제 → 우유 → 해열제 특정 계열 → 일반 약 → 간식)
  if (/유산균|영양제|비타민|프로바이오틱스/.test(text)) {
    return withTime({ kind: 'meal', category: '영양제', icon: '🌿', note: text });
  }
  if (/우유|분유/.test(text)) {
    return withTime({ kind: 'meal', category: '우유', icon: '🍼', note: text });
  }
  const feverMed = parseFeverMedFromText(text);
  if (feverMed) {
    return withTime({
      kind: 'health',
      healthType: 'fever_med',
      medGroup: feverMed.medGroup,
      dose: feverMed.dose,
      note: text
    });
  }
  if (GENERAL_MED_RE.test(text)) {
    return withTime({ kind: 'meal', category: '약', icon: '💊', note: text });
  }
  if (/간식|과일|과자/.test(text)) {
    return withTime({ kind: 'meal', category: '간식·기타', icon: '🍪', note: text });
  }

  // 6. 건강 (체온 · 배변[묽은변 우선] · 컨디션 — 식사 분기보다 앞!)
  const tempC = parseTemperatureFromText(text);
  if (tempC !== null) {
    return withTime({ kind: 'health', healthType: 'temp', tempC, note: text });
  }
  if (/묽은\s*변|설사|물똥/.test(text)) {
    return withTime({ kind: 'health', healthType: 'bowel', subtype: '묽은변', icon: '⚠️', note: text });
  }
  if (/대변|응가|똥/.test(text)) {
    return withTime({ kind: 'health', healthType: 'bowel', subtype: '대변', icon: '💩', note: text });
  }
  if (/소변|쉬야|오줌/.test(text)) {
    return withTime({ kind: 'health', healthType: 'bowel', subtype: '소변', icon: '💧', note: text });
  }
  if (/구토|토했|토해/.test(text)) {
    return withTime({ kind: 'health', healthType: 'condition', tag: '구토', icon: '🤢', note: text });
  }
  if (/콧물/.test(text)) {
    return withTime({ kind: 'health', healthType: 'condition', tag: '콧물', icon: '🤧', note: text });
  }
  if (/기침/.test(text)) {
    return withTime({ kind: 'health', healthType: 'condition', tag: '기침', icon: '😷', note: text });
  }
  if (/보챔|보채|칭얼/.test(text)) {
    return withTime({ kind: 'health', healthType: 'condition', tag: '보챔', icon: '🤒', note: text });
  }
  if (/컨디션\s*좋|기분\s*좋/.test(text)) {
    return withTime({ kind: 'health', healthType: 'condition', tag: '컨디션 좋음', icon: '😊', note: text });
  }

  // 7. 식사 (시간대 단어 '아침/점심/저녁'이 내일·준비물 메모를 가로채지 않도록 방어)
  if (/밥|식사|이유식/.test(text)) {
    return withTime({ kind: 'meal', category: '식사', icon: '🍚', note: text });
  }
  if (/아침|점심|저녁/.test(text) && !/(?:내일|모레|준비물|챙기|챙겨)/.test(text)) {
    return withTime({ kind: 'meal', category: '식사', icon: '🍚', note: text });
  }

  // 8. 그 외 일반 메모 (체크리스트 — 미래 시각 제한 미적용)
  return { kind: 'checklist', text };
}
