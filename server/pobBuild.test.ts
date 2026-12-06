import assert from 'node:assert/strict';
import test from 'node:test';
import {compareWeaponDps, distributeBuildHints, parsePobBuildXml, splitStepHint} from '../shared/pobBuild.ts';

const SAMPLE_POB_XML = `<?xml version="1.0" encoding="UTF-8"?>
<PathOfBuilding>
  <Build level="68" className="Ranger" ascendClassName="Deadeye" mainSocketGroup="1" activeWeaponSet="1">
    <PlayerStat stat="FullDPS" value="24000" />
    <PlayerStat stat="Life" value="1850" />
    <PlayerStat stat="EnergyShield" value="320" />
    <PlayerStat stat="FireResist" value="65" />
    <PlayerStat stat="ColdResist" value="72" />
    <PlayerStat stat="LightningResist" value="58" />
  </Build>
  <Tree activeSpec="1">
    <Spec title="Lightning Arrow Leveling" nodes="101,102,103,104,105" />
  </Tree>
  <Skills activeSkillSet="1">
    <SkillSet id="1">
      <Skill enabled="true" slot="Weapon 1" label="Main Clear">
        <Gem nameSpec="Lightning Arrow" level="2" enabled="true" />
        <Gem nameSpec="Martial Tempo" level="3" enabled="true" skillId="SupportMartialTempo" />
        <Gem nameSpec="Primal Armament" level="7" enabled="true" skillId="SupportPrimalArmament" />
      </Skill>
      <Skill enabled="true" slot="Body Armour" label="Bossing">
        <Gem nameSpec="Lightning Rod" level="4" enabled="true" />
        <Gem nameSpec="Cast on Shock" level="10" enabled="true" />
        <Gem nameSpec="Herald of Thunder" level="13" enabled="true" />
      </Skill>
      <Skill enabled="false" slot="Helmet">
        <Gem nameSpec="Disabled Gem" level="1" enabled="true" />
      </Skill>
    </SkillSet>
  </Skills>
</PathOfBuilding>`;

test('parsePobBuildXml извлекает класс, восхождение, дерево, активные камни и статы', () => {
  const profile = parsePobBuildXml(SAMPLE_POB_XML);
  assert.equal(profile.title, 'Ranger · Deadeye');
  assert.equal(profile.level, 68);
  assert.equal(profile.passiveNodeCount, 5);
  assert.equal(profile.treeTitle, 'Lightning Arrow Leveling');
  assert.equal(profile.stats.FullDPS, 24000);
  assert.equal(profile.stats.Life, 1850);
  const gemNames = profile.gems.map(g => g.name);
  assert.deepEqual(gemNames, [
    'Lightning Arrow',
    'Martial Tempo',
    'Primal Armament',
    'Lightning Rod',
    'Cast on Shock',
    'Herald of Thunder',
  ]);
  assert.ok(!gemNames.includes('Disabled Gem'));
});

test('PoB2 показывает камни после сплита входа в город и сохраняет текст маршрута', () => {
  const profile = parsePobBuildXml(SAMPLE_POB_XML);
  const steps = [
    {name: 'Лагерь Клирфелл', zone: 'Clearfell Encampment', hint: 'Стартовый визит.'},
    {name: 'Выйти в Clearfell', zone: 'Clearfell', hint: 'Проверь торговца. · Камни билда: Старый список'},
    {name: 'Войти в Vastiri', zone: 'Vastiri Outskirts', hint: 'Путь к каравану.'},
    {name: 'Караван', zone: 'G2_town', hint: 'Второй акт.'},
    {name: 'Выйти к воротам', zone: 'The Halani Gates', hint: 'Поговори с Asala.'},
    {name: 'Войти в Sandswept Marsh', zone: 'Sandswept Marsh', hint: 'Путь к Зиккурату.'},
    {name: 'Зиккурат', zone: 'Ziggurat Encampment', hint: 'Третий акт.'},
    {name: 'Выйти в джунгли', zone: 'Jungle Ruins', hint: 'Проверь фласку.'},
    {name: 'Кингсмарч', zone: 'Kingsmarch', hint: 'Четвёртый акт.'},
    {name: 'Отплыть на остров', zone: 'Whakapanu Island', hint: 'Поговори с Makoru.'},
  ];
  const first = distributeBuildHints(steps, profile);
  assert.equal(first.steps[0].hint, steps[0].hint);
  assert.deepEqual(splitStepHint(first.steps[1].hint), {
    route: 'Проверь торговца.',
    build: 'Lightning Arrow, Martial Tempo, Lightning Rod',
  });
  assert.equal(first.steps[2].hint, steps[2].hint);
  assert.match(first.steps[4].hint, /Primal Armament/);
  assert.equal(first.steps[5].hint, steps[5].hint);
  assert.match(first.steps[7].hint, /Cast on Shock/);
  assert.match(first.steps[9].hint, /Herald of Thunder/);
  assert.deepEqual(first.unassignedGems, []);

  // Applying a second time must not duplicate [PoB2] hints
  const second = distributeBuildHints(first.steps, profile);
  assert.deepEqual(second.steps, first.steps);
});

test('поздние камни остаются вне подсказок, когда нужного города нет в маршруте', () => {
  const profile = parsePobBuildXml(SAMPLE_POB_XML);
  const steps = [{name: 'Vastiri', zone: 'Vastiri Outskirts', hint: 'Поговори с Hooded One.'}];
  const result = distributeBuildHints(steps, profile);
  assert.deepEqual(result.steps, steps);
  assert.deepEqual(result.assignedByAct, {});
  assert.deepEqual(result.unassignedGems, profile.gems.map(gem => gem.name));
});

test('DPS оружия сравнивается по двум полным описаниям', () => {
  const baseline = `Rarity: Rare
Old Bow
Dualstring Bow
--------
Physical Damage: 40-80
Attacks per Second: 1.25
--------
+45 to maximum Life
+20% to Fire Resistance`;

  const candidate = `Rarity: Rare
New Bow
Dualstring Bow
--------
Physical Damage: 60-120
Attacks per Second: 1.25
--------
+95 to maximum Life
+35% to Fire Resistance`;

  assert.deepEqual(compareWeaponDps(baseline, candidate), {before: 75, after: 112.5, delta: 37.5});
  assert.equal(compareWeaponDps(baseline, candidate.replace('Attacks per Second: 1.25', '')), null);
});
