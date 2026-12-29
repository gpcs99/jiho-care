import { renderChecklistSection } from '../features/checklist/render.js';
import { renderDaycareSection } from '../features/daycare/render.js';
import { renderHealthSection } from '../features/health/render.js';
import {
  renderMealSection,
  resetMealFilters,
  setMealCategoryFilter,
  setMealSearchQuery,
  setMealViewMode
} from '../features/meal/render.js';
import { FEATURES } from '../features/registry.js';
import { renderWeeklyReport } from '../features/report/render.js';
import { renderScheduleSection } from '../features/schedule/render.js';
import { renderSleepSection } from '../features/sleep/render.js';
import { renderSummarySection, renderTodayCareStats } from '../features/summary/render.js';
import { renderTimelineSection } from '../features/timeline/render.js';
import { getSortableTime } from '../utils.js';
import { showPastLogs } from './logList.js';

export {
  getSortableTime,
  renderChecklistSection,
  renderDaycareSection,
  renderHealthSection,
  renderMealSection,
  renderScheduleSection,
  renderSleepSection,
  renderSummarySection,
  renderTimelineSection,
  renderTodayCareStats,
  renderWeeklyReport,
  resetMealFilters,
  setMealCategoryFilter,
  setMealSearchQuery,
  setMealViewMode
};

export function togglePastLogs(type) {
  if (!(type in showPastLogs)) return;
  showPastLogs[type] = !showPastLogs[type];
  if (type === 'sleep') renderSleepSection();
  else if (type === 'meal') renderMealSection();
  else if (type === 'health') renderHealthSection();
  else if (type === 'action') renderDaycareSection();
  else renderAll();
}

export function renderAll() {
  for (const feature of FEATURES) {
    if (typeof feature.render === 'function') {
      feature.render();
    }
  }
}
