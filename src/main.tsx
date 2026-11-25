import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles.css';

const InteractionPrototype = React.lazy(() => import('./InteractionPrototype'));

const PlanningHome = React.lazy(() => import('./PlanningHome'));
const route = window.location.pathname.replace(/\/$/, '');

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>{route === '/experiments' ? <App /> : <React.Suspense fallback={<p role="status">目標のつながりを準備しています…</p>}>{route === '/interaction' ? <InteractionPrototype /> : <PlanningHome />}</React.Suspense>}</React.StrictMode>,
);
