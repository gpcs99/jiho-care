import {
  addChecklistEntry,
  addChecklistItem,
  closeChecklistEditModal,
  closeChecklistEditModalDom,
  deleteCheck,
  openChecklistEditModal,
  resetRecurringChecklistIfNeeded,
  saveChecklistEdit,
  setChecklistRepeatType,
  toggleCheck,
  toggleChecklistRepeatDay
} from './actions.js';
import { renderChecklistEditModalHtml } from './modal.js';
import { renderChecklistSection } from './render.js';

export {
  addChecklistEntry,
  addChecklistItem,
  closeChecklistEditModal,
  closeChecklistEditModalDom,
  deleteCheck,
  openChecklistEditModal,
  renderChecklistSection,
  resetRecurringChecklistIfNeeded,
  saveChecklistEdit,
  setChecklistRepeatType,
  toggleCheck,
  toggleChecklistRepeatDay
};

export const checklistFeature = {
  id: 'checklist',
  render: renderChecklistSection,
  modals: [
    {
      id: 'checklistEditModal',
      renderHtml: renderChecklistEditModalHtml,
      onCloseDom: closeChecklistEditModalDom
    }
  ],
  windowHandlers: {
    addChecklistItem,
    toggleCheck,
    openChecklistEditModal,
    closeChecklistEditModal,
    saveChecklistEdit,
    deleteCheck,
    setChecklistRepeatType,
    toggleChecklistRepeatDay
  }
};
