import {
  clearLogs,
  closeActionLogEditModal,
  closeActionLogEditModalDom,
  computeStatusFromLogs,
  deleteActionLog,
  deleteEditingActionLog,
  extractOutingMemo,
  openActionLogEditModal,
  recalcStatusFromLogs,
  recordAction,
  recordDaycareAt,
  recordOutingAt,
  saveActionLogEdit,
  sortActionLogsDesc,
  toggleDaycare,
  toggleOuting,
  undoActionRecord
} from './actions.js';
import { renderActionLogEditModalHtml } from './modal.js';
import { renderDaycareSection } from './render.js';

export {
  clearLogs,
  closeActionLogEditModal,
  closeActionLogEditModalDom,
  computeStatusFromLogs,
  deleteActionLog,
  deleteEditingActionLog,
  extractOutingMemo,
  openActionLogEditModal,
  recalcStatusFromLogs,
  recordAction,
  recordDaycareAt,
  recordOutingAt,
  renderDaycareSection,
  saveActionLogEdit,
  sortActionLogsDesc,
  toggleDaycare,
  toggleOuting,
  undoActionRecord
};

export const daycareFeature = {
  id: 'daycare',
  render: renderDaycareSection,
  modals: [
    {
      id: 'actionLogEditModal',
      renderHtml: renderActionLogEditModalHtml,
      onCloseDom: closeActionLogEditModalDom
    }
  ],
  windowHandlers: {
    recordAction,
    toggleDaycare,
    toggleOuting,
    deleteActionLog,
    clearLogs,
    openActionLogEditModal,
    closeActionLogEditModal,
    saveActionLogEdit,
    deleteEditingActionLog
  }
};
