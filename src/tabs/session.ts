import { openPlanner } from './personal';

// Accessing localStorage itself can fail when browser storage is blocked.
export const planner = (() => {
  try {
    return openPlanner(localStorage);
  } catch {
    return null;
  }
})();
