import type { GameConfig } from './gameTypes.ts';
import { clampConfigToBalance } from './gameConfig.ts';

export interface SavedJsonPreset {
  id: string;
  name: string;
  updatedAt: number;
  config: GameConfig;
}

const PRESETS_STORAGE_KEY = 'clm_personal_json_presets_v1';
const ACTIVE_CONFIG_STORAGE_KEY = 'clm_active_personal_config_v1';

export function loadPersonalJsonPresets(): SavedJsonPreset[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(PRESETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is SavedJsonPreset =>
          Boolean(
            item &&
              typeof item === 'object' &&
              typeof (item as SavedJsonPreset).id === 'string' &&
              typeof (item as SavedJsonPreset).name === 'string' &&
              (item as SavedJsonPreset).config?.skills
          )
      )
      .map((item) => ({
        ...item,
        config: clampConfigToBalance(item.config),
      }));
  } catch {
    return [];
  }
}

function persistPresets(presets: SavedJsonPreset[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(presets));
  } catch {
    // Ignore storage quota errors (e.g., very large embedded media)
  }
}

export function savePersonalJsonPreset(
  name: string,
  config: GameConfig,
  existingId?: string
): SavedJsonPreset[] {
  const cleanName = name.trim().slice(0, 32) || 'My Preset';
  const clamped = clampConfigToBalance(structuredClone(config));
  const list = loadPersonalJsonPresets();
  const id = existingId || `preset_${Date.now().toString(36)}`;
  const entry: SavedJsonPreset = {
    id,
    name: cleanName,
    updatedAt: Date.now(),
    config: clamped,
  };
  const idx = list.findIndex((p) => p.id === id);
  const next =
    idx >= 0
      ? list.map((p, i) => (i === idx ? entry : p))
      : [entry, ...list].slice(0, 20);
  persistPresets(next);
  return next;
}

export function deletePersonalJsonPreset(id: string): SavedJsonPreset[] {
  const next = loadPersonalJsonPresets().filter((p) => p.id !== id);
  persistPresets(next);
  return next;
}

export function loadActivePersonalConfig(): GameConfig | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(ACTIVE_CONFIG_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GameConfig;
    if (!parsed || !parsed.skills || !parsed.billboardStyle) return null;
    return clampConfigToBalance(parsed);
  } catch {
    return null;
  }
}

export function saveActivePersonalConfig(config: GameConfig | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!config) {
      window.localStorage.removeItem(ACTIVE_CONFIG_STORAGE_KEY);
    } else {
      window.localStorage.setItem(
        ACTIVE_CONFIG_STORAGE_KEY,
        JSON.stringify(clampConfigToBalance(config))
      );
    }
  } catch {
    // Ignore storage quota errors
  }
}
