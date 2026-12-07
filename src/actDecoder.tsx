import {useCallback, useEffect, useLayoutEffect, useRef, useState} from 'react';
import {
  decide, edgeMapFromRgba, libraryCandidates, packEdges, prepare, rank, remember,
  type EdgeMap, type LibraryEntry, type Prepared, type Ranked,
} from '../shared/decoderMatch';
import {decoderFor} from '../shared/guide/resolve';
import {
  EMPTY_CHOICE, back, discard, flip, nextSet, orientationCss, pick, rotate, setOrientation, viewOf,
  type DecoderNode, type ZoneChoice,
} from '../shared/guide/decoderState';
import {displayZone} from './actOneRoute';
import {useGuideData} from './guideStore';
import {HintText} from './hintText';
import {call, isTauri, read, startWindowDrag, subscribe, write, type Snapshot} from './native';
import './actDecoder.css';

type Mode = {visible: boolean; pinned: boolean; locked: boolean; held: boolean};
type Ui = {zoom: number; opacity: number};
import {DECODER_KEYS} from './actDecoderKeys';
const DEFAULT_UI: Ui = {zoom: 1, opacity: 0.75};
const BASE = 170;

/** Picks, discards and turns per zone for this session, like Exile-UI (not saved to disk). */
const choices = new Map<string, ZoneChoice>();
/** Reference pictures turned into edge maps once per window. */
const references = new Map<string, Promise<Prepared | null>>();

function loadReference(url: string): Promise<Prepared | null> {
  let pending = references.get(url);
  if (!pending) {
    pending = new Promise(resolve => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 128;
        const context = canvas.getContext('2d', {willReadFrequently: true});
        if (!context) return resolve(null);
        context.drawImage(img, 0, 0, 128, 128);
        resolve(prepare(edgeMapFromRgba(context.getImageData(0, 0, 128, 128).data, 128, 128)));
      };
      img.onerror = () => resolve(null);
      img.src = url;
    });
    references.set(url, pending);
  }
  return pending;
}

async function captureMinimap(): Promise<EdgeMap | null> {
  if (!isTauri()) return null;
  const buffer = await call<ArrayBuffer>('decoder_capture_minimap', {size: 96});
  const view = new DataView(buffer);
  const width = view.getUint32(0, true), height = view.getUint32(4, true);
  return edgeMapFromRgba(new Uint8Array(buffer, 8), width, height, {maskCentre: 0.1});
}

/**
 * Act-Decoder panel (`?decoder`), modelled on Exile-UI. Hold the key to see it (1/2 pick, 3 next pair,
 * Q reset while held), tap to pin, Alt+key to lock (click-through, see-through). On a pinned or held
 * panel: click = pick, right-click = discard, ⇋ flip (right-click: vertical), ⟳ rotate (right-click: back),
 * wheel = zoom, hold the middle button for the legend.
 */
export function ActDecoder() {
  const data = useGuideData();
  const previewZone = isTauri() ? null : new URLSearchParams(location.search).get('zone');
  const [zone, setZone] = useState(previewZone ?? '');
  const [edit, setEdit] = useState(false);
  const [mode, setMode] = useState<Mode>({visible: !isTauri(), pinned: !isTauri(), locked: false, held: false});
  const [ui, setUi] = useState<Ui>(DEFAULT_UI);
  const [legend, setLegend] = useState(false);
  const [scores, setScores] = useState<{key: string; ranked: Ranked[]; source: 'library' | 'pictures'} | null>(null);
  const [, bump] = useState(0);
  const lastCapture = useRef<{key: string; edges: EdgeMap} | null>(null);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    const load = () => call<Snapshot>('status').then(s => {
      if (!live) return;
      if (s.zone && !previewZone) setZone(s.zone);
      setEdit(s.edit);
    }).catch(() => {});
    const subs = [subscribe('changed', () => void load()), subscribe<Mode>('decoder-mode', next => setMode(next))];
    void Promise.all(subs).then(load);
    void read<Partial<Ui>>(DECODER_KEYS.ui, {}).then(saved => {if (live) setUi({...DEFAULT_UI, ...saved});}).catch(() => {});
    return () => {live = false; subs.forEach(s => void s.then(stop => stop()));};
  }, [previewZone]);

  useEffect(() => {
    if (isTauri()) void call('decoder_edit', {edit}).catch(() => {});
  }, [edit]);

  const entry = decoderFor(data?.decoder, zone);
  const key = entry.key ?? zone;
  const choice = choices.get(key) ?? EMPTY_CHOICE;
  const view = viewOf(entry, choice);

  const update = useCallback((next: ZoneChoice, picked?: DecoderNode) => {
    choices.set(key, next);
    bump(n => n + 1);
    // Learn: the minimap capture of this visit now has a confirmed picture.
    const capture = lastCapture.current;
    if (picked && capture && capture.key === key && isTauri()) {
      void read<LibraryEntry[]>(DECODER_KEYS.library, []).then(library =>
        write(DECODER_KEYS.library, remember(library, {zone: key, id: picked.id, edges: packEdges(capture.edges), at: Date.now()}))).catch(() => {});
    }
  }, [key]);

  const pickNode = useCallback((target: number | string) => {
    const current = choices.get(key) ?? EMPTY_CHOICE;
    const level = viewOf(entry, current).level;
    const node = typeof target === 'string' ? level.find(n => n.id === target) : level[target <= 2 ? target - 1 : target - 2];
    const next = pick(entry, current, target);
    if (next !== current) update(next, node);
  }, [entry, key, update]);

  // Minimap matching: once per show, never in the background.
  const runMatch = useCallback(async () => {
    const auto = await read<boolean>(DECODER_KEYS.autoMatch, true).catch(() => true);
    if (!auto || entry.mode !== 'layouts') return;
    const current = choices.get(key) ?? EMPTY_CHOICE;
    const level = viewOf(entry, current).level;
    if (!level.length) return;
    const capture = await captureMinimap().catch(() => null);
    if (!capture) return;
    lastCapture.current = {key, edges: capture};
    const library = await read<LibraryEntry[]>(DECODER_KEYS.library, []).catch(() => []);
    const learned = rank(capture, libraryCandidates(library, key, level.map(n => n.id)));
    let ranked = learned, source: 'library' | 'pictures' = 'library';
    let winner = decide(learned, 0.6, 0.08);
    if (!winner) {
      const refs = (await Promise.all(level.map(async n => n.image ? {id: n.id, prepared: await loadReference(n.image)} : null)))
        .filter((r): r is {id: string; prepared: Prepared} => !!r?.prepared);
      ranked = rank(capture, refs);
      source = 'pictures';
      winner = decide(ranked);
    }
    setScores({key, ranked, source});
    let next = choices.get(key) ?? EMPTY_CHOICE;
    // Turn the best picture to match the minimap unless the player already turned it.
    if (ranked[0] && !next.orient[ranked[0].id]) next = setOrientation(next, ranked[0].id, ranked[0].orientation);
    if (winner) next = pick(entry, next, winner.id);
    choices.set(key, next);
    bump(n => n + 1);
  }, [entry, key]);

  useEffect(() => {
    const sub = subscribe<string>('decoder-action', action => {
      const current = choices.get(key) ?? EMPTY_CHOICE;
      if (action === 'show') void runMatch();
      else if (action === 'next-set') update(nextSet(entry, current));
      else if (action === 'reset') {choices.delete(key); setScores(null); bump(n => n + 1);}
      else if (action.startsWith('pick:')) pickNode(Number(action.slice(5)));
    });
    return () => {void sub.then(stop => stop());};
  }, [entry, key, pickNode, runMatch, update]);

  // The window hugs the panel so no invisible area covers the game.
  useLayoutEffect(() => {
    const node = root.current;
    if (!node || !isTauri()) return;
    let frame = 0;
    const fit = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const box = node.getBoundingClientRect();
        void call('decoder_fit', {width: Math.ceil(box.width), height: Math.ceil(box.height)}).catch(() => {});
      });
    };
    const observer = new ResizeObserver(fit);
    observer.observe(node);
    return () => {observer.disconnect(); cancelAnimationFrame(frame);};
  }, []);

  function setZoom(delta: number) {
    setUi(prev => {
      const next = {...prev, zoom: Math.round(Math.min(2.6, Math.max(0.5, prev.zoom + delta)) * 10) / 10};
      void write(DECODER_KEYS.ui, next).catch(() => {});
      return next;
    });
  }

  const score = (id: string) => scores?.key === key ? scores.ranked.find(r => r.id === id) : undefined;
  const best = scores?.key === key ? scores.ranked[0]?.id : undefined;
  const size = Math.round(BASE * ui.zoom);
  const exact = entry.variantKind === 'decoder';
  const interactive = !mode.locked || edit;

  function figure(node: DecoderNode, index?: number, large?: boolean) {
    const s = score(node.id);
    const orientation = choice.orient[node.id];
    return <figure key={node.id} className={`ad-fig ad-${node.kind}${node.id === best ? ' ad-best' : ''}`} style={{width: large ? Math.round(size * 1.6) : size}}
      onClick={() => !large && pickNode(node.id)}
      onContextMenu={e => {e.preventDefault(); if (!large) update(discard(choice, node.id));}}
      title={large ? node.label : `${node.label} · click: pick · right-click: discard`}>
      <div className="ad-img" style={{height: large ? Math.round(size * 1.6) : size}}>
        {node.image && <img src={node.image} alt={node.label} decoding="async" draggable={false} style={{transform: orientationCss(orientation)}}
          onError={e => {(e.currentTarget as HTMLImageElement).style.visibility = 'hidden';}}/>}
        {index !== undefined && <span className="ad-key">{index}</span>}
        {s && <span className={'ad-score' + (s.score >= 0.55 ? ' ad-score-good' : '')} title={`Minimap match (${scores?.source})`}>{Math.round(s.score * 100)}%</span>}
      </div>
      <figcaption>
        <span>{node.label}</span>
        {interactive && <span className="ad-tools" onClick={e => e.stopPropagation()}>
          <button type="button" title="Mirror (right-click: vertical)" onClick={() => update(flip(choice, node.id, 'h'))}
            onContextMenu={e => {e.preventDefault(); e.stopPropagation(); update(flip(choice, node.id, 'v'));}}>⇋</button>
          <button type="button" title="Rotate 90° (right-click: back)" onClick={() => update(rotate(choice, node.id, 1))}
            onContextMenu={e => {e.preventDefault(); e.stopPropagation(); update(rotate(choice, node.id, -1));}}>⟳</button>
        </span>}
      </figcaption>
    </figure>;
  }

  const help = mode.locked ? 'Locked · Alt+key unlocks'
    : mode.held ? '1 / 2: pick · 3: next pair · Q: reset'
      : 'Hold key: 1/2 pick, 3 next, Q reset · tap: pin · Alt+key: lock · wheel: zoom';

  return <div ref={root} className={'ad' + (edit ? ' ad-edit' : '') + (mode.locked ? ' ad-locked' : '')}
    style={mode.locked ? {opacity: ui.opacity} : undefined}
    onWheel={e => {if (interactive) setZoom(e.deltaY < 0 ? 0.1 : -0.1);}}
    onMouseDown={e => {if (e.button === 1) {e.preventDefault(); setLegend(true);}}}
    onMouseUp={e => {if (e.button === 1) setLegend(false);}}
    onMouseLeave={() => setLegend(false)}>
    <header onMouseDown={e => {
      if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return;
      startWindowDrag();
      if (isTauri()) window.addEventListener('mouseup', () => void call('decoder_save_position').catch(() => {}), {once: true});
    }}>
      <span className="ad-zone" title="Drag to move">{zone ? displayZone(zone) : 'Waiting for Client.txt'}</span>
      {view.trail.length > 0 && <span className="ad-trail">
        {view.trail.map(node => <span key={node.id}>› {node.id.replace(/_/g, '.')}</span>)}
      </span>}
      <span className="ad-actions">
        {view.trail.length > 0 && <button type="button" title="Back one step" onClick={() => update(back(choice))}>←</button>}
        {entry.mode === 'layouts' && <button type="button" title="Reset this zone (Q)" onClick={() => {choices.delete(key); setScores(null); bump(n => n + 1);}}>↺</button>}
        {mode.locked && <span className="ad-lock" title="Locked">🔒</span>}
      </span>
    </header>

    {legend ? <img className="ad-legend" src="/act-decoder/explanation.jpg" alt="Legend" style={{width: size * 2}}/>
      : entry.mode === 'layouts' && (view.final || view.shown.length) ? <>
        <div className="ad-images">
          {view.final ? figure(view.final, undefined, true) : view.shown.map((node, i) => figure(node, i + 1))}
        </div>
        {!view.final && view.level.length > 2 && <p className="ad-more">3: {view.level.length - 2} more {exact ? 'identifier' : 'example'}{view.level.length - 2 > 1 ? 's' : ''}</p>}
        <p className={exact ? 'ad-hint' : 'ad-examples'}>{view.final ? 'Your layout. Q or ↺ to start over.'
          : exact ? 'Pick the shape your minimap shows near the entrance.'
            : 'Example layouts, not exact: mirror or rotate to match your minimap.'}</p>
        {entry.rule && <p className="ad-rule"><HintText text={entry.rule}/></p>}
      </> : entry.mode === 'rule' && entry.rule ? <p className="ad-rule"><HintText text={entry.rule}/></p>
        : <p className="ad-none">No layout notes for this zone. Most of PoE 2 is generated each time: follow the route tips in the bar.</p>}
    <footer>{edit ? 'Drag the title to move · leave edit mode to save' : help}</footer>
  </div>;
}
