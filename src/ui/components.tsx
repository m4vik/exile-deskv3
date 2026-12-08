import React, {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {poe2dbUrl, type ItemInfo} from '../../shared/itemInfo';
import {ArtImage, CurrencyIcon, currencyName, hasItemArt, itemKind, useCurrencyCatalog} from '../currencyArt';
import {call, read} from '../native';
import './ui.css';

/* ---- Links ----------------------------------------------------------------------------------- */

/** Opens a page of a known site (poe2db, poe.ninja, Trade…) in the user's browser. */
export function openLink(url: string): void {
  void call('open_link', {url}).catch(() => {});
}

/* ---- Item cards from poe2db (through the local market server, cached there for 30 days) ------- */

const infoCache = new Map<string, Promise<ItemInfo | null>>();
let hostPromise: Promise<{host: string; token: string}> | null = null;

function marketConnection() {
  hostPromise ??= read<{host: string; token: string}>('connection', {host: 'http://127.0.0.1:4178', token: ''})
    .catch(() => ({host: 'http://127.0.0.1:4178', token: ''}));
  return hostPromise;
}

export function loadItemInfo(name: string): Promise<ItemInfo | null> {
  const key = name.trim().toLowerCase();
  if (!key) return Promise.resolve(null);
  let pending = infoCache.get(key);
  if (!pending) {
    pending = marketConnection().then(async ({host, token}) => {
      const response = await fetch(host + '/v1/item-info?' + new URLSearchParams({name}), {
        headers: token ? {Authorization: 'Bearer ' + token} : {}, signal: AbortSignal.timeout(16000),
      });
      return response.ok ? await response.json() as ItemInfo : null;
    }).catch(() => null);
    // A failed lookup (server off) is retried next time instead of being remembered.
    void pending.then(info => {if (!info) infoCache.delete(key);});
    infoCache.set(key, pending);
  }
  return pending;
}

export function useItemInfo(name: string | null): ItemInfo | null | undefined {
  const [info, setInfo] = useState<ItemInfo | null | undefined>(undefined);
  useEffect(() => {
    if (!name) {setInfo(undefined); return;}
    let live = true;
    setInfo(undefined);
    void loadItemInfo(name).then(value => {if (live) setInfo(value);});
    return () => {live = false;};
  }, [name]);
  return info;
}

const isUnique = (info: ItemInfo | null | undefined, name: string) =>
  !!info?.found && info.title.length > name.length && info.title.toLowerCase().startsWith(name.toLowerCase());

/* ---- ItemIcon -------------------------------------------------------------------------------- */

export type ItemIconProps = {
  /** Catalog id ("Currency/CurrencyModValues"), metadata id, or the item name ("Kaom's Heart"). */
  id: string;
  size?: number;
  /** Show the name next to the icon. Default: icon only, the name is in the hover card. */
  label?: boolean | string;
  /** Stack size or amount, drawn on the icon corner (or after the label). */
  count?: number | string;
  /** Click opens the poe2db page. Turn off when the icon sits inside another button. */
  link?: boolean;
  /** Extra line in the hover card (price, why it is listed…). */
  note?: string;
  className?: string;
};

/**
 * An item shown as its game icon. Hovering shows its name and, from poe2db, its mods or description
 * (uniques get their full card); clicking opens the poe2db page. Needs `<ItemTooltips/>` in the window.
 */
export function ItemIcon({id, size = 24, label = false, count, link = true, note, className = ''}: ItemIconProps) {
  useCurrencyCatalog();
  const name = currencyName(id);
  const local = hasItemArt(id);
  // Uniques are not in the local catalog: their picture comes from the poe2db card.
  const info = useItemInfo(local === false ? name : null);
  const kind = itemKind(id);
  const unique = isUnique(info, name);
  const text = typeof label === 'string' ? label : name;
  const classes = ['item-icon', unique ? 'is-unique' : '', kind === 'gem' ? 'is-gem' : '', label ? 'has-label' : '', className].filter(Boolean).join(' ');
  const icon = local === false && info?.image
    ? <ArtImage src={info.image} size={size}/>
    : <CurrencyIcon id={id} size={size}/>;
  const props = {
    className: classes, 'data-item': name, 'data-item-note': note, 'aria-label': text,
  };
  const body = <>{icon}{label ? <span>{text}</span> : null}{count !== undefined && count !== '' ? <i>{label ? '×' : ''}{count}</i> : null}</>;
  if (!link) return <span {...props} role="img">{body}</span>;
  return <span {...props} role="link" tabIndex={0} data-link=""
    onClick={event => {event.stopPropagation(); openLink(poe2dbUrl(name));}}
    onKeyDown={event => {if (event.key === 'Enter') {event.preventDefault(); openLink(poe2dbUrl(name));}}}>{body}</span>;
}

/* ---- Hover cards ----------------------------------------------------------------------------- */

type Tip = {name: string; note?: string; link: boolean; anchor: DOMRect};

function ItemCard({tip}: {tip: Tip}) {
  const info = useItemInfo(tip.name);
  const card = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{left: number; top: number} | null>(null);
  useLayoutEffect(() => {
    const box = card.current?.getBoundingClientRect();
    if (!box) return;
    const gap = 8;
    let left = tip.anchor.right + gap;
    if (left + box.width > window.innerWidth - 6) left = tip.anchor.left - box.width - gap;
    if (left < 6) left = Math.max(6, Math.min(window.innerWidth - box.width - 6, tip.anchor.left));
    let top = tip.anchor.top;
    if (top + box.height > window.innerHeight - 6) top = Math.max(6, window.innerHeight - box.height - 6);
    setPlace({left, top});
  }, [tip, info]);
  const kind = itemKind(tip.name);
  const unique = isUnique(info, tip.name);
  const base = unique && info ? info.title.slice(tip.name.length).trim() : '';
  return <div ref={card} className={'item-tip' + (unique ? ' is-unique' : kind === 'gem' ? ' is-gem' : '')} role="tooltip"
    style={place ? {left: place.left, top: place.top} : {left: -9999, top: 0}}>
    <header>
      {info?.image ? <img src={info.image} alt=""/> : <CurrencyIcon id={tip.name} size={40}/>}
      <div><b>{tip.name}</b><small>{base || (unique ? 'Unique' : kind === 'gem' ? 'Gem' : kind === 'currency' ? 'Currency' : kind === 'map' ? 'Map' : 'Item')}</small></div>
    </header>
    {info === undefined && <div className="item-tip-loading">Loading from poe2db…</div>}
    {info && info.lines.length > 0 && <ul>{info.lines.map((line, i) => <li key={i}>{line}</li>)}</ul>}
    {info?.flavour && <blockquote>{info.flavour}</blockquote>}
    {tip.note && <div className="item-tip-loading">{tip.note}</div>}
    <footer><span>{info === null ? 'No card (market server off)' : 'poe2db.tw'}</span>{tip.link && <b>Click to open ↗</b>}</footer>
  </div>;
}

/**
 * One hover-card layer per window for every `ItemIcon` in it (a delegated listener, so a list of
 * 200 icons costs nothing at rest). Cards open after a short pause, like in game.
 */
export function ItemTooltips() {
  const [tip, setTip] = useState<Tip | null>(null);
  useEffect(() => {
    let timer = 0;
    let current: Element | null = null;
    const show = (target: HTMLElement) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setTip({
        name: target.dataset.item!, note: target.dataset.itemNote, link: target.hasAttribute('data-link'),
        anchor: target.getBoundingClientRect(),
      }), 180);
    };
    const over = (event: Event) => {
      const target = (event.target as HTMLElement | null)?.closest?.<HTMLElement>('[data-item]') ?? null;
      if (target === current) return;
      current = target;
      window.clearTimeout(timer);
      if (target) show(target); else setTip(null);
    };
    const hide = () => {current = null; window.clearTimeout(timer); setTip(null);};
    document.addEventListener('mouseover', over, {passive: true});
    document.addEventListener('focusin', over);
    document.addEventListener('focusout', hide);
    window.addEventListener('scroll', hide, {passive: true, capture: true});
    window.addEventListener('blur', hide);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('mouseover', over);
      document.removeEventListener('focusin', over);
      document.removeEventListener('focusout', hide);
      window.removeEventListener('scroll', hide, {capture: true});
      window.removeEventListener('blur', hide);
    };
  }, []);
  return tip ? createPortal(<ItemCard tip={tip}/>, document.body) : null;
}

/* ---- Help, empty state, keys ----------------------------------------------------------------- */

/** "?" that shows a longer explanation on hover or focus, so the page itself stays short. */
export function Help({children, label = 'More about this'}: {children: React.ReactNode; label?: string}) {
  const button = useRef<HTMLButtonElement>(null);
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const open = () => setAnchor(button.current?.getBoundingClientRect() ?? null);
  const close = () => setAnchor(null);
  const left = anchor ? Math.max(6, Math.min(window.innerWidth - 346, anchor.left - 8)) : 0;
  const below = anchor ? anchor.bottom + 6 : 0;
  return <>
    <button ref={button} type="button" className="ui-help" aria-label={label}
      onMouseEnter={open} onMouseLeave={close} onFocus={open} onBlur={close}>?</button>
    {anchor && createPortal(<div className="ui-help-card" role="tooltip" style={{left, top: below}}>{children}</div>, document.body)}
  </>;
}

/** A short empty state: what is missing and the one thing to do about it. */
export function EmptyState({icon, title, children, action}: {icon?: string; title: string; children?: React.ReactNode; action?: React.ReactNode}) {
  return <div className="ui-empty">
    {icon && <CurrencyIcon id={icon} size={36}/>}
    <b>{title}</b>
    {children && <small>{children}</small>}
    {action}
  </div>;
}

/** Key reference: rows of key → what it does. */
export function KeyList({rows}: {rows: [React.ReactNode, React.ReactNode][]}) {
  return <dl className="ui-keys">{rows.map(([key, what], i) => <div key={i}><dt>{key}</dt><dd>{what}</dd></div>)}</dl>;
}

/** Card with a title row (title, optional subtitle and help, actions on the right). */
export function Card({title, sub, help, actions, children, className = ''}: {
  title?: React.ReactNode; sub?: React.ReactNode; help?: React.ReactNode; actions?: React.ReactNode;
  children?: React.ReactNode; className?: string;
}) {
  return <section className={('ui-card ' + className).trim()}>
    {(title || actions) && <div className="ui-card-head">
      <div>
        {title && <h2 className="ui-row" style={{gap: 8}}>{title}{help && <Help>{help}</Help>}</h2>}
        {sub && <span className="ui-card-sub">{sub}</span>}
      </div>
      {actions && <div className="ui-row">{actions}</div>}
    </div>}
    {children}
  </section>;
}
