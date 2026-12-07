import {useEffect, useState} from 'react';
import {DecoderMatchSettings} from './actDecoderSettings';
import {BandSettings} from './helperBands';
import {DEFAULT_GUIDE_SETTINGS, saveGuideSettings, useGuideState, type GuideSettings} from './guideStore';
import {HotkeyField, shortcutLabel, type Bindings} from './hotkeys';
import {call, isTauri} from './native';
import './featureTabs.css';

type HotkeyProps = {bindings: Bindings; onBindings: (bindings: Bindings) => void};

const DECODER_KEY_OPTIONS: {code: number; label: string}[] = [
  ...Array.from({length: 10}, (_, i) => ({code: 0x72 + i, label: `F${i + 3}`})),
  {code: 0x05, label: 'Mouse back (side button 1)'},
  {code: 0x06, label: 'Mouse forward (side button 2)'},
  {code: 0xC0, label: '` (backquote)'},
];
const keyLabel = (code: number) => DECODER_KEY_OPTIONS.find(k => k.code === code)?.label ?? 'F3';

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
          <option value="interactive">Hover and click, never take the keyboard (recommended)</option>
          <option value="click-through">Click-through: display only</option>
        </select>
      </label>
      <label><input type="checkbox" checked={settings.showBuildLayer} onChange={e => update({showBuildLayer: e.target.checked})}/> Mix the active build's notes into the bars (pick the build on the Builds tab)</label>
      <p className="muted">Hover a highlighted word (boss, item, chest…) for a short card; hold the picture key and move the mouse for the picture. Click a regex chip to paste it into the game's search box.</p>
    </section>
  </div>;
}

type DecoderState = {enabled: boolean; key: number; window: boolean};

/** Act-Decoder: key, controls, minimap matching. */
export function ActDecoderPage() {
  const [decoder, setDecoder] = useState<DecoderState | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (isTauri()) void call<DecoderState>('decoder_settings').then(setDecoder).catch(e => setError(String(e)));
  }, []);
  const save = (next: DecoderState) => {
    setError('');
    void call('set_decoder', {enabled: next.enabled, key: next.key}).then(() => setDecoder(next)).catch(e => setError(String(e)));
  };
  const key = keyLabel(decoder?.key ?? 0x72);
  return <div className="feature-tab">
    <section>
      <h2>How it works</h2>
      <p>Shows layout pictures for the zone you are in (from Client.txt), under the minimap. The key only works while PoE 2 is in front; everywhere else it stays a normal key. No game memory is read.</p>
      <Keys rows={[
        [`Hold ${key}`, 'Show while held'],
        [`${key} + 1 / 2`, 'Pick picture 1 or 2 (while holding)'],
        [`${key} + 3`, 'Next pair of pictures'],
        [`${key} + Q`, 'Reset the zone'],
        [`Tap ${key}`, 'Pin the panel / unpin'],
        [`Alt+${key}`, 'Lock: click-through, see-through, follows zone changes'],
        ['Click / right-click', 'Pick / discard a picture (pinned panel)'],
        ['⇋ / ⟳', 'Mirror / rotate a picture (right-click: other direction)'],
        ['Wheel · middle button', 'Zoom · show the legend'],
      ]}/>
      <p className="muted">Identifier pictures show the minimap shape near the entrance; picking one shows its exact layouts. Orange borders mark example layouts only (the zone is random): mirror or rotate them to match. Move the panel by dragging its title, or in HUD edit mode.</p>
    </section>
    <section>
      <h2>Settings</h2>
      {!isTauri() ? <p className="muted">Available in the Windows app.</p> : decoder && <>
        <label><input type="checkbox" checked={decoder.enabled} onChange={e => save({...decoder, enabled: e.target.checked})}/> Act-Decoder on</label>
        <label>Key
          <select value={decoder.key} disabled={!decoder.enabled} onChange={e => save({...decoder, key: Number(e.target.value)})}>
            {DECODER_KEY_OPTIONS.map(k => <option key={k.code} value={k.code}>{k.label}</option>)}
          </select>
        </label>
        {decoder.enabled && !decoder.window && <p role="status">Restart Exile Desk to create the decoder window.</p>}
      </>}
      {error && <p role="alert">{error}</p>}
    </section>
    <section>
      <h2>Auto-match from the minimap</h2>
      <DecoderMatchSettings/>
    </section>
    <p className="muted">Layout pictures: Exile-UI by Lailloken, bundled for offline use. Data for patch 0.5.5.</p>
  </div>;
}

/** Reward prices: OCR of reward and vendor windows with price tags over the game. */
export function RewardPricesPage({bindings, onBindings}: HotkeyProps) {
  const key = bindings.rewards?.key;
  return <div className="feature-tab">
    <section>
      <h2>How it works</h2>
      <p>Open a reward choice in game: an Expedition Remnant (runes, Fluxes, Alloys…), a vendor (Rog, Gwennen, Tujen, Dannig), the Ritual altar or a reward chest. Press the hotkey: Exile Desk reads the item names from the screen (Windows text recognition, no memory reading) and puts a price tag next to each one, with a list sorted by value and the best pick starred.</p>
      <Keys rows={[
        [key ? shortcutLabel(key) : 'Ctrl+Shift+E', 'Read the screen and show prices; again to hide'],
        ['Ctrl+D', 'Full price check of the item under the cursor'],
      ]}/>
      <p className="muted">Prices come from the market server (poe.ninja snapshots for the league picked in Settings) and are kept for offline use. Items without a market price show “no price”. The tags hide by themselves after 12 seconds.</p>
      {!isTauri() && <div className="actions"><button onClick={() => window.open('?rewards&demo=1', 'exile-rewards', 'popup,width=1400,height=800')}>Preview with an example</button></div>}
    </section>
    <section>
      <h2>Settings</h2>
      <HotkeyField command="rewards" label="Reward prices" bindings={bindings} onChange={onBindings}/>
      <p className="muted">Tip: text recognition works best with the in-game UI scale at 100% or more and the reward window fully visible.</p>
    </section>
  </div>;
}
