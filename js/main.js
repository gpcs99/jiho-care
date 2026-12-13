import {
  addChecklistItem,
  closeChecklistEditModal,
  deleteCheck,
  openChecklistEditModal,
  saveChecklistEdit,
  toggleCheck
} from './features/checklist.js';
import {
  clearLogs,
  closeActionLogEditModal,
  deleteActionLog,
  deleteEditingActionLog,
  openActionLogEditModal,
  recordAction,
  saveActionLogEdit,
  toggleDaycare,
  toggleOuting
} from './features/daycare.js';
import {
  closeMealEditModal,
  deleteMealLog,
  openMealEditModal,
  recordMeal,
  saveMealEdit
} from './features/meal.js';
import {
  changeCalendarMonth,
  clearCalendarSelection,
  closeCalendarModal,
  closeDayLogAddModal,
  closeModal,
  navigateEditDay,
  openBatchEditModal,
  openCalendarModal,
  openDayLogAddModal,
  openEditModal,
  saveDayLogAdd,
  saveDaySchedule,
  toggleCalendarDateSelection,
  toggleCalendarMultiSelect,
  toggleDayLogAddFields,
  toggleHolidayMode
} from './features/schedule.js';
import {
  closeSleepEditModal,
  deleteSleepLog,
  openSleepLogEdit,
  openSleepStartEdit,
  saveSleepEdit,
  toggleSleep
} from './features/sleep.js';
import { configureGeminiKey, startVoiceInput } from './features/voice.js';
import { appState, getCurrentRole, initSync, isWeekend, setRole, todayStr } from './state.js';
import { jumpToSection, setSectionOpen, toggleSection } from './ui/accordion.js';
import { mountModals } from './ui/modals.js';
import { renderAll, setMealViewMode, togglePastLogs } from './ui/render.js';
import { formatDuration } from './utils.js';

// 1. 모달 마크업 마운트
mountModals();

// 2. 상단 날짜 및 주말 라벨 초기화
document.getElementById('todayDateText').textContent = todayStr;
if (isWeekend) {
  document.getElementById('weekBoardTitle').textContent = '📅 다음 주 등·하원 & 방문 일정';
  document.getElementById('targetDayLabel1').textContent = '다음 주 월요일 등원';
  document.getElementById('targetDayLabel2').textContent = '다음 주 월요일 하원';
}

// 3. 역할 초기화
setRole(getCurrentRole());

// 4. HTML 인라인 이벤트용 전역 핸들러 등록
Object.assign(window, {
  setSectionOpen,
  toggleSection,
  jumpToSection,
  setRole,
  recordAction,
  toggleDaycare,
  toggleOuting,
  deleteActionLog,
  clearLogs,
  openActionLogEditModal,
  closeActionLogEditModal,
  saveActionLogEdit,
  deleteEditingActionLog,
  toggleSleep,
  deleteSleepLog,
  openSleepStartEdit,
  openSleepLogEdit,
  closeSleepEditModal,
  saveSleepEdit,
  recordMeal,
  openMealEditModal,
  closeMealEditModal,
  saveMealEdit,
  deleteMealLog,
  addChecklistItem,
  toggleCheck,
  openChecklistEditModal,
  closeChecklistEditModal,
  saveChecklistEdit,
  deleteCheck,
  startVoiceInput,
  configureGeminiKey,
  openEditModal,
  navigateEditDay,
  openBatchEditModal,
  closeModal,
  toggleHolidayMode,
  saveDaySchedule,
  openDayLogAddModal,
  closeDayLogAddModal,
  toggleDayLogAddFields,
  saveDayLogAdd,
  openCalendarModal,
  closeCalendarModal,
  changeCalendarMonth,
  toggleCalendarMultiSelect,
  clearCalendarSelection,
  toggleCalendarDateSelection,
  setMealViewMode,
  togglePastLogs
});

// 5. Firebase / 로컬 동기화 시작
initSync(renderAll);

// 6. 수면 중 경과 시간 30초마다 갱신
setInterval(() => {
  if (appState.sleepState && appState.sleepState.isSleeping) {
    const elapsedMs = Math.max(0, Date.now() - (appState.sleepState.startTime || Date.now()));
    const el = document.getElementById('sleepElapsedText');
    if (el) el.textContent = `${formatDuration(elapsedMs)} 경과`;
  }
}, 30000);

// 7. 월간 달력 & 일정 수정 모달 키보드(ESC/ENTER) 및 스와이프 조작
document.addEventListener('keydown', (e) => {
  const editModal = document.getElementById('editModal');
  const calendarModal = document.getElementById('calendarModal');
  const dayLogAddModal = document.getElementById('dayLogAddModal');

  const isEditOpen = editModal && !editModal.classList.contains('hidden');
  const isCalOpen = calendarModal && !calendarModal.classList.contains('hidden');
  const isDayLogAddOpen = dayLogAddModal && !dayLogAddModal.classList.contains('hidden');

  if (isEditOpen && !isDayLogAddOpen) {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeModal();
      return;
    }
    if (e.key === 'Enter' && e.target?.tagName !== 'BUTTON' && e.target?.tagName !== 'TEXTAREA') {
      e.preventDefault();
      saveDaySchedule();
      return;
    }
  } else if (isCalOpen && !isEditOpen) {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeCalendarModal();
    }
  }
});

function attachSwipeHandler(elementId, onSwipeLeft, onSwipeRight) {
  const el = document.getElementById(elementId);
  if (!el) return;
  let startX = 0;
  let startY = 0;
  el.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
  }, { passive: true });
  el.addEventListener('touchend', (e) => {
    if (e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - startX;
    const dy = e.changedTouches[0].clientY - startY;
    if (Math.abs(dx) > 60 && Math.abs(dy) < 40) {
      if (dx < 0) onSwipeLeft();
      else onSwipeRight();
    }
  }, { passive: true });
}

attachSwipeHandler('editModal', () => navigateEditDay(1), () => navigateEditDay(-1));
attachSwipeHandler('calendarModal', () => changeCalendarMonth(1), () => changeCalendarMonth(-1));
