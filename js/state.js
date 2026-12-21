import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import {
  deleteField,
  doc,
  getFirestore,
  onSnapshot,
  runTransaction,
  setDoc,
  updateDoc
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";
import { firebaseConfig, isFirebaseConfigured, DAY_NAMES, DEFAULT_CHECKLIST } from './config.js';
import { showToast } from './ui/toast.js';

function buildDateKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatTodayStr(d) {
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 (${DAY_NAMES[d.getDay()]})`;
}

export let now = new Date();
export let todayStr = formatTodayStr(now);
export let isWeekend = now.getDay() === 0 || now.getDay() === 6;
let currentDateKey = buildDateKey(now);

export function getTargetWeekDates(baseDate = now) {
  const d = new Date(baseDate);
  const day = d.getDay();
  const diffToMonday = day === 0 ? 1 : (day === 6 ? 2 : 1 - day);
  const monday = new Date(d);
  monday.setDate(d.getDate() + diffToMonday);

  const week = [];
  for (let i = 0; i < 7; i++) {
    const cur = new Date(monday);
    cur.setDate(monday.getDate() + i);
    const key = buildDateKey(cur);
    week.push({
      key,
      month: cur.getMonth() + 1,
      date: cur.getDate(),
      dayName: DAY_NAMES[cur.getDay()],
      isWeekendDay: cur.getDay() === 0 || cur.getDay() === 6,
      isToday: cur.toDateString() === baseDate.toDateString()
    });
  }
  return week;
}

export let weekDates = getTargetWeekDates(now);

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
  healthLogs: [],
  currentStatus: '아직 오늘 기록이 없어요',
  currentStatusSub: '아래 버튼을 누르면 가족 모두에게 바로 표시됩니다.',
  logs: [],
  checklist: DEFAULT_CHECKLIST.map(item => ({ ...item })),
  schedules: {},
  lastEvent: null,
  lastIalimiEventKey: '',
  lastIalimiAt: 0
};

function ensureWeekSchedules(stateObj) {
  if (!stateObj.schedules || typeof stateObj.schedules !== 'object') {
    stateObj.schedules = {};
  }
  weekDates.forEach((w) => {
    if (!stateObj.schedules[w.key]) {
      stateObj.schedules[w.key] = createEmptySchedule();
    }
  });
}

ensureWeekSchedules(appState);

export function refreshDateContext(referenceDate = new Date()) {
  const nextKey = buildDateKey(referenceDate);
  if (nextKey === currentDateKey) return false;

  currentDateKey = nextKey;
  now = referenceDate;
  todayStr = formatTodayStr(now);
  isWeekend = now.getDay() === 0 || now.getDay() === 6;
  weekDates = getTargetWeekDates(now);
  ensureWeekSchedules(appState);
  return true;
}

let currentRole = localStorage.getItem('jiho_user_role') || '할머니';
let db = null;
let familyDocRef = null;
let onStateUpdated = () => {};
let txQueue = Promise.resolve();
let lastConfirmedState = null;

export function getCurrentRole() {
  return currentRole;
}

export function buildCareEvent(type, title, body, who) {
  const d = new Date();
  return {
    id: Date.now(),
    type,
    title,
    body,
    who: who || currentRole,
    dateKey: buildDateKey(d)
  };
}

export function emitCareEvent(type, title, body, who) {
  const evt = buildCareEvent(type, title, body, who);
  appState.lastEvent = evt;
  return evt;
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

function applyUpdatesToState(target, updates) {
  if (!updates || typeof updates !== 'object') return;
  for (const [key, value] of Object.entries(updates)) {
    if (key.startsWith('schedules.')) {
      const dateKey = key.slice('schedules.'.length);
      if (!target.schedules || typeof target.schedules !== 'object') {
        target.schedules = {};
      }
      if (value === undefined) {
        delete target.schedules[dateKey];
      } else {
        target.schedules[dateKey] = value;
      }
    } else if (value === undefined) {
      delete target[key];
    } else {
      target[key] = value;
    }
  }
}

function buildPartialPayload(changedFields) {
  const partial = {};
  for (const field of changedFields) {
    if (field.startsWith('schedules.')) {
      const dateKey = field.slice('schedules.'.length);
      const val = appState.schedules?.[dateKey];
      partial[field] = val === undefined ? deleteField() : val;
    } else {
      const val = appState[field];
      partial[field] = val === undefined ? deleteField() : val;
    }
  }
  return partial;
}

function snapshotState(source) {
  return {
    ...source,
    schedules: { ...(source.schedules || {}) }
  };
}

function getFieldValue(stateObj, field) {
  if (field.startsWith('schedules.')) {
    const dateKey = field.slice('schedules.'.length);
    return stateObj.schedules?.[dateKey];
  }
  return stateObj[field];
}

export async function saveState(changedFields = null) {
  onStateUpdated();
  if (isFirebaseConfigured && familyDocRef) {
    try {
      if (Array.isArray(changedFields) && changedFields.length > 0) {
        const partial = buildPartialPayload(changedFields);
        try {
          await updateDoc(familyDocRef, partial);
        } catch (updateErr) {
          if (updateErr?.code === 'not-found') {
            await setDoc(familyDocRef, appState, { merge: true });
          } else {
            throw updateErr;
          }
        }
        if (lastConfirmedState) {
          const synced = {};
          for (const field of changedFields) {
            synced[field] = getFieldValue(appState, field);
          }
          applyUpdatesToState(lastConfirmedState, synced);
        }
      } else {
        await setDoc(familyDocRef, appState, { merge: true });
        lastConfirmedState = snapshotState(appState);
      }
    } catch (e) {
      console.error('Firebase 저장 오류:', e);
    }
  } else {
    localStorage.setItem('jiho_local_state', JSON.stringify(appState));
  }
}

export function runBoardTransaction(mutator) {
  if (!isFirebaseConfigured || !db || !familyDocRef) {
    const updates = mutator(appState);
    if (!updates || Object.keys(updates).length === 0) return Promise.resolve(null);
    applyUpdatesToState(appState, updates);
    localStorage.setItem('jiho_local_state', JSON.stringify(appState));
    onStateUpdated();
    return Promise.resolve(updates);
  }

  const preOptimisticState = snapshotState(appState);
  const optimisticUpdates = mutator(preOptimisticState);
  const rollbackValues = {};
  if (optimisticUpdates && Object.keys(optimisticUpdates).length > 0) {
    for (const key of Object.keys(optimisticUpdates)) {
      rollbackValues[key] = getFieldValue(preOptimisticState, key);
    }
    applyUpdatesToState(appState, optimisticUpdates);
    onStateUpdated();
  }

  const task = txQueue.then(async () => {
    let committedUpdates = null;
    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(familyDocRef);
        const baseState = snap.exists()
          ? { ...preOptimisticState, ...snap.data() }
          : snapshotState(preOptimisticState);
        if (snap.exists() && !Object.prototype.hasOwnProperty.call(snap.data(), 'geminiApiKey')) {
          delete baseState.geminiApiKey;
        }

        const updates = mutator(baseState);
        if (!updates || Object.keys(updates).length === 0) {
          committedUpdates = null;
          return;
        }

        if (snap.exists()) {
          const firestoreUpdates = {};
          for (const [k, v] of Object.entries(updates)) {
            firestoreUpdates[k] = v === undefined ? deleteField() : v;
          }
          tx.update(familyDocRef, firestoreUpdates);
        } else {
          const mergedDoc = snapshotState(baseState);
          applyUpdatesToState(mergedDoc, updates);
          tx.set(familyDocRef, mergedDoc, { merge: true });
        }

        committedUpdates = updates;
      });

      if (committedUpdates) {
        applyUpdatesToState(appState, committedUpdates);
        ensureWeekSchedules(appState);
        if (!lastConfirmedState) {
          lastConfirmedState = snapshotState(appState);
        } else {
          applyUpdatesToState(lastConfirmedState, committedUpdates);
        }
        onStateUpdated();
      }
      return committedUpdates;
    } catch (e) {
      console.error('Firebase 트랜잭션 오류:', e);
      const rollbackKeys = Object.keys(rollbackValues);
      if (rollbackKeys.length > 0) {
        const restoreUpdates = {};
        for (const key of rollbackKeys) {
          restoreUpdates[key] = lastConfirmedState
            ? getFieldValue(lastConfirmedState, key)
            : rollbackValues[key];
        }
        applyUpdatesToState(appState, restoreUpdates);
        ensureWeekSchedules(appState);
        onStateUpdated();
      }
      const failMsg = '저장에 실패했습니다. 네트워크 연결을 확인한 뒤 다시 시도해 주세요.';
      const shown = showToast(failMsg, { type: 'error', durationMs: 5000 });
      if (!shown && typeof alert === 'function') {
        alert(failMsg);
      }
      return null;
    }
  });

  txQueue = task.catch(() => null);
  return task;
}

export function initSync(renderCallback, onInitialSyncCallback = null) {
  onStateUpdated = renderCallback;
  let initialSyncHandled = false;
  const runInitialSyncOnce = () => {
    if (initialSyncHandled) return;
    initialSyncHandled = true;
    if (typeof onInitialSyncCallback === 'function') {
      onInitialSyncCallback();
    }
  };

  if (isFirebaseConfigured) {
    const app = initializeApp(firebaseConfig);
    db = getFirestore(app);
    familyDocRef = doc(db, "family_boards", "jiho_main");

    onSnapshot(familyDocRef, (docSnap) => {
      const syncTextEl = document.getElementById('syncText');
      if (syncTextEl) syncTextEl.textContent = '실시간 연결됨';
      if (docSnap.exists()) {
        const remoteData = docSnap.data();
        const nextState = { ...appState, ...remoteData };
        if (!Array.isArray(nextState.healthLogs)) {
          nextState.healthLogs = [];
        }
        if (!Object.prototype.hasOwnProperty.call(remoteData, 'geminiApiKey')) {
          delete nextState.geminiApiKey;
        }
        appState = nextState;
        ensureWeekSchedules(appState);
        lastConfirmedState = snapshotState(appState);
        onStateUpdated();
      } else {
        saveState();
      }
      runInitialSyncOnce();
    });
  } else {
    const setupBannerEl = document.getElementById('setupBanner');
    if (setupBannerEl) setupBannerEl.classList.remove('hidden');
    const syncTextEl = document.getElementById('syncText');
    if (syncTextEl) syncTextEl.textContent = '로컬 모드';
    const saved = localStorage.getItem('jiho_local_state');
    if (saved) appState = { ...appState, ...JSON.parse(saved) };
    if (!Array.isArray(appState.healthLogs)) {
      appState.healthLogs = [];
    }
    ensureWeekSchedules(appState);
    onStateUpdated();
    runInitialSyncOnce();
  }
}
