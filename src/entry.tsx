import {Suspense, lazy} from 'react';
import {createRoot} from 'react-dom/client';

// Entry point. The helper bar windows (?band=top|bottom) only need the bar module, so they no
// longer parse the whole dashboard (campaign tracker, regex library, HUD…) on start-up.
// Stylesheets stay imported by main.tsx itself so the dashboard keeps its CSS cascade order;
// the bars load the same base sheets first, then their own.
const bandPosition = new URLSearchParams(location.search).get('band');
const HelperBand = lazy(() => import('./style.css')
  .then(() => import('./overlay.css'))
  .then(() => import('./helperBands'))
  .then(m => ({default: m.HelperBand})));
const App = lazy(() => import('./main'));
// The Act-Decoder window (?decoder) is just as small: its module, guide data on demand.
const decoderWindow = new URLSearchParams(location.search).has('decoder');
const ActDecoder = lazy(() => import('./actDecoder').then(m => ({default: m.ActDecoder})));
// Reward prices overlay (?rewards): OCR'd reward names with price tags, no dashboard code.
const rewardsWindow = new URLSearchParams(location.search).has('rewards');
const RewardOverlay = lazy(() => import('./rewardPrices').then(m => ({default: m.RewardOverlay})));

createRoot(document.getElementById('root')!).render(
  <Suspense fallback={null}>
    {bandPosition ? <HelperBand position={bandPosition === 'top' ? 'top' : 'bottom'}/> : decoderWindow ? <ActDecoder/> : rewardsWindow ? <RewardOverlay/> : <App/>}
  </Suspense>,
);
