import { renderSummarySection, renderTodayCareStats } from './render.js';

export { renderSummarySection, renderTodayCareStats };

export const summaryFeature = {
  id: 'summary',
  render: renderSummarySection,
  modals: [],
  windowHandlers: {}
};
