import { showStartup } from './tabs/startup';

// Old bookmarks open the current planner without changing local data.
const retired = [
  '/prototype/journey', '/prototype/focus-home', '/prototype/ai-roadmap-setup',
  '/experiments', '/prototype/goal-workspace', '/interaction', '/plan-map', '/notebook',
];
if (retired.includes(location.pathname.replace(/\/$/, ''))) {
  history.replaceState(history.state, '', '/' + location.search + location.hash);
}
if (location.pathname === '/') {
  const { planner, needsLogin } = await import('./tabs/session.ts');
  if (planner?.data && !new URLSearchParams(location.search).has('setup')) {
    const view = planner.data.preferences?.startPage === 'home' ? 'home' : 'day';
    const timer = setTimeout(() => showStartup(view), 150);
    try {
      await import('./tabs/index.js');
    } catch (error) {
      const message = document.createElement('p');
      message.setAttribute('role', 'alert');
      message.textContent = '画面を開けませんでした。再読み込みしてください。';
      document.getElementById('root').replaceChildren(message);
      throw error;
    } finally {
      clearTimeout(timer);
    }
  } else if (!needsLogin) {
    await import('./main.tsx');
  }
} else {
  await import('./main.tsx');
}
