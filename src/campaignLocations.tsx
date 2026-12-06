import {compareLocations, locationTotals} from '../shared/campaignLocationTimes';
import {zoneMatches} from '../shared/campaignZoneMatch';
import {displayZone} from './actOneRoute';
import {clock, type Run} from './native';
import {sameRoute} from './reference';

export function previousLocationRun(run: Run, history: Run[]) {
  return history.find(other => other.finished && other.locationTimes?.length && sameRoute(run.steps, other.steps));
}

export function CampaignLocations({run, previous, elapsed, title = 'Время по локациям'}: {
  run?: Run;
  previous?: Run;
  elapsed?: number;
  title?: string;
}) {
  const rows = run ? compareLocations(locationTotals(run, elapsed ?? run.elapsed), previous?.locationTimes ?? []) : [];
  return <details className="campaign-location-times">
    <summary>{title}{rows.length > 0 && <small>{rows.length}</small>}</summary>
    {!rows.length ? <p>Время появится, когда трекер получит локацию из Client.txt. Старые забеги могут содержать только сплиты.</p> : <>
      <p>{previous ? 'Сравнение с предыдущим завершённым забегом на этом маршруте.' : 'Сравнение появится после следующего забега на этом маршруте.'} Повторные визиты суммируются. Паузы исключены.</p>
      <div className="campaign-location-scroll">
        <table>
          <thead><tr><th>Локация</th><th>В этом забеге</th><th>Раньше</th><th>Разница</th></tr></thead>
          <tbody>{rows.map(row => {
            const current = !!run?.running && !!run.locationEntry && zoneMatches(row.zone, run.locationEntry.zone);
            const delta = row.delta === undefined ? undefined : Math.round(row.delta / 1000);
            return <tr key={row.zone}>
              <td>{displayZone(row.zone)}</td>
              <td className="mono">{clock(row.duration)}</td>
              <td className="mono">{row.previous === undefined ? '—' : clock(row.previous)}</td>
              <td className={current || !delta ? '' : delta < 0 ? 'delta-pos' : 'delta-neg'}>{current ? 'В локации' :
                delta === undefined ? '—' : delta === 0 ? 'Без изменений' :
                `${delta < 0 ? '−' : '+'}${clock(Math.abs(delta) * 1000)} ${delta < 0 ? 'быстрее' : 'медленнее'}`}</td>
            </tr>;
          })}</tbody>
        </table>
      </div>
    </>}
  </details>;
}
