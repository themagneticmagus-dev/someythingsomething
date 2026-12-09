import { Check, RotateCcw, Sparkles, Trophy } from 'lucide-react';
import type { RoomState } from '../shared/gameTypes.ts';
import { SUPPLY_UPGRADES, getPlayerConfig } from '../shared/gameConfig.ts';
import { SkillBillboard } from './SkillBillboard.tsx';

interface RoguelikeOverlayProps {
  room: RoomState;
  yourPlayerId: string;
  onDraftPick: (payload: { skillId?: string; upgradeId?: string }) => void;
  onRestartMatch: () => void;
}

export function RoguelikeOverlay({
  room,
  yourPlayerId,
  onDraftPick,
  onRestartMatch,
}: RoguelikeOverlayProps) {
  const me = room.players.find((p) => p.id === yourPlayerId);
  const myConfig = getPlayerConfig(room, yourPlayerId);
  const myDraft = room.draftOptionsByPlayer[yourPlayerId];
  const alreadyPicked = Boolean(room.draftChoicesPicked[yourPlayerId]);

  if (room.phase === 'ROGUELIKE_DRAFT') {
    return (
      <div className="rounded bg-[#16080b] p-2.5 sm:p-4 space-y-2.5 sm:space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base sm:text-xl font-semibold text-[#facc15]">
              Roguelike Supply Draft
            </h2>
            <p className="text-[11px] sm:text-xs text-[#cbb5a2] mt-0.5">
              Pick 1 skill or 1 combat upgrade before the next turn.
            </p>
          </div>
          {alreadyPicked && (
            <div className="inline-flex items-center gap-1.5 text-xs text-[#facc15] font-medium">
              <Check className="w-4 h-4" />
              Locked — Waiting
            </div>
          )}
        </div>

        {!alreadyPicked && myDraft ? (
          <div className="space-y-2.5 sm:space-y-4">
            <div>
              <h3 className="text-[11px] sm:text-xs font-semibold text-[#cbb5a2] mb-1.5 sm:mb-2">
                Draft a Skill into Your Deck
              </h3>
              <div className="flex gap-2 overflow-x-auto pb-0.5 md:grid md:grid-cols-3 md:gap-3 md:overflow-visible md:pb-0">
                {myDraft.skills.map((skillId) => {
                  const skill = myConfig.skills[skillId];
                  if (!skill) return null;
                  return (
                    <button
                      key={skillId}
                      type="button"
                      onClick={() => onDraftPick({ skillId })}
                      className="w-[210px] shrink-0 md:w-auto md:shrink text-left p-1.5 sm:p-2 rounded bg-[#220b0f] hover:bg-[#311016] transition-colors"
                    >
                      <SkillBillboard
                        skill={skill}
                        style={myConfig.billboardStyle}
                        dense={true}
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <h3 className="text-[11px] sm:text-xs font-semibold text-[#cbb5a2] mb-1.5 sm:mb-2">
                Or Claim a Combat Upgrade
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 sm:gap-3">
                {myDraft.upgrades.map((upgradeId) => {
                  const upg = SUPPLY_UPGRADES[upgradeId];
                  if (!upg) return null;
                  return (
                    <button
                      key={upgradeId}
                      type="button"
                      onClick={() => onDraftPick({ upgradeId })}
                      className="text-left p-2.5 sm:p-3 rounded bg-[#220b0f] hover:bg-[#311016] transition-colors flex items-start gap-2"
                    >
                      <Sparkles className="w-4 h-4 text-[#facc15] shrink-0 mt-0.5" />
                      <div>
                        <div className="text-xs font-semibold text-[#facc15]">
                          {upg.name}
                        </div>
                        <div className="text-[11px] text-[#cbb5a2] mt-0.5">
                          {upg.description}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <div className="text-xs sm:text-sm text-[#e8d9cb] py-4 sm:py-6 text-center">
            {me?.alive
              ? 'Your selection has been recorded. Waiting for remaining combatants...'
              : 'You were defeated this round; advancing once survivors finish drafting...'}
          </div>
        )}
      </div>
    );
  }

  if (room.phase === 'VICTORY') {
    const sorted = [...room.players].sort(
      (a, b) => b.kills - a.kills || b.damageDealt - a.damageDealt
    );
    const champion = sorted[0];

    return (
      <div className="rounded bg-[#16080b] p-3.5 sm:p-5 text-center space-y-3 sm:space-y-4">
        <div className="inline-flex items-center justify-center w-9 h-9 sm:w-11 sm:h-11 rounded-full bg-[#2a0e14] text-[#facc15]">
          <Trophy className="w-4 h-4 sm:w-5 sm:h-5" />
        </div>
        <div>
          <h2 className="font-display text-lg sm:text-2xl font-semibold text-[#facc15]">
            {champion ? `${champion.name} Claims the Arena` : 'Match Concluded'}
          </h2>
          <p className="text-[11px] sm:text-xs text-[#cbb5a2] mt-0.5">
            All {room.maxRounds} roguelike rounds have concluded.
          </p>
        </div>

        <div className="max-w-2xl mx-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 sm:gap-2.5 text-left">
          {sorted.map((p, idx) => (
            <div
              key={p.id}
              className="px-2.5 py-1.5 sm:px-3 sm:py-2 rounded bg-[#220b0f] flex items-center justify-between"
            >
              <div>
                <div className="text-xs font-semibold text-[#f5ebd6]">
                  {idx + 1}. {p.name}
                </div>
                <div className="text-[10px] sm:text-[11px] text-[#cbb5a2] font-mono-tabular">
                  {p.kills} KOs · {p.damageDealt} Damage
                </div>
              </div>
              <span className="text-[11px] sm:text-xs font-mono-tabular text-[#facc15]">
                {p.upgrades.length} Upgrades
              </span>
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={onRestartMatch}
          className="min-h-[40px] sm:min-h-[44px] px-5 py-2 rounded bg-[#eab308] hover:bg-[#facc15] text-[#080607] font-semibold text-xs inline-flex items-center gap-2"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Play Again
        </button>
      </div>
    );
  }

  return null;
}
