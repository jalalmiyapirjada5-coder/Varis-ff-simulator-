import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  Copy,
  Check,
  Volume2,
  VolumeX,
  Users,
  Crosshair,
  Trophy,
  LogOut,
  Play,
  Shield,
  Zap,
  Coins,
  Gem,
  X,
} from 'lucide-react';
import {
  CHARACTERS,
  CharacterId,
  GameMode,
  PlayerProfile,
  WEAPONS,
  WeaponId,
} from '../types/game';
import {
  applyRoomEnvironment,
  createConfiguredRenderer,
  createPedestalTechTexture,
  detectSoftwareWebGL,
} from '../game/worldMaterials';
import { createCharacterModel, CharacterRig } from '../game/models';
import {
  getRankInfo,
  unlockCharacter,
  unlockOrEquipWeapon,
} from '../services/profileService';
import { soundEngine } from '../audio/soundEngine';

interface Lobby3DProps {
  profile: PlayerProfile;
  onProfileChange: (p: PlayerProfile) => void;
  onStartMatch: (mode: GameMode) => void;
  onSignOut: () => void;
}

type LobbyPanel = 'none' | 'characters' | 'armory' | 'stats';

export const Lobby3D: React.FC<Lobby3DProps> = ({
  profile,
  onProfileChange,
  onStartMatch,
  onSignOut,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const rigRef = useRef<CharacterRig | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const targetYawRef = useRef(0.28);
  const draggingRef = useRef(false);
  const lastXRef = useRef(0);

  const [selectedMode, setSelectedMode] = useState<GameMode>('battle_royale');
  const [activePanel, setActivePanel] = useState<LobbyPanel>('none');
  const [copiedUid, setCopiedUid] = useState(false);
  const [muted, setMuted] = useState(soundEngine.isMuted());

  const rank = getRankInfo(profile.rankPoints);
  const csRank = getRankInfo(profile.csRankPoints ?? 1050);
  const charSpec = CHARACTERS[profile.selectedCharacter];

  // Mount isolated 3D Lobby scene once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const renderer = createConfiguredRenderer(isSoftwareGl);
    renderer.setSize(container.clientWidth, container.clientHeight);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b0f17);
    scene.fog = new THREE.FogExp2(0x0b0f17, 0.045);
    sceneRef.current = scene;

    const envTex = applyRoomEnvironment(renderer, scene);

    const camera = new THREE.PerspectiveCamera(
      40,
      container.clientWidth / container.clientHeight,
      0.1,
      80,
    );
    camera.position.set(0, 1.68, 4.75);
    camera.lookAt(0, 1.05, 0);

    // 3-point warm/cool studio lighting rig
    const hemi = new THREE.HemisphereLight(0x7dd3fc, 0x1e1b18, 0.75);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff1d6, 2.2);
    keyLight.position.set(3.5, 5.5, 4.5);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.left = -3;
      keyLight.shadow.camera.right = 3;
      keyLight.shadow.camera.top = 3;
      keyLight.shadow.camera.bottom = -3;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimOrange = new THREE.DirectionalLight(0xf97316, 1.9);
    rimOrange.position.set(-4, 3, -3.5);
    scene.add(rimOrange);

    const rimCyan = new THREE.DirectionalLight(0x38bdf8, 1.2);
    rimCyan.position.set(4, 2.5, -3);
    scene.add(rimCyan);

    // Lobby hangar floor
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x111827,
      roughness: 0.45,
      metalness: 0.6,
    });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(18, 48), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.18;
    floor.receiveShadow = true;
    scene.add(floor);

    // Tactical glowing pedestal
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const pedTex = createPedestalTechTexture(maxAniso);
    const pedTopMat = new THREE.MeshStandardMaterial({
      map: pedTex,
      roughness: 0.35,
      metalness: 0.7,
    });
    const pedSideMat = new THREE.MeshStandardMaterial({
      color: 0x18181b,
      roughness: 0.3,
      metalness: 0.85,
    });
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(1.15, 1.28, 0.18, 32),
      [pedSideMat, pedTopMat, pedSideMat],
    );
    pedestal.position.y = -0.09;
    pedestal.receiveShadow = true;
    scene.add(pedestal);

    const ringGlow = new THREE.Mesh(
      new THREE.TorusGeometry(1.26, 0.025, 10, 48),
      new THREE.MeshStandardMaterial({
        color: 0xf97316,
        emissive: 0xf97316,
        emissiveIntensity: 1.4,
      }),
    );
    ringGlow.rotation.x = Math.PI / 2;
    ringGlow.position.y = 0.01;
    scene.add(ringGlow);

    // Build initial character
    const initialRig = createCharacterModel(profile.selectedCharacter, profile.lobbyWeapon);
    initialRig.root.rotation.y = targetYawRef.current;
    scene.add(initialRig.root);
    rigRef.current = initialRig;

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const clock = new THREE.Clock();
    let frameId = 0;
    let alive = true;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || gl.isContextLost?.() || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (!sync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      gl.flush();
      const poll = () => {
        if (!alive || gl.isContextLost?.()) return;
        const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const tick = () => {
      if (!alive) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.elapsedTime;

      if (rigRef.current) {
        if (!draggingRef.current) {
          targetYawRef.current += dt * 0.22;
        }
        rigRef.current.root.rotation.y = THREE.MathUtils.damp(
          rigRef.current.root.rotation.y,
          targetYawRef.current,
          8,
          dt,
        );
        // Subtle heroic idle breathing
        rigRef.current.bodyPivot.position.y = Math.sin(t * 2.2) * 0.015;
        rigRef.current.rightArm.rotation.x = -0.35 + Math.sin(t * 2.2) * 0.03;
        rigRef.current.leftArm.rotation.x = 0.08 - Math.sin(t * 2.2) * 0.02;
      }

      ringGlow.rotation.z = t * 0.3;

      renderer.render(scene, camera);
      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    tick();

    const handleResize = () => {
      if (!container) return;
      camera.aspect = container.clientWidth / container.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      alive = false;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      envTex.dispose();
      renderer.dispose();
      sceneRef.current = null;
      rigRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Swap 3D character / weapon cleanly when profile selection changes
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    const prevYaw = rigRef.current ? rigRef.current.root.rotation.y : targetYawRef.current;
    if (rigRef.current) {
      scene.remove(rigRef.current.root);
    }
    const nextRig = createCharacterModel(profile.selectedCharacter, profile.lobbyWeapon);
    nextRig.root.rotation.y = prevYaw;
    scene.add(nextRig.root);
    rigRef.current = nextRig;
  }, [profile.selectedCharacter, profile.lobbyWeapon]);

  const handleCopyUid = () => {
    navigator.clipboard?.writeText(profile.uid).catch(() => {});
    soundEngine.playUiClick();
    setCopiedUid(true);
    window.setTimeout(() => setCopiedUid(false), 1500);
  };

  const toggleMute = () => {
    const next = !muted;
    soundEngine.setMuted(next);
    setMuted(next);
    if (!next) soundEngine.playUiClick();
  };

  const handleSelectCharacter = (id: CharacterId) => {
    const spec = CHARACTERS[id];
    const updated = unlockCharacter(profile, id, spec.unlockCostGold);
    if (updated) {
      soundEngine.playPickup();
      onProfileChange(updated);
    }
  };

  const handleSelectWeapon = (id: WeaponId) => {
    const spec = WEAPONS[id];
    const updated = unlockOrEquipWeapon(profile, id, spec.unlockCostGold);
    if (updated) {
      soundEngine.playPickup();
      onProfileChange(updated);
    }
  };

  const modeLabels: Record<GameMode, { title: string; subtitle: string; tag: string }> = {
    battle_royale: {
      title: 'BR-RANKED',
      subtitle: 'Bermuda Island · 24 Players · Plane & Parachute Drop',
      tag: 'BR',
    },
    clash_squad: {
      title: 'CS-RANKED',
      subtitle: '4v4 Clash Squad Ranked · Buy Weapons · Best of 5',
      tag: 'CS',
    },
    training: {
      title: 'TRAINING',
      subtitle: 'Practice One-Tap Headshots & Gloo Walls',
      tag: 'PRACTICE',
    },
  };

  return (
    <div className="relative w-full h-full overflow-hidden bg-zinc-950">
      {/* Dedicated WebGL Mount Container */}
      <div
        ref={mountRef}
        onPointerDown={(e) => {
          draggingRef.current = true;
          lastXRef.current = e.clientX;
        }}
        onPointerMove={(e) => {
          if (!draggingRef.current) return;
          const dx = e.clientX - lastXRef.current;
          lastXRef.current = e.clientX;
          targetYawRef.current += dx * 0.012;
        }}
        onPointerUp={() => {
          draggingRef.current = false;
        }}
        onPointerLeave={() => {
          draggingRef.current = false;
        }}
        className="absolute inset-0 cursor-grab active:cursor-grabbing"
      />

      {/* Top HUD Bar */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-20 flex flex-wrap items-start justify-between gap-3 p-4 sm:p-5">
        {/* Top-Left Player Identity + UID + Gmail */}
        <div className="pointer-events-auto flex items-center gap-3 bg-zinc-900/90 border border-zinc-700/80 rounded-lg px-3.5 py-2.5 shadow-xl">
          <div
            className="w-11 h-11 rounded-md flex items-center justify-center font-black text-lg border-2"
            style={{
              backgroundColor: rank.badgeBg,
              borderColor: rank.color,
              color: rank.color,
            }}
          >
            {profile.level}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-black italic tracking-wide text-white text-sm sm:text-base">
                {profile.nickname}
              </span>
              <span
                className="text-[10px] font-black px-1.5 py-0.5 rounded uppercase"
                style={{ backgroundColor: rank.badgeBg, color: rank.color }}
              >
                BR: {rank.tier}
              </span>
              <span
                className="text-[10px] font-black px-1.5 py-0.5 rounded uppercase"
                style={{ backgroundColor: csRank.badgeBg, color: csRank.color }}
              >
                CS: {csRank.tier}
              </span>
            </div>
            <div className="flex items-center gap-2 text-[11px] text-zinc-400 mt-0.5">
              <span className="truncate max-w-[140px] sm:max-w-[200px]">{profile.gmail}</span>
              <span>·</span>
              <button
                onClick={handleCopyUid}
                className="inline-flex items-center gap-1 text-amber-400 hover:text-amber-300 font-mono cursor-pointer"
                title="Copy UID"
              >
                <span>UID {profile.uid}</span>
                {copiedUid ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
              </button>
            </div>
          </div>
        </div>

        {/* Top-Right Currency & Controls */}
        <div className="pointer-events-auto flex items-center gap-2">
          <div className="flex items-center gap-1.5 bg-zinc-900/90 border border-zinc-700/80 rounded-lg px-3 py-2 text-xs font-bold tabular-nums">
            <Coins className="w-4 h-4 text-amber-400" />
            <span className="text-amber-300">{profile.gold.toLocaleString()}</span>
          </div>
          <div className="flex items-center gap-1.5 bg-zinc-900/90 border border-zinc-700/80 rounded-lg px-3 py-2 text-xs font-bold tabular-nums">
            <Gem className="w-4 h-4 text-sky-400" />
            <span className="text-sky-300">{profile.diamonds.toLocaleString()}</span>
          </div>
          <button
            onClick={toggleMute}
            className="p-2.5 bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-700/80 rounded-lg text-zinc-200 cursor-pointer"
            title={muted ? 'Unmute Audio' : 'Mute Audio'}
          >
            {muted ? <VolumeX className="w-4 h-4 text-red-400" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            onClick={() => {
              soundEngine.playUiClick();
              onSignOut();
            }}
            className="p-2.5 bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-700/80 rounded-lg text-zinc-300 hover:text-white cursor-pointer"
            title="Switch Gmail Account"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Left Vertical Tactical Navigation */}
      <div className="pointer-events-auto fixed left-4 sm:left-5 top-28 z-20 flex flex-col gap-2">
        <button
          onClick={() => {
            soundEngine.playUiClick();
            setActivePanel(activePanel === 'characters' ? 'none' : 'characters');
          }}
          className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg border text-xs font-bold uppercase tracking-wider cursor-pointer transition-colors ${
            activePanel === 'characters'
              ? 'bg-orange-500 text-zinc-950 border-orange-400'
              : 'bg-zinc-900/90 text-zinc-200 border-zinc-700/80 hover:border-orange-500/60'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Characters</span>
        </button>

        <button
          onClick={() => {
            soundEngine.playUiClick();
            setActivePanel(activePanel === 'armory' ? 'none' : 'armory');
          }}
          className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg border text-xs font-bold uppercase tracking-wider cursor-pointer transition-colors ${
            activePanel === 'armory'
              ? 'bg-orange-500 text-zinc-950 border-orange-400'
              : 'bg-zinc-900/90 text-zinc-200 border-zinc-700/80 hover:border-orange-500/60'
          }`}
        >
          <Crosshair className="w-4 h-4" />
          <span>Armory</span>
        </button>

        <button
          onClick={() => {
            soundEngine.playUiClick();
            setActivePanel(activePanel === 'stats' ? 'none' : 'stats');
          }}
          className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg border text-xs font-bold uppercase tracking-wider cursor-pointer transition-colors ${
            activePanel === 'stats'
              ? 'bg-orange-500 text-zinc-950 border-orange-400'
              : 'bg-zinc-900/90 text-zinc-200 border-zinc-700/80 hover:border-orange-500/60'
          }`}
        >
          <Trophy className="w-4 h-4" />
          <span>Rank &amp; Stats</span>
        </button>
      </div>

      {/* Bottom-Left Active Character Badge (Unobstructed Center) */}
      <div className="pointer-events-none fixed left-4 sm:left-5 bottom-5 z-20 hidden sm:block">
        <div className="bg-zinc-900/90 border border-zinc-700/80 rounded-lg px-4 py-3 max-w-xs">
          <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-orange-400">
            <Zap className="w-3.5 h-3.5" />
            <span>{charSpec.name} · {charSpec.abilityName}</span>
          </div>
          <p className="text-[11px] text-zinc-300 mt-1">{charSpec.abilityDesc}</p>
          <div className="text-[10px] text-zinc-500 mt-1.5 uppercase tracking-wider">
            Drag character to rotate 360°
          </div>
        </div>
      </div>

      {/* Bottom-Right Mode Selector + Fiery START CTA */}
      <div className="pointer-events-auto fixed right-4 sm:right-6 bottom-5 z-20 flex flex-col items-end gap-2.5">
        <div className="flex gap-1.5 bg-zinc-900/95 border border-zinc-700/80 rounded-lg p-1.5">
          {(['battle_royale', 'clash_squad', 'training'] as GameMode[]).map((mode) => (
            <button
              key={mode}
              onClick={() => {
                soundEngine.playUiClick();
                setSelectedMode(mode);
              }}
              className={`px-3 py-1.5 rounded text-xs font-extrabold uppercase tracking-wider cursor-pointer transition-colors ${
                selectedMode === mode
                  ? 'bg-orange-500 text-zinc-950'
                  : 'text-zinc-300 hover:bg-zinc-800'
              }`}
            >
              {modeLabels[mode].title}
            </button>
          ))}
        </div>

        <div className="text-right text-[11px] text-zinc-300 bg-zinc-950/85 px-2.5 py-1 rounded border border-zinc-800">
          {modeLabels[selectedMode].subtitle}
        </div>

        <button
          onClick={() => {
            soundEngine.playPickup();
            onStartMatch(selectedMode);
          }}
          className="px-10 py-4 bg-gradient-to-r from-orange-500 via-amber-400 to-yellow-400 hover:from-orange-400 hover:to-yellow-300 text-zinc-950 font-black italic text-xl tracking-widest uppercase ff-skew shadow-xl shadow-orange-500/30 cursor-pointer active:scale-95 transition-transform"
        >
          <span className="flex items-center gap-2.5 ff-unskew">
            <Play className="w-5 h-5 fill-zinc-950" />
            <span>START</span>
          </span>
        </button>
      </div>

      {/* Slide-out Drawer Panel (Characters / Armory / Rank & Stats) */}
      {activePanel !== 'none' && (
        <div className="pointer-events-auto fixed left-4 sm:left-48 top-24 bottom-24 z-30 w-[calc(100vw-2rem)] sm:w-96 bg-zinc-900/95 border border-zinc-700 rounded-xl shadow-2xl flex flex-col overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-800 bg-zinc-950/60">
            <span className="font-black italic tracking-wider uppercase text-sm text-orange-400">
              {activePanel === 'characters'
                ? 'Select Character'
                : activePanel === 'armory'
                  ? 'Weapon Armory'
                  : 'Rank & Career Stats'}
            </span>
            <button
              onClick={() => setActivePanel('none')}
              className="p-1 text-zinc-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {activePanel === 'characters' &&
              (Object.keys(CHARACTERS) as CharacterId[]).map((cid) => {
                const c = CHARACTERS[cid];
                const unlocked = profile.unlockedCharacters.includes(cid);
                const selected = profile.selectedCharacter === cid;
                return (
                  <div
                    key={cid}
                    className={`p-3 rounded-lg border transition-colors ${
                      selected
                        ? 'bg-orange-500/15 border-orange-500'
                        : 'bg-zinc-950/80 border-zinc-800'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="font-black text-sm text-white">{c.name}</div>
                        <div className="text-[11px] text-amber-400 font-semibold">
                          {c.abilityName}
                        </div>
                      </div>
                      <button
                        onClick={() => handleSelectCharacter(cid)}
                        disabled={!unlocked && profile.gold < c.unlockCostGold}
                        className={`px-3 py-1.5 rounded text-xs font-bold uppercase cursor-pointer ${
                          selected
                            ? 'bg-orange-500 text-zinc-950'
                            : unlocked
                              ? 'bg-zinc-800 hover:bg-zinc-700 text-white'
                              : profile.gold >= c.unlockCostGold
                                ? 'bg-amber-400 hover:bg-amber-300 text-zinc-950'
                                : 'bg-zinc-800 text-zinc-500 cursor-not-allowed'
                        }`}
                      >
                        {selected
                          ? 'Equipped'
                          : unlocked
                            ? 'Equip'
                            : `${c.unlockCostGold} Gold`}
                      </button>
                    </div>
                    <p className="text-xs text-zinc-400 mt-1.5">{c.abilityDesc}</p>
                  </div>
                );
              })}

            {activePanel === 'armory' &&
              (Object.keys(WEAPONS) as WeaponId[]).map((wid) => {
                const w = WEAPONS[wid];
                const unlocked = profile.unlockedWeaponSkins.includes(wid);
                const equipped = profile.lobbyWeapon === wid;
                return (
                  <div
                    key={wid}
                    className={`p-3 rounded-lg border ${
                      equipped
                        ? 'bg-orange-500/15 border-orange-500'
                        : 'bg-zinc-950/80 border-zinc-800'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="font-black text-sm text-white">{w.name}</div>
                        <div className="text-[11px] text-zinc-400 uppercase">
                          {w.category} · DMG {w.damage} · HS ×{w.headshotMult}
                        </div>
                      </div>
                      <button
                        onClick={() => handleSelectWeapon(wid)}
                        disabled={!unlocked && profile.gold < w.unlockCostGold}
                        className={`px-3 py-1.5 rounded text-xs font-bold uppercase cursor-pointer ${
                          equipped
                            ? 'bg-orange-500 text-zinc-950'
                            : unlocked
                              ? 'bg-zinc-800 hover:bg-zinc-700 text-white'
                              : profile.gold >= w.unlockCostGold
                                ? 'bg-amber-400 hover:bg-amber-300 text-zinc-950'
                                : 'bg-zinc-800 text-zinc-500 cursor-not-allowed'
                        }`}
                      >
                        {equipped
                          ? 'In Hand'
                          : unlocked
                            ? 'Display'
                            : `${w.unlockCostGold} Gold`}
                      </button>
                    </div>
                    <p className="text-xs text-zinc-400 mt-1.5">{w.description}</p>
                  </div>
                );
              })}

            {activePanel === 'stats' && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800">
                    <div className="text-[10px] text-zinc-400 uppercase font-bold mb-1">BR-Ranked</div>
                    <div className="flex items-center gap-2">
                      <Shield className="w-6 h-6" style={{ color: rank.color }} />
                      <div>
                        <div className="text-xs font-black" style={{ color: rank.color }}>
                          {rank.tier} {rank.division}
                        </div>
                        <div className="text-[11px] text-zinc-400 tabular-nums">
                          {profile.rankPoints} RP
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800">
                    <div className="text-[10px] text-zinc-400 uppercase font-bold mb-1">CS-Ranked</div>
                    <div className="flex items-center gap-2">
                      <Shield className="w-6 h-6" style={{ color: csRank.color }} />
                      <div>
                        <div className="text-xs font-black" style={{ color: csRank.color }}>
                          {csRank.tier} {csRank.division}
                        </div>
                        <div className="text-[11px] text-zinc-400 tabular-nums">
                          {profile.csRankPoints ?? 1050} RP
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800">
                    <div className="text-[11px] text-zinc-500 uppercase">Matches</div>
                    <div className="text-lg font-black tabular-nums">{profile.matchesPlayed}</div>
                  </div>
                  <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800">
                    <div className="text-[11px] text-zinc-500 uppercase">Booyahs!</div>
                    <div className="text-lg font-black text-amber-400 tabular-nums">
                      {profile.booyahs}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800">
                    <div className="text-[11px] text-zinc-500 uppercase">Total Kills</div>
                    <div className="text-lg font-black text-red-400 tabular-nums">
                      {profile.totalKills}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800">
                    <div className="text-[11px] text-zinc-500 uppercase">Headshot Rate</div>
                    <div className="text-lg font-black text-sky-400 tabular-nums">
                      {profile.totalKills > 0
                        ? `${Math.round((profile.totalHeadshots / profile.totalKills) * 100)}%`
                        : '0%'}
                    </div>
                  </div>
                </div>

                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2">
                    Recent Matches
                  </div>
                  {profile.recentMatches.length === 0 ? (
                    <div className="text-xs text-zinc-500 py-3">
                      No ranked matches played yet. Hit START to drop into Bermuda!
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {profile.recentMatches.slice(0, 6).map((m) => (
                        <div
                          key={m.id}
                          className="flex items-center justify-between px-3 py-2 rounded bg-zinc-950 border border-zinc-800 text-xs"
                        >
                          <div>
                            <span
                              className={`font-black mr-2 ${
                                m.booyah ? 'text-amber-400' : 'text-zinc-300'
                              }`}
                            >
                              {m.booyah ? 'BOOYAH!' : `#${m.placement}/${m.totalPlayers}`}
                            </span>
                            <span className="text-zinc-400 uppercase">{m.mode.replace('_', ' ')}</span>
                          </div>
                          <div className="tabular-nums text-zinc-300">
                            {m.kills}K · {m.rpDelta >= 0 ? `+${m.rpDelta}` : m.rpDelta} RP
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
