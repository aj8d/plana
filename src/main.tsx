import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles.css';

const InteractionPrototype = React.lazy(() => import('./InteractionPrototype'));

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>{window.location.pathname.replace(/\/$/, '') === '/interaction' ? <React.Suspense fallback={<p role="status">操作の試作を準備しています…</p>}><InteractionPrototype /></React.Suspense> : <App />}</React.StrictMode>,
);
