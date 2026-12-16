import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import { getFirestore, doc, setDoc, onSnapshot } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";
import { firebaseConfig, isFirebaseConfigured, DAY_NAMES, DEFAULT_CHECKLIST } from './config.js';

export const now = new Date();
export const todayStr = `${now.getFullYear()}년 ${now.getMonth() + 1}월 ${now.getDate()}일 (${DAY_NAMES[now.getDay()]})`;
export const isWeekend = now.getDay() === 0 || now.getDay() === 6;

export function getTargetWeekDates() {
  const d = new Date(now);
  const day = d.getDay();
  const diffToMonday = day === 0 ? 1 : (day === 6 ? 2 : 1 - day);
  const monday = new Date(d);
  monday.setDate(d.getDate() + diffToMonday);

  const week = [];
  for (let i = 0; i < 7; i++) {
    const cur = new Date(monday);
    cur.setDate(monday.getDate() + i);
    const key = `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, '0')}-${String(cur.getDate()).padStart(2, '0')}`;
    week.push({
      key,
      month: cur.getMonth() + 1,
      date: cur.getDate(),
      dayName: DAY_NAMES[cur.getDay()],
      isWeekendDay: cur.getDay() === 0 || cur.getDay() === 6,
      isToday: cur.toDateString() === now.toDateString()
    });
  }
  return week;
}

export const weekDates = getTargetWeekDates();

export function createEmptySchedule() {
  return {
    dropoff: '',
    pickup: '',
    parentStay: false,
    parentVacation: false,
    isHoliday: false,
    extendedCare: false,
    note: ''
  };
}

export let appState = {
  isAtDaycare: false,
  isOuting: false,
  outingMemo: '',
  sleepState: { isSleeping: false, startTime: null, startStr: '' },
  sleepLogs: [],
  mealLogs: [],
  currentStatus: '아직 오늘 기록이 없어요',
  currentStatusSub: '아래 버튼을 누르면 가족 모두에게 바로 표시됩니다.',
  logs: [],
  checklist: DEFAULT_CHECKLIST.map(item => ({ ...item })),
  schedules: {},
  lastEvent: null,
  lastIalimiEventKey: '',
  lastIalimiAt: 0
};

weekDates.forEach((w) => {
  appState.schedules[w.key] = createEmptySchedule();
});

let currentRole = localStorage.getItem('jiho_user_role') || '할머니';
let db = null;
let familyDocRef = null;
let onStateUpdated = () => {};

export function getCurrentRole() {
  return currentRole;
}

export function emitCareEvent(type, title, body, who) {
  const d = new Date();
  const dateKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  appState.lastEvent = {
    id: Date.now(),
    type,
    title,
    body,
    who: who || currentRole,
    dateKey
  };
}

export function setRole(role) {
  currentRole = role;
  localStorage.setItem('jiho_user_role', role);
  document.querySelectorAll('.role-btn').forEach(btn => {
    if (btn.dataset.role === role) {
      btn.className = 'role-btn py-2 rounded-lg text-sm font-black bg-indigo-600 text-white shadow-sm transition';
    } else {
      btn.className = 'role-btn py-2 rounded-lg text-sm font-bold text-slate-600 hover:bg-white/60 transition';
    }
  });
}

export async function saveState() {
  onStateUpdated();
  if (isFirebaseConfigured && familyDocRef) {
    try {
      await setDoc(familyDocRef, appState);
    } catch (e) {
      console.error('Firebase 저장 오류:', e);
    }
  } else {
    localStorage.setItem('jiho_local_state', JSON.stringify(appState));
  }
}

export function initSync(renderCallback) {
  onStateUpdated = renderCallback;

  if (isFirebaseConfigured) {
    const app = initializeApp(firebaseConfig);
    db = getFirestore(app);
    familyDocRef = doc(db, "family_boards", "jiho_main");

    onSnapshot(familyDocRef, (docSnap) => {
      document.getElementById('syncText').textContent = '실시간 연결됨';
      if (docSnap.exists()) {
        const remoteData = docSnap.data();
        appState = { ...appState, ...remoteData };
        weekDates.forEach((w) => {
          if (!appState.schedules[w.key]) {
            appState.schedules[w.key] = createEmptySchedule();
          }
        });
        onStateUpdated();
      } else {
        saveState();
      }
    });
  } else {
    document.getElementById('setupBanner').classList.remove('hidden');
    document.getElementById('syncText').textContent = '로컬 모드';
    const saved = localStorage.getItem('jiho_local_state');
    if (saved) appState = { ...appState, ...JSON.parse(saved) };
    onStateUpdated();
  }
}
