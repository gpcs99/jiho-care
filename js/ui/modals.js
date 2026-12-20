export function mountModals() {
  const root = document.getElementById('modals-root');
  if (!root) return;

  root.innerHTML = `
  <!-- 요일별 일정 수정 모달 -->
  <div id="editModal" class="hidden fixed inset-0 bg-black/50 z-50 flex items-end sm:items-center justify-center p-3 sm:p-4 pt-12 sm:pt-4 cursor-pointer">
    <div class="bg-white w-full max-w-md rounded-2xl p-5 space-y-4 shadow-xl max-h-[85vh] overflow-y-auto cursor-default">
      <div class="flex items-center justify-between border-b pb-3">
        <div class="flex items-center gap-1.5">
          <button type="button" id="modalPrevDayBtn" onclick="navigateEditDay(-1)" class="btn-press w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 font-black text-slate-700 flex items-center justify-center" title="이전 날짜">&lsaquo;</button>
          <h3 id="modalDayTitle" class="text-lg font-black text-slate-900">요일 일정 수정</h3>
          <button type="button" id="modalNextDayBtn" onclick="navigateEditDay(1)" class="btn-press w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 font-black text-slate-700 flex items-center justify-center" title="다음 날짜">&rsaquo;</button>
        </div>
        <button type="button" onclick="closeModal()" class="text-slate-400 hover:text-slate-700 text-2xl font-bold">&times;</button>
      </div>

      <div class="space-y-2">
        <label class="flex items-center justify-between p-3.5 bg-amber-50 border border-amber-200 rounded-xl cursor-pointer">
          <span class="font-bold text-amber-950">👵👴 조부모님 방문·체류일</span>
          <input type="checkbox" id="modalParentStay" class="w-6 h-6 accent-amber-500 rounded" />
        </label>

        <label class="flex items-center justify-between p-3.5 bg-blue-50 border border-blue-200 rounded-xl cursor-pointer">
          <span class="font-bold text-blue-950">🏖️ 부모 휴가</span>
          <input type="checkbox" id="modalParentVacation" class="w-6 h-6 accent-blue-600 rounded" />
        </label>

        <label class="flex items-center justify-between p-3.5 bg-slate-100 border border-slate-300 rounded-xl cursor-pointer">
          <span class="font-bold text-slate-700">🏠 어린이집 휴원일</span>
          <input type="checkbox" id="modalIsHoliday" onchange="toggleHolidayMode(this.checked)" class="w-6 h-6 accent-slate-600 rounded" />
        </label>

        <label class="flex items-center justify-between p-3.5 bg-indigo-50 border border-indigo-200 rounded-xl cursor-pointer">
          <span class="font-bold text-indigo-950">🌙 연장보육</span>
          <input type="checkbox" id="modalExtendedCare" class="w-6 h-6 accent-indigo-600 rounded" />
        </label>
      </div>

      <div id="modalNormalFields" class="grid grid-cols-2 gap-3">
        <div>
          <label class="block text-xs font-bold text-slate-500 mb-1.5">🌅 등원 담당</label>
          <select id="modalDropoff" class="w-full border border-slate-300 rounded-xl p-3 text-base font-bold bg-white">
            <option value="">미정 / 없음</option>
            <option value="아빠">아빠</option>
            <option value="엄마">엄마</option>
            <option value="할머니">할머니</option>
            <option value="할아버지">할아버지</option>
          </select>
        </div>
        <div>
          <label class="block text-xs font-bold text-slate-500 mb-1.5">🌇 하원 담당</label>
          <select id="modalPickup" class="w-full border border-slate-300 rounded-xl p-3 text-base font-bold bg-white">
            <option value="">미정 / 없음</option>
            <option value="아빠">아빠</option>
            <option value="엄마">엄마</option>
            <option value="할머니">할머니</option>
            <option value="할아버지">할아버지</option>
          </select>
        </div>
      </div>

      <div>
        <label class="block text-xs font-bold text-slate-500 mb-1.5">특이사항 메모 (선택)</label>
        <input type="text" id="modalNote" placeholder="예: 처가 방문, 병원 진료 등" class="w-full border border-slate-300 rounded-xl p-3 text-sm" />
      </div>

      <button onclick="saveDaySchedule()" class="btn-press w-full bg-indigo-600 text-white font-bold py-3.5 rounded-xl text-base">저장하기</button>

      <!-- 선택한 날짜의 돌봄 기록 요약 -->
      <div id="modalDayLogsSection" class="pt-3 border-t border-slate-200">
        <div class="flex items-center justify-between mb-2">
          <h4 class="text-xs font-extrabold text-slate-500">📋 이날의 돌봄 기록 <span id="modalDayLogsCount" class="text-indigo-600"></span></h4>
          <button type="button" onclick="openDayLogAddModal()" class="btn-press text-xs font-bold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 px-2.5 py-1 rounded-lg">+ 기록 추가</button>
        </div>
        <div id="modalDayLogs" class="space-y-1.5 max-h-72 overflow-y-auto text-xs"></div>
      </div>
    </div>
  </div>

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
  </div>

  <!-- 월간 달력 모달 -->
  <div id="calendarModal" class="hidden fixed inset-0 bg-black/50 z-40 flex items-end sm:items-center justify-center p-2 sm:p-4 pt-12 sm:pt-4 cursor-pointer">
    <div class="bg-white w-full max-w-lg rounded-2xl p-4 sm:p-5 space-y-3 shadow-xl max-h-[85vh] overflow-y-auto cursor-default">
      <div class="flex items-center justify-between border-b pb-3">
        <div class="flex items-center gap-2">
          <button onclick="changeCalendarMonth(-1)" class="btn-press w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 font-black text-slate-700 flex items-center justify-center">&lsaquo;</button>
          <h3 id="calendarMonthTitle" class="text-lg font-black text-slate-900 min-w-[110px] text-center"></h3>
          <button onclick="changeCalendarMonth(1)" class="btn-press w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 font-black text-slate-700 flex items-center justify-center">&rsaquo;</button>
        </div>
        <div class="flex items-center gap-2">
          <button type="button" id="calendarMultiSelectBtn" onclick="toggleCalendarMultiSelect()" class="btn-press text-xs font-bold px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200 transition">여러 날짜 선택</button>
          <button onclick="closeCalendarModal()" class="text-slate-400 hover:text-slate-700 text-2xl font-bold px-1">&times;</button>
        </div>
      </div>

      <div id="calendarMultiSelectBar" class="hidden flex items-center justify-between gap-2 bg-indigo-50 border border-indigo-200 px-3 py-2 rounded-xl text-xs">
        <span id="calendarSelectedCount" class="font-extrabold text-indigo-800">0일 선택됨</span>
        <div class="flex items-center gap-1.5">
          <button type="button" onclick="clearCalendarSelection()" class="px-2 py-1 rounded-lg bg-white border border-indigo-200 text-indigo-700 font-bold hover:bg-indigo-100">초기화</button>
          <button type="button" onclick="openBatchEditModal()" class="btn-press px-2.5 py-1 rounded-lg bg-indigo-600 text-white font-bold hover:bg-indigo-700">일괄 입력</button>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-2 text-[11px] font-bold text-slate-500 bg-slate-50 px-3 py-2 rounded-xl">
        <span class="flex items-center gap-1"><span class="w-3 h-3 rounded bg-amber-100 border border-amber-300 inline-block"></span> 조부모님 방문</span>
        <span class="flex items-center gap-1"><span class="w-3 h-3 rounded bg-blue-100 border border-blue-300 inline-block"></span> 부모 휴가</span>
        <span>🌙 연장보육</span>
        <span>🏠 휴원</span>
        <span class="text-slate-400">| 부:아빠 모:엄마 조모:할머니 조부:할아버지</span>
      </div>

      <div class="grid grid-cols-7 gap-1 text-center text-xs font-extrabold text-slate-500">
        <div class="text-rose-500 py-1">일</div>
        <div class="py-1">월</div>
        <div class="py-1">화</div>
        <div class="py-1">수</div>
        <div class="py-1">목</div>
        <div class="py-1">금</div>
        <div class="text-blue-500 py-1">토</div>
      </div>

      <div id="calendarGrid" class="grid grid-cols-7 gap-1"></div>
    </div>
  </div>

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
  </div>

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
  </div>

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
  </div>

  <!-- 선택한 날짜에 돌봄 기록 추가 모달 -->
  <div id="dayLogAddModal" class="hidden fixed inset-0 bg-black/50 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-4 pt-12 sm:pt-4 cursor-pointer">
    <form onsubmit="saveDayLogAdd(event)" class="bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto cursor-default">
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <h3 id="dayLogAddTitle" class="text-lg font-black text-slate-900">돌봄 기록 추가</h3>
        <button type="button" onclick="closeDayLogAddModal()" class="text-slate-400 hover:text-slate-700 text-2xl font-bold">&times;</button>
      </div>
      <div>
        <label for="dayLogAddType" class="block text-xs font-bold text-slate-500 mb-1">기록 종류</label>
        <select id="dayLogAddType" onchange="toggleDayLogAddFields()" class="w-full border border-slate-300 rounded-xl p-3 text-base font-bold bg-white">
          <option value="meal">🍽️ 식사 · 우유 · 간식 · 약</option>
          <option value="sleep">😴 수면 시간</option>
          <option value="action">🎒 등·하원 / 외출</option>
        </select>
      </div>

      <div id="dayLogAddMealFields" class="space-y-3">
        <div>
          <label for="dayLogAddMealCat" class="block text-xs font-bold text-slate-500 mb-1">분류</label>
          <select id="dayLogAddMealCat" class="w-full border border-slate-300 rounded-xl p-3 text-base font-bold bg-white">
            <option value="식사|🍚">🍚 식사</option>
            <option value="우유|🍼">🍼 우유</option>
            <option value="간식·기타|🍪">🍪 간식·기타</option>
            <option value="약|💊">💊 약</option>
            <option value="영양제|🌿">🌿 영양제</option>
          </select>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label for="dayLogAddMealTime" class="block text-xs font-bold text-slate-500 mb-1">시간</label>
            <input type="time" id="dayLogAddMealTime" class="w-full border border-slate-300 rounded-xl p-3 text-base bg-white" />
          </div>
          <div>
            <label for="dayLogAddMealNote" class="block text-xs font-bold text-slate-500 mb-1">메모 (선택)</label>
            <input type="text" id="dayLogAddMealNote" placeholder="예: 해열제 5ml" class="w-full border border-slate-300 rounded-xl p-3 text-base" />
          </div>
        </div>
      </div>

      <div id="dayLogAddSleepFields" class="hidden grid grid-cols-2 gap-3">
        <div>
          <label for="dayLogAddSleepStart" class="block text-xs font-bold text-slate-500 mb-1">🌙 수면 시작</label>
          <input type="time" id="dayLogAddSleepStart" class="w-full border border-slate-300 rounded-xl p-3 text-base bg-white" />
        </div>
        <div>
          <label for="dayLogAddSleepEnd" class="block text-xs font-bold text-slate-500 mb-1">☀️ 수면 끝</label>
          <input type="time" id="dayLogAddSleepEnd" class="w-full border border-slate-300 rounded-xl p-3 text-base bg-white" />
        </div>
      </div>

      <div id="dayLogAddActionFields" class="hidden space-y-3">
        <div>
          <label for="dayLogAddActionPreset" class="block text-xs font-bold text-slate-500 mb-1">항목</label>
          <select id="dayLogAddActionPreset" class="w-full border border-slate-300 rounded-xl p-3 text-base font-bold bg-white">
            <option value="🎒 어린이집 등원 완료">🎒 어린이집 등원 완료</option>
            <option value="🏡 어린이집 하원 완료">🏡 어린이집 하원 완료</option>
            <option value="🚶‍♂️ 지호랑 외출 중">🚶‍♂️ 지호랑 외출 중</option>
            <option value="🏠 지호랑 집 도착">🏠 지호랑 집 도착</option>
          </select>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label for="dayLogAddActionTime" class="block text-xs font-bold text-slate-500 mb-1">시간</label>
            <input type="time" id="dayLogAddActionTime" class="w-full border border-slate-300 rounded-xl p-3 text-base bg-white" />
          </div>
          <div>
            <label for="dayLogAddActionMemo" class="block text-xs font-bold text-slate-500 mb-1">메모 (선택, 외출지 등)</label>
            <input type="text" id="dayLogAddActionMemo" placeholder="예: 이케아" class="w-full border border-slate-300 rounded-xl p-3 text-base" />
          </div>
        </div>
      </div>

      <div class="flex gap-2 pt-2">
        <button type="button" onclick="closeDayLogAddModal()" class="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-3.5 rounded-xl text-base">취소</button>
        <button type="submit" class="btn-press flex-1 bg-indigo-600 hover:bg-indigo-700 text-white font-black py-3.5 rounded-xl text-base shadow-sm">추가하기</button>
      </div>
    </form>
  </div>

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
  </div>
  `;
}
