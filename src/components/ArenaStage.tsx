import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Crosshair,
  Eye,
  EyeOff,
  GripVertical,
  RotateCcw,
  ShieldAlert,
  Swords,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import type {
  CombatResolutionPacket,
  GameConfig,
  PlayerState,
  RoomState,
  StatusKey,
} from '../shared/gameTypes.ts';
import {
  calculateClashOddsPreview,
  computeSimultaneousPairings,
  getSkillClashBounds,
  type ClashVerdict,
} from '../shared/clashEngine.ts';
import {
  DEFAULT_RESISTANCES,
  SIN_COLORS,
  STATUS_META,
  getPlayerConfig,
  getResistanceTag,
} from '../shared/gameConfig.ts';
import { ClashCutsceneTheater } from './ClashCutsceneTheater.tsx';
import { FighterSprite } from './FighterSprite.tsx';
import { SkillBillboard } from './SkillBillboard.tsx';

interface ArenaStageProps {
  room: RoomState;
  yourPlayerId: string;
  activeResolution: CombatResolutionPacket | null;
  muted: boolean;
  onToggleMute: () => void;
  onUpdateSlot: (
    slotIndex: 0 | 1,
    selectedSkillId: string | null,
    targetPlayerId: string | null,
    targetSlotIndex: 0 | 1 | null,
    extraTargets?: Array<{ playerId: string; slotIndex: 0 | 1 }>
  ) => void;
  onSetReady: (ready: boolean) => void;
  onSkipCombat?: () => void;
  onOpenEditor: (tab: 'skills' | 'sprites' | 'skill_media') => void;
}

interface SlotCoord {
  x: number;
  y: number;
}

type DragPayload =
  | {
      kind: 'hand_skill';
      skillId: string;
      handIdx: number;
      skillName: string;
      powerLabel: string;
      sinColor: string;
      startX: number;
      startY: number;
      curX: number;
      curY: number;
      active: boolean;
    }
  | {
      kind: 'slot_target';
      slotIndex: 0 | 1;
      startX: number;
      startY: number;
      curX: number;
      curY: number;
      active: boolean;
    };

type HoverDropTarget =
  | { kind: 'enemy'; playerId: string; slotIndex: 0 | 1 | null }
  | { kind: 'my_slot'; slotIndex: 0 | 1 }
  | null;

const STATUS_ORDER: StatusKey[] = [
  'burn',
  'bleed',
  'tremor',
  'rupture',
  'sinking',
  'poise',
  'charge',
];

function hitTestDropTarget(
  clientX: number,
  clientY: number,
  dragKind: DragPayload['kind']
): HoverDropTarget {
  const el = document.elementFromPoint(clientX, clientY);
  if (!el) return null;

  const enemySlotEl = el.closest<HTMLElement>('[data-drop-enemy-slot]');
  if (enemySlotEl) {
    const playerId = enemySlotEl.dataset.playerId;
    const rawSlot = Number(enemySlotEl.dataset.dropEnemySlot);
    if (playerId && (rawSlot === 0 || rawSlot === 1)) {
      return { kind: 'enemy', playerId, slotIndex: rawSlot };
    }
  }

  const enemyCardEl = el.closest<HTMLElement>('[data-drop-enemy-id]');
  if (enemyCardEl) {
    const playerId = enemyCardEl.dataset.dropEnemyId;
    if (playerId) {
      return { kind: 'enemy', playerId, slotIndex: null };
    }
  }

  if (dragKind === 'hand_skill') {
    const mySlotEl = el.closest<HTMLElement>('[data-drop-my-slot]');
    if (mySlotEl) {
      const rawSlot = Number(mySlotEl.dataset.dropMySlot);
      if (rawSlot === 0 || rawSlot === 1) {
        return { kind: 'my_slot', slotIndex: rawSlot };
      }
    }
  }

  return null;
}

export function ArenaStage({
  room,
  yourPlayerId,
  activeResolution,
  muted,
  onToggleMute,
  onUpdateSlot,
  onSetReady,
  onSkipCombat,
  onOpenEditor,
}: ArenaStageProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const slotRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [slotCoords, setSlotCoords] = useState<Record<string, SlotCoord>>({});
  const [activeSlotIndex, setActiveSlotIndex] = useState<0 | 1>(0);
  const [showAllArrows, setShowAllArrows] = useState(true);
  const [inspectedPlayerId, setInspectedPlayerId] = useState<string | null>(null);
  const [hoveredEnemySlot, setHoveredEnemySlot] = useState<{
    playerId: string;
    slotIndex: 0 | 1;
  } | null>(null);
  const [hoveredHandSkillId, setHoveredHandSkillId] = useState<string | null>(null);

  const [dragState, setDragState] = useState<DragPayload | null>(null);
  const [hoverDrop, setHoverDrop] = useState<HoverDropTarget>(null);
  const dragRef = useRef<DragPayload | null>(null);
  const suppressClickUntilRef = useRef<number>(0);

  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(max-width: 639px)').matches
      : false
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 639px)');
    const onChange = () => setIsMobile(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const me = room.players.find((p) => p.id === yourPlayerId) ?? room.players[0];
  const config: GameConfig = getPlayerConfig(room, yourPlayerId);

  const { leftFlank, rightFlank } = useMemo(() => {
    const ordered = [...room.players];
    const myIdx = ordered.findIndex((p) => p.id === yourPlayerId);
    if (myIdx > 0) {
      const [mine] = ordered.splice(myIdx, 1);
      ordered.unshift(mine);
    }
    const split = Math.ceil(ordered.length / 2);
    return {
      leftFlank: ordered.slice(0, split),
      rightFlank: ordered.slice(split),
    };
  }, [room.players, yourPlayerId]);

  const maxFlankCount = Math.max(leftFlank.length, rightFlank.length);
  const spriteSize = isMobile
    ? maxFlankCount >= 4
      ? 26
      : 32
    : maxFlankCount >= 4
      ? 50
      : maxFlankCount === 3
        ? 60
        : 72;
  const isDenseFlank = isMobile || maxFlankCount >= 3;

  const measureSlotCoords = useCallback(() => {
    const container = stageRef.current;
    if (!container) return;
    const cRect = container.getBoundingClientRect();
    const next: Record<string, SlotCoord> = {};
    for (const [key, el] of Object.entries(slotRefs.current)) {
      if (!el) continue;
      const r = el.getBoundingClientRect();
      next[key] = {
        x: r.left - cRect.left + r.width / 2,
        y: r.top - cRect.top + r.height / 2,
      };
    }
    setSlotCoords(next);
  }, []);

  useEffect(() => {
    measureSlotCoords();
    const timer = setTimeout(measureSlotCoords, 120);
    window.addEventListener('resize', measureSlotCoords);
    window.addEventListener('scroll', measureSlotCoords, { passive: true });

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && stageRef.current) {
      ro = new ResizeObserver(measureSlotCoords);
      ro.observe(stageRef.current);
    }

    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', measureSlotCoords);
      window.removeEventListener('scroll', measureSlotCoords);
      ro?.disconnect();
    };
  }, [
    measureSlotCoords,
    room.players,
    room.phase,
    activeSlotIndex,
    leftFlank.length,
    rightFlank.length,
  ]);

  const plannedPairings = useMemo(
    () => computeSimultaneousPairings(room.players),
    [room.players]
  );

  const selectedHandIndices = useMemo(() => {
    if (!me) return new Set<number>();
    const used = new Set<number>();
    const available = [...me.turnHand];
    for (const slot of me.slots) {
      if (!slot.selectedSkillId) continue;
      const idx = available.findIndex(
        (id, i) => id === slot.selectedSkillId && !used.has(i)
      );
      if (idx !== -1) used.add(idx);
    }
    return used;
  }, [me]);

  const resolveValidTarget = useCallback(
    (
      preferredPlayerId: string | null,
      preferredSlotIndex: 0 | 1 | null
    ): { playerId: string | null; slotIndex: 0 | 1 | null } => {
      if (!me) return { playerId: null, slotIndex: null };
      const aliveOpponents = room.players.filter(
        (p) => p.id !== me.id && p.alive
      );
      if (aliveOpponents.length === 0) {
        return { playerId: null, slotIndex: null };
      }
      const existingValid = aliveOpponents.find(
        (p) => p.id === preferredPlayerId
      );
      if (existingValid) {
        return {
          playerId: existingValid.id,
          slotIndex: preferredSlotIndex ?? 0,
        };
      }
      return { playerId: aliveOpponents[0].id, slotIndex: 0 };
    },
    [me, room.players]
  );

  const buildExtraTargets = useCallback(
    (
      skillId: string | null,
      primaryPlayerId: string | null,
      existing: Array<{ playerId: string; slotIndex: 0 | 1 }> = []
    ): Array<{ playerId: string; slotIndex: 0 | 1 }> => {
      if (!me || !skillId || !primaryPlayerId) return [];
      const sk = config.skills[skillId];
      const maxExtra = Math.max(0, Math.min(7, (sk?.attackWeight ?? 1) - 1));
      if (maxExtra === 0) return [];

      const aliveOpponents = room.players.filter(
        (p) => p.id !== me.id && p.alive && p.id !== primaryPlayerId
      );
      const aliveIds = new Set(aliveOpponents.map((p) => p.id));
      const kept: Array<{ playerId: string; slotIndex: 0 | 1 }> = [];
      const used = new Set<string>();

      for (const t of existing) {
        if (kept.length >= maxExtra) break;
        if (aliveIds.has(t.playerId) && !used.has(t.playerId)) {
          used.add(t.playerId);
          kept.push(t);
        }
      }
      for (const opp of aliveOpponents) {
        if (kept.length >= maxExtra) break;
        if (!used.has(opp.id)) {
          used.add(opp.id);
          kept.push({ playerId: opp.id, slotIndex: 0 });
        }
      }
      return kept;
    },
    [me, config.skills, room.players]
  );

  const assignSkillToSlot = useCallback(
    (
      slotIdx: 0 | 1,
      skillId: string,
      explicitTargetId?: string | null,
      explicitTargetSlot?: 0 | 1 | null
    ) => {
      if (room.phase !== 'PLANNING' || !me || !me.alive || me.ready) return;
      const currentSlot = me.slots[slotIdx];
      const resolved = explicitTargetId
        ? {
            playerId: explicitTargetId,
            slotIndex: explicitTargetSlot ?? (0 as 0 | 1),
          }
        : resolveValidTarget(
            currentSlot.targetPlayerId,
            currentSlot.targetSlotIndex
          );

      const nextExtras = buildExtraTargets(
        skillId,
        resolved.playerId,
        currentSlot.extraTargets ?? []
      );
      onUpdateSlot(
        slotIdx,
        skillId,
        resolved.playerId,
        resolved.slotIndex,
        nextExtras
      );

      const otherSlot: 0 | 1 = slotIdx === 0 ? 1 : 0;
      if (!me.slots[otherSlot].selectedSkillId) {
        setActiveSlotIndex(otherSlot);
      } else {
        setActiveSlotIndex(slotIdx);
      }
    },
    [room.phase, me, resolveValidTarget, buildExtraTargets, onUpdateSlot]
  );

  const handlePickHandCard = (skillId: string, handIdx: number) => {
    if (Date.now() < suppressClickUntilRef.current) return;
    if (room.phase !== 'PLANNING' || !me || !me.alive || me.ready) return;
    if (selectedHandIndices.has(handIdx)) return;
    setHoveredHandSkillId(null);
    assignSkillToSlot(activeSlotIndex, skillId);
  };

  const handleTargetEnemySlot = useCallback(
    (enemyId: string, enemySlotIdx: 0 | 1, forSlotIndex?: 0 | 1) => {
      if (room.phase !== 'PLANNING' || !me || !me.alive || me.ready) return;
      if (enemyId === me.id) return;
      const slotIdx = forSlotIndex ?? activeSlotIndex;
      const currentSlot = me.slots[slotIdx];
      const nextExtras = buildExtraTargets(
        currentSlot.selectedSkillId,
        enemyId,
        (currentSlot.extraTargets ?? []).filter((t) => t.playerId !== enemyId)
      );
      onUpdateSlot(
        slotIdx,
        currentSlot.selectedSkillId,
        enemyId,
        enemySlotIdx,
        nextExtras
      );
    },
    [room.phase, me, activeSlotIndex, buildExtraTargets, onUpdateSlot]
  );

  const handleTapEnemyCard = (enemy: PlayerState) => {
    if (Date.now() < suppressClickUntilRef.current) return;
    if (room.phase !== 'PLANNING' || !me || !me.alive || me.ready) return;
    if (enemy.id === me.id || !enemy.alive) return;

    const currentSlot = me.slots[activeSlotIndex];
    const sk = currentSlot.selectedSkillId
      ? config.skills[currentSlot.selectedSkillId]
      : null;
    const weight = Math.max(1, Math.min(8, sk?.attackWeight ?? 1));

    if (weight > 1 && currentSlot.targetPlayerId) {
      const currentExtras = currentSlot.extraTargets ?? [];
      if (currentSlot.targetPlayerId === enemy.id) {
        const nextEnemySlot: 0 | 1 =
          currentSlot.targetSlotIndex === 0 ? 1 : 0;
        onUpdateSlot(
          activeSlotIndex,
          currentSlot.selectedSkillId,
          enemy.id,
          nextEnemySlot,
          currentExtras
        );
        return;
      }

      const alreadyExtraIdx = currentExtras.findIndex(
        (t) => t.playerId === enemy.id
      );
      if (alreadyExtraIdx !== -1) {
        const filtered = currentExtras.filter((t) => t.playerId !== enemy.id);
        onUpdateSlot(
          activeSlotIndex,
          currentSlot.selectedSkillId,
          currentSlot.targetPlayerId,
          currentSlot.targetSlotIndex,
          filtered
        );
        return;
      }

      const maxExtra = weight - 1;
      const nextExtras =
        currentExtras.length < maxExtra
          ? [...currentExtras, { playerId: enemy.id, slotIndex: 0 as const }]
          : [
              ...currentExtras.slice(0, Math.max(0, maxExtra - 1)),
              { playerId: enemy.id, slotIndex: 0 as const },
            ];
      onUpdateSlot(
        activeSlotIndex,
        currentSlot.selectedSkillId,
        currentSlot.targetPlayerId,
        currentSlot.targetSlotIndex,
        nextExtras
      );
      return;
    }

    const nextEnemySlot: 0 | 1 =
      currentSlot.targetPlayerId === enemy.id &&
      currentSlot.targetSlotIndex === 0
        ? 1
        : 0;
    handleTargetEnemySlot(enemy.id, nextEnemySlot);
  };

  const handleClearSlot = (slotIdx: 0 | 1) => {
    if (room.phase !== 'PLANNING' || !me || !me.alive || me.ready) return;
    onUpdateSlot(slotIdx, null, null, null, []);
    setActiveSlotIndex(slotIdx);
  };

  const handleToggleReady = () => {
    if (room.phase !== 'PLANNING' || !me || !me.alive) return;
    if (!me.ready) {
      for (const slot of me.slots) {
        if (slot.selectedSkillId) {
          const resolved = resolveValidTarget(
            slot.targetPlayerId,
            slot.targetSlotIndex
          );
          if (
            resolved.playerId !== slot.targetPlayerId ||
            resolved.slotIndex !== slot.targetSlotIndex
          ) {
            onUpdateSlot(
              slot.slotIndex,
              slot.selectedSkillId,
              resolved.playerId,
              resolved.slotIndex,
              buildExtraTargets(
                slot.selectedSkillId,
                resolved.playerId,
                slot.extraTargets ?? []
              )
            );
          }
        }
      }
    }
    onSetReady(!me.ready);
  };

  // Unified pointer drag-and-drop listeners (works for Mouse & Mobile Touch)
  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const current = dragRef.current;
      if (!current) return;

      const dx = e.clientX - current.startX;
      const dy = e.clientY - current.startY;
      const dist = Math.hypot(dx, dy);
      const active = current.active || dist > 8;

      const updated: DragPayload = {
        ...current,
        curX: e.clientX,
        curY: e.clientY,
        active,
      };
      dragRef.current = updated;
      setDragState(updated);

      if (active) {
        setHoverDrop(hitTestDropTarget(e.clientX, e.clientY, current.kind));
      }
    };

    const handlePointerEnd = (e: PointerEvent) => {
      const current = dragRef.current;
      if (!current) return;
      dragRef.current = null;

      if (current.active) {
        suppressClickUntilRef.current = Date.now() + 140;
        const drop = hitTestDropTarget(e.clientX, e.clientY, current.kind);
        if (drop && me && room.phase === 'PLANNING' && me.alive && !me.ready) {
          if (current.kind === 'hand_skill') {
            if (drop.kind === 'enemy') {
              const chosenSlot: 0 | 1 = !me.slots[activeSlotIndex].selectedSkillId
                ? activeSlotIndex
                : !me.slots[0].selectedSkillId
                  ? 0
                  : !me.slots[1].selectedSkillId
                    ? 1
                    : activeSlotIndex;
              assignSkillToSlot(
                chosenSlot,
                current.skillId,
                drop.playerId,
                drop.slotIndex ?? 0
              );
            } else if (drop.kind === 'my_slot') {
              assignSkillToSlot(drop.slotIndex, current.skillId);
            }
          } else if (current.kind === 'slot_target' && drop.kind === 'enemy') {
            setActiveSlotIndex(current.slotIndex);
            handleTargetEnemySlot(
              drop.playerId,
              drop.slotIndex ?? 0,
              current.slotIndex
            );
          }
        }
      }

      setDragState(null);
      setHoverDrop(null);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerEnd);
    window.addEventListener('pointercancel', handlePointerEnd);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerEnd);
      window.removeEventListener('pointercancel', handlePointerEnd);
    };
  }, [
    me,
    room.phase,
    activeSlotIndex,
    assignSkillToSlot,
    handleTargetEnemySlot,
  ]);

  const startHandSkillDrag = (
    e: React.PointerEvent,
    skillId: string,
    handIdx: number
  ) => {
    if (room.phase !== 'PLANNING' || !me || !me.alive || me.ready) return;
    if (selectedHandIndices.has(handIdx)) return;
    const sk = config.skills[skillId];
    if (!sk) return;

    const payload: DragPayload = {
      kind: 'hand_skill',
      skillId,
      handIdx,
      skillName: sk.name,
      powerLabel: `${sk.basePower} ${sk.coinPower >= 0 ? `+${sk.coinPower}` : sk.coinPower}×${sk.coinCount}`,
      sinColor: SIN_COLORS[sk.affinity].primary,
      startX: e.clientX,
      startY: e.clientY,
      curX: e.clientX,
      curY: e.clientY,
      active: false,
    };
    dragRef.current = payload;
    setDragState(payload);
  };

  const startSlotTargetDrag = (
    e: React.PointerEvent,
    slotIndex: 0 | 1,
    immediate = false
  ) => {
    if (room.phase !== 'PLANNING' || !me || !me.alive || me.ready) return;
    if (immediate) {
      e.stopPropagation();
    }
    setActiveSlotIndex(slotIndex);

    const payload: DragPayload = {
      kind: 'slot_target',
      slotIndex,
      startX: e.clientX,
      startY: e.clientY,
      curX: e.clientX,
      curY: e.clientY,
      active: immediate,
    };
    dragRef.current = payload;
    setDragState(payload);
  };

  const hasAtLeastOneSkill = Boolean(
    me &&
      me.alive &&
      (me.slots[0].selectedSkillId || me.slots[1].selectedSkillId)
  );
  const bothSlotsConfigured = Boolean(
    me &&
      me.slots[0].selectedSkillId &&
      me.slots[0].targetPlayerId &&
      me.slots[1].selectedSkillId &&
      me.slots[1].targetPlayerId
  );

  const humanReadyCount = room.players.filter(
    (p) => !p.isBot && p.alive && p.ready
  ).length;
  const humanTotalCount = room.players.filter(
    (p) => !p.isBot && p.alive
  ).length;

  const isDraggingActive = Boolean(dragState?.active);

  const renderCombatantCard = (player: PlayerState, flank: 'left' | 'right') => {
    const isMe = player.id === yourPlayerId;
    const isEnemy = !isMe;
    const canTargetEnemy =
      isEnemy &&
      room.phase === 'PLANNING' &&
      player.alive &&
      Boolean(me?.alive && !me.ready);

    const isTargetedByActiveCard =
      canTargetEnemy &&
      me?.slots[activeSlotIndex].targetPlayerId === player.id;

    const isExtraTargetedByActive =
      canTargetEnemy &&
      Boolean(
        me?.slots[activeSlotIndex].extraTargets?.some(
          (t) => t.playerId === player.id
        )
      );

    const isEnemyDropHovered =
      isDraggingActive &&
      hoverDrop?.kind === 'enemy' &&
      hoverDrop.playerId === player.id;

    const animState: 'idle' | 'staggered' | 'dead' = !player.alive
      ? 'dead'
      : player.staggered
        ? 'staggered'
        : 'idle';

    const hpPct = Math.max(0, Math.min(100, (player.hp / player.maxHp) * 100));
    const staggerPct = Math.max(
      0,
      Math.min(100, (player.staggerThreshold / player.maxHp) * 100)
    );

    const playerConfig = player.isBot
      ? room.config
      : getPlayerConfig(room, player.id);
    const activeStatuses = STATUS_ORDER.filter(
      (k) => player.statuses[k].potency > 0 || player.statuses[k].count > 0
    );
    const res = player.resistances ?? DEFAULT_RESISTANCES;

    return (
      <div
        key={player.id}
        data-drop-enemy-id={canTargetEnemy ? player.id : undefined}
        onClick={() => {
          if (Date.now() < suppressClickUntilRef.current) return;
          if (canTargetEnemy) handleTapEnemyCard(player);
          if (isEnemy) setInspectedPlayerId(player.id);
        }}
        className={`relative rounded transition-all ${
          isMobile ? 'p-1.5' : isDenseFlank ? 'p-2' : 'p-2.5'
        } ${
          isMe ? 'bg-[#260d12]/95' : 'bg-[#16080b]/92'
        } ${
          isEnemy ? 'cursor-pointer hover:bg-[#220a0f]' : ''
        } ${
          isEnemyDropHovered
            ? 'ring-2 ring-[#facc15] bg-[#2f0f15]'
            : isTargetedByActiveCard
              ? 'ring-1 ring-[#eab308]/75'
              : isExtraTargetedByActive
                ? 'ring-1 ring-[#f97316]/80'
                : ''
        } ${!player.alive ? 'opacity-40' : ''}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-1 mb-1">
          <div className="flex items-center gap-1 min-w-0">
            <span className="text-[11px] sm:text-xs font-semibold text-[#f5ebd6] truncate">
              {player.name}
            </span>
            {isMe && (
              <span className="text-[10px] sm:text-[11px] font-semibold text-[#facc15] shrink-0">
                (You)
              </span>
            )}
            {isExtraTargetedByActive && !isTargetedByActiveCard && (
              <span className="text-[10px] font-mono-tabular font-semibold text-[#fb923c] shrink-0">
                AoE
              </span>
            )}
          </div>

          <div className="flex items-center flex-wrap gap-1 shrink-0">
            {player.slots.map((slot) => {
              const sKey = `${player.id}:${slot.slotIndex}`;
              const skill = slot.selectedSkillId
                ? playerConfig.skills[slot.selectedSkillId]
                : null;
              const isSelectedMySlot = isMe && activeSlotIndex === slot.slotIndex;
              const isTargetedByActive =
                !isMe &&
                me &&
                me.slots[activeSlotIndex].targetPlayerId === player.id &&
                me.slots[activeSlotIndex].targetSlotIndex === slot.slotIndex;

              const isSlotDropHovered =
                isDraggingActive &&
                ((hoverDrop?.kind === 'enemy' &&
                  hoverDrop.playerId === player.id &&
                  hoverDrop.slotIndex === slot.slotIndex) ||
                  (isMe &&
                    hoverDrop?.kind === 'my_slot' &&
                    hoverDrop.slotIndex === slot.slotIndex));

              const sinColor = skill
                ? SIN_COLORS[skill.affinity].primary
                : '#7f1d1d';

              const slotText = isMobile
                ? skill
                  ? skill.name.slice(0, 5)
                  : `S${slot.slotIndex + 1}`
                : skill
                  ? skill.name.slice(0, 9) + (skill.name.length > 9 ? '…' : '')
                  : `Slot ${slot.slotIndex + 1}`;

              return (
                <button
                  key={sKey}
                  ref={(el) => {
                    slotRefs.current[sKey] = el;
                  }}
                  type="button"
                  data-drop-enemy-slot={canTargetEnemy ? slot.slotIndex : undefined}
                  data-player-id={canTargetEnemy ? player.id : undefined}
                  data-drop-my-slot={isMe ? slot.slotIndex : undefined}
                  disabled={!player.alive || room.phase !== 'PLANNING'}
                  onMouseEnter={() => {
                    if (isEnemy && player.alive && room.phase === 'PLANNING') {
                      setHoveredEnemySlot({
                        playerId: player.id,
                        slotIndex: slot.slotIndex,
                      });
                    }
                  }}
                  onMouseLeave={() => {
                    if (isEnemy) {
                      setHoveredEnemySlot((prev) =>
                        prev &&
                        prev.playerId === player.id &&
                        prev.slotIndex === slot.slotIndex
                          ? null
                          : prev
                      );
                    }
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (Date.now() < suppressClickUntilRef.current) return;
                    if (isMe) {
                      setActiveSlotIndex(slot.slotIndex);
                    } else {
                      handleTargetEnemySlot(player.id, slot.slotIndex);
                    }
                  }}
                  className={`relative px-1.5 py-0.5 rounded text-[10px] font-mono-tabular flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                    isSlotDropHovered
                      ? 'ring-2 ring-[#fef08a] bg-[#eab308] text-[#080607] font-bold'
                      : isSelectedMySlot
                        ? 'bg-[#eab308] text-[#080607] font-bold'
                        : isTargetedByActive
                          ? 'bg-[#991b1b] text-[#fef08a]'
                          : 'bg-[#0c0607] text-[#e8d9cb] hover:bg-[#381219]'
                  }`}
                >
                  <span className="opacity-75">S{slot.speed}</span>
                  <span
                    className="w-1.5 h-1.5 rounded-full"
                    style={{
                      backgroundColor: isSelectedMySlot ? '#080607' : sinColor,
                    }}
                  />
                  <span>{slotText}</span>
                  {!isMe && room.phase === 'PLANNING' && player.alive && (
                    <Crosshair className="w-2.5 h-2.5 opacity-80" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div
          className={`relative flex items-center justify-between gap-1.5 sm:gap-2.5 ${
            isMobile ? 'min-h-[34px]' : isDenseFlank ? 'min-h-[52px]' : 'min-h-[72px]'
          } ${flank === 'right' ? 'flex-row-reverse' : 'flex-row'}`}
        >
          <div className="relative shrink-0">
            <FighterSprite
              sprite={player.sprite}
              name={player.name}
              teamColor={player.teamColor}
              facing={flank === 'left' ? 'right' : 'left'}
              animState={animState}
              size={spriteSize}
            />
          </div>

          <div className="flex-1 min-w-0">
            <div className="space-y-0.5 sm:space-y-1 text-[10px] sm:text-[11px]">
              <div className="flex items-center justify-between text-[#f5ebd6] font-mono-tabular gap-1">
                <span className="truncate">
                  {player.hp}/{player.maxHp}
                  <span className="hidden sm:inline">
                    {' '}· Stg {player.staggerThreshold}
                  </span>
                </span>
                <span
                  className={`shrink-0 ${
                    player.sp >= 0 ? 'text-[#fde047]' : 'text-[#f87171]'
                  }`}
                >
                  SP {player.sp >= 0 ? `+${player.sp}` : player.sp}
                </span>
              </div>

              <div className="relative h-1.5 sm:h-2 rounded-sm bg-[#090607] overflow-hidden">
                <div
                  className="h-full transition-all duration-300"
                  style={{
                    width: `${hpPct}%`,
                    backgroundColor: player.staggered ? '#eab308' : '#b91c1c',
                  }}
                />
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-[#fef08a]"
                  style={{ left: `${staggerPct}%` }}
                  title={`Stagger Threshold: ${player.staggerThreshold} HP`}
                />
              </div>

              <div className="flex items-center justify-between gap-1 text-[9px] sm:text-[10px] text-[#cbb5a2]">
                <span className="shrink-0">
                  {!player.alive
                    ? 'KO'
                    : player.staggered
                      ? 'Staggered'
                      : !player.connected && !player.isBot
                        ? 'Reconnecting...'
                        : player.ready
                          ? 'Ready'
                          : 'Plan'}
                </span>

                <div className="flex items-center flex-wrap justify-end gap-x-1 gap-y-0 font-mono-tabular truncate">
                  {activeStatuses.length > 0 ? (
                    activeStatuses.slice(0, isMobile ? 2 : 5).map((key) => {
                      const st = player.statuses[key];
                      const meta = STATUS_META[key];
                      return (
                        <span
                          key={key}
                          style={{ color: meta.color }}
                          title={meta.summary}
                        >
                          {meta.label} {st.potency}/{st.count}
                        </span>
                      );
                    })
                  ) : (
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className={
                          res.slash >= 1.5
                            ? 'text-[#f87171]'
                            : res.slash <= 0.75
                              ? 'text-[#38bdf8]'
                              : ''
                        }
                      >
                        S {res.slash}x
                      </span>
                      <span
                        className={
                          res.pierce >= 1.5
                            ? 'text-[#f87171]'
                            : res.pierce <= 0.75
                              ? 'text-[#38bdf8]'
                              : ''
                        }
                      >
                        P {res.pierce}x
                      </span>
                      <span
                        className={
                          res.blunt >= 1.5
                            ? 'text-[#f87171]'
                            : res.blunt <= 0.75
                              ? 'text-[#38bdf8]'
                              : ''
                        }
                      >
                        B {res.blunt}x
                      </span>
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-1.5 sm:gap-2.5 flex-1 min-h-0">
      <div className="flex items-center justify-between gap-2 px-2 py-1 sm:px-3 sm:py-1.5 rounded bg-[#16080b] shrink-0">
        <div className="flex items-center gap-1.5 sm:gap-2.5 text-[11px] sm:text-xs text-[#e8d9cb] font-mono-tabular min-w-0 truncate">
          <span className="font-semibold text-[#facc15]">
            R{room.round}/{room.maxRounds}
          </span>
          <span aria-hidden="true">·</span>
          <span>T{room.turn}</span>
          <span aria-hidden="true">·</span>
          <span className="hidden sm:inline">Room {room.roomId}</span>
          <span className="hidden sm:inline" aria-hidden="true">·</span>
          <span className="truncate">
            {room.phase === 'COMBAT'
              ? 'Clashing'
              : `${humanReadyCount}/${humanTotalCount} Ready`}
          </span>
        </div>

        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowAllArrows((v) => !v)}
            className="px-2 py-1 rounded text-[11px] sm:text-xs font-medium bg-[#290e13] hover:bg-[#3b141b] text-[#f5ebd6] inline-flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            {showAllArrows ? (
              <Eye className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
            ) : (
              <EyeOff className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
            )}
            <span className="hidden sm:inline">
              {showAllArrows ? 'All Arrows' : 'My Arrows'}
            </span>
            <span className="sm:hidden">{showAllArrows ? 'All' : 'Mine'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            className="px-2 py-1 rounded text-[11px] sm:text-xs font-medium bg-[#290e13] hover:bg-[#3b141b] text-[#f5ebd6] inline-flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            {muted ? (
              <VolumeX className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
            ) : (
              <Volume2 className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
            )}
            <span>{muted ? 'Mute' : 'SFX'}</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenEditor('skills')}
            className="hidden sm:inline-flex px-2.5 py-1 rounded text-xs font-medium bg-[#290e13] hover:bg-[#3b141b] text-[#facc15] whitespace-nowrap shrink-0"
          >
            Edit Skills & Media
          </button>
        </div>
      </div>

      {/* Clash Odds Top GUI (Planning Phase) */}
      {room.phase === 'PLANNING' && me && me.alive && (() => {
        const mySlot = me.slots[activeSlotIndex];

        // Determine left (your) skill: dragged hand skill > hovered hand skill > active slot skill
        const isDraggingSkillToEnemy = Boolean(
          dragState?.active &&
            dragState.kind === 'hand_skill' &&
            hoverDrop?.kind === 'enemy'
        );
        const isHoveringHandSkill = Boolean(!dragState?.active && hoveredHandSkillId);
        const leftSkillId =
          isDraggingSkillToEnemy && dragState?.kind === 'hand_skill'
            ? dragState.skillId
            : isHoveringHandSkill
              ? hoveredHandSkillId
              : mySlot.selectedSkillId;
        const leftSkill = leftSkillId ? config.skills[leftSkillId] ?? null : null;

        // Determine right (opponent) player & slot: drag hover > pointer hover > active slot pairing/target
        let oppPlayer: PlayerState | undefined;
        let oppSlotIdx: 0 | 1 | null = null;
        let previewSource: 'drag' | 'hover' | 'assigned' = isHoveringHandSkill
          ? 'hover'
          : 'assigned';

        if (dragState?.active && hoverDrop?.kind === 'enemy') {
          oppPlayer = room.players.find(
            (p) => p.id === hoverDrop.playerId && p.alive
          );
          oppSlotIdx = hoverDrop.slotIndex ?? 0;
          previewSource = 'drag';
        } else if (hoveredEnemySlot) {
          oppPlayer = room.players.find(
            (p) => p.id === hoveredEnemySlot.playerId && p.alive
          );
          oppSlotIdx = hoveredEnemySlot.slotIndex;
          previewSource = 'hover';
        } else {
          // Check planned clash pairing involving active slot first
          const activeClash = plannedPairings.find(
            (pair) =>
              pair.kind === 'clash' &&
              ((pair.left.playerId === me.id &&
                pair.left.slotIndex === activeSlotIndex) ||
                (pair.rightPlayerId === me.id &&
                  pair.rightSlotIndex === activeSlotIndex))
          );

          if (activeClash) {
            if (activeClash.left.playerId === me.id) {
              oppPlayer = room.players.find(
                (p) => p.id === activeClash.rightPlayerId && p.alive
              );
              oppSlotIdx = activeClash.rightSlotIndex;
            } else {
              oppPlayer = room.players.find(
                (p) => p.id === activeClash.left.playerId && p.alive
              );
              oppSlotIdx = activeClash.left.slotIndex;
            }
          } else if (mySlot.targetPlayerId) {
            oppPlayer = room.players.find(
              (p) => p.id === mySlot.targetPlayerId && p.alive
            );
            oppSlotIdx = mySlot.targetSlotIndex ?? 0;
          }
        }

        const oppSlot =
          oppPlayer && oppSlotIdx !== null ? oppPlayer.slots[oppSlotIdx] : null;
        const oppConfig = oppPlayer
          ? oppPlayer.isBot
            ? room.config
            : getPlayerConfig(room, oppPlayer.id)
          : null;
        const rightSkill =
          oppSlot?.selectedSkillId && oppConfig
            ? oppConfig.skills[oppSlot.selectedSkillId] ?? null
            : null;

        // Check whether this matchup is an actual clash or unopposed
        let engagementKind: 'clash' | 'unopposed' | 'staggered' | 'pending' = 'pending';
        if (oppPlayer && oppSlot) {
          if (oppPlayer.staggered) {
            engagementKind = 'staggered';
          } else if (previewSource !== 'assigned') {
            const oppTargetsMe =
              oppSlot.targetPlayerId === me.id &&
              oppSlot.targetSlotIndex === activeSlotIndex;
            engagementKind =
              oppTargetsMe || mySlot.speed >= oppSlot.speed ? 'clash' : 'unopposed';
          } else {
            const planned = plannedPairings.find(
              (pair) =>
                (pair.left.playerId === me.id &&
                  pair.left.slotIndex === activeSlotIndex) ||
                (pair.kind === 'clash' &&
                  pair.rightPlayerId === me.id &&
                  pair.rightSlotIndex === activeSlotIndex)
            );
            engagementKind =
              planned?.kind === 'clash'
                ? 'clash'
                : leftSkill
                  ? 'unopposed'
                  : 'pending';
          }
        }

        const odds =
          leftSkill && rightSkill && oppPlayer
            ? calculateClashOddsPreview({
                leftSkill,
                leftPlayer: me,
                rightSkill,
                rightPlayer: oppPlayer,
                balanceLimits: room.config.balanceLimits,
              })
            : null;

        const leftSoloBounds =
          !odds && leftSkill
            ? getSkillClashBounds(
                leftSkill,
                me,
                oppPlayer ?? null,
                room.config.balanceLimits
              )
            : null;

        const rightSoloBounds =
          !odds && rightSkill && oppPlayer
            ? getSkillClashBounds(
                rightSkill,
                oppPlayer,
                me,
                room.config.balanceLimits
              )
            : null;

        const leftMin = odds ? odds.leftMinPower : leftSoloBounds?.minPower ?? null;
        const leftMax = odds ? odds.leftMaxPower : leftSoloBounds?.maxPower ?? null;
        const rightMin = odds ? odds.rightMinPower : rightSoloBounds?.minPower ?? null;
        const rightMax = odds ? odds.rightMaxPower : rightSoloBounds?.maxPower ?? null;

        const verdictStyles: Record<
          ClashVerdict,
          { box: string; text: string; sub: string }
        > = {
          dominating: {
            box: 'bg-[#2c2106] border-[#facc15]/60',
            text: 'text-[#fde047]',
            sub: 'text-[#fef08a]/85',
          },
          favored: {
            box: 'bg-[#08241b] border-[#34d399]/55',
            text: 'text-[#6ee7b7]',
            sub: 'text-[#a7f3d0]/80',
          },
          neutral: {
            box: 'bg-[#221216] border-[#cbb5a2]/40',
            text: 'text-[#f5ebd6]',
            sub: 'text-[#d8c7b8]',
          },
          struggling: {
            box: 'bg-[#2d1407] border-[#fb923c]/55',
            text: 'text-[#fdba74]',
            sub: 'text-[#fed7aa]/80',
          },
          hopeless: {
            box: 'bg-[#360b11] border-[#ef4444]/60',
            text: 'text-[#fca5a5]',
            sub: 'text-[#fecaca]/80',
          },
        };

        const activeStyle = odds
          ? verdictStyles[odds.verdict]
          : engagementKind === 'staggered' && leftSkill
            ? verdictStyles.dominating
            : {
                box: 'bg-[#1a0a0d] border-[#3a161c]',
                text: 'text-[#cbb5a2]',
                sub: 'text-[#9e857a]',
              };

        const centerHeadline = odds
          ? odds.verdictLabel
          : engagementKind === 'staggered' && leftSkill
            ? 'Dominating'
            : !leftSkill
              ? 'No Skill'
              : !oppPlayer
                ? 'No Target'
                : 'Unopposed';

        const centerMeta = odds
          ? `${odds.winPercent}% · ${
              engagementKind === 'clash'
                ? 'Clash'
                : engagementKind === 'staggered'
                  ? 'Staggered'
                  : 'Unopposed'
            }${previewSource !== 'assigned' ? ' · Preview' : ''}`
          : engagementKind === 'staggered' && leftSkill
            ? '100% · Target Staggered'
            : !leftSkill
              ? 'Equip skill below'
              : !oppPlayer
                ? 'Select target'
                : 'Enemy skill hidden';

        return (
          <div className="rounded bg-[#140709] border border-[#321218] px-2 py-1 sm:px-3 sm:py-1.5 shrink-0">
            <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1.5 sm:gap-3">
              {/* Left Side: Your Skill + Min/Max Clash Power */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-0.5 sm:gap-2.5 min-w-0">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{
                        backgroundColor: leftSkill
                          ? SIN_COLORS[leftSkill.affinity].primary
                          : '#5c232b',
                      }}
                    />
                    <span className="text-[11px] sm:text-xs font-semibold text-[#f5ebd6] truncate">
                      {leftSkill ? leftSkill.name : `Your Slot ${activeSlotIndex + 1}`}
                    </span>
                  </div>
                  <div className="hidden sm:flex items-center gap-1.5 text-[10px] text-[#cbb5a2] font-mono-tabular">
                    <span>You · S{activeSlotIndex + 1}</span>
                    {leftSkill && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="capitalize">{leftSkill.attackType}</span>
                        <span aria-hidden="true">·</span>
                        <span>{leftSkill.coinCount}c</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 sm:gap-2 bg-[#0b0506] border border-[#2a1014] rounded px-1.5 py-0.5 sm:px-2.5 sm:py-1 shrink-0 self-start sm:self-auto">
                  <div className="text-center leading-tight">
                    <div className="text-[8px] sm:text-[9px] text-[#a88b7f] font-mono-tabular">
                      MIN
                    </div>
                    <div className="text-xs sm:text-sm font-bold font-mono-tabular text-[#e8d9cb]">
                      {leftMin !== null ? leftMin : '—'}
                    </div>
                  </div>
                  <span className="text-[#6d454c] text-xs font-mono-tabular">/</span>
                  <div className="text-center leading-tight">
                    <div className="text-[8px] sm:text-[9px] text-[#a88b7f] font-mono-tabular">
                      MAX
                    </div>
                    <div className="text-xs sm:text-sm font-bold font-mono-tabular text-[#facc15]">
                      {leftMax !== null ? leftMax : '—'}
                    </div>
                  </div>
                </div>
              </div>

              {/* Center: Clash Odds Verdict + Quick S1/S2 Switch */}
              <div
                className={`rounded border px-2 py-0.5 sm:px-3.5 sm:py-1 text-center min-w-[116px] sm:min-w-[178px] shrink-0 transition-colors ${activeStyle.box}`}
              >
                <div className="flex items-center justify-center gap-1 mb-0.5">
                  {([0, 1] as const).map((sIdx) => (
                    <button
                      key={sIdx}
                      type="button"
                      onClick={() => setActiveSlotIndex(sIdx)}
                      className={`px-1.5 py-0 rounded text-[9px] font-mono-tabular font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        activeSlotIndex === sIdx
                          ? 'bg-[#eab308] text-[#080607]'
                          : 'bg-[#0c0507]/80 text-[#cbb5a2] hover:text-[#fef08a]'
                      }`}
                    >
                      S{sIdx + 1}
                    </button>
                  ))}
                  <span
                    className={`text-[9px] sm:text-[10px] font-mono-tabular whitespace-nowrap ${activeStyle.sub}`}
                  >
                    {centerMeta}
                  </span>
                </div>
                <div
                  className={`font-display text-xs sm:text-sm font-bold tracking-tight leading-tight whitespace-nowrap ${activeStyle.text}`}
                >
                  {centerHeadline}
                </div>
              </div>

              {/* Right Side: Target / Opponent Skill + Min/Max Clash Power */}
              <div className="flex flex-col sm:flex-row-reverse sm:items-center justify-between gap-0.5 sm:gap-2.5 min-w-0">
                <div className="min-w-0 text-right">
                  <div className="flex items-center justify-end gap-1.5 min-w-0">
                    <span className="text-[11px] sm:text-xs font-semibold text-[#f5ebd6] truncate">
                      {rightSkill
                        ? rightSkill.name
                        : oppPlayer
                          ? `${oppPlayer.name} S${(oppSlotIdx ?? 0) + 1}`
                          : 'Target Skill'}
                    </span>
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{
                        backgroundColor: rightSkill
                          ? SIN_COLORS[rightSkill.affinity].primary
                          : '#5c232b',
                      }}
                    />
                  </div>
                  <div className="hidden sm:flex items-center justify-end gap-1.5 text-[10px] text-[#cbb5a2] font-mono-tabular">
                    {oppPlayer ? (
                      <>
                        <span className="truncate max-w-[110px]">
                          {oppPlayer.name}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>S{(oppSlotIdx ?? 0) + 1}</span>
                        {rightSkill && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{rightSkill.coinCount}c</span>
                          </>
                        )}
                      </>
                    ) : (
                      <span>No target selected</span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 sm:gap-2 bg-[#0b0506] border border-[#2a1014] rounded px-1.5 py-0.5 sm:px-2.5 sm:py-1 shrink-0 self-end sm:self-auto">
                  <div className="text-center leading-tight">
                    <div className="text-[8px] sm:text-[9px] text-[#a88b7f] font-mono-tabular">
                      MIN
                    </div>
                    <div className="text-xs sm:text-sm font-bold font-mono-tabular text-[#e8d9cb]">
                      {rightMin !== null ? rightMin : '—'}
                    </div>
                  </div>
                  <span className="text-[#6d454c] text-xs font-mono-tabular">/</span>
                  <div className="text-center leading-tight">
                    <div className="text-[8px] sm:text-[9px] text-[#a88b7f] font-mono-tabular">
                      MAX
                    </div>
                    <div className="text-xs sm:text-sm font-bold font-mono-tabular text-[#f87171]">
                      {rightMax !== null ? rightMax : '—'}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Main Battle Stage or Cutscene Theater */}
      {room.phase === 'COMBAT' && activeResolution ? (
        <ClashCutsceneTheater
          resolution={activeResolution}
          players={room.players}
          config={config}
          defaultConfig={room.config}
          playerConfigs={room.playerConfigs}
          muted={muted}
          onSkip={onSkipCombat}
        />
      ) : (
        <div
          ref={stageRef}
          className="relative rounded overflow-hidden p-1.5 sm:p-3 bg-[#0e0608] flex-1 min-h-0 flex flex-col justify-center"
        >
          {config.arenaBackgroundUrl && (
            <>
              <img
                src={config.arenaBackgroundUrl}
                alt="Uploaded arena backdrop"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover opacity-40"
              />
              <div className="absolute inset-0 bg-gradient-to-b from-[#080607]/75 via-[#080607]/55 to-[#080607]/85" />
            </>
          )}

          <svg className="pointer-events-none absolute inset-0 w-full h-full z-20">
            <defs>
              <marker
                id="arrow-clash"
                viewBox="0 0 10 10"
                refX="7"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#facc15" />
              </marker>
              <marker
                id="arrow-onesided"
                viewBox="0 0 10 10"
                refX="7"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#dc2626" />
              </marker>
              <marker
                id="arrow-aoe"
                viewBox="0 0 10 10"
                refX="7"
                refY="5"
                markerWidth="5"
                markerHeight="5"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#f97316" />
              </marker>
            </defs>

            {room.players.map((p) =>
              p.slots.map((slot) => {
                if (
                  !p.alive ||
                  !slot.targetPlayerId ||
                  slot.targetSlotIndex === null
                ) {
                  return null;
                }
                if (!showAllArrows && p.id !== yourPlayerId) return null;

                const fromKey = `${p.id}:${slot.slotIndex}`;
                const toKey = `${slot.targetPlayerId}:${slot.targetSlotIndex}`;
                const from = slotCoords[fromKey];
                const to = slotCoords[toKey];
                if (!from || !to) return null;

                const isClash = plannedPairings.some(
                  (pair) =>
                    pair.kind === 'clash' &&
                    ((pair.left.playerId === p.id &&
                      pair.left.slotIndex === slot.slotIndex) ||
                      (pair.rightPlayerId === p.id &&
                        pair.rightSlotIndex === slot.slotIndex))
                );

                const midX = (from.x + to.x) / 2;
                const midY = Math.min(from.y, to.y) - 48;
                const strokeColor = isClash ? '#facc15' : '#dc2626';

                const pConf = p.isBot ? room.config : getPlayerConfig(room, p.id);
                const slSk = slot.selectedSkillId
                  ? pConf.skills[slot.selectedSkillId]
                  : null;
                const maxExtra = Math.max(
                  0,
                  Math.min(7, (slSk?.attackWeight ?? 1) - 1)
                );
                const extraList = (slot.extraTargets ?? []).slice(0, maxExtra);

                return (
                  <g key={`${fromKey}->${toKey}`}>
                    <path
                      d={`M ${from.x} ${from.y} Q ${midX} ${midY} ${to.x} ${to.y}`}
                      fill="none"
                      stroke={strokeColor}
                      strokeWidth={p.id === yourPlayerId ? 2.5 : 1.5}
                      strokeDasharray={isClash ? undefined : '5 4'}
                      strokeOpacity={p.id === yourPlayerId ? 0.95 : 0.45}
                      markerEnd={
                        isClash ? 'url(#arrow-clash)' : 'url(#arrow-onesided)'
                      }
                    />
                    {extraList.map((ext) => {
                      const extTo = slotCoords[`${ext.playerId}:${ext.slotIndex}`];
                      if (!extTo) return null;
                      const extMidX = (from.x + extTo.x) / 2;
                      const extMidY = Math.min(from.y, extTo.y) - 28;
                      return (
                        <path
                          key={`${fromKey}->ext-${ext.playerId}`}
                          d={`M ${from.x} ${from.y} Q ${extMidX} ${extMidY} ${extTo.x} ${extTo.y}`}
                          fill="none"
                          stroke="#f97316"
                          strokeWidth={p.id === yourPlayerId ? 1.8 : 1.2}
                          strokeDasharray="4 4"
                          strokeOpacity={p.id === yourPlayerId ? 0.85 : 0.35}
                          markerEnd="url(#arrow-aoe)"
                        />
                      );
                    })}
                    {p.id === yourPlayerId && (
                      <text
                        x={midX}
                        y={midY + 14}
                        textAnchor="middle"
                        fill={strokeColor}
                        fontSize="10"
                        fontWeight="700"
                        className="font-mono-tabular"
                      >
                        {isClash ? 'CLASH' : 'ONE-SIDED'}
                        {extraList.length > 0 ? ` +${extraList.length} AoE` : ''}
                      </text>
                    )}
                  </g>
                );
              })
            )}
          </svg>

          <div className="relative z-10 grid grid-cols-2 gap-1.5 sm:gap-4 lg:gap-6 items-center">
            <div className={isDenseFlank ? 'space-y-1 sm:space-y-1.5' : 'space-y-2.5'}>
              {leftFlank.map((p) => renderCombatantCard(p, 'left'))}
            </div>
            <div className={isDenseFlank ? 'space-y-1 sm:space-y-1.5' : 'space-y-2.5'}>
              {rightFlank.map((p) => renderCombatantCard(p, 'right'))}
            </div>
          </div>
        </div>
      )}

      {/* Bottom Planning Control Deck */}
      {room.phase === 'PLANNING' && me && (
        <div className="rounded bg-[#16080b] p-2 sm:p-3 space-y-1.5 sm:space-y-2.5 shrink-0">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-1.5 sm:gap-3">
            <div className="grid grid-cols-2 lg:flex lg:flex-wrap items-stretch gap-1.5 sm:gap-2 flex-1">
              {me.slots.map((slot) => {
                const skill = slot.selectedSkillId
                  ? config.skills[slot.selectedSkillId]
                  : null;
                const targetPlayer = room.players.find(
                  (p) => p.id === slot.targetPlayerId
                );
                const isActive = activeSlotIndex === slot.slotIndex;
                const isSlotHovered =
                  isDraggingActive &&
                  hoverDrop?.kind === 'my_slot' &&
                  hoverDrop.slotIndex === slot.slotIndex;

                return (
                  <div
                    key={slot.slotIndex}
                    data-drop-my-slot={slot.slotIndex}
                    onPointerDown={(e) => {
                      if (e.pointerType !== 'touch') {
                        startSlotTargetDrag(e, slot.slotIndex, false);
                      }
                    }}
                    onClick={() => {
                      if (Date.now() < suppressClickUntilRef.current) return;
                      setActiveSlotIndex(slot.slotIndex);
                    }}
                    className={`cursor-pointer rounded px-2 py-1 sm:px-2.5 sm:py-1.5 lg:min-w-[225px] transition-all select-none ${
                      isSlotHovered
                        ? 'ring-2 ring-[#facc15] bg-[#3f161e]'
                        : isActive
                          ? 'bg-[#341118] ring-1 ring-[#eab308]/50'
                          : 'bg-[#220b0f] hover:bg-[#2c0e14]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 text-[10px] sm:text-[11px]">
                      <span className="font-semibold text-[#facc15] whitespace-nowrap">
                        {isMobile ? `S${slot.slotIndex + 1}` : `Slot ${slot.slotIndex + 1}`} · SPD {slot.speed}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {me.alive && !me.ready && (
                          <button
                            type="button"
                            onPointerDown={(e) =>
                              startSlotTargetDrag(e, slot.slotIndex, true)
                            }
                            onClick={(e) => e.stopPropagation()}
                            title="Drag to an enemy card or slot to target"
                            className="touch-none px-1.5 py-0.5 rounded bg-[#140709] hover:bg-[#4a1821] text-[#facc15] inline-flex items-center gap-1 text-[10px] font-medium cursor-grab active:cursor-grabbing"
                          >
                            <Crosshair className="w-3 h-3" />
                            Aim
                          </button>
                        )}
                        {skill && !me.ready && (
                          <button
                            type="button"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleClearSlot(slot.slotIndex);
                            }}
                            className="text-[#cbb5a2] hover:text-[#fef08a] inline-flex items-center gap-0.5"
                            title="Clear slot"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span className="hidden sm:inline">Clear</span>
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="text-[11px] sm:text-xs text-[#f5ebd6] font-medium truncate">
                      {skill
                        ? `${skill.name} (${skill.basePower}${skill.coinPower >= 0 ? `+${skill.coinPower}` : skill.coinPower}×${skill.coinCount}${(skill.attackWeight ?? 1) > 1 ? ` · Wt ${skill.attackWeight}` : ''})`
                        : 'Select skill below'}
                    </div>
                    <div className="text-[10px] text-[#cbb5a2] truncate">
                      {targetPlayer && slot.targetSlotIndex !== null
                        ? `→ ${targetPlayer.name} · S${slot.targetSlotIndex + 1}${
                            (skill?.attackWeight ?? 1) > 1
                              ? ` (+${Math.min(
                                  (skill?.attackWeight ?? 1) - 1,
                                  (slot.extraTargets ?? []).length
                                )}/${(skill?.attackWeight ?? 1) - 1} AoE)`
                              : ''
                          }`
                        : 'Tap enemy or drag Aim'}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between lg:justify-end gap-2 sm:gap-3 shrink-0">
              <div className="text-[11px] text-[#cbb5a2] text-left lg:text-right">
                <span>{selectedHandIndices.size}/2 slotted</span>
                <span className="mx-1" aria-hidden="true">·</span>
                <span>S{activeSlotIndex + 1} active</span>
              </div>
              {!me.alive ? (
                <div className="px-3 py-1.5 rounded bg-[#260c11] text-xs font-semibold text-[#cbb5a2] whitespace-nowrap">
                  Defeated — Spectating
                </div>
              ) : (
                <button
                  type="button"
                  disabled={!hasAtLeastOneSkill && !me.ready}
                  onClick={handleToggleReady}
                  className={`min-h-[38px] sm:min-h-[40px] px-4 py-1.5 sm:px-5 sm:py-2 rounded font-semibold text-xs inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                    me.ready
                      ? 'bg-[#7f1d1d] hover:bg-[#991b1b] text-[#fef08a]'
                      : hasAtLeastOneSkill
                        ? 'bg-[#eab308] hover:bg-[#facc15] text-[#080607]'
                        : 'bg-[#260c11] text-[#7c5d57] cursor-not-allowed'
                  }`}
                >
                  {me.ready ? (
                    <>
                      <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                      {isMobile ? 'Ready (Cancel)' : 'Ready (Tap to Cancel)'}
                    </>
                  ) : (
                    <>
                      <Swords className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                      {bothSlotsConfigured ? 'Ready & Clash' : 'Ready & Clash'}
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          <div className="hidden sm:flex text-[11px] text-[#cbb5a2] items-center justify-between gap-2">
            <span>
              Tap a skill to equip, or drag its grip onto any enemy card to slot &amp; target in one move.
            </span>
          </div>

          <div className="flex gap-1.5 overflow-x-auto pb-0.5 sm:grid sm:grid-cols-3 lg:grid-cols-5 sm:gap-2 sm:overflow-visible sm:pb-0">
            {me.turnHand.map((skillId, idx) => {
              const skill = config.skills[skillId];
              if (!skill) return null;
              const isUsed = selectedHandIndices.has(idx);
              const canDrag = !isUsed && !me.ready && me.alive;

              return (
                <div
                  key={`${skillId}-${idx}`}
                  onMouseEnter={() => {
                    if (canDrag) setHoveredHandSkillId(skillId);
                  }}
                  onMouseLeave={() => {
                    setHoveredHandSkillId((prev) => (prev === skillId ? null : prev));
                  }}
                  onPointerDown={(e) => {
                    if (e.pointerType !== 'touch' && canDrag) {
                      startHandSkillDrag(e, skillId, idx);
                    }
                  }}
                  onClick={() => handlePickHandCard(skillId, idx)}
                  role="button"
                  tabIndex={canDrag ? 0 : -1}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handlePickHandCard(skillId, idx);
                    }
                  }}
                  className={`relative w-[132px] shrink-0 sm:w-auto sm:shrink text-left transition-transform select-none rounded ${
                    isUsed
                      ? 'opacity-35 scale-[0.97] cursor-not-allowed'
                      : 'hover:-translate-y-0.5 cursor-pointer'
                  }`}
                >
                  <SkillBillboard
                    skill={skill}
                    style={config.billboardStyle}
                    compact={isMobile}
                    dense={true}
                  />
                  {canDrag && (
                    <div
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        startHandSkillDrag(e, skillId, idx);
                      }}
                      onClick={(e) => e.stopPropagation()}
                      title="Drag onto an enemy or slot"
                      className="touch-none mt-1 px-2 py-0.5 sm:py-1 rounded bg-[#220b0f] hover:bg-[#381219] text-[10px] text-[#cbb5a2] flex items-center justify-center gap-1 cursor-grab active:cursor-grabbing"
                    >
                      <GripVertical className="w-3 h-3 text-[#facc15]" />
                      {isMobile ? 'Drag' : 'Drag to Target'}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Floating Drag Ghost & Live Targeting Arc */}
      {dragState && dragState.active && (
        <>
          {dragState.kind === 'slot_target' && (
            <svg className="fixed inset-0 w-full h-full pointer-events-none z-50">
              <defs>
                <marker
                  id="live-drag-arrow"
                  viewBox="0 0 10 10"
                  refX="7"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#facc15" />
                </marker>
              </defs>
              <line
                x1={dragState.startX}
                y1={dragState.startY}
                x2={dragState.curX}
                y2={dragState.curY}
                stroke="#facc15"
                strokeWidth="3"
                strokeDasharray="6 4"
                markerEnd="url(#live-drag-arrow)"
              />
            </svg>
          )}

          {dragState.kind === 'hand_skill' && (
            <div
              className="fixed z-50 pointer-events-none px-3 py-2 rounded bg-[#220b0f]/95 ring-2 ring-[#facc15] shadow-lg text-xs text-[#fef08a] max-w-[200px]"
              style={{
                left: dragState.curX,
                top: dragState.curY - 36,
                transform: 'translate(-50%, -50%)',
              }}
            >
              <div className="flex items-center gap-1.5 font-semibold truncate">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: dragState.sinColor }}
                />
                <span className="truncate">{dragState.skillName}</span>
              </div>
              <div className="font-mono-tabular text-[10px] text-[#cbb5a2]">
                {dragState.powerLabel} ·{' '}
                {hoverDrop?.kind === 'enemy'
                  ? 'Drop to slot & target'
                  : hoverDrop?.kind === 'my_slot'
                    ? `Drop into Slot ${hoverDrop.slotIndex + 1}`
                    : 'Drag to enemy or slot'}
              </div>
            </div>
          )}
        </>
      )}

      {/* Opponent Preview Modal (Resistances + Skills) */}
      {(() => {
        const inspected = inspectedPlayerId
          ? room.players.find((p) => p.id === inspectedPlayerId)
          : null;
        if (!inspected) return null;

        const oppConfig = inspected.isBot
          ? room.config
          : getPlayerConfig(room, inspected.id);
        const oppRes = inspected.resistances ?? DEFAULT_RESISTANCES;
        const oppSkills = Object.values(oppConfig.skills);
        const activeStatuses = STATUS_ORDER.filter(
          (k) => inspected.statuses[k].potency > 0 || inspected.statuses[k].count > 0
        );
        const canQuickTarget =
          room.phase === 'PLANNING' &&
          inspected.id !== yourPlayerId &&
          inspected.alive &&
          Boolean(me?.alive && !me.ready);

        return (
          <div
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-2.5 sm:p-4"
            onClick={() => setInspectedPlayerId(null)}
          >
            <div
              className="w-full max-w-2xl max-h-[86vh] rounded bg-[#140709] ring-1 ring-[#3b151a] shadow-2xl flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="px-3.5 py-2.5 bg-[#1b090c] flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <FighterSprite
                    sprite={inspected.sprite}
                    name={inspected.name}
                    teamColor={inspected.teamColor}
                    size={42}
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="font-display text-sm sm:text-base font-semibold text-[#facc15] truncate">
                        {inspected.name}
                      </h3>
                      <span className="text-[11px] font-mono-tabular text-[#cbb5a2]">
                        {inspected.isBot ? 'Bot' : 'Player'}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono-tabular text-[#e8d9cb]">
                      HP {inspected.hp}/{inspected.maxHp} · Stg {inspected.staggerThreshold} · SP{' '}
                      <span
                        className={
                          inspected.sp >= 0 ? 'text-[#fde047]' : 'text-[#f87171]'
                        }
                      >
                        {inspected.sp >= 0 ? `+${inspected.sp}` : inspected.sp}
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setInspectedPlayerId(null)}
                  className="p-1.5 rounded bg-[#260c11] hover:bg-[#381219] text-[#f5ebd6]"
                  aria-label="Close opponent preview"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Scrollable Body */}
              <div className="p-3 sm:p-4 space-y-3 overflow-y-auto flex-1">
                {/* Weak / Resist Types */}
                <div>
                  <div className="text-[11px] font-semibold text-[#cbb5a2] mb-1.5">
                    Damage Resistances
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {(['slash', 'pierce', 'blunt'] as const).map((atkType) => {
                      const mult = oppRes[atkType] ?? 1;
                      const info = getResistanceTag(mult);
                      const toneCls =
                        info.tone === 'weak'
                          ? 'bg-[#3b0f14] text-[#fca5a5] ring-1 ring-[#ef4444]/40'
                          : info.tone === 'resist'
                            ? 'bg-[#0c2330] text-[#7dd3fc] ring-1 ring-[#38bdf8]/40'
                            : 'bg-[#220b0f] text-[#e8d9cb]';
                      return (
                        <div
                          key={atkType}
                          className={`rounded px-2.5 py-2 flex items-center justify-between gap-1.5 ${toneCls}`}
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            {atkType === 'slash' ? (
                              <Swords className="w-3.5 h-3.5 shrink-0" />
                            ) : atkType === 'pierce' ? (
                              <Zap className="w-3.5 h-3.5 shrink-0" />
                            ) : (
                              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                            )}
                            <span className="text-xs font-semibold capitalize truncate">
                              {atkType}
                            </span>
                          </div>
                          <span className="font-mono-tabular text-xs font-bold shrink-0">
                            {info.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Active Statuses */}
                {activeStatuses.length > 0 && (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono-tabular bg-[#0e0608] rounded px-2.5 py-1.5">
                    {activeStatuses.map((k) => {
                      const st = inspected.statuses[k];
                      const meta = STATUS_META[k];
                      return (
                        <span key={k} style={{ color: meta.color }}>
                          {meta.label} {st.potency}/{st.count}
                        </span>
                      );
                    })}
                  </div>
                )}

                {/* Slotted Skills This Turn */}
                <div>
                  <div className="text-[11px] font-semibold text-[#cbb5a2] mb-1.5">
                    Current Turn Slots
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {inspected.slots.map((sl) => {
                      const sk = sl.selectedSkillId
                        ? oppConfig.skills[sl.selectedSkillId]
                        : null;
                      return (
                        <div
                          key={sl.slotIndex}
                          className="rounded bg-[#0e0608] px-2.5 py-1.5 text-xs flex items-center justify-between gap-2"
                        >
                          <span className="font-mono-tabular text-[#facc15] font-semibold shrink-0">
                            S{sl.slotIndex + 1} · SPD {sl.speed}
                          </span>
                          <span className="text-[#f5ebd6] truncate">
                            {sk ? sk.name : 'Unassigned'}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* All Skills in Opponent Kit */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[11px] font-semibold text-[#cbb5a2]">
                      Skills in Loadout ({oppSkills.length})
                    </span>
                    <span className="text-[10px] text-[#a88b7f]">
                      Click a slot button to clash that slot
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {oppSkills.map((sk) => (
                      <SkillBillboard
                        key={sk.id}
                        skill={sk}
                        style={oppConfig.billboardStyle}
                        dense={true}
                      />
                    ))}
                  </div>
                </div>
              </div>

              {/* Footer Actions */}
              <div className="px-3.5 py-2 bg-[#1b090c] flex flex-wrap items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-1.5">
                  {canQuickTarget && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          handleTargetEnemySlot(inspected.id, 0, 0);
                          setActiveSlotIndex(0);
                          setInspectedPlayerId(null);
                        }}
                        className="px-2.5 py-1.5 rounded text-xs font-semibold bg-[#290e13] hover:bg-[#381219] text-[#fef08a] whitespace-nowrap"
                      >
                        Target w/ Slot 1
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          handleTargetEnemySlot(inspected.id, 0, 1);
                          setActiveSlotIndex(1);
                          setInspectedPlayerId(null);
                        }}
                        className="px-2.5 py-1.5 rounded text-xs font-semibold bg-[#290e13] hover:bg-[#381219] text-[#fef08a] whitespace-nowrap"
                      >
                        Target w/ Slot 2
                      </button>
                    </>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setInspectedPlayerId(null)}
                  className="px-3.5 py-1.5 rounded text-xs font-semibold bg-[#eab308] hover:bg-[#facc15] text-[#080607] whitespace-nowrap"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
