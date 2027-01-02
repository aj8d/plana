import { createRoot } from 'react-dom/client';
import DayCheck from '../../src/evaluation/day/DayCheck';

createRoot(document.getElementById('root')!).render(<DayCheck initialMode={process.env.PLANA_DAY_MODE}/>);
