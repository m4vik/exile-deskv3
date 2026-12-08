import {useState} from 'react';
import type {BuildGear, BuildLoadout, BuildSkill} from '../shared/guide/schema';
import {ItemIcon} from './ui/components';
import './buildsPage.css';

const WEAPON_TAG: Record<string, string> = {'1': 'Weapon 1', '2': 'Weapon 2', both: 'Both weapon sets'};

/**
 * The build's loadout as the planner exports it: skill links and gear with the mods it wants.
 * One tab per variant (Act 1…Endgame), like the planner.
 */
export function BuildLoadoutView({loadouts}: {loadouts: BuildLoadout[]}) {
  const [index, setIndex] = useState(0);
  const current = loadouts[Math.min(index, loadouts.length - 1)];
  return <section className="loadout" aria-label="Loadout">
    <div className="loadout-head">
      <h3>Loadout</h3>
      {loadouts.length > 1 && <div className="ui-segmented" role="group" aria-label="Variant">
        {loadouts.map((variant, i) => <button key={variant.label} type="button" aria-pressed={i === index} onClick={() => setIndex(i)}>{variant.label}</button>)}
      </div>}
    </div>
    <SkillLinks skills={current.skills}/>
    <GearGrid gear={current.gear}/>
  </section>;
}

function SkillLinks({skills}: {skills: BuildSkill[]}) {
  if (!skills.length) return null;
  return <div className="skill-list">
    <h4>Skills</h4>
    {skills.map((skill, i) => <div key={skill.gem + i} className="skill-row">
      <span className="skill-main">{skill.gem}</span>
      {skill.supports.length > 0 && <span className="skill-links">
        {skill.supports.map((support, j) => <span key={support + j} className="skill-support">{support}</span>)}
      </span>}
      <span className="skill-tags">
        {skill.weaponSet !== undefined && <span className="ui-badge">{WEAPON_TAG[String(skill.weaponSet)]}</span>}
        {skill.level !== undefined && <span className="ui-badge">Lv {skill.level}+</span>}
      </span>
    </div>)}
  </div>;
}

function GearGrid({gear}: {gear: BuildGear[]}) {
  if (!gear.length) return null;
  return <div className="gear-list">
    <h4>Gear</h4>
    <div className="gear-grid">
      {gear.map((piece, i) => <article key={piece.slot + i} className="gear-card">
        <header>
          <small className="gear-slot">{piece.slot}</small>
          {piece.level !== undefined && <span className="ui-badge">Lv {piece.level}+</span>}
        </header>
        <ItemIcon id={piece.item} size={26} label/>
        {piece.mods.length > 0 && <ul className="gear-mods">
          {piece.mods.map((mod, j) => <li key={j}>{mod}</li>)}
        </ul>}
      </article>)}
    </div>
  </div>;
}
