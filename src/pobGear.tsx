import {CurrencyIcon} from './currencyArt';
import {parseItemPreview} from '../shared/itemPreview';
import React, {useEffect, useState} from 'react';
import {compareWeaponDps} from '../shared/pobBuild';
import {read, write} from './native';
import {readPobGear, SAMPLE_POB_DEMO_XML, type PobGear} from './pob';
import {ItemComparison} from './itemComparison';
import {PobStats} from './pobStats';

const fmt = (n: number) => n.toLocaleString('ru', {maximumFractionDigits: 2});

export function PobGearPanel({candidate}: {candidate: string}) {
  const [input, setInput] = useState('');
  const [gear, setGear] = useState<PobGear | null>(null);
  const [setId, setSetId] = useState('');
  const [slotName, setSlotName] = useState('');
  const [weaponOverride, setWeaponOverride] = useState<1 | 2>();
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copyStatus, setCopyStatus] = useState('');

  function show(data: PobGear | null) {
    setGear(data);
    setSetId(data?.active ?? '');
    setSlotName('');
    setWeaponOverride(undefined);
  }

  useEffect(() => {
    let live = true;
    void read<PobGear | null>('pob-gear', null).then(
      data => {
        if (live) {
          show(data);
          setReady(true);
        }
      },
      e => {
        if (live) setError(String(e));
      },
    );
    return () => {
      live = false;
    };
  }, []);

  async function load(rawText: string) {
    setBusy(true);
    setError('');
    try {
      const data = await readPobGear(rawText);
      await write('pob-gear', data);
      show(data);
      setInput('');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const set = gear?.sets.find(s => s.id === setId) ?? gear?.sets[0];
  const weaponSet = weaponOverride ?? set?.weaponSet ?? 1;
  const slots = set?.slots.filter(slot => !/^Weapon [12](?: |$)/.test(slot.name) ||
    (weaponSet === 2) === /^Weapon [12] Swap(?: |$)/.test(slot.name)) ?? [];
  const slot = slots.find(s => s.name === slotName) ?? slots[0];
  const weaponDps = slot && candidate.trim() ? compareWeaponDps(slot.text, candidate) : null;

  return (
    <>
      <section>
        <h2>Экипировка из PoB2</h2>
        <label>
          Код экспорта или XML
          <textarea rows={3} value={input} onChange={e => setInput(e.target.value)} />
        </label>
        <div className="actions">
          <button className="primary" disabled={!ready || busy || !input.trim()} onClick={() => void load(input)}>
            Импортировать экипировку
          </button>
          <button type="button" disabled={!ready || busy} onClick={() => void load(SAMPLE_POB_DEMO_XML)}>
            Загрузить пример PoB2
          </button>
          <label className="file">
            Импорт из файла
            <input type="file" accept=".xml,.txt,.pob" disabled={!ready || busy} onChange={async event => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (!file) return;
              try {await load(await file.text());}
              catch (e) {setError(e instanceof Error ? e.message : String(e));}
            }} />
          </label>
        </div>
        {error && <p role="alert">{error}</p>}
        {gear && set && (
          <>
            <p>{gear.title}</p>
            <div className="fields">
              <label>
                Набор экипировки
                <select
                  value={set.id}
                  onChange={e => {
                    setSetId(e.target.value);
                    setSlotName('');
                    setWeaponOverride(undefined);
                  }}
                >
                  {gear.sets.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.title}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Набор оружия
                <select value={weaponSet} onChange={e => setWeaponOverride(e.target.value === '2' ? 2 : 1)}>
                  <option value={1}>I</option>
                  <option value={2}>II</option>
                </select>
              </label>
              <label>
                Слот PoB2
                <select disabled={!slot} value={slot?.name ?? ''} onChange={e => setSlotName(e.target.value)}>
                  {!slot && <option value="">Нет экипированных предметов</option>}
                  {slots.map(s => (
                    <option key={s.name}>{s.name}</option>
                  ))}
                </select>
              </label>
            </div>
            {slot && (() => {
              const item = parseItemPreview(slot.text);
              return item && <div className="instil-summary">
                <CurrencyIcon id={item.name} fallbackId={item.base} size={48}/>
                <div><strong>{item.name}</strong><br/><small>{item.base || item.itemClass}</small></div>
              </div>;
            })()}
            {slot && <details>
              <summary>Текст предмета из PoB2</summary>
              <pre>{slot.text}</pre>
            </details>}
            {slot && !candidate.trim() && (
              <p>Вставь найденный предмет выше, чтобы сравнить его со снаряжением выбранного слота.</p>
            )}
          </>
        )}
      </section>

      {weaponDps && (
        <section>
          <h2>DPS по строкам урона оружия</h2>
          <p>Экипированное · {fmt(weaponDps.before)} DPS<br />
            Кандидат · {fmt(weaponDps.after)} DPS<br />
            Разница · {weaponDps.delta > 0 ? '+' : ''}{fmt(weaponDps.delta)} DPS
          </p>
        </section>
      )}

      {slot && candidate.trim() && (
        <ItemComparison baseline={slot.text} candidate={candidate} title={'Сравнение со слотом ' + slot.name} />
      )}
      {gear && candidate.trim() && <div className="actions">
        <button type="button" onClick={async () => {
          try {
            await navigator.clipboard.writeText(candidate);
            setCopyStatus('Предмет скопирован. Вставь его в PoB2 на вкладке Items.');
          } catch {
            setCopyStatus('Скопируй исходный текст предмета из поля выше.');
          }
        }}>Скопировать предмет для PoB2</button>
        {copyStatus && <span role="status">{copyStatus}</span>}
      </div>}
      <PobStats key={gear?.sourceXml} baseXml={gear?.sourceXml} />
    </>
  );
}
