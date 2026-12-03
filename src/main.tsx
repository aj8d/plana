import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles.css';

const InteractionPrototype = React.lazy(() => import('./InteractionPrototype'));

const NotebookHome = React.lazy(() => import('./NotebookHome'));
const PlanningHome = React.lazy(() => import('./PlanningHome'));
const route = window.location.pathname.replace(/\/$/, '');
const Workspace = route === '/interaction' ? InteractionPrototype : route === '/plan-map' ? PlanningHome : NotebookHome;

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>{route === '/experiments' ? <App /> : <React.Suspense fallback={<p role="status">目標のつながりを準備しています…</p>}><Workspace /></React.Suspense>}</React.StrictMode>,
);
