let activeToastTimer = null;

const TOAST_TYPE_CLASSES = {
  success: 'bg-slate-900 text-white border border-emerald-500/40',
  error: 'bg-rose-600 text-white border border-rose-400/40',
  info: 'bg-slate-800 text-white border border-slate-700'
};

export function dismissToast() {
  if (activeToastTimer !== null) {
    clearTimeout(activeToastTimer);
    activeToastTimer = null;
  }
  if (typeof document === 'undefined') return;
  const container = document.getElementById('toastContainer');
  if (container) container.innerHTML = '';
}

export function showToast(message, options = {}) {
  if (typeof document === 'undefined') return false;
  const container = document.getElementById('toastContainer');
  if (!container) return false;

  const {
    type = 'info',
    durationMs = 4500,
    actionLabel = '',
    onAction = null
  } = options;

  dismissToast();

  const typeClass = TOAST_TYPE_CLASSES[type] || TOAST_TYPE_CLASSES.info;
  const toastEl = document.createElement('div');
  toastEl.className = `toast-in pointer-events-auto flex items-center justify-between gap-3 px-4 py-3 rounded-2xl shadow-lg text-sm font-bold ${typeClass}`;
  toastEl.setAttribute('role', type === 'error' ? 'alert' : 'status');
  toastEl.setAttribute('aria-live', type === 'error' ? 'assertive' : 'polite');

  const msgEl = document.createElement('span');
  msgEl.className = 'leading-snug break-words flex-1';
  msgEl.textContent = String(message ?? '');
  toastEl.appendChild(msgEl);

  if (actionLabel && typeof onAction === 'function') {
    const actionBtn = document.createElement('button');
    actionBtn.type = 'button';
    actionBtn.className = 'btn-press shrink-0 bg-amber-400 hover:bg-amber-300 text-slate-900 font-black px-3 py-1.5 rounded-lg text-xs transition';
    actionBtn.textContent = actionLabel;

    let executed = false;
    actionBtn.addEventListener('click', () => {
      if (executed) return;
      executed = true;
      dismissToast();
      onAction();
    });
    toastEl.appendChild(actionBtn);
  }

  container.appendChild(toastEl);

  if (durationMs > 0) {
    activeToastTimer = setTimeout(() => {
      dismissToast();
    }, durationMs);
  }

  return true;
}
