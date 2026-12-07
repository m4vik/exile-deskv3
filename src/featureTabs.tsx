import {useEffect, useState} from 'react';
import {BandSettings} from './helperBands';
import {DEFAULT_MAP_ROI_PERCENT, roiFractionToPercent, roiPercentToFraction, validateRoiPercent, type RoiFraction, type RoiPercent} from '../shared/mapRegion';
import {DEFAULT_GUIDE_SETTINGS, saveGuideSettings, useGuideState, type GuideSettings} from './guideStore';
import {HotkeyField, shortcutLabel, type Bindings} from './hotkeys';
import {call, isTauri, read, subscribe, write} from './native';
import './featureTabs.css';

type HotkeyProps = {bindings: Bindings; onBindings: (bindings: Bindings) => void};

function Keys({rows}: {rows: [string, string][]}) {
  return <dl className="ft-keys">{rows.map(([key, what]) => <div key={key}><dt><kbd>{key}</kbd></dt><dd>{what}</dd></div>)}</dl>;
}

function useGuideSettings() {
  const {settings} = useGuideState();
  const update = (patch: Partial<GuideSettings>) => void saveGuideSettings({...DEFAULT_GUIDE_SETTINGS, ...settings, ...patch});
  return {settings, update};
}

/** Info bars: the strip HUD in the free space of F2 / Ctrl+F2, its hints and tooltips. */
export function InfoBarsPage({bindings, onBindings}: HotkeyProps) {
  const {settings, update} = useGuideSettings();
  const toggle = bindings['help-bars']?.key;
  return <div className="feature-tab">
    <section>
      <h2>How it works</h2>
      <p>Press <kbd>F2</kbd> in game to narrow the game window (<kbd>Ctrl</kbd>+<kbd>F2</kbd> pins it to the top). The bars fill the free strips with your zone, route, timer, the zone's steps, generic tips, your build's gems and regex, permanent rewards and vendor checks.</p>
      <Keys rows={[
        ['F2', 'Narrow the game window (centre); again to restore'],
        ['Ctrl+F2', 'Narrow and pin to the top: everything goes in the bottom bar'],
        ['Shift/Ctrl+↑↓', 'Nudge the narrowed game window'],
        [toggle ? shortcutLabel(toggle) : 'Ctrl+Shift+F7', 'Info bars on/off'],
      ]}/>
      {!isTauri() && <div className="actions"><button onClick={() => window.open('?band=bottom&role=all', 'exile-band', 'popup,width=1500,height=300')}>Preview the bar</button></div>}
    </section>
    <section>
      <h2>Settings</h2>
      <HotkeyField command="help-bars" label="Info bars on/off" bindings={bindings} onChange={onBindings}/>
      <BandSettings/>
      <label>Show a picture while holding
        <select value={settings.previewModifier} onChange={e => update({previewModifier: e.target.value as GuideSettings['previewModifier']})}>
          <option value="shift">Shift</option><option value="ctrl">Ctrl</option><option value="alt">Alt (may not register while the game has focus)</option>
        </select>
      </label>
      <label>Bars and the mouse
        <select value={settings.barInput} onChange={e => update({barInput: e.target.value as GuideSettings['barInput']})}>
          <option value="interactive">Hover and click; the keyboard stays with the game except while you type in the exchange calculator (recommended)</option>
          <option value="click-through">Click-through: display only</option>
        </select>
      </label>
      <label><input type="checkbox" checked={settings.showBuildLayer} onChange={e => update({showBuildLayer: e.target.checked})}/> Mix the active build's notes into the bars (pick the build on the Builds tab)</label>
      <p className="muted">Hover a highlighted word (boss, item, chest…) for a short card; hold the picture key and move the mouse for the picture. Click a regex chip to paste it into the game's search box.</p>
    </section>
  </div>;
}

/** Reward prices: OCR of reward and vendor windows with price tags over the game. */
/** Map-mod OCR region (percent of the game window), saved as fractions under `map-mods-roi`. */
function MapRoiSettings() {
  const [form, setForm] = useState<RoiPercent>(DEFAULT_MAP_ROI_PERCENT);
  const [status, setStatus] = useState('');
  useEffect(() => {
    let live = true;
    const load = (fromPicker: boolean) => void read<RoiFraction | null>('map-mods-roi', null).then(saved => {
      if (!live || !saved) return;
      setForm(roiFractionToPercent(saved));
      if (fromPicker) setStatus('Saved from the screen. Used from the next press.');
    }).catch(() => {});
    load(false);
    // The on-screen picker saves the same key; refresh the numbers when it does.
    const sub = subscribe('map-mods-roi-changed', () => load(true));
    return () => {live = false; void sub.then(stop => stop());};
  }, []);
  async function pickOnScreen() {
    setStatus('');
    try {
      await call('region_pick_start');
    } catch (error) {
      setStatus(String(error));
    }
  }
  const field = (key: keyof RoiPercent, label: string) => <label>{label}
    <input type="number" min={0} max={100} step={0.5} value={Number.isNaN(form[key]) ? '' : form[key]}
      onChange={e => setForm({...form, [key]: parseFloat(e.target.value)})}/>
  </label>;
  async function save() {
    const error = validateRoiPercent(form);
    if (error) { setStatus(error); return; }
    await write('map-mods-roi', roiPercentToFraction(form));
    setStatus('Saved. Used from the next press.');
  }
  async function reset() {
    setForm(DEFAULT_MAP_ROI_PERCENT);
    await write('map-mods-roi', roiPercentToFraction(DEFAULT_MAP_ROI_PERCENT));
    setStatus('Reset to default.');
  }
  return <div className="map-roi">
    <p className="muted">Map mod panel region. Easiest: open a map in game, then press <b>Select on screen</b> and drag a rectangle around the mod list under the minimap. Press Ctrl+Shift+M in game to read it; the result appears on the Uber bar.</p>
    {isTauri() && <div className="actions"><button className="primary" onClick={() => void pickOnScreen()}>Select on screen</button></div>}
    <div className="actions">
      {field('left', 'Left')}{field('top', 'Top')}{field('right', 'Right')}{field('bottom', 'Bottom')}
      <button onClick={() => void save()}>Save</button>
      <button onClick={() => void reset()}>Reset to default</button>
    </div>
    {status && <p className="muted" role="status">{status}</p>}
  </div>;
}

export function RewardPricesPage({bindings, onBindings}: HotkeyProps) {
  const key = bindings.rewards?.key;
  return <div className="feature-tab">
    <section>
      <h2>How it works</h2>
      <p>Open a reward choice in game: an Expedition Remnant (runes, Fluxes, Alloys…), a vendor (Rog, Gwennen, Tujen, Dannig), the Ritual altar or a reward chest. Press the hotkey: Exile Desk reads the item names from the screen (Windows text recognition, no memory reading) and puts a price tag next to each one, with a list sorted by value and the best pick starred.</p>
      <Keys rows={[
        [key ? shortcutLabel(key) : 'Ctrl+Shift+E', 'Read the screen and show prices; again to hide'],
        [bindings['map-mods']?.key ? shortcutLabel(bindings['map-mods'].key) : 'Ctrl+Shift+M', 'Read the map mods under the minimap once you enter a map'],
        ['Ctrl+D', 'Full price check of the item under the cursor'],
      ]}/>
      <p className="muted">Prices come from the market server (poe.ninja snapshots for the league picked in Settings) and are kept for offline use. Items without a market price show “no price”. The tags hide by themselves after 12 seconds.</p>
      {!isTauri() && <div className="actions"><button onClick={() => window.open('?rewards&demo=1', 'exile-rewards', 'popup,width=1400,height=800')}>Preview with an example</button></div>}
    </section>
    <section>
      <h2>Settings</h2>
      <HotkeyField command="rewards" label="Reward prices" bindings={bindings} onChange={onBindings}/>
      <HotkeyField command="map-mods" label="Map mods under the minimap" bindings={bindings} onChange={onBindings}/>
      <MapRoiSettings/>
      <p className="muted">Tip: text recognition works best with the in-game UI scale at 100% or more and the reward window fully visible.</p>
    </section>
  </div>;
}
