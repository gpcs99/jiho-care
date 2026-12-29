import { resetRecurringChecklistIfNeeded } from './features/checklist/actions.js';
import { renderHealthSection } from './features/health/render.js';
import { getAllModals, getAllWindowHandlers } from './features/registry.js';
import { navigateEditDay, saveDaySchedule } from './features/schedule/actions.js';
import { changeCalendarMonth, syncCalendarMonthIfClosed } from './features/schedule/calendar.js';
import { appState, getCurrentRole, initSync, isWeekend, refreshDateContext, setRole, todayStr } from './state.js';
import { jumpToSection, setSectionOpen, syncNavActiveStates, toggleSection } from './ui/accordion.js';
import { closeTopModal, getTopModalId, registerModal } from './ui/modalManager.js';
import { mountModals } from './ui/modals.js';
import { renderAll, togglePastLogs } from './ui/render.js';
import { formatDuration } from './utils.js';

// 1. 모달 마크업 마운트 및 공통 모달 스택 매니저 자동 등록 (총 8종)
mountModals();
for (const modal of getAllModals()) {
  registerModal(modal.id, modal.onCloseDom);
}

// 2. 상단 날짜 및 주말 라벨 초기화 / 자정 롤오버 동기화
function syncDateHeaderUI() {
  const todayDateEl = document.getElementById('todayDateText');
  if (todayDateEl) todayDateEl.textContent = todayStr;

  const weekBoardTitleEl = document.getElementById('weekBoardTitle');
  if (weekBoardTitleEl) {
    weekBoardTitleEl.textContent = isWeekend
      ? '📅 다음 주 등·하원 & 방문 일정'
      : '📅 주간 등·하원 & 방문 일정';
  }

  const targetDayLabel1El = document.getElementById('targetDayLabel1');
  if (targetDayLabel1El) {
    targetDayLabel1El.textContent = isWeekend ? '다음 주 월요일 등원' : '오늘 등원 담당';
  }

  const targetDayLabel2El = document.getElementById('targetDayLabel2');
  if (targetDayLabel2El) {
    targetDayLabel2El.textContent = isWeekend ? '다음 주 월요일 하원' : '오늘 하원 담당';
  }
}

function checkAndHandleDateRollover() {
  if (refreshDateContext()) {
    syncDateHeaderUI();
    syncCalendarMonthIfClosed();
    resetRecurringChecklistIfNeeded();
    renderAll();
  }
}

syncDateHeaderUI();

// 3. 역할 초기화 및 빠른 이동 바 활성 상태 동기화
setRole(getCurrentRole());
syncNavActiveStates();

// 4. HTML 인라인 이벤트용 전역 핸들러 자동 등록
Object.assign(window, {
  setSectionOpen,
  toggleSection,
  jumpToSection,
  setRole,
  togglePastLogs,
  ...getAllWindowHandlers()
});

// 5. Firebase / 로컬 동기화 시작
initSync(renderAll, () => {
  resetRecurringChecklistIfNeeded();
});

// 6. 자정 날짜 롤오버 및 수면 중 경과 시간 · 해열제 교차복용 카운트다운 갱신
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) checkAndHandleDateRollover();
});

setInterval(() => {
  checkAndHandleDateRollover();
  if (appState.sleepState && appState.sleepState.isSleeping) {
    const elapsedMs = Math.max(0, Date.now() - (appState.sleepState.startTime || Date.now()));
    const elapsedLabel = `${formatDuration(elapsedMs)} 경과`;
    const el = document.getElementById('sleepElapsedText');
    if (el) el.textContent = elapsedLabel;
    document.querySelectorAll('[data-timeline-sleep-elapsed]').forEach((badge) => {
      badge.textContent = elapsedLabel;
    });
  }
  const feverBox = document.getElementById('feverMedStatusBox');
  if (feverBox && !feverBox.classList.contains('hidden')) {
    renderHealthSection();
  }
}, 30000);

// 7. 공통 모달 키보드(ESC/ENTER) 및 스와이프 조작
document.addEventListener('keydown', (e) => {
  const topModalId = getTopModalId();
  if (!topModalId) return;

  if (e.key === 'Escape') {
    e.preventDefault();
    closeTopModal();
    return;
  }

  if (
    topModalId === 'editModal' &&
    e.key === 'Enter' &&
    e.target?.tagName !== 'BUTTON' &&
    e.target?.tagName !== 'TEXTAREA'
  ) {
    e.preventDefault();
    saveDaySchedule();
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
