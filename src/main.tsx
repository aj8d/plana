import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles.css';

const InteractionPrototype = React.lazy(() => import('./InteractionPrototype'));

const GoalWorkspaceHome = React.lazy(() => import('./GoalWorkspaceHome'));
const NotebookHome = React.lazy(() => import('./NotebookHome'));
const PlanningHome = React.lazy(() => import('./PlanningHome'));
const HandoffNote = React.lazy(() => import('./HandoffNote'));
const PaperHandoff = React.lazy(() => import('./PaperHandoff'));
const RoadmapSetup = React.lazy(() => import('./roadmap/RoadmapSetup'));
const NanoCheck = React.lazy(() => import('./roadmap/NanoCheck'));
const FocusHome = React.lazy(() => import('./focus/FocusHome'));
const route = window.location.pathname.replace(/\/$/, '');
const Workspace = route === '/interaction' ? InteractionPrototype
  : route === '/prototype/focus-home' ? FocusHome
  : route === '/prototype/handoff' ? HandoffNote
  : route === '/prototype/paper-handoff' ? PaperHandoff
  : route === '/prototype/ai-roadmap-setup' ? RoadmapSetup
  : route === '/prototype/ai-roadmap-setup/evaluate' ? NanoCheck
  : route === '/plan-map' ? PlanningHome
  : route === '/notebook' ? NotebookHome
  : GoalWorkspaceHome;

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>{route === '/experiments' ? <App /> : <React.Suspense fallback={<p role="status">ワークスペースを開いています…</p>}><Workspace /></React.Suspense>}</React.StrictMode>,
);
