export function renderChecklistEditModalHtml() {
  return `
  <!-- 공지 & 준비물 수정 모달 -->
  <div id="checklistEditModal" class="hidden fixed inset-0 bg-black/50 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-4 pt-12 sm:pt-4 cursor-pointer">
    <form onsubmit="saveChecklistEdit(event)" class="bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto cursor-default">
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <h3 class="text-lg font-black text-slate-900">공지 · 준비물 수정</h3>
        <button type="button" onclick="closeChecklistEditModal()" class="text-slate-400 hover:text-slate-700 text-2xl font-bold">&times;</button>
      </div>
      <div>
        <label for="checklistEditInput" class="block text-xs font-bold text-slate-500 mb-1">내용</label>
        <input type="text" id="checklistEditInput" placeholder="내용을 입력하세요" class="w-full border border-slate-300 rounded-xl p-3 text-base focus:outline-none focus:border-indigo-500" />
      </div>
      <div class="space-y-2">
        <label class="block text-xs font-bold text-slate-500">🔁 반복 설정</label>
        <div id="checklistEditRepeatType" class="flex items-center gap-1.5">
          <button type="button" data-repeat-type="none" onclick="setChecklistRepeatType('none', true)" aria-pressed="true" class="btn-press px-2.5 py-1 rounded-lg text-xs font-extrabold bg-indigo-600 text-white border border-indigo-600 transition">1회성</button>
          <button type="button" data-repeat-type="daily" onclick="setChecklistRepeatType('daily', true)" aria-pressed="false" class="btn-press px-2.5 py-1 rounded-lg text-xs font-bold bg-slate-50 text-slate-600 border border-slate-200 hover:bg-slate-100 transition">매일</button>
          <button type="button" data-repeat-type="weekly" onclick="setChecklistRepeatType('weekly', true)" aria-pressed="false" class="btn-press px-2.5 py-1 rounded-lg text-xs font-bold bg-slate-50 text-slate-600 border border-slate-200 hover:bg-slate-100 transition">요일 지정</button>
        </div>
        <div id="checklistEditRepeatDays" class="hidden flex items-center gap-1.5 pt-1">
          <button type="button" data-repeat-day="1" onclick="toggleChecklistRepeatDay(1, true)" aria-pressed="false" class="btn-press w-8 h-8 rounded-lg text-xs font-bold bg-white text-slate-600 border border-slate-300 hover:bg-slate-100 transition">월</button>
          <button type="button" data-repeat-day="2" onclick="toggleChecklistRepeatDay(2, true)" aria-pressed="false" class="btn-press w-8 h-8 rounded-lg text-xs font-bold bg-white text-slate-600 border border-slate-300 hover:bg-slate-100 transition">화</button>
          <button type="button" data-repeat-day="3" onclick="toggleChecklistRepeatDay(3, true)" aria-pressed="false" class="btn-press w-8 h-8 rounded-lg text-xs font-bold bg-white text-slate-600 border border-slate-300 hover:bg-slate-100 transition">수</button>
          <button type="button" data-repeat-day="4" onclick="toggleChecklistRepeatDay(4, true)" aria-pressed="false" class="btn-press w-8 h-8 rounded-lg text-xs font-bold bg-white text-slate-600 border border-slate-300 hover:bg-slate-100 transition">목</button>
          <button type="button" data-repeat-day="5" onclick="toggleChecklistRepeatDay(5, true)" aria-pressed="false" class="btn-press w-8 h-8 rounded-lg text-xs font-bold bg-white text-slate-600 border border-slate-300 hover:bg-slate-100 transition">금</button>
          <button type="button" data-repeat-day="6" onclick="toggleChecklistRepeatDay(6, true)" aria-pressed="false" class="btn-press w-8 h-8 rounded-lg text-xs font-bold bg-white text-slate-600 border border-slate-300 hover:bg-slate-100 transition">토</button>
          <button type="button" data-repeat-day="0" onclick="toggleChecklistRepeatDay(0, true)" aria-pressed="false" class="btn-press w-8 h-8 rounded-lg text-xs font-bold bg-white text-slate-600 border border-slate-300 hover:bg-slate-100 transition">일</button>
        </div>
      </div>
      <div class="flex gap-2 pt-2">
        <button type="button" onclick="closeChecklistEditModal()" class="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-3.5 rounded-xl text-base">취소</button>
        <button type="submit" class="btn-press flex-1 bg-indigo-600 hover:bg-indigo-700 text-white font-black py-3.5 rounded-xl text-base shadow-sm">저장하기</button>
      </div>
    </form>
  </div>`;
}
