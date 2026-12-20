import { getAllModals } from '../features/registry.js';

export function mountModals() {
  const root = document.getElementById('modals-root');
  if (!root) return;

  root.innerHTML = getAllModals()
    .map(modal => modal.renderHtml())
    .join('\n');
}
