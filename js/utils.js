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

export function parseKoTimeTo24(timeStr) {
  if (typeof timeStr !== 'string' || !timeStr) return '';
  const m = timeStr.match(/(오전|오후)\s*(\d{1,2}):(\d{2})/);
  if (!m) return '';
  let h = parseInt(m[2], 10);
  const min = parseInt(m[3], 10);
  if (h < 0 || h > 12 || min < 0 || min > 59) return '';
  if (m[1] === '오후' && h < 12) h += 12;
  if (m[1] === '오전' && h === 12) h = 0;
  return `${String(h).padStart(2, '0')}:${m[3]}`;
}

export function parseTimeToMinutes(timeStr) {
  const t24 = parseKoTimeTo24(timeStr || '');
  if (t24) {
    const [hh, mm] = t24.split(':').map(Number);
    return hh * 60 + mm;
  }
  const raw = String(timeStr || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (raw) {
    const hh = Number(raw[1]);
    const mm = Number(raw[2]);
    if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
      return hh * 60 + mm;
    }
  }
  return -1;
}

export function compareDateTimeLogsDesc(a, b, timeField = 'timeStr') {
  const dateA = String(a?.dateKey || '');
  const dateB = String(b?.dateKey || '');
  if (dateA !== dateB) {
    return dateB.localeCompare(dateA);
  }

  const minA = parseTimeToMinutes(a?.[timeField]);
  const minB = parseTimeToMinutes(b?.[timeField]);
  if (minA !== minB) {
    return minB - minA;
  }

  return (Number(b?.id) || 0) - (Number(a?.id) || 0);
}

export function formatShortDate(dateKey) {
  if (!dateKey || typeof dateKey !== 'string') return '';
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  return `${Number(parts[1])}/${Number(parts[2])}`;
}

export function getSortableTime(timeStr) {
  const t24 = parseKoTimeTo24(timeStr);
  if (t24) return t24;
  // 기존에 저장된 HH:MM 레거시 데이터 방어
  const m = String(timeStr || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (m) return `${String(Number(m[1])).padStart(2, '0')}:${m[2]}`;
  return '99:99';
}

export function formatDateTimeLabel(dateKey, timeStr, todayKey = getTodayKey()) {
  const safeTime = String(timeStr || '').trim();
  if (
    typeof dateKey === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(dateKey) &&
    dateKey !== todayKey
  ) {
    const [, m, d] = dateKey.split('-');
    const shortDate = `${Number(m)}/${Number(d)}`;
    return safeTime ? `${shortDate} ${safeTime}` : shortDate;
  }
  return safeTime;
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
