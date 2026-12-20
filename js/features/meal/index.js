import {
  closeMealEditModal,
  closeMealEditModalDom,
  deleteMealLog,
  openMealEditModal,
  recordMeal,
  recordMealWithNote,
  saveMealEdit,
  sortMealLogsDesc,
  undoMealRecord
} from './actions.js';
import { renderMealEditModalHtml } from './modal.js';
import {
  renderMealSection,
  resetMealFilters,
  setMealCategoryFilter,
  setMealSearchQuery,
  setMealViewMode
} from './render.js';

export {
  closeMealEditModal,
  closeMealEditModalDom,
  deleteMealLog,
  openMealEditModal,
  recordMeal,
  recordMealWithNote,
  renderMealSection,
  resetMealFilters,
  saveMealEdit,
  setMealCategoryFilter,
  setMealSearchQuery,
  setMealViewMode,
  sortMealLogsDesc,
  undoMealRecord
};

export const mealFeature = {
  id: 'meal',
  render: renderMealSection,
  modals: [
    {
      id: 'mealEditModal',
      renderHtml: renderMealEditModalHtml,
      onCloseDom: closeMealEditModalDom
    }
  ],
  windowHandlers: {
    recordMeal,
    openMealEditModal,
    closeMealEditModal,
    saveMealEdit,
    deleteMealLog,
    setMealViewMode,
    setMealCategoryFilter,
    setMealSearchQuery,
    resetMealFilters
  }
};
