import { computeWeeklyReport } from './compute.js';
import { renderWeeklyReport } from './render.js';

export { computeWeeklyReport, renderWeeklyReport };

export const reportFeature = {
  id: 'report',
  render: renderWeeklyReport,
  modals: [],
  windowHandlers: {}
};
