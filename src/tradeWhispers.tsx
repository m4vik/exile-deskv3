import React, {useEffect, useState} from 'react';
import {
  buildWhisperReplies,
  DEMO_TRADE_WHISPER_LINE,
  parseTradeWhisper,
  type TradeWhisper,
} from '../shared/tradeWhisper';
import {subscribe} from './native';
import {ItemIcon} from './ui/components';

/** "5 divine" → 5 and the Divine icon; other text is kept as is. */
function whisperPrice(price: string) {
  const match = price.trim().match(/^([\d.,]+)\s+(.+)$/);
  return match ? <>{match[1]} <ItemIcon id={match[2]} size={16} link={false}/></> : price;
}

const MAX_WHISPERS = 4;

export function useTradeWhispers() {
  const [whispers, setWhispers] = useState<TradeWhisper[]>([]);

  function pushLine(line: string) {
    const parsed = parseTradeWhisper(line);
    if (!parsed) return;
    setWhispers(prev => {
      if (prev.some(item => item.id === parsed.id)) return prev;
      return [parsed, ...prev].slice(0, MAX_WHISPERS);
    });
  }

  useEffect(() => {
    const sub = subscribe<string>('trade-whisper', line => {
      if (typeof line === 'string') pushLine(line);
    });
    return () => {
      void sub.then(stop => stop());
    };
  }, []);

  function dismiss(id: string) {
    setWhispers(prev => prev.filter(item => item.id !== id));
  }

  function simulateDemo() {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const ss = String(now.getSeconds()).padStart(2, '0');
    const line = DEMO_TRADE_WHISPER_LINE.replace('14:22:18', `${hh}:${mm}:${ss}`);
    pushLine(line);
  }

  return {whispers, dismiss, simulateDemo};
}

export function TradeWhisperTray({
  whispers,
  onDismiss,
}: {
  whispers: TradeWhisper[];
  onDismiss: (id: string) => void;
}) {
  const [copiedId, setCopiedId] = useState<string>('');

  if (whispers.length === 0) return null;

  async function copyCommand(key: string, command: string) {
    try {
      await navigator.clipboard.writeText(command);
      setCopiedId(key);
      window.setTimeout(() => setCopiedId(prev => (prev === key ? '' : prev)), 1500);
    } catch {
      setCopiedId(key);
    }
  }

  return (
    <aside className="whisper-tray" aria-label="Incoming trade whispers">
      {whispers.map(whisper => {
        const replies = buildWhisperReplies(whisper);
        return (
          <div className="whisper-card" key={whisper.id} role="status">
            <div className="whisper-head">
              <div>
                <strong className="whisper-player">{whisper.player}</strong>
                {whisper.timestamp && <small className="whisper-time">{whisper.timestamp}</small>}
              </div>
              <button
                type="button"
                className="whisper-close"
                aria-label={`Dismiss whisper from ${whisper.player}`}
                onClick={() => onDismiss(whisper.id)}
              >
                ×
              </button>
            </div>
            <div className="whisper-body">
              <span className="whisper-item"><ItemIcon id={whisper.item.split(',')[0].trim()} size={22} label={whisper.item}/></span>
              <strong className="whisper-price">{whisperPrice(whisper.price)}</strong>
            </div>
            {whisper.stashTab && (
              <div className="whisper-stash">
                Tab "{whisper.stashTab}"
                {typeof whisper.left === 'number' && typeof whisper.top === 'number'
                  ? ` · X:${whisper.left} Y:${whisper.top}`
                  : ''}
              </div>
            )}
            <div className="whisper-actions">
              {replies.map(reply => {
                const key = `${whisper.id}_${reply.id}`;
                return (
                  <button
                    key={reply.id}
                    type="button"
                    className={copiedId === key ? 'primary' : ''}
                    title={`Copy: ${reply.command}`}
                    onClick={() => void copyCommand(key, reply.command)}
                  >
                    {copiedId === key ? 'Copied' : reply.label}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </aside>
  );
}
