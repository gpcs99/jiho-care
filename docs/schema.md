# Firestore 데이터 스키마 (`family_boards/jiho_main`)

> 상태 관리 및 동기화 코드: [js/state.js](../js/state.js), 상수: [js/config.js](../js/config.js)

## 1. 최상위 `appState` 필드

| 필드 | 타입 | 설명 |
|---|---|---|
| `isAtDaycare` | `boolean` | 어린이집 등원(`true`) / 하원(`false`) 상태 |
| `isOuting` | `boolean` | 외출 중(`true`) / 집 도착(`false`) 상태 |
| `outingMemo` | `string` | 외출 장소/메모 (선택) |
| `currentStatus` | `string` | 상단 실시간 상태 카드 메인 텍스트 |
| `currentStatusSub` | `string` | 상단 실시간 상태 카드 보조 텍스트 (`시간 · 확인자`) |
| `sleepState` | `object` | `{ isSleeping: boolean, startTime: number \| null, startStr: string }` |
| `sleepLogs` | `array` | 최대 300건 저장 / 메인 최근 10건 표시 |
| `mealLogs` | `array` | 최대 300건 저장 / 메인 최근 10건 표시 |
| `logs` | `array` | 최대 300건 저장 / 메인 최근 10건 표시 |
| `checklist` | `array` | 공지 & 준비물 체크리스트 |
| `schedules` | `object` | 날짜 키(`YYYY-MM-DD`)별 일정 맵 |
| `lastEvent` | `object \| null` | 안드로이드 가족 실시간 알림 트리거용 최신 이벤트 (`{ id, type, title, body, who, dateKey }`) |
| `lastIalimiEventKey` | `string` | 아이알리미 다중 기기 중복 기록 방지 키 (`YYYY-MM-DD_HH:mm`) |
| `lastIalimiAt` | `number` | 아이알리미 최근 자동 기록 시각 (epoch ms, 중복 인식 방지용) |

## 2. 배열/객체 항목 구조

### `logs` (등·하원 / 외출 알림)
```json
{
  "id": 1700000000000,
  "text": "🎒 어린이집 등원 완료",
  "who": "엄마",
  "time": "오전 9:10",
  "dateKey": "2026-12-10"
}
```

### `sleepLogs` (수면 기록)
```json
{
  "id": 1700000000000,
  "startTime": 1700000000000,
  "endTime": 1700003600000,
  "startStr": "오후 1:00",
  "endStr": "오후 2:00",
  "durationMs": 3600000,
  "durationStr": "1시간",
  "dateKey": "2026-12-10",
  "who": "할머니"
}
```

### `mealLogs` (식사·우유·간식·약·영양제)
```json
{
  "id": 1700000000000,
  "category": "식사",
  "icon": "🍚",
  "note": "바나나 반 개",
  "timeStr": "오후 3:20",
  "dateKey": "2026-12-10",
  "who": "할아버지"
}
```

### `checklist` (공지 & 준비물)
```json
{
  "id": 1700000000000,
  "text": "어린이집 여벌 옷 1벌 가방에 넣기",
  "done": false,
  "author": "엄마",
  "checkedBy": "아빠"
}
```

### `schedules[YYYY-MM-DD]` (일간 일정)
```json
{
  "dropoff": "아빠",
  "pickup": "할머니",
  "parentStay": true,
  "parentVacation": false,
  "isHoliday": false,
  "extendedCare": false,
  "note": ""
}
```
