import { authEnabled, loadAuth } from '../auth/config';
import { openPlanner, personalKey } from './personal';

const client = authEnabled ? await loadAuth() : null;
const uid = client?.auth.currentUser?.uid;
export const needsLogin = authEnabled && !uid;
export const logout = client?.logout;

if (needsLogin) {
  location.replace('/login');
} else if (client && uid) {
  // A second tab can sign out or switch accounts while this one is open.
  client.auth.onAuthStateChanged(user => {
    if (user?.uid === uid) return;
    document.getElementById('root')?.replaceChildren();
    location.replace(user ? '/' : '/login');
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) location.reload();
  });
}

export const planner = (() => {
  if (needsLogin) return null;
  try {
    const key = uid && client
      ? [personalKey, client.auth.app.options.projectId, encodeURIComponent(uid)].join(':')
      : personalKey;
    return { ...openPlanner(localStorage, key), logout };
  } catch {
    // Storage can be blocked, or the existing save unreadable.
    return null;
  }
})();
