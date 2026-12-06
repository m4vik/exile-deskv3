import React, {useState} from 'react';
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
    <summary>Котировки Market Ratio</summary>
    {isTauri() && <div className="market-ratio-ocr">
      <label>Снимок Market Ratio
        <input type="file" accept="image/png,image/jpeg,image/bmp" disabled={pending}
          onChange={event => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file) void recognize(file);
          }}/>
      </label>
      <textarea aria-label="Распознанный текст Market Ratio" value={ocr} onChange={event => setOcr(event.target.value)}
        placeholder="Выдели подсказку в игре (Win + Shift + S), затем вставь снимок сюда (Ctrl + V)."
        onPaste={event => {
          const file = [...event.clipboardData.files].find(item => item.type.startsWith('image/'));
          if (file) {event.preventDefault(); void recognize(file);}
        }}/>
      {pending && <small role="status">Распознаю снимок…</small>}
      {message && <small role="alert">{message}</small>}
    </div>}
    <small>Проверь стороны и вставь строки в формате «валюта : предметы остаток». Например, «30 : 2 10» означает 30 валюты за 2 предмета, доступно 10 предметов.</small>
    <div className="fields">
      <label>Купить в игре ({buyCurrency})
        <textarea value={book.buy} onChange={event => setBook({...book,buy:event.target.value})}/>
        {buy && <small>{buy.filled}/{quantity} шт. · {buy.total.toLocaleString('ru', {maximumFractionDigits:4})} {buyCurrency}</small>}
      </label>
      <label>Продать в игре ({sellCurrency})
        <textarea value={book.sell} onChange={event => setBook({...book,sell:event.target.value})}/>
        {sell && <small>{sell.filled}/{quantity} шт. · {sell.total.toLocaleString('ru', {maximumFractionDigits:4})} {sellCurrency}</small>}
      </label>
    </div>
    {(book.buy.trim() && !buy || book.sell.trim() && !sell) && <small role="status">Проверь формат строк и количество партии.</small>}
    {buy && buy.filled < quantity && <small role="status">По этим заявкам не хватает объёма для закупки всей партии.</small>}
    <button type="button" disabled={!buy || buy.filled < quantity || !sell} onClick={() => {
      if (buy && sell) onApply(buy.price, sell.price, sell.filled);
    }}>Подставить цены и спрос</button>
  </details>;
}
