import React, {useState} from 'react';
import {Help} from './ui/components';
import {invoke} from '@tauri-apps/api/core';
import {marketQuoteForQuantity} from '../shared/marketQuotes';
import {isTauri} from './native';

type Props = {
  quantity: number;
  buyCurrency: string;
  sellCurrency: string;
  onApply: (buy: number, sell: number, demand: number) => void;
};

export function MarketQuoteImport({quantity, buyCurrency, sellCurrency, onApply}: Props) {
  const [book, setBook] = useState({buy:'',sell:''});
  const [ocr, setOcr] = useState('');
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const buy = marketQuoteForQuantity(book.buy, quantity, 'buy');
  const sell = marketQuoteForQuantity(book.sell, quantity, 'sell');

  async function recognize(file: File) {
    if (pending) return;
    setMessage('');
    setOcr('');
    setPending(true);
    try { setOcr(await invoke<string>('read_market_screenshot', await file.arrayBuffer())); }
    catch (error) { setMessage(String(error)); }
    finally { setPending(false); }
  }

  return <details className="flip-advanced-details">
    <summary>Market Ratio quotes</summary>
    {isTauri() && <div className="market-ratio-ocr">
      <label>Market Ratio screenshot
        <input type="file" accept="image/png,image/jpeg,image/bmp" disabled={pending}
          onChange={event => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file) void recognize(file);
          }}/>
      </label>
      <textarea aria-label="Recognised Market Ratio text" value={ocr} onChange={event => setOcr(event.target.value)}
        placeholder="Snip the in-game tooltip (Win + Shift + S), then paste the screenshot here (Ctrl + V)."
        onPaste={event => {
          const file = [...event.clipboardData.files].find(item => item.type.startsWith('image/'));
          if (file) {event.preventDefault(); void recognize(file);}
        }}/>
      {pending && <small role="status">Reading screenshot…</small>}
      {message && <small role="alert">{message}</small>}
    </div>}
    <small className="ui-row" style={{gap: 6}}>Paste lines as "currency : items remaining"<Help><p>For example, "30 : 2 10" means 30 currency for 2 items, with 10 items available. Check which side is which before pasting.</p></Help></small>
    <div className="fields">
      <label>Buy in game ({buyCurrency})
        <textarea value={book.buy} onChange={event => setBook({...book,buy:event.target.value})}/>
        {buy && <small>{buy.filled}/{quantity} · {buy.total.toLocaleString('en-US', {maximumFractionDigits:4})} {buyCurrency}</small>}
      </label>
      <label>Sell in game ({sellCurrency})
        <textarea value={book.sell} onChange={event => setBook({...book,sell:event.target.value})}/>
        {sell && <small>{sell.filled}/{quantity} · {sell.total.toLocaleString('en-US', {maximumFractionDigits:4})} {sellCurrency}</small>}
      </label>
    </div>
    {(book.buy.trim() && !buy || book.sell.trim() && !sell) && <small role="status">Check the line format and batch quantity.</small>}
    {buy && buy.filled < quantity && <small role="status">These orders don't have enough volume to buy the whole batch.</small>}
    <button type="button" disabled={!buy || buy.filled < quantity || !sell} onClick={() => {
      if (buy && sell) onApply(buy.price, sell.price, sell.filled);
    }}>Apply prices and demand</button>
  </details>;
}
