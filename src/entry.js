// An old setup bookmark and a fresh visit share the same personal planner.
if (location.pathname.replace(/\/$/, '') === '/prototype/journey') {
  history.replaceState(history.state, '', '/' + location.search + location.hash);
}
if (location.pathname === '/') {
  const { planner } = await import('./tabs/session.ts');
  if (planner?.data && !new URLSearchParams(location.search).has('setup')) {
    await import('./tabs/index.js');
  } else {
    await import('./main.tsx');
  }
} else {
  await import('./main.tsx');
}
