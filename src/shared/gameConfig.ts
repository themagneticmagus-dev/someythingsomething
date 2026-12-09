import type {
  AttackResistances,
  AttackType,
  BalanceLimits,
  GameConfig,
  PlayerStatusEffects,
  RoomState,
  Skill,
  SkillBillboardStyle,
  SkillConditional,
  StatusKey,
  SupplyUpgrade,
  SupportApplication,
} from './gameTypes.ts';

export const SIN_COLORS: Record<
  'wrath' | 'lust' | 'sloth' | 'gluttony' | 'gloom' | 'pride' | 'envy',
  { primary: string; soft: string; label: string }
> = {
  wrath: { primary: '#dc2626', soft: '#7f1d1d', label: 'Wrath' },
  lust: { primary: '#ea580c', soft: '#7c2d12', label: 'Lust' },
  sloth: { primary: '#d99b26', soft: '#78350f', label: 'Sloth' },
  gluttony: { primary: '#65a30d', soft: '#365314', label: 'Gluttony' },
  gloom: { primary: '#2563eb', soft: '#1e3a8a', label: 'Gloom' },
  pride: { primary: '#0284c7', soft: '#0c4a6e', label: 'Pride' },
  envy: { primary: '#7c3aed', soft: '#4c1d95', label: 'Envy' },
};

export const STATUS_META: Record<
  StatusKey,
  { label: string; color: string; summary: string }
> = {
  burn: {
    label: 'Burn',
    color: '#f97316',
    summary: 'End of turn: takes Potency damage, Count -1.',
  },
  bleed: {
    label: 'Bleed',
    color: '#ef4444',
    summary: 'On offensive coin flip: takes Potency damage, Count -1.',
  },
  tremor: {
    label: 'Tremor',
    color: '#eab308',
    summary: 'On Tremor Burst: raises Stagger Threshold by Potency, Count -1.',
  },
  rupture: {
    label: 'Rupture',
    color: '#84cc16',
    summary: 'On taking hit: takes +Potency true damage, Count -1.',
  },
  sinking: {
    label: 'Sinking',
    color: '#38bdf8',
    summary: 'On taking hit: loses Potency SP (or Gloom dmg at -45 SP), Count -1.',
  },
  poise: {
    label: 'Poise',
    color: '#22d3ee',
    summary: 'Self buff: +5% Crit chance per Potency (1.35x dmg), Count -1 on crit/turn end.',
  },
  charge: {
    label: 'Charge',
    color: '#a855f7',
    summary: 'Self resource: fuels Charge Conditionals, Count -1 at turn end.',
  },
};

export const TEAM_PALETTE = [
  '#dc2626',
  '#38bdf8',
  '#d99b26',
  '#a855f7',
  '#22c55e',
  '#f97316',
  '#14b8a6',
  '#f43f5e',
];

export const DEFAULT_RESISTANCES: AttackResistances = {
  slash: 1,
  pierce: 1,
  blunt: 1,
};

export const BOT_RESISTANCE_ARCHETYPES: AttackResistances[] = [
  { slash: 2, pierce: 1, blunt: 0.5 },
  { slash: 0.5, pierce: 2, blunt: 1 },
  { slash: 1, pierce: 0.5, blunt: 2 },
  { slash: 1.5, pierce: 0.5, blunt: 1 },
  { slash: 1, pierce: 1.5, blunt: 0.5 },
  { slash: 0.5, pierce: 1, blunt: 1.5 },
];

export const RESISTANCE_PRESETS: Array<{
  id: string;
  label: string;
  resistances: AttackResistances;
}> = [
  {
    id: 'balanced',
    label: 'Balanced (1x / 1x / 1x)',
    resistances: { slash: 1, pierce: 1, blunt: 1 },
  },
  {
    id: 'weak_slash_resist_blunt',
    label: 'Slash 2x · Pierce 1x · Blunt 0.5x',
    resistances: { slash: 2, pierce: 1, blunt: 0.5 },
  },
  {
    id: 'weak_pierce_resist_slash',
    label: 'Slash 0.5x · Pierce 2x · Blunt 1x',
    resistances: { slash: 0.5, pierce: 2, blunt: 1 },
  },
  {
    id: 'weak_blunt_resist_pierce',
    label: 'Slash 1x · Pierce 0.5x · Blunt 2x',
    resistances: { slash: 1, pierce: 0.5, blunt: 2 },
  },
];

const ALLOWED_RESIST_VALUES = [0.5, 0.75, 1, 1.5, 2] as const;

export function snapResistanceValue(val: unknown): number {
  const num = typeof val === 'number' && Number.isFinite(val) ? val : 1;
  let best: number = 1;
  let bestDist = Infinity;
  for (const cand of ALLOWED_RESIST_VALUES) {
    const d = Math.abs(cand - num);
    if (d < bestDist) {
      bestDist = d;
      best = cand;
    }
  }
  return best;
}

export function clampResistancesToBalance(
  raw?: Partial<AttackResistances>,
  lockedKey?: AttackType
): AttackResistances {
  const res: AttackResistances = {
    slash: snapResistanceValue(raw?.slash ?? 1),
    pierce: snapResistanceValue(raw?.pierce ?? 1),
    blunt: snapResistanceValue(raw?.blunt ?? 1),
  };

  // Enforce fair resistance spread (sum of multipliers >= 3.0) so no combatant resists all 3 types
  const keys: AttackType[] = ['slash', 'pierce', 'blunt'];
  let safety = 0;
  while (res.slash + res.pierce + res.blunt < 3.0 && safety < 12) {
    safety++;
    const candidates = keys.filter((k) => k !== lockedKey && res[k] < 2);
    const pool = candidates.length > 0 ? candidates : keys.filter((k) => res[k] < 2);
    if (pool.length === 0) break;
    // Raise the lowest non-locked resistance step
    pool.sort((a, b) => res[a] - res[b]);
    const pick = pool[0];
    const idx = ALLOWED_RESIST_VALUES.indexOf(
      res[pick] as (typeof ALLOWED_RESIST_VALUES)[number]
    );
    if (idx >= 0 && idx < ALLOWED_RESIST_VALUES.length - 1) {
      res[pick] = ALLOWED_RESIST_VALUES[idx + 1];
    } else {
      res[pick] = 1.5;
    }
  }

  return res;
}

export function getResistanceTag(mult: number): {
  label: string;
  shortLabel: string;
  tone: 'weak' | 'resist' | 'normal';
} {
  if (mult >= 2) {
    return { label: 'Fatal (2x)', shortLabel: '2x', tone: 'weak' };
  }
  if (mult >= 1.5) {
    return { label: 'Weak (1.5x)', shortLabel: '1.5x', tone: 'weak' };
  }
  if (mult <= 0.5) {
    return { label: 'Ineff. (0.5x)', shortLabel: '0.5x', tone: 'resist' };
  }
  if (mult <= 0.75) {
    return { label: 'Endured (0.75x)', shortLabel: '0.75x', tone: 'resist' };
  }
  return { label: 'Normal (1x)', shortLabel: '1x', tone: 'normal' };
}

export const HARD_BALANCE_LIMITS: BalanceLimits = {
  minBasePower: 0,
  maxBasePower: 14,
  minCoinPower: -6,
  maxCoinPower: 7,
  minCoins: 1,
  maxCoins: 9,
  maxAttackWeight: 8,
  maxTotalSkillPower: 28,
  maxStatusPotencyPerEffect: 5,
  maxStatusCountPerEffect: 4,
  maxTotalStatusInflictionPerSkill: 18,
  maxConditionalsPerSkill: 3,
  maxTremorBurstPerSkill: 2,
};

export function createEmptyStatuses(): PlayerStatusEffects {
  return {
    burn: { potency: 0, count: 0 },
    bleed: { potency: 0, count: 0 },
    tremor: { potency: 0, count: 0 },
    rupture: { potency: 0, count: 0 },
    sinking: { potency: 0, count: 0 },
    poise: { potency: 0, count: 0 },
    charge: { potency: 0, count: 0 },
  };
}

export function createBlankSkill(id: string, name = 'Custom Skill'): Skill {
  return {
    id,
    name,
    basePower: 4,
    coinPower: 3,
    coinCount: 2,
    attackWeight: 1,
    attackType: 'slash',
    affinity: 'wrath',
    tier: 1,
    effects: {
      statusApplications: [],
      supportApplications: [],
      tremorBurst: 0,
      onClashWinSp: 0,
      healOnHit: 0,
      bonusClashPower: 0,
    },
    conditionals: [],
    description: 'Editable combat skill. Configure power, statuses, conditionals, and uploaded skill sprite/SFX.',
    skillSprite: {
      scale: 1,
      flipX: false,
      durationMs: 480,
    },
    sfx: {
      volume: 0.7,
    },
  };
}

export function clampSkillToBalance(
  skill: Skill,
  limits: BalanceLimits = HARD_BALANCE_LIMITS
): Skill {
  const clamp = (n: number, lo: number, hi: number) =>
    Math.max(lo, Math.min(hi, Number.isFinite(n) ? Math.round(n) : lo));

  const coinCount = clamp(skill.coinCount, limits.minCoins, limits.maxCoins);
  const attackWeight = clamp(
    skill.attackWeight ?? 1,
    1,
    limits.maxAttackWeight ?? 8
  );
  let basePower = clamp(skill.basePower, limits.minBasePower, limits.maxBasePower);
  let coinPower = clamp(skill.coinPower, limits.minCoinPower, limits.maxCoinPower);

  // Enforce ceiling on total effective skill ceiling: basePower + max(0, coinPower) * coinCount <= maxTotalSkillPower
  // For negative coin skills, basePower itself must also stay within maxBasePower (<= 14) and >= 0
  if (coinPower > 0) {
    while (basePower + coinPower * coinCount > limits.maxTotalSkillPower) {
      if (coinPower > 1) {
        coinPower -= 1;
      } else if (basePower > limits.minBasePower) {
        basePower -= 1;
      } else {
        break;
      }
    }
  }

  // Clamp status applications & total status budget per skill
  let remainingBudget = limits.maxTotalStatusInflictionPerSkill;
  const statusApplications = (skill.effects?.statusApplications ?? [])
    .slice(0, 12)
    .map((app) => {
      const potency = clamp(
        app.potency,
        0,
        Math.min(limits.maxStatusPotencyPerEffect, remainingBudget)
      );
      remainingBudget = Math.max(0, remainingBudget - potency);
      const count = clamp(
        app.count,
        0,
        Math.min(limits.maxStatusCountPerEffect, remainingBudget)
      );
      remainingBudget = Math.max(0, remainingBudget - count);
      const coinIndex =
        typeof app.coinIndex === 'number' && Number.isFinite(app.coinIndex)
          ? clamp(app.coinIndex, 0, Math.max(0, coinCount - 1))
          : undefined;
      return {
        status: app.status,
        target: app.target === 'self' ? ('self' as const) : ('target' as const),
        potency,
        count,
        ...(coinIndex !== undefined ? { coinIndex } : {}),
      };
    })
    .filter((app) => app.potency > 0 || app.count > 0);

  const supportApplications: SupportApplication[] = (
    skill.effects?.supportApplications ?? []
  )
    .slice(0, 8)
    .map((sup) => {
      const amount = clamp(sup.amount, 1, 20);
      const coinIndex =
        typeof sup.coinIndex === 'number' && Number.isFinite(sup.coinIndex)
          ? clamp(sup.coinIndex, 0, Math.max(0, coinCount - 1))
          : undefined;
      return {
        kind: sup.kind === 'gain_sp' ? ('gain_sp' as const) : ('heal_hp' as const),
        target: sup.target === 'target' ? ('target' as const) : ('self' as const),
        amount,
        ...(coinIndex !== undefined ? { coinIndex } : {}),
      };
    });

  const tremorBurst = clamp(
    skill.effects?.tremorBurst ?? 0,
    0,
    limits.maxTremorBurstPerSkill
  );
  const onClashWinSp = clamp(skill.effects?.onClashWinSp ?? 0, 0, 15);
  const healOnHit = clamp(skill.effects?.healOnHit ?? 0, 0, 15);
  const bonusClashPower = clamp(skill.effects?.bonusClashPower ?? 0, 0, 3);

  // Clamp conditionals
  const conditionals: SkillConditional[] = (skill.conditionals ?? [])
    .slice(0, limits.maxConditionalsPerSkill)
    .map((cond, idx) => {
      const threshold = clamp(cond.threshold, 1, 30);
      const consumeAmount = cond.consumeAmount
        ? clamp(cond.consumeAmount, 0, 20)
        : 0;

      let rewardValue = Number.isFinite(cond.rewardValue)
        ? Math.round(cond.rewardValue)
        : 1;
      switch (cond.rewardType) {
        case 'bonus_base_power':
          rewardValue = clamp(rewardValue, 1, 4);
          break;
        case 'bonus_coin_power':
          rewardValue = clamp(rewardValue, 1, 3);
          break;
        case 'bonus_clash_power':
          rewardValue = clamp(rewardValue, 1, 5);
          break;
        case 'bonus_damage_pct':
          rewardValue = clamp(rewardValue, 5, 50);
          break;
        case 'inflict_status':
        case 'gain_status':
          rewardValue = clamp(rewardValue, 1, 4);
          break;
        case 'tremor_burst':
          rewardValue = clamp(rewardValue, 1, 2);
          break;
        case 'heal_hp':
          rewardValue = clamp(rewardValue, 1, 12);
          break;
        case 'gain_sp':
          rewardValue = clamp(rewardValue, 1, 15);
          break;
      }

      return {
        id: cond.id || `cond_${idx}`,
        subject: cond.subject === 'self' ? 'self' : 'target',
        status: cond.status,
        metric: cond.metric === 'count' ? 'count' : 'potency',
        threshold,
        rewardType: cond.rewardType,
        rewardValue,
        rewardStatus: cond.rewardStatus ?? 'burn',
        rewardStatusMetric:
          cond.rewardStatusMetric === 'count' ? 'count' : 'potency',
        consumeAmount,
      };
    });

  return {
    ...skill,
    name: (skill.name || 'Custom Skill').slice(0, 32),
    basePower,
    coinPower,
    coinCount,
    attackWeight,
    effects: {
      statusApplications,
      supportApplications,
      tremorBurst,
      onClashWinSp,
      healOnHit,
      bonusClashPower,
    },
    conditionals,
  };
}

export function clampConfigToBalance(config: GameConfig): GameConfig {
  const limits = HARD_BALANCE_LIMITS;
  const clampedSkills: Record<string, Skill> = {};
  for (const [id, sk] of Object.entries(config.skills ?? {})) {
    clampedSkills[id] = clampSkillToBalance(sk, limits);
  }

  // Guarantee at least 2 skills exist so turn hands remain valid
  if (Object.keys(clampedSkills).length === 0) {
    const fallback = createBlankSkill('custom_skill_1', 'Strike I');
    clampedSkills[fallback.id] = fallback;
  }

  return {
    ...config,
    startingHp: Math.max(60, Math.min(250, Math.round(config.startingHp || 120))),
    balanceLimits: limits,
    skills: clampedSkills,
    playerResistances: clampResistancesToBalance(config.playerResistances),
  };
}

export const DEFAULT_BILLBOARD_STYLE: SkillBillboardStyle = {
  backgroundColor: '#220b0f',
  borderColor: '#220b0f',
  textColor: '#fef08a',
  coinShape: 'circle',
  scale: 1,
  showFormula: true,
  showAffinityBar: true,
  showEffects: true,
  glowIntensity: 0,
};

export const SUPPLY_UPGRADES: Record<string, SupplyUpgrade> = {
  vitality_pack: {
    id: 'vitality_pack',
    name: '+25 Max HP & Heal',
    description: 'Increases Max HP by 25 and heals 25 HP immediately.',
    bonusMaxHp: 25,
  },
  speed_gear: {
    id: 'speed_gear',
    name: '+2 Slot Speed',
    description: 'Permanently increases rolled speed on both slots by +2.',
    bonusSpeed: 2,
  },
  sanity_focus: {
    id: 'sanity_focus',
    name: '+8 SP / Turn',
    description: 'Recover 8 Sanity at the start of every planning turn.',
    bonusSpPerTurn: 8,
  },
  power_calibration: {
    id: 'power_calibration',
    name: '+1 Base Power',
    description: 'Adds +1 Base Power to all slotted skills this match.',
    bonusBasePower: 1,
  },
};

export function createInitialStarterSkills(): Record<string, Skill> {
  const s1 = createBlankSkill('slot_skill_1', 'Custom Strike I');
  s1.affinity = 'wrath';
  s1.attackType = 'slash';
  s1.basePower = 4;
  s1.coinPower = 3;
  s1.coinCount = 2;
  s1.effects.statusApplications = [
    { status: 'bleed', target: 'target', potency: 2, count: 1, coinIndex: 0 },
    { status: 'bleed', target: 'target', potency: 1, count: 1, coinIndex: 1 },
  ];

  const s2 = createBlankSkill('slot_skill_2', 'Custom Strike II');
  s2.affinity = 'lust';
  s2.attackType = 'pierce';
  s2.basePower = 3;
  s2.coinPower = 3;
  s2.coinCount = 3;
  s2.effects.statusApplications = [
    { status: 'burn', target: 'target', potency: 1, count: 1, coinIndex: 0 },
    { status: 'burn', target: 'target', potency: 2, count: 1, coinIndex: 2 },
  ];

  const s3 = createBlankSkill('slot_skill_3', 'Custom Strike III');
  s3.affinity = 'sloth';
  s3.attackType = 'blunt';
  s3.basePower = 5;
  s3.coinPower = 3;
  s3.coinCount = 2;
  s3.effects.statusApplications = [
    { status: 'tremor', target: 'target', potency: 2, count: 1, coinIndex: 0 },
    { status: 'tremor', target: 'target', potency: 1, count: 1, coinIndex: 1 },
  ];
  s3.effects.tremorBurst = 1;

  const s4 = createBlankSkill('slot_skill_4', 'Custom Strike IV');
  s4.affinity = 'gloom';
  s4.attackType = 'pierce';
  s4.basePower = 4;
  s4.coinPower = 3;
  s4.coinCount = 2;
  s4.effects.statusApplications = [
    { status: 'charge', target: 'self', potency: 1, count: 3, coinIndex: 0 },
    { status: 'sinking', target: 'target', potency: 2, count: 2, coinIndex: 1 },
  ];
  s4.conditionals = [
    {
      id: 'cond_charge_power',
      subject: 'self',
      status: 'charge',
      metric: 'count',
      threshold: 3,
      rewardType: 'bonus_coin_power',
      rewardValue: 2,
      consumeAmount: 3,
    },
  ];

  const s5 = createBlankSkill('slot_skill_5', 'Custom Strike V');
  s5.affinity = 'pride';
  s5.attackType = 'slash';
  s5.basePower = 4;
  s5.coinPower = 4;
  s5.coinCount = 2;
  s5.effects.statusApplications = [
    { status: 'poise', target: 'self', potency: 2, count: 2, coinIndex: 0 },
    { status: 'rupture', target: 'target', potency: 2, count: 1, coinIndex: 1 },
  ];
  s5.conditionals = [
    {
      id: 'cond_poise_dmg',
      subject: 'self',
      status: 'poise',
      metric: 'potency',
      threshold: 4,
      rewardType: 'bonus_damage_pct',
      rewardValue: 25,
    },
  ];

  return {
    [s1.id]: s1,
    [s2.id]: s2,
    [s3.id]: s3,
    [s4.id]: s4,
    [s5.id]: s5,
  };
}

export function createInitialGameConfig(): GameConfig {
  return {
    startingHp: 120,
    balanceLimits: HARD_BALANCE_LIMITS,
    skills: createInitialStarterSkills(),
    playerResistances: { ...DEFAULT_RESISTANCES },
    billboardStyle: DEFAULT_BILLBOARD_STYLE,
    eventSfx: {
      coinFlip: {
        customAudioDataUrl:
          '/assets/aistudio/limbus-company-clash-made-with-Voicemod_35040a9a.mp3',
        customFileName: 'limbus-company-clash.mp3',
        volume: 0.75,
      },
      coinBreak: { volume: 0.6 },
      clashWin: { volume: 0.6 },
    },
  };
}

export function createStarterDeckIds(config: GameConfig): string[] {
  const ids = Object.keys(config.skills);
  if (ids.length === 0) return [];
  const deck: string[] = [];
  for (let i = 0; i < 10; i++) {
    deck.push(ids[i % ids.length]);
  }
  return deck;
}

export function getPlayerConfig(
  room: Pick<RoomState, 'config' | 'playerConfigs'>,
  playerId: string | undefined | null
): GameConfig {
  if (!playerId || playerId.startsWith('bot_')) {
    return room.config;
  }
  if (room.playerConfigs?.[playerId]) {
    return room.playerConfigs[playerId];
  }
  return room.config;
}
