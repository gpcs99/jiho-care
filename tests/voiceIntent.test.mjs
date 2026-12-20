import assert from 'node:assert/strict';
import test from 'node:test';
import { buildDateKey, formatTimeFromDate } from '../js/utils.js';
import { parseFeverMedFromText, parseTemperatureFromText, parseVoiceIntent } from '../js/features/voiceIntent.js';

function localMs(y, m, d, h, min, sec = 0) {
  return new Date(y, m - 1, d, h, min, sec, 0).getTime();
}

test('bowel voice records parse exact time without AM/PM and without meal collision', () => {
  const now1949 = localMs(2026, 12, 20, 19, 49);

  // 핵심 버그 재현: "지호 7시에 대변 봤어" (오후 7:49 발화) -> 오후 7:00
  const stool1 = parseVoiceIntent('지호 7시에 대변 봤어', now1949);
  assert.equal(stool1.kind, 'health');
  assert.equal(stool1.healthType, 'bowel');
  assert.equal(stool1.subtype, '대변');
  assert.equal(stool1.hasExplicitTime, true);
  assert.equal(formatTimeFromDate(new Date(stool1.timeMs)), '오후 7:00');
  assert.equal(buildDateKey(new Date(stool1.timeMs)), '2026-12-20');

  // "시호 11시에 대변 봤어" (오후 3:21 발화) -> 오전 11:00
  const stool2 = parseVoiceIntent('시호 11시에 대변 봤어', localMs(2026, 12, 20, 15, 21));
  assert.equal(stool2.kind, 'health');
  assert.equal(stool2.subtype, '대변');
  assert.equal(formatTimeFromDate(new Date(stool2.timeMs)), '오전 11:00');

  // "저녁 7시에 대변 봤어" -> 식사가 아닌 대변으로 분류
  const dinnerStool = parseVoiceIntent('저녁 7시에 대변 봤어', now1949);
  assert.equal(dinnerStool.kind, 'health');
  assert.equal(dinnerStool.healthType, 'bowel');
  assert.equal(dinnerStool.subtype, '대변');
  assert.equal(formatTimeFromDate(new Date(dinnerStool.timeMs)), '오후 7:00');

  // "7시에 약간 묽은변 봤어" -> 약이 아닌 묽은변으로 분류
  const slightlyLoose = parseVoiceIntent('7시에 약간 묽은변 봤어', now1949);
  assert.equal(slightlyLoose.kind, 'health');
  assert.equal(slightlyLoose.healthType, 'bowel');
  assert.equal(slightlyLoose.subtype, '묽은변');
  assert.equal(slightlyLoose.icon, '⚠️');
  assert.equal(formatTimeFromDate(new Date(slightlyLoose.timeMs)), '오후 7:00');

  // "7시에 물똥 쌌어" -> 일반 대변이 아닌 묽은변 우선 분류
  const watery = parseVoiceIntent('7시에 물똥 쌌어', now1949);
  assert.equal(watery.kind, 'health');
  assert.equal(watery.subtype, '묽은변');
  assert.equal(watery.icon, '⚠️');
  assert.equal(formatTimeFromDate(new Date(watery.timeMs)), '오후 7:00');
});

test('temperature and condition parsing support omitted cue and block invalid numbers', () => {
  const now1949 = localMs(2026, 12, 20, 19, 49);

  // 체온/열 생략 소수점 발화
  const tempOmitted = parseVoiceIntent('7시에 38.2도야', now1949);
  assert.equal(tempOmitted.kind, 'health');
  assert.equal(tempOmitted.healthType, 'temp');
  assert.equal(tempOmitted.tempC, 38.2);
  assert.equal(formatTimeFromDate(new Date(tempOmitted.timeMs)), '오후 7:00');

  // 아침 + 체온 -> 식사 비충돌
  const morningTemp = parseVoiceIntent('아침 8시에 체온 38.1도', now1949);
  assert.equal(morningTemp.kind, 'health');
  assert.equal(morningTemp.healthType, 'temp');
  assert.equal(morningTemp.tempC, 38.1);
  assert.equal(formatTimeFromDate(new Date(morningTemp.timeMs)), '오전 8:00');

  // 범위 밖 숫자 비오매칭 ("열 12시에..." 등)
  assert.equal(parseTemperatureFromText('열 12시에 밥 먹었어'), null);

  // 컨디션
  const cough = parseVoiceIntent('30분 전에 기침 많이 했어', now1949);
  assert.equal(cough.kind, 'health');
  assert.equal(cough.healthType, 'condition');
  assert.equal(cough.tag, '기침');
  assert.equal(formatTimeFromDate(new Date(cough.timeMs)), '오후 7:19');
});

test('fever medicine branch extracts group and ml dose while keeping unknown meds as general meal/약', () => {
  const now1949 = localMs(2026, 12, 20, 19, 49);

  const tylenol = parseVoiceIntent('6시에 타이레놀 5미리 먹었어', now1949);
  assert.equal(tylenol.kind, 'health');
  assert.equal(tylenol.healthType, 'fever_med');
  assert.equal(tylenol.medGroup, 'acetaminophen');
  assert.equal(tylenol.dose, '5ml');
  assert.equal(formatTimeFromDate(new Date(tylenol.timeMs)), '오후 6:00');

  const maxibupen = parseVoiceIntent('6시에 맥시부펜 4.5cc 먹였어', now1949);
  assert.equal(maxibupen.kind, 'health');
  assert.equal(maxibupen.healthType, 'fever_med');
  assert.equal(maxibupen.medGroup, 'ibuprofen');
  assert.equal(maxibupen.dose, '4.5ml');
  assert.equal(formatTimeFromDate(new Date(maxibupen.timeMs)), '오후 6:00');

  const redChamp = parseFeverMedFromText('빨간 챔프 5ml 먹었어');
  assert.deepEqual(redChamp, { medGroup: 'acetaminophen', dose: '5ml' });

  const blueChamp = parseFeverMedFromText('챔프 이부 4ml 먹었어');
  assert.deepEqual(blueChamp, { medGroup: 'ibuprofen', dose: '4ml' });

  // 계열 미특정 해열제 / 일반 감기약 -> meal(약) 폴백
  const genericFeverMed = parseVoiceIntent('7시에 해열제 먹었어', now1949);
  assert.equal(genericFeverMed.kind, 'meal');
  assert.equal(genericFeverMed.category, '약');
  assert.equal(formatTimeFromDate(new Date(genericFeverMed.timeMs)), '오후 7:00');

  const coldMed = parseVoiceIntent('7시에 감기약 먹었어', now1949);
  assert.equal(coldMed.kind, 'meal');
  assert.equal(coldMed.category, '약');
  assert.equal(formatTimeFromDate(new Date(coldMed.timeMs)), '오후 7:00');

  // "예약", "약국"은 약으로 오분류되지 않고 체크리스트로 처리
  const reserve = parseVoiceIntent('병원 예약 확인하기', now1949);
  assert.equal(reserve.kind, 'checklist');
});

test('meal, daycare, outing, future-time rejection, and checklist exemption', () => {
  const now1949 = localMs(2026, 12, 20, 19, 49);

  // "7시에 밥 먹었어" -> 오후 7:00
  const meal = parseVoiceIntent('7시에 밥 먹었어', now1949);
  assert.equal(meal.kind, 'meal');
  assert.equal(meal.category, '식사');
  assert.equal(formatTimeFromDate(new Date(meal.timeMs)), '오후 7:00');

  // "어제 저녁 7시에 밥 먹었어" -> 어제 날짜
  const yestMeal = parseVoiceIntent('어제 저녁 7시에 밥 먹었어', now1949);
  assert.equal(yestMeal.kind, 'meal');
  assert.equal(yestMeal.category, '식사');
  assert.equal(buildDateKey(new Date(yestMeal.timeMs)), '2026-12-19');
  assert.equal(formatTimeFromDate(new Date(yestMeal.timeMs)), '오후 7:00');

  // 오전 10:00에 "오후 7시에 밥 먹었어" -> 8시간 한도 초과 미래 시각 에러
  const futureMeal = parseVoiceIntent('오후 7시에 밥 먹었어', localMs(2026, 12, 20, 10, 0));
  assert.equal(futureMeal.kind, 'error');
  assert.equal(futureMeal.reason, 'future_time');

  // 등원 시각 파싱
  const dropoff = parseVoiceIntent('아침 9시에 등원했어', localMs(2026, 12, 20, 17, 0));
  assert.equal(dropoff.kind, 'daycare');
  assert.equal(dropoff.action, 'drop_off');
  assert.equal(formatTimeFromDate(new Date(dropoff.timeMs)), '오전 9:00');

  // 외출 시각 파싱 + 메모에서 시각 제거
  const outing = parseVoiceIntent('오후 2시에 마트 외출했어', localMs(2026, 12, 20, 15, 0));
  assert.equal(outing.kind, 'outing');
  assert.equal(outing.action, 'start');
  assert.equal(outing.memo, '마트');
  assert.equal(formatTimeFromDate(new Date(outing.timeMs)), '오후 2:00');

  // 체크리스트는 미래 시각 차단 예외
  const checklist = parseVoiceIntent('내일 저녁 7시 준비물 챙기기', localMs(2026, 12, 20, 14, 0));
  assert.equal(checklist.kind, 'checklist');
  assert.equal(checklist.text, '내일 저녁 7시 준비물 챙기기');
});
