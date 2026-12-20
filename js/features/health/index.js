import {
  closeHealthEditModal,
  closeHealthEditModalDom,
  deleteEditingHealthLog,
  deleteHealthLog,
  openHealthEditModal,
  recordBowel,
  recordCondition,
  recordFeverMed,
  recordTemperature,
  saveHealthEdit,
  undoHealthLog
} from './actions.js';
import {
  BOWEL_ICON_MAP,
  buildTimeMsForDateKey,
  computeFeverMedStatus,
  CONDITION_ICON_MAP,
  CROSS_GROUP_INTERVAL_MS,
  FEVER_MED_GROUPS,
  FEVER_MED_WINDOW_MS,
  HIGH_FEVER_TEMP_C,
  MAX_TEMP_C,
  MIN_TEMP_C,
  parseTimeInputHHMM,
  sortHealthLogsDesc
} from './helpers.js';
import { renderHealthEditModalHtml } from './modal.js';
import { formatHealthLogSummary, renderHealthSection } from './render.js';

export {
  BOWEL_ICON_MAP,
  buildTimeMsForDateKey,
  closeHealthEditModal,
  closeHealthEditModalDom,
  computeFeverMedStatus,
  CONDITION_ICON_MAP,
  CROSS_GROUP_INTERVAL_MS,
  deleteEditingHealthLog,
  deleteHealthLog,
  FEVER_MED_GROUPS,
  FEVER_MED_WINDOW_MS,
  formatHealthLogSummary,
  HIGH_FEVER_TEMP_C,
  MAX_TEMP_C,
  MIN_TEMP_C,
  openHealthEditModal,
  parseTimeInputHHMM,
  recordBowel,
  recordCondition,
  recordFeverMed,
  recordTemperature,
  renderHealthSection,
  saveHealthEdit,
  sortHealthLogsDesc,
  undoHealthLog
};

export const healthFeature = {
  id: 'health',
  render: renderHealthSection,
  modals: [
    {
      id: 'healthEditModal',
      renderHtml: renderHealthEditModalHtml,
      onCloseDom: closeHealthEditModalDom
    }
  ],
  windowHandlers: {
    recordTemperature,
    recordFeverMed,
    recordBowel,
    recordCondition,
    openHealthEditModal,
    closeHealthEditModal,
    saveHealthEdit,
    deleteEditingHealthLog,
    deleteHealthLog
  }
};
