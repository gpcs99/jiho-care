export function renderHealthEditModalHtml() {
  return `
  <!-- 건강 기록 수정 모달 (배변 · 체온 · 해열제 · 컨디션) -->
  <div id="healthEditModal" class="hidden fixed inset-0 bg-black/50 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-4 pt-12 sm:pt-4 cursor-pointer">
    <form onsubmit="saveHealthEdit(event)" novalidate class="bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto cursor-default">
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <div class="flex items-center gap-2 min-w-0">
          <h3 id="healthEditModalTitle" class="text-lg font-black text-slate-900 truncate">건강 기록 수정</h3>
          <span id="healthEditDateBadge" class="text-[11px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full shrink-0"></span>
        </div>
        <button type="button" onclick="closeHealthEditModal()" class="text-slate-400 hover:text-slate-700 text-2xl font-bold shrink-0">&times;</button>
      </div>

      <div id="healthEditBowelGroup" class="hidden">
        <label for="healthEditBowelSubtype" class="block text-xs font-bold text-slate-500 mb-1">배변 분류</label>
        <select id="healthEditBowelSubtype" class="w-full border border-slate-300 rounded-xl p-3 text-base font-bold bg-white">
          <option value="대변|💩">💩 대변</option>
          <option value="소변|💧">💧 소변</option>
          <option value="묽은변|⚠️">⚠️ 묽은변</option>
        </select>
      </div>

      <div id="healthEditTempGroup" class="hidden">
        <label for="healthEditTempC" class="block text-xs font-bold text-slate-500 mb-1">체온 (℃)</label>
        <input type="number" id="healthEditTempC" step="0.1" min="34.0" max="42.5" inputmode="decimal" placeholder="예: 37.2" class="w-full border border-slate-300 rounded-xl p-3 text-base font-bold bg-white" />
      </div>

      <div id="healthEditFeverMedGroup" class="hidden space-y-3">
        <div>
          <label for="healthEditMedGroup" class="block text-xs font-bold text-slate-500 mb-1">해열제 계열</label>
          <select id="healthEditMedGroup" class="w-full border border-slate-300 rounded-xl p-3 text-base font-bold bg-white">
            <option value="acetaminophen">🔴 아세트아미노펜</option>
            <option value="ibuprofen">🔵 이부/덱시부프로펜</option>
          </select>
        </div>
        <div>
          <label for="healthEditDose" class="block text-xs font-bold text-slate-500 mb-1">용량 (선택)</label>
          <input type="text" id="healthEditDose" placeholder="예: 5ml" class="w-full border border-slate-300 rounded-xl p-3 text-base bg-white" />
        </div>
      </div>

      <div id="healthEditConditionGroup" class="hidden">
        <label for="healthEditConditionTag" class="block text-xs font-bold text-slate-500 mb-1">컨디션 상태</label>
        <select id="healthEditConditionTag" class="w-full border border-slate-300 rounded-xl p-3 text-base font-bold bg-white">
          <option value="콧물|🤧">🤧 콧물</option>
          <option value="기침|😷">😷 기침</option>
          <option value="보챔|🤒">🤒 보챔</option>
          <option value="구토|🤢">🤢 구토</option>
          <option value="컨디션 좋음|😊">😊 컨디션 좋음</option>
        </select>
      </div>

      <div>
        <label for="healthEditTime" class="block text-xs font-bold text-slate-500 mb-1">시간</label>
        <input type="time" id="healthEditTime" class="w-full border border-slate-300 rounded-xl p-3 text-base bg-white" />
      </div>

      <div>
        <label for="healthEditNote" class="block text-xs font-bold text-slate-500 mb-1">메모 (선택)</label>
        <input type="text" id="healthEditNote" placeholder="메모 (선택, 예: 이마 뜨거움, 양 많음)" class="w-full border border-slate-300 rounded-xl p-3 text-base bg-white" />
      </div>

      <div class="flex gap-2 pt-2">
        <button type="button" onclick="deleteEditingHealthLog()" class="bg-rose-50 hover:bg-rose-100 text-rose-600 font-bold px-4 py-3.5 rounded-xl text-base">삭제</button>
        <button type="button" onclick="closeHealthEditModal()" class="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-3.5 rounded-xl text-base">취소</button>
        <button type="submit" class="btn-press flex-1 bg-rose-600 hover:bg-rose-700 text-white font-black py-3.5 rounded-xl text-base shadow-sm">저장하기</button>
      </div>
    </form>
  </div>`;
}
