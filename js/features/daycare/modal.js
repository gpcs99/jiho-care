export function renderActionLogEditModalHtml() {
  return `
  <!-- 알림/등하원/외출 기록 수정 모달 -->
  <div id="actionLogEditModal" class="hidden fixed inset-0 bg-black/50 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-4 pt-12 sm:pt-4 cursor-pointer">
    <form onsubmit="saveActionLogEdit(event)" class="bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto cursor-default">
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <h3 class="text-lg font-black text-slate-900">등·하원 / 외출 기록 수정</h3>
        <button type="button" onclick="closeActionLogEditModal()" class="text-slate-400 hover:text-slate-700 text-2xl font-bold">&times;</button>
      </div>
      <div>
        <label for="actionLogEditText" class="block text-xs font-bold text-slate-500 mb-1">내용</label>
        <input type="text" id="actionLogEditText" class="w-full border border-slate-300 rounded-xl p-3 text-base focus:outline-none focus:border-indigo-500" />
      </div>
      <div class="grid grid-cols-2 gap-3">
        <div>
          <label for="actionLogEditTime" class="block text-xs font-bold text-slate-500 mb-1">시간</label>
          <input type="time" id="actionLogEditTime" class="w-full border border-slate-300 rounded-xl p-3 text-base bg-white" />
        </div>
        <div>
          <label for="actionLogEditWho" class="block text-xs font-bold text-slate-500 mb-1">기록자</label>
          <select id="actionLogEditWho" class="w-full border border-slate-300 rounded-xl p-3 text-base font-bold bg-white">
            <option value="엄마">엄마</option>
            <option value="아빠">아빠</option>
            <option value="할머니">할머니</option>
            <option value="할아버지">할아버지</option>
          </select>
        </div>
      </div>
      <div class="flex gap-2 pt-2">
        <button type="button" onclick="deleteEditingActionLog()" class="bg-rose-50 hover:bg-rose-100 text-rose-600 font-bold px-4 py-3.5 rounded-xl text-base">삭제</button>
        <button type="button" onclick="closeActionLogEditModal()" class="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-3.5 rounded-xl text-base">취소</button>
        <button type="submit" class="btn-press flex-1 bg-indigo-600 hover:bg-indigo-700 text-white font-black py-3.5 rounded-xl text-base shadow-sm">저장하기</button>
      </div>
    </form>
  </div>`;
}
