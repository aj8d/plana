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
