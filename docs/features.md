# 기능별 모듈 매핑 및 도메인 규칙

## 1. 웹 기능 ↔ 파일 매핑

| 기능 영역 | 담당 파일 | 주요 함수 / 역할 |
|---|---|---|
| 앱 진입점 & 피처 레지스트리 | `js/main.js`, `js/features/registry.js` | 등록된 도메인 모달 8종 자동 마운트·`registerModal` 및 `windowHandlers` 자동 바인딩, 날짜/역할 초기화, 30초 수면 경과·해열제 교차복용 타이머, 자정 롤오버 시 반복 준비물 자동 초기화, `modalManager` 통합 키보드(ESC/ENTER)·스와이프 |
| 설정 & 상수 | `js/config.js` | `firebaseConfig`, `DAY_NAMES`, `ROLES`, `MAX_LOGS`(300), `RECENT_DISPLAY_LIMIT`(10), `MEAL_CATEGORIES`, `MEAL_ICON_MAP` |
| 상태 & 동기화 | `js/state.js` | `appState`(`healthLogs` 포함), `saveState()`, `runBoardTransaction()`, `initSync(renderCallback, onInitialSyncCallback)`, `setRole()`, `weekDates` |
| 유틸리티 | `js/utils.js` | 날짜/시간 포맷·정렬(`buildDateKey`, `getTodayKey`, `getTimeStr`, `formatTimeFromDate`, `formatShortDate`, `getSortableTime`, `parseKoTimeTo24`, `parseTimeToMinutes`, `compareDateTimeLogsDesc`, `formatDateTimeLabel`), `escapeHtml`, `getPersonBadge` |
| 상단 요약 & 돌봄 칩 | `js/features/summary/` (`render.js`, `index.js`) | `renderSummarySection()`, `renderTodayCareStats()` (현재 상태, 오늘 등·하원 담당/조부모 방문 배지, 오늘 밥·우유·간식·수면·영양제 요약 칩) |
| 지호의 하루 (7일 통합 타임라인) | `js/features/timeline/` (`compute.js`, `render.js`, `index.js`) | `buildWeeklyTimeline()`, `renderTimelineSection()`, `toggleTimelineDay()`, `toggleAllTimelineDays()`, `setTimelineSortOrder()`, `setTimelineCategoryFilter()` (최근 7일 4종 기록·진행 중 수면 시간순 통합, 날짜별 아코디언·빈 날짜 헤더 유지, 아침→저녁/최신순 토글, 카테고리 필터, 원본 도메인 수정·삭제 100% 연동) |
| 등·하원 / 외출 | `js/features/daycare/` (`helpers.js`, `actions.js`, `render.js`, `modal.js`, `index.js`) *(호환 심: `daycareHelpers.js`)* | `toggleDaycare()`, `toggleOuting()`, `recordDaycareAt()`, `recordOutingAt()`, `undoActionRecord()`, `recalcStatusFromLogs()`, 로그 수정/삭제 모달(`actionLogEditModal`), 섹션 렌더링(`renderDaycareSection()`), 순수 헬퍼(`sortActionLogsDesc`, `computeStatusFromLogs`, `extractOutingMemo`, `hasDuplicateActionLog`, `findPriorOutingMemoForDate`) |
| 수면 트래커 | `js/features/sleep/` (`voiceParser.js`, `actions.js`, `render.js`, `modal.js`, `index.js`) *(호환 심: `sleepVoice.js`)* | `toggleSleep()`, `startSleepAt()`, `endSleepAt()`, `recordSleepRange()`, `sortSleepLogsDesc()`, `undoSleepStart()`/`undoSleepStartAdjust()`/`undoSleepEnd()`/`undoSleepRangeLog()`, 수면 시간 수정 모달(`sleepEditModal`), 섹션 렌더링(`renderSleepSection()`), DOM/Firebase 무의존 수면 음성 파서(`parseSleepVoiceCommand`, `resolveGeminiSleepAction`) |
| 식사·간식·약·영양제 | `js/features/meal/` (`actions.js`, `render.js`, `modal.js`, `index.js`) | `recordMeal()`, `recordMealWithNote()`, `sortMealLogsDesc()`, `undoMealRecord()`, `openMealEditModal()`/`mealEditModal`, `renderMealSection()`, 필터·검색·보기모드(`setMealViewMode`, `setMealCategoryFilter`, `setMealSearchQuery`, `resetMealFilters`) |
| 건강·체온·해열제·배변 | `js/features/health/` (`helpers.js`, `actions.js`, `render.js`, `modal.js`, `index.js`) *(호환 심: `healthHelpers.js`)* | 순수 계산·검증 헬퍼(`computeFeverMedStatus`, `buildTimeMsForDateKey`, `sortHealthLogsDesc`, `parseTimeInputHHMM`), `recordTemperature()`, `recordFeverMed()`, `recordBowel()`, `recordCondition()`, 4종 수정 모달(`healthEditModal` `novalidate`), `undoHealthLog()`, `deleteHealthLog()`, `renderHealthSection()`, `formatHealthLogSummary()`(달력 모달 공용) |
| 공지 & 반복 준비물 | `js/features/checklist/` (`actions.js`, `render.js`, `modal.js`, `index.js`) | `addChecklistItem()`, `addChecklistEntry()`(음성 공용 트랜잭션), `toggleCheck()`, `checklistEditModal`, `deleteCheck()`, `setChecklistRepeatType()`, `toggleChecklistRepeatDay()`, `resetRecurringChecklistIfNeeded()`, `renderChecklistSection()` |
| 주간 보드 & 달력 | `js/features/schedule/` (`state.js`, `dayLogs.js`, `calendar.js`, `actions.js`, `render.js`, `modals.js`, `index.js`) | 주간 일정 렌더링(`renderScheduleSection()`), 일정 수정·일괄 수정·음성 반영(`openEditModal`, `navigateEditDay`, `openBatchEditModal`, `saveDaySchedule`, `applyVoiceScheduleUpdate`), 날짜별 기록 조회/추가(`renderModalDayLogs`, `saveDayLogAdd`), 월간 달력(`renderCalendar`, `openCalendarModal`, 다중선택), 모달 3종(`editModal`, `calendarModal`, `dayLogAddModal`) |
| 주간 돌봄 리포트 | `js/features/report/` (`compute.js`, `render.js`, `index.js`) | `computeWeeklyReport()`, `renderWeeklyReport()` (최근 7일 수면 평균·식사/우유/간식 평균·영양제/등원/발열 일수·일별 수면 막대 그래프) |
| 음성 입력 & Headless 엔진 | `js/features/voice/` (`timeParser.js`, `intentParser.js`, `geminiTransport.js`, `geminiClient.js`, `executor.js`, `recorder.js`, `index.js`), `voice-headless.html`, `js/voiceHeadless.js` *(호환 심: `voice.js`, `voiceTime.js`, `voiceIntent.js`)* | 녹음·브리지(`recorder.js`: Android `window.JihoNativeAudio` 우선 + 무발화 취소 콜백 + Web `MediaRecorder` + `SpeechRecognition` 폴백 + 실패 시 버튼 상태 복구), Gemini API(`geminiClient.js`·`geminiTransport.js`: `x-goog-api-key`, `gemini-3.5-flash-lite` → `gemini-helium` → `gemini-4-hydrogen` 3단 폴백 + 모델당 9초 타임아웃), 통합 실행기(`executor.js`: 로컬·AI 표준 액션 정규화·단일 `executeVoiceActions()` 순차 트랜잭션 및 `{ ok, committedSummaries, message }` 결과 반환), 공용 한국어 시각·의도 파서(`timeParser.js`, `intentParser.js`), 위젯 투명 팝업 전용 경량 진입점(`voice-headless.html`, `js/voiceHeadless.js`: `window.__runHeadlessVoiceAudio` + `JihoVoicePopupBridge`) |
| 공용 UI 인프라 | `js/ui/render.js`, `js/ui/modals.js`, `js/ui/logList.js`, `js/ui/modalManager.js`, `js/ui/accordion.js`, `js/ui/toast.js` | `renderAll()`·`togglePastLogs()` 오케스트레이션(`render.js`), 레지스트리 모달 일괄 마운트(`modals.js`), 공용 오늘/이전 기록 날짜별 그룹 렌더러(`logList.js`), 모달 스택·히스토리 직렬화(`modalManager.js`), 아코디언(`accordion.js`), 하단 토스트(`toast.js`) |

## 2. 안드로이드 앱 모듈 매핑 (`android/`)

| 기능 영역 | 담당 파일 | 주요 클래스 / 역할 |
|---|---|---|
| 메인 화면 (WebView) & 공용 네이티브 음성 엔진 | `android/app/src/main/java/com/jihocare/app/ui/MainActivity.kt`, `NativeAudioBridge.kt`, `AudioRecorderController.kt`, `VoiceSilenceDetector.kt`, `res/layout/activity_main.xml` | 내장 웹 보드 로드, 역할 동기화, 앱 실행 시 자동 업데이트 확인, Android 15+ 시스템 바·컷아웃·키보드 인셋(`WindowInsets`) 대응, `AudioRecorderController` + 적응형 `VoiceSilenceDetector`(초반 450ms 노이즈 플로어 보정·2틱 발화 확정·1.8초 무음 자동 종료·8초 무발화 타임아웃) 공용 녹음 엔진(`VOICE_RECOGNITION` 우선/`MIC` 폴백, `MPEG_4`+`AAC`, 16kHz/64kbps, 최대 60초), `window.JihoNativeAudio` 브리지 유지 및 무음 자동 종료 연동 |
| 위젯 투명 음성 팝업 | `android/app/src/main/java/com/jihocare/app/ui/VoiceCaptureActivity.kt`, `res/layout/activity_voice_capture.xml`, `res/drawable/bg_btn_voice.xml`, `bg_voice_mic_circle.xml`, `bg_voice_pulse_ring.xml` | 위젯 상단 `🎤` 버튼(`requestCode=23`)으로 실행되는 투명 팝업(`Theme.JihoCare.QuickPicker`, `noHistory` 미설정으로 권한 다이얼로그 보호), 오프라인 0ms 사전 체크, 즉시 자동 녹음 + 실시간 음량 펄스 + 250ms 지연 `voice-headless.html` 숨김 WebView 프리로드, `prefs.myRole`·`prefs.cachedGeminiApiKey` 직접 전달, 분석 중 `FLAG_KEEP_SCREEN_ON`, 완료 시 `appScope` 즉각 위젯·알림 갱신 및 2.5초 결과 확인 카드, 실패 시 `[다시 말하기]` |
| 설정 화면 & 권한 | `android/app/src/main/java/com/jihocare/app/ui/SettingsActivity.kt`, `res/layout/activity_settings.xml` | 역할 선택, 4종 권한 체크리스트(알림·아이알리미·배터리·자동 업데이트 설치), 가족 알림 및 스마트 리마인더 스위치, 현재 버전 표시 및 수동 업데이트 확인, 상·하단 시스템 바 인셋 대응 |
| 5x4 초대형 큰글씨 위젯 & 투명 빠른 선택 팝업 | `android/app/src/main/java/com/jihocare/app/widget/JihoWidgetProvider.kt`, `WidgetUiStateMapper.kt`, `WidgetActionReceiver.kt`, `ui/ConditionPickerActivity.kt`, `res/layout/widget_jiho_care.xml`, `res/layout/activity_condition_picker.xml`, `res/xml/jiho_widget_info.xml` | 3단 균일 2분할 6버튼(1단 수면·식사 원탭 / 2단 `간식·우유·약`·배변 팝업 / 3단 영양제 원탭·컨디션 팝업), 팝업 3버튼 `FrameLayout` + 우상단 `▾` 힌트 및 `"선택하기"` 통일, 투명 빠른 선택 팝업 3종(간식·우유·일반약·해열제 2계열[교차복용 배지·조기 투약 확인] / 대변·소변·묽은변 / 컨디션 5종), `묽은변` 당일 경고 지속, `ScrollView`·`WindowInsets`·큰글씨 유동 높이, 실시간 수면 타이머(`autoSize`), 오늘 요약(`🍚 밥 · 🍼 우유 · 🍪 간식 · 💤 수면시간 · 💩 대변 [· 컨디션]`) |
| 앱 내 자동 업데이트 | `android/app/src/main/java/com/jihocare/app/updater/AppUpdateParser.kt`, `AppUpdateManager.kt`, `UpdateUiController.kt`, `res/xml/file_paths.xml` | GitHub Releases `version.json` 조회·파싱, APK 스트리밍 다운로드(진행률), `FileProvider` 설치 실행 및 건너뛴 버전 관리 |
| 데이터 & 동기화 | `android/app/src/main/java/com/jihocare/app/data/CarePrefs.kt`, `FirestoreRepository.kt`, `CareModels.kt`, `TimeUtils.kt`, `FeverMedCalculator.kt`, `NetworkUtils.kt`, `PendingWriteQueue.kt`, `sync/PendingWriteFlusher.kt`, `sync/PendingWriteSyncWorker.kt`, `sync/SmartReminderEvaluator.kt`, `sync/CareNotificationHelper.kt`, `sync/CareSyncService.kt`, `sync/WidgetRefreshWorker.kt` | SharedPreferences, Firestore 멱등 쓰기·실시간 동기화, 해열제 교차복용(4h/6h/2h) 계산, 실제 시각 기준 최신 항목 선택, 오프라인 `WorkManager` 대기 큐(최대 30건·24h TTL·낙관적 `loadEffectiveState()`·`SLEEP_START`/`SLEEP_END` 의도 기반), 가족·상시 동기화·스마트 리마인더 알림, 주기적 위젯 갱신 |
| 아이알리미 자동 감지 | `android/app/src/main/java/com/jihocare/app/ialimi/IalimiNotificationParser.kt`, `IalimiNotificationListener.kt` | 어린이집 알림 파싱 및 중복 방지 등·하원 자동 기록 |
| 빌드 & 자동 릴리즈 | `android/app/build.gradle.kts`, `.github/workflows/build-android-apk.yml` | `BuildConfig`·고정 키스토어 서명, `versionCode` 자동 증가(`100 + run_number`), PR 자동 단위 테스트·빌드 검증(릴리즈 제외), `main` push 시 GitHub Release 자동 발행 |

## 3. 핵심 도메인 규칙

### 음성 입력 자동 분류 순서 (`js/features/voiceIntent.js` → `js/features/voice.js`)
1. **요일 일정 (`월~일요일`)**: `연장`, `휴가`, `휴원`, `방문` 키워드 감지 시 해당 요일 일정 체크 및 메모 추가
2. **수면 (`js/features/sleepVoice.js` → `js/features/sleep.js`)**:
   - 시작 시각 지정(`"9시에 잤어"`, `"30분 전에 잤어"`, `"어제 밤 10시에 잤어"`, `"방금 잤어"`) → `startSleepAt()` (이미 수면 중이면 시작 시각 보정 + `[되돌리기]`)
   - 기상 시각 지정(`"7시에 일어났어"`, `"방금 일어났어"`) → `endSleepAt()` (비수면 시 안내 토스트)
   - 구간 동시 지정(`"2시부터 4시까지 잤어"`, `"밤 10시에 자서 아침 7시에 일어났어"`, `"어제 밤 8시부터 아침 9시까지 잤어"`, `"어제 오전 10시부터 오후 1시까지 잤어"`, `"30분 전에 자서 방금 일어났어"`, `"1시 반에 잠들어서 3시 반에 일어났어"`, `"2시에 잠자고 4시에 일어났어"`) → `recordSleepRange()` (`yesterday` 24시간 분 단위 상속·진행 중 수면과 겹침 방어)
   - 시각 미지정 토글(`"잤어"`, `"수면 시작"`, `"일어났어"`, `"기상"`, `"수면"`) → `toggleSleep()`
   - `낮잠이불`, `잠옷`, `혼자서`, `피자고구마` 등 일반 명사·비수면 문장은 단어 경계로 오탐을 방지해 다음 단계 통과
3. **등·하원**: `등원` ↔ `하원` (`recordDaycareAt()`, 공용 시각 파서 적용 · 과거 시각 삽입 시 `sortActionLogsDesc` 후 상단 상태 재계산)
4. **외출**: `외출.*(돌아왔|복귀|도착|끝|마쳤)|집 도착` → 복귀 / 그 외 `외출` → 시각 표현 제거 후 장소 추출(`extractOutingMemo`)하여 외출 기록 (`recordOutingAt()`, 어제 복귀 시 오늘 메모 비오염)
5. **식사 전 우선 분류 (순서 주의)**:
   - `유산균|영양제|비타민|프로바이오틱스` → `영양제 🌿`
   - `우유|분유` → `우유 🍼`
   - **해열제 특정 계열 (`parseFeverMedFromText`)** → `healthLogs`(`fever_med`) 기록 + 용량(`ml`) 자동 추출 및 교차복용 타이머 연동 (`타이레놀/세토펜/아세트아미노펜/빨간 챔프` vs `부루펜/맥시부펜/이부프로펜/덱시부프로펜/파란 챔프`)
   - 일반 약(`해열제|시럽|단독 약`, `약간`/`예약`/`약속`/`약국` 비충돌) → `약 💊` (`mealLogs`)
   - `간식|과일|과자` → `간식·기타 🍪`
6. **건강 · 체온 · 배변 · 컨디션 (`식사` 분기보다 먼저 검사)**:
   - 체온(`체온/열 34~42도` 또는 단독 `34.0~42.5도/℃`) → `recordTemperature`
   - `묽은 변|설사|물똥` → `recordBowel('묽은변', '⚠️')` *(대변보다 먼저 검사)*
   - `대변|응가|똥` → `recordBowel('대변', '💩')`
   - `소변|쉬야|오줌` → `recordBowel('소변', '💧')`
   - 컨디션(`구토/토했`, `콧물`, `기침`, `보챔/칭얼`, `컨디션 좋/기분 좋`) → `recordCondition`
7. **식사**: `밥|식사|이유식` 또는 `아침|점심|저녁`(단, `내일|모레|준비물|챙기|챙겨` 메모 제외) → `식사 🍚`
   > `아침/점심/저녁`이 식사 키워드에 포함되어 있으므로, 영양제·우유·해열제/약·간식 및 건강(체온·배변·컨디션) 분기를 반드시 `식사`보다 먼저 검사합니다.
8. **그 외 일반 문장**: `checklist`에 자동 등록 (미래 시각 제한 예외)
- 단위 테스트: `node --test tests/wiringContract.test.mjs tests/timeline.test.mjs tests/sleepVoice.test.mjs tests/healthHelpers.test.mjs tests/voiceTime.test.mjs tests/voiceIntent.test.mjs tests/daycareHelpers.test.mjs tests/voiceSummary.test.mjs` (54건)

### 시간 형식 규칙
- 저장 및 화면 표시 문자열은 `오전/오후 H:MM` 형식으로 통일 (`getTimeStr()`, `formatTime24ToKo()`).
- `<input type="time">` 연동 시에는 `parseKoTimeTo24()` / `toTimeInputValue()`를 통해 `HH:MM` 24시간 형식으로 변환합니다.

### 안드로이드 앱 UI · 위젯 · 자동 업데이트 규칙
- 최신 버전 정보는 `https://github.com/gpcs99/jiho-care/releases/latest/download/version.json`에서 조회하며 `remote.versionCode > BuildConfig.VERSION_CODE`일 때만 업데이트 팝업을 표시합니다.
- 덮어쓰기 업데이트를 위해 GitHub Actions는 고정 서명 키 Secrets(`SIGNING_KEYSTORE_BASE64`, `SIGNING_STORE_PASSWORD`, `SIGNING_KEY_ALIAS`, `SIGNING_KEY_PASSWORD`)로 `assembleRelease`를 서명합니다.
- `MainActivity`, `SettingsActivity`는 `targetSdk = 35`(Android 15+) Edge-to-Edge 환경에서 상단 상태바(알림창·컷아웃) 및 하단 내비게이션 바·키보드와 겹치지 않도록 `WindowCompat.setDecorFitsSystemWindows(window, false)` + `ViewCompat.setOnApplyWindowInsetsListener`로 여백을 동적 적용하고, 인디고 상단 바 위 상태바 아이콘은 흰색(`isAppearanceLightStatusBars = false`)으로 유지합니다.
- 위젯 레이아웃 수정 시 어르신 가독성을 위해 5x4 3단 균일 2분할 배치(2+2+2: 수면·식사 / `간식·우유·약`·배변 / 영양제·컨디션), 팝업 3버튼 우상단 `▾` 힌트와 미기록 `"선택하기"` 통일, `minResizeHeight="210dp"`, 투명 빠른 선택 팝업 3종(간식·우유·일반약·해열제 2계열 교차복용 연동 / 배변 / 컨디션), `묽은변` 당일 경고 지속(`looseStoolCount > 0`), `autoSizeTextType="uniform"`, `includeFontPadding="false"`를 유지합니다.
- 위젯·팝업 쓰기 동작은 `NetworkUtils.isOnline()` 사전 체크 + 타임아웃(`ConditionPickerActivity` 8초 / `WidgetActionReceiver` 6.5초) + `PendingWriteQueue`/`PendingWriteSyncWorker` 오프라인 자동 재전송을 거쳐야 하며, `clientEventId` 기반 트랜잭션 멱등성과 `SLEEP_START`/`SLEEP_END` 의도 기반 명령을 유지합니다.
- 위젯 오늘 요약 바(`tvTodaySummary`) 및 상시 동기화 알림(`BigTextStyle`)의 요약 문구는 `CareSummaryCalculator.formatTodaySummaryLine()`으로 통일하며 `🍚 밥 · 🍼 우유 · 🍪 간식 · 💤 수면시간 · 💩 대변` 순서를 유지하고 당일 컨디션 기록이 있으면 뒤에 ` · ${icon} ${shortTag}`를 붙입니다(`autoSizeMinTextSize="10sp"`로 좁은 폭 잘림 방지).
