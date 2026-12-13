# 기능별 모듈 매핑 및 도메인 규칙

## 1. 기능 ↔ 파일 매핑

| 기능 영역 | 담당 파일 | 주요 함수 / 역할 |
|---|---|---|
| 앱 진입점 & 전역 핸들러 | `js/main.js` | 모달 마운트, 날짜/역할 초기화, `window.*` 바인딩, 30초 수면 경과 타이머, 달력/수정 모달 키보드(ESC/ENTER)·스와이프 |
| 설정 & 상수 | `js/config.js` | `firebaseConfig`, `DAY_NAMES`, `ROLES`, `MAX_LOGS`(300), `RECENT_DISPLAY_LIMIT`(10) |
| 상태 & 동기화 | `js/state.js` | `appState`, `saveState()`, `initSync()`, `setRole()`, `weekDates` |
| 유틸리티 | `js/utils.js` | 날짜/시간 포맷(`getTodayKey`, `getTimeStr`, `parseVoiceTime`, `parseKoTimeTo24`), `escapeHtml`, `getPersonBadge` |
| 등·하원 / 외출 | `js/features/daycare.js` | `toggleDaycare()`, `toggleOuting()`, `recalcStatusFromLogs()`, 로그 수정/삭제 모달 |
| 수면 트래커 | `js/features/sleep.js` | `toggleSleep()`, `openSleepStartEdit()`, `openSleepLogEdit()`, `saveSleepEdit()`, `deleteSleepLog()` |
| 식사·간식·약·영양제 | `js/features/meal.js` | `recordMeal()`, `recordMealWithNote()`, `openMealEditModal()`, `saveMealEdit()`, `deleteMealLog()` |
| 공지 & 준비물 | `js/features/checklist.js` | `addChecklistItem()`, `toggleCheck()`, `openChecklistEditModal()`, `saveChecklistEdit()`, `deleteCheck()` |
| 주간 보드 & 달력 | `js/features/schedule.js` | `openEditModal()`, `navigateEditDay()`, `openBatchEditModal()`, `saveDaySchedule()`, `renderModalDayLogs()`, `openDayLogAddModal()`, `openCalendarModal()`, `toggleCalendarMultiSelect()`, `renderCalendar()` |
| 음성 입력 | `js/features/voice.js` | `startVoiceInput()`, `handleVoiceTranscript()` |
| 화면 렌더링 | `js/ui/render.js` | `renderAll()`, `renderSleepSection()`, `renderMealSection()`, `togglePastLogs()` (당일 기록 기본 표시 + 이전 기록 날짜별 묶음 토글), `setMealViewMode()` (식사·약 기록 시간별/항목별 조회 전환) |
| 모달 마크업 | `js/ui/modals.js` | 7개 모달 HTML을 `#modals-root`에 마운트 (`mountModals()`) |
| 아코디언 & 이동 | `js/ui/accordion.js` | `setSectionOpen()`, `toggleSection()`, `jumpToSection()` |

## 2. 핵심 도메인 규칙

### 음성 입력 자동 분류 순서 (`js/features/voice.js`)
1. **요일 일정 (`월~일요일`)**: `연장`, `휴가`, `휴원`, `방문` 키워드 감지 시 해당 요일 일정 체크 및 메모 추가
2. **수면**: `수면 시작/잠들었/낮잠 시작/자러` ↔ `수면 끝/일어났/깼어`
3. **등·하원**: `등원` ↔ `하원`
4. **외출**: `외출.*(돌아왔|복귀|도착|끝|마쳤)|집 도착` → 복귀 / 그 외 `외출` → 장소 추출(`extractOutingMemo`) 후 외출 기록
5. **식사·약류 (순서 주의)**:
   - `유산균|영양제|비타민|프로바이오틱스` → `영양제 🌿`
   - `우유|분유` → `우유 🍼`
   - `약|해열제|시럽` → `약 💊`
   - `간식|과일|과자` → `간식·기타 🍪`
   - `밥|식사|이유식|아침|점심|저녁` → `식사 🍚`
   > `아침/점심/저녁`이 식사 키워드에 포함되어 있으므로, 영양제·우유·약·간식 분기를 반드시 먼저 검사합니다.
6. **그 외 일반 문장**: `checklist`에 자동 등록

### 시간 형식 규칙
- 저장 및 화면 표시 문자열은 `오전/오후 H:MM` 형식으로 통일 (`getTimeStr()`, `formatTime24ToKo()`).
- `<input type="time">` 연동 시에는 `parseKoTimeTo24()` / `toTimeInputValue()`를 통해 `HH:MM` 24시간 형식으로 변환합니다.
