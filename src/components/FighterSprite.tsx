import type { SpriteConfig } from '../shared/gameTypes.ts';

interface FighterSpriteProps {
  sprite: SpriteConfig;
  name?: string;
  teamColor?: string;
  facing?: 'left' | 'right';
  animState?: 'idle' | 'attack' | 'hit' | 'staggered' | 'dead';
  size?: number;
}

function getInitials(name?: string): string {
  if (!name) return 'C';
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

export function FighterSprite({
  sprite,
  name,
  facing = 'right',
  animState = 'idle',
  size = 96,
}: FighterSpriteProps) {
  const mirror = (facing === 'left') !== Boolean(sprite.flipX);
  const animClass =
    animState === 'attack'
      ? facing === 'right'
        ? 'animate-lunge-right'
        : 'animate-lunge-left'
      : animState === 'hit'
        ? 'animate-shake-hit'
        : '';

  const opacityClass = animState === 'dead' ? 'opacity-30 grayscale' : 'opacity-100';
  const scaleTransform = `scale(${sprite.scale || 1}) scaleX(${mirror ? -1 : 1})`;

  if (sprite.customImageUrl) {
    return (
      <div
        className={`relative flex items-center justify-center select-none transition-transform duration-200 ${animClass} ${opacityClass}`}
        style={{ width: size, height: size }}
      >
        {sprite.mediaKind === 'video' ? (
          <video
            src={sprite.customImageUrl}
            autoPlay
            loop
            muted
            playsInline
            className="w-full h-full object-contain"
            style={{ transform: scaleTransform }}
          />
        ) : (
          <img
            src={sprite.customImageUrl}
            alt={name || 'Combatant sprite'}
            referrerPolicy="no-referrer"
            className="w-full h-full object-contain"
            style={{ transform: scaleTransform }}
          />
        )}
      </div>
    );
  }

  return (
    <div
      className={`relative flex items-center justify-center select-none transition-transform duration-200 ${animClass} ${opacityClass}`}
      style={{ width: size, height: size }}
    >
      <div
        className="w-[80%] h-[80%] rounded bg-[#2a0e13] flex flex-col items-center justify-center gap-0.5"
        style={{
          transform: `scale(${sprite.scale || 1})`,
        }}
      >
        <span className="font-display text-lg font-semibold text-[#facc15]">
          {getInitials(name)}
        </span>
        <span className="text-[10px] text-[#cbb5a2]">No Sprite</span>
      </div>
    </div>
  );
}
