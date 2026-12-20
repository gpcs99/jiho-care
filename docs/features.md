# 기능별 모듈 매핑 및 도메인 규칙

## 1. 웹 기능 ↔ 파일 매핑

| 기능 영역 | 담당 파일 | 주요 함수 / 역할 |
|---|---|---|
| 앱 진입점 & 전역 핸들러 | `js/main.js` | 모달 마운트 및 8종 `registerModal`, 날짜/역할 초기화, `window.*` 바인딩, 30초 수면 경과·해열제 교차복용 타이머, 자정 롤오버 시 반복 준비물 자동 초기화, `modalManager` 통합 키보드(ESC/ENTER)·스와이프 |
| 설정 & 상수 | `js/config.js` | `firebaseConfig`, `DAY_NAMES`, `ROLES`, `MAX_LOGS`(300), `RECENT_DISPLAY_LIMIT`(10) |
| 상태 & 동기화 | `js/state.js` | `appState`(`healthLogs` 포함), `saveState()`, `runBoardTransaction()`, `initSync(renderCallback, onInitialSyncCallback)`, `setRole()`, `weekDates` |
| 유틸리티 | `js/utils.js` | 날짜/시간 포맷·정렬(`buildDateKey`, `getTodayKey`, `getTimeStr`, `formatTimeFromDate`, `parseKoTimeTo24`, `parseTimeToMinutes`, `compareDateTimeLogsDesc`, `formatDateTimeLabel`), `escapeHtml`, `getPersonBadge` |
| 등·하원 / 외출 | `js/features/daycare.js`, `js/features/daycareHelpers.js` | `toggleDaycare()`, `toggleOuting()`, `recordDaycareAt()`, `recordOutingAt()`, `undoActionRecord()`, `recalcStatusFromLogs()`, 로그 수정/삭제 모달, 순수 헬퍼(`sortActionLogsDesc`, `computeStatusFromLogs`, `extractOutingMemo`, `hasDuplicateActionLog`, `findPriorOutingMemoForDate`) |
| 수면 트래커 | `js/features/sleep.js`, `js/features/sleepVoice.js` | `toggleSleep()`, `startSleepAt()`, `endSleepAt()`, `recordSleepRange()`, `sortSleepLogsDesc()`, `undoSleepStart()`/`undoSleepStartAdjust()`/`undoSleepEnd()`/`undoSleepRangeLog()`, 수면 시간 수정 모달, DOM/Firebase 무의존 수면 음성 파서(`parseSleepVoiceCommand`, `resolveGeminiSleepAction` — `voiceTime.js` 공용 파서 사용) |
| 식사·간식·약·영양제 | `js/features/meal.js` | `recordMeal()`, `recordMealWithNote()`, `sortMealLogsDesc()`, `undoMealRecord()`, `openMealEditModal()`, `saveMealEdit()`, `deleteMealLog()` |
| 건강·체온·해열제·배변 | `js/features/health.js`, `js/features/healthHelpers.js` | `computeFeverMedStatus()`, `recordTemperature()`, `recordFeverMed()`, `recordBowel()`, `recordCondition()`(커스텀 `timeMs`/`dateKey`/`silentToast` 지원), 4종(배변[대변·소변·묽은변]·체온·해열제·컨디션) 수정 모달(`openHealthEditModal()`, `saveHealthEdit()`, `deleteEditingHealthLog()`, 닫기 시 입력 초기화), `undoHealthLog()`, `deleteHealthLog()`(트랜잭션), 순수 헬퍼(`buildTimeMsForDateKey`, `sortHealthLogsDesc`, `parseTimeInputHHMM`) |
| 공지 & 반복 준비물 | `js/features/checklist.js` | `addChecklistItem()`, `toggleCheck()`, `openChecklistEditModal()`, `saveChecklistEdit()`, `deleteCheck()`, `setChecklistRepeatType()`, `toggleChecklistRepeatDay()`, `resetRecurringChecklistIfNeeded()` |
| 주간 보드 & 달력 | `js/features/schedule.js` | `openEditModal()`, `navigateEditDay()`, `openBatchEditModal()`(`modalManager` 연동), `saveDaySchedule()`, `renderModalDayLogs()`(`healthLogs` 클릭 수정·즉시 갱신 포함), `openDayLogAddModal()`, `openCalendarModal()`, `toggleCalendarMultiSelect()`, `renderCalendar()` |
| 주간 돌봄 리포트 | `js/features/report.js` | `computeWeeklyReport()` (최근 7일 수면 평균·식사/우유/간식 평균·영양제/등원/발열 일수·일별 수면 막대 비율 계산) |
| 음성 입력 | `js/features/voice.js`, `js/features/voiceTime.js`, `js/features/voiceIntent.js` | `startVoiceInput()`(안드로이드 앱 `window.JihoNativeAudio` 브리지 우선 사용 + 일반 웹 `MediaRecorder` 경로 유지, 새 녹음 전 `stopActiveRecognition()`으로 잔여 `SpeechRecognition` 세션 `abort()` 정리, 예외 시 `stream` 트랙 강제 해제, 권한 거부·짧은 녹음·`NotReadableError`·미지원/녹음 실패 사유 토스트 후 Web Speech 폴백), `bindNativeAudioCallbacks()`(`__onNativeAudioStarted`/`__onNativeAudioResult`/`__onNativeAudioError`), `analyzeInlineAudioWithGemini()`(웹 Blob·네이티브 `audio/mp4` Base64 공용 `x-goog-api-key` 요청 경로), `handleVoiceTranscript()`, 공용 한국어 시각 파서(`extractVoicePointTime`, `resolveVoicePointMs`, `stripVoiceTimeExpressions`, `resolveGeminiPointMs` — 수면 16h / 일반 기록 8h 과거 추론 한도 분리), 순수 의도·해열제·건강 라우터(`parseVoiceIntent`, `parseFeverMedFromText`), Gemini AI 분석(`gemini-3.5-flash-lite` / 폴백 `gemini-3.5-flash` + `health`/`daycare`/`outing`/`dateOffset` 지원 + 순차 트랜잭션 + 복합 액션 통합 토스트) |
| 화면 렌더링 | `js/ui/render.js` | `renderAll()`, `renderTodayCareStats()`, `renderSleepSection()`, `renderMealSection()`, `renderHealthSection()`(행 클릭 수정), `renderWeeklyReport()`, `togglePastLogs()` (당일 기록 기본 표시 + 이전 기록 날짜별 묶음 토글), `setMealViewMode()`, `setMealCategoryFilter()`/`setMealSearchQuery()`/`resetMealFilters()`, 섹션 헤더 상태 배지 |
| 하단 토스트 | `js/ui/toast.js` | `showToast()`, `dismissToast()` (성공/오류/정보 공용 하단 토스트 및 1회성 `[되돌리기]` 액션 버튼) |
| 모달 스택 & 히스토리 | `js/ui/modalManager.js` | 8개 모달 스택, `history.pushState`/`popstate` 비동기 직렬화(`committedTokens`·FIFO 큐·`waitingPopstate`, Android WebView 뒤로가기 호환), 드래그·스와이프 방어 바깥 클릭 닫기, body 스크롤 잠금, 포커스 복원 |
| 모달 마크업 | `js/ui/modals.js` | 8개 모달(`healthEditModal` `novalidate` 포함) HTML을 `#modals-root`에 마운트 (`mountModals()`), `z-40`/`z-50`/`z-[60]` 계층화(`#toastContainer: z-[70]`) 및 `max-h-[85vh] overflow-y-auto` |
| 아코디언 & 이동 | `js/ui/accordion.js` | `setSectionOpen()`, `toggleSection()`, `jumpToSection()`, `syncNavActiveStates()` (빠른 이동 바 활성 표시 동기화) |

## 2. 안드로이드 앱 모듈 매핑 (`android/`)

| 기능 영역 | 담당 파일 | 주요 클래스 / 역할 |
|---|---|---|
| 메인 화면 (WebView) & 네이티브 음성 브리지 | `android/app/src/main/java/com/jihocare/app/ui/MainActivity.kt`, `NativeAudioBridge.kt`, `res/layout/activity_main.xml` | 내장 웹 보드 로드, 역할 동기화, 앱 실행 시 자동 업데이트 확인, Android 15+ 상·하단 시스템 바·컷아웃·키보드 인셋(`WindowInsets`) 대응, `window.JihoNativeAudio`(`isAvailable`/`isRecording`/`startRecording`/`stopRecording`/`cancelRecording`) 네이티브 `MediaRecorder`(`MPEG_4`+`AAC`, 16kHz/64kbps, 최대 60초) 녹음 → 백그라운드 Base64(`audio/mp4`) 전달 및 임시 파일 삭제, `RECORD_AUDIO` 런타임 권한 연동, `onPause()` 녹음 취소·`onDestroy()` 리소스 해제 |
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
- 단위 테스트: `node --test tests/sleepVoice.test.mjs tests/healthHelpers.test.mjs tests/voiceTime.test.mjs tests/voiceIntent.test.mjs tests/daycareHelpers.test.mjs` (30건)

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
