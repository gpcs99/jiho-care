# 지호 돌봄 보드 (`jiho-care`) 프로젝트 작업 지침

## 1. 아키텍처 및 배포 제약
- **빌드 도구 금지:** 이 프로젝트는 `npm`, Vite, Webpack 등 번들러 없이 **순수 정적 파일 + 브라우저 네이티브 ES Module**로 구성되며, 폴더 그대로 Netlify에 업로드해 배포한다.
- **ES Module 규칙:** 모든 JS 파일 간 `import` 경로에는 반드시 상대 경로와 `.js` 확장자를 명시한다 (예: `import { saveState } from '../state.js';`).
- **전역 이벤트 바인딩:** HTML(`index.html`, `js/ui/modals.js`, `js/ui/render.js`)에서 인라인 이벤트(`onclick="..."`, `onsubmit="..."`, `onchange="..."`)로 호출하는 함수는 반드시 `js/main.js`의 `Object.assign(window, { ... })`에 등록해야 한다.

## 2. 효율적 파일 탐색 원칙
- 수정 요청을 받으면 `index.html` 전체나 모든 JS 파일을 읽지 말고, `GUIDE.md`와 `docs/features.md`를 참고해 **해당 기능 모듈 파일만** 부분 조회하여 수정한다:
  - 등·하원 / 외출 / 알림 로그 / 순수 헬퍼 → `js/features/daycare.js`, `js/features/daycareHelpers.js`
  - 수면 트래커 / 수면 음성 파서 → `js/features/sleep.js`, `js/features/sleepVoice.js`
  - 건강·체온·해열제·배변·컨디션 / 순수 헬퍼 → `js/features/health.js`, `js/features/healthHelpers.js`
  - 식사·우유·간식·약·영양제 → `js/features/meal.js`
  - 공지 & 준비물 체크리스트 → `js/features/checklist.js`
  - 주간 보드 / 월간 달력 / 날짜별 기록 추가 → `js/features/schedule.js`
  - 음성 입력 / 공용 시각 파서 / 의도 분류 → `js/features/voice.js`, `js/features/voiceTime.js`, `js/features/voiceIntent.js`
  - 화면 렌더링 → `js/ui/render.js`
  - 모달 HTML / 스택·히스토리 매니저 → `js/ui/modals.js`, `js/ui/modalManager.js`
  - 상태 / Firebase 동기화 → `js/state.js`
  - 안드로이드 5x4 초대형 위젯 & 투명 빠른 선택 팝업 3종 → `android/app/src/main/res/layout/widget_jiho_care.xml`, `res/xml/jiho_widget_info.xml`, `widget/JihoWidgetProvider.kt`, `widget/WidgetUiStateMapper.kt`, `widget/WidgetActionReceiver.kt`, `ui/ConditionPickerActivity.kt`, `data/FeverMedCalculator.kt`, `data/PendingWriteQueue.kt`, `data/NetworkUtils.kt`, `sync/PendingWriteFlusher.kt`, `sync/PendingWriteSyncWorker.kt`
  - 안드로이드 앱 내 자동 업데이트 / CI → `android/app/src/main/java/com/jihocare/app/updater/`, `android/app/build.gradle.kts`, `.github/workflows/build-android-apk.yml`
  - 안드로이드 메인 / 네이티브 음성 브리지 / 설정 화면 → `android/app/src/main/java/com/jihocare/app/ui/MainActivity.kt`, `NativeAudioBridge.kt`, `SettingsActivity.kt`, `res/layout/activity_main.xml`, `res/layout/activity_settings.xml`, `res/values/themes.xml`

## 3. 도메인 불변 규칙
- **시간 문자열 형식:** 앱 전체에서 `오전/오후 H:MM` 형식(`getTimeStr()`, `formatTime24ToKo()`)으로 통일한다.
- **음성 키워드 판별 순서:** `js/features/voiceIntent.js`의 `parseVoiceIntent()`에서 `식사` 키워드(`아침|점심|저녁`)가 포함되어 있으므로, **`유산균/영양제`, `우유`, `해열제 계열/약`, `간식`, 그리고 `건강(체온·묽은변·대변·소변·컨디션)` 분기는 반드시 `식사` 분기보다 먼저** 검사해야 한다. (`묽은변`은 `대변`보다 먼저, 특정 해열제 계열은 일반 `약`보다 먼저 검사한다.)
- **로그 보관 한도:** `logs`, `sleepLogs`, `mealLogs`는 `MAX_LOGS`(300건)까지 저장하고, 메인 화면에는 `RECENT_DISPLAY_LIMIT`(10건)만 표시한다.
- **상태 재계산:** 알림 로그(`logs`)를 수정·삭제·비우기할 때는 반드시 `recalcStatusFromLogs()`를 호출해 상단 현재 상태(`currentStatus`, `isAtDaycare`, `isOuting`)를 동기화한다.
- **안드로이드 시스템 바 인셋:** `MainActivity`, `SettingsActivity`, `ConditionPickerActivity`는 `WindowInsets`(`statusBars/systemBars | displayCutout`) 및 하단(`navigationBars | ime`) 여백을 동적 적용해 Android 15+ 상태바·내비게이션 바 겹침을 방지한다.
- **위젯 해열제 교차복용 · 오프라인 멱등성:** `FeverMedCalculator`는 웹 `js/features/health.js`(`computeFeverMedStatus`)와 동일한 4h/6h/2h/24h 규칙을 유지하며, 위젯/팝업 오프라인 쓰기는 `PendingWriteQueue`에 원본 탭 시각과 `clientEventId`를 보존해 `SLEEP_START`/`SLEEP_END` 의도 기반 및 트랜잭션 내 멱등 검사로 재전송한다.
- **위젯 오늘 요약 포맷:** 위젯(`tvTodaySummary`)과 상시 알림 요약 문자열은 `CareSummaryCalculator.formatTodaySummaryLine()`을 통해 `🍚 밥 · 🍼 우유 · 🍪 간식 · 💤 수면시간 · 💩 대변(묽은변 포함 시 "(묽은)" 표시)` 순서를 유지하고, 당일 컨디션 기록이 있을 때만 뒤에 ` · ${icon} ${tag}`(`"컨디션 좋음"`은 `"좋음"` 축약)을 이어 붙인다.

## 4. 변경 후 검증
- 순수 로직(`voiceTime`, `voiceIntent`, `daycareHelpers`, `sleepVoice`, `healthHelpers`) 수정 시 `node --test tests/sleepVoice.test.mjs tests/healthHelpers.test.mjs tests/voiceTime.test.mjs tests/voiceIntent.test.mjs tests/daycareHelpers.test.mjs` 단위 테스트 통과를 확인한다.
- JS 모듈을 추가하거나 수정한 뒤에는 로컬 정적 서버(예: `python -m http.server`)로 열어 브라우저 콘솔 에러(404, SyntaxError, 미등록 `window` 핸들러)가 없는지 확인한다.
- 안드로이드 코드/레이아웃 수정 시 XML 문법 검증 및 `android/app/src/test/` 단위 테스트(GitHub Actions `gradle testDebugUnitTest assembleRelease`) 통과를 확인한다.
- 스키마나 기능 매핑이 변경되면 `docs/schema.md`, `docs/features.md`, `GUIDE.md`를 함께 업데이트한다.
