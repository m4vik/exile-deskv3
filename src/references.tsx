import React, {useEffect, useState} from 'react';
import {
  ENDGAME_REGEX_PRESETS,
  OFFICIAL_LINKS,
  PERMANENT_BONUSES,
  POE2_CLASSES,
  type PermanentBonus,
} from '../shared/poe2Reference';
import {read, write} from './native';

type HideoutEntry = {id: string; name: string; base: string; notes: string; content: string; addedAt: number};
type PersonalLink = {id: string; title: string; url: string; note: string};

const BONUS_KEY = 'campaign-permanent-bonuses';
const HIDEOUT_KEY = 'hideout-library';
const LINKS_KEY = 'personal-links';

const BONUS_CATEGORIES: Array<{id: 'all' | PermanentBonus['category']; label: string}> = [
  {id: 'all', label: 'Все награды'},
  {id: 'spirit', label: 'Spirit (+100)'},
  {id: 'resist', label: 'Сопротивления'},
  {id: 'points', label: 'Очки специализации'},
  {id: 'life_attr', label: 'Здоровье и зелья'},
  {id: 'rune_well', label: 'Руны и Well of Souls'},
];

export function ReferencesPage() {
  const [classId, setClassId] = useState(POE2_CLASSES[0].id);
  const [checkedBonuses, setCheckedBonuses] = useState<string[]>([]);
  const [bonusFilter, setBonusFilter] = useState<'all' | PermanentBonus['category']>('all');
  const [regexGroup, setRegexGroup] = useState<'all' | 'Waystones' | 'Tablets' | 'Relics'>('all');
  const [hideouts, setHideouts] = useState<HideoutEntry[]>([]);
  const [hideoutName, setHideoutName] = useState('');
  const [hideoutBase, setHideoutBase] = useState('');
  const [hideoutNotes, setHideoutNotes] = useState('');
  const [links, setLinks] = useState<PersonalLink[]>([]);
  const [linkTitle, setLinkTitle] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkNote, setLinkNote] = useState('');
  const [status, setStatus] = useState('');

  useEffect(() => {
    let live = true;
    void Promise.all([
      read<string[]>(BONUS_KEY, []),
      read<HideoutEntry[]>(HIDEOUT_KEY, []),
      read<PersonalLink[]>(LINKS_KEY, []),
    ]).then(([bonuses, ho, savedLinks]) => {
      if (!live) return;
      setCheckedBonuses(bonuses);
      setHideouts(ho);
      setLinks(savedLinks);
    });
    return () => {
      live = false;
    };
  }, []);

  const selectedClass = POE2_CLASSES.find(c => c.id === classId) ?? POE2_CLASSES[0];
  const visibleBonuses =
    bonusFilter === 'all' ? PERMANENT_BONUSES : PERMANENT_BONUSES.filter(b => b.category === bonusFilter);
  const completedCount = checkedBonuses.filter(id => PERMANENT_BONUSES.some(b => b.id === id)).length;

  function toggleBonus(id: string) {
    const next = checkedBonuses.includes(id)
      ? checkedBonuses.filter(item => item !== id)
      : [...checkedBonuses, id];
    setCheckedBonuses(next);
    void write(BONUS_KEY, next);
  }

  function resetBonuses() {
    setCheckedBonuses([]);
    void write(BONUS_KEY, []);
    setStatus('Отметки постоянных бонусов сброшены для нового персонажа.');
  }

  async function copyRegex(query: string, name: string) {
    try {
      await navigator.clipboard.writeText(query);
      setStatus(`Строка «${name}» скопирована в буфер обмена.`);
    } catch {
      setStatus('Не удалось получить доступ к буферу обмена.');
    }
  }

  async function saveRegexToPresets(name: string, query: string) {
    const current = await read<Record<string, string>>('presets', {});
    await write('presets', {...current, [name]: query});
    setStatus(`Пресет «${name}» добавлен в Библиотеку и HUD.`);
  }

  function importHideoutFile(file: File) {
    void file.text().then(async content => {
      const entry: HideoutEntry = {
        id: crypto.randomUUID(),
        name: hideoutName.trim() || file.name.replace(/\.hideout$/i, ''),
        base: hideoutBase.trim() || 'Файл .hideout',
        notes: hideoutNotes.trim(),
        content,
        addedAt: Date.now(),
      };
      const next = [entry, ...hideouts];
      await write(HIDEOUT_KEY, next);
      setHideouts(next);
      setHideoutName('');
      setHideoutBase('');
      setHideoutNotes('');
      setStatus(`Убежище «${entry.name}» сохранено в локальной библиотеке.`);
    });
  }

  function downloadHideout(entry: HideoutEntry) {
    const blob = URL.createObjectURL(new Blob([entry.content], {type: 'text/plain;charset=utf-8'}));
    const a = document.createElement('a');
    a.href = blob;
    a.download = `${entry.name.replace(/[<>:"/\\|?*]/g, '_')}.hideout`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(blob), 30000);
  }

  function addPersonalLink(e: React.FormEvent) {
    e.preventDefault();
    try {
      const parsed = new URL(linkUrl.trim());
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        throw Error('Поддерживаются только ссылки http/https.');
      }
      const next: PersonalLink[] = [
        {id: crypto.randomUUID(), title: linkTitle.trim(), url: parsed.toString(), note: linkNote.trim()},
        ...links,
      ];
      setLinks(next);
      void write(LINKS_KEY, next);
      setLinkTitle('');
      setLinkUrl('');
      setLinkNote('');
      setStatus('Ссылка сохранена.');
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Проверь формат URL.');
    }
  }

  const visibleRegex =
    regexGroup === 'all'
      ? ENDGAME_REGEX_PRESETS
      : ENDGAME_REGEX_PRESETS.filter(p => p.group === regexGroup);

  return (
    <>
      {status && <p role="status">{status}</p>}

      <section>
        <div className="sectionhead">
          <h2>Классы и восхождения PoE 2</h2>
          <small>
            {selectedClass.attributes} · {selectedClass.startingWeapon}
          </small>
        </div>
        <div className="segmented">
          {POE2_CLASSES.map(cls => (
            <button
              key={cls.id}
              type="button"
              className={cls.id === selectedClass.id ? 'seg on' : 'seg'}
              onClick={() => setClassId(cls.id)}
            >
              {cls.name}
            </button>
          ))}
        </div>
        <div className="ascendancy-grid">
          {selectedClass.ascendancies.map(asc => (
            <article key={asc.name}>
              <h3>{asc.name}</h3>
              <small>{asc.focus}</small>
              <p>{asc.levelingNote}</p>
            </article>
          ))}
        </div>
      </section>

      <section>
        <div className="sectionhead">
          <h2>Постоянные бонусы кампании, Руны и Well of Souls</h2>
          <small>
            Собрано {completedCount} / {PERMANENT_BONUSES.length}
          </small>
        </div>
        <div className="actions">
          <div className="segmented">
            {BONUS_CATEGORIES.map(cat => (
              <button
                key={cat.id}
                type="button"
                className={bonusFilter === cat.id ? 'seg on' : 'seg'}
                onClick={() => setBonusFilter(cat.id)}
              >
                {cat.label}
              </button>
            ))}
          </div>
          <button type="button" onClick={resetBonuses}>
            Сбросить для нового забега
          </button>
        </div>

        <div className="bonus-list">
          {visibleBonuses.map(bonus => {
            const done = checkedBonuses.includes(bonus.id);
            return (
              <div className="checkrow" key={bonus.id}>
                <label>
                  <input type="checkbox" checked={done} onChange={() => toggleBonus(bonus.id)} />
                  <span>
                    <strong>{bonus.reward}</strong>
                    <br />
                    <small>
                      {bonus.act} · {bonus.zone} · {bonus.bossOrNpc}
                    </small>
                  </span>
                </label>
              </div>
            );
          })}
        </div>
      </section>

      <section>
        <div className="sectionhead">
          <h2>Пресеты поиска: Waystones, Tablets и Relics</h2>
          <div className="segmented">
            {(['all', 'Waystones', 'Tablets', 'Relics'] as const).map(grp => (
              <button
                key={grp}
                type="button"
                className={regexGroup === grp ? 'seg on' : 'seg'}
                onClick={() => setRegexGroup(grp)}
              >
                {grp === 'all' ? 'Все' : grp}
              </button>
            ))}
          </div>
        </div>
        {visibleRegex.map(preset => (
          <div className="preset-row" key={preset.id}>
            <div>
              <strong>{preset.name}</strong>
              <p>{preset.description}</p>
              <code>{preset.query}</code>
            </div>
            <div className="actions">
              <button type="button" onClick={() => void copyRegex(preset.query, preset.name)}>
                Копировать
              </button>
              <button type="button" onClick={() => void saveRegexToPresets(preset.name, preset.query)}>
                В HUD-пресеты
              </button>
            </div>
          </div>
        ))}
      </section>

      <div className="marketgrid">
        <section>
          <h2>Локальная библиотека убежищ (.hideout)</h2>
          <p>Храни собственные файлы убежищ локально с заметками о базе и раскладке NPC/сундука.</p>
          <div className="fields">
            <label>
              Название убежища
              <input value={hideoutName} onChange={e => setHideoutName(e.target.value)} placeholder="Моё быстрое убежище" />
            </label>
            <label>
              База убежища
              <input value={hideoutBase} onChange={e => setHideoutBase(e.target.value)} placeholder="Dreadnought / Canal / Limestone" />
            </label>
          </div>
          <label>
            Заметка
            <input value={hideoutNotes} onChange={e => setHideoutNotes(e.target.value)} placeholder="Компактный сундук рядом с картой" />
          </label>
          <div className="actions">
            <label className="file">
              Импорт файла .hideout
              <input
                type="file"
                accept=".hideout,text/plain"
                onChange={e => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) importHideoutFile(file);
                }}
              />
            </label>
          </div>
          {hideouts.length === 0 ? (
            <p>Пока нет сохранённых файлов убежищ.</p>
          ) : (
            hideouts.map(h => (
              <div className="checkrow" key={h.id}>
                <p>
                  <strong>{h.name}</strong> · {h.base}
                  {h.notes ? ` · ${h.notes}` : ''}
                  <br />
                  <small>{(h.content.length / 1024).toFixed(1)} КБ · {new Date(h.addedAt).toLocaleDateString('ru')}</small>
                </p>
                <div className="actions">
                  <button type="button" onClick={() => downloadHideout(h)}>
                    Скачать
                  </button>
                  <button
                    type="button"
                    aria-label={`Удалить убежище ${h.name}`}
                    onClick={() => {
                      const next = hideouts.filter(item => item.id !== h.id);
                      setHideouts(next);
                      void write(HIDEOUT_KEY, next);
                    }}
                  >
                    ×
                  </button>
                </div>
              </div>
            ))
          )}
        </section>

        <section>
          <h2>Планирование Атласа и личные ссылки</h2>
          <div className="link-list">
            {OFFICIAL_LINKS.map(item => (
              <div className="checkrow" key={item.url}>
                <p>
                  <strong>{item.title}</strong>
                  <br />
                  <small>{item.note}</small>
                </p>
                <a className="link-btn" href={item.url} target="_blank" rel="noopener noreferrer">
                  Открыть ↗
                </a>
              </div>
            ))}
          </div>

          <h3>Мои гайды и закладки</h3>
          <form onSubmit={addPersonalLink}>
            <div className="fields">
              <label>
                Название
                <input value={linkTitle} onChange={e => setLinkTitle(e.target.value)} placeholder="Мой гайд на лигу" />
              </label>
              <label>
                URL
                <input type="url" value={linkUrl} onChange={e => setLinkUrl(e.target.value)} placeholder="https://..." />
              </label>
            </div>
            <label>
              Комментарий
              <input value={linkNote} onChange={e => setLinkNote(e.target.value)} placeholder="Таймкод / заметка" />
            </label>
            <button disabled={!linkTitle.trim() || !linkUrl.trim()}>Добавить ссылку</button>
          </form>

          {links.map(l => (
            <div className="checkrow" key={l.id}>
              <p>
                <strong>{l.title}</strong>
                {l.note ? ` · ${l.note}` : ''}
              </p>
              <div className="actions">
                <a className="link-btn" href={l.url} target="_blank" rel="noopener noreferrer">
                  Открыть ↗
                </a>
                <button
                  type="button"
                  aria-label={`Удалить ссылку ${l.title}`}
                  onClick={() => {
                    const next = links.filter(item => item.id !== l.id);
                    setLinks(next);
                    void write(LINKS_KEY, next);
                  }}
                >
                  ×
                </button>
              </div>
            </div>
          ))}
        </section>
      </div>
    </>
  );
}
