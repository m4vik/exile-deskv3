import {CampaignRewardHint} from './campaignRewardHint';
import {stepLocations} from '../shared/campaignGuide';
import React, {useState} from 'react';
import {classifyStepKind, detectStepAct, ACT_META} from '../shared/campaignTracker';
import {displayZone} from './actOneRoute';
import {StepKindIcon} from './gameIcons';
import {HudPresets} from './hudPresets';
import {HudStepHint, SkillPlan} from './hudStepHint';
import {clock, type Run, type Step} from './native';

export function FloatingHudPreview({
  elapsed,
  deltaText,
  current,
  nextStep,
  run,
  zone,
  edit,
  onSplit,
  onToggleEdit,
  onClose,
  onSimulateZone,
}: {
  elapsed: number;
  deltaText: string;
  current?: Step;
  nextStep?: Step;
  run?: Run;
  zone: string;
  edit: boolean;
  onSplit: () => void;
  onToggleEdit: () => void;
  onClose: () => void;
  onSimulateZone: (zone: string) => void;
}) {
  const [skills,showSkills]=useState(false);
  const [pos, setPos] = useState({x: 24, y: 24});
  const [dragging, setDragging] = useState<{startX: number; startY: number; origX: number; origY: number} | null>(null);

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (!edit || (e.target as HTMLElement).closest('button,select,input,label,.hud-presets')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging({startX: e.clientX, startY: e.clientY, origX: pos.x, origY: pos.y});
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragging) return;
    setPos({
      x: Math.max(8, dragging.origX - (e.clientX - dragging.startX)),
      y: Math.max(8, dragging.origY - (e.clientY - dragging.startY)),
    });
  }

  function onPointerUp() {
    setDragging(null);
  }

  const totalSteps = run?.steps.length ?? 0;
  const doneSteps = run?.times.length ?? 0;
  const pct = totalSteps ? Math.min(100, Math.round((doneSteps / totalSteps) * 100)) : 0;
  const actLabel = current ? ACT_META[detectStepAct(current)].shortLabel : 'HUD';
  const kind = current ? classifyStepKind(current) : 'zone';
  const simTarget = current?.zone || nextStep?.zone || '';

  return (
    <>{skills && <aside className="skills-preview"><SkillPlan run={run} zone={zone}/></aside>}<div
      className="hud hud-floating"
      style={{right: pos.x, bottom: pos.y}}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      role="region"
      aria-label="Exile Desk game HUD"
    >
      <div className="hud-progress-rail">
        <div className="hud-progress-fill" style={{width: `${pct}%`}} />
      </div>

      <div className="hudtop">
        <b>{actLabel} · EXILE DESK</b>
        <span>{edit ? 'Setup' : displayZone(zone) || (totalSteps ? `${doneSteps}/${totalSteps}` : 'Overlay')}</span>
      </div>

      <div className="hudtime">
        <span>{clock(elapsed)}</span>
        {deltaText && <small className={deltaText.startsWith('−') ? 'delta-pos' : 'delta-neg'}>{deltaText}</small>}
      </div>

      <div className="hud-current-row">
        <StepKindIcon kind={kind} size={17} />
        <strong>{current?.name || (run?.finished ? 'Finished!' : 'Waiting for zone entry')}</strong>
      </div>

      <CampaignRewardHint zone={zone || (run ? stepLocations(run.steps)[run.times.length] : undefined)} />
        <HudStepHint run={run} hint={current?.hint} zone={zone} />

      {nextStep && !run?.finished && (
        <div className="hud-next-line">
          <span>Next →</span>
          <span>{nextStep.name}</span>
        </div>
      )}

      <div className="hud-controls">
        {run?.running && simTarget && (
          <button type="button" className="primary" onClick={() => onSimulateZone(simTarget)}>
            → {simTarget}
          </button>
        )}
        {run?.running && (
          <button type="button" onClick={onSplit}>
            Split
          </button>
        )}
        <button type="button" onClick={onToggleEdit}>
          {edit ? 'Lock' : 'Presets'}
        </button>
        <button type="button" aria-label="Hide HUD" onClick={onClose}>
          ×
        </button>
      </div>
      <button onClick={()=>showSkills(!skills)}>Links</button>{edit && <HudPresets onLock={onToggleEdit} zone={zone} />}
    </div></>
  );
}
