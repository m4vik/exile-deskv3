import {useEffect, useRef, type PointerEvent, type RefObject} from 'react';
import {call, isTauri, read, write} from './native';

type Offset = [number, number];

/**
 * A Vaal Street window (panel or ideas) sized to its content and dragged by its header. The position
 * is saved relative to the exchange window under `key`, so it follows the exchange when the
 * inventory opens or closes.
 */
export function useVaalWindow(ref: RefObject<HTMLElement | null>, key: string) {
  const offset = useRef<Offset | null>(null);
  const drag = useRef<{x: number; y: number; frame: number} | null>(null);

  useEffect(() => {
    if (!isTauri()) return;
    const element = ref.current;
    if (!element) return;
    let live = true;
    let frame = 0;
    const report = () => {
      const box = element.getBoundingClientRect();
      void call('vaal_street_fit', {width: Math.ceil(box.width), height: Math.ceil(box.height), offset: offset.current}).catch(() => {});
    };
    // Zooming resizes the card on every step; report once per frame instead of once per change.
    const fit = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(report);
    };
    void read<Offset | null>(key, null).then(saved => {
      if (!live) return;
      offset.current = Array.isArray(saved) && saved.length === 2 ? saved : null;
      fit();
    }).catch(fit);
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    return () => {live = false; observer.disconnect(); cancelAnimationFrame(frame);};
  }, [ref, key]);

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (!isTauri() || event.button !== 0 || (event.target as HTMLElement).closest('button, input')) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {x: event.screenX, y: event.screenY, frame: 0};
    void call('vaal_street_drag', {phase: 'start', dx: 0, dy: 0}).catch(() => {});
  };
  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    const current = drag.current;
    if (!current || current.frame) return;
    const dx = event.screenX - current.x;
    const dy = event.screenY - current.y;
    current.frame = requestAnimationFrame(() => {
      current.frame = 0;
      void call('vaal_street_drag', {phase: 'move', dx, dy}).catch(() => {});
    });
  };
  const onPointerUp = (event: PointerEvent<HTMLElement>) => {
    const current = drag.current;
    if (!current) return;
    if (current.frame) cancelAnimationFrame(current.frame);
    drag.current = null;
    event.currentTarget.releasePointerCapture(event.pointerId);
    const dx = event.screenX - current.x;
    const dy = event.screenY - current.y;
    void call('vaal_street_drag', {phase: 'move', dx, dy})
      .then(() => call<Offset | null>('vaal_street_drag', {phase: 'end', dx, dy}))
      .then(next => {
        if (!next) return;
        offset.current = next;
        void write(key, next).catch(() => {});
      })
      .catch(() => {});
  };
  return {onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp};
}
