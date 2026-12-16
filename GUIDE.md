# 지호 돌봄 보드 (`jiho-care`) 프로젝트 가이드

## 1. 개요 및 배포 환경
- **기술 스택:** 순수 HTML / Tailwind CSS (CDN) / Vanilla JS (네이티브 ES Module), Firebase (Firestore 실시간 동기화, FCM)
- **배포 방식:** 별도 빌드 도구(`npm`, Vite 등) 없이 `jiho-care` 폴더를 그대로 Netlify에 드래그앤드롭 배포
- **로컬 테스트 방법:** ES Module(`type="module"`)을 사용하므로 탐색기에서 `index.html`을 직접 열지 말고(`file://` CORS 제한), 간단한 로컬 웹서버로 실행하세요:
  ```powershell
  python -m http.server 8080
  ```
  브라우저에서 `http://localhost:8080` 접속

## 2. 디렉토리 구조

```text
jiho-care/
├── .agent/rules/
│   └── jiho-care.md           # AI 작업 시 자동 적용되는 프로젝트 규칙
├── docs/
│   ├── schema.md              # Firestore 데이터 스키마 및 appState 구조
│   └── features.md            # 기능별 모듈 매핑 및 음성/시간 도메인 규칙
├── css/
│   └── styles.css             # 공통 스타일
├── js/
│   ├── config.js              # Firebase 설정 및 공통 상수
│   ├── state.js               # appState, 역할(setRole), Firestore/로컬 동기화
│   ├── utils.js               # 날짜/시간 파싱·포맷, HTML 이스케이프
│   ├── main.js                # 진입점, window 전역 핸들러 바인딩, 타이머
│   ├── ui/
│   │   ├── accordion.js       # 섹션 접기/펼치기, 상단 빠른 이동
│   │   ├── modals.js          # 7개 모달 마크업 렌더링
│   │   └── render.js          # 화면 전체 및 수면/식사 섹션 렌더링
│   └── features/
│       ├── daycare.js         # 등·하원, 외출, 알림 로그 수정/삭제
│       ├── sleep.js           # 수면 시간 트래커 및 수정/삭제
│       ├── meal.js            # 식사·우유·간식·약·영양제 기록 및 수정/삭제
│       ├── checklist.js       # 공지 & 준비물 체크리스트
│       ├── schedule.js        # 주간 보드, 월간 달력, 날짜별 돌봄 기록 추가
│       └── voice.js           # 음성 입력 (Gemini Flash AI 분석 + Web Speech 폴백)
├── index.html                 # 메인 레이아웃 및 앱 진입점
├── firebase-messaging-sw.js   # 백그라운드 푸시 알림 서비스 워커
└── _redirects                 # Netlify SPA 라우팅 (`/* /index.html 200`)
```

## 3. 상세 문서 안내
- **데이터 구조 / DB 스키마 확인:** [docs/schema.md](docs/schema.md)
- **기능별 수정 위치 / 음성·시간 규칙 확인:** [docs/features.md](docs/features.md)
- **AI 협업 규칙:** [.agent/rules/jiho-care.md](.agent/rules/jiho-care.md)

## 4. AI 음성 입력 설정 (Gemini API)
- 음성 메모 카드의 **`⚙️ AI 설정`** 버튼으로 Google AI Studio Gemini API 키를 브라우저(`localStorage`의 `jiho_gemini_api_key`)에 저장해 사용할 수 있습니다.
- 키가 등록되면 최대 60초 녹음 후 `gemini-3.5-flash-lite` 모델로 복합 지시를 분석·반영하며, 키가 없거나 오류/한도 초과 시 기존 브라우저 `SpeechRecognition`으로 자동 전환됩니다.

## 5. 안드로이드 동반 앱 (`android/`)
- **주요 기능:** 4x2 홈 화면 위젯(수면/식사/간식·우유 2단 1탭/영양제 + 실시간 경과시간·오늘 요약), 아이알리미 등·하원 알림 자동 감지, 가족 실시간 푸시 알림, 기존 웹페이지 WebView 내장
- **APK 빌드:** `main` 브랜치에 push하거나 GitHub 저장소의 **Actions → Build Jiho-Care Android APK → Run workflow**를 실행하면 `jiho-care-android-apk` 아티팩트에서 바로 설치 가능한 APK를 내려받을 수 있습니다.
