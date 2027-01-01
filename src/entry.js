// These prototypes have different global styles and storage. Only mount one.
if (location.pathname === '/') {
  import('./tabs/index.js');
} else {
  import('./main.tsx');
}
