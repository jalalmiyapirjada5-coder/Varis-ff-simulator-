import React, { useEffect, useRef, useState } from 'react';
import {
  Pause,
  Play,
  Crosshair,
  Shield,
  Heart,
  Skull,
  Volume2,
  VolumeX,
  RotateCcw,
  Home,
  Trophy,
  Coins,
  Gem,
  Plane,
  ArrowDown,
} from 'lucide-react';
import {
  DamagePopup,
  GameMode,
  MatchHudState,
  MatchRecord,
  PlayerProfile,
  WEAPONS,
  WeaponId,
} from '../types/game';
import { BattleEngine } from '../game/BattleEngine';
import { soundEngine } from '../audio/soundEngine';

interface GameArenaProps {
  mode: GameMode;
  profile: PlayerProfile;
  onMatchRecorded: (summary: {
    booyah: boolean;
    placement: number;
    totalPlayers: number;
    kills: number;
    headshots: number;
    damage: number;
  }) => MatchRecord;
  onExitToLobby: () => void;
}

export const GameArena: React.FC<GameArenaProps> = ({
  mode,
  profile,
  onMatchRecorded,
  onExitToLobby,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<BattleEngine | null>(null);
  const recordedRef = useRef(false);

  const [hud, setHud] = useState<MatchHudState | null>(null);
  const [popups, setPopups] = useState<DamagePopup[]>([]);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(soundEngine.isMuted());
  const [matchRecord, setMatchRecord] = useState<MatchRecord | null>(null);
  const [matchKey, setMatchKey] = useState(0);
  const [joyKnob, setJoyKnob] = useState({ x: 0, y: 0, active: false });
  const joyOriginRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    recordedRef.current = false;
    setMatchRecord(null);
    setPaused(false);
    setPopups([]);

    const engine = new BattleEngine(
      container,
      mode,
      profile.selectedCharacter,
      profile.nickname,
      {
        onHudUpdate: (nextHud) => setHud(nextHud),
        onDamagePopup: (popup) => {
          setPopups((prev) => [...prev.slice(-8), popup]);
          window.setTimeout(() => {
            setPopups((prev) => prev.filter((p) => p.id !== popup.id));
          }, 820);
        },
        onMatchEnd: (summary) => {
          if (!recordedRef.current) {
            recordedRef.current = true;
            const rec = onMatchRecorded(summary);
            setMatchRecord(rec);
          }
        },
        onPauseToggle: () => {
          setPaused((prev) => {
            const next = !prev;
            engine.setPaused(next);
            return next;
          });
        },
      },
    );

    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, matchKey]);

  const togglePause = () => {
    const next = !paused;
    setPaused(next);
    engineRef.current?.setPaused(next);
  };

  const toggleMute = () => {
    const next = !muted;
    soundEngine.setMuted(next);
    setMuted(next);
    if (!next) soundEngine.playUiClick();
  };

  const activeWeaponState = hud ? hud.weapons[hud.activeSlot] : null;
  const activeWeaponSpec = activeWeaponState ? WEAPONS[activeWeaponState.id] : null;
  const isSniperScoped = Boolean(hud?.isScoped && activeWeaponSpec?.id === 'awm');

  // Minimap coordinate converter (-150..150 -> 0..100)
  const mapCoord = (v: number) => ((v + 150) / 300) * 100;

  return (
    <div className="relative w-full h-full overflow-hidden bg-zinc-950 select-none">
      {/* Isolated WebGL Canvas Container */}
      <div ref={mountRef} className="absolute inset-0" />

      {/* Sniper 8x Scope Vignette Overlay */}
      {isSniperScoped && (
        <div className="pointer-events-none fixed inset-0 z-10 flex items-center justify-center">
          <div className="w-[340px] h-[340px] sm:w-[460px] sm:h-[460px] rounded-full border-[3px] border-zinc-900 shadow-[0_0_0_9999px_rgba(0,0,0,0.92)] relative">
            <div className="absolute inset-x-0 top-1/2 h-px bg-zinc-900/90" />
            <div className="absolute inset-y-0 left-1/2 w-px bg-zinc-900/90" />
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-red-500" />
          </div>
        </div>
      )}

      {/* Damage Hit Red Vignette */}
      {hud && hud.hitFlash > 0.02 && (
        <div
          className="pointer-events-none fixed inset-0 z-10"
          style={{
            boxShadow: `inset 0 0 110px rgba(239, 68, 68, ${Math.min(0.85, hud.hitFlash)})`,
          }}
        />
      )}

      {/* Floating Damage Numbers */}
      <div className="pointer-events-none fixed inset-0 z-20 overflow-hidden">
        {popups.map((p) => (
          <div
            key={p.id}
            style={{
              left: `${Math.min(90, Math.max(10, p.x))}%`,
              top: `${Math.min(82, Math.max(12, p.y))}%`,
            }}
            className={`absolute font-black italic tabular-nums animate-dmg-float drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)] ${
              p.headshot ? 'text-2xl sm:text-3xl text-red-500' : 'text-lg sm:text-xl text-amber-300'
            }`}
          >
            {p.amount}
            {p.headshot && <span className="ml-1 text-xs uppercase not-italic">HS!</span>}
          </div>
        ))}
      </div>

      {/* Main Tactical Combat HUD */}
      {hud && (
        <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-3 sm:p-4">
          {/* Top Perimeter Row */}
          <div className="flex items-start justify-between gap-2">
            {/* Top-Left Minimap + Zone Info */}
            <div className="flex flex-col gap-1.5">
              <div className="pointer-events-auto relative w-28 h-28 sm:w-32 sm:h-32 rounded-lg bg-zinc-950/85 border border-zinc-700 overflow-hidden shadow-lg">
                <svg viewBox="0 0 100 100" className="w-full h-full">
                  {/* Island Circle */}
                  <circle cx="50" cy="50" r="45" fill="#273c24" stroke="#526942" strokeWidth="1" />
                  {/* Next Safe Zone */}
                  {mode !== 'training' && (
                    <circle
                      cx={mapCoord(hud.zoneCenterX)}
                      cy={mapCoord(hud.zoneCenterZ)}
                      r={(hud.nextZoneRadius / 300) * 100}
                      fill="none"
                      stroke="#ffffff"
                      strokeWidth="0.8"
                      strokeDasharray="2.5 2"
                    />
                  )}
                  {/* Current Blue Zone */}
                  {mode !== 'training' && (
                    <circle
                      cx={mapCoord(hud.zoneCenterX)}
                      cy={mapCoord(hud.zoneCenterZ)}
                      r={(hud.zoneRadius / 300) * 100}
                      fill="none"
                      stroke="#38bdf8"
                      strokeWidth="1.4"
                    />
                  )}
                  {/* Enemy Radar & Airdrop Blips */}
                  {hud.minimapBlips.map((b, i) => (
                    <circle
                      key={i}
                      cx={mapCoord(b.x)}
                      cy={mapCoord(b.z)}
                      r={b.type === 'airdrop' ? 2.4 : 1.7}
                      fill={b.type === 'airdrop' ? '#facc15' : '#ef4444'}
                    />
                  ))}
                  {/* Player Indicator */}
                  <g
                    transform={`translate(${mapCoord(hud.playerX)}, ${mapCoord(hud.playerZ)}) rotate(${(-hud.playerYaw * 180) / Math.PI})`}
                  >
                    <polygon points="0,-4 2.8,3 0,1.5 -2.8,3" fill="#f97316" stroke="#fff" strokeWidth="0.6" />
                  </g>
                </svg>
                {mode !== 'training' && (
                  <div className="absolute bottom-1 left-1 right-1 flex justify-between text-[10px] font-bold px-1 bg-zinc-950/75 rounded text-sky-300 tabular-nums">
                    <span>ZONE {hud.zonePhase}</span>
                    <span>{hud.zoneTimer}s</span>
                  </div>
                )}
              </div>

              {!hud.pointerLocked && hud.phase === 'combat' && (
                <button
                  onClick={() => engineRef.current?.requestLock()}
                  className="pointer-events-auto text-[11px] font-bold bg-zinc-900/90 hover:bg-zinc-800 border border-orange-500/60 text-orange-300 px-2.5 py-1 rounded cursor-pointer text-left"
                >
                  Click Arena to Lock Mouse Aim
                </button>
              )}
            </div>

            {/* Top-Center Clash Squad Scoreboard or Zone Warning */}
            <div className="flex flex-col items-center gap-1.5">
              {mode === 'clash_squad' && (
                <div className="bg-zinc-950/90 border border-zinc-700 rounded-lg px-4 py-1.5 flex items-center gap-4 text-xs font-black tabular-nums">
                  <span className="text-sky-400">YOU {hud.csPlayerScore}</span>
                  <span className="text-amber-400">CS-RANKED · RD {hud.csRound}</span>
                  <span className="text-red-400">{hud.csEnemyScore} ENEMY</span>
                </div>
              )}
              {hud.outsideZone && hud.phase === 'combat' && (
                <div className="bg-red-600/90 text-white text-xs font-black uppercase tracking-wider px-3 py-1 rounded">
                  Outside Safe Zone! Move to Circle
                </div>
              )}
            </div>

            {/* Top-Right Alive / Kills / Pause + Kill Feed */}
            <div className="flex flex-col items-end gap-2">
              <div className="pointer-events-auto flex items-center gap-2">
                <div className="flex items-center gap-3 bg-zinc-950/90 border border-zinc-700 rounded-lg px-3 py-1.5 text-xs font-black tabular-nums">
                  <div>
                    <span className="text-zinc-400 mr-1">ALIVE</span>
                    <span className="text-white">{hud.aliveCount}</span>
                  </div>
                  <div className="w-px h-3.5 bg-zinc-700" />
                  <div>
                    <span className="text-zinc-400 mr-1">KILLS</span>
                    <span className="text-orange-400">{hud.kills}</span>
                  </div>
                </div>

                <button
                  onClick={toggleMute}
                  className="p-2 bg-zinc-950/90 hover:bg-zinc-800 border border-zinc-700 rounded-lg text-zinc-200 cursor-pointer"
                >
                  {muted ? <VolumeX className="w-4 h-4 text-red-400" /> : <Volume2 className="w-4 h-4" />}
                </button>
                <button
                  onClick={togglePause}
                  className="p-2 bg-zinc-950/90 hover:bg-zinc-800 border border-zinc-700 rounded-lg text-zinc-200 cursor-pointer"
                >
                  <Pause className="w-4 h-4" />
                </button>
              </div>

              {/* Live Kill Feed */}
              <div className="flex flex-col items-end gap-1">
                {hud.killFeed.slice(0, 4).map((item) => (
                  <div
                    key={item.id}
                    className={`px-2.5 py-1 rounded text-[11px] font-bold flex items-center gap-1.5 border ${
                      item.isPlayerKiller
                        ? 'bg-orange-500/20 border-orange-500/50 text-amber-200'
                        : 'bg-zinc-950/80 border-zinc-800 text-zinc-300'
                    }`}
                  >
                    <span className="text-white">{item.killer}</span>
                    {item.headshot ? (
                      <Skull className="w-3.5 h-3.5 text-red-500" />
                    ) : (
                      <Crosshair className="w-3 h-3 text-zinc-400" />
                    )}
                    <span className="text-zinc-400 text-[10px]">[{item.weapon}]</span>
                    <span className="text-zinc-200">{item.victim}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Center Screen Prompts & Dynamic Crosshair */}
          <div className="relative flex-1 flex flex-col items-center justify-center">
            {/* Crosshair during Combat */}
            {hud.phase === 'combat' && !isSniperScoped && (
              <div className="relative w-12 h-12 flex items-center justify-center">
                <div className="w-1 h-1 rounded-full bg-white shadow-[0_0_2px_#000]" />
                <div
                  className="absolute w-0.5 h-2.5 bg-white shadow"
                  style={{ transform: `translateY(-${hud.crosshairSpread}px)` }}
                />
                <div
                  className="absolute w-0.5 h-2.5 bg-white shadow"
                  style={{ transform: `translateY(${hud.crosshairSpread}px)` }}
                />
                <div
                  className="absolute h-0.5 w-2.5 bg-white shadow"
                  style={{ transform: `translateX(-${hud.crosshairSpread}px)` }}
                />
                <div
                  className="absolute h-0.5 w-2.5 bg-white shadow"
                  style={{ transform: `translateX(${hud.crosshairSpread}px)` }}
                />
                {hud.hitMarker !== 'none' && (
                  <div
                    className={`absolute inset-0 flex items-center justify-center font-black text-xl ${
                      hud.hitMarker === 'head' ? 'text-red-500' : 'text-amber-300'
                    }`}
                  >
                    ✕
                  </div>
                )}
              </div>
            )}

            {/* Plane Drop Prompt */}
            {hud.phase === 'plane' && (
              <div className="pointer-events-auto mt-32 bg-zinc-950/90 border border-orange-500 rounded-xl px-6 py-4 text-center shadow-2xl">
                <div className="flex items-center justify-center gap-2 text-amber-400 font-black uppercase text-sm mb-2">
                  <Plane className="w-5 h-5" />
                  <span>Bermuda Drop Plane</span>
                </div>
                <p className="text-xs text-zinc-300 mb-3">
                  Press <kbd className="px-1.5 py-0.5 bg-zinc-800 rounded">E</kbd> or{' '}
                  <kbd className="px-1.5 py-0.5 bg-zinc-800 rounded">Space</kbd> to skydive onto the island
                </p>
                <button
                  onClick={() => engineRef.current?.jumpFromPlane()}
                  className="px-6 py-2.5 bg-orange-500 hover:bg-orange-400 text-zinc-950 font-black italic uppercase tracking-wider rounded-lg cursor-pointer"
                >
                  EJECT / JUMP
                </button>
              </div>
            )}

            {/* Parachute Altitude Indicator */}
            {hud.phase === 'skydive' && (
              <div className="mt-28 bg-zinc-950/85 border border-sky-500/60 rounded-lg px-4 py-2 text-center">
                <div className="flex items-center justify-center gap-1.5 text-sky-400 font-black text-xs uppercase">
                  <ArrowDown className="w-4 h-4" />
                  <span>Altitude {hud.altitude}m</span>
                </div>
                <div className="text-[11px] text-zinc-300 mt-0.5">
                  Steer with WASD · Press Space to open Parachute early
                </div>
              </div>
            )}

            {/* Loot Pickup Prompt */}
            {hud.nearbyLootLabel && hud.phase === 'combat' && (
              <button
                onClick={() => {
                  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF' }));
                }}
                className="pointer-events-auto mt-24 bg-zinc-950/90 hover:bg-zinc-900 border border-amber-400 text-amber-300 px-4 py-1.5 rounded-lg text-xs font-bold cursor-pointer"
              >
                [F] Pick up {hud.nearbyLootLabel}
              </button>
            )}

            {/* Healing / Reloading Channel Bar */}
            {(hud.isHealing || hud.isReloading) && (
              <div className="mt-20 w-44 bg-zinc-950/90 border border-zinc-700 rounded-lg p-2 text-center">
                <div className="text-[11px] font-bold uppercase text-amber-300 mb-1">
                  {hud.isHealing ? 'Applying Medkit...' : 'Reloading...'}
                </div>
                <div className="w-full h-1.5 bg-zinc-800 rounded overflow-hidden">
                  <div
                    className={`h-full ${hud.isHealing ? 'bg-emerald-400' : 'bg-amber-400'}`}
                    style={{
                      width: `${Math.round((hud.isHealing ? hud.healProgress : hud.reloadProgress) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Bottom Perimeter Row */}
          <div className="flex flex-wrap items-end justify-between gap-3">
            {/* Bottom-Left Virtual Joystick + Medkit & Gloo Wall */}
            <div className="pointer-events-auto flex items-end gap-2.5">
              <div
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  const rect = e.currentTarget.getBoundingClientRect();
                  joyOriginRef.current = {
                    x: rect.left + rect.width / 2,
                    y: rect.top + rect.height / 2,
                  };
                  setJoyKnob({ x: 0, y: 0, active: true });
                }}
                onPointerMove={(e) => {
                  if (!joyKnob.active) return;
                  const maxR = 26;
                  const dx = e.clientX - joyOriginRef.current.x;
                  const dy = e.clientY - joyOriginRef.current.y;
                  const dist = Math.hypot(dx, dy);
                  const scale = dist > maxR ? maxR / dist : 1;
                  const cx = dx * scale;
                  const cy = dy * scale;
                  setJoyKnob({ x: cx, y: cy, active: true });
                  engineRef.current?.setTouchMove(cx / maxR, cy / maxR);
                }}
                onPointerUp={() => {
                  setJoyKnob({ x: 0, y: 0, active: false });
                  engineRef.current?.setTouchMove(0, 0);
                }}
                onPointerCancel={() => {
                  setJoyKnob({ x: 0, y: 0, active: false });
                  engineRef.current?.setTouchMove(0, 0);
                }}
                className="relative w-20 h-20 rounded-full bg-zinc-950/75 border border-zinc-600/80 flex items-center justify-center touch-none cursor-grab active:cursor-grabbing"
                title="Drag to Move (or use WASD)"
              >
                <div
                  className="w-8 h-8 rounded-full bg-orange-500/85 border border-amber-300 shadow"
                  style={{ transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)` }}
                />
              </div>

              <button
                onClick={() => engineRef.current?.useMedkit()}
                className="flex flex-col items-center justify-center w-14 h-14 rounded-lg bg-zinc-950/90 hover:bg-zinc-900 border border-emerald-500/60 text-emerald-300 cursor-pointer"
                title="Use Medkit [H]"
              >
                <Heart className="w-4 h-4" />
                <span className="text-[10px] font-black mt-0.5 tabular-nums">H · {hud.medkits}</span>
              </button>
              <button
                onClick={() => engineRef.current?.deployGlooWall()}
                className="flex flex-col items-center justify-center w-14 h-14 rounded-lg bg-zinc-950/90 hover:bg-zinc-900 border border-sky-500/60 text-sky-300 cursor-pointer"
                title="Deploy Gloo Wall [Q]"
              >
                <Shield className="w-4 h-4" />
                <span className="text-[10px] font-black mt-0.5 tabular-nums">Q · {hud.glooWalls}</span>
              </button>
            </div>

            {/* Bottom-Center Compact HP / EP / Armor Bars */}
            <div className="pointer-events-none flex-1 max-w-xs mx-auto bg-zinc-950/90 border border-zinc-700/80 rounded-lg px-3.5 py-2">
              <div className="flex items-center justify-between text-[11px] font-bold mb-1">
                <span className="text-zinc-300 tabular-nums">
                  EP {hud.ep} · Vest Lv.{hud.vestLevel} · Helm Lv.{hud.helmetLevel}
                </span>
                <span className="text-white font-black tabular-nums">
                  {hud.hp}/{hud.maxHp}
                </span>
              </div>
              <div className="w-full h-1.5 bg-zinc-800 rounded-full overflow-hidden mb-1">
                <div
                  className="h-full bg-amber-400 transition-all duration-150"
                  style={{ width: `${Math.min(100, (hud.ep / 100) * 100)}%` }}
                />
              </div>
              <div className="w-full h-2.5 bg-zinc-800 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-150 ${
                    hud.hp > 70 ? 'bg-emerald-400' : hud.hp > 35 ? 'bg-amber-400' : 'bg-red-500'
                  }`}
                  style={{ width: `${Math.max(0, Math.min(100, (hud.hp / hud.maxHp) * 100))}%` }}
                />
              </div>
            </div>

            {/* Bottom-Right Weapon Slots & Action Controls */}
            <div className="pointer-events-auto flex flex-col items-end gap-1.5">
              <div className="flex gap-1.5">
                <button
                  onMouseDown={() => engineRef.current?.setTouchFire(true)}
                  onMouseUp={() => engineRef.current?.setTouchFire(false)}
                  onMouseLeave={() => engineRef.current?.setTouchFire(false)}
                  onTouchStart={(e) => {
                    e.preventDefault();
                    engineRef.current?.setTouchFire(true);
                  }}
                  onTouchEnd={() => engineRef.current?.setTouchFire(false)}
                  className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white font-black text-xs uppercase tracking-wider cursor-pointer"
                >
                  FIRE
                </button>
                <button
                  onClick={() => engineRef.current?.toggleScope()}
                  className={`px-3 py-2 rounded-lg border text-xs font-bold uppercase cursor-pointer ${
                    hud.isScoped
                      ? 'bg-amber-400 text-zinc-950 border-amber-300'
                      : 'bg-zinc-950/90 text-zinc-200 border-zinc-700'
                  }`}
                >
                  SCOPE
                </button>
                <button
                  onClick={() => engineRef.current?.reloadWeapon()}
                  className="px-3 py-2 rounded-lg bg-zinc-950/90 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs font-bold uppercase cursor-pointer"
                >
                  R
                </button>
                <button
                  onClick={() => engineRef.current?.toggleCrouch()}
                  className={`px-3 py-2 rounded-lg border text-xs font-bold uppercase cursor-pointer ${
                    hud.isCrouching
                      ? 'bg-sky-500 text-zinc-950 border-sky-400'
                      : 'bg-zinc-950/90 text-zinc-200 border-zinc-700'
                  }`}
                >
                  C
                </button>
              </div>

              <div className="flex gap-1.5">
                {([1, 2, 3] as const).map((slot) => {
                  const wState = hud.weapons[slot];
                  const spec = wState ? WEAPONS[wState.id] : null;
                  const active = hud.activeSlot === slot;
                  return (
                    <button
                      key={slot}
                      onClick={() => engineRef.current?.equipSlot(slot)}
                      className={`min-w-[84px] px-2.5 py-1.5 rounded-lg border text-left cursor-pointer transition-colors ${
                        active
                          ? 'bg-orange-500/20 border-orange-500 text-white'
                          : 'bg-zinc-950/90 border-zinc-800 text-zinc-400 hover:border-zinc-600'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[10px] font-bold">
                        <span>[{slot}]</span>
                        {spec && <span className="uppercase">{spec.category}</span>}
                      </div>
                      <div className="text-xs font-black truncate">
                        {spec ? spec.name.split(' ')[0] : 'EMPTY'}
                      </div>
                      {wState && wState.id !== 'pan' && (
                        <div className="text-[11px] font-mono text-amber-300 tabular-nums">
                          {wState.ammo}/{wState.reserve}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Clash Squad Buy Menu Overlay */}
      {hud?.phase === 'buy_phase' && !paused && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-zinc-950/80 p-4">
          <div className="w-full max-w-xl bg-zinc-900 border border-orange-500/60 rounded-xl p-5 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-lg font-black italic uppercase text-orange-400">
                  Clash Squad Round {hud.csRound} · Armory
                </h3>
                <p className="text-xs text-zinc-400">
                  Round starts automatically in <span className="text-white font-bold">{hud.csBuyTimer}s</span>
                </p>
              </div>
              <div className="text-right">
                <div className="text-[11px] text-zinc-400 uppercase">Clash Cash</div>
                <div className="text-xl font-black text-amber-400 tabular-nums">${hud.csCash}</div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {(
                [
                  { id: 'mp40', label: 'MP40 Cobra', cost: 400 },
                  { id: 'm1887', label: 'M1887 Shot', cost: 600 },
                  { id: 'ak47', label: 'AK47 Dragon', cost: 800 },
                  { id: 'scar', label: 'SCAR Titan', cost: 850 },
                  { id: 'awm', label: 'AWM Sniper', cost: 1300 },
                  { id: 'vest', label: 'Vest+Helm Lv2', cost: 350 },
                  { id: 'gloo', label: 'Gloo Wall ×2', cost: 250 },
                  { id: 'medkit', label: 'Medkit ×2', cost: 200 },
                ] as Array<{ id: WeaponId | 'vest' | 'gloo' | 'medkit'; label: string; cost: number }>
              ).map((item) => (
                <button
                  key={item.id}
                  onClick={() => engineRef.current?.buyClashItem(item.id)}
                  disabled={hud.csCash < item.cost}
                  className={`p-3 rounded-lg border text-left cursor-pointer transition-colors ${
                    hud.csCash >= item.cost
                      ? 'bg-zinc-950 hover:bg-zinc-800 border-zinc-700 hover:border-orange-500'
                      : 'bg-zinc-950/50 border-zinc-800 opacity-45 cursor-not-allowed'
                  }`}
                >
                  <div className="text-xs font-black text-white">{item.label}</div>
                  <div className="text-xs font-bold text-amber-400 mt-1 tabular-nums">${item.cost}</div>
                </button>
              ))}
            </div>

            <button
              onClick={() => engineRef.current?.buyClashItem('ready')}
              className="mt-5 w-full py-3 bg-orange-500 hover:bg-orange-400 text-zinc-950 font-black italic uppercase tracking-widest rounded-lg cursor-pointer"
            >
              READY FOR COMBAT
            </button>
          </div>
        </div>
      )}

      {/* Pause Modal */}
      {paused && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-zinc-950/85 p-4">
          <div className="w-full max-w-sm bg-zinc-900 border border-zinc-700 rounded-xl p-6 text-center shadow-2xl">
            <h3 className="text-2xl font-black italic uppercase text-white mb-1">Match Paused</h3>
            <p className="text-xs text-zinc-400 mb-5">
              WASD Move · Mouse Aim · Left Click Fire · Right Click Scope · Q Gloo Wall · H Medkit
            </p>
            <div className="space-y-2.5">
              <button
                onClick={togglePause}
                className="w-full py-3 bg-orange-500 hover:bg-orange-400 text-zinc-950 font-black uppercase rounded-lg flex items-center justify-center gap-2 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-zinc-950" />
                <span>Resume Match</span>
              </button>
              <button
                onClick={toggleMute}
                className="w-full py-2.5 bg-zinc-800 hover:bg-zinc-700 text-white font-bold text-sm rounded-lg cursor-pointer"
              >
                {muted ? 'Unmute Sound' : 'Mute Sound'}
              </button>
              <button
                onClick={onExitToLobby}
                className="w-full py-2.5 bg-zinc-950 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 font-bold text-sm rounded-lg cursor-pointer"
              >
                Return to Lobby
              </button>
            </div>
          </div>
        </div>
      )}

      {/* BOOYAH! / Match Result Summary Modal */}
      {matchRecord && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-zinc-950/90 p-4">
          <div className="w-full max-w-md bg-zinc-900 border-2 border-amber-500/70 rounded-2xl p-6 text-center shadow-2xl">
            {matchRecord.booyah ? (
              <div className="animate-booyah">
                <Trophy className="w-12 h-12 text-amber-400 mx-auto mb-2" />
                <h2 className="text-4xl font-black italic text-amber-400 tracking-wider">BOOYAH!</h2>
              </div>
            ) : (
              <div>
                <h2 className="text-3xl font-black italic text-red-400 uppercase">
                  Eliminated · #{matchRecord.placement}/{matchRecord.totalPlayers}
                </h2>
              </div>
            )}

            <p className="text-xs text-zinc-400 mt-1">
              {profile.nickname} · UID {profile.uid}
            </p>

            <div className="mt-5 grid grid-cols-3 gap-2.5 bg-zinc-950 border border-zinc-800 rounded-xl p-3.5">
              <div>
                <div className="text-[11px] text-zinc-500 uppercase">Kills</div>
                <div className="text-xl font-black text-white tabular-nums">{matchRecord.kills}</div>
              </div>
              <div>
                <div className="text-[11px] text-zinc-500 uppercase">Headshots</div>
                <div className="text-xl font-black text-red-400 tabular-nums">{matchRecord.headshots}</div>
              </div>
              <div>
                <div className="text-[11px] text-zinc-500 uppercase">Damage</div>
                <div className="text-xl font-black text-amber-300 tabular-nums">{matchRecord.damage}</div>
              </div>
            </div>

            <div className="mt-3 flex items-center justify-center gap-4 text-xs font-bold">
              <span className="flex items-center gap-1 text-amber-300">
                <Coins className="w-4 h-4" />+{matchRecord.goldEarned} Gold
              </span>
              {matchRecord.booyah && (
                <span className="flex items-center gap-1 text-sky-300">
                  <Gem className="w-4 h-4" />+{mode === 'battle_royale' ? 15 : 10} Diamonds
                </span>
              )}
              <span className={matchRecord.rpDelta >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                {matchRecord.rpDelta >= 0 ? `+${matchRecord.rpDelta}` : matchRecord.rpDelta}{' '}
                {mode === 'clash_squad' ? 'CS RP' : 'BR RP'}
              </span>
            </div>

            <div className="mt-6 flex gap-3">
              <button
                onClick={() => {
                  soundEngine.playUiClick();
                  setMatchKey((k) => k + 1);
                }}
                className="flex-1 py-3 bg-orange-500 hover:bg-orange-400 text-zinc-950 font-black uppercase rounded-lg flex items-center justify-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Play Again</span>
              </button>
              <button
                onClick={() => {
                  soundEngine.playUiClick();
                  onExitToLobby();
                }}
                className="flex-1 py-3 bg-zinc-800 hover:bg-zinc-700 text-white font-bold uppercase rounded-lg flex items-center justify-center gap-2 cursor-pointer"
              >
                <Home className="w-4 h-4" />
                <span>Lobby</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
