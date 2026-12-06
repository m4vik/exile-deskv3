import React, {useEffect, useState} from 'react';
import {
  buildWhisperReplies,
  DEMO_TRADE_WHISPER_LINE,
  parseTradeWhisper,
  type TradeWhisper,
} from '../shared/tradeWhisper';
import {subscribe} from './native';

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
    <aside className="whisper-tray" aria-label="Входящие торговые шёпоты">
      {whispers.map(whisper => {
        const replies = buildWhisperReplies(whisper);
        return (
          <div className="whisper-card" key={whisper.id} role="status">
            <div className="whisper-head">
              <div>
                <strong className="whisper-player">@From {whisper.player}</strong>
                {whisper.timestamp && <small className="whisper-time">{whisper.timestamp}</small>}
              </div>
              <button
                type="button"
                className="whisper-close"
                aria-label={`Скрыть шёпот от ${whisper.player}`}
                onClick={() => onDismiss(whisper.id)}
              >
                ×
              </button>
            </div>
            <div className="whisper-body">
              <span className="whisper-item">{whisper.item}</span>
              <strong className="whisper-price">{whisper.price}</strong>
            </div>
            {whisper.stashTab && (
              <div className="whisper-stash">
                Вкладка «{whisper.stashTab}»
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
                    title={`Скопировать: ${reply.command}`}
                    onClick={() => void copyCommand(key, reply.command)}
                  >
                    {copiedId === key ? 'Скопировано' : reply.label}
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
