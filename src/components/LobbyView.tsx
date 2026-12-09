import { useEffect, useState } from 'react';
import {
  Bot,
  Check,
  Copy,
  LogOut,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  Users,
} from 'lucide-react';
import type { RoomState } from '../shared/gameTypes.ts';
import {
  generateRoomCode,
  normalizeRoomCode,
  type NetworkRole,
  type NetworkStatus,
} from '../net/peerMultiplayer.ts';
import { FighterSprite } from './FighterSprite.tsx';

interface LobbyViewProps {
  room: RoomState | null;
  yourPlayerId: string;
  networkStatus: NetworkStatus;
  networkRole: NetworkRole;
  onHostRoom: (roomId: string, playerName: string, desiredPlayers: number) => void;
  onJoinRoom: (roomId: string, playerName: string, desiredPlayers: number) => void;
  onLeaveRoom: () => void;
  onSetPlayerCount: (count: number) => void;
  onAddBot: () => void;
  onRemoveBot: (botId: string) => void;
  onStartMatch: () => void;
  onOpenEditor: (tab: 'skills' | 'sprites' | 'skill_media') => void;
  onCancelConnection?: () => void;
}

export function LobbyView({
  room,
  yourPlayerId,
  networkStatus,
  networkRole,
  onHostRoom,
  onJoinRoom,
  onLeaveRoom,
  onSetPlayerCount,
  onAddBot,
  onRemoveBot,
  onStartMatch,
  onOpenEditor,
  onCancelConnection,
}: LobbyViewProps) {
  const [nameInput, setNameInput] = useState('Fixer');
  const [roomInput, setRoomInput] = useState(() => generateRoomCode());
  const [countInput, setCountInput] = useState(4);
  const [copiedCode, setCopiedCode] = useState(false);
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

  const isConnecting = networkStatus === 'connecting';

  const handleCopyRoomCode = (code: string) => {
    try {
      navigator.clipboard.writeText(code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1400);
    } catch {
      // Clipboard unavailable
    }
  };

  if (!room) {
    const normalizedCode = normalizeRoomCode(roomInput);
    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 sm:gap-5 items-stretch my-auto">
        <div className="lg:col-span-7 rounded bg-[#16080b] p-3 sm:p-6 flex flex-col justify-end sm:min-h-[280px]">
          <div className="space-y-1.5 sm:space-y-3 max-w-xl">
            <h1 className="font-display text-xl sm:text-3xl font-semibold text-[#facc15] leading-tight text-balance">
              Custom Limbus Company Multiplayer
            </h1>
            <p className="text-xs sm:text-sm text-[#e8d9cb] leading-snug sm:leading-relaxed line-clamp-2 sm:line-clamp-none">
              Peer-to-peer 2–8 player coin-power clashing over WebRTC with room codes, custom uploaded idle sprites, per-skill attack sprites, and SFX media. Host a room code or join a friend directly in the browser.
            </p>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] sm:text-xs text-[#cbb5a2]">
              <span>5 Skills / Turn</span>
              <span aria-hidden="true">·</span>
              <span>2 Slots</span>
              <span aria-hidden="true">·</span>
              <span>WebRTC</span>
              <span aria-hidden="true">·</span>
              <span>Up to 9 Coins</span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 rounded bg-[#16080b] p-3 sm:p-5 flex flex-col justify-between space-y-3 sm:space-y-4">
          <div className="space-y-2.5 sm:space-y-3">
            <h2 className="font-display text-base sm:text-lg font-semibold text-[#facc15]">
              Enter Arena Room
            </h2>

            <div>
              <label className="block text-[11px] sm:text-xs font-medium text-[#cbb5a2] mb-1">
                Combatant Name
              </label>
              <input
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                maxLength={24}
                className="w-full px-3 py-2 rounded bg-[#0a0607] text-sm text-[#f5ebd6] focus:outline-none focus:ring-1 focus:ring-[#eab308]"
                placeholder="Enter your name"
              />
            </div>

            <div>
              <label className="block text-[11px] sm:text-xs font-medium text-[#cbb5a2] mb-1">
                Room Code
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={roomInput}
                  onChange={(e) => setRoomInput(e.target.value.toUpperCase())}
                  maxLength={12}
                  className="flex-1 min-w-0 px-3 py-2 rounded bg-[#0a0607] text-sm font-mono-tabular text-[#f5ebd6] focus:outline-none focus:ring-1 focus:ring-[#eab308]"
                  placeholder="Room code"
                />
                <button
                  type="button"
                  onClick={() => setRoomInput(generateRoomCode())}
                  title="Generate new room code"
                  className="px-3 py-2 rounded bg-[#260c11] hover:bg-[#381219] text-[#facc15] inline-flex items-center gap-1 text-xs shrink-0"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  New
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[11px] sm:text-xs font-medium text-[#cbb5a2] mb-1">
                Combatants (2–8 Players when Hosting)
              </label>
              <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
                {[2, 3, 4, 5, 6, 7, 8].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setCountInput(n)}
                    className={`min-h-[38px] sm:min-h-0 py-1.5 rounded text-xs font-mono-tabular font-semibold transition-colors ${
                      countInput === n
                        ? 'bg-[#eab308] text-[#080607]'
                        : 'bg-[#260c11] text-[#e8d9cb] hover:bg-[#381219]'
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {isConnecting ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 p-2.5 rounded bg-[#260c11] border border-[#eab308]/40 text-xs">
                <div className="flex items-center gap-2 text-[#f5ebd6] truncate">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#facc15] shrink-0" />
                  <span className="truncate">
                    {networkRole === 'host'
                      ? `Hosting room "${normalizedCode}"...`
                      : `Connecting to room "${normalizedCode}"...`}
                  </span>
                </div>
                {onCancelConnection && (
                  <button
                    type="button"
                    onClick={onCancelConnection}
                    className="px-2.5 py-1 rounded bg-[#3b141b] hover:bg-[#4d1a23] text-xs font-semibold text-[#fca5a5] whitespace-nowrap shrink-0"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2 sm:gap-2.5">
              <button
                type="button"
                onClick={() =>
                  onHostRoom(normalizedCode, nameInput || 'Fixer', countInput)
                }
                className="min-h-[42px] py-2 px-3 rounded bg-[#eab308] hover:bg-[#facc15] text-[#080607] font-semibold text-xs inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5" />
                Host Room
              </button>

              <button
                type="button"
                onClick={() =>
                  onJoinRoom(normalizedCode, nameInput || 'Fixer', countInput)
                }
                className="min-h-[42px] py-2 px-3 rounded bg-[#290e13] hover:bg-[#3b141b] text-[#fef08a] font-semibold text-xs inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Users className="w-3.5 h-3.5" />
                Join Room
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2 sm:space-y-3">
      <div className="rounded bg-[#16080b] p-2.5 sm:px-4 sm:py-3 flex flex-wrap items-center justify-between gap-2 sm:gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] sm:text-xs text-[#cbb5a2] font-mono-tabular">
            <span>
              Room:{' '}
              <span className="text-[#facc15] font-bold">{room.roomId}</span>
            </span>
            <button
              type="button"
              onClick={() => handleCopyRoomCode(room.roomId)}
              className="text-[#facc15] hover:text-[#fef08a] inline-flex items-center gap-1"
              title="Copy room code"
            >
              {copiedCode ? (
                <Check className="w-3 h-3" />
              ) : (
                <Copy className="w-3 h-3" />
              )}
              <span>{copiedCode ? 'Copied' : 'Copy'}</span>
            </button>
            <span aria-hidden="true">·</span>
            <span>{room.players.length}/8</span>
            <span aria-hidden="true">·</span>
            <span>{networkRole === 'host' ? 'Host' : 'Peer'}</span>
          </div>
          <h2 className="font-display text-base sm:text-lg font-semibold text-[#facc15]">
            Combatant Staging Lobby
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
          <div className="flex items-center gap-0.5 sm:gap-1 bg-[#0a0607] rounded p-0.5 sm:p-1">
            <span className="text-[11px] sm:text-xs text-[#cbb5a2] px-1.5 sm:px-2 inline-flex items-center gap-1">
              <Users className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
            </span>
            {[2, 3, 4, 5, 6, 7, 8].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => onSetPlayerCount(n)}
                className={`px-2 py-1 rounded text-xs font-mono-tabular font-semibold transition-colors ${
                  room.players.length === n
                    ? 'bg-[#eab308] text-[#080607]'
                    : 'text-[#d8c7b8] hover:bg-[#260c11]'
                }`}
              >
                {n}
              </button>
            ))}
          </div>

          {room.players.length < 8 && (
            <button
              type="button"
              onClick={onAddBot}
              className="px-2.5 py-1.5 rounded text-xs font-medium bg-[#290e13] hover:bg-[#3b141b] text-[#f5ebd6] inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Bot
            </button>
          )}

          <button
            type="button"
            onClick={() => onOpenEditor('sprites')}
            className="hidden sm:inline-flex px-3 py-1.5 rounded text-xs font-medium bg-[#290e13] hover:bg-[#3b141b] text-[#fef08a] whitespace-nowrap shrink-0"
          >
            Upload Sprites & Media
          </button>

          <button
            type="button"
            onClick={onLeaveRoom}
            className="px-2.5 py-1.5 rounded text-xs font-medium bg-[#290e13] hover:bg-[#3b141b] text-[#fca5a5] inline-flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            Leave
          </button>

          <button
            type="button"
            onClick={onStartMatch}
            disabled={room.players.length < 2}
            className="flex-1 sm:flex-initial px-3.5 py-1.5 rounded bg-[#eab308] hover:bg-[#facc15] text-[#080607] font-semibold text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" />
            Start Match
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
        {room.players.map((p) => {
          const isMe = p.id === yourPlayerId;
          return (
            <div
              key={p.id}
              className={`rounded p-2 sm:p-3 flex flex-col items-center text-center gap-1.5 sm:gap-2 ${
                isMe ? 'bg-[#260d12]' : 'bg-[#16080b]'
              } ${!p.isBot && !p.connected ? 'opacity-50' : ''}`}
            >
              <FighterSprite
                sprite={p.sprite}
                name={p.name}
                teamColor={p.teamColor}
                size={isMobile ? 42 : 68}
              />
              <div className="min-w-0 w-full">
                <div className="text-[11px] sm:text-xs font-semibold text-[#f5ebd6] truncate">
                  {p.name} {isMe ? <span className="text-[#facc15]">(You)</span> : ''}
                </div>
                <div className="text-[10px] sm:text-[11px] text-[#cbb5a2] mt-0.5 inline-flex items-center gap-1">
                  {p.isBot ? (
                    <>
                      <Bot className="w-3 h-3" /> Bot
                    </>
                  ) : (
                    <span>
                      {p.isHost ? 'Host' : p.connected ? 'Peer' : 'Offline'}
                    </span>
                  )}
                </div>
              </div>
              {p.isBot && room.players.length > 2 && (
                <button
                  type="button"
                  onClick={() => onRemoveBot(p.id)}
                  className="text-[10px] sm:text-[11px] text-[#fca5a5] hover:text-[#fecaca] inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3 h-3" /> Remove
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
