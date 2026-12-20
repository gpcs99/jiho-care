import { DAY_NAMES } from '../../config.js';
import { appState } from '../../state.js';
import { escapeHtml } from '../../utils.js';

const CHECKLIST_DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

function formatChecklistRepeatBadge(item) {
  if (!item || !item.repeat || item.repeat === 'none') return '';
  if (item.repeat === 'daily') return '🔁 매일';
  if (item.repeat === 'weekly' && Array.isArray(item.repeatDays) && item.repeatDays.length > 0) {
    const daySet = new Set(item.repeatDays.map(Number));
    const names = CHECKLIST_DAY_ORDER.filter(d => daySet.has(d)).map(d => DAY_NAMES[d]);
    if (names.length > 0) return `🔁 ${names.join('·')}`;
  }
  return '';
}

export function renderChecklistSection() {
  const checklistItems = appState.checklist || [];

  const checklistPendingBadge = document.getElementById('checklistPendingBadge');
  if (checklistPendingBadge) {
    const pendingCount = checklistItems.filter(item => !item.done).length;
    if (checklistItems.length === 0) {
      checklistPendingBadge.textContent = '비어 있음';
      checklistPendingBadge.className = 'text-xs font-bold text-slate-400 bg-slate-100 px-2 py-0.5 rounded-full shrink-0';
    } else if (pendingCount > 0) {
      checklistPendingBadge.textContent = `미완료 ${pendingCount}건`;
      checklistPendingBadge.className = 'text-xs font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-full shrink-0';
    } else {
      checklistPendingBadge.textContent = '모두 완료';
      checklistPendingBadge.className = 'text-xs font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full shrink-0';
    }
  }

  const checkContainer = document.getElementById('checklistContainer');
  if (!checkContainer) return;

  if (checklistItems.length === 0) {
    checkContainer.innerHTML = '<li class="text-center text-slate-400 text-sm py-4">등록된 준비물이나 공지가 없습니다.</li>';
  } else {
    checkContainer.innerHTML = checklistItems.map((item) => {
      const repeatBadge = formatChecklistRepeatBadge(item);
      return `
      <li class="flex items-center justify-between gap-2 p-3 rounded-xl border ${item.done ? 'bg-slate-50 border-slate-200' : 'bg-white border-indigo-100 shadow-xs'}">
        <button type="button" onclick="toggleCheck(${item.id})" aria-label="완료 체크" class="p-1 -m-1 shrink-0 rounded-lg focus:outline-none">
          <span class="w-7 h-7 rounded-lg flex items-center justify-center text-base font-black ${item.done ? 'bg-emerald-500 text-white' : 'border-2 border-slate-300 text-transparent'}">✓</span>
        </button>
        <button type="button" onclick="openChecklistEditModal(${item.id})" class="flex-1 text-left min-w-0 py-0.5 px-1 rounded-lg hover:bg-slate-100/70 transition-colors" title="눌러서 내용 수정">
          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="text-base font-bold break-words ${item.done ? 'line-through text-slate-400' : 'text-slate-800'}">${escapeHtml(item.text)}</span>
            ${repeatBadge ? `<span class="text-[11px] font-extrabold text-indigo-700 bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 rounded-md shrink-0">${escapeHtml(repeatBadge)}</span>` : ''}
          </div>
          <div class="text-xs text-slate-400">${escapeHtml(item.author)} 등록 ${item.done && item.checkedBy ? `· ${escapeHtml(item.checkedBy)} 확인완료` : ''}</div>
        </button>
        <button type="button" onclick="deleteCheck(${item.id})" class="shrink-0 text-slate-300 hover:text-rose-500 px-2 py-1 text-lg font-bold" title="삭제">&times;</button>
      </li>
    `;
    }).join('');
  }
}
