import { useEffect, useState, type ChangeEvent } from 'react';
import {
  Download,
  FolderOpen,
  ImagePlus,
  Play,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import type {
  AttackType,
  AttackVfxConfig,
  CoinFlipResult,
  CoinShape,
  ConditionalMetric,
  ConditionalRewardType,
  ConditionalSubject,
  GameConfig,
  PlayerState,
  SFXConfig,
  SinAffinity,
  Skill,
  SkillConditional,
  SpriteConfig,
  StatusApplication,
  StatusKey,
  SupportApplication,
  SupportEffectKind,
} from '../shared/gameTypes.ts';
import {
  DEFAULT_RESISTANCES,
  HARD_BALANCE_LIMITS,
  RESISTANCE_PRESETS,
  SIN_COLORS,
  STATUS_META,
  clampConfigToBalance,
  clampResistancesToBalance,
  clampSkillToBalance,
  createBlankSkill,
  createInitialGameConfig,
} from '../shared/gameConfig.ts';
import {
  deletePersonalJsonPreset,
  loadPersonalJsonPresets,
  saveActivePersonalConfig,
  savePersonalJsonPreset,
  type SavedJsonPreset,
} from '../shared/localPresets.ts';
import { playSfx } from '../audio/sfxEngine.ts';
import { FighterSprite } from './FighterSprite.tsx';
import { SkillBillboard } from './SkillBillboard.tsx';

export type EditorTab = 'skills' | 'sprites' | 'skill_media';

interface GameEditorProps {
  activeTab: EditorTab;
  onChangeTab: (tab: EditorTab) => void;
  config: GameConfig;
  players: PlayerState[];
  yourPlayerId: string;
  isHost?: boolean;
  onSaveConfig: (nextConfig: GameConfig) => void;
  onUpdatePlayerSprite: (playerId: string, sprite: SpriteConfig) => void;
  onBackToArena: () => void;
}

const ALL_STATUSES: StatusKey[] = [
  'burn',
  'bleed',
  'tremor',
  'rupture',
  'sinking',
  'poise',
  'charge',
];

const REWARD_LABELS: Array<{ id: ConditionalRewardType; label: string }> = [
  { id: 'bonus_base_power', label: '+ Base Power' },
  { id: 'bonus_coin_power', label: '+ Coin Power' },
  { id: 'bonus_clash_power', label: '+ Clash Power' },
  { id: 'bonus_damage_pct', label: '+ Damage %' },
  { id: 'inflict_status', label: 'Inflict Status' },
  { id: 'gain_status', label: 'Gain Status (Self)' },
  { id: 'tremor_burst', label: 'Trigger Tremor Burst' },
  { id: 'heal_hp', label: 'Heal HP' },
  { id: 'gain_sp', label: 'Gain SP' },
];

export function GameEditor({
  activeTab,
  onChangeTab,
  config,
  players,
  yourPlayerId,
  isHost = false,
  onSaveConfig,
  onUpdatePlayerSprite,
  onBackToArena,
}: GameEditorProps) {
  const [draftConfig, setDraftConfig] = useState<GameConfig>(() =>
    structuredClone(config)
  );
  const skillIds = Object.keys(draftConfig.skills);
  const [selectedSkillId, setSelectedSkillId] = useState<string>(
    skillIds[0] ?? ''
  );
  const [testFlips, setTestFlips] = useState<CoinFlipResult[] | undefined>(
    undefined
  );
  const [testPower, setTestPower] = useState<number | undefined>(undefined);
  const [savedPresets, setSavedPresets] = useState<SavedJsonPreset[]>(() =>
    loadPersonalJsonPresets()
  );
  const [presetNameInput, setPresetNameInput] = useState('');

  const [selectedPlayerId, setSelectedPlayerId] = useState<string>(
    yourPlayerId || players[0]?.id || ''
  );
  const selectedPlayer =
    players.find((p) => p.id === selectedPlayerId) ?? players[0];
  const [draftSprite, setDraftSprite] = useState<SpriteConfig>(() =>
    structuredClone(
      selectedPlayer?.sprite ?? {
        scale: 1,
        flipX: false,
      }
    )
  );

  const [sfxTarget, setSfxTarget] = useState<
    'skill' | 'coinFlip' | 'coinBreak' | 'clashWin'
  >('skill');
  const [previewSkillSpriteActive, setPreviewSkillSpriteActive] = useState(false);

  useEffect(() => {
    setDraftConfig(structuredClone(config));
    if (!config.skills[selectedSkillId]) {
      const first = Object.keys(config.skills)[0] ?? '';
      setSelectedSkillId(first);
    }
  }, [config]);

  useEffect(() => {
    if (selectedPlayer) {
      setDraftSprite(structuredClone(selectedPlayer.sprite));
    }
  }, [selectedPlayerId, players]);

  const limits = draftConfig.balanceLimits ?? HARD_BALANCE_LIMITS;
  const currentSkill: Skill | undefined = draftConfig.skills[selectedSkillId];

  const commitConfig = (next: GameConfig) => {
    const clamped = clampConfigToBalance(next);
    setDraftConfig(clamped);
    onSaveConfig(clamped);
  };

  const updateCurrentSkill = (patch: Partial<Skill>) => {
    if (!currentSkill) return;
    const merged = clampSkillToBalance({ ...currentSkill, ...patch }, limits);
    const updated: GameConfig = {
      ...draftConfig,
      skills: {
        ...draftConfig.skills,
        [currentSkill.id]: merged,
      },
    };
    commitConfig(updated);
  };

  const handleAddSkill = () => {
    const newId = `custom_skill_${Date.now().toString(36)}`;
    const fresh = createBlankSkill(
      newId,
      `Custom Skill ${Object.keys(draftConfig.skills).length + 1}`
    );
    const updated: GameConfig = {
      ...draftConfig,
      skills: {
        ...draftConfig.skills,
        [newId]: fresh,
      },
    };
    commitConfig(updated);
    setSelectedSkillId(newId);
  };

  const handleDeleteSkill = (id: string) => {
    if (Object.keys(draftConfig.skills).length <= 2) return;
    const nextSkills = { ...draftConfig.skills };
    delete nextSkills[id];
    const nextConfig = { ...draftConfig, skills: nextSkills };
    commitConfig(nextConfig);
    setSelectedSkillId(Object.keys(nextSkills)[0] ?? '');
  };

  const runTestCoinFlip = () => {
    if (!currentSkill) return;
    const flips: CoinFlipResult[] = [];
    let total = currentSkill.basePower;
    for (let i = 0; i < currentSkill.coinCount; i++) {
      const isHeads = Math.random() < 0.65;
      const contrib = isHeads ? currentSkill.coinPower : 0;
      total += contrib;
      flips.push({ coinIndex: i, isHeads, contribution: contrib });
    }
    setTestFlips(flips);
    setTestPower(total);
    playSfx(draftConfig.eventSfx.coinFlip);
  };

  const commitSprite = (next: SpriteConfig) => {
    setDraftSprite(next);
    if (selectedPlayer) {
      onUpdatePlayerSprite(selectedPlayer.id, next);
    }
  };

  const handleUploadSpriteImage = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const isVideo = file.type.startsWith('video/');
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        commitSprite({
          ...draftSprite,
          customImageUrl: reader.result,
          customImageName: file.name,
          mediaKind: isVideo ? 'video' : 'image',
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleUploadArenaBackground = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        commitConfig({
          ...draftConfig,
          arenaBackgroundUrl: reader.result,
          arenaBackgroundName: file.name,
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleUploadSkillSpriteMedia = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !currentSkill) return;
    const isVideo = file.type.startsWith('video/');
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      updateCurrentSkill({
        skillSprite: {
          ...currentSkill.skillSprite,
          customImageUrl: reader.result,
          customImageName: file.name,
          mediaKind: isVideo ? 'video' : 'image',
        },
      });
    };
    reader.readAsDataURL(file);
  };

  const handleUploadGlobalAttackVfx = (
    attackType: AttackType,
    e: ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const prev = draftConfig.attackVfx?.[attackType] ?? {
        scale: 1,
        flipX: false,
      };
      commitConfig({
        ...draftConfig,
        attackVfx: {
          ...(draftConfig.attackVfx ?? {}),
          [attackType]: {
            ...prev,
            customImageUrl: reader.result,
            customImageName: file.name,
          },
        },
      });
    };
    reader.readAsDataURL(file);
  };

  const updateGlobalAttackVfx = (
    attackType: AttackType,
    patch: Partial<AttackVfxConfig>
  ) => {
    const prev = draftConfig.attackVfx?.[attackType] ?? {
      scale: 1,
      flipX: false,
    };
    commitConfig({
      ...draftConfig,
      attackVfx: {
        ...(draftConfig.attackVfx ?? {}),
        [attackType]: { ...prev, ...patch },
      },
    });
  };

  const handleUploadSkillAttackVfx = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !currentSkill) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const prev = currentSkill.attackVfx ?? { scale: 1, flipX: false };
      updateCurrentSkill({
        attackVfx: {
          ...prev,
          customImageUrl: reader.result,
          customImageName: file.name,
        },
      });
    };
    reader.readAsDataURL(file);
  };

  const handleUploadAudio = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const patch: Partial<SFXConfig> = {
        customAudioDataUrl: reader.result,
        customFileName: file.name,
      };
      if (sfxTarget === 'skill' && currentSkill) {
        updateCurrentSkill({ sfx: { ...currentSkill.sfx, ...patch } });
      } else if (sfxTarget !== 'skill') {
        commitConfig({
          ...draftConfig,
          eventSfx: {
            ...draftConfig.eventSfx,
            [sfxTarget]: { ...draftConfig.eventSfx[sfxTarget], ...patch },
          },
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const activeSfx: SFXConfig =
    sfxTarget === 'skill' && currentSkill
      ? currentSkill.sfx
      : draftConfig.eventSfx[sfxTarget === 'skill' ? 'coinFlip' : sfxTarget];

  const updateActiveSfx = (patch: Partial<SFXConfig>) => {
    if (sfxTarget === 'skill' && currentSkill) {
      updateCurrentSkill({ sfx: { ...currentSkill.sfx, ...patch } });
    } else if (sfxTarget !== 'skill') {
      commitConfig({
        ...draftConfig,
        eventSfx: {
          ...draftConfig.eventSfx,
          [sfxTarget]: { ...draftConfig.eventSfx[sfxTarget], ...patch },
        },
      });
    }
  };

  const triggerSkillMediaPreview = () => {
    setPreviewSkillSpriteActive(true);
    playSfx(activeSfx);
    const dur = currentSkill?.skillSprite.durationMs ?? 480;
    setTimeout(() => setPreviewSkillSpriteActive(false), Math.max(250, dur));
  };

  const exportConfigJson = () => {
    const blob = new Blob([JSON.stringify(draftConfig, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'custom_limbus_build.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const importConfigJson = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as GameConfig;
        if (parsed && parsed.skills && parsed.billboardStyle) {
          commitConfig(parsed);
          setSelectedSkillId(Object.keys(parsed.skills)[0] ?? '');
          const cleanName = file.name.replace(/\.json$/i, '') || 'Imported Preset';
          setSavedPresets(savePersonalJsonPreset(cleanName, parsed));
        }
      } catch {
        // Ignore invalid JSON file
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleSavePreset = () => {
    const label = presetNameInput.trim() || 'My Preset';
    setSavedPresets(savePersonalJsonPreset(label, draftConfig));
    setPresetNameInput('');
  };

  const handleLoadPreset = (preset: SavedJsonPreset) => {
    commitConfig(preset.config);
    setSelectedSkillId(Object.keys(preset.config.skills)[0] ?? '');
  };

  const handleDeletePreset = (id: string) => {
    setSavedPresets(deletePersonalJsonPreset(id));
  };

  const handleResetDefault = () => {
    const fresh = createInitialGameConfig();
    setDraftConfig(fresh);
    onSaveConfig(fresh);
    saveActivePersonalConfig(null);
    setSelectedSkillId(Object.keys(fresh.skills)[0] ?? '');
  };

  const currentPowerCeiling = currentSkill
    ? currentSkill.basePower +
      Math.max(0, currentSkill.coinPower) * currentSkill.coinCount
    : 0;

  const currentStatusBudgetUsed = currentSkill
    ? currentSkill.effects.statusApplications.reduce(
        (sum, app) => sum + app.potency + app.count,
        0
      )
    : 0;

  const addStatusApplication = () => {
    if (!currentSkill) return;
    if (currentSkill.effects.statusApplications.length >= 12) return;
    if (currentStatusBudgetUsed >= limits.maxTotalStatusInflictionPerSkill) return;
    const nextCoin = Math.min(
      Math.max(0, currentSkill.coinCount - 1),
      currentSkill.effects.statusApplications.length
    );
    const nextApps: StatusApplication[] = [
      ...currentSkill.effects.statusApplications,
      { status: 'burn', target: 'target', potency: 1, count: 1, coinIndex: nextCoin },
    ];
    updateCurrentSkill({
      effects: { ...currentSkill.effects, statusApplications: nextApps },
    });
  };

  const updateStatusApplication = (
    idx: number,
    patch: Partial<StatusApplication>
  ) => {
    if (!currentSkill) return;
    const nextApps = currentSkill.effects.statusApplications.map((app, i) =>
      i === idx ? { ...app, ...patch } : app
    );
    updateCurrentSkill({
      effects: { ...currentSkill.effects, statusApplications: nextApps },
    });
  };

  const removeStatusApplication = (idx: number) => {
    if (!currentSkill) return;
    const nextApps = currentSkill.effects.statusApplications.filter(
      (_, i) => i !== idx
    );
    updateCurrentSkill({
      effects: { ...currentSkill.effects, statusApplications: nextApps },
    });
  };

  const addSupportApplication = () => {
    if (!currentSkill) return;
    const existing = currentSkill.effects.supportApplications ?? [];
    if (existing.length >= 8) return;
    const nextSup: SupportApplication = {
      kind: 'heal_hp',
      target: 'self',
      amount: 4,
      coinIndex: 0,
    };
    updateCurrentSkill({
      effects: {
        ...currentSkill.effects,
        supportApplications: [...existing, nextSup],
      },
    });
  };

  const updateSupportApplication = (
    idx: number,
    patch: Partial<SupportApplication>
  ) => {
    if (!currentSkill) return;
    const existing = currentSkill.effects.supportApplications ?? [];
    const nextSup = existing.map((sup, i) =>
      i === idx ? { ...sup, ...patch } : sup
    );
    updateCurrentSkill({
      effects: { ...currentSkill.effects, supportApplications: nextSup },
    });
  };

  const removeSupportApplication = (idx: number) => {
    if (!currentSkill) return;
    const existing = currentSkill.effects.supportApplications ?? [];
    const nextSup = existing.filter((_, i) => i !== idx);
    updateCurrentSkill({
      effects: { ...currentSkill.effects, supportApplications: nextSup },
    });
  };

  const addConditional = () => {
    if (!currentSkill) return;
    if (currentSkill.conditionals.length >= limits.maxConditionalsPerSkill) return;
    const newCond: SkillConditional = {
      id: `cond_${Date.now().toString(36)}`,
      subject: 'target',
      status: 'burn',
      metric: 'potency',
      threshold: 4,
      rewardType: 'bonus_coin_power',
      rewardValue: 1,
      rewardStatus: 'burn',
      rewardStatusMetric: 'potency',
      consumeAmount: 0,
    };
    updateCurrentSkill({
      conditionals: [...currentSkill.conditionals, newCond],
    });
  };

  const updateConditional = (
    idx: number,
    patch: Partial<SkillConditional>
  ) => {
    if (!currentSkill) return;
    const nextConds = currentSkill.conditionals.map((c, i) =>
      i === idx ? { ...c, ...patch } : c
    );
    updateCurrentSkill({ conditionals: nextConds });
  };

  const removeConditional = (idx: number) => {
    if (!currentSkill) return;
    const nextConds = currentSkill.conditionals.filter((_, i) => i !== idx);
    updateCurrentSkill({ conditionals: nextConds });
  };

  return (
    <div className="space-y-3">
      {/* Studio Sub-Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 rounded bg-[#16080b] px-3 py-2">
        <div className="flex items-center gap-1 p-1 rounded bg-[#0a0607] overflow-x-auto max-w-full">
          {(
            [
              { id: 'skills', label: 'Skills & Balance' },
              { id: 'sprites', label: 'PNG & Sprite Editor' },
              { id: 'skill_media', label: 'Skill Sprites, VFX & SFX' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onChangeTab(t.id)}
              className={`min-h-[38px] sm:min-h-0 px-3 py-1.5 sm:py-1 rounded text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                activeTab === t.id
                  ? 'bg-[#eab308] text-[#080607]'
                  : 'text-[#d8c7b8] hover:text-[#fef08a]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={exportConfigJson}
            className="min-h-[38px] sm:min-h-0 px-2.5 py-1.5 rounded text-xs font-medium bg-[#290e13] hover:bg-[#38131a] text-[#f5ebd6] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" /> Export JSON
          </button>
          <label className="min-h-[38px] sm:min-h-0 px-2.5 py-1.5 rounded text-xs font-medium bg-[#290e13] hover:bg-[#38131a] text-[#f5ebd6] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0">
            <FolderOpen className="w-3.5 h-3.5" /> Import JSON
            <input
              type="file"
              accept="application/json,.json"
              onChange={importConfigJson}
              className="hidden"
            />
          </label>
          <button
            type="button"
            onClick={onBackToArena}
            className="min-h-[38px] sm:min-h-0 px-3.5 py-1.5 rounded text-xs font-semibold bg-[#eab308] hover:bg-[#facc15] text-[#080607] whitespace-nowrap shrink-0"
          >
            Return to Arena
          </button>
        </div>
      </div>

      {/* Private Client-Only JSON Preset Bar */}
      <div className="rounded bg-[#120709] px-3 py-2 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="text-[11px] font-semibold text-[#facc15] whitespace-nowrap">
            Your Private JSON Presets
          </span>
          <span className="text-[11px] text-[#cbb5a2]">
            Saved in this browser only & applied solely to your fighter
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <input
            type="text"
            value={presetNameInput}
            onChange={(e) => setPresetNameInput(e.target.value)}
            placeholder="Preset name..."
            maxLength={32}
            className="h-8 px-2.5 rounded bg-[#0a0607] text-xs text-[#f5ebd6] placeholder:text-[#7c6655] focus:outline-none w-36 sm:w-44"
          />
          <button
            type="button"
            onClick={handleSavePreset}
            className="h-8 px-2.5 rounded text-xs font-medium bg-[#290e13] hover:bg-[#38131a] text-[#fef08a] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Save className="w-3.5 h-3.5" /> Save Preset
          </button>
          <button
            type="button"
            onClick={handleResetDefault}
            className="h-8 px-2.5 rounded text-xs font-medium bg-[#1f0a0e] hover:bg-[#2d0e14] text-[#cbb5a2] hover:text-[#f5ebd6] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset Default
          </button>
        </div>

        {savedPresets.length > 0 && (
          <div className="w-full flex flex-wrap items-center gap-1.5 pt-1">
            {savedPresets.map((preset) => (
              <div
                key={preset.id}
                className="inline-flex items-center rounded bg-[#220b0f] overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => handleLoadPreset(preset)}
                  className="px-2.5 py-1 text-xs font-medium text-[#f5ebd6] hover:bg-[#38131a] hover:text-[#fef08a] transition-colors whitespace-nowrap shrink-0"
                  title="Load this personal preset for your fighter"
                >
                  {preset.name}
                </button>
                <button
                  type="button"
                  onClick={() => handleDeletePreset(preset.id)}
                  className="px-1.5 py-1 text-[#cbb5a2] hover:text-[#f87171] hover:bg-[#38131a] transition-colors shrink-0"
                  aria-label={`Delete preset ${preset.name}`}
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* TAB 1: SKILLS, BALANCE LIMITS, STATUSES, CONDITIONALS & BILLBOARD */}
      {activeTab === 'skills' && currentSkill && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 sm:gap-3.5 items-start">
          {/* Skill List & Match HP */}
          <div className="lg:col-span-3 rounded bg-[#16080b] p-2.5 sm:p-3.5 space-y-2 sm:space-y-3 lg:max-h-[calc(100vh-132px)] flex flex-col">
            <div className="flex items-center justify-between shrink-0">
              <h3 className="text-xs font-semibold text-[#facc15]">
                Custom Skills ({skillIds.length})
              </h3>
              <button
                type="button"
                onClick={handleAddSkill}
                className="px-2 py-1 rounded text-xs font-medium bg-[#eab308] text-[#080607] inline-flex items-center gap-1"
              >
                <Plus className="w-3 h-3" /> New
              </button>
            </div>

            <div className="flex lg:flex-col gap-1.5 overflow-x-auto pb-1 lg:pb-0 lg:space-y-1 lg:flex-1 lg:min-h-0 lg:overflow-y-auto pr-1">
              {skillIds.map((id) => {
                const sk = draftConfig.skills[id];
                const sin = SIN_COLORS[sk.affinity];
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setSelectedSkillId(id);
                      setTestFlips(undefined);
                      setTestPower(undefined);
                    }}
                    className={`shrink-0 lg:shrink lg:w-full text-left px-2.5 py-1.5 rounded text-xs transition-colors flex items-center justify-between gap-2 ${
                      selectedSkillId === id
                        ? 'bg-[#3b1219] text-[#fef08a]'
                        : 'bg-[#220b0f] text-[#e8d9cb] hover:bg-[#2c0e14]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: sin.primary }}
                      />
                      <span className="truncate font-medium">{sk.name}</span>
                    </div>
                    <span className="font-mono-tabular text-[11px] opacity-75 shrink-0">
                      {sk.basePower}
                      {sk.coinPower >= 0 ? `+${sk.coinPower}` : sk.coinPower}×{sk.coinCount}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="pt-1 sm:pt-2 space-y-1 text-xs shrink-0">
              <label className="block text-[#cbb5a2]">
                Match Starting HP ({draftConfig.startingHp}){!isHost ? ' · Host only' : ''}
              </label>
              <input
                type="range"
                min={60}
                max={250}
                step={10}
                disabled={!isHost}
                value={draftConfig.startingHp}
                onChange={(e) =>
                  commitConfig({
                    ...draftConfig,
                    startingHp: Number(e.target.value),
                  })
                }
                className="w-full accent-[#eab308] disabled:opacity-45 disabled:cursor-not-allowed"
              />
              <div className="pt-2 space-y-1.5 border-t border-[#2c1116]">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[#facc15] font-semibold">
                    Your Resistances
                  </span>
                  <select
                    value=""
                    onChange={(e) => {
                      const preset = RESISTANCE_PRESETS.find(
                        (p) => p.id === e.target.value
                      );
                      if (!preset) return;
                      commitConfig({
                        ...draftConfig,
                        playerResistances: { ...preset.resistances },
                      });
                    }}
                    className="px-1.5 py-0.5 rounded bg-[#0a0607] text-[10px] text-[#e8d9cb] focus:outline-none"
                    title="Apply a balanced resistance spread"
                  >
                    <option value="" disabled>
                      Presets...
                    </option>
                    {RESISTANCE_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-3 gap-1">
                  {(['slash', 'pierce', 'blunt'] as const).map((atkType) => {
                    const currentRes =
                      draftConfig.playerResistances ?? DEFAULT_RESISTANCES;
                    const val = currentRes[atkType] ?? 1;
                    return (
                      <label key={atkType} className="block text-[10px] text-[#cbb5a2]">
                        <span className="capitalize block mb-0.5">{atkType}</span>
                        <select
                          value={String(val)}
                          onChange={(e) => {
                            const nextVal = Number(e.target.value);
                            const balanced = clampResistancesToBalance(
                              {
                                ...currentRes,
                                [atkType]: nextVal,
                              },
                              atkType
                            );
                            commitConfig({
                              ...draftConfig,
                              playerResistances: balanced,
                            });
                          }}
                          className={`w-full px-1 py-1 rounded bg-[#0a0607] font-mono-tabular text-[11px] focus:outline-none ${
                            val >= 1.5
                              ? 'text-[#f87171]'
                              : val <= 0.75
                                ? 'text-[#38bdf8]'
                                : 'text-[#f5ebd6]'
                          }`}
                        >
                          <option value="0.5">0.5x</option>
                          <option value="0.75">0.75x</option>
                          <option value="1">1x</option>
                          <option value="1.5">1.5x</option>
                          <option value="2">2x</option>
                        </select>
                      </label>
                    );
                  })}
                </div>
                <div className="text-[10px] text-[#a88b7f] leading-tight">
                  Balanced sum ≥ 3.0x (0.5x Resist raises another to Weak)
                </div>
              </div>

              <div className="hidden sm:block text-[10px] text-[#cbb5a2] leading-snug pt-1">
                Caps: Base {limits.minBasePower}–{limits.maxBasePower} · Coin {limits.minCoinPower}..+{limits.maxCoinPower} · Coins {limits.minCoins}–{limits.maxCoins} · Weight 1–{limits.maxAttackWeight ?? 8} · Max {limits.maxTotalSkillPower} · Status {limits.maxTotalStatusInflictionPerSkill}/skill
              </div>
            </div>
          </div>

          {/* Middle: Balanced Skill Parameters, Status Inflictions & Conditionals */}
          <div className="lg:col-span-5 rounded bg-[#16080b] p-2.5 sm:p-3.5 space-y-2.5 sm:space-y-3 lg:max-h-[calc(100vh-132px)] lg:overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-semibold text-[#facc15]">
                  Coin Power & Balance Limits
                </h3>
                <div className="text-[11px] text-[#cbb5a2] font-mono-tabular">
                  Power Ceiling: {currentPowerCeiling}/{limits.maxTotalSkillPower} · Status Budget: {currentStatusBudgetUsed}/{limits.maxTotalStatusInflictionPerSkill}
                </div>
              </div>
              {skillIds.length > 2 && (
                <button
                  type="button"
                  onClick={() => handleDeleteSkill(currentSkill.id)}
                  className="text-xs text-[#fca5a5] hover:text-[#fecaca] inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="col-span-2">
                <label className="block text-[11px] text-[#cbb5a2] mb-0.5">
                  Skill Name
                </label>
                <input
                  type="text"
                  value={currentSkill.name}
                  maxLength={32}
                  onChange={(e) => updateCurrentSkill({ name: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded bg-[#0a0607] text-xs text-[#f5ebd6] focus:outline-none focus:ring-1 focus:ring-[#eab308]"
                />
              </div>

              <div>
                <label className="block text-[11px] text-[#cbb5a2] mb-0.5">
                  Base Power ({currentSkill.basePower} / max {limits.maxBasePower})
                </label>
                <input
                  type="range"
                  min={limits.minBasePower}
                  max={limits.maxBasePower}
                  value={currentSkill.basePower}
                  onChange={(e) =>
                    updateCurrentSkill({ basePower: Number(e.target.value) })
                  }
                  className="w-full accent-[#eab308]"
                />
              </div>

              <div>
                <label className="block text-[11px] text-[#cbb5a2] mb-0.5">
                  Coin Power ({currentSkill.coinPower >= 0 ? `+${currentSkill.coinPower}` : currentSkill.coinPower} · cap {limits.minCoinPower}..+{limits.maxCoinPower})
                </label>
                <input
                  type="range"
                  min={limits.minCoinPower}
                  max={limits.maxCoinPower}
                  value={currentSkill.coinPower}
                  onChange={(e) =>
                    updateCurrentSkill({ coinPower: Number(e.target.value) })
                  }
                  className="w-full accent-[#eab308]"
                />
              </div>

              <div>
                <label className="block text-[11px] text-[#cbb5a2] mb-0.5">
                  Coins ({currentSkill.coinCount} / max {limits.maxCoins})
                </label>
                <input
                  type="range"
                  min={limits.minCoins}
                  max={limits.maxCoins}
                  value={currentSkill.coinCount}
                  onChange={(e) =>
                    updateCurrentSkill({ coinCount: Number(e.target.value) })
                  }
                  className="w-full accent-[#eab308]"
                />
              </div>

              <div>
                <label className="block text-[11px] text-[#cbb5a2] mb-0.5">
                  Tremor Burst (0–{limits.maxTremorBurstPerSkill})
                </label>
                <input
                  type="number"
                  min={0}
                  max={limits.maxTremorBurstPerSkill}
                  value={currentSkill.effects.tremorBurst ?? 0}
                  onChange={(e) =>
                    updateCurrentSkill({
                      effects: {
                        ...currentSkill.effects,
                        tremorBurst: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full px-2.5 py-1.5 rounded bg-[#0a0607] text-xs font-mono-tabular text-[#f5ebd6] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] text-[#cbb5a2] mb-0.5">
                  Attack Type
                </label>
                <select
                  value={currentSkill.attackType}
                  onChange={(e) =>
                    updateCurrentSkill({
                      attackType: e.target.value as AttackType,
                    })
                  }
                  className="w-full px-2.5 py-1.5 rounded bg-[#0a0607] text-xs text-[#f5ebd6] focus:outline-none"
                >
                  <option value="slash">Slash</option>
                  <option value="pierce">Pierce</option>
                  <option value="blunt">Blunt</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-[#cbb5a2] mb-0.5">
                  Sin Affinity
                </label>
                <select
                  value={currentSkill.affinity}
                  onChange={(e) =>
                    updateCurrentSkill({
                      affinity: e.target.value as SinAffinity,
                    })
                  }
                  className="w-full px-2.5 py-1.5 rounded bg-[#0a0607] text-xs text-[#f5ebd6] focus:outline-none"
                >
                  {Object.entries(SIN_COLORS).map(([key, info]) => (
                    <option key={key} value={key}>
                      {info.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-[#cbb5a2] mb-0.5">
                  Attack Weight ({currentSkill.attackWeight ?? 1} / max {limits.maxAttackWeight ?? 8} targets)
                </label>
                <input
                  type="range"
                  min={1}
                  max={limits.maxAttackWeight ?? 8}
                  value={currentSkill.attackWeight ?? 1}
                  onChange={(e) =>
                    updateCurrentSkill({ attackWeight: Number(e.target.value) })
                  }
                  className="w-full accent-[#f97316]"
                />
              </div>

              <div>
                <label className="block text-[11px] text-[#cbb5a2] mb-0.5">
                  Bonus Clash Power (0–3)
                </label>
                <input
                  type="number"
                  min={0}
                  max={3}
                  value={currentSkill.effects.bonusClashPower ?? 0}
                  onChange={(e) =>
                    updateCurrentSkill({
                      effects: {
                        ...currentSkill.effects,
                        bonusClashPower: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full px-2.5 py-1.5 rounded bg-[#0a0607] text-xs font-mono-tabular text-[#f5ebd6] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] text-[#cbb5a2] mb-0.5">
                  Heal on Hit (0–15)
                </label>
                <input
                  type="number"
                  min={0}
                  max={15}
                  value={currentSkill.effects.healOnHit ?? 0}
                  onChange={(e) =>
                    updateCurrentSkill({
                      effects: {
                        ...currentSkill.effects,
                        healOnHit: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full px-2.5 py-1.5 rounded bg-[#0a0607] text-xs font-mono-tabular text-[#f5ebd6] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] text-[#cbb5a2] mb-0.5">
                  Clash Win SP Increase (0–15)
                </label>
                <input
                  type="number"
                  min={0}
                  max={15}
                  value={currentSkill.effects.onClashWinSp ?? 0}
                  onChange={(e) =>
                    updateCurrentSkill({
                      effects: {
                        ...currentSkill.effects,
                        onClashWinSp: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full px-2.5 py-1.5 rounded bg-[#0a0607] text-xs font-mono-tabular text-[#f5ebd6] focus:outline-none"
                />
              </div>
            </div>

            {/* Status Applications (Per Coin) */}
            <div className="pt-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#facc15]">
                  Per-Coin Status Infliction ({currentStatusBudgetUsed}/{limits.maxTotalStatusInflictionPerSkill} pts)
                </span>
                <button
                  type="button"
                  onClick={addStatusApplication}
                  disabled={
                    currentSkill.effects.statusApplications.length >= 12 ||
                    currentStatusBudgetUsed >= limits.maxTotalStatusInflictionPerSkill
                  }
                  className="px-2.5 py-1 rounded text-xs font-medium bg-[#290e13] hover:bg-[#38131a] text-[#fef08a] disabled:opacity-40 inline-flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" /> Add Coin Status
                </button>
              </div>

              {currentSkill.effects.statusApplications.length === 0 ? (
                <div className="text-xs text-[#a88b7f]">
                  No per-coin status infliction attached.
                </div>
              ) : (
                <div className="space-y-2">
                  {currentSkill.effects.statusApplications.map((app, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-2 sm:grid-cols-12 gap-1.5 items-center bg-[#0a0607] p-2 rounded text-xs"
                    >
                      <select
                        value={
                          app.coinIndex !== undefined ? String(app.coinIndex) : 'all'
                        }
                        onChange={(e) => {
                          const val = e.target.value;
                          updateStatusApplication(idx, {
                            coinIndex: val === 'all' ? undefined : Number(val),
                          });
                        }}
                        title="Which coin inflicts this status"
                        className="sm:col-span-2 px-1.5 py-1.5 sm:py-1 rounded bg-[#220b0f] text-[#facc15] font-medium"
                      >
                        {Array.from({ length: currentSkill.coinCount }).map((_, cIdx) => (
                          <option key={cIdx} value={String(cIdx)}>
                            C{cIdx + 1}
                          </option>
                        ))}
                        <option value="all">All</option>
                      </select>

                      <select
                        value={app.target}
                        onChange={(e) =>
                          updateStatusApplication(idx, {
                            target: e.target.value as 'target' | 'self',
                          })
                        }
                        className="sm:col-span-2 px-1.5 py-1.5 sm:py-1 rounded bg-[#220b0f] text-[#f5ebd6]"
                      >
                        <option value="target">Target</option>
                        <option value="self">Self</option>
                      </select>

                      <select
                        value={app.status}
                        onChange={(e) =>
                          updateStatusApplication(idx, {
                            status: e.target.value as StatusKey,
                          })
                        }
                        className="sm:col-span-3 px-1.5 py-1.5 sm:py-1 rounded bg-[#220b0f] text-[#f5ebd6]"
                      >
                        {ALL_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {STATUS_META[st].label}
                          </option>
                        ))}
                      </select>

                      <div className="sm:col-span-2">
                        <input
                          type="number"
                          min={0}
                          max={limits.maxStatusPotencyPerEffect}
                          value={app.potency}
                          onChange={(e) =>
                            updateStatusApplication(idx, {
                              potency: Number(e.target.value),
                            })
                          }
                          title="Potency"
                          className="w-full px-1.5 py-1.5 sm:py-1 rounded bg-[#220b0f] text-[#f5ebd6] font-mono-tabular"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <input
                          type="number"
                          min={0}
                          max={limits.maxStatusCountPerEffect}
                          value={app.count}
                          onChange={(e) =>
                            updateStatusApplication(idx, {
                              count: Number(e.target.value),
                            })
                          }
                          title="Count"
                          className="w-full px-1.5 py-1.5 sm:py-1 rounded bg-[#220b0f] text-[#f5ebd6] font-mono-tabular"
                        />
                      </div>

                      <button
                        type="button"
                        onClick={() => removeStatusApplication(idx)}
                        className="col-span-2 sm:col-span-1 min-h-[36px] sm:min-h-0 flex items-center justify-center text-[#cbb5a2] hover:text-[#fca5a5]"
                        title="Remove status"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                  <div className="text-[11px] text-[#a88b7f]">
                    Coin · Recipient · Status · Potency (0–{limits.maxStatusPotencyPerEffect}) · Count (0–{limits.maxStatusCountPerEffect})
                  </div>
                </div>
              )}
            </div>

            {/* Support Infliction (Heals & SP Increase) */}
            <div className="pt-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#4ade80]">
                  Support Infliction — Heals &amp; SP ({(currentSkill.effects.supportApplications ?? []).length}/8)
                </span>
                <button
                  type="button"
                  onClick={addSupportApplication}
                  disabled={(currentSkill.effects.supportApplications ?? []).length >= 8}
                  className="px-2.5 py-1 rounded text-xs font-medium bg-[#290e13] hover:bg-[#38131a] text-[#fef08a] disabled:opacity-40 inline-flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" /> Add Support
                </button>
              </div>

              {(currentSkill.effects.supportApplications ?? []).length === 0 ? (
                <div className="text-xs text-[#a88b7f]">
                  No per-coin Heal HP or SP Increase attached.
                </div>
              ) : (
                <div className="space-y-2">
                  {(currentSkill.effects.supportApplications ?? []).map((sup, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-2 sm:grid-cols-12 gap-1.5 items-center bg-[#0a0607] p-2 rounded text-xs"
                    >
                      <select
                        value={
                          sup.coinIndex !== undefined ? String(sup.coinIndex) : 'all'
                        }
                        onChange={(e) => {
                          const val = e.target.value;
                          updateSupportApplication(idx, {
                            coinIndex: val === 'all' ? undefined : Number(val),
                          });
                        }}
                        title="Which coin triggers this support effect"
                        className="sm:col-span-2 px-1.5 py-1.5 sm:py-1 rounded bg-[#220b0f] text-[#facc15] font-medium"
                      >
                        {Array.from({ length: currentSkill.coinCount }).map((_, cIdx) => (
                          <option key={cIdx} value={String(cIdx)}>
                            C{cIdx + 1}
                          </option>
                        ))}
                        <option value="all">All</option>
                      </select>

                      <select
                        value={sup.target}
                        onChange={(e) =>
                          updateSupportApplication(idx, {
                            target: e.target.value as 'self' | 'target',
                          })
                        }
                        className="sm:col-span-3 px-1.5 py-1.5 sm:py-1 rounded bg-[#220b0f] text-[#f5ebd6]"
                      >
                        <option value="self">Self</option>
                        <option value="target">Target</option>
                      </select>

                      <select
                        value={sup.kind}
                        onChange={(e) =>
                          updateSupportApplication(idx, {
                            kind: e.target.value as SupportEffectKind,
                          })
                        }
                        className="sm:col-span-4 px-1.5 py-1.5 sm:py-1 rounded bg-[#220b0f] text-[#f5ebd6]"
                      >
                        <option value="heal_hp">Heal HP</option>
                        <option value="gain_sp">SP Increase</option>
                      </select>

                      <div className="sm:col-span-2">
                        <input
                          type="number"
                          min={1}
                          max={20}
                          value={sup.amount}
                          onChange={(e) =>
                            updateSupportApplication(idx, {
                              amount: Number(e.target.value),
                            })
                          }
                          title="Amount (1–20)"
                          className="w-full px-1.5 py-1.5 sm:py-1 rounded bg-[#220b0f] text-[#f5ebd6] font-mono-tabular"
                        />
                      </div>

                      <button
                        type="button"
                        onClick={() => removeSupportApplication(idx)}
                        className="col-span-2 sm:col-span-1 min-h-[36px] sm:min-h-0 flex items-center justify-center text-[#cbb5a2] hover:text-[#fca5a5]"
                        title="Remove support effect"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                  <div className="text-[11px] text-[#a88b7f]">
                    Coin · Recipient · Support Type (Heal HP / SP Increase) · Amount (1–20)
                  </div>
                </div>
              )}
            </div>

            {/* Status Conditionals */}
            <div className="pt-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#facc15]">
                  Status Conditionals ({currentSkill.conditionals.length}/{limits.maxConditionalsPerSkill})
                </span>
                <button
                  type="button"
                  onClick={addConditional}
                  disabled={
                    currentSkill.conditionals.length >= limits.maxConditionalsPerSkill
                  }
                  className="px-2.5 py-1 rounded text-xs font-medium bg-[#290e13] hover:bg-[#38131a] text-[#fef08a] disabled:opacity-40 inline-flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" /> Add Conditional
                </button>
              </div>

              {currentSkill.conditionals.length === 0 ? (
                <div className="text-xs text-[#a88b7f]">
                  No conditionals set.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {currentSkill.conditionals.map((cond, idx) => (
                    <div
                      key={cond.id}
                      className="p-2.5 rounded bg-[#0a0607] space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-[#facc15]">
                          Condition {idx + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeConditional(idx)}
                          className="text-[#cbb5a2] hover:text-[#fca5a5]"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                        <select
                          value={cond.subject}
                          onChange={(e) =>
                            updateConditional(idx, {
                              subject: e.target.value as ConditionalSubject,
                            })
                          }
                          className="px-2 py-1.5 sm:px-1.5 sm:py-1 rounded bg-[#220b0f] text-[#f5ebd6]"
                        >
                          <option value="target">Target</option>
                          <option value="self">Self</option>
                        </select>

                        <select
                          value={cond.status}
                          onChange={(e) =>
                            updateConditional(idx, {
                              status: e.target.value as StatusKey,
                            })
                          }
                          className="px-2 py-1.5 sm:px-1.5 sm:py-1 rounded bg-[#220b0f] text-[#f5ebd6]"
                        >
                          {ALL_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {STATUS_META[st].label}
                            </option>
                          ))}
                        </select>

                        <select
                          value={cond.metric}
                          onChange={(e) =>
                            updateConditional(idx, {
                              metric: e.target.value as ConditionalMetric,
                            })
                          }
                          className="px-2 py-1.5 sm:px-1.5 sm:py-1 rounded bg-[#220b0f] text-[#f5ebd6]"
                        >
                          <option value="potency">Potency</option>
                          <option value="count">Count</option>
                        </select>

                        <div className="flex items-center gap-1">
                          <span className="text-[#cbb5a2]">≥</span>
                          <input
                            type="number"
                            min={1}
                            max={30}
                            value={cond.threshold}
                            onChange={(e) =>
                              updateConditional(idx, {
                                threshold: Number(e.target.value),
                              })
                            }
                            className="w-full px-2 py-1.5 sm:px-1.5 sm:py-1 rounded bg-[#220b0f] text-[#f5ebd6] font-mono-tabular"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-12 gap-1.5 items-center">
                        <select
                          value={cond.rewardType}
                          onChange={(e) =>
                            updateConditional(idx, {
                              rewardType: e.target.value as ConditionalRewardType,
                            })
                          }
                          className="col-span-2 sm:col-span-5 px-2 py-1.5 sm:px-1.5 sm:py-1 rounded bg-[#220b0f] text-[#f5ebd6]"
                        >
                          {REWARD_LABELS.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.label}
                            </option>
                          ))}
                        </select>

                        <input
                          type="number"
                          min={1}
                          max={50}
                          value={cond.rewardValue}
                          onChange={(e) =>
                            updateConditional(idx, {
                              rewardValue: Number(e.target.value),
                            })
                          }
                          title="Reward Value"
                          className="col-span-1 sm:col-span-2 px-2 py-1.5 sm:px-1.5 sm:py-1 rounded bg-[#220b0f] text-[#f5ebd6] font-mono-tabular"
                        />

                        {(cond.rewardType === 'inflict_status' ||
                          cond.rewardType === 'gain_status') && (
                          <select
                            value={cond.rewardStatus ?? 'burn'}
                            onChange={(e) =>
                              updateConditional(idx, {
                                rewardStatus: e.target.value as StatusKey,
                              })
                            }
                            className="col-span-1 sm:col-span-3 px-2 py-1.5 sm:px-1.5 sm:py-1 rounded bg-[#220b0f] text-[#f5ebd6]"
                          >
                            {ALL_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {STATUS_META[st].label}
                              </option>
                            ))}
                          </select>
                        )}

                        <div className="col-span-2 sm:col-span-5 flex items-center gap-1 text-[11px] text-[#cbb5a2]">
                          <span>Consume</span>
                          <input
                            type="number"
                            min={0}
                            max={20}
                            value={cond.consumeAmount ?? 0}
                            onChange={(e) =>
                              updateConditional(idx, {
                                consumeAmount: Number(e.target.value),
                              })
                            }
                            className="w-14 sm:w-12 px-2 py-1.5 sm:px-1.5 sm:py-1 rounded bg-[#220b0f] text-[#f5ebd6] font-mono-tabular"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right: Live Skill Billboard Customizer */}
          <div className="lg:col-span-4 rounded bg-[#16080b] p-3.5 space-y-3 lg:max-h-[calc(100vh-132px)] lg:overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-[#facc15]">
                Skill Billboard
              </h3>
              <button
                type="button"
                onClick={runTestCoinFlip}
                className="px-2.5 py-1 rounded text-xs font-semibold bg-[#eab308] text-[#080607] inline-flex items-center gap-1"
              >
                <Sparkles className="w-3 h-3" /> Test Flip
              </button>
            </div>

            <div className="p-3 rounded bg-[#0a0607] flex items-center justify-center min-h-[115px]">
              <div className="w-full max-w-[290px]">
                <SkillBillboard
                  skill={currentSkill}
                  style={draftConfig.billboardStyle}
                  activePower={testPower}
                  flips={testFlips}
                />
              </div>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block text-[#cbb5a2]">
                  Card Color
                  <input
                    type="color"
                    value={draftConfig.billboardStyle.backgroundColor}
                    onChange={(e) =>
                      commitConfig({
                        ...draftConfig,
                        billboardStyle: {
                          ...draftConfig.billboardStyle,
                          backgroundColor: e.target.value,
                        },
                      })
                    }
                    className="mt-1 w-full h-8 rounded cursor-pointer bg-transparent"
                  />
                </label>
                <label className="block text-[#cbb5a2]">
                  Text Color
                  <input
                    type="color"
                    value={draftConfig.billboardStyle.textColor}
                    onChange={(e) =>
                      commitConfig({
                        ...draftConfig,
                        billboardStyle: {
                          ...draftConfig.billboardStyle,
                          textColor: e.target.value,
                        },
                      })
                    }
                    className="mt-1 w-full h-9 rounded cursor-pointer bg-transparent"
                  />
                </label>
              </div>

              <div>
                <label className="block text-[#cbb5a2] mb-1">
                  Coin Shape
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'circle', label: 'Circle' },
                      { id: 'square', label: 'Square' },
                      { id: 'diamond', label: 'Diamond' },
                    ] as const
                  ).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() =>
                        commitConfig({
                          ...draftConfig,
                          billboardStyle: {
                            ...draftConfig.billboardStyle,
                            coinShape: c.id as CoinShape,
                          },
                        })
                      }
                      className={`py-2 rounded font-medium ${
                        draftConfig.billboardStyle.coinShape === c.id
                          ? 'bg-[#eab308] text-[#080607]'
                          : 'bg-[#220b0f] text-[#e8d9cb]'
                      }`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#cbb5a2] mb-1">
                    Scale ({draftConfig.billboardStyle.scale.toFixed(2)}×)
                  </label>
                  <input
                    type="range"
                    min={0.8}
                    max={1.25}
                    step={0.05}
                    value={draftConfig.billboardStyle.scale}
                    onChange={(e) =>
                      commitConfig({
                        ...draftConfig,
                        billboardStyle: {
                          ...draftConfig.billboardStyle,
                          scale: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full accent-[#eab308]"
                  />
                </div>
                <div>
                  <label className="block text-[#cbb5a2] mb-1">
                    Glow ({Math.round(draftConfig.billboardStyle.glowIntensity * 100)}%)
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={draftConfig.billboardStyle.glowIntensity}
                    onChange={(e) =>
                      commitConfig({
                        ...draftConfig,
                        billboardStyle: {
                          ...draftConfig.billboardStyle,
                          glowIntensity: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full accent-[#eab308]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-4 pt-1">
                {(
                  [
                    { key: 'showFormula', label: 'Show Formula' },
                    { key: 'showAffinityBar', label: 'Affinity Strip' },
                    { key: 'showEffects', label: 'Statuses & Conditionals' },
                  ] as const
                ).map((chk) => (
                  <label
                    key={chk.key}
                    className="inline-flex items-center gap-2 text-[#e8d9cb] cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={draftConfig.billboardStyle[chk.key]}
                      onChange={(e) =>
                        commitConfig({
                          ...draftConfig,
                          billboardStyle: {
                            ...draftConfig.billboardStyle,
                            [chk.key]: e.target.checked,
                          },
                        })
                      }
                      className="accent-[#eab308]"
                    />
                    {chk.label}
                  </label>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: UPLOADED SPRITE & ARENA MEDIA STUDIO */}
      {activeTab === 'sprites' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-5 rounded bg-[#16080b] p-4 space-y-3">
            <div>
              <label className="block text-xs text-[#cbb5a2] mb-1">
                Select Combatant Sprite
              </label>
              <select
                value={selectedPlayer?.id ?? ''}
                onChange={(e) => setSelectedPlayerId(e.target.value)}
                className="w-full px-3 py-1.5 rounded bg-[#0a0607] text-xs text-[#f5ebd6] focus:outline-none"
              >
                {players.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} {p.id === yourPlayerId ? '(You)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="rounded bg-[#0a0607] p-4 flex flex-col items-center justify-center min-h-[170px] gap-3">
              <FighterSprite
                sprite={draftSprite}
                name={selectedPlayer?.name}
                teamColor={selectedPlayer?.teamColor}
                size={110}
              />
              <div className="flex items-center gap-4 text-xs text-[#e8d9cb]">
                <label className="inline-flex items-center gap-2">
                  Scale {draftSprite.scale.toFixed(2)}×
                  <input
                    type="range"
                    min={0.6}
                    max={1.6}
                    step={0.05}
                    value={draftSprite.scale}
                    onChange={(e) =>
                      commitSprite({
                        ...draftSprite,
                        scale: Number(e.target.value),
                      })
                    }
                    className="w-24 accent-[#eab308]"
                  />
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draftSprite.flipX}
                    onChange={(e) =>
                      commitSprite({
                        ...draftSprite,
                        flipX: e.target.checked,
                      })
                    }
                    className="accent-[#eab308]"
                  />
                  Flip
                </label>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 rounded bg-[#16080b] p-4 space-y-4">
            <div className="space-y-2">
              <h3 className="font-display text-base font-semibold text-[#facc15]">
                Combatant Sprite Upload
              </h3>
              <p className="text-xs text-[#cbb5a2]">
                Upload any PNG, WebP, SVG, GIF, or short video clip for this combatant&apos;s idle sprite.
              </p>
              <label className="flex flex-col items-center justify-center gap-1.5 p-5 rounded bg-[#220b0f] hover:bg-[#301016] cursor-pointer transition-colors">
                <Upload className="w-5 h-5 text-[#facc15]" />
                <span className="text-xs font-medium text-[#f5ebd6]">
                  {draftSprite.customImageName
                    ? `Uploaded: ${draftSprite.customImageName}`
                    : 'Choose Combatant Sprite (Image / GIF / Video)'}
                </span>
                <input
                  type="file"
                  accept="image/*,video/mp4,video/webm"
                  onChange={handleUploadSpriteImage}
                  className="hidden"
                />
              </label>

              {draftSprite.customImageUrl && (
                <button
                  type="button"
                  onClick={() =>
                    commitSprite({
                      ...draftSprite,
                      customImageUrl: undefined,
                      customImageName: undefined,
                      mediaKind: undefined,
                    })
                  }
                  className="px-3 py-1.5 rounded text-xs text-[#fecaca] bg-[#450a0a] inline-flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Remove Sprite Media
                </button>
              )}
            </div>

            <div className="pt-2 space-y-2">
              <h3 className="font-display text-base font-semibold text-[#facc15]">
                Arena Backdrop Upload
              </h3>
              <p className="text-xs text-[#cbb5a2]">
                Upload an optional background image for the Arena stage.
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <label className="px-3.5 py-2 rounded bg-[#220b0f] hover:bg-[#301016] text-xs font-medium text-[#f5ebd6] inline-flex items-center gap-2 cursor-pointer transition-colors">
                  <ImagePlus className="w-4 h-4 text-[#facc15]" />
                  {draftConfig.arenaBackgroundName
                    ? `Backdrop: ${draftConfig.arenaBackgroundName}`
                    : 'Upload Arena Backdrop Image'}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleUploadArenaBackground}
                    className="hidden"
                  />
                </label>

                {draftConfig.arenaBackgroundUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      commitConfig({
                        ...draftConfig,
                        arenaBackgroundUrl: undefined,
                        arenaBackgroundName: undefined,
                      })
                    }
                    className="px-3 py-1.5 rounded text-xs text-[#fecaca] bg-[#450a0a] inline-flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Clear Backdrop
                  </button>
                )}
              </div>
            </div>
            <div className="pt-2 space-y-2">
              <h3 className="font-display text-base font-semibold text-[#facc15]">
                Attack VFX PNGs (Optional)
              </h3>
              <p className="text-xs text-[#cbb5a2]">
                Built-in attack VFX are disabled. Upload transparent PNGs for Slash, Pierce, or Blunt hits to display during winner attack cutscenes.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {(['slash', 'pierce', 'blunt'] as const).map((atkType) => {
                  const vfx = draftConfig.attackVfx?.[atkType] ?? {
                    scale: 1,
                    flipX: false,
                  };
                  return (
                    <div
                      key={atkType}
                      className="rounded bg-[#0a0607] p-2.5 space-y-2"
                    >
                      <div className="flex items-center justify-between text-xs font-semibold text-[#fef08a] capitalize">
                        <span>{atkType} VFX</span>
                        {vfx.customImageUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              updateGlobalAttackVfx(atkType, {
                                customImageUrl: undefined,
                                customImageName: undefined,
                              })
                            }
                            className="text-[11px] text-[#fca5a5] hover:text-[#fecaca]"
                            title={`Remove ${atkType} VFX`}
                          >
                            Clear
                          </button>
                        )}
                      </div>

                      <div className="h-16 rounded bg-[#16080b] flex items-center justify-center overflow-hidden">
                        {vfx.customImageUrl ? (
                          <img
                            src={vfx.customImageUrl}
                            alt={`${atkType} VFX PNG`}
                            referrerPolicy="no-referrer"
                            className="max-h-14 max-w-full object-contain"
                            style={{
                              transform: `scale(${vfx.scale || 1}) scaleX(${vfx.flipX ? -1 : 1})`,
                            }}
                          />
                        ) : (
                          <span className="text-[11px] text-[#7c5d57]">
                            No VFX PNG
                          </span>
                        )}
                      </div>

                      <label className="w-full py-1.5 px-2 rounded bg-[#220b0f] hover:bg-[#301016] text-[11px] font-medium text-[#f5ebd6] flex items-center justify-center gap-1.5 cursor-pointer truncate">
                        <Upload className="w-3.5 h-3.5 text-[#facc15] shrink-0" />
                        <span className="truncate">
                          {vfx.customImageName || 'Upload PNG'}
                        </span>
                        <input
                          type="file"
                          accept="image/png,image/*"
                          onChange={(e) => handleUploadGlobalAttackVfx(atkType, e)}
                          className="hidden"
                        />
                      </label>

                      {vfx.customImageUrl && (
                        <div className="flex items-center justify-between gap-2 text-[11px] text-[#cbb5a2]">
                          <label className="flex items-center gap-1 flex-1 min-w-0">
                            <span>{vfx.scale.toFixed(1)}×</span>
                            <input
                              type="range"
                              min={0.5}
                              max={2}
                              step={0.1}
                              value={vfx.scale}
                              onChange={(e) =>
                                updateGlobalAttackVfx(atkType, {
                                  scale: Number(e.target.value),
                                })
                              }
                              className="w-full accent-[#eab308]"
                            />
                          </label>
                          <label className="inline-flex items-center gap-1 shrink-0 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={vfx.flipX}
                              onChange={(e) =>
                                updateGlobalAttackVfx(atkType, {
                                  flipX: e.target.checked,
                                })
                              }
                              className="accent-[#eab308]"
                            />
                            Flip
                          </label>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: SKILL ATTACK SPRITES, VFX PNG & SFX MEDIA STUDIO */}
      {activeTab === 'skill_media' && currentSkill && (() => {
        const previewSprite: SpriteConfig =
          previewSkillSpriteActive && currentSkill.skillSprite.customImageUrl
            ? {
                customImageUrl: currentSkill.skillSprite.customImageUrl,
                customImageName: currentSkill.skillSprite.customImageName,
                mediaKind: currentSkill.skillSprite.mediaKind,
                scale: currentSkill.skillSprite.scale,
                flipX: currentSkill.skillSprite.flipX,
              }
            : selectedPlayer?.sprite ?? draftSprite;

        const resolvedPreviewVfx = currentSkill.attackVfx?.customImageUrl
          ? currentSkill.attackVfx
          : draftConfig.attackVfx?.[currentSkill.attackType]?.customImageUrl
            ? draftConfig.attackVfx[currentSkill.attackType]
            : undefined;

        return (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-4 rounded bg-[#16080b] p-4 space-y-3">
            <div>
              <label className="block text-xs text-[#cbb5a2] mb-1">
                Editing Skill Sprite, VFX &amp; SFX
              </label>
              <select
                value={selectedSkillId}
                onChange={(e) => {
                  setSelectedSkillId(e.target.value);
                  setSfxTarget('skill');
                }}
                className="w-full px-3 py-1.5 rounded bg-[#0a0607] text-xs text-[#f5ebd6] focus:outline-none"
              >
                {skillIds.map((id) => (
                  <option key={id} value={id}>
                    {draftConfig.skills[id].name}
                  </option>
                ))}
              </select>
            </div>

            <div className="relative rounded bg-[#0a0607] min-h-[155px] flex flex-col items-center justify-center gap-1.5 overflow-hidden p-3">
              <div className="relative flex items-center justify-center">
                <FighterSprite
                  sprite={previewSprite}
                  name={selectedPlayer?.name}
                  teamColor={selectedPlayer?.teamColor}
                  size={96}
                  animState={previewSkillSpriteActive ? 'attack' : 'idle'}
                />
                {previewSkillSpriteActive && resolvedPreviewVfx?.customImageUrl && (
                  <img
                    src={resolvedPreviewVfx.customImageUrl}
                    alt="Attack VFX preview"
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 m-auto w-28 h-28 object-contain pointer-events-none animate-slash-arc z-20"
                    style={{
                      transform: `scale(${resolvedPreviewVfx.scale || 1}) scaleX(${resolvedPreviewVfx.flipX ? -1 : 1})`,
                    }}
                  />
                )}
              </div>
              <span className="text-[11px] text-[#cbb5a2]">
                {previewSkillSpriteActive
                  ? currentSkill.skillSprite.customImageUrl
                    ? 'Showing Skill Attack Sprite'
                    : 'No Skill Sprite Uploaded (Using Base Sprite)'
                  : 'Idle Base Sprite'}
              </span>
            </div>

            <button
              type="button"
              onClick={triggerSkillMediaPreview}
              className="w-full py-2 px-3 rounded bg-[#eab308] hover:bg-[#facc15] text-[#080607] font-semibold text-xs inline-flex items-center justify-center gap-2"
            >
              <Play className="w-3.5 h-3.5" />
              Test Skill Sprite &amp; VFX + SFX
            </button>

            <div className="pt-1 space-y-1.5">
              <div className="text-xs text-[#cbb5a2]">
                Audio Slot Selection
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-xs">
                {(
                  [
                    { id: 'skill', label: 'Skill Hit' },
                    { id: 'coinFlip', label: 'Clash Audio' },
                    { id: 'coinBreak', label: 'Coin Shatter' },
                    { id: 'clashWin', label: 'Clash Win' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSfxTarget(item.id)}
                    className={`py-1.5 px-2 rounded font-medium ${
                      sfxTarget === item.id
                        ? 'bg-[#eab308] text-[#080607]'
                        : 'bg-[#220b0f] text-[#e8d9cb]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="lg:col-span-4 rounded bg-[#16080b] p-4 space-y-3">
            <h3 className="font-display text-base font-semibold text-[#facc15]">
              Skill Attack Sprite
            </h3>

            <p className="text-xs text-[#cbb5a2]">
              Upload a sprite image, GIF, or clip for this skill. During clashes and attacks, the combatant&apos;s sprite switches to this uploaded media.
            </p>

            <label className="flex flex-col items-center justify-center gap-1.5 p-4 rounded bg-[#220b0f] hover:bg-[#301016] cursor-pointer transition-colors">
              <Upload className="w-5 h-5 text-[#facc15]" />
              <span className="text-xs text-[#f5ebd6] font-medium text-center">
                {currentSkill.skillSprite.customImageName ||
                  'Upload Skill Sprite (PNG / GIF / WebP / MP4)'}
              </span>
              <input
                type="file"
                accept="image/*,video/mp4,video/webm"
                onChange={handleUploadSkillSpriteMedia}
                className="hidden"
              />
            </label>

            {currentSkill.skillSprite.customImageUrl && (
              <button
                type="button"
                onClick={() =>
                  updateCurrentSkill({
                    skillSprite: {
                      ...currentSkill.skillSprite,
                      customImageUrl: undefined,
                      customImageName: undefined,
                      mediaKind: undefined,
                    },
                  })
                }
                className="px-3 py-1.5 rounded text-xs text-[#fecaca] bg-[#450a0a] inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" /> Remove Skill Sprite
              </button>
            )}

            <div>
              <label className="block text-xs text-[#cbb5a2] mb-1">
                Sprite Scale ({currentSkill.skillSprite.scale.toFixed(2)}×)
              </label>
              <input
                type="range"
                min={0.6}
                max={1.8}
                step={0.05}
                value={currentSkill.skillSprite.scale}
                onChange={(e) =>
                  updateCurrentSkill({
                    skillSprite: {
                      ...currentSkill.skillSprite,
                      scale: Number(e.target.value),
                    },
                  })
                }
                className="w-full accent-[#eab308]"
              />
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-[#e8d9cb] cursor-pointer">
              <input
                type="checkbox"
                checked={currentSkill.skillSprite.flipX}
                onChange={(e) =>
                  updateCurrentSkill({
                    skillSprite: {
                      ...currentSkill.skillSprite,
                      flipX: e.target.checked,
                    },
                  })
                }
                className="accent-[#eab308]"
              />
              Flip Skill Sprite Horizontally
            </label>

            <div>
              <label className="block text-xs text-[#cbb5a2] mb-1">
                Preview Swap Duration ({currentSkill.skillSprite.durationMs ?? 480} ms)
              </label>
              <input
                type="range"
                min={250}
                max={1500}
                step={25}
                value={currentSkill.skillSprite.durationMs ?? 480}
                onChange={(e) =>
                  updateCurrentSkill({
                    skillSprite: {
                      ...currentSkill.skillSprite,
                      durationMs: Number(e.target.value),
                    },
                  })
                }
                className="w-full accent-[#eab308]"
              />
            </div>

            <div className="pt-2 border-t border-[#2a1014] space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-[#facc15]">
                  Skill Attack VFX PNG (Optional)
                </h4>
                {currentSkill.attackVfx?.customImageUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      updateCurrentSkill({
                        attackVfx: {
                          ...(currentSkill.attackVfx ?? { scale: 1, flipX: false }),
                          customImageUrl: undefined,
                          customImageName: undefined,
                        },
                      })
                    }
                    className="text-[11px] text-[#fca5a5] hover:text-[#fecaca]"
                  >
                    Clear
                  </button>
                )}
              </div>
              <p className="text-[11px] text-[#cbb5a2]">
                Overrides the {currentSkill.attackType} VFX PNG for this skill when attacking.
              </p>
              <label className="w-full py-2 px-3 rounded bg-[#220b0f] hover:bg-[#301016] text-xs text-[#f5ebd6] font-medium flex items-center justify-center gap-2 cursor-pointer truncate">
                <Upload className="w-3.5 h-3.5 text-[#facc15] shrink-0" />
                <span className="truncate">
                  {currentSkill.attackVfx?.customImageName ||
                    'Upload Attack VFX PNG'}
                </span>
                <input
                  type="file"
                  accept="image/png,image/*"
                  onChange={handleUploadSkillAttackVfx}
                  className="hidden"
                />
              </label>

              {currentSkill.attackVfx?.customImageUrl && (
                <div className="flex items-center justify-between gap-2 text-xs text-[#cbb5a2]">
                  <label className="flex items-center gap-1.5 flex-1">
                    <span>Scale {(currentSkill.attackVfx.scale ?? 1).toFixed(1)}×</span>
                    <input
                      type="range"
                      min={0.5}
                      max={2}
                      step={0.1}
                      value={currentSkill.attackVfx.scale ?? 1}
                      onChange={(e) =>
                        updateCurrentSkill({
                          attackVfx: {
                            ...(currentSkill.attackVfx ?? { scale: 1, flipX: false }),
                            scale: Number(e.target.value),
                          },
                        })
                      }
                      className="w-full accent-[#eab308]"
                    />
                  </label>
                  <label className="inline-flex items-center gap-1.5 shrink-0 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(currentSkill.attackVfx.flipX)}
                      onChange={(e) =>
                        updateCurrentSkill({
                          attackVfx: {
                            ...(currentSkill.attackVfx ?? { scale: 1, flipX: false }),
                            flipX: e.target.checked,
                          },
                        })
                      }
                      className="accent-[#eab308]"
                    />
                    Flip
                  </label>
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-4 rounded bg-[#16080b] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-[#facc15]">
                Sound Effect
              </h3>
              <button
                type="button"
                disabled={!activeSfx.customAudioDataUrl}
                onClick={() => playSfx(activeSfx)}
                className="px-2.5 py-1 rounded text-xs font-semibold bg-[#290e13] text-[#fef08a] disabled:opacity-40 inline-flex items-center gap-1"
              >
                <Volume2 className="w-3.5 h-3.5" /> Play
              </button>
            </div>

            <p className="text-xs text-[#cbb5a2]">
              Upload an MP3, WAV, or OGG sound effect for this target.
            </p>

            <label className="flex flex-col items-center justify-center gap-1.5 p-4 rounded bg-[#220b0f] hover:bg-[#301016] cursor-pointer transition-colors">
              <Upload className="w-5 h-5 text-[#facc15]" />
              <span className="text-xs text-[#f5ebd6] font-medium text-center">
                {activeSfx.customFileName || 'Upload MP3 / WAV / OGG Audio'}
              </span>
              <input
                type="file"
                accept="audio/*"
                onChange={handleUploadAudio}
                className="hidden"
              />
            </label>

            {activeSfx.customAudioDataUrl && (
              <button
                type="button"
                onClick={() =>
                  updateActiveSfx({
                    customAudioDataUrl: undefined,
                    customFileName: undefined,
                  })
                }
                className="px-3 py-1.5 rounded text-xs text-[#fecaca] bg-[#450a0a] inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" /> Remove Audio Clip
              </button>
            )}

            <div>
              <label className="block text-xs text-[#cbb5a2] mb-1">
                Volume ({Math.round(activeSfx.volume * 100)}%)
              </label>
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.05}
                value={activeSfx.volume}
                onChange={(e) =>
                  updateActiveSfx({ volume: Number(e.target.value) })
                }
                className="w-full accent-[#eab308]"
              />
            </div>
          </div>
        </div>
        );
      })()}
    </div>
  );
}
