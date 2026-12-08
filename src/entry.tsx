import {Suspense, lazy} from 'react';
import {createRoot} from 'react-dom/client';
// Design tokens and shared blocks first, so every window (dashboard, overlay, bars, panels) uses them.
import './ui/ui.css';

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
// Reward prices overlay (?rewards): OCR'd reward names with price tags, no dashboard code.
const rewardsWindow = new URLSearchParams(location.search).has('rewards');
const RewardOverlay = lazy(() => import('./rewardPrices').then(m => ({default: m.RewardOverlay})));
// Region picker (?pick): transparent window over the game for drawing the map-mods OCR area.
const pickWindow = new URLSearchParams(location.search).has('pick');
const RegionPicker = lazy(() => import('./regionPicker').then(m => ({default: m.RegionPicker})));
// Vaal Street (?vaalstreet): panel over the in-game Currency Exchange.
const vaalStreetWindow = new URLSearchParams(location.search).has('vaalstreet');
const VaalStreetPanel = lazy(() => import('./vaalStreetPanel').then(m => ({default: m.VaalStreetPanel})));
const vaalIdeasWindow = new URLSearchParams(location.search).has('vaalideas');
const VaalIdeasWindow = lazy(() => import('./vaalIdeas').then(m => ({default: m.VaalIdeasWindow})));
// Quick reprice (?vaalreprice): lower prices for a listed item, under the cursor.
const repriceWindow = new URLSearchParams(location.search).has('vaalreprice');
const RepriceWindow = lazy(() => import('./vaalReprice').then(m => ({default: m.RepriceWindow})));
// Hover cards for item icons, one layer per window (not needed over the region picker).
const ItemTooltips = lazy(() => import('./ui/components').then(m => ({default: m.ItemTooltips})));

createRoot(document.getElementById('root')!).render(
  <Suspense fallback={null}>
    {!pickWindow && <ItemTooltips/>}
    {bandPosition ? <HelperBand position={bandPosition === 'top' ? 'top' : 'bottom'}/> : rewardsWindow ? <RewardOverlay/> : pickWindow ? <RegionPicker/> : vaalStreetWindow ? <VaalStreetPanel/> : vaalIdeasWindow ? <VaalIdeasWindow/> : repriceWindow ? <RepriceWindow/> : <App/>}
  </Suspense>,
);
