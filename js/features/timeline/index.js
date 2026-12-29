import { buildWeeklyTimeline, TIMELINE_DAYS, TIMELINE_FILTER_CATEGORIES } from './compute.js';
import {
  renderTimelineSection,
  setTimelineCategoryFilter,
  setTimelineSortOrder,
  toggleAllTimelineDays,
  toggleTimelineDay
} from './render.js';

export {
  buildWeeklyTimeline,
  renderTimelineSection,
  setTimelineCategoryFilter,
  setTimelineSortOrder,
  TIMELINE_DAYS,
  TIMELINE_FILTER_CATEGORIES,
  toggleAllTimelineDays,
  toggleTimelineDay
};

export const timelineFeature = {
  id: 'timeline',
  render: renderTimelineSection,
  modals: [],
  windowHandlers: {
    toggleTimelineDay,
    toggleAllTimelineDays,
    setTimelineSortOrder,
    setTimelineCategoryFilter
  }
};
