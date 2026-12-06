import React, {useEffect, useRef, useState} from 'react';
import type {testStashSearch} from '../shared/searchQuery';
import {CurrencyIcon} from './currencyArt';
import {parseItemPreview} from '../shared/itemPreview';

type SearchResult = ReturnType<typeof testStashSearch>;
type WorkerReply = {result?: SearchResult; error?: string};

export function StashRegexCheck({query}: {query: string}) {
  const [item, setItem] = useState('');
  const [check, setCheck] = useState<{query: string; item: string} & WorkerReply>();
  const [busy, setBusy] = useState(false);
  const running = useRef<() => void>(() => {});
  useEffect(() => () => running.current(), []);
  const result = check?.query === query && check.item === item ? check.result : undefined;
  const error = check?.query === query && check.item === item ? check.error : undefined;
  const preview = item.trim() ? parseItemPreview(item) : null;

  function run() {
    setCheck(undefined);
    let worker: Worker;
    try {worker = new Worker(new URL('./stashRegexWorker.ts', import.meta.url), {type: 'module'});}
    catch {setCheck({query, item, error: 'Не удалось запустить проверку.'}); return;}
    setBusy(true);
    const timer = window.setTimeout(() => finish({error: 'Проверка заняла слишком долго. Сократи шаблон.'}), 1500);
    running.current = () => {window.clearTimeout(timer); worker.terminate();};
    function finish(reply: WorkerReply) {
      running.current();
      setBusy(false);
      setCheck({query, item, ...reply});
    }
    worker.onmessage = (event: MessageEvent<WorkerReply>) => finish(event.data);
    worker.onerror = () => finish({error: 'Проверка не запустилась. Попробуй ещё раз.'});
    worker.postMessage({query, item});
  }

  return <div className="stash-regex-check">
    <label>Текст предмета для проверки<textarea rows={5} value={item} onChange={event => setItem(event.target.value)}
      placeholder="Скопируй описание предмета из игры"/></label>
    <div className="actions">
      <button type="button" className="primary" disabled={busy || !item.trim() || !query.trim()} onClick={run}>Проверить на предмете</button>
      <small>Локальная проверка по вставленным строкам</small>
    </div>
    {error && <p role="alert">{error}</p>}
    {result && <div className="stash-regex-result">
      <div className="stash-regex-item">
        {preview && <CurrencyIcon id={preview.name} fallbackId={preview.base} size={38}/>}
        <div>{preview && <strong>{preview.name}</strong>}
          <div role="status" className={result.matches ? 'delta-pos' : 'delta-neg'}>{result.matches ? 'Предмет подходит' : 'Предмет не проходит фильтр'}</div>
        </div>
      </div>
      <ul>{result.rules.map((rule, index) => <li key={index}>
        <strong className={rule.passed ? 'delta-pos' : 'delta-neg'}>{rule.passed ? 'Пройдено' : 'Не пройдено'}</strong>
        <code>{rule.excluded ? '!' : ''}{rule.pattern}</code>
        <small>{rule.matchedLine ?? 'Строка не найдена'}</small>
      </li>)}</ul>
    </div>}
  </div>;
}
