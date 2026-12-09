import type {
  ClashStep,
  CoinFlipResult,
  CombatEncounter,
  CombatResolutionPacket,
  GameConfig,
  HitCoinEvent,
  PlayerState,
  PlayerStatusEffects,
  RoomState,
  Skill,
  SkillConditional,
  SplashTargetResult,
  SpriteConfig,
  StatusKey,
  SupplyUpgrade,
} from './gameTypes.ts';
import {
  BOT_RESISTANCE_ARCHETYPES,
  DEFAULT_RESISTANCES,
  STATUS_META,
  SUPPLY_UPGRADES,
  TEAM_PALETTE,
  clampResistancesToBalance,
  clampSkillToBalance,
  createEmptyStatuses,
  createStarterDeckIds,
  getPlayerConfig,
} from './gameConfig.ts';

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function rollSpeed(upgradeBonus: number): number {
  return Math.floor(Math.random() * 6) + 2 + upgradeBonus;
}

export function getPlayerUpgradeTotals(
  player: PlayerState,
  upgrades: Record<string, SupplyUpgrade> = SUPPLY_UPGRADES
) {
  let bonusCoinPower = 0;
  let bonusBasePower = 0;
  let bonusSpeed = 0;
  let bonusSpPerTurn = 0;
  for (const uId of player.upgrades) {
    const u = upgrades[uId];
    if (!u) continue;
    bonusCoinPower += u.bonusCoinPower ?? 0;
    bonusBasePower += u.bonusBasePower ?? 0;
    bonusSpeed += u.bonusSpeed ?? 0;
    bonusSpPerTurn += u.bonusSpPerTurn ?? 0;
  }
  return {
    bonusCoinPower,
    bonusBasePower,
    bonusSpeed,
    bonusSpPerTurn,
  };
}

export function applyStatusStack(
  statuses: PlayerStatusEffects,
  key: StatusKey,
  addPotency: number,
  addCount: number
): void {
  const stack = statuses[key];
  const pAdd = Math.max(0, Math.round(addPotency));
  const cAdd = Math.max(0, Math.round(addCount));
  if (pAdd === 0 && cAdd === 0) return;

  const cap = key === 'charge' ? 20 : 99;

  if (stack.potency <= 0 && stack.count <= 0) {
    stack.potency = clamp(pAdd > 0 ? pAdd : 1, 0, cap);
    stack.count = clamp(cAdd > 0 ? cAdd : 1, 0, cap);
  } else {
    stack.potency = clamp(stack.potency + pAdd, 0, cap);
    stack.count = clamp(stack.count + cAdd, 0, cap);
  }

  if (stack.potency <= 0 || stack.count <= 0) {
    stack.potency = 0;
    stack.count = 0;
  }
}

export function consumeStatusCount(
  statuses: PlayerStatusEffects,
  key: StatusKey,
  amount = 1
): void {
  const stack = statuses[key];
  if (stack.count <= 0) {
    stack.potency = 0;
    stack.count = 0;
    return;
  }
  stack.count = Math.max(0, stack.count - amount);
  if (stack.count <= 0) {
    stack.potency = 0;
  }
}

export function createPlayer(params: {
  id: string;
  name: string;
  index: number;
  isBot: boolean;
  isHost: boolean;
  config: GameConfig;
  customSprite?: SpriteConfig;
}): PlayerState {
  const hp = params.config.startingHp || 120;
  const teamColor = TEAM_PALETTE[params.index % TEAM_PALETTE.length];
  return {
    id: params.id,
    name: params.name,
    isBot: params.isBot,
    isHost: params.isHost,
    connected: true,
    ready: false,
    hp,
    maxHp: hp,
    sp: 0,
    staggerThreshold: Math.round(hp * 0.45),
    staggered: false,
    alive: true,
    teamColor,
    sprite: params.customSprite
      ? structuredClone(params.customSprite)
      : {
          scale: 1,
          flipX: false,
        },
    resistances: params.isBot
      ? { ...BOT_RESISTANCE_ARCHETYPES[params.index % BOT_RESISTANCE_ARCHETYPES.length] }
      : params.config.playerResistances
        ? clampResistancesToBalance(params.config.playerResistances)
        : { ...DEFAULT_RESISTANCES },
    statuses: createEmptyStatuses(),
    deck: createStarterDeckIds(params.config),
    turnHand: [],
    slots: [
      {
        slotIndex: 0,
        speed: 4,
        selectedSkillId: null,
        targetPlayerId: null,
        targetSlotIndex: null,
        extraTargets: [],
      },
      {
        slotIndex: 1,
        speed: 3,
        selectedSkillId: null,
        targetPlayerId: null,
        targetSlotIndex: null,
        extraTargets: [],
      },
    ],
    upgrades: [],
    kills: 0,
    damageDealt: 0,
  };
}

export function preparePlanningTurn(room: RoomState): void {
  for (const player of room.players) {
    if (!player.alive) {
      player.ready = true;
      player.turnHand = [];
      continue;
    }

    const playerConfig = player.isBot
      ? room.config
      : getPlayerConfig(room, player.id);
    const allSkillIds = Object.keys(playerConfig.skills);

    const totals = getPlayerUpgradeTotals(player);
    if (totals.bonusSpPerTurn !== 0) {
      player.sp = clamp(player.sp + totals.bonusSpPerTurn, -45, 45);
    }

    if (player.staggered) {
      player.staggered = false;
      player.staggerThreshold = Math.max(20, Math.round(player.hp * 0.4));
    }

    const validDeck = player.deck.filter((id) => Boolean(playerConfig.skills[id]));
    const sourcePool = validDeck.length > 0 ? validDeck : allSkillIds;
    const shuffled = [...sourcePool].sort(() => Math.random() - 0.5);
    const hand: string[] = [];
    for (let i = 0; i < 5; i++) {
      if (shuffled.length > 0) {
        hand.push(shuffled[i % shuffled.length]);
      } else if (allSkillIds.length > 0) {
        hand.push(allSkillIds[i % allSkillIds.length]);
      }
    }

    player.turnHand = hand;
    player.ready = false;
    player.slots = [
      {
        slotIndex: 0,
        speed: rollSpeed(totals.bonusSpeed),
        selectedSkillId: null,
        targetPlayerId: null,
        targetSlotIndex: null,
        extraTargets: [],
      },
      {
        slotIndex: 1,
        speed: rollSpeed(totals.bonusSpeed),
        selectedSkillId: null,
        targetPlayerId: null,
        targetSlotIndex: null,
        extraTargets: [],
      },
    ];
  }

  assignBotTurnChoices(room);
}

export function assignBotTurnChoices(room: RoomState): void {
  const alivePlayers = room.players.filter((p) => p.alive);
  for (const bot of room.players) {
    if (!bot.isBot || !bot.alive) continue;
    const opponents = alivePlayers.filter((p) => p.id !== bot.id);
    if (opponents.length === 0) {
      bot.ready = true;
      continue;
    }

    const opponentIds = new Set(opponents.map((o) => o.id));
    const slot0Valid = Boolean(
      bot.slots[0].selectedSkillId &&
        bot.slots[0].targetPlayerId &&
        opponentIds.has(bot.slots[0].targetPlayerId)
    );
    const slot1Valid = Boolean(
      bot.slots[1].selectedSkillId &&
        bot.slots[1].targetPlayerId &&
        opponentIds.has(bot.slots[1].targetPlayerId)
    );
    if (slot0Valid && slot1Valid) {
      bot.ready = true;
      continue;
    }

    const hand = bot.turnHand;
    const botConfig = room.config;
    if (hand.length >= 2) {
      const ranked = hand
        .map((skillId, idx) => {
          const sk = botConfig.skills[skillId];
          const score = sk ? sk.basePower + Math.abs(sk.coinPower) * sk.coinCount : 0;
          return { skillId, idx, score };
        })
        .sort((a, b) => b.score - a.score);

      const pick0 = ranked[0]?.skillId ?? hand[0];
      const pick1 = ranked[1]?.skillId ?? hand[1];

      const oppA = opponents[Math.floor(Math.random() * opponents.length)];
      const oppB = opponents[Math.floor(Math.random() * opponents.length)];

      const weight0 = clamp(botConfig.skills[pick0]?.attackWeight ?? 1, 1, 8);
      const weight1 = clamp(botConfig.skills[pick1]?.attackWeight ?? 1, 1, 8);

      bot.slots[0].selectedSkillId = pick0;
      bot.slots[0].targetPlayerId = oppA.id;
      bot.slots[0].targetSlotIndex = Math.random() < 0.5 ? 0 : 1;
      bot.slots[0].extraTargets = opponents
        .filter((o) => o.id !== oppA.id)
        .slice(0, Math.max(0, weight0 - 1))
        .map((o) => ({ playerId: o.id, slotIndex: 0 as const }));

      bot.slots[1].selectedSkillId = pick1;
      bot.slots[1].targetPlayerId = oppB.id;
      bot.slots[1].targetSlotIndex = Math.random() < 0.5 ? 0 : 1;
      bot.slots[1].extraTargets = opponents
        .filter((o) => o.id !== oppB.id)
        .slice(0, Math.max(0, weight1 - 1))
        .map((o) => ({ playerId: o.id, slotIndex: 0 as const }));
    }
    bot.ready = true;
  }
}

interface SlotRef {
  playerId: string;
  slotIndex: 0 | 1;
  speed: number;
  skillId: string;
  targetPlayerId: string;
  targetSlotIndex: 0 | 1;
}

function slotKey(playerId: string, slotIndex: 0 | 1): string {
  return `${playerId}:${slotIndex}`;
}

export interface PlannedPairing {
  kind: 'clash' | 'one_sided';
  left: SlotRef;
  rightPlayerId: string;
  rightSlotIndex: 0 | 1;
  rightSkillId: string | null;
}

export function computeSimultaneousPairings(players: PlayerState[]): PlannedPairing[] {
  const aliveIds = new Set(players.filter((p) => p.alive).map((p) => p.id));
  const activeSlots: SlotRef[] = [];

  for (const p of players) {
    if (!p.alive) continue;
    for (const s of p.slots) {
      if (
        s.selectedSkillId &&
        s.targetPlayerId &&
        aliveIds.has(s.targetPlayerId) &&
        s.targetPlayerId !== p.id &&
        s.targetSlotIndex !== null
      ) {
        activeSlots.push({
          playerId: p.id,
          slotIndex: s.slotIndex,
          speed: s.speed,
          skillId: s.selectedSkillId,
          targetPlayerId: s.targetPlayerId,
          targetSlotIndex: s.targetSlotIndex,
        });
      }
    }
  }

  activeSlots.sort((a, b) => b.speed - a.speed);

  const byKey = new Map<string, SlotRef>();
  for (const s of activeSlots) {
    byKey.set(slotKey(s.playerId, s.slotIndex), s);
  }

  const consumed = new Set<string>();
  const pairings: PlannedPairing[] = [];

  for (const a of activeSlots) {
    const kA = slotKey(a.playerId, a.slotIndex);
    if (consumed.has(kA)) continue;
    const kB = slotKey(a.targetPlayerId, a.targetSlotIndex);
    const b = byKey.get(kB);
    if (
      b &&
      !consumed.has(kB) &&
      b.targetPlayerId === a.playerId &&
      b.targetSlotIndex === a.slotIndex
    ) {
      consumed.add(kA);
      consumed.add(kB);
      pairings.push({
        kind: 'clash',
        left: a,
        rightPlayerId: b.playerId,
        rightSlotIndex: b.slotIndex,
        rightSkillId: b.skillId,
      });
    }
  }

  for (const a of activeSlots) {
    const kA = slotKey(a.playerId, a.slotIndex);
    if (consumed.has(kA)) continue;
    const kB = slotKey(a.targetPlayerId, a.targetSlotIndex);
    const b = byKey.get(kB);
    if (b && !consumed.has(kB) && a.speed >= b.speed) {
      consumed.add(kA);
      consumed.add(kB);
      pairings.push({
        kind: 'clash',
        left: a,
        rightPlayerId: b.playerId,
        rightSlotIndex: b.slotIndex,
        rightSkillId: b.skillId,
      });
    }
  }

  for (const a of activeSlots) {
    const kA = slotKey(a.playerId, a.slotIndex);
    if (consumed.has(kA)) continue;
    consumed.add(kA);
    pairings.push({
      kind: 'one_sided',
      left: a,
      rightPlayerId: a.targetPlayerId,
      rightSlotIndex: a.targetSlotIndex,
      rightSkillId: null,
    });
  }

  return pairings;
}

function flipCoins(
  count: number,
  sp: number,
  coinPower: number
): CoinFlipResult[] {
  const headsChance = clamp(0.5 + sp * 0.01, 0.05, 0.95);
  const results: CoinFlipResult[] = [];
  for (let i = 0; i < count; i++) {
    const isHeads = Math.random() < headsChance;
    results.push({
      coinIndex: i,
      isHeads,
      contribution: isHeads ? coinPower : 0,
    });
  }
  return results;
}

function rollDraftOptions(config: GameConfig): { skills: string[]; upgrades: string[] } {
  const skillPool = Object.keys(config.skills);
  const upgradePool = Object.keys(SUPPLY_UPGRADES);
  const skills = [...skillPool].sort(() => Math.random() - 0.5).slice(0, 3);
  const upgrades = [...upgradePool].sort(() => Math.random() - 0.5).slice(0, 2);
  return { skills, upgrades };
}

function checkAndConsumeConditional(
  cond: SkillConditional,
  owner: PlayerState,
  opponent: PlayerState
): boolean {
  const holder = cond.subject === 'self' ? owner : opponent;
  const currentVal = holder.statuses[cond.status][cond.metric];
  if (currentVal < cond.threshold) return false;

  if (cond.consumeAmount && cond.consumeAmount > 0) {
    if (cond.metric === 'count') {
      consumeStatusCount(holder.statuses, cond.status, cond.consumeAmount);
    } else {
      holder.statuses[cond.status].potency = Math.max(
        0,
        holder.statuses[cond.status].potency - cond.consumeAmount
      );
      if (holder.statuses[cond.status].potency <= 0) {
        holder.statuses[cond.status].count = 0;
      }
    }
  }
  return true;
}

interface PowerModifiers {
  bonusBasePower: number;
  bonusCoinPower: number;
  bonusClashPower: number;
  logs: string[];
}

function evaluatePowerConditionals(
  skill: Skill,
  owner: PlayerState,
  opponent: PlayerState
): PowerModifiers {
  const mods: PowerModifiers = {
    bonusBasePower: 0,
    bonusCoinPower: 0,
    bonusClashPower: 0,
    logs: [],
  };

  for (const cond of skill.conditionals ?? []) {
    if (
      cond.rewardType !== 'bonus_base_power' &&
      cond.rewardType !== 'bonus_coin_power' &&
      cond.rewardType !== 'bonus_clash_power'
    ) {
      continue;
    }

    if (!checkAndConsumeConditional(cond, owner, opponent)) continue;

    const statusLabel = STATUS_META[cond.status].label;
    if (cond.rewardType === 'bonus_base_power') {
      mods.bonusBasePower += cond.rewardValue;
      mods.logs.push(
        `${owner.name} (${cond.subject} ${statusLabel} ${cond.metric} ≥ ${cond.threshold}): +${cond.rewardValue} Base Power`
      );
    } else if (cond.rewardType === 'bonus_coin_power') {
      mods.bonusCoinPower += cond.rewardValue;
      mods.logs.push(
        `${owner.name} (${cond.subject} ${statusLabel} ${cond.metric} ≥ ${cond.threshold}): +${cond.rewardValue} Coin Power`
      );
    } else if (cond.rewardType === 'bonus_clash_power') {
      mods.bonusClashPower += cond.rewardValue;
      mods.logs.push(
        `${owner.name} (${cond.subject} ${statusLabel} ${cond.metric} ≥ ${cond.threshold}): +${cond.rewardValue} Clash Power`
      );
    }
  }

  return mods;
}

function executeTremorBurst(
  defender: PlayerState,
  burstCount: number
): { burstStaggerAdded: number; triggeredStagger: boolean } {
  let burstStaggerAdded = 0;
  let triggeredStagger = false;

  for (let i = 0; i < burstCount; i++) {
    if (defender.statuses.tremor.potency <= 0 || defender.statuses.tremor.count <= 0) {
      break;
    }
    const pot = defender.statuses.tremor.potency;
    defender.staggerThreshold = Math.min(defender.maxHp, defender.staggerThreshold + pot);
    burstStaggerAdded += pot;
    consumeStatusCount(defender.statuses, 'tremor', 1);

    if (!defender.staggered && defender.hp > 0 && defender.hp <= defender.staggerThreshold) {
      defender.staggered = true;
      defender.sp = clamp(defender.sp - 12, -45, 45);
      triggeredStagger = true;
    }
  }

  return { burstStaggerAdded, triggeredStagger };
}

export function resolveSimultaneousCombat(room: RoomState): CombatResolutionPacket {
  assignBotTurnChoices(room);

  const playerMap = new Map<string, PlayerState>();
  for (const p of room.players) {
    playerMap.set(p.id, structuredClone(p));
  }

  const pairings = computeSimultaneousPairings([...playerMap.values()]);
  const encounters: CombatEncounter[] = [];

  for (let idx = 0; idx < pairings.length; idx++) {
    const pair = pairings[idx];
    const leftPlayer = playerMap.get(pair.left.playerId);
    const rightPlayer = playerMap.get(pair.rightPlayerId);
    if (!leftPlayer || !rightPlayer) continue;

    const leftConfig = leftPlayer.isBot
      ? room.config
      : getPlayerConfig(room, leftPlayer.id);
    const rightConfig = rightPlayer.isBot
      ? room.config
      : getPlayerConfig(room, rightPlayer.id);
    const rawLeftSkill = leftConfig.skills[pair.left.skillId];
    const rawRightSkill = pair.rightSkillId
      ? rightConfig.skills[pair.rightSkillId]
      : undefined;

    if (!rawLeftSkill) continue;

    const leftSkill = clampSkillToBalance(rawLeftSkill, room.config.balanceLimits);
    const rightSkill = rawRightSkill
      ? clampSkillToBalance(rawRightSkill, room.config.balanceLimits)
      : undefined;

    const leftUpgrades = getPlayerUpgradeTotals(leftPlayer);
    const rightUpgrades = getPlayerUpgradeTotals(rightPlayer);

    // Evaluate power conditionals once for this encounter
    const leftCondMods = evaluatePowerConditionals(leftSkill, leftPlayer, rightPlayer);
    const rightCondMods = rightSkill
      ? evaluatePowerConditionals(rightSkill, rightPlayer, leftPlayer)
      : { bonusBasePower: 0, bonusCoinPower: 0, bonusClashPower: 0, logs: [] };

    const activatedConditionals: string[] = [
      ...leftCondMods.logs,
      ...rightCondMods.logs,
    ];

    const clashSteps: ClashStep[] = [];
    let winnerSide: 'left' | 'right' = 'left';

    if (
      pair.kind === 'clash' &&
      rightSkill &&
      !rightPlayer.staggered &&
      !leftPlayer.staggered
    ) {
      let leftCoins = Math.max(1, leftSkill.coinCount);
      let rightCoins = Math.max(1, rightSkill.coinCount);
      let roundIndex = 0;

      while (leftCoins > 0 && rightCoins > 0 && roundIndex < 16) {
        roundIndex++;
        const leftEffectiveCoin =
          leftSkill.coinPower +
          (leftSkill.coinPower >= 0
            ? leftUpgrades.bonusCoinPower + leftCondMods.bonusCoinPower
            : -(leftUpgrades.bonusCoinPower + leftCondMods.bonusCoinPower));

        const rightEffectiveCoin =
          rightSkill.coinPower +
          (rightSkill.coinPower >= 0
            ? rightUpgrades.bonusCoinPower + rightCondMods.bonusCoinPower
            : -(rightUpgrades.bonusCoinPower + rightCondMods.bonusCoinPower));

        const leftFlips = flipCoins(leftCoins, leftPlayer.sp, leftEffectiveCoin);
        const rightFlips = flipCoins(rightCoins, rightPlayer.sp, rightEffectiveCoin);

        const leftTotalPower =
          leftSkill.basePower +
          leftUpgrades.bonusBasePower +
          leftCondMods.bonusBasePower +
          (leftSkill.effects.bonusClashPower ?? 0) +
          leftCondMods.bonusClashPower +
          leftFlips.reduce((acc, c) => acc + c.contribution, 0);

        const rightTotalPower =
          rightSkill.basePower +
          rightUpgrades.bonusBasePower +
          rightCondMods.bonusBasePower +
          (rightSkill.effects.bonusClashPower ?? 0) +
          rightCondMods.bonusClashPower +
          rightFlips.reduce((acc, c) => acc + c.contribution, 0);

        let winner: 'left' | 'right' | 'tie' = 'tie';
        let shatteredSide: 'left' | 'right' | null = null;

        if (leftTotalPower > rightTotalPower) {
          winner = 'left';
          shatteredSide = 'right';
          rightCoins--;
        } else if (rightTotalPower > leftTotalPower) {
          winner = 'right';
          shatteredSide = 'left';
          leftCoins--;
        }

        clashSteps.push({
          roundIndex,
          leftCoinsRemaining: leftCoins,
          rightCoinsRemaining: rightCoins,
          leftFlips,
          rightFlips,
          leftTotalPower,
          rightTotalPower,
          winner,
          shatteredSide,
        });
      }

      if (leftCoins > 0 && rightCoins <= 0) {
        winnerSide = 'left';
      } else if (rightCoins > 0 && leftCoins <= 0) {
        winnerSide = 'right';
      } else {
        winnerSide = leftPlayer.sp >= rightPlayer.sp ? 'left' : 'right';
      }
    } else if (leftPlayer.staggered && rightSkill) {
      winnerSide = 'right';
    } else {
      winnerSide = 'left';
    }

    const attacker = winnerSide === 'left' ? leftPlayer : rightPlayer;
    const defender = winnerSide === 'left' ? rightPlayer : leftPlayer;
    const winningSkill =
      winnerSide === 'left' ? leftSkill : rightSkill ?? leftSkill;
    const attackerUpgrades = winnerSide === 'left' ? leftUpgrades : rightUpgrades;
    const attackerCondMods = winnerSide === 'left' ? leftCondMods : rightCondMods;

    if (pair.kind === 'clash' && rightSkill) {
      const spWinBonus = 10 + (winningSkill.effects.onClashWinSp ?? 0);
      attacker.sp = clamp(attacker.sp + spWinBonus, -45, 45);
      defender.sp = clamp(defender.sp - 8, -45, 45);
    }

    // Evaluate On-Hit / On-Damage conditionals for winningSkill
    let conditionalBonusDmgPct = 0;
    let conditionalExtraTremorBurst = 0;
    const conditionalStatusGains: Array<{
      target: 'self' | 'target';
      status: StatusKey;
      potency: number;
      count: number;
    }> = [];

    for (const cond of winningSkill.conditionals ?? []) {
      if (
        cond.rewardType === 'bonus_base_power' ||
        cond.rewardType === 'bonus_coin_power' ||
        cond.rewardType === 'bonus_clash_power'
      ) {
        continue;
      }
      if (!checkAndConsumeConditional(cond, attacker, defender)) continue;

      const statusLabel = STATUS_META[cond.status].label;
      if (cond.rewardType === 'bonus_damage_pct') {
        conditionalBonusDmgPct += cond.rewardValue;
        activatedConditionals.push(
          `${attacker.name} (${cond.subject} ${statusLabel} ${cond.metric} ≥ ${cond.threshold}): +${cond.rewardValue}% Damage`
        );
      } else if (cond.rewardType === 'tremor_burst') {
        conditionalExtraTremorBurst += cond.rewardValue;
        activatedConditionals.push(
          `${attacker.name} (${cond.subject} ${statusLabel} ${cond.metric} ≥ ${cond.threshold}): Tremor Burst ×${cond.rewardValue}`
        );
      } else if (cond.rewardType === 'heal_hp' && attacker.alive) {
        attacker.hp = Math.min(attacker.maxHp, attacker.hp + cond.rewardValue);
        activatedConditionals.push(
          `${attacker.name} (${cond.subject} ${statusLabel} ${cond.metric} ≥ ${cond.threshold}): Heal +${cond.rewardValue}`
        );
      } else if (cond.rewardType === 'gain_sp') {
        attacker.sp = clamp(attacker.sp + cond.rewardValue, -45, 45);
        activatedConditionals.push(
          `${attacker.name} (${cond.subject} ${statusLabel} ${cond.metric} ≥ ${cond.threshold}): +${cond.rewardValue} SP`
        );
      } else if (
        (cond.rewardType === 'inflict_status' || cond.rewardType === 'gain_status') &&
        cond.rewardStatus
      ) {
        const isPot = cond.rewardStatusMetric !== 'count';
        conditionalStatusGains.push({
          target: cond.rewardType === 'gain_status' ? 'self' : 'target',
          status: cond.rewardStatus,
          potency: isPot ? cond.rewardValue : 0,
          count: isPot ? 0 : cond.rewardValue,
        });
        activatedConditionals.push(
          `${attacker.name} (${cond.subject} ${statusLabel} ${cond.metric} ≥ ${cond.threshold}): +${cond.rewardValue} ${STATUS_META[cond.rewardStatus].label}`
        );
      }
    }

    const remainingCoins =
      clashSteps.length > 0
        ? Math.max(
            1,
            winnerSide === 'left'
              ? clashSteps[clashSteps.length - 1].leftCoinsRemaining
              : clashSteps[clashSteps.length - 1].rightCoinsRemaining
          )
        : winningSkill.coinCount;

    const effectiveCoinPower =
      winningSkill.coinPower +
      (winningSkill.coinPower >= 0
        ? attackerUpgrades.bonusCoinPower + attackerCondMods.bonusCoinPower
        : -(attackerUpgrades.bonusCoinPower + attackerCondMods.bonusCoinPower));

    let runningPower =
      winningSkill.basePower +
      attackerUpgrades.bonusBasePower +
      attackerCondMods.bonusBasePower;

    const attackerSlotIndex =
      winnerSide === 'left' ? pair.left.slotIndex : pair.rightSlotIndex;
    const attackWeight = clamp(
      winningSkill.attackWeight ?? 1,
      1,
      room.config.balanceLimits?.maxAttackWeight ?? 8
    );

    const hitEvents: HitCoinEvent[] = [];
    const defenderHpBefore = defender.hp;
    let totalDamage = 0;
    let defenderStaggeredNow = false;

    for (let c = 0; c < remainingCoins; c++) {
      if (!defender.alive) break;

      const headsChance = clamp(0.5 + attacker.sp * 0.01, 0.05, 0.95);
      const isHeads = Math.random() < headsChance;
      if (isHeads) {
        runningPower += effectiveCoinPower;
      }

      const rollPower = Math.max(1, runningPower);

      // Poise critical hit check
      let isCrit = false;
      if (attacker.statuses.poise.potency > 0 && attacker.statuses.poise.count > 0) {
        const critChance = clamp(attacker.statuses.poise.potency * 0.05, 0, 0.95);
        if (Math.random() < critChance) {
          isCrit = true;
          consumeStatusCount(attacker.statuses, 'poise', 1);
        }
      }

      const defRes = defender.resistances ?? DEFAULT_RESISTANCES;
      const resistMult = defRes[winningSkill.attackType] ?? 1;
      const staggerMult = defender.staggered ? 1.75 : 1;
      const critMult = isCrit ? 1.35 : 1;
      const condMult = 1 + conditionalBonusDmgPct / 100;
      const baseCoinDamage = Math.max(
        1,
        Math.round(rollPower * resistMult * staggerMult * critMult * condMult)
      );

      // Trigger defender's existing Rupture on hit
      let triggeredRupture = 0;
      if (defender.statuses.rupture.potency > 0 && defender.statuses.rupture.count > 0) {
        triggeredRupture = defender.statuses.rupture.potency;
        consumeStatusCount(defender.statuses, 'rupture', 1);
      }

      // Trigger defender's existing Sinking on hit
      let triggeredSinkingSp = 0;
      let triggeredSinkingHp = 0;
      if (defender.statuses.sinking.potency > 0 && defender.statuses.sinking.count > 0) {
        const pot = defender.statuses.sinking.potency;
        if (defender.sp > -45) {
          const prevSp = defender.sp;
          defender.sp = clamp(defender.sp - pot, -45, 45);
          triggeredSinkingSp = prevSp - defender.sp;
        } else {
          triggeredSinkingHp = Math.max(1, Math.floor(pot * 0.5));
        }
        consumeStatusCount(defender.statuses, 'sinking', 1);
      }

      const totalCoinHitDamage = baseCoinDamage + triggeredRupture + triggeredSinkingHp;
      defender.hp = Math.max(0, defender.hp - totalCoinHitDamage);
      totalDamage += totalCoinHitDamage;
      attacker.damageDealt += totalCoinHitDamage;

      // Apply skill's per-coin status applications on hit
      const inflictedStatuses: NonNullable<HitCoinEvent['inflictedStatuses']> = [];
      for (const app of winningSkill.effects.statusApplications ?? []) {
        if (app.coinIndex !== undefined && app.coinIndex !== c) continue;
        const receiver = app.target === 'self' ? attacker : defender;
        applyStatusStack(receiver.statuses, app.status, app.potency, app.count);
        inflictedStatuses.push({
          target: app.target,
          status: app.status,
          potency: app.potency,
          count: app.count,
        });
      }

      // Apply support inflictions (Heal HP & SP Increase) per coin
      const inflictedSupport: NonNullable<HitCoinEvent['inflictedSupport']> = [];
      if (winningSkill.effects.healOnHit && attacker.alive) {
        attacker.hp = Math.min(attacker.maxHp, attacker.hp + winningSkill.effects.healOnHit);
        inflictedSupport.push({
          target: 'self',
          kind: 'heal_hp',
          amount: winningSkill.effects.healOnHit,
        });
      }
      for (const sup of winningSkill.effects.supportApplications ?? []) {
        if (sup.coinIndex !== undefined && sup.coinIndex !== c) continue;
        const receiver = sup.target === 'self' ? attacker : defender;
        if (sup.kind === 'heal_hp' && receiver.alive) {
          receiver.hp = Math.min(receiver.maxHp, receiver.hp + sup.amount);
        } else if (sup.kind === 'gain_sp') {
          receiver.sp = clamp(receiver.sp + sup.amount, -45, 45);
        }
        inflictedSupport.push({
          target: sup.target,
          kind: sup.kind,
          amount: sup.amount,
        });
      }

      // Apply conditional bonus statuses on first coin hit
      if (c === 0) {
        for (const cg of conditionalStatusGains) {
          const receiver = cg.target === 'self' ? attacker : defender;
          applyStatusStack(receiver.statuses, cg.status, cg.potency, cg.count);
          inflictedStatuses.push({
            target: cg.target,
            status: cg.status,
            potency: cg.potency,
            count: cg.count,
          });
        }
      }

      // Tremor Burst on final hit coin (or first if 1 coin)
      let triggeredTremorBurst = 0;
      const totalBursts =
        c === remainingCoins - 1
          ? (winningSkill.effects.tremorBurst ?? 0) + conditionalExtraTremorBurst
          : 0;
      if (totalBursts > 0 && defender.alive) {
        const burstRes = executeTremorBurst(defender, totalBursts);
        triggeredTremorBurst = burstRes.burstStaggerAdded;
        if (burstRes.triggeredStagger) {
          defenderStaggeredNow = true;
        }
      }

      // Attacker Bleed ticks on offensive coin flip
      let triggeredBleed = 0;
      if (
        attacker.statuses.bleed.potency > 0 &&
        attacker.statuses.bleed.count > 0 &&
        attacker.alive
      ) {
        triggeredBleed = Math.min(attacker.hp, attacker.statuses.bleed.potency);
        attacker.hp = Math.max(0, attacker.hp - triggeredBleed);
        consumeStatusCount(attacker.statuses, 'bleed', 1);
        if (attacker.hp <= 0) attacker.alive = false;
      }

      // Check Stagger threshold
      let appliedStagger = false;
      if (!defender.staggered && defender.hp > 0 && defender.hp <= defender.staggerThreshold) {
        defender.staggered = true;
        defender.sp = clamp(defender.sp - 12, -45, 45);
        appliedStagger = true;
        defenderStaggeredNow = true;
      }

      if (defender.hp <= 0) {
        defender.alive = false;
        attacker.kills += 1;
        attacker.sp = clamp(attacker.sp + 15, -45, 45);
      }

      const defResMult = (defender.resistances ?? DEFAULT_RESISTANCES)[winningSkill.attackType] ?? 1;
      hitEvents.push({
        coinIndex: c,
        isHeads,
        rollPower,
        damage: totalCoinHitDamage,
        resistanceMult: defResMult,
        isCrit,
        inflictedStatuses: inflictedStatuses.length > 0 ? inflictedStatuses : undefined,
        inflictedSupport: inflictedSupport.length > 0 ? inflictedSupport : undefined,
        triggeredBleed,
        triggeredRupture,
        triggeredSinkingSp,
        triggeredSinkingHp,
        triggeredTremorBurst,
        appliedStagger,
      });
    }

    // Attack Weight > 1: strike selected extra targets (up to attackWeight - 1)
    const splashResults: SplashTargetResult[] = [];
    if (attackWeight > 1 && attacker.alive && hitEvents.length > 0) {
      const attackerSlot = attacker.slots[attackerSlotIndex];
      const seenTargets = new Set<string>([attacker.id, defender.id]);
      const extraTargetIds: string[] = [];

      for (const extra of attackerSlot?.extraTargets ?? []) {
        if (extraTargetIds.length >= attackWeight - 1) break;
        if (seenTargets.has(extra.playerId)) continue;
        const candidate = playerMap.get(extra.playerId);
        if (candidate && candidate.alive) {
          seenTargets.add(extra.playerId);
          extraTargetIds.push(extra.playerId);
        }
      }

      for (const subId of extraTargetIds) {
        const subDefender = playerMap.get(subId);
        if (!subDefender || !subDefender.alive) continue;
        const subHpBefore = subDefender.hp;
        const subHitEvents: HitCoinEvent[] = [];
        let subTotalDamage = 0;
        let subStaggeredNow = false;

        for (let c = 0; c < hitEvents.length; c++) {
          if (!subDefender.alive) break;
          const baseRoll = hitEvents[c];
          const subResMult = (subDefender.resistances ?? DEFAULT_RESISTANCES)[winningSkill.attackType] ?? 1;
          const staggerMult = subDefender.staggered ? 1.75 : 1;
          const critMult = baseRoll.isCrit ? 1.35 : 1;
          const condMult = 1 + conditionalBonusDmgPct / 100;
          const baseCoinDamage = Math.max(
            1,
            Math.round(baseRoll.rollPower * subResMult * staggerMult * critMult * condMult)
          );

          let triggeredRupture = 0;
          if (subDefender.statuses.rupture.potency > 0 && subDefender.statuses.rupture.count > 0) {
            triggeredRupture = subDefender.statuses.rupture.potency;
            consumeStatusCount(subDefender.statuses, 'rupture', 1);
          }

          let triggeredSinkingSp = 0;
          let triggeredSinkingHp = 0;
          if (subDefender.statuses.sinking.potency > 0 && subDefender.statuses.sinking.count > 0) {
            const pot = subDefender.statuses.sinking.potency;
            if (subDefender.sp > -45) {
              const prevSp = subDefender.sp;
              subDefender.sp = clamp(subDefender.sp - pot, -45, 45);
              triggeredSinkingSp = prevSp - subDefender.sp;
            } else {
              triggeredSinkingHp = Math.max(1, Math.floor(pot * 0.5));
            }
            consumeStatusCount(subDefender.statuses, 'sinking', 1);
          }

          const totalCoinHitDamage = baseCoinDamage + triggeredRupture + triggeredSinkingHp;
          subDefender.hp = Math.max(0, subDefender.hp - totalCoinHitDamage);
          subTotalDamage += totalCoinHitDamage;
          attacker.damageDealt += totalCoinHitDamage;

          const subStatuses: NonNullable<HitCoinEvent['inflictedStatuses']> = [];
          for (const app of winningSkill.effects.statusApplications ?? []) {
            if (app.coinIndex !== undefined && app.coinIndex !== c) continue;
            if (app.target !== 'target') continue;
            applyStatusStack(subDefender.statuses, app.status, app.potency, app.count);
            subStatuses.push({
              target: 'target',
              status: app.status,
              potency: app.potency,
              count: app.count,
            });
          }

          const subSupports: NonNullable<HitCoinEvent['inflictedSupport']> = [];
          for (const sup of winningSkill.effects.supportApplications ?? []) {
            if (sup.coinIndex !== undefined && sup.coinIndex !== c) continue;
            if (sup.target !== 'target') continue;
            if (sup.kind === 'heal_hp' && subDefender.alive) {
              subDefender.hp = Math.min(subDefender.maxHp, subDefender.hp + sup.amount);
            } else if (sup.kind === 'gain_sp') {
              subDefender.sp = clamp(subDefender.sp + sup.amount, -45, 45);
            }
            subSupports.push({
              target: 'target',
              kind: sup.kind,
              amount: sup.amount,
            });
          }

          let triggeredTremorBurst = 0;
          const totalBursts =
            c === hitEvents.length - 1
              ? (winningSkill.effects.tremorBurst ?? 0) + conditionalExtraTremorBurst
              : 0;
          if (totalBursts > 0 && subDefender.alive) {
            const burstRes = executeTremorBurst(subDefender, totalBursts);
            triggeredTremorBurst = burstRes.burstStaggerAdded;
            if (burstRes.triggeredStagger) {
              subStaggeredNow = true;
            }
          }

          let appliedStagger = false;
          if (
            !subDefender.staggered &&
            subDefender.hp > 0 &&
            subDefender.hp <= subDefender.staggerThreshold
          ) {
            subDefender.staggered = true;
            subDefender.sp = clamp(subDefender.sp - 12, -45, 45);
            appliedStagger = true;
            subStaggeredNow = true;
          }

          if (subDefender.hp <= 0) {
            subDefender.alive = false;
            attacker.kills += 1;
            attacker.sp = clamp(attacker.sp + 15, -45, 45);
          }

          subHitEvents.push({
            coinIndex: c,
            isHeads: baseRoll.isHeads,
            rollPower: baseRoll.rollPower,
            damage: totalCoinHitDamage,
            resistanceMult: subResMult,
            isCrit: baseRoll.isCrit,
            inflictedStatuses: subStatuses.length > 0 ? subStatuses : undefined,
            inflictedSupport: subSupports.length > 0 ? subSupports : undefined,
            triggeredBleed: 0,
            triggeredRupture,
            triggeredSinkingSp,
            triggeredSinkingHp,
            triggeredTremorBurst,
            appliedStagger,
          });
        }

        splashResults.push({
          targetPlayerId: subDefender.id,
          hitEvents: subHitEvents,
          totalDamage: subTotalDamage,
          hpBefore: subHpBefore,
          hpAfter: subDefender.hp,
          staggered: subStaggeredNow,
          defeated: !subDefender.alive,
        });
      }
    }

    const totalAcrossTargets =
      totalDamage + splashResults.reduce((sum, s) => sum + s.totalDamage, 0);
    const targetCountLabel =
      splashResults.length > 0 ? ` across ${1 + splashResults.length} targets` : '';

    encounters.push({
      id: `enc_${room.turn}_${idx}`,
      kind: pair.kind === 'clash' && rightSkill ? 'clash' : 'one_sided',
      leftPlayerId: leftPlayer.id,
      leftSlotIndex: pair.left.slotIndex,
      leftSkillId: leftSkill.id,
      rightPlayerId: rightPlayer.id,
      rightSlotIndex: pair.rightSlotIndex,
      rightSkillId: rightSkill?.id ?? null,
      clashSteps,
      winnerSide,
      hitEvents,
      totalDamage,
      defenderHpBefore,
      defenderHpAfter: defender.hp,
      defenderStaggered: defenderStaggeredNow,
      defenderDefeated: !defender.alive,
      splashResults: splashResults.length > 0 ? splashResults : undefined,
      activatedConditionals,
      summaryText:
        pair.kind === 'clash' && rightSkill
          ? `${attacker.name} won clash with ${winningSkill.name} (${totalAcrossTargets} dmg${targetCountLabel})`
          : `${attacker.name} struck unopposed with ${winningSkill.name} (${totalAcrossTargets} dmg${targetCountLabel})`,
    });
  }

  // End-of-turn Burn & Status Count Decay (Burn ticks, Poise & Charge count -1)
  const endOfTurnEffects: CombatResolutionPacket['endOfTurnEffects'] = [];
  for (const p of playerMap.values()) {
    if (!p.alive) continue;
    let burnDamage = 0;
    if (p.statuses.burn.potency > 0 && p.statuses.burn.count > 0) {
      burnDamage = p.statuses.burn.potency;
      p.hp = Math.max(0, p.hp - burnDamage);
      consumeStatusCount(p.statuses, 'burn', 1);
      if (p.hp <= 0) p.alive = false;
    }

    if (p.statuses.poise.count > 0) {
      consumeStatusCount(p.statuses, 'poise', 1);
    }
    if (p.statuses.charge.count > 0) {
      consumeStatusCount(p.statuses, 'charge', 1);
    }

    if (burnDamage > 0) {
      endOfTurnEffects.push({
        playerId: p.id,
        burnDamage,
        spDelta: 0,
        hpAfter: p.hp,
        defeated: !p.alive,
      });
    }
  }

  const updatedPlayers = [...playerMap.values()];
  const alivePlayers = updatedPlayers.filter((p) => p.alive);

  let roundWinnerId: string | null = null;
  let nextPhase: RoomState['phase'] = 'PLANNING';
  const draftOptionsByPlayer: Record<string, { skills: string[]; upgrades: string[] }> = {};

  if (alivePlayers.length <= 1) {
    roundWinnerId = alivePlayers[0]?.id ?? null;
    if (room.round >= room.maxRounds) {
      nextPhase = 'VICTORY';
    } else {
      nextPhase = 'ROGUELIKE_DRAFT';
      for (const p of updatedPlayers) {
        draftOptionsByPlayer[p.id] = rollDraftOptions(
          p.isBot ? room.config : getPlayerConfig(room, p.id)
        );
      }
    }
  } else if (room.turn % 2 === 0) {
    nextPhase = 'ROGUELIKE_DRAFT';
    for (const p of updatedPlayers) {
      if (p.alive) {
        draftOptionsByPlayer[p.id] = rollDraftOptions(
          p.isBot ? room.config : getPlayerConfig(room, p.id)
        );
      }
    }
  }

  return {
    turn: room.turn,
    round: room.round,
    encounters,
    endOfTurnEffects,
    updatedPlayers,
    roundWinnerId,
    nextPhase,
    draftOptionsByPlayer,
  };
}

export type ClashVerdict =
  | 'hopeless'
  | 'struggling'
  | 'neutral'
  | 'favored'
  | 'dominating';

export interface ClashOddsPreview {
  verdict: ClashVerdict;
  verdictLabel: 'Hopeless' | 'Struggling' | 'Neutral' | 'Favored' | 'Dominating';
  winProbability: number;
  winPercent: number;
  leftMinPower: number;
  leftMaxPower: number;
  rightMinPower: number;
  rightMaxPower: number;
}

function evaluatePowerConditionalsReadOnly(
  skill: Skill,
  owner: PlayerState,
  opponent: PlayerState
): { bonusBasePower: number; bonusCoinPower: number; bonusClashPower: number } {
  let bonusBasePower = 0;
  let bonusCoinPower = 0;
  let bonusClashPower = 0;

  for (const cond of skill.conditionals ?? []) {
    if (
      cond.rewardType !== 'bonus_base_power' &&
      cond.rewardType !== 'bonus_coin_power' &&
      cond.rewardType !== 'bonus_clash_power'
    ) {
      continue;
    }
    const holder = cond.subject === 'self' ? owner : opponent;
    if (holder.statuses[cond.status][cond.metric] < cond.threshold) continue;

    if (cond.rewardType === 'bonus_base_power') {
      bonusBasePower += cond.rewardValue;
    } else if (cond.rewardType === 'bonus_coin_power') {
      bonusCoinPower += cond.rewardValue;
    } else if (cond.rewardType === 'bonus_clash_power') {
      bonusClashPower += cond.rewardValue;
    }
  }

  return { bonusBasePower, bonusCoinPower, bonusClashPower };
}

function binomialOutcomes(
  coinCount: number,
  headsProb: number,
  staticPower: number,
  effectiveCoinPower: number
): Array<{ power: number; prob: number }> {
  const dist: Array<{ power: number; prob: number }> = [];
  // Compute C(n, k) iteratively
  let binom = 1;
  for (let k = 0; k <= coinCount; k++) {
    if (k > 0) {
      binom = (binom * (coinCount - k + 1)) / k;
    }
    const prob = binom * Math.pow(headsProb, k) * Math.pow(1 - headsProb, coinCount - k);
    dist.push({
      power: staticPower + k * effectiveCoinPower,
      prob,
    });
  }
  return dist;
}

export function getSkillClashBounds(
  rawSkill: Skill,
  owner: PlayerState,
  opponent: PlayerState | null,
  balanceLimits: GameConfig['balanceLimits']
): { minPower: number; maxPower: number; staticPower: number; effectiveCoin: number; coinCount: number } {
  const skill = clampSkillToBalance(rawSkill, balanceLimits);
  const upgrades = getPlayerUpgradeTotals(owner);
  const condMods = opponent
    ? evaluatePowerConditionalsReadOnly(skill, owner, opponent)
    : { bonusBasePower: 0, bonusCoinPower: 0, bonusClashPower: 0 };

  const effectiveCoin =
    skill.coinPower +
    (skill.coinPower >= 0
      ? upgrades.bonusCoinPower + condMods.bonusCoinPower
      : -(upgrades.bonusCoinPower + condMods.bonusCoinPower));

  const staticPower =
    skill.basePower +
    upgrades.bonusBasePower +
    condMods.bonusBasePower +
    (skill.effects.bonusClashPower ?? 0) +
    condMods.bonusClashPower;

  const coins = Math.max(1, skill.coinCount);
  const endPower = staticPower + coins * effectiveCoin;
  return {
    minPower: Math.min(staticPower, endPower),
    maxPower: Math.max(staticPower, endPower),
    staticPower,
    effectiveCoin,
    coinCount: coins,
  };
}

export function calculateClashOddsPreview(params: {
  leftSkill: Skill;
  leftPlayer: PlayerState;
  rightSkill: Skill;
  rightPlayer: PlayerState;
  balanceLimits: GameConfig['balanceLimits'];
}): ClashOddsPreview {
  const { leftSkill, leftPlayer, rightSkill, rightPlayer, balanceLimits } = params;
  const leftBounds = getSkillClashBounds(leftSkill, leftPlayer, rightPlayer, balanceLimits);
  const rightBounds = getSkillClashBounds(rightSkill, rightPlayer, leftPlayer, balanceLimits);

  let winProbability = 0.5;

  if (leftPlayer.staggered && !rightPlayer.staggered) {
    winProbability = 0;
  } else if (rightPlayer.staggered && !leftPlayer.staggered) {
    winProbability = 1;
  } else {
    const leftHeads = clamp(0.5 + leftPlayer.sp * 0.01, 0.05, 0.95);
    const rightHeads = clamp(0.5 + rightPlayer.sp * 0.01, 0.05, 0.95);

    const lMax = leftBounds.coinCount;
    const rMax = rightBounds.coinCount;
    const dp: number[][] = Array.from({ length: lMax + 1 }, () =>
      Array(rMax + 1).fill(0)
    );

    for (let l = 1; l <= lMax; l++) {
      dp[l][0] = 1;
    }

    const leftDists = Array.from({ length: lMax + 1 }, (_, l) =>
      l === 0
        ? []
        : binomialOutcomes(l, leftHeads, leftBounds.staticPower, leftBounds.effectiveCoin)
    );
    const rightDists = Array.from({ length: rMax + 1 }, (_, r) =>
      r === 0
        ? []
        : binomialOutcomes(r, rightHeads, rightBounds.staticPower, rightBounds.effectiveCoin)
    );

    for (let l = 1; l <= lMax; l++) {
      const lDist = leftDists[l];
      for (let r = 1; r <= rMax; r++) {
        const rDist = rightDists[r];
        let pWinRound = 0;
        let pLoseRound = 0;

        for (const lo of lDist) {
          for (const ro of rDist) {
            const joint = lo.prob * ro.prob;
            if (lo.power > ro.power) {
              pWinRound += joint;
            } else if (ro.power > lo.power) {
              pLoseRound += joint;
            }
          }
        }

        const decisive = pWinRound + pLoseRound;
        const pBreakRight =
          decisive > 1e-9
            ? pWinRound / decisive
            : leftPlayer.sp >= rightPlayer.sp
              ? 1
              : 0;

        dp[l][r] = pBreakRight * dp[l][r - 1] + (1 - pBreakRight) * dp[l - 1][r];
      }
    }

    winProbability = clamp(dp[lMax][rMax], 0, 1);
  }

  let verdict: ClashVerdict;
  let verdictLabel: ClashOddsPreview['verdictLabel'];
  if (winProbability < 0.2) {
    verdict = 'hopeless';
    verdictLabel = 'Hopeless';
  } else if (winProbability < 0.42) {
    verdict = 'struggling';
    verdictLabel = 'Struggling';
  } else if (winProbability <= 0.58) {
    verdict = 'neutral';
    verdictLabel = 'Neutral';
  } else if (winProbability <= 0.8) {
    verdict = 'favored';
    verdictLabel = 'Favored';
  } else {
    verdict = 'dominating';
    verdictLabel = 'Dominating';
  }

  return {
    verdict,
    verdictLabel,
    winProbability,
    winPercent: Math.round(winProbability * 100),
    leftMinPower: leftBounds.minPower,
    leftMaxPower: leftBounds.maxPower,
    rightMinPower: rightBounds.minPower,
    rightMaxPower: rightBounds.maxPower,
  };
}

