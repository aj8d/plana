import React from 'react';
import ReactDOM from 'react-dom/client';
import './styles.css';
import { SetupLoading } from './tabs/SetupLoading';
import type { Plan } from './roadmap/plan';

const App = React.lazy(() => import('./App'));
const InteractionPrototype = React.lazy(() => import('./InteractionPrototype'));

const GoalWorkspaceHome = React.lazy(() => import('./GoalWorkspaceHome'));
const NotebookHome = React.lazy(() => import('./NotebookHome'));
const PlanningHome = React.lazy(() => import('./PlanningHome'));
const RoadmapSetup = React.lazy(() => import('./roadmap/RoadmapSetup'));
const DayCheck = React.lazy(() => import('./tabs/dayCheck/DayCheck'));
const NanoCheck = React.lazy(() => import('./roadmap/NanoCheck'));
const FocusHome = React.lazy(() => import('./focus/FocusHome'));

const Setup = React.lazy(() => import('./tabs/Setup'));
// A previously accepted roadmap skips the AI reading step.
function RoadmapEntry() {
  const [plan, setPlan] = React.useState<Plan>();
  if (plan) return <Setup initialPlan={plan}/>;
  return <RoadmapSetup onContinue={draft => {
    history.replaceState(null, '', '/?setup');
    setPlan(draft);
  }}/>;
}

const route = window.location.pathname.replace(/\/$/, '');
function PreviousHome() {
  return <FocusHome journey={new URLSearchParams(location.search).has('personal')}/>;
}

const Workspace = route === '/experiments' ? App
  : route === '/prototype/goal-workspace' ? GoalWorkspaceHome
  : route === '/interaction' ? InteractionPrototype
  : route === '/prototype/focus-home' ? PreviousHome
  : route === '/prototype/ai-roadmap-setup' ? RoadmapEntry
  : route === '/prototype/ai-day/evaluate' ? DayCheck
  : route === '/prototype/ai-roadmap-setup/evaluate' ? NanoCheck
  : route === '/plan-map' ? PlanningHome
  : route === '/notebook' ? NotebookHome
  : Setup;

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <React.Suspense fallback={Workspace === Setup ? <SetupLoading/> : <p role="status">ワークスペースを開いています…</p>}>
      <Workspace/>
    </React.Suspense>
  </React.StrictMode>,
);
