import { ShieldAlert, Swords, Zap } from 'lucide-react';
import type {
  AttackType,
  CoinFlipResult,
  Skill,
  SkillBillboardStyle,
  SkillConditional,
} from '../shared/gameTypes.ts';
import { SIN_COLORS, STATUS_META } from '../shared/gameConfig.ts';

interface SkillBillboardProps {
  skill: Skill;
  style: SkillBillboardStyle;
  activePower?: number;
  flips?: CoinFlipResult[];
  brokenCoins?: number;
  isWinner?: boolean | null;
  compact?: boolean;
  dense?: boolean;
}

function AttackTypeIcon({ type }: { type: AttackType }) {
  if (type === 'slash') return <Swords className="w-3 h-3 shrink-0" />;
  if (type === 'pierce') return <Zap className="w-3 h-3 shrink-0" />;
  return <ShieldAlert className="w-3 h-3 shrink-0" />;
}

function formatConditionalShort(c: SkillConditional): string {
  const st = STATUS_META[c.status].label;
  const met = c.metric === 'count' ? 'Cnt' : 'Pot';
  const subj = c.subject === 'self' ? 'Self' : 'Tgt';
  let reward = '';
  switch (c.rewardType) {
    case 'bonus_base_power':
      reward = `+${c.rewardValue} Base`;
      break;
    case 'bonus_coin_power':
      reward = `+${c.rewardValue} Coin`;
      break;
    case 'bonus_clash_power':
      reward = `+${c.rewardValue} Clash`;
      break;
    case 'bonus_damage_pct':
      reward = `+${c.rewardValue}% Dmg`;
      break;
    case 'inflict_status':
      reward = `+${c.rewardValue} ${STATUS_META[c.rewardStatus ?? 'burn'].label}`;
      break;
    case 'gain_status':
      reward = `Self +${c.rewardValue} ${STATUS_META[c.rewardStatus ?? 'charge'].label}`;
      break;
    case 'tremor_burst':
      reward = `Tremor Burst ×${c.rewardValue}`;
      break;
    case 'heal_hp':
      reward = `Heal +${c.rewardValue}`;
      break;
    case 'gain_sp':
      reward = `+${c.rewardValue} SP`;
      break;
  }
  const consume = c.consumeAmount ? ` (-${c.consumeAmount})` : '';
  return `${subj} ${st} ${met} ≥${c.threshold} → ${reward}${consume}`;
}

export function SkillBillboard({
  skill,
  style,
  activePower,
  flips,
  brokenCoins = 0,
  isWinner = null,
  compact = false,
  dense = false,
}: SkillBillboardProps) {
  const sin = SIN_COLORS[skill.affinity];
  const displayPower =
    activePower !== undefined
      ? activePower
      : skill.basePower + Math.max(0, skill.coinPower) * skill.coinCount;

  const coinArray = Array.from({ length: skill.coinCount });

  return (
    <div
      className={`rounded overflow-hidden transition-transform duration-150 ${
        isWinner === true
          ? 'ring-2 ring-[#facc15]'
          : isWinner === false
            ? 'opacity-60'
            : ''
      }`}
      style={{
        backgroundColor: style.backgroundColor || '#220b0f',
        color: style.textColor || '#fef08a',
        transform: `scale(${compact ? style.scale * 0.92 : style.scale})`,
        boxShadow:
          style.glowIntensity > 0
            ? `0 0 ${Math.round(style.glowIntensity * 18)}px ${sin.primary}44`
            : undefined,
      }}
    >
      {style.showAffinityBar && (
        <div
          className="h-0.5 w-full"
          style={{ backgroundColor: sin.primary }}
        />
      )}

      <div className={`${dense ? 'px-2 py-1' : 'px-2.5 py-1.5'} flex items-center justify-between gap-2 bg-black/25`}>
        <div className="flex items-center gap-1.5 min-w-0">
          <span style={{ color: sin.primary }}>
            <AttackTypeIcon type={skill.attackType} />
          </span>
          <span className="text-xs font-semibold truncate">{skill.name}</span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <span
            className="font-mono-tabular text-sm font-bold leading-none"
            style={{ color: activePower !== undefined ? '#fde047' : '#facc15' }}
          >
            {displayPower}
          </span>
        </div>
      </div>

      <div className={dense ? 'px-2 py-1.5 space-y-1' : 'px-2.5 py-1.5 space-y-1'}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center flex-wrap gap-1 min-w-0">
            {coinArray.map((_, idx) => {
              const isBroken = idx >= skill.coinCount - brokenCoins;
              const flip = flips?.[idx];
              const isHeads = flip ? flip.isHeads : null;

              const shapeClass =
                style.coinShape === 'circle'
                  ? 'rounded-full'
                  : style.coinShape === 'diamond'
                    ? 'rotate-45 rounded-[2px] scale-90'
                    : 'rounded-sm';

              let coinBg = 'bg-[#3b151a] text-[#fde68a]';
              if (isBroken) {
                coinBg = 'bg-[#12080a] text-[#6b474b] line-through opacity-40';
              } else if (isHeads === true) {
                coinBg = 'bg-[#eab308] text-[#080607] animate-coin-spin';
              } else if (isHeads === false) {
                coinBg = 'bg-[#14090b] text-[#a88b7f]';
              }

              const coinSizeClass =
                dense || skill.coinCount > 5
                  ? 'w-3 h-3 text-[8px]'
                  : 'w-4 h-4 text-[9px]';

              return (
                <div
                  key={idx}
                  className={`${coinSizeClass} flex items-center justify-center font-mono-tabular font-bold shrink-0 ${shapeClass} ${coinBg}`}
                  title={isBroken ? 'Shattered Coin' : isHeads ? 'Heads' : 'Coin'}
                >
                  {isBroken ? '×' : isHeads === true ? '●' : isHeads === false ? '○' : ''}
                </div>
              );
            })}
          </div>

          {style.showFormula && (
            <span className="font-mono-tabular text-[10px] whitespace-nowrap shrink-0 opacity-80">
              {skill.basePower} {skill.coinPower >= 0 ? `+${skill.coinPower}` : skill.coinPower} × {skill.coinCount}
            </span>
          )}
        </div>

        {style.showEffects && !compact && (
          <div className="space-y-0.5 text-[10px] opacity-85 leading-tight">
            <div className="flex items-center flex-wrap gap-x-1.5 gap-y-0.5">
              <span>{sin.label}</span>
              <span aria-hidden="true">·</span>
              <span className="capitalize">{skill.attackType}</span>
              {(skill.attackWeight ?? 1) > 1 && (
                <span>
                  <span aria-hidden="true">· </span>
                  <span className="text-[#f97316] font-semibold">
                    Wt ×{skill.attackWeight}
                  </span>
                </span>
              )}
              {skill.effects.statusApplications.map((app, i) => {
                const meta = STATUS_META[app.status];
                const coinTag =
                  app.coinIndex !== undefined ? `C${app.coinIndex + 1} ` : 'All ';
                return (
                  <span key={i} className="inline-flex items-center gap-1">
                    <span aria-hidden="true">·</span>
                    <span style={{ color: meta.color }}>
                      {coinTag}
                      {app.target === 'self' ? 'Self ' : ''}
                      {meta.label} +{app.potency}/{app.count}
                    </span>
                  </span>
                );
              })}
              {skill.effects.tremorBurst ? (
                <span>
                  <span aria-hidden="true">· </span>
                  <span className="text-[#facc15]">
                    Tremor Burst ×{skill.effects.tremorBurst}
                  </span>
                </span>
              ) : null}
              {skill.effects.healOnHit ? (
                <span>
                  <span aria-hidden="true">· </span>
                  <span className="text-[#4ade80]">
                    Heal +{skill.effects.healOnHit}
                  </span>
                </span>
              ) : null}
              {skill.effects.onClashWinSp ? (
                <span>
                  <span aria-hidden="true">· </span>
                  <span className="text-[#38bdf8]">
                    Clash Win +{skill.effects.onClashWinSp} SP
                  </span>
                </span>
              ) : null}
              {(skill.effects.supportApplications ?? []).map((sup, i) => {
                const coinTag =
                  sup.coinIndex !== undefined ? `C${sup.coinIndex + 1} ` : 'All ';
                const label =
                  sup.kind === 'heal_hp'
                    ? `+${sup.amount} HP`
                    : `+${sup.amount} SP`;
                return (
                  <span key={`sup-${i}`} className="inline-flex items-center gap-1">
                    <span aria-hidden="true">·</span>
                    <span
                      style={{
                        color: sup.kind === 'heal_hp' ? '#4ade80' : '#38bdf8',
                      }}
                    >
                      {coinTag}
                      {sup.target === 'self' ? 'Self ' : 'Tgt '}
                      {label}
                    </span>
                  </span>
                );
              })}
            </div>

            {skill.conditionals && skill.conditionals.length > 0 && (
              <div className="text-[10px] text-[#fde68a]/90 leading-tight truncate">
                {skill.conditionals.map((c) => formatConditionalShort(c)).join(' · ')}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
