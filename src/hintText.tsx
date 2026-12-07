import React, {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {parseHintText, slugLabel} from '../shared/guide/tokens';
import type {EntityCatalog, GuideEntity} from '../shared/guide/schema';
import type {PreviewModifier} from './guideStore';
import './hintText.css';

const KIND_LABEL: Record<string, string> = {item: 'Item', obj: 'Object', boss: 'Boss', npc: 'NPC', area: 'Area', gem: 'Gem', reward: 'Reward'};

/** Hint text with highlighted entities. Tooltips come from one shared `HintTooltipLayer`, not per word. */
export function HintText({text, className}: {text: string; className?: string}) {
  const segments = parseHintText(text);
  return <span className={className}>{segments.map((segment, i) => segment.type === 'text'
    ? <React.Fragment key={i}>{withTags(segment.text)}</React.Fragment>
    : <span key={i} className={'ht-entity ht-' + segment.kind} data-entity={segment.id} tabIndex={-1}>{segment.text}</span>)}
  </span>;
}

/** Route steps carry reward tags in braces: "Kill Beira {+10% Cold Res}". */
function withTags(text: string): React.ReactNode {
  if (!text.includes('{')) return text;
  return text.split(/({[^{}]+})/).map((part, i) => part.startsWith('{') && part.endsWith('}')
    ? <span key={i} className="ht-tag">{part.slice(1, -1)}</span>
    : part);
}

function held(event: MouseEvent | KeyboardEvent, modifier: PreviewModifier) {
  return modifier === 'shift' ? event.shiftKey : modifier === 'ctrl' ? event.ctrlKey : event.altKey;
}

function fallbackEntity(id: string): GuideEntity {
  const [kind, slug = ''] = id.split(':');
  return {id, kind, name: slugLabel(slug), summary: 'No notes for this yet.', verified: false};
}

type Open = {entity: GuideEntity; anchor: DOMRect; preview: boolean};

/**
 * Tooltips for every `HintText` inside `children`. Hover a highlighted word for the short card; hold the
 * preview modifier for the picture. Uses one delegated listener, so a bar full of hints costs nothing at rest.
 *
 * Bars never take keyboard focus (the game keeps WASD), so key events do not reach them. The modifier is
 * read from mouse events instead: Shift and Ctrl arrive reliably with every mouse move; Alt may not.
 */
export function HintTooltipLayer({entities, modifier, children}: {entities: EntityCatalog; modifier: PreviewModifier; children: React.ReactNode}) {
  const root = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const current = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const node = root.current;
    if (!node) return;
    let frame = 0;
    const update = (event: MouseEvent) => {
      const target = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-entity]') ?? null;
      const preview = held(event, modifier);
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!target) {
          current.current = null;
          setOpen(prev => prev ? null : prev);
          return;
        }
        const id = target.dataset.entity!;
        current.current = target;
        setOpen(prev => prev && prev.entity.id === id && prev.preview === preview
          ? prev
          : {entity: entities[id] ?? fallbackEntity(id), anchor: target.getBoundingClientRect(), preview});
      });
    };
    const leave = () => {cancelAnimationFrame(frame); current.current = null; setOpen(null);};
    // When the window does have focus (browser preview, main window) a key press alone switches the card.
    const key = (event: KeyboardEvent) => {
      if (!current.current) return;
      const preview = held(event, modifier);
      setOpen(prev => prev && prev.preview !== preview ? {...prev, preview} : prev);
    };
    node.addEventListener('mousemove', update, {passive: true});
    node.addEventListener('mouseleave', leave);
    window.addEventListener('keydown', key);
    window.addEventListener('keyup', key);
    return () => {
      cancelAnimationFrame(frame);
      node.removeEventListener('mousemove', update);
      node.removeEventListener('mouseleave', leave);
      window.removeEventListener('keydown', key);
      window.removeEventListener('keyup', key);
    };
  }, [entities, modifier]);

  return <div ref={root} className="ht-layer">
    {children}
    {open && <EntityCard open={open} modifier={modifier}/>}
  </div>;
}

function EntityCard({open, modifier}: {open: Open; modifier: PreviewModifier}) {
  const card = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{left: number; top: number} | null>(null);
  const {entity, anchor, preview} = open;
  const image = preview ? entity.image || entity.mapImage : null;
  const where = Array.isArray(entity.where) ? entity.where.join(' · ') : entity.where;

  // Keep the card inside the window: bars are short and wide, so it goes beside the word when it cannot fit above or below.
  useLayoutEffect(() => {
    const box = card.current?.getBoundingClientRect();
    if (!box) return;
    const vw = window.innerWidth, vh = window.innerHeight, gap = 6;
    let top = anchor.bottom + gap;
    let left = anchor.left;
    if (top + box.height > vh - 4) top = anchor.top - box.height - gap;
    if (top < 4) {
      top = Math.max(4, Math.min(vh - box.height - 4, anchor.top + anchor.height / 2 - box.height / 2));
      left = anchor.right + gap + box.width <= vw - 4 ? anchor.right + gap : anchor.left - box.width - gap;
    }
    left = Math.max(4, Math.min(vw - box.width - 4, left));
    setPlace(prev => prev && prev.left === left && prev.top === top ? prev : {left, top});
  }, [anchor, preview, entity.id, image]);

  const modLabel = modifier === 'ctrl' ? 'Ctrl' : modifier === 'alt' ? 'Alt' : 'Shift';
  return <div ref={card} role="tooltip" className={'ht-card' + (preview ? ' ht-card-preview' : '')}
    style={place ? {left: place.left, top: place.top} : {left: -9999, top: 0}}>
    <header>
      <b>{entity.name}</b>
      <small>{KIND_LABEL[entity.kind] ?? entity.kind}{entity.verified === false ? ' · unverified' : ''}</small>
    </header>
    {preview
      ? image
        ? <img src={image} alt={entity.name} loading="lazy" decoding="async" onError={e => {(e.currentTarget as HTMLImageElement).style.display = 'none';}}/>
        : <p className="ht-noimg">No picture yet.</p>
      : null}
    <p>{entity.summary}</p>
    {where && <p><span className="ht-k">Where</span>{where}</p>}
    {entity.gives && <p><span className="ht-k">Gives</span>{entity.gives}</p>}
    {!preview && (entity.image || entity.mapImage) && <small className="ht-tip">Hold {modLabel} and move the mouse for a picture</small>}
  </div>;
}
