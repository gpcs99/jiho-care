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
