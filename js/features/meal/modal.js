export function renderMealEditModalHtml() {
  return `
  <!-- 식사·약 기록 수정 모달 -->
  <div id="mealEditModal" class="hidden fixed inset-0 bg-black/50 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-4 pt-12 sm:pt-4 cursor-pointer">
    <div class="bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto cursor-default">
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <h3 class="text-lg font-black text-slate-900">식사 · 약 기록 수정</h3>
        <button onclick="closeMealEditModal()" class="text-slate-400 hover:text-slate-700 text-2xl font-bold">&times;</button>
      </div>
      <div>
        <label class="block text-xs font-bold text-slate-500 mb-1">분류</label>
        <select id="mealEditCategory" class="w-full border border-slate-300 rounded-xl p-3 text-base font-bold bg-white">
          <option value="식사|🍚">🍚 식사</option>
          <option value="우유|🍼">🍼 우유</option>
          <option value="간식·기타|🍪">🍪 간식·기타</option>
          <option value="약|💊">💊 약</option>
          <option value="영양제|🌿">🌿 영양제</option>
        </select>
      </div>
      <div>
        <label class="block text-xs font-bold text-slate-500 mb-1">시간</label>
        <input type="time" id="mealEditTime" class="w-full border border-slate-300 rounded-xl p-3 text-base bg-white" />
      </div>
      <div>
        <label class="block text-xs font-bold text-slate-500 mb-1">메모</label>
        <input type="text" id="mealEditNote" placeholder="예: 바나나, 180ml, 해열제 5ml" class="w-full border border-slate-300 rounded-xl p-3 text-base" />
      </div>
      <div class="flex gap-2 pt-2">
        <button onclick="closeMealEditModal()" class="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-3.5 rounded-xl text-base">취소</button>
        <button onclick="saveMealEdit()" class="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-black py-3.5 rounded-xl text-base shadow-sm">저장하기</button>
      </div>
    </div>
  </div>`;
}
