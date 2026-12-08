import {useEffect, useState, type ReactNode} from 'react';
import {BandSettings} from './helperBands';
import {DEFAULT_MAP_ROI_PERCENT, roiFractionToPercent, roiPercentToFraction, validateRoiPercent, type RoiFraction, type RoiPercent} from '../shared/mapRegion';
import {DEFAULT_GUIDE_SETTINGS, saveGuideSettings, useGuideState, type GuideSettings} from './guideStore';
import {HotkeyField, shortcutLabel, type Bindings} from './hotkeys';
import {call, isTauri, read, subscribe, write} from './native';
import {Card, KeyList} from './ui/components';
import './featureTabs.css';

type HotkeyProps = {bindings: Bindings; onBindings: (bindings: Bindings) => void};

/** "Ctrl+Shift+F7" → <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>F7</kbd>. */
function Keys({combo}: {combo: string}) {
  const parts = combo.split('+');
  return <span className="ft-combo">{parts.map((part, i) => <span key={i}>{i > 0 && '+'}<kbd>{part}</kbd></span>)}</span>;
}

function Step({n, title, children, live = false}: {n: number; title: string; children: ReactNode; live?: boolean}) {
  return <li className={'ui-step' + (live ? ' ui-step-live' : '')}><span className="ui-step-num">{n}</span><b>{title}</b><small>{children}</small></li>;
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
    <ol className="ui-steps" aria-label="How it works">
      <Step n={1} title="Narrow the game" live>Press <kbd>F2</kbd> in game</Step>
      <Step n={2} title="Bars fill the sides">Zone, route, timer, gems, rewards</Step>
      <Step n={3} title="Hover for details">Cards for bosses, items, chests</Step>
    </ol>

    <Card title="Keys" help={<p>F2 centres a narrowed game window; Ctrl+F2 pins it to the top so everything goes in the bottom bar. The same key again restores the window.</p>}
      actions={!isTauri() && <button onClick={() => window.open('?band=bottom&role=all', 'exile-band', 'popup,width=1500,height=300')}>Preview the bar</button>}>
      <KeyList rows={[
        [<Keys combo="F2"/>, 'Narrow the game window; again to restore'],
        [<Keys combo="Ctrl+F2"/>, 'Narrow and pin to the top'],
        [<span className="ft-combo"><kbd>Shift</kbd>/<kbd>Ctrl</kbd>+<kbd>↑↓</kbd></span>, 'Nudge the narrowed window'],
        [<Keys combo={toggle ? shortcutLabel(toggle) : 'Ctrl+Shift+F7'}/>, 'Info bars on/off'],
      ]}/>
    </Card>

    <Card title="Settings" help={<><p>Hover a highlighted word (boss, item, chest…) for a short card; hold the picture key and move the mouse for the picture.</p><p>Click a regex chip to paste it into the game's search box.</p></>}>
      <HotkeyField command="help-bars" label="Info bars on/off" bindings={bindings} onChange={onBindings}/>
      <BandSettings/>
      <div className="ft-fields">
        <label>Picture key
          <select value={settings.previewModifier} onChange={e => update({previewModifier: e.target.value as GuideSettings['previewModifier']})}>
            <option value="shift">Shift</option><option value="ctrl">Ctrl</option><option value="alt">Alt (may not register in game)</option>
          </select>
        </label>
        <label>Mouse on the bars
          <select value={settings.barInput} onChange={e => update({barInput: e.target.value as GuideSettings['barInput']})}>
            <option value="interactive">Hover and click (recommended)</option>
            <option value="click-through">Click-through: display only</option>
          </select>
        </label>
      </div>
      <label className="ft-check"><input type="checkbox" checked={settings.showBuildLayer} onChange={e => update({showBuildLayer: e.target.checked})}/> <span>Add the active build's notes (pick it on the Builds tab)</span></label>
    </Card>
  </div>;
}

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
    {isTauri() && <div className="ui-row"><button className="primary" onClick={() => void pickOnScreen()}>Select on screen</button><small>Drag a box around the mod list under the minimap</small></div>}
    <details className="ft-details">
      <summary>Exact region, % of the game window</summary>
      <div className="ft-roi">
        {field('left', 'Left')}{field('top', 'Top')}{field('right', 'Right')}{field('bottom', 'Bottom')}
      </div>
      <div className="ui-row">
        <button onClick={() => void save()}>Save</button>
        <button className="ghost" onClick={() => void reset()}>Reset to default</button>
      </div>
    </details>
    {status && <small role="status">{status}</small>}
  </div>;
}

export function RewardPricesPage({bindings, onBindings}: HotkeyProps) {
  const key = bindings.rewards?.key;
  const mapKey = bindings['map-mods']?.key;
  return <div className="feature-tab">
    <ol className="ui-steps" aria-label="How it works">
      <Step n={1} title="Open a reward" live>Expedition, vendor, Ritual or a chest</Step>
      <Step n={2} title="Press the hotkey"><Keys combo={key ? shortcutLabel(key) : 'Ctrl+Shift+E'}/></Step>
      <Step n={3} title="Read the tags">Best pick is starred; hides after 12 s</Step>
    </ol>

    <Card title="Keys" help={<><p>Exile Desk reads item names from the screen with Windows text recognition — no game memory is read.</p><p>Prices are poe.ninja snapshots for the league picked in Settings, kept for offline use. Items without a market price show “no price”.</p></>}
      actions={!isTauri() && <button onClick={() => window.open('?rewards&demo=1', 'exile-rewards', 'popup,width=1400,height=800')}>Preview with an example</button>}>
      <KeyList rows={[
        [<Keys combo={key ? shortcutLabel(key) : 'Ctrl+Shift+E'}/>, 'Price the rewards on screen; again to hide'],
        [<Keys combo={mapKey ? shortcutLabel(mapKey) : 'Ctrl+Shift+M'}/>, 'Read the map mods under the minimap'],
        [<Keys combo="Ctrl+D"/>, 'Price check the item under the cursor'],
      ]}/>
    </Card>

    <Card title="Hotkeys" help={<p>Text recognition works best with the in-game UI scale at 100% or more and the reward window fully visible.</p>}>
      <HotkeyField command="rewards" label="Reward prices" bindings={bindings} onChange={onBindings}/>
      <HotkeyField command="map-mods" label="Map mods under the minimap" bindings={bindings} onChange={onBindings}/>
    </Card>

    <Card title="Map mod region" sub="Where the map mods are read from">
      <MapRoiSettings/>
    </Card>
  </div>;
}
