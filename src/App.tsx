import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ClientToServerMessage,
  CombatResolutionPacket,
  GameConfig,
  RoomState,
  SpriteConfig,
} from './shared/gameTypes.ts';
import {
  PeerMultiplayerClient,
  generateRoomCode,
  type NetworkRole,
  type NetworkStatus,
} from './net/peerMultiplayer.ts';
import { getPlayerConfig } from './shared/gameConfig.ts';
import {
  loadActivePersonalConfig,
  saveActivePersonalConfig,
} from './shared/localPresets.ts';
import { LobbyView } from './components/LobbyView.tsx';
import { ArenaStage } from './components/ArenaStage.tsx';
import { RoguelikeOverlay } from './components/RoguelikeOverlay.tsx';
import { GameEditor, type EditorTab } from './components/GameEditor.tsx';

function createInstanceClientId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `client_${crypto.randomUUID().slice(0, 8)}`;
    }
  } catch {
    // Fallback below
  }
  return `client_${Math.random().toString(36).slice(2, 10)}`;
}

export default function App() {
  const clientIdRef = useRef<string>(createInstanceClientId());
  const netRef = useRef<PeerMultiplayerClient | null>(null);

  const [networkStatus, setNetworkStatus] = useState<NetworkStatus>('idle');
  const [networkRole, setNetworkRole] = useState<NetworkRole>('none');
  const [room, setRoom] = useState<RoomState | null>(null);
  const [yourPlayerId, setYourPlayerId] = useState<string>(clientIdRef.current);
  const [activeResolution, setActiveResolution] =
    useState<CombatResolutionPacket | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<'play' | 'editor'>('play');
  const [editorTab, setEditorTab] = useState<EditorTab>('skills');
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    const client = new PeerMultiplayerClient({
      onStatusChange: (status, role) => {
        setNetworkStatus(status);
        setNetworkRole(role);
      },
      onState: (nextRoom, playerId) => {
        setRoom(nextRoom);
        setYourPlayerId(playerId);
        setErrorBanner(null);
        if (nextRoom.phase !== 'COMBAT') {
          setActiveResolution(null);
        }
      },
      onCombatResolved: (resolution, nextRoom) => {
        setRoom(nextRoom);
        setActiveResolution(resolution);
      },
      onError: (message) => {
        setErrorBanner(message);
      },
    });
    netRef.current = client;

    const handleBeforeUnload = () => {
      client.destroy();
    };
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      client.destroy();
      netRef.current = null;
    };
  }, []);

  const sendMessage = useCallback((msg: ClientToServerMessage) => {
    netRef.current?.send(msg);
  }, []);

  const handleHostRoom = useCallback(
    (roomId: string, playerName: string, desiredPlayers: number) => {
      setErrorBanner(null);
      netRef.current?.hostRoomSession({
        roomId,
        playerName,
        clientId: clientIdRef.current,
        desiredPlayers,
        customConfig: loadActivePersonalConfig() ?? undefined,
      });
    },
    []
  );

  const handleJoinRoom = useCallback(
    (roomId: string, playerName: string, desiredPlayers: number) => {
      setErrorBanner(null);
      netRef.current?.joinRoomSession({
        roomId,
        playerName,
        clientId: clientIdRef.current,
        desiredPlayers,
        customConfig: loadActivePersonalConfig() ?? undefined,
      });
    },
    []
  );

  const handleLeaveRoom = useCallback(() => {
    netRef.current?.leaveRoom();
    setRoom(null);
    setActiveResolution(null);
    setViewMode('play');
    setErrorBanner(null);
  }, []);

  const handleCancelConnection = useCallback(() => {
    netRef.current?.cancelPendingConnection();
    setRoom(null);
    setActiveResolution(null);
    setViewMode('play');
    setErrorBanner(null);
  }, []);

  const openEditor = (tab: EditorTab) => {
    setEditorTab(tab);
    setViewMode('editor');
  };

  return (
    <div className="min-h-screen bg-[#080607] text-[#f5ebd6] flex flex-col">
      <header className="bg-[#140709] border-b border-[#2a1014]">
        <div className="max-w-[1400px] mx-auto px-2.5 sm:px-5 py-1.5 sm:py-2.5 flex items-center justify-between gap-2.5 sm:gap-8">
          <button
            type="button"
            onClick={() => setViewMode('play')}
            className="font-display text-xs sm:text-base font-semibold tracking-tight text-[#facc15] truncate text-left min-w-0"
          >
            Custom Limbus Company Multiplayer
          </button>

          <nav className="hidden md:flex items-center gap-6 text-xs font-medium text-[#d8c7b8]">
            <button
              type="button"
              onClick={() => setViewMode('play')}
              className={`hover:text-[#fef08a] transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'play' ? 'text-[#facc15] underline underline-offset-4' : ''
              }`}
            >
              Arena
            </button>
            <button
              type="button"
              onClick={() => openEditor('skills')}
              disabled={!room}
              className={`hover:text-[#fef08a] transition-colors whitespace-nowrap shrink-0 disabled:opacity-40 ${
                viewMode === 'editor' && editorTab === 'skills'
                  ? 'text-[#facc15] underline underline-offset-4'
                  : ''
              }`}
            >
              Skills & Coins
            </button>
            <button
              type="button"
              onClick={() => openEditor('sprites')}
              disabled={!room}
              className={`hover:text-[#fef08a] transition-colors whitespace-nowrap shrink-0 disabled:opacity-40 ${
                viewMode === 'editor' && editorTab === 'sprites'
                  ? 'text-[#facc15] underline underline-offset-4'
                  : ''
              }`}
            >
              PNG &amp; Sprite Studio
            </button>
            <button
              type="button"
              onClick={() => openEditor('skill_media')}
              disabled={!room}
              className={`hover:text-[#fef08a] transition-colors whitespace-nowrap shrink-0 disabled:opacity-40 ${
                viewMode === 'editor' && editorTab === 'skill_media'
                  ? 'text-[#facc15] underline underline-offset-4'
                  : ''
              }`}
            >
              Skill Sprites & SFX
            </button>
          </nav>

          <div className="shrink-0">
            {room && room.phase !== 'LOBBY' ? (
              <button
                type="button"
                onClick={() => {
                  setViewMode('play');
                  sendMessage({ type: 'room:restart_match' });
                }}
                className="px-3 py-1.5 text-xs font-semibold rounded bg-[#eab308] hover:bg-[#facc15] text-[#080607] transition-colors whitespace-nowrap shrink-0"
              >
                New Match
              </button>
            ) : (
              <button
                type="button"
                disabled={networkStatus === 'connecting'}
                onClick={() => {
                  if (!room) {
                    setErrorBanner(null);
                    netRef.current?.joinOrHostRoomSession({
                      roomId: generateRoomCode(),
                      playerName: 'Fixer',
                      clientId: clientIdRef.current,
                      desiredPlayers: 4,
                      customConfig: loadActivePersonalConfig() ?? undefined,
                    });
                  } else {
                    sendMessage({ type: 'room:start_match' });
                  }
                }}
                className="px-3 py-1.5 text-xs font-semibold rounded bg-[#eab308] hover:bg-[#facc15] disabled:opacity-50 text-[#080607] transition-colors whitespace-nowrap shrink-0"
              >
                {room
                  ? 'Start Match'
                  : networkStatus === 'connecting'
                    ? 'Connecting...'
                    : 'Quick Host'}
              </button>
            )}
          </div>
        </div>
      </header>

      <main
        className={`flex-1 max-w-[1400px] w-full mx-auto px-2 sm:px-4 py-1.5 sm:py-2.5 flex flex-col min-h-0 ${
          room ? 'pb-12 md:pb-2.5' : ''
        }`}
      >
        {errorBanner && (
          <div className="mb-2.5 px-3 py-2 rounded bg-[#450a0a] text-xs text-[#fef08a] flex items-center justify-between shrink-0">
            <span>{errorBanner}</span>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              className="underline ml-4 shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {viewMode === 'editor' && room ? (
          <GameEditor
            activeTab={editorTab}
            onChangeTab={setEditorTab}
            config={getPlayerConfig(room, yourPlayerId)}
            players={room.players}
            yourPlayerId={yourPlayerId}
            isHost={Boolean(room.players.find((p) => p.id === yourPlayerId)?.isHost)}
            onSaveConfig={(nextConfig: GameConfig) => {
              saveActivePersonalConfig(nextConfig);
              sendMessage({ type: 'config:update', config: nextConfig });
            }}
            onUpdatePlayerSprite={(playerId: string, sprite: SpriteConfig) =>
              sendMessage({ type: 'player:update_sprite', playerId, sprite })
            }
            onBackToArena={() => setViewMode('play')}
          />
        ) : !room || room.phase === 'LOBBY' ? (
          <LobbyView
            room={room}
            yourPlayerId={yourPlayerId}
            networkStatus={networkStatus}
            networkRole={networkRole}
            onHostRoom={handleHostRoom}
            onJoinRoom={handleJoinRoom}
            onLeaveRoom={handleLeaveRoom}
            onSetPlayerCount={(count) =>
              sendMessage({ type: 'room:set_player_count', count })
            }
            onAddBot={() => sendMessage({ type: 'room:add_bot' })}
            onRemoveBot={(botId) =>
              sendMessage({ type: 'room:remove_bot', botId })
            }
            onStartMatch={() => sendMessage({ type: 'room:start_match' })}
            onOpenEditor={openEditor}
            onCancelConnection={handleCancelConnection}
          />
        ) : room.phase === 'ROGUELIKE_DRAFT' || room.phase === 'VICTORY' ? (
          <RoguelikeOverlay
            room={room}
            yourPlayerId={yourPlayerId}
            onDraftPick={(payload) =>
              sendMessage({ type: 'draft:pick', ...payload })
            }
            onRestartMatch={() => sendMessage({ type: 'room:restart_match' })}
          />
        ) : (
          <ArenaStage
            room={room}
            yourPlayerId={yourPlayerId}
            activeResolution={activeResolution}
            muted={muted}
            onToggleMute={() => setMuted((m) => !m)}
            onUpdateSlot={(
              slotIndex,
              selectedSkillId,
              targetPlayerId,
              targetSlotIndex,
              extraTargets
            ) =>
              sendMessage({
                type: 'turn:update_slot',
                slotIndex,
                selectedSkillId,
                targetPlayerId,
                targetSlotIndex,
                extraTargets,
              })
            }
            onSetReady={(ready) => sendMessage({ type: 'turn:set_ready', ready })}
            onSkipCombat={() => sendMessage({ type: 'combat:skip' })}
            onOpenEditor={openEditor}
          />
        )}
      </main>

      {room && (
        <nav
          aria-label="Mobile Navigation"
          className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[#140709]/95 border-t border-[#2a1014] backdrop-blur px-1.5 py-0.5 grid grid-cols-4 gap-1"
        >
          <button
            type="button"
            onClick={() => setViewMode('play')}
            className={`min-h-[40px] rounded text-[11px] font-semibold flex items-center justify-center transition-colors ${
              viewMode === 'play'
                ? 'bg-[#eab308] text-[#080607]'
                : 'text-[#d8c7b8] hover:bg-[#220b0f]'
            }`}
          >
            Arena
          </button>
          <button
            type="button"
            onClick={() => openEditor('skills')}
            className={`min-h-[40px] rounded text-[11px] font-semibold flex items-center justify-center transition-colors ${
              viewMode === 'editor' && editorTab === 'skills'
                ? 'bg-[#eab308] text-[#080607]'
                : 'text-[#d8c7b8] hover:bg-[#220b0f]'
            }`}
          >
            Skills
          </button>
          <button
            type="button"
            onClick={() => openEditor('sprites')}
            className={`min-h-[40px] rounded text-[11px] font-semibold flex items-center justify-center transition-colors ${
              viewMode === 'editor' && editorTab === 'sprites'
                ? 'bg-[#eab308] text-[#080607]'
                : 'text-[#d8c7b8] hover:bg-[#220b0f]'
            }`}
          >
            Sprites
          </button>
          <button
            type="button"
            onClick={() => openEditor('skill_media')}
            className={`min-h-[40px] rounded text-[11px] font-semibold flex items-center justify-center transition-colors ${
              viewMode === 'editor' && editorTab === 'skill_media'
                ? 'bg-[#eab308] text-[#080607]'
                : 'text-[#d8c7b8] hover:bg-[#220b0f]'
            }`}
          >
            Skill FX
          </button>
        </nav>
      )}
    </div>
  );
}
