import {
  closeSleepEditModal,
  closeSleepEditModalDom,
  deleteSleepLog,
  endSleepAt,
  openSleepLogEdit,
  openSleepStartEdit,
  recordSleepRange,
  saveSleepEdit,
  sortSleepLogsDesc,
  startSleepAt,
  toggleSleep,
  undoSleepEnd,
  undoSleepRangeLog,
  undoSleepStart,
  undoSleepStartAdjust
} from './actions.js';
import { renderSleepEditModalHtml } from './modal.js';
import { renderSleepSection } from './render.js';

export {
  closeSleepEditModal,
  closeSleepEditModalDom,
  deleteSleepLog,
  endSleepAt,
  openSleepLogEdit,
  openSleepStartEdit,
  recordSleepRange,
  renderSleepSection,
  saveSleepEdit,
  sortSleepLogsDesc,
  startSleepAt,
  toggleSleep,
  undoSleepEnd,
  undoSleepRangeLog,
  undoSleepStart,
  undoSleepStartAdjust
};

export const sleepFeature = {
  id: 'sleep',
  render: renderSleepSection,
  modals: [
    {
      id: 'sleepEditModal',
      renderHtml: renderSleepEditModalHtml,
      onCloseDom: closeSleepEditModalDom
    }
  ],
  windowHandlers: {
    toggleSleep,
    deleteSleepLog,
    openSleepStartEdit,
    openSleepLogEdit,
    closeSleepEditModal,
    saveSleepEdit
  }
};
