import React from 'react';
import ReactDOM from 'react-dom/client';
import './styles.css';
import type { Plan } from './roadmap/plan';

const App = React.lazy(() => import('./App'));
const InteractionPrototype = React.lazy(() => import('./InteractionPrototype'));

const GoalWorkspaceHome = React.lazy(() => import('./GoalWorkspaceHome'));
const NotebookHome = React.lazy(() => import('./NotebookHome'));
const PlanningHome = React.lazy(() => import('./PlanningHome'));
const RoadmapSetup = React.lazy(() => import('./roadmap/RoadmapSetup'));
const NanoCheck = React.lazy(() => import('./roadmap/NanoCheck'));
const FocusHome = React.lazy(() => import('./focus/FocusHome'));
const Setup = React.lazy(() => import('./tabs/Setup'));
// Keep a completed roadmap in memory while changing entry points. The address
// is also where the user returns after the first day's work.
function RoadmapEntry() {
  const [plan, setPlan] = React.useState<Plan>();
  if (plan) return <FocusHome journey initialPlan={plan}/>;
  return <RoadmapSetup onContinue={draft => {
    history.replaceState(null, '', '/prototype/journey');
    setPlan(draft);
  }}/>;
}

const route = window.location.pathname.replace(/\/$/, '');
if (route === '/prototype/journey' && route !== window.location.pathname) {
  history.replaceState(history.state, '', route + window.location.search + window.location.hash);
}

function JourneyHome() {
  return <FocusHome journey/>;
}

const Workspace = route === '' ? Setup
  : route === '/experiments' ? App
  : route === '/prototype/goal-workspace' ? GoalWorkspaceHome
  : route === '/interaction' ? InteractionPrototype
  : route === '/prototype/focus-home' ? FocusHome
  : route === '/prototype/ai-roadmap-setup' ? RoadmapEntry
  : route === '/prototype/ai-roadmap-setup/evaluate' ? NanoCheck
  : route === '/plan-map' ? PlanningHome
  : route === '/notebook' ? NotebookHome
  : JourneyHome;

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <React.Suspense fallback={<p role="status">ワークスペースを開いています…</p>}>
      <Workspace/>
    </React.Suspense>
  </React.StrictMode>,
);
