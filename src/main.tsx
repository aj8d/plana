import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles.css';

const InteractionPrototype = React.lazy(() => import('./InteractionPrototype'));

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>{window.location.pathname.replace(/\/$/, '') === '/experiments' ? <App /> : <React.Suspense fallback={<p role="status">目標のつながりを準備しています…</p>}><InteractionPrototype /></React.Suspense>}</React.StrictMode>,
);
