# 지호 돌봄 보드 (`jiho-care`) 프로젝트 가이드

## 1. 개요 및 배포 환경
- **기술 스택:** 순수 HTML / Tailwind CSS (CDN) / Vanilla JS (네이티브 ES Module), Firebase (Firestore 실시간 동기화, FCM)
- **배포 방식:** 별도 빌드 도구(`npm`, Vite 등) 없이 `jiho-care` 폴더를 그대로 Netlify에 드래그앤드롭 배포
- **로컬 테스트 방법:** ES Module(`type="module"`)을 사용하므로 탐색기에서 `index.html`을 직접 열지 말고(`file://` CORS 제한), 간단한 로컬 웹서버로 실행하세요:
  ```powershell
  python -m http.server 8080
  ```
  브라우저에서 `http://localhost:8080` 접속
- **순수 로직 · 배선 계약 단위 테스트 (Node.js 내장 `node:test`, 현재 54건):**
  ```powershell
  node --test tests/wiringContract.test.mjs tests/timeline.test.mjs tests/sleepVoice.test.mjs tests/healthHelpers.test.mjs tests/voiceTime.test.mjs tests/voiceIntent.test.mjs tests/daycareHelpers.test.mjs tests/voiceSummary.test.mjs
  ```

## 2. 디렉토리 구조

```text
jiho-care/
├── .agent/rules/
│   └── jiho-care.md           # AI 작업 시 자동 적용되는 프로젝트 규칙
├── .github/workflows/
│   └── build-android-apk.yml  # 안드로이드 테스트·고정 서명 APK 빌드·GitHub Release 자동 발행
├── android/                   # 안드로이드 동반 앱 (5x4 초대형 큰글씨 위젯·투명 빠른 선택 팝업 3종·투명 음성 팝업·아이알리미·자동 업데이트·WebView)
├── docs/
│   ├── schema.md              # Firestore 데이터 스키마 및 appState 구조
│   └── features.md            # 웹·안드로이드 기능별 모듈 매핑 및 도메인 규칙
├── css/
│   └── styles.css             # 공통 스타일
├── js/
│   ├── config.js              # Firebase 설정 및 공통 상수 (ROLES, MEAL_CATEGORIES, MEAL_ICON_MAP 등)
│   ├── state.js               # appState, 역할(setRole), Firestore/로컬 동기화
│   ├── utils.js               # 날짜/시간 파싱·포맷·정렬, HTML 이스케이프
│   ├── main.js                # 얇은 진입점 (레지스트리 모달·전역 핸들러 자동 등록, 롤오버, 타이머)
│   ├── voiceHeadless.js       # 위젯 투명 음성 팝업 전용 경량 Headless 음성 분석·저장 엔진 진입점
│   ├── ui/
│   │   ├── accordion.js       # 섹션 접기/펼치기, 상단 빠른 이동
│   │   ├── logList.js         # 공용 "오늘/이전 기록 날짜별 그룹핑 + 접기/펼치기" 렌더러
│   │   ├── modalManager.js    # 공통 모달 스택, 바깥 클릭(드래그/스와이프 방어), history/popstate 동기화
│   │   ├── modals.js          # 등록된 도메인 모달 8종 HTML을 #modals-root에 마운트
│   │   ├── render.js          # renderAll() 오케스트레이션, togglePastLogs() 및 섹션 렌더러 re-export
│   │   └── toast.js           # 하단 토스트 및 1회성 되돌리기 버튼
│   └── features/
│       ├── registry.js        # 전체 도메인 feature 등록·모달·windowHandlers 자동 취합
│       ├── summary/           # 상단 현재 상태 & 오늘 담당 요약 & 오늘 돌봄 요약 칩 (render, index)
│       ├── timeline/          # 지호의 하루: 최근 7일 통합 타임라인 & 필터·정렬·아코디언 (compute, render, index)
│       ├── daycare/           # 등·하원/외출/알림 로그 (helpers, actions, render, modal, index)
│       ├── sleep/             # 수면 트래커 & 수면 음성 파서 (voiceParser, actions, render, modal, index)
│       ├── meal/              # 식사·우유·간식·약·영양제 & 필터/검색 (actions, render, modal, index)
│       ├── health/            # 체온·해열제 교차복용·배변·컨디션 (helpers, actions, render, modal, index)
│       ├── checklist/         # 공지 & 반복 준비물 체크리스트 (actions, render, modal, index)
│       ├── schedule/          # 주간 보드·월간 달력·날짜별 기록 (state, dayLogs, calendar, actions, render, modals, index)
│       ├── report/            # 최근 7일 돌봄 리포트 (compute, render, index)
│       ├── voice/             # 음성 입력 (timeParser, intentParser, geminiClient, executor, recorder, index)
│       └── *Helpers.js / sleepVoice.js / voice*.js  # 기존 import 경로 100% 하위 호환 re-export 심
├── tests/                     # Node.js 내장 node:test 단위·배선 계약 테스트 (APK 번들 제외)
├── index.html                 # 메인 레이아웃 및 앱 진입점
├── voice-headless.html        # 위젯 투명 음성 팝업 전용 경량 HTML 진입점 (APK assets 번들 포함)
├── firebase-messaging-sw.js   # 백그라운드 푸시 알림 서비스 워커
└── _redirects                 # Netlify SPA 라우팅 (`/* /index.html 200`)
```

## 3. 상세 문서 안내
- **데이터 구조 / DB 스키마 확인:** [docs/schema.md](docs/schema.md)
- **기능별 수정 위치 / 음성·시간 규칙 확인:** [docs/features.md](docs/features.md)
- **AI 협업 규칙:** [.agent/rules/jiho-care.md](.agent/rules/jiho-care.md)

## 4. 음성 입력 및 AI 분석 설정 (Gemini API)
- **전 영역 한국어 시각 파싱:** 수면·건강(체온·해열제·배변·컨디션)·식사·등하원·외출 모두 `"7시에 대변 봤어"`, `"30분 전에 기침했어"`, `"어제 밤 10시에 대변 봤어"`처럼 현재 시각 기준 과거 최근접 시각으로 자동 기록·시간순 정렬됩니다. (전날 자동 추론 한도: 수면 16시간 / 일반 기록 8시간, 미래 시각 오기록 차단)
- **해열제 계열 자동 분기:** `"6시에 타이레놀 5미리 먹었어"`, `"맥시부펜 4.5cc 먹였어"`처럼 계열이 명확한 해열제는 용량(`ml`)과 함께 `healthLogs`(`fever_med`)에 기록되어 교차복용 타이머에 즉시 연동되며, 계열이 불명확한 일반 약/감기약은 `mealLogs`(`약`)로 안전하게 기록됩니다.
- **Gemini AI 음성 분석:** 음성 메모 카드의 **`⚙️ AI 설정`** 버튼으로 Google AI Studio Gemini API 키를 브라우저(`localStorage`의 `jiho_gemini_api_key`, 가족 기기 동기화)에 저장해 사용할 수 있습니다. 키가 등록되면 새 녹음 시작 전 남아 있는 `SpeechRecognition` 세션을 `stopActiveRecognition()`(`abort()`)으로 정리한 뒤 최대 60초 녹음하고, API 키를 `x-goog-api-key` HTTP 헤더로 전송하여 `gemini-3.5-flash-lite` 1순위(`thinkingLevel: 'MINIMAL'`) → `gemini-helium` 2순위(`MINIMAL`) → `gemini-4-hydrogen` 3순위(`LOW`) 순으로 모델당 9초 타임아웃 및 오류(타임아웃·400/403 모델 제한·404·429·5xx·빈 응답/JSON 파싱 실패) 시 자동 폴백으로 복합 지시(`schedule`/`sleep`/`daycare`/`outing`/`meal`/`health`/`checklist`)를 순차 트랜잭션으로 분석·반영합니다. 안드로이드 앱 WebView 환경(`window.JihoNativeAudio`) 및 홈 화면 위젯 투명 음성 팝업(`VoiceCaptureActivity`)에서는 공통 `AudioRecorderController` + 적응형 `VoiceSilenceDetector`(초반 450ms 노이즈 플로어 보정·연속 2틱 발화 확정·1.8초 무음 자동 종료·8초 무발화 타임아웃)로 네이티브 `MediaRecorder`(`VOICE_RECOGNITION` 우선/`MIC` 폴백, `MPEG_4`+`AAC`, 16kHz/64kbps, 최대 60초) 녹음을 수행한 뒤 Base64(`audio/mp4`)를 공용 `analyzeInlineAudioWithGemini()` 경로로 분석합니다. 위젯 팝업은 경량 `voice-headless.html` + `js/voiceHeadless.js`를 지연 프리로드해 7개 도메인 실행기(`executor.js`)를 100% 재사용하며, 완료 시 결과 확인 카드 표시 및 위젯·상시 알림 즉각 갱신을 수행합니다. 일반 웹 브라우저에서는 기존 Web `MediaRecorder` / `SpeechRecognition` 경로를 유지하며, 키가 없거나 오류가 발생하면 버튼 상태를 즉시 복구해 정확한 사유를 안내합니다.

## 5. 안드로이드 동반 앱 (`android/`)
- **주요 기능:**
  - **5x4 초대형 큰글씨 홈 화면 위젯 · 투명 음성 팝업 & 상태표시줄 상시 알림:** 상단 헤더 우측 `🎤` 음성 버튼(`VoiceCaptureActivity` — 앱 전환 없이 투명 팝업에서 자동 녹음·적응형 무음 자동 종료·실시간 음량 펄스·경량 `voice-headless.html` AI 분석·2.5초 결과 요약 확인·`[다시 말하기]`) + 어르신도 한눈에 볼 수 있는 3단 균일 2분할 초대형 버튼(1단: 수면·식사 원탭 / 2단: `간식·우유·약`·배변 팝업 / 3단: 영양제 원탭·컨디션 팝업) + 팝업 3버튼 우상단 `▾` 힌트 및 빈 상태 `"선택하기"` 통일 + 투명 빠른 선택 팝업 3종(`ConditionPickerActivity` — 간식·우유·일반약·해열제 2계열[아세트아미노펜/이부·덱시부프로펜 교차복용 배지·조기 투약 1회 확인] / 배변 / 컨디션) + 묽은변 당일 경고 지속(`소변 HH:MM · ⚠️묽은`) + 실제 시각 기준 최신 섭취·배변 표시 + 오프라인 `WorkManager` 대기 큐 자동 재전송(낙관적 갱신·멱등성) + Android 15 인셋/스크롤/큰글씨 대응 + 실시간 수면 경과 타이머·오늘 요약(`🍚 밥 · 🍼 우유 · 🍪 간식 · 💤 수면시간 · 💩 대변 [· 컨디션]`, 상태표시줄 `BigTextStyle` 지원, 가로·세로 크기 조절 지원)
  - **아이알리미 자동 감지 & 가족 푸시 알림:** 어린이집 등·하원 알림 자동 기록 및 가족 간 실시간 알림
  - **앱 내 자동 업데이트 (In-App Updater):** 앱 실행 시 GitHub Releases 최신 `version.json` 자동 조회 → 새 버전 팝업 → `[지금 업데이트]` 1탭 다운로드 및 설치(`FileProvider`). 설정 화면 하단에서 현재 버전 확인 및 **`🔄 최신 버전 확인`** 수동 실행 가능
  - **웹 보드 내장 · 네이티브 음성 브리지 & 시스템 바 대응:** 기존 웹 UI를 APK 내부 assets에 번들링해 `WebView`로 바로 표시하며, `NativeAudioBridge`(`window.JihoNativeAudio`)로 WebView 마이크 `NotReadableError`를 우회하는 네이티브 AI 음성 녹음을 지원하고, Android 15+ Edge-to-Edge 환경에서 상단 상태바(알림창·컷아웃)·하단 내비게이션 바·키보드 여백(`WindowInsets`)을 자동 반영
- **APK 자동 빌드 & 릴리즈:**
  - `main` 브랜치에 push하거나 GitHub 저장소의 **Actions → Build Jiho-Care Android APK → Run workflow**를 실행하면 단위 테스트 실행 후 `versionCode`(`100 + GITHUB_RUN_NUMBER`)·`versionName`(`1.0.${GITHUB_RUN_NUMBER}`)이 자동 증가된 APK를 빌드해 **GitHub Releases (latest)**에 `jiho-care-android.apk`와 `version.json`을 자동 업로드합니다. PR 생성/갱신 시에도 `testDebugUnitTest assembleRelease`(임시 debug 서명 폴백)가 자동 검증되며 릴리즈 발행은 제외됩니다.
  - **고정 서명 키 Secrets (필수):** 기존 앱 위에 덮어쓰기 자동 업데이트가 동작하려면 저장소 `Settings → Secrets and variables → Actions`에 `SIGNING_KEYSTORE_BASE64`, `SIGNING_STORE_PASSWORD`, `SIGNING_KEY_ALIAS`, `SIGNING_KEY_PASSWORD` 4개가 등록되어 있어야 합니다(저장소는 Public 유지).
  - **최초 1회 설치 안내:** Releases 페이지에서 `jiho-care-android.apk`만 내려받아 설치하고(`version.json`은 앱 내부 자동 조회용), 앱 설정에서 **④ 앱 자동 업데이트 설치 권한(`알 수 없는 앱 설치`)**을 허용해 두면 이후부터 앱 내에서 원탭 자동 업데이트됩니다.
