export type SinAffinity =
  | 'wrath'
  | 'lust'
  | 'sloth'
  | 'gluttony'
  | 'gloom'
  | 'pride'
  | 'envy';

export type AttackType = 'slash' | 'pierce' | 'blunt';

export type AttackResistances = Record<AttackType, number>;

export type StatusKey =
  | 'burn'
  | 'bleed'
  | 'tremor'
  | 'rupture'
  | 'sinking'
  | 'poise'
  | 'charge';

export interface StatusStack {
  potency: number;
  count: number;
}

export type PlayerStatusEffects = Record<StatusKey, StatusStack>;

export interface StatusApplication {
  status: StatusKey;
  target: 'target' | 'self';
  potency: number;
  count: number;
  /** 0-indexed coin that inflicts this status; undefined means every coin */
  coinIndex?: number;
}

export type SupportEffectKind = 'heal_hp' | 'gain_sp';

export interface SupportApplication {
  kind: SupportEffectKind;
  target: 'self' | 'target';
  amount: number;
  /** 0-indexed coin that triggers this; undefined means every coin */
  coinIndex?: number;
}

export type ConditionalSubject = 'self' | 'target';
export type ConditionalMetric = 'potency' | 'count';
export type ConditionalRewardType =
  | 'bonus_base_power'
  | 'bonus_coin_power'
  | 'bonus_clash_power'
  | 'bonus_damage_pct'
  | 'inflict_status'
  | 'gain_status'
  | 'tremor_burst'
  | 'heal_hp'
  | 'gain_sp';

export interface SkillConditional {
  id: string;
  subject: ConditionalSubject;
  status: StatusKey;
  metric: ConditionalMetric;
  threshold: number;
  rewardType: ConditionalRewardType;
  rewardValue: number;
  rewardStatus?: StatusKey;
  rewardStatusMetric?: ConditionalMetric;
  consumeAmount?: number;
}

export interface SkillSpriteConfig {
  customImageUrl?: string;
  customImageName?: string;
  mediaKind?: 'image' | 'video';
  scale: number;
  flipX: boolean;
  durationMs: number;
}

export interface AttackVfxConfig {
  customImageUrl?: string;
  customImageName?: string;
  scale: number;
  flipX: boolean;
}

export interface SFXConfig {
  customAudioDataUrl?: string;
  customFileName?: string;
  volume: number;
}

export type CoinShape = 'circle' | 'square' | 'diamond';

export interface SkillBillboardStyle {
  backgroundColor: string;
  borderColor: string;
  textColor: string;
  coinShape: CoinShape;
  scale: number;
  showFormula: boolean;
  showAffinityBar: boolean;
  showEffects: boolean;
  glowIntensity: number;
}

export interface SpriteConfig {
  customImageUrl?: string;
  customImageName?: string;
  mediaKind?: 'image' | 'video';
  scale: number;
  flipX: boolean;
}

export interface SkillEffects {
  statusApplications: StatusApplication[];
  supportApplications?: SupportApplication[];
  tremorBurst?: number;
  onClashWinSp?: number;
  healOnHit?: number;
  bonusClashPower?: number;
}

export interface Skill {
  id: string;
  name: string;
  basePower: number;
  coinPower: number;
  coinCount: number;
  /** How many targets this skill can strike at once (1..8) */
  attackWeight?: number;
  attackType: AttackType;
  affinity: SinAffinity;
  tier: 1 | 2 | 3;
  effects: SkillEffects;
  conditionals: SkillConditional[];
  description: string;
  skillSprite: SkillSpriteConfig;
  attackVfx?: AttackVfxConfig;
  sfx: SFXConfig;
}

export interface BalanceLimits {
  minBasePower: number;
  maxBasePower: number;
  minCoinPower: number;
  maxCoinPower: number;
  minCoins: number;
  maxCoins: number;
  maxAttackWeight: number;
  maxTotalSkillPower: number;
  maxStatusPotencyPerEffect: number;
  maxStatusCountPerEffect: number;
  maxTotalStatusInflictionPerSkill: number;
  maxConditionalsPerSkill: number;
  maxTremorBurstPerSkill: number;
}

export interface SupplyUpgrade {
  id: string;
  name: string;
  description: string;
  bonusMaxHp?: number;
  bonusSpeed?: number;
  bonusSpPerTurn?: number;
  bonusCoinPower?: number;
  bonusBasePower?: number;
}

export interface CombatSlot {
  slotIndex: 0 | 1;
  speed: number;
  selectedSkillId: string | null;
  targetPlayerId: string | null;
  targetSlotIndex: 0 | 1 | null;
  extraTargets?: Array<{ playerId: string; slotIndex: 0 | 1 }>;
}

export interface PlayerState {
  id: string;
  name: string;
  isBot: boolean;
  isHost: boolean;
  connected: boolean;
  ready: boolean;
  hp: number;
  maxHp: number;
  sp: number;
  staggerThreshold: number;
  staggered: boolean;
  alive: boolean;
  teamColor: string;
  sprite: SpriteConfig;
  resistances?: AttackResistances;
  statuses: PlayerStatusEffects;
  deck: string[];
  turnHand: string[];
  slots: [CombatSlot, CombatSlot];
  upgrades: string[];
  kills: number;
  damageDealt: number;
}

export type GamePhase =
  | 'LOBBY'
  | 'PLANNING'
  | 'COMBAT'
  | 'ROGUELIKE_DRAFT'
  | 'VICTORY';

export interface CoinFlipResult {
  coinIndex: number;
  isHeads: boolean;
  contribution: number;
}

export interface ClashStep {
  roundIndex: number;
  leftCoinsRemaining: number;
  rightCoinsRemaining: number;
  leftFlips: CoinFlipResult[];
  rightFlips: CoinFlipResult[];
  leftTotalPower: number;
  rightTotalPower: number;
  winner: 'left' | 'right' | 'tie';
  shatteredSide: 'left' | 'right' | null;
}

export interface HitCoinEvent {
  coinIndex: number;
  isHeads: boolean;
  rollPower: number;
  damage: number;
  resistanceMult?: number;
  isCrit: boolean;
  inflictedStatuses?: Array<{
    target: 'self' | 'target';
    status: StatusKey;
    potency: number;
    count: number;
  }>;
  inflictedSupport?: Array<{
    target: 'self' | 'target';
    kind: SupportEffectKind;
    amount: number;
  }>;
  triggeredBleed: number;
  triggeredRupture: number;
  triggeredSinkingSp: number;
  triggeredSinkingHp: number;
  triggeredTremorBurst: number;
  appliedStagger: boolean;
}

export interface SplashTargetResult {
  targetPlayerId: string;
  hitEvents: HitCoinEvent[];
  totalDamage: number;
  hpBefore: number;
  hpAfter: number;
  staggered: boolean;
  defeated: boolean;
}

export interface CombatEncounter {
  id: string;
  kind: 'clash' | 'one_sided';
  leftPlayerId: string;
  leftSlotIndex: 0 | 1;
  leftSkillId: string;
  rightPlayerId: string;
  rightSlotIndex: 0 | 1;
  rightSkillId: string | null;
  clashSteps: ClashStep[];
  winnerSide: 'left' | 'right';
  hitEvents: HitCoinEvent[];
  totalDamage: number;
  defenderHpBefore: number;
  defenderHpAfter: number;
  defenderStaggered: boolean;
  defenderDefeated: boolean;
  splashResults?: SplashTargetResult[];
  activatedConditionals: string[];
  summaryText: string;
}

export interface CombatResolutionPacket {
  turn: number;
  round: number;
  encounters: CombatEncounter[];
  endOfTurnEffects: Array<{
    playerId: string;
    burnDamage: number;
    spDelta: number;
    hpAfter: number;
    defeated: boolean;
  }>;
  updatedPlayers: PlayerState[];
  roundWinnerId: string | null;
  nextPhase: GamePhase;
  draftOptionsByPlayer: Record<string, { skills: string[]; upgrades: string[] }>;
}

export interface GameConfig {
  startingHp: number;
  arenaBackgroundUrl?: string;
  arenaBackgroundName?: string;
  balanceLimits: BalanceLimits;
  skills: Record<string, Skill>;
  playerResistances?: AttackResistances;
  attackVfx?: Partial<Record<AttackType, AttackVfxConfig>>;
  billboardStyle: SkillBillboardStyle;
  eventSfx: {
    coinFlip: SFXConfig;
    coinBreak: SFXConfig;
    clashWin: SFXConfig;
  };
}

export interface RoomState {
  roomId: string;
  name: string;
  round: number;
  turn: number;
  maxRounds: number;
  phase: GamePhase;
  targetPlayerCount: number;
  players: PlayerState[];
  config: GameConfig;
  playerConfigs?: Record<string, GameConfig>;
  lastResolution: CombatResolutionPacket | null;
  draftChoicesPicked: Record<string, boolean>;
  draftOptionsByPlayer: Record<string, { skills: string[]; upgrades: string[] }>;
}

export type ClientToServerMessage =
  | {
      type: 'room:join';
      roomId: string;
      playerName: string;
      clientId: string;
      desiredPlayers?: number;
      sprite?: SpriteConfig;
      customConfig?: GameConfig;
    }
  | { type: 'room:add_bot' }
  | { type: 'room:remove_bot'; botId: string }
  | { type: 'room:set_player_count'; count: number }
  | { type: 'room:start_match' }
  | { type: 'room:restart_match' }
  | {
      type: 'turn:update_slot';
      slotIndex: 0 | 1;
      selectedSkillId: string | null;
      targetPlayerId: string | null;
      targetSlotIndex: 0 | 1 | null;
      extraTargets?: Array<{ playerId: string; slotIndex: 0 | 1 }>;
    }
  | { type: 'turn:set_ready'; ready: boolean }
  | { type: 'combat:skip' }
  | { type: 'draft:pick'; skillId?: string; upgradeId?: string }
  | { type: 'config:update'; config: GameConfig }
  | { type: 'player:update_sprite'; playerId: string; sprite: SpriteConfig }
  | { type: 'net:ping'; timestamp: number }
  | { type: 'net:pong'; timestamp: number };

export type ServerToClientMessage =
  | { type: 'room:state'; room: RoomState; yourPlayerId: string }
  | { type: 'combat:resolved'; resolution: CombatResolutionPacket; room: RoomState }
  | { type: 'room:error'; message: string }
  | { type: 'net:ping'; timestamp: number }
  | { type: 'net:pong'; timestamp: number };

