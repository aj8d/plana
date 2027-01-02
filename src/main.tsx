import React from 'react';
import ReactDOM from 'react-dom/client';
import './styles.css';
import { SetupLoading } from './tabs/SetupLoading';

const Access = React.lazy(() => import('./auth/Access'));
const DayCheck = React.lazy(() => import('./evaluation/day/DayCheck'));
const NanoCheck = React.lazy(() => import('./evaluation/roadmap/NanoCheck'));
const Setup = React.lazy(() => import('./tabs/Setup'));

const route = window.location.pathname.replace(/\/$/, '');
const Workspace = route === '/signup' || route === '/login' ? Access
  : route === '/prototype/ai-day/evaluate' ? DayCheck
  : route === '/prototype/ai-roadmap-setup/evaluate' ? NanoCheck
  : Setup;

function WorkspaceLoading() {
  if (Workspace === Access) return null;
  if (Workspace === Setup) return <SetupLoading/>;
  const query = new URLSearchParams(location.search);
  const dayRows = query.get('mode') === 'hybrid' && query.get('set') === '20' ? 20 : 7;
  const rows = Workspace === DayCheck ? dayRows : 5;
  return <div className="sk-start" role="status" aria-label="測定画面を読み込み中">
    <div data-skeleton="check" aria-hidden="true">
      <div className="sk-work"><i/><i/><i/><i/><i/></div>
      <div className="sk-window sk-rows">
        {Array.from({ length: rows }, (_, i) => <i key={i}/>)}
      </div>
    </div>
  </div>;
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <React.Suspense fallback={<WorkspaceLoading/>}>
      <Workspace/>
    </React.Suspense>
  </React.StrictMode>,
);
