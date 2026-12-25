import { useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { BikeProvider } from './bike/BikeContext';
import { useSettings } from './game/settings';
import { DEFAULT_RIDER } from './sim/physics';
import { Rescue } from './ui/Rescue';
import './styles.css';

function Root() {
  const [settings, update] = useSettings();
  const { riderKg, gradeFeel } = settings;
  const rider = useMemo(() => ({ ...DEFAULT_RIDER, riderKg, gradeFeel }), [riderKg, gradeFeel]);
  return <BikeProvider rider={rider}><App settings={settings} update={update} /></BikeProvider>;
}

createRoot(document.getElementById('root')!).render(<Rescue><Root /></Rescue>);
