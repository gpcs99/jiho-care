const modalStack = [];
const registeredModals = new Map();
const committedTokens = [];
const historyQueue = [];

let tokenSeq = (() => {
  try {
    return typeof history !== 'undefined' ? (Number(history.state?.jihoModalToken) || 0) : 0;
  } catch (_) {
    return 0;
  }
})();

let waitingPopstate = false;
let listenersInitialized = false;

function syncModalsToToken(targetToken) {
  const queuedPushTokens = new Set();
  for (const op of historyQueue) {
    if (op.type === 'push') queuedPushTokens.add(op.token);
  }
  while (committedTokens.length > 0 && committedTokens[committedTokens.length - 1] > targetToken) {
    committedTokens.pop();
  }
  while (modalStack.length > 0) {
    const top = modalStack[modalStack.length - 1];
    if (top.token <= targetToken || queuedPushTokens.has(top.token)) break;
    closeManagedModal(top.id, { fromPopstate: true });
  }
}

function flushHistoryQueue() {
  if (waitingPopstate || typeof history === 'undefined') return;

  while (!waitingPopstate && historyQueue.length > 0) {
    const op = historyQueue.shift();
    if (op.type === 'push') {
      if (typeof history.pushState !== 'function') continue;
      try {
        const nextState = {
          ...(history.state && typeof history.state === 'object' ? history.state : {}),
          jihoModalToken: op.token,
          jihoModalId: op.modalId
        };
        history.pushState(nextState, '');
        committedTokens.push(op.token);
      } catch (_) {}
    } else if (op.type === 'pop') {
      let totalPop = op.count;
      while (historyQueue.length > 0 && historyQueue[0].type === 'pop') {
        totalPop += historyQueue.shift().count;
      }
      const actualPop = Math.min(totalPop, committedTokens.length);
      if (actualPop <= 0) continue;

      committedTokens.splice(committedTokens.length - actualPop, actualPop);
      waitingPopstate = true;
      try {
        if (actualPop === 1) {
          history.back();
        } else {
          history.go(-actualPop);
        }
      } catch (_) {
        waitingPopstate = false;
      }
    }
  }
}

function enqueueHistoryPush(token, modalId) {
  historyQueue.push({ type: 'push', token, modalId });
  flushHistoryQueue();
}

function enqueueHistoryPop(count) {
  let remaining = count;
  while (remaining > 0 && historyQueue.length > 0 && historyQueue[historyQueue.length - 1].type === 'push') {
    historyQueue.pop();
    remaining -= 1;
  }
  if (remaining > 0) {
    if (historyQueue.length > 0 && historyQueue[historyQueue.length - 1].type === 'pop') {
      historyQueue[historyQueue.length - 1].count += remaining;
    } else {
      historyQueue.push({ type: 'pop', count: remaining });
    }
  }
  flushHistoryQueue();
}

function handlePopState(e) {
  const targetToken = Number(e?.state?.jihoModalToken) || 0;
  if (waitingPopstate) {
    waitingPopstate = false;
    const expectedTop = committedTokens.length > 0 ? committedTokens[committedTokens.length - 1] : 0;
    if (targetToken < expectedTop) {
      syncModalsToToken(targetToken);
    }
    flushHistoryQueue();
    return;
  }
  syncModalsToToken(targetToken);
}

function ensureGlobalListeners() {
  if (listenersInitialized || typeof window === 'undefined') return;
  listenersInitialized = true;
  window.addEventListener('popstate', handlePopState);
}

function bindBackdropClose(overlayEl, modalId) {
  if (!overlayEl || overlayEl.dataset.backdropBound === 'true') return;
  overlayEl.dataset.backdropBound = 'true';

  let startedOnBackdrop = false;
  let startX = 0;
  let startY = 0;

  overlayEl.addEventListener('pointerdown', (e) => {
    if (e.target === overlayEl && (e.pointerType !== 'mouse' || e.button === 0)) {
      startedOnBackdrop = true;
      startX = e.clientX;
      startY = e.clientY;
    } else {
      startedOnBackdrop = false;
    }
  });

  overlayEl.addEventListener('pointercancel', () => {
    startedOnBackdrop = false;
  });

  overlayEl.addEventListener('click', (e) => {
    const shouldClose =
      startedOnBackdrop &&
      e.target === overlayEl &&
      Math.hypot(e.clientX - startX, e.clientY - startY) < 12;
    startedOnBackdrop = false;
    if (shouldClose) {
      closeManagedModal(modalId);
    }
  });
}

function restoreFocus(triggerEl) {
  if (!triggerEl || typeof triggerEl.focus !== 'function') return;
  if (!triggerEl.isConnected) return;
  const tag = triggerEl.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || triggerEl.isContentEditable) {
    return;
  }
  try {
    triggerEl.focus({ preventScroll: true });
  } catch (_) {
    try {
      triggerEl.focus();
    } catch (__) {}
  }
}

export function registerModal(modalId, onCloseDom) {
  ensureGlobalListeners();
  const safeClose = typeof onCloseDom === 'function' ? onCloseDom : () => {};
  registeredModals.set(modalId, { onCloseDom: safeClose });
  if (typeof document !== 'undefined') {
    const overlayEl = document.getElementById(modalId);
    if (overlayEl) {
      bindBackdropClose(overlayEl, modalId);
    }
  }
}

export function openManagedModal(modalId) {
  ensureGlobalListeners();
  if (modalStack.some(entry => entry.id === modalId)) {
    return false;
  }

  const reg = registeredModals.get(modalId);
  const onCloseDom = reg
    ? reg.onCloseDom
    : () => {
        if (typeof document !== 'undefined') {
          document.getElementById(modalId)?.classList.add('hidden');
        }
      };

  const triggerEl =
    typeof document !== 'undefined' &&
    typeof HTMLElement !== 'undefined' &&
    document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;

  const token = ++tokenSeq;
  modalStack.push({ id: modalId, token, onCloseDom, triggerEl });
  enqueueHistoryPush(token, modalId);

  if (typeof document !== 'undefined' && document.body) {
    document.body.classList.add('overflow-hidden');
  }

  return true;
}

export function closeManagedModal(modalId, { fromPopstate = false } = {}) {
  const idx = modalStack.findIndex(entry => entry.id === modalId);
  if (idx === -1) {
    const reg = registeredModals.get(modalId);
    if (reg) reg.onCloseDom();
    return false;
  }

  const removed = modalStack.splice(idx);
  const popCount = removed.length;

  for (let i = removed.length - 1; i >= 0; i--) {
    try {
      removed[i].onCloseDom();
    } catch (_) {}
  }

  if (typeof document !== 'undefined' && document.body && modalStack.length === 0) {
    document.body.classList.remove('overflow-hidden');
  }

  const targetEntry = removed[0];
  if (targetEntry) {
    restoreFocus(targetEntry.triggerEl);
  }

  if (!fromPopstate && popCount > 0) {
    enqueueHistoryPop(popCount);
  }

  return true;
}

export function closeTopModal() {
  if (modalStack.length === 0) return false;
  const top = modalStack[modalStack.length - 1];
  return closeManagedModal(top.id);
}

export function getTopModalId() {
  if (modalStack.length === 0) return null;
  return modalStack[modalStack.length - 1].id;
}
