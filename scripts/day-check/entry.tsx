import { createRoot } from 'react-dom/client';
import DayCheck from '../../src/tabs/dayCheck/DayCheck';

createRoot(document.getElementById('root')!).render(<DayCheck initialMode={process.env.PLANA_DAY_MODE}/>);
