import {compareLocations, locationTotals} from '../shared/campaignLocationTimes';
import {zoneMatches} from '../shared/campaignZoneMatch';
import {displayZone} from './actOneRoute';
import {clock, type Run} from './native';
import {sameRoute} from './reference';

export function previousLocationRun(run: Run, history: Run[]) {
  return history.find(other => other.finished && other.locationTimes?.length && sameRoute(run.steps, other.steps));
}

export function CampaignLocations({run, previous, elapsed, title = 'Time per location'}: {
  run?: Run;
  previous?: Run;
  elapsed?: number;
  title?: string;
}) {
  const rows = run ? compareLocations(locationTotals(run, elapsed ?? run.elapsed), previous?.locationTimes ?? []) : [];
  return <details className="campaign-location-times">
    <summary>{title}{rows.length > 0 && <small>{rows.length}</small>}</summary>
    {!rows.length ? <small>Times appear after the first zone change in Client.txt.</small> : <>
      <small title="Repeat visits are summed; pauses are excluded">{previous ? 'Compared with your previous run on this route' : 'Comparison appears after your next run'}</small>
      <div className="campaign-location-scroll">
        <table>
          <thead><tr><th>Location</th><th>This run</th><th>Before</th><th>Delta</th></tr></thead>
          <tbody>{rows.map(row => {
            const current = !!run?.running && !!run.locationEntry && zoneMatches(row.zone, run.locationEntry.zone);
            const delta = row.delta === undefined ? undefined : Math.round(row.delta / 1000);
            return <tr key={row.zone}>
              <td>{displayZone(row.zone)}</td>
              <td className="mono">{clock(row.duration)}</td>
              <td className="mono">{row.previous === undefined ? '—' : clock(row.previous)}</td>
              <td className={current || !delta ? '' : delta < 0 ? 'delta-pos' : 'delta-neg'}>{current ? 'Here now' :
                delta === undefined ? '—' : delta === 0 ? 'No change' :
                `${delta < 0 ? '−' : '+'}${clock(Math.abs(delta) * 1000)} ${delta < 0 ? 'faster' : 'slower'}`}</td>
            </tr>;
          })}</tbody>
        </table>
      </div>
    </>}
  </details>;
}
