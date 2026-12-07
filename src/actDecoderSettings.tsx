import {useEffect, useRef, useState} from 'react';
import type {LibraryEntry} from '../shared/decoderMatch';
import {DECODER_KEYS} from './actDecoderKeys';
import './actDecoderSettings.css';
import {call, isTauri, read, write} from './native';

type Rect = {x: number; y: number; w: number; h: number};
const RECT_KEY = 'decoder-minimap-rect';

/**
 * Builds tab → Act-Decoder: minimap matching on/off, where the minimap is (drawn on a screenshot of
 * the game), and the learned captures. Capture happens only when the user asks here or opens the decoder.
 */
export function DecoderMatchSettings() {
  const [auto, setAuto] = useState(true);
  const [learned, setLearned] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const [shot, setShot] = useState<{url: string; width: number; height: number} | null>(null);
  const [drag, setDrag] = useState<{x0: number; y0: number; x1: number; y1: number} | null>(null);
  const [message, setMessage] = useState('');
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void read<boolean>(DECODER_KEYS.autoMatch, true).then(setAuto).catch(() => {});
    void read<LibraryEntry[]>(DECODER_KEYS.library, []).then(l => setLearned(l.length)).catch(() => {});
    void read<Rect | null>(RECT_KEY, null).then(setRect).catch(() => {});
  }, []);

  async function capture() {
    setMessage('');
    try {
      const buffer = await call<ArrayBuffer>('decoder_capture_game');
      const view = new DataView(buffer);
      const width = view.getUint32(0, true), height = view.getUint32(4, true);
      const canvas = document.createElement('canvas');
      canvas.width = width; canvas.height = height;
      canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(buffer, 8, width * height * 4), width, height), 0, 0);
      setShot({url: canvas.toDataURL('image/jpeg', 0.85), width, height});
    } catch (error) {
      setMessage(String(error));
    }
  }

  const point = (e: React.MouseEvent) => {
    const b = box.current!.getBoundingClientRect();
    return {x: Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)), y: Math.min(1, Math.max(0, (e.clientY - b.top) / b.height))};
  };

  async function save(next: Rect | null) {
    setRect(next);
    await write(RECT_KEY, next);
    setMessage(next ? 'Minimap area saved.' : 'Back to the default top-right minimap.');
  }

  const shown = drag ? {x: Math.min(drag.x0, drag.x1), y: Math.min(drag.y0, drag.y1), w: Math.abs(drag.x1 - drag.x0), h: Math.abs(drag.y1 - drag.y0)} : rect;
  return <div className="decoder-match">
    <label><input type="checkbox" checked={auto} onChange={e => {setAuto(e.target.checked); void write(DECODER_KEYS.autoMatch, e.target.checked);}}/>
      {' '}Auto-match from the minimap: when the panel opens, read the minimap once and rank the pictures</label>
    <p className="muted">Matching reads screen pixels only, once per key press. Against the drawn pictures it is a hint; every layout you pick teaches it your real minimap, which matches much better. Learned captures: {learned}.</p>
    {isTauri() && <div className="actions">
      <button onClick={() => void capture()}>Calibrate minimap area…</button>
      {rect && <button onClick={() => void save(null)}>Use default area</button>}
      <button disabled={!learned} onClick={() => void write(DECODER_KEYS.library, []).then(() => setLearned(0))}>Clear learned layouts</button>
    </div>}
    {shot && <>
      <p className="muted">Drag a box around the minimap, then Save. (Open the game first so the screenshot shows it.)</p>
      <div ref={box} className="decoder-shot" style={{aspectRatio: `${shot.width} / ${shot.height}`}}
        onMouseDown={e => {const p = point(e); setDrag({x0: p.x, y0: p.y, x1: p.x, y1: p.y});}}
        onMouseMove={e => {if (drag && e.buttons) {const p = point(e); setDrag({...drag, x1: p.x, y1: p.y});}}}
        onMouseUp={() => {if (shown && shown.w > 0.01 && shown.h > 0.01) setRect(shown); setDrag(null);}}>
        <img src={shot.url} alt="Game screenshot" draggable={false}/>
        {shown && <span className="decoder-rect" style={{left: `${shown.x * 100}%`, top: `${shown.y * 100}%`, width: `${shown.w * 100}%`, height: `${shown.h * 100}%`}}/>}
      </div>
      <div className="actions">
        <button className="primary" disabled={!rect} onClick={() => void save(rect).then(() => setShot(null))}>Save area</button>
        <button onClick={() => {setShot(null); void read<Rect | null>(RECT_KEY, null).then(setRect);}}>Cancel</button>
      </div>
    </>}
    {message && <p role="status">{message}</p>}
  </div>;
}
