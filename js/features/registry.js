import { checklistFeature } from './checklist/index.js';
import { daycareFeature } from './daycare/index.js';
import { healthFeature } from './health/index.js';
import { mealFeature } from './meal/index.js';
import { reportFeature } from './report/index.js';
import { scheduleFeature } from './schedule/index.js';
import { sleepFeature } from './sleep/index.js';
import { summaryFeature } from './summary/index.js';
import { timelineFeature } from './timeline/index.js';
import { voiceFeature } from './voice/index.js';

export const FEATURES = [
  summaryFeature,
  timelineFeature,
  daycareFeature,
  sleepFeature,
  mealFeature,
  healthFeature,
  checklistFeature,
  scheduleFeature,
  reportFeature,
  voiceFeature
];

export function getAllModals() {
  return FEATURES.flatMap(feature => feature.modals || []);
}

export function getAllWindowHandlers() {
  const merged = {};
  for (const feature of FEATURES) {
    if (feature.windowHandlers) {
      Object.assign(merged, feature.windowHandlers);
    }
  }
  return merged;
}
