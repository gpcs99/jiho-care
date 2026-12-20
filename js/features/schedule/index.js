import {
  applyVoiceScheduleUpdate,
  closeModal,
  closeModalDom,
  navigateEditDay,
  openBatchEditModal,
  openEditModal,
  saveDaySchedule,
  toggleHolidayMode
} from './actions.js';
import {
  changeCalendarMonth,
  clearCalendarSelection,
  closeCalendarModal,
  closeCalendarModalDom,
  openCalendarModal,
  renderCalendar,
  syncCalendarMonthIfClosed,
  toggleCalendarDateSelection,
  toggleCalendarMultiSelect
} from './calendar.js';
import {
  closeDayLogAddModal,
  closeDayLogAddModalDom,
  openDayLogAddModal,
  renderModalDayLogs,
  saveDayLogAdd,
  toggleDayLogAddFields
} from './dayLogs.js';
import {
  renderCalendarModalHtml,
  renderDayLogAddModalHtml,
  renderEditModalHtml
} from './modals.js';
import { renderScheduleSection } from './render.js';
import { getEditingDayKey } from './state.js';

export {
  applyVoiceScheduleUpdate,
  changeCalendarMonth,
  clearCalendarSelection,
  closeCalendarModal,
  closeCalendarModalDom,
  closeDayLogAddModal,
  closeDayLogAddModalDom,
  closeModal,
  closeModalDom,
  getEditingDayKey,
  navigateEditDay,
  openBatchEditModal,
  openCalendarModal,
  openDayLogAddModal,
  openEditModal,
  renderCalendar,
  renderModalDayLogs,
  renderScheduleSection,
  saveDayLogAdd,
  saveDaySchedule,
  syncCalendarMonthIfClosed,
  toggleCalendarDateSelection,
  toggleCalendarMultiSelect,
  toggleDayLogAddFields,
  toggleHolidayMode
};

export const scheduleFeature = {
  id: 'schedule',
  render: renderScheduleSection,
  modals: [
    {
      id: 'calendarModal',
      renderHtml: renderCalendarModalHtml,
      onCloseDom: closeCalendarModalDom
    },
    {
      id: 'editModal',
      renderHtml: renderEditModalHtml,
      onCloseDom: closeModalDom
    },
    {
      id: 'dayLogAddModal',
      renderHtml: renderDayLogAddModalHtml,
      onCloseDom: closeDayLogAddModalDom
    }
  ],
  windowHandlers: {
    openEditModal,
    navigateEditDay,
    openBatchEditModal,
    closeModal,
    toggleHolidayMode,
    saveDaySchedule,
    openDayLogAddModal,
    closeDayLogAddModal,
    toggleDayLogAddFields,
    saveDayLogAdd,
    openCalendarModal,
    closeCalendarModal,
    changeCalendarMonth,
    toggleCalendarMultiSelect,
    clearCalendarSelection,
    toggleCalendarDateSelection
  }
};
