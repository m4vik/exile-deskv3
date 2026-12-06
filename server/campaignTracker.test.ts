import assert from 'node:assert/strict';
import test from 'node:test';
import {compareLocations, enterLocation, locationTotals, type LocationTiming} from '../shared/campaignLocationTimes.ts';

test('Время повторных визитов суммируется и сравнивается по коду или имени локации', () => {
  const run: LocationTiming = {};
  enterLocation(run, 'G1_2', 500);
  enterLocation(run, 'Clearfell', 1500);
  enterLocation(run, 'The Grelwood', 3500);
  enterLocation(run, '', 4500);
  enterLocation(run, 'Clearfell', 4500);
  assert.deepEqual(compareLocations(locationTotals(run, 6500), [{zone:'Clearfell',duration:6000}]), [
    {zone:'G1_2',duration:5000,previous:6000,delta:-1000},
    {zone:'The Grelwood',duration:1000,previous:undefined,delta:undefined},
  ]);
});
import {
  classifyStepKind,
  isTownZone,
  parseClientLogLine,
  resolveZoneAdvance,
  shouldAutoStart,
  summarizeActs,
  type CampaignStep,
} from '../shared/campaignTracker.ts';

const SAMPLE_CAMPAIGN: CampaignStep[] = [
  {name: 'Добраться до лагеря', zone: 'Clearfell Encampment', hint: 'Войди в лагерь.'},
  {name: 'Выйти в Clearfell', zone: 'Clearfell', hint: 'Проверь торговца.'},
  {name: 'Войти в Hunting Grounds', zone: 'Hunting Grounds', hint: 'Открой ворота.'},
  {name: 'Войти во Freythorn', zone: 'Freythorn', hint: 'Бонус Spirit.'},
  {name: 'Войти на фермы Огам', zone: 'Ogham Farmlands', hint: 'Выход на фермы.'},
  {name: 'Победить Геонора', zone: '', hint: 'Финал акта 1.'},
  {name: 'Войти в Vastiri Outskirts', zone: 'Vastiri Outskirts', hint: 'Старт акта 2.'},
  {name: 'Подняться на караван', zone: 'The Ardura Caravan', hint: 'Город акта 2.'},
];

test('parseClientLogLine распознаёт английский, русский и Generating level формат Client.txt', () => {
  assert.equal(
    parseClientLogLine('2026/05/01 12:00:01 12345 [INFO Client 1] : You have entered The Grelwood.'),
    'The Grelwood',
  );
  assert.equal(
    parseClientLogLine('2026/05/01 12:00:02 12345 [INFO Client 1] : Вы вошли в область Clearfell.'),
    'Clearfell',
  );
  assert.equal(
    parseClientLogLine('2026/05/01 12:00:03 12345 [DEBUG Client 1] Generating level 12 area "G1_13_1" with seed 42'),
    'G1_13_1',
  );
  assert.equal(parseClientLogLine('2026/05/01 12:00:04 [INFO Client 1] Connected to server'), null);
});

test('resolveZoneAdvance автоматически проходит через пустой шаг босса при входе в следующий акт', () => {
  // Completed steps 0..4, currently waiting on step 5 ("Победить Геонора", zone: '')
  const target = resolveZoneAdvance(SAMPLE_CAMPAIGN, 5, 'G2_1');
  assert.equal(target, 6);
});

test('resolveZoneAdvance перескакивает пропущенную побочную локацию, но не пропускает при случайном портале в город', () => {
  // Currently at Freythorn (index 3), player skips it and enters Ogham Farmlands (index 4)
  assert.equal(resolveZoneAdvance(SAMPLE_CAMPAIGN, 3, 'Ogham Farmlands'), 4);
  // Currently at Clearfell (index 1), player portals back to town — must NOT skip forward
  assert.equal(isTownZone('G1_town'), true);
  assert.equal(resolveZoneAdvance(SAMPLE_CAMPAIGN, 1, 'G1_town'), null);
});

test('shouldAutoStart запускает забег при входе в стартовую зону', () => {
  assert.equal(shouldAutoStart(SAMPLE_CAMPAIGN, 'G1_1'), true);
  assert.equal(shouldAutoStart(SAMPLE_CAMPAIGN, 'G1_town'), true);
  assert.equal(shouldAutoStart(SAMPLE_CAMPAIGN, 'G3_1'), false);
});

test('summarizeActs группирует этапы по актам и считает прогресс и дельту', () => {
  const times = [60_000, 120_000, 180_000, 240_000, 300_000, 360_000, 420_000];
  const best = [65_000, 130_000, 190_000, 250_000, 310_000, 380_000, 450_000, 500_000];
  const acts = summarizeActs(SAMPLE_CAMPAIGN, times, best);
  assert.equal(acts.length, 2);
  assert.equal(acts[0].id, 'act1');
  assert.equal(acts[0].status, 'done');
  assert.equal(acts[0].completedSteps, 6);
  assert.equal(acts[0].deltaMs, -20_000);
  assert.equal(acts[1].id, 'act2');
  assert.equal(acts[1].status, 'active');
  assert.equal(acts[1].completedSteps, 1);
  assert.equal(acts[1].totalSteps, 2);
});

test('classifyStepKind корректно различает город, босса и обычную зону', () => {
  assert.equal(classifyStepKind(SAMPLE_CAMPAIGN[0]), 'town');
  assert.equal(classifyStepKind(SAMPLE_CAMPAIGN[5]), 'boss');
  assert.equal(classifyStepKind(SAMPLE_CAMPAIGN[1]), 'zone');
});

test('summarizeActs сохраняет монотонность актов при возврате в Kingsmarch в конце Интерлюдий', () => {
  const steps: CampaignStep[] = [
    {name: 'Акт 4 старт', zone: 'Kingsmarch', hint: 'Старт акта 4'},
    {name: 'Начать Mount Kriar', zone: 'The Glade', hint: 'Интерлюдия 1'},
    {name: 'Вернуться в Kingsmarch', zone: 'Kingsmarch', hint: 'Сдать все интерлюдии'},
    {name: 'Открыть Атлас', zone: '', hint: 'Финиш в Oriath'},
  ];
  const acts = summarizeActs(steps, []);
  assert.deepEqual(
    acts.map(a => [a.id, a.totalSteps]),
    [
      ['act4', 1],
      ['interlude', 3],
    ],
  );
});
