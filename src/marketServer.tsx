import React, {useEffect, useState} from 'react';
import {call, isTauri} from './native';
import './marketServer.css';

type ServerState = {enabled: boolean; running: boolean};

/**
 * On/off switch for the bundled market server. When it is off the market page is not mounted at
 * all, so nothing polls 127.0.0.1 and the server does no GGG/poe.ninja traffic.
 * In browser mode the server is started by hand (`npm run market`), so there is no switch.
 */
export function MarketServerGate({children}: {children: (revision: number) => React.ReactNode}) {
  const [state, setState] = useState<ServerState>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!isTauri()) return;
    void call<ServerState>('market_server_state').then(setState).catch(issue => setError(String(issue)));
  }, []);

  async function toggle(enabled: boolean) {
    setBusy(true);
    setError('');
    try {
      setState(await call<ServerState>('set_market_server', {enabled}));
      if (enabled) setRevision(value => value + 1);
    } catch (issue) {
      setError(String(issue));
    } finally {
      setBusy(false);
    }
  }

  if (!isTauri()) return <>{children(revision)}</>;
  if (!state) return error ? <p role="alert">{error}</p> : null;

  if (!state.enabled) {
    return <section className="market-server-off">
      <h2>Market server is off</h2>
      <p>Rates, price history and investments are not updating, and the server uses no CPU or network.
        Turn it on when you need the market. Your choice is kept after restart.</p>
      <button type="button" className="primary" disabled={busy} onClick={() => void toggle(true)}>
        {busy ? 'Starting…' : 'Turn on market server'}
      </button>
      {error && <p role="alert">{error}</p>}
    </section>;
  }

  return <>
    <div className="market-server-bar">
      <span className="market-server-dot" aria-hidden="true"/>
      <span>Market server {state.running ? 'running' : 'enabled'}</span>
      <small>Downloads the GGG archive one file at a time, with pauses and low priority.</small>
      <button type="button" disabled={busy} onClick={() => void toggle(false)}
        title="Stop the local market server so it uses no CPU or network">
        {busy ? 'Stopping…' : 'Turn off server'}
      </button>
    </div>
    {error && <p role="alert">{error}</p>}
    {children(revision)}
  </>;
}
