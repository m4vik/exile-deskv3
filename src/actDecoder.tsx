import {useEffect, useRef, useState} from 'react';
import {decoderFor, stepDecoder, type DecoderCursor} from '../shared/guide/resolve';
import {displayZone} from './actOneRoute';
import {useGuideData} from './guideStore';
import {HintText} from './hintText';
import {call, isTauri, startWindowDrag, subscribe, type Snapshot} from './native';
import './actDecoder.css';

type Action = 'show' | 'next' | 'prev' | 'layout';
const START: DecoderCursor = {variant: 0, layout: 0};

/**
 * Act-Decoder panel (`?decoder`). Click-through over the game, driven by one key while PoE 2 is in front:
 * key = show/hide, Alt+key = next identifier (minimap shape near the entrance) or example,
 * Alt+Shift+key = previous, Ctrl+key = next exact layout for the identifier. Zone comes from Client.txt.
 * In HUD edit mode it takes the mouse so it can be dragged; leaving edit mode saves the spot.
 */
export function ActDecoder() {
  const data = useGuideData();
  const previewZone = isTauri() ? null : new URLSearchParams(location.search).get('zone');
  const [zone, setZone] = useState(previewZone ?? '');
  const [edit, setEdit] = useState(false);
  const [cursor, setCursor] = useState<DecoderCursor>(START);
  // Picks are remembered per zone for the session: back in a hub zone, the same layout shows.
  const picked = useRef(new Map<string, DecoderCursor>());

  useEffect(() => {
    let live = true;
    const load = () => call<Snapshot>('status').then(s => {
      if (!live) return;
      if (s.zone && !previewZone) setZone(s.zone);
      setEdit(s.edit);
    }).catch(() => {});
    const sub = subscribe('changed', () => void load());
    void sub.then(load);
    return () => {live = false; void sub.then(stop => stop());};
  }, [previewZone]);

  useEffect(() => {
    if (isTauri()) void call('decoder_edit', {edit}).catch(() => {});
  }, [edit]);

  const entry = decoderFor(data?.decoder, zone);
  const variants = entry.variants ?? [];
  const key = entry.key ?? zone;

  useEffect(() => {setCursor(picked.current.get(key) ?? START);}, [key]);

  useEffect(() => {
    const sub = subscribe<Action>('decoder-action', action => {
      if (action === 'show') return;
      setCursor(prev => {
        const next = stepDecoder(entry, prev, action);
        picked.current.set(key, next);
        return next;
      });
    });
    return () => {void sub.then(stop => stop());};
  }, [key, entry]);

  const current = variants[Math.min(cursor.variant, Math.max(0, variants.length - 1))];
  const layouts = current?.layouts ?? [];
  const layout = layouts[Math.min(cursor.layout, Math.max(0, layouts.length - 1))];
  const exact = entry.variantKind === 'decoder';
  const help = edit ? 'Drag to move · leave edit mode to save'
    : variants.length > 1 ? `Alt+key: next ${exact ? 'identifier' : 'example'} · Alt+Shift+key: back${layouts.length > 1 ? ' · Ctrl+key: next layout' : ''}`
      : 'Press the key again to hide';

  return <div className={'ad' + (edit ? ' ad-edit' : '')} onMouseDown={e => {if (edit && e.button === 0) startWindowDrag();}}>
    <header>
      <span className="ad-zone">{zone ? displayZone(zone) : 'Waiting for Client.txt'}</span>
      {variants.length > 1 && <span className="ad-count">{exact ? 'ID ' : 'Ex '}{cursor.variant + 1}/{variants.length}{layouts.length > 1 ? ` · L ${cursor.layout + 1}/${layouts.length}` : ''}</span>}
    </header>
    {entry.mode === 'layouts' && current ? <>
      <div className={'ad-images' + (layout ? ' ad-pair' : '')}>
        {current.image && <figure><img src={current.image} alt={current.label} decoding="async"
          onError={e => {(e.currentTarget as HTMLImageElement).style.visibility = 'hidden';}}/>{layout && <figcaption>{exact ? 'Near the entrance' : current.label}</figcaption>}</figure>}
        {layout && <figure><img src={layout.image} alt={`Layout ${layout.id}`} decoding="async"
          onError={e => {(e.currentTarget as HTMLImageElement).style.visibility = 'hidden';}}/><figcaption>Layout {layout.id.replace(/_/g, '.')}</figcaption></figure>}
      </div>
      <p className={exact ? '' : 'ad-examples'}>{exact ? current.hint : 'Example layout, not exact: mirror or rotate it to match your minimap.'}</p>
      {entry.rule && <p className="ad-rule"><HintText text={entry.rule}/></p>}
    </> : entry.mode === 'rule' && entry.rule ? <p className="ad-rule"><HintText text={entry.rule}/></p>
      : <p className="ad-none">No layout notes for this zone. Most of PoE 2 is generated each time: follow the route tips in the bar.</p>}
    <footer>{help}</footer>
  </div>;
}
