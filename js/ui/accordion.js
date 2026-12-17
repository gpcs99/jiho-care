const NAV_ACTIVE_CLASSES = ['ring-2', 'ring-offset-1', 'ring-indigo-400', 'shadow-xs'];

function updateNavButtonState(secId, isOpen) {
  const btn = document.querySelector(`[data-section-target="${secId}"]`);
  if (!btn) return;
  NAV_ACTIVE_CLASSES.forEach((cls) => btn.classList.toggle(cls, Boolean(isOpen)));
  btn.setAttribute('aria-expanded', String(Boolean(isOpen)));
}

export function syncNavActiveStates() {
  document.querySelectorAll('[data-section-target]').forEach((btn) => {
    const secId = btn.dataset.sectionTarget;
    const body = document.getElementById(`${secId}-body`);
    if (!body) return;
    updateNavButtonState(secId, !body.classList.contains('hidden'));
  });
}

export function setSectionOpen(secId, isOpen) {
  const body = document.getElementById(`${secId}-body`);
  const chevron = document.getElementById(`${secId}-chevron`);
  if (!body || !chevron) return;
  if (isOpen) {
    body.classList.remove('hidden');
    chevron.textContent = '▾';
  } else {
    body.classList.add('hidden');
    chevron.textContent = '▸';
  }
  updateNavButtonState(secId, isOpen);
}

export function toggleSection(secId) {
  const body = document.getElementById(`${secId}-body`);
  if (!body) return;
  setSectionOpen(secId, body.classList.contains('hidden'));
}

export function jumpToSection(secId) {
  setSectionOpen(secId, true);
  const el = document.getElementById(secId);
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}
