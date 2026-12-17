# 기능별 모듈 매핑 및 도메인 규칙

## 1. 웹 기능 ↔ 파일 매핑

| 기능 영역 | 담당 파일 | 주요 함수 / 역할 |
|---|---|---|
| 앱 진입점 & 전역 핸들러 | `js/main.js` | 모달 마운트, 날짜/역할 초기화, `window.*` 바인딩, 30초 수면 경과·해열제 교차복용 타이머, 자정 롤오버 시 반복 준비물 자동 초기화, 달력/수정 모달 키보드(ESC/ENTER)·스와이프 |
| 설정 & 상수 | `js/config.js` | `firebaseConfig`, `DAY_NAMES`, `ROLES`, `MAX_LOGS`(300), `RECENT_DISPLAY_LIMIT`(10) |
| 상태 & 동기화 | `js/state.js` | `appState`(`healthLogs` 포함), `saveState()`, `runBoardTransaction()`, `initSync(renderCallback, onInitialSyncCallback)`, `setRole()`, `weekDates` |
| 유틸리티 | `js/utils.js` | 날짜/시간 포맷(`buildDateKey`, `getTodayKey`, `getTimeStr`, `formatTimeFromDate`, `parseVoiceTime`, `parseKoTimeTo24`), `escapeHtml`, `getPersonBadge` |
| 등·하원 / 외출 | `js/features/daycare.js` | `toggleDaycare()`, `toggleOuting()`, `undoActionRecord()`, `recalcStatusFromLogs()`, 로그 수정/삭제 모달 |
| 수면 트래커 | `js/features/sleep.js` | `toggleSleep()`, `undoSleepStart()`, `undoSleepEnd()`, `openSleepStartEdit()`, `openSleepLogEdit()`, `saveSleepEdit()`, `deleteSleepLog()` |
| 식사·간식·약·영양제 | `js/features/meal.js` | `recordMeal()`, `recordMealWithNote()`, `undoMealRecord()`, `openMealEditModal()`, `saveMealEdit()`, `deleteMealLog()` |
| 건강·체온·해열제·배변 | `js/features/health.js` | `computeFeverMedStatus()`, `recordTemperature()`, `recordFeverMed()`, `recordBowel()`, `recordCondition()`, `undoHealthLog()`, `deleteHealthLog()` |
| 공지 & 반복 준비물 | `js/features/checklist.js` | `addChecklistItem()`, `toggleCheck()`, `openChecklistEditModal()`, `saveChecklistEdit()`, `deleteCheck()`, `setChecklistRepeatType()`, `toggleChecklistRepeatDay()`, `resetRecurringChecklistIfNeeded()` |
| 주간 보드 & 달력 | `js/features/schedule.js` | `openEditModal()`, `navigateEditDay()`, `openBatchEditModal()`, `saveDaySchedule()`, `renderModalDayLogs()`(`healthLogs` 포함), `openDayLogAddModal()`, `openCalendarModal()`, `toggleCalendarMultiSelect()`, `renderCalendar()` |
| 주간 돌봄 리포트 | `js/features/report.js` | `computeWeeklyReport()` (최근 7일 수면 평균·식사/우유/간식 평균·영양제/등원/발열 일수·일별 수면 막대 비율 계산) |
| 음성 입력 | `js/features/voice.js` | `startVoiceInput()`, `handleVoiceTranscript()` (체온·대변/소변 인식 포함) |
| 화면 렌더링 | `js/ui/render.js` | `renderAll()`, `renderTodayCareStats()`, `renderSleepSection()`, `renderMealSection()`, `renderHealthSection()`, `renderWeeklyReport()`, `togglePastLogs()` (당일 기록 기본 표시 + 이전 기록 날짜별 묶음 토글), `setMealViewMode()`, `setMealCategoryFilter()`/`setMealSearchQuery()`/`resetMealFilters()`, 섹션 헤더 상태 배지 |
| 하단 토스트 | `js/ui/toast.js` | `showToast()`, `dismissToast()` (성공/오류/정보 공용 하단 토스트 및 1회성 `[되돌리기]` 액션 버튼) |
| 모달 마크업 | `js/ui/modals.js` | 7개 모달 HTML을 `#modals-root`에 마운트 (`mountModals()`) |
| 아코디언 & 이동 | `js/ui/accordion.js` | `setSectionOpen()`, `toggleSection()`, `jumpToSection()`, `syncNavActiveStates()` (빠른 이동 바 활성 표시 동기화) |

## 2. 안드로이드 앱 모듈 매핑 (`android/`)

| 기능 영역 | 담당 파일 | 주요 클래스 / 역할 |
|---|---|---|
| 메인 화면 (WebView) | `android/app/src/main/java/com/jihocare/app/ui/MainActivity.kt`, `res/layout/activity_main.xml` | 내장 웹 보드 로드, 역할 동기화, 앱 실행 시 자동 업데이트 확인, Android 15+ 상·하단 시스템 바·컷아웃·키보드 인셋(`WindowInsets`) 대응 |
| 설정 화면 & 권한 | `android/app/src/main/java/com/jihocare/app/ui/SettingsActivity.kt`, `res/layout/activity_settings.xml` | 역할 선택, 4종 권한 체크리스트(알림·아이알리미·배터리·자동 업데이트 설치), 가족 알림 및 스마트 리마인더 스위치, 현재 버전 표시 및 수동 업데이트 확인, 상·하단 시스템 바 인셋 대응 |
| 5x4 초대형 큰글씨 위젯 & 투명 빠른 선택 팝업 | `android/app/src/main/java/com/jihocare/app/widget/JihoWidgetProvider.kt`, `WidgetActionReceiver.kt`, `ui/ConditionPickerActivity.kt`, `res/layout/widget_jiho_care.xml`, `res/layout/activity_condition_picker.xml`, `res/xml/jiho_widget_info.xml` | 3단 균일 2분할 6버튼(1단 수면·식사 원탭 / 2단 간식·우유·배변 팝업 / 3단 영양제 원탭·컨디션 팝업), 투명 빠른 선택 팝업 3종(간식·우유·약 / 대변·소변·묽은변 / 컨디션 5종), 합쳐진 버튼 하단 최근 기록 항목명+시각 표시 및 묽은변 경고 강조, 자동 크기 조절(`autoSizeTextType`), 실시간 수면 타이머, 오늘 요약(`🍚 밥 · 🍼 우유 · 🍪 간식 · 💤 수면시간 · 💩 대변 [· 컨디션]`) |
| 앱 내 자동 업데이트 | `android/app/src/main/java/com/jihocare/app/updater/AppUpdateParser.kt`, `AppUpdateManager.kt`, `UpdateUiController.kt`, `res/xml/file_paths.xml` | GitHub Releases `version.json` 조회·파싱, APK 스트리밍 다운로드(진행률), `FileProvider` 설치 실행 및 건너뛴 버전 관리 |
| 데이터 & 동기화 | `android/app/src/main/java/com/jihocare/app/data/CarePrefs.kt`, `FirestoreRepository.kt`, `CareModels.kt`, `TimeUtils.kt`, `sync/SmartReminderEvaluator.kt`, `sync/CareNotificationHelper.kt`, `sync/CareSyncService.kt`, `sync/WidgetRefreshWorker.kt` | SharedPreferences, Firestore 실시간 동기화, 오늘 요약 포맷(`formatTodaySummaryLine`), 가족·상시 동기화·스마트 리마인더(영양제 미복용·장시간 수면 확인) 알림, 주기적 위젯 갱신 |
| 아이알리미 자동 감지 | `android/app/src/main/java/com/jihocare/app/ialimi/IalimiNotificationParser.kt`, `IalimiNotificationListener.kt` | 어린이집 알림 파싱 및 중복 방지 등·하원 자동 기록 |
| 빌드 & 자동 릴리즈 | `android/app/build.gradle.kts`, `.github/workflows/build-android-apk.yml` | `BuildConfig`·고정 키스토어 서명, `versionCode` 자동 증가(`100 + run_number`), 단위 테스트, GitHub Release 자동 발행 |

## 3. 핵심 도메인 규칙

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
6. **체온 · 배변 (식사·약류 분기 이후 검사)**:
   - `체온\s*(\d{2}(?:\.\d)?)` → 체온 기록 (`recordTemperature`)
   - `대변|응가|똥` → 대변 기록 (`recordBowel('대변', '💩')`)
   - `소변|쉬야` → 소변 기록 (`recordBowel('소변', '💧')`)
7. **그 외 일반 문장**: `checklist`에 자동 등록

### 시간 형식 규칙
- 저장 및 화면 표시 문자열은 `오전/오후 H:MM` 형식으로 통일 (`getTimeStr()`, `formatTime24ToKo()`).
- `<input type="time">` 연동 시에는 `parseKoTimeTo24()` / `toTimeInputValue()`를 통해 `HH:MM` 24시간 형식으로 변환합니다.

### 안드로이드 앱 UI · 위젯 · 자동 업데이트 규칙
- 최신 버전 정보는 `https://github.com/gpcs99/jiho-care/releases/latest/download/version.json`에서 조회하며 `remote.versionCode > BuildConfig.VERSION_CODE`일 때만 업데이트 팝업을 표시합니다.
- 덮어쓰기 업데이트를 위해 GitHub Actions는 고정 서명 키 Secrets(`SIGNING_KEYSTORE_BASE64`, `SIGNING_STORE_PASSWORD`, `SIGNING_KEY_ALIAS`, `SIGNING_KEY_PASSWORD`)로 `assembleRelease`를 서명합니다.
- `MainActivity`, `SettingsActivity`는 `targetSdk = 35`(Android 15+) Edge-to-Edge 환경에서 상단 상태바(알림창·컷아웃) 및 하단 내비게이션 바·키보드와 겹치지 않도록 `WindowCompat.setDecorFitsSystemWindows(window, false)` + `ViewCompat.setOnApplyWindowInsetsListener`로 여백을 동적 적용하고, 인디고 상단 바 위 상태바 아이콘은 흰색(`isAppearanceLightStatusBars = false`)으로 유지합니다.
- 위젯 레이아웃 수정 시 어르신 가독성을 위해 5x4 3단 균일 2분할 배치(2+2+2: 수면·식사 / 간식·우유·배변 / 영양제·컨디션)와 투명 빠른 선택 팝업 3종(간식·우유·약 / 배변 / 컨디션), `autoSizeTextType="uniform"`(라벨·아이콘 최대 `38sp`, 보조 텍스트 최대 `26sp`, 헤더 최대 `36sp`), `includeFontPadding="false"`를 유지합니다.
- 위젯 오늘 요약 바(`tvTodaySummary`) 및 상시 동기화 알림(`BigTextStyle`)의 요약 문구는 `CareSummaryCalculator.formatTodaySummaryLine()`으로 통일하며 `🍚 밥 · 🍼 우유 · 🍪 간식 · 💤 수면시간 · 💩 대변` 순서를 유지하고 당일 컨디션 기록이 있으면 뒤에 ` · ${icon} ${shortTag}`를 붙입니다(`autoSizeMinTextSize="10sp"`로 좁은 폭 잘림 방지).
