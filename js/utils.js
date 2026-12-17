export function buildDateKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function getTodayKey() {
  return buildDateKey(new Date());
}

export function getTimeStr() {
  const d = new Date();
  return formatTimeFromDate(d);
}

export function formatTimeFromDate(d) {
  const h = d.getHours();
  const m = String(d.getMinutes()).padStart(2, '0');
  const ampm = h < 12 ? '오전' : '오후';
  const h12 = h % 12 || 12;
  return `${ampm} ${h12}:${m}`;
}

export function formatDuration(ms) {
  const totalMins = Math.floor(ms / 60000);
  if (totalMins < 1) return '1분 미만';
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hours > 0 && mins > 0) return `${hours}시간 ${mins}분`;
  if (hours > 0) return `${hours}시간`;
  return `${mins}분`;
}

export function formatTime24ToKo(h24, m) {
  const ampm = h24 < 12 ? '오전' : '오후';
  const h12 = h24 % 12 || 12;
  return `${ampm} ${h12}:${String(m).padStart(2, '0')}`;
}

export function parseVoiceTime(text) {
  const match = text.match(/(?:(오전|오후|어후|아침|새벽|낮|점심|저녁|밤)\s*)?(\d{1,2})\s*시(?:\s*(반|\d{1,2}\s*분))?/);
  if (!match) return null;

  const period = match[1] || '';
  const hour = parseInt(match[2], 10);
  if (isNaN(hour) || hour < 0 || hour > 23) return null;

  let minute = 0;
  if (match[3]) {
    minute = match[3] === '반' ? 30 : parseInt(match[3], 10);
    if (isNaN(minute) || minute < 0 || minute > 59) minute = 0;
  }

  if (hour >= 13) {
    return formatTime24ToKo(hour, minute);
  }

  const isPmPeriod = /^(오후|어후|낮|점심|저녁|밤)$/.test(period);
  const isAmPeriod = /^(오전|아침|새벽)$/.test(period);
  let ampm;
  if (isPmPeriod) {
    ampm = (period === '밤' && hour === 12) ? '오전' : '오후';
  } else if (isAmPeriod) {
    ampm = '오전';
  } else {
    ampm = (hour === 12 || (hour >= 1 && hour <= 5)) ? '오후' : '오전';
  }

  const h12 = hour % 12 || 12;
  return `${ampm} ${h12}:${String(minute).padStart(2, '0')}`;
}

export function parseKoTimeTo24(timeStr) {
  if (!timeStr) return '';
  const m = timeStr.match(/(오전|오후)\s*(\d{1,2}):(\d{2})/);
  if (!m) return '';
  let h = parseInt(m[2], 10);
  if (m[1] === '오후' && h < 12) h += 12;
  if (m[1] === '오전' && h === 12) h = 0;
  return `${String(h).padStart(2, '0')}:${m[3]}`;
}

export function toTimeInputValue(ms) {
  const d = new Date(ms || Date.now());
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function getShortRole(name) {
  const map = { '아빠': '부', '엄마': '모', '할머니': '조모', '할아버지': '조부' };
  return map[name] || name || '';
}

export function getPersonBadge(name) {
  if (!name) {
    return '<span class="px-2 py-0.5 rounded-md font-bold text-xs bg-slate-100 text-slate-400">미정</span>';
  }
  const colors = {
    '아빠': 'bg-blue-100 text-blue-800',
    '엄마': 'bg-rose-100 text-rose-800',
    '할머니': 'bg-amber-100 text-amber-900',
    '할아버지': 'bg-emerald-100 text-emerald-800'
  };
  return `<span class="px-2.5 py-0.5 rounded-md font-extrabold text-sm ${colors[name] || 'bg-slate-100'}">${name}</span>`;
}
