export function renderSleepEditModalHtml() {
  return `
  <!-- 수면 시간 수정 모달 -->
  <div id="sleepEditModal" class="hidden fixed inset-0 bg-black/50 z-[60] flex items-end sm:items-center justify-center p-4 pt-12 sm:pt-4 cursor-pointer">
    <div class="bg-white w-full max-w-sm rounded-2xl p-5 space-y-4 shadow-xl max-h-[85vh] overflow-y-auto cursor-default">
      <div class="flex items-center justify-between border-b pb-3">
        <h3 id="sleepEditModalTitle" class="text-lg font-black text-slate-900">수면 시간 수정</h3>
        <button onclick="closeSleepEditModal()" class="text-slate-400 hover:text-slate-700 text-2xl font-bold">&times;</button>
      </div>
      <div class="space-y-3">
        <div>
          <label class="block text-xs font-bold text-slate-500 mb-1">🌙 수면 시작 시간</label>
          <input type="time" id="sleepEditStartInput" class="w-full border border-slate-300 rounded-xl p-3 text-base font-bold bg-white" />
        </div>
        <div id="sleepEditEndGroup">
          <label class="block text-xs font-bold text-slate-500 mb-1">☀️ 수면 끝 시간</label>
          <input type="time" id="sleepEditEndInput" class="w-full border border-slate-300 rounded-xl p-3 text-base font-bold bg-white" />
        </div>
      </div>
      <button onclick="saveSleepEdit()" class="btn-press w-full bg-violet-600 text-white font-bold py-3.5 rounded-xl text-base">저장하기</button>
    </div>
  </div>`;
}
