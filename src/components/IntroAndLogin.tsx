import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { ShieldCheck, Mail, UserCheck, Sparkles, ArrowRight, LogIn } from 'lucide-react';
import { GameScreen, PlayerProfile } from '../types/game';
import {
  getRankInfo,
  getSavedAccounts,
  isValidGmail,
  normalizeGmail,
  signInWithGmail,
} from '../services/profileService';
import {
  applyRoomEnvironment,
  createConfiguredRenderer,
  detectSoftwareWebGL,
} from '../game/worldMaterials';
import { createCargoPlane } from '../game/models';
import { soundEngine } from '../audio/soundEngine';

interface IntroAndLoginProps {
  screen: Extract<GameScreen, 'intro' | 'loading' | 'login'>;
  onAdvanceScreen: (next: GameScreen) => void;
  onAuthenticated: (profile: PlayerProfile) => void;
  existingProfile: PlayerProfile | null;
}

const LOADING_TIPS = [
  'TIP: Drag your aim slightly upward while firing M1887 or AK47 for One-Tap Headshots.',
  'TIP: Press [Q] or [G] during combat to instantly deploy a protective Gloo Wall.',
  'TIP: Sign in with your Google / Gmail ID so your UID, BR Rank & CS Rank stay saved.',
  'TIP: Play both BR-RANKED and CS-RANKED 4v4 modes from the Lobby!',
];

export const IntroAndLogin: React.FC<IntroAndLoginProps> = ({
  screen,
  onAdvanceScreen,
  onAuthenticated,
  existingProfile,
}) => {
  const introCanvasRef = useRef<HTMLDivElement>(null);
  const [loadPct, setLoadPct] = useState(0);
  const [tipIndex, setTipIndex] = useState(0);
  const [gmailInput, setGmailInput] = useState('');
  const [nicknameInput, setNicknameInput] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [savedAccounts, setSavedAccounts] = useState<PlayerProfile[]>([]);
  const [readyGateProfile, setReadyGateProfile] = useState<PlayerProfile | null>(existingProfile);

  useEffect(() => {
    setSavedAccounts(getSavedAccounts());
    setReadyGateProfile(existingProfile);
  }, [existingProfile, screen]);

  // 3D Flying Plane Intro Scene + Auto-advance (~3.4s)
  useEffect(() => {
    if (screen !== 'intro') return;
    soundEngine.playIntroBoom();

    const container = introCanvasRef.current;
    let alive = true;
    let frameId = 0;
    let cleanupRenderer: (() => void) | null = null;

    if (container) {
      const isSoftwareGl = detectSoftwareWebGL();
      const renderer = createConfiguredRenderer(isSoftwareGl);
      renderer.setSize(container.clientWidth, container.clientHeight);
      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x0c1b33);
      scene.fog = new THREE.FogExp2(0x1e3a5f, 0.012);
      const envTex = applyRoomEnvironment(renderer, scene);

      const camera = new THREE.PerspectiveCamera(
        52,
        container.clientWidth / container.clientHeight,
        0.1,
        240,
      );
      camera.position.set(16, 4.5, 22);
      camera.lookAt(0, 1.5, 0);

      const hemi = new THREE.HemisphereLight(0xfef08a, 0x1e293b, 0.9);
      const sun = new THREE.DirectionalLight(0xfdba74, 2.4);
      sun.position.set(25, 30, 18);
      scene.add(hemi, sun);

      // Ocean & Island silhouette below the clouds
      const ocean = new THREE.Mesh(
        new THREE.PlaneGeometry(400, 400),
        new THREE.MeshStandardMaterial({ color: 0x0c4a6e, roughness: 0.25, metalness: 0.6 }),
      );
      ocean.rotation.x = -Math.PI / 2;
      ocean.position.y = -18;
      scene.add(ocean);

      const island = new THREE.Mesh(
        new THREE.ConeGeometry(28, 8, 12),
        new THREE.MeshStandardMaterial({ color: 0x3f6212, roughness: 0.9, metalness: 0.05 }),
      );
      island.position.set(4, -14.5, -18);
      island.scale.set(1.8, 1, 1.3);
      scene.add(island);

      // Stylized volumetric cloud clusters passing in the sky
      const cloudMat = new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        roughness: 0.95,
        metalness: 0.0,
        transparent: true,
        opacity: 0.72,
      });
      const clouds: THREE.Group[] = [];
      for (let i = 0; i < 14; i++) {
        const cg = new THREE.Group();
        const puffs = 3 + (i % 3);
        for (let p = 0; p < puffs; p++) {
          const puff = new THREE.Mesh(new THREE.SphereGeometry(2.4 + (p % 2), 10, 8), cloudMat);
          puff.position.set((p - 1) * 2.5, (p % 2) * 0.8, (p % 3) * 0.9);
          puff.scale.set(1.5, 0.7, 1.1);
          cg.add(puff);
        }
        cg.position.set(-40 + i * 11, -7 + (i % 4) * 3.5, -18 - (i % 5) * 6);
        scene.add(cg);
        clouds.push(cg);
      }

      // Flying C-130 Cargo Plane + wingtip contrails
      const plane = createCargoPlane();
      const trailMat = new THREE.MeshBasicMaterial({
        color: 0xfef3c7,
        transparent: true,
        opacity: 0.48,
      });
      [-10.4, 10.4].forEach((wx) => {
        const trail = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.28, 16, 6), trailMat);
        trail.rotation.x = Math.PI / 2;
        trail.position.set(wx, 1.1, -8.5);
        plane.group.add(trail);
      });
      plane.group.position.set(-28, 3.2, -6);
      plane.group.rotation.y = Math.PI * 0.42;
      plane.group.rotation.z = -0.14;
      scene.add(plane.group);

      const clock = new THREE.Clock();

      const afterDraw = (cb: () => void) => {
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
      };

      const tick = () => {
        if (!alive) return;
        const dt = Math.min(clock.getDelta(), 0.05);
        const t = clock.elapsedTime;

        // Plane sweeps smoothly through the sky
        plane.group.position.x = -26 + t * 16.5;
        plane.group.position.y = 2.2 + Math.sin(t * 2.2) * 0.45;
        plane.group.position.z = -4 + t * 2.2;
        plane.group.rotation.z = -0.14 + Math.sin(t * 1.8) * 0.04;
        plane.propellers.forEach((prop) => {
          prop.rotation.z += dt * 36;
        });

        clouds.forEach((c) => {
          c.position.x -= dt * 7;
          if (c.position.x < -60) c.position.x = 65;
        });

        camera.lookAt(plane.group.position.x * 0.35, 1.5, 0);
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

      cleanupRenderer = () => {
        window.removeEventListener('resize', handleResize);
        envTex.dispose();
        renderer.dispose();
      };
    }

    const timer = window.setTimeout(() => {
      onAdvanceScreen('loading');
    }, 3400);

    return () => {
      alive = false;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.clearTimeout(timer);
      cleanupRenderer?.();
    };
  }, [screen, onAdvanceScreen]);

  // Loading progress bar (~2.1s)
  useEffect(() => {
    if (screen !== 'loading') return;
    setLoadPct(0);
    setTipIndex(Math.floor(Math.random() * LOADING_TIPS.length));
    const interval = window.setInterval(() => {
      setLoadPct((prev) => {
        const next = Math.min(100, prev + Math.floor(4 + Math.random() * 9));
        if (next >= 100) {
          window.clearInterval(interval);
          window.setTimeout(() => onAdvanceScreen('login'), 260);
        }
        return next;
      });
    }, 95);
    return () => window.clearInterval(interval);
  }, [screen, onAdvanceScreen]);

  const handleGmailSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeGmail(gmailInput);
    if (!isValidGmail(normalized)) {
      setErrorMsg('Please enter a valid Google / Gmail ID (e.g. varisplayer@gmail.com)');
      return;
    }
    setErrorMsg('');
    soundEngine.playUiClick();
    const prof = signInWithGmail(normalized, nicknameInput);
    setSavedAccounts(getSavedAccounts());
    setReadyGateProfile(prof);
  };

  const handleSelectSaved = (acc: PlayerProfile) => {
    soundEngine.playUiClick();
    const prof = signInWithGmail(acc.gmail);
    setReadyGateProfile(prof);
  };

  const handleTapToBegin = () => {
    if (!readyGateProfile) return;
    soundEngine.playPickup();
    onAuthenticated(readyGateProfile);
  };

  useEffect(() => {
    if (screen !== 'login' || !readyGateProfile) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        soundEngine.playPickup();
        onAuthenticated(readyGateProfile);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [screen, readyGateProfile, onAuthenticated]);

  if (screen === 'intro') {
    return (
      <div
        onClick={() => {
          soundEngine.playUiClick();
          onAdvanceScreen('loading');
        }}
        className="fixed inset-0 z-50 flex flex-col items-center justify-end pb-16 bg-zinc-950 cursor-pointer overflow-hidden"
      >
        <div ref={introCanvasRef} className="absolute inset-0" />
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'linear-gradient(to top, rgba(9,9,11,0.92) 8%, rgba(9,9,11,0.2) 55%, rgba(9,9,11,0.45) 100%)',
          }}
        />
        <div className="relative z-10 flex flex-col items-center text-center px-6">
          <div className="text-xs font-bold tracking-[0.45em] text-amber-400 uppercase mb-2">
            BERMUDA AIRDROP INBOUND
          </div>
          <h1 className="text-4xl sm:text-6xl font-black italic tracking-wider text-white drop-shadow-[0_4px_16px_rgba(0,0,0,0.85)]">
            VARIS <span className="text-orange-500">FF</span> SIMULATOR
          </h1>
          <div className="mt-3 h-1 w-52 bg-gradient-to-r from-transparent via-orange-500 to-transparent" />
          <div className="mt-5 text-[11px] tracking-widest text-zinc-300 uppercase">
            Click anywhere to skip intro
          </div>
        </div>
      </div>
    );
  }

  if (screen === 'loading') {
    return (
      <div className="fixed inset-0 z-50 flex flex-col justify-between bg-zinc-950 overflow-hidden p-6 sm:p-10">
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(135deg, #09090b 0%, #1c120c 48%, #2a1408 75%, #09090b 100%)',
          }}
        />
        {/* Decorative diagonal tactical stripes */}
        <div
          className="absolute -right-24 -top-24 w-[520px] h-[520px] rotate-12 opacity-15 border-[18px] border-orange-500"
          aria-hidden="true"
        />

        <div className="relative z-10 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="px-2.5 py-1 bg-orange-500 text-zinc-950 font-black text-xs tracking-wider ff-skew">
              <span className="inline-block ff-unskew">OB-48 SIM</span>
            </span>
            <span className="text-xs font-semibold tracking-widest text-zinc-400 uppercase">
              Bermuda Tactical Engine
            </span>
          </div>
          <span className="text-xs text-zinc-500 font-mono">v4.8.1</span>
        </div>

        <div className="relative z-10 my-auto flex flex-col items-center text-center">
          <div className="text-xs font-bold tracking-[0.35em] text-orange-400 uppercase mb-2">
            INITIALIZING BATTLE ISLAND
          </div>
          <h2 className="text-4xl sm:text-6xl font-black italic tracking-tight text-white">
            VARIS <span className="text-amber-400">FF</span> SIMULATOR
          </h2>
          <p className="mt-3 max-w-lg text-sm text-zinc-300">{LOADING_TIPS[tipIndex]}</p>
        </div>

        <div className="relative z-10 w-full max-w-2xl mx-auto">
          <div className="flex items-center justify-between text-xs font-bold tracking-wider uppercase mb-2">
            <span className="text-zinc-300">Loading Weapons, Terrain &amp; Shaders...</span>
            <span className="text-amber-400 tabular-nums">{loadPct}%</span>
          </div>
          <div className="w-full h-3 bg-zinc-900 border border-zinc-700 overflow-hidden ff-skew">
            <div
              className="h-full bg-gradient-to-r from-orange-600 via-amber-400 to-yellow-300 transition-all duration-100"
              style={{ width: `${loadPct}%` }}
            />
          </div>
        </div>
      </div>
    );
  }

  // LOGIN / TAP TO BEGIN SCREEN
  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-between bg-zinc-950 overflow-y-auto p-5 sm:p-10">
      <div
        className="fixed inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at 75% 30%, rgba(249,115,22,0.22), transparent 55%), radial-gradient(circle at 20% 80%, rgba(14,165,233,0.16), transparent 55%)',
        }}
      />

      {/* Header */}
      <div className="relative z-10 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-orange-500 flex items-center justify-center font-black text-zinc-950 text-lg ff-skew">
            <span className="ff-unskew">V</span>
          </div>
          <div>
            <div className="text-lg font-black italic tracking-wide text-white leading-none">
              VARIS <span className="text-orange-500">FF</span> SIMULATOR
            </div>
            <div className="text-[11px] text-zinc-400 tracking-wider uppercase mt-0.5">
              Battle Royale &amp; Clash Squad 4v4
            </div>
          </div>
        </div>
        <div className="hidden sm:flex items-center gap-2 text-xs text-emerald-400 bg-zinc-900/90 border border-zinc-800 px-3 py-1.5 rounded">
          <ShieldCheck className="w-4 h-4" />
          <span>Gmail UID Persistence Active</span>
        </div>
      </div>

      {/* Center Card */}
      <div className="relative z-10 my-auto py-6 flex flex-col items-center justify-center">
        {readyGateProfile ? (
          <div className="w-full max-w-md bg-zinc-900/95 border border-orange-500/50 rounded-xl p-6 shadow-2xl text-center">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-semibold mb-4">
              <UserCheck className="w-4 h-4" />
              <span>Gmail Account Linked</span>
            </div>

            <h2 className="text-2xl font-black italic tracking-wide text-white">
              {readyGateProfile.nickname}
            </h2>
            <p className="text-xs text-zinc-400 mt-1">{readyGateProfile.gmail}</p>

            <div className="mt-4 grid grid-cols-3 gap-2 text-left bg-zinc-950/80 border border-zinc-800 rounded-lg p-3">
              <div>
                <div className="text-[10px] text-zinc-500 uppercase">Player UID</div>
                <div className="text-xs font-bold text-amber-400 tabular-nums">
                  {readyGateProfile.uid}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-zinc-500 uppercase">BR / CS Rank</div>
                <div
                  className="text-xs font-bold"
                  style={{ color: getRankInfo(readyGateProfile.rankPoints).color }}
                >
                  {getRankInfo(readyGateProfile.rankPoints).tier} /{' '}
                  {getRankInfo(readyGateProfile.csRankPoints ?? 1050).tier}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-zinc-500 uppercase">Diamonds</div>
                <div className="text-xs font-bold text-sky-400 tabular-nums">
                  {readyGateProfile.diamonds}
                </div>
              </div>
            </div>

            <button
              onClick={handleTapToBegin}
              className="mt-6 w-full py-3.5 bg-gradient-to-r from-orange-500 to-amber-400 hover:from-orange-400 hover:to-amber-300 text-zinc-950 font-black italic tracking-widest uppercase text-base rounded-lg flex items-center justify-center gap-2 cursor-pointer transition-transform active:scale-95 shadow-lg shadow-orange-500/25"
            >
              <span>TAP TO BEGIN</span>
              <ArrowRight className="w-5 h-5" />
            </button>

            <button
              onClick={() => {
                soundEngine.playUiClick();
                setReadyGateProfile(null);
              }}
              className="mt-3 text-xs text-zinc-400 hover:text-white underline cursor-pointer"
            >
              Use another Gmail ID
            </button>
          </div>
        ) : (
          <div className="w-full max-w-md bg-zinc-900/95 border border-zinc-800 rounded-xl p-6 shadow-2xl">
            <div className="flex items-center gap-2.5 mb-2">
              <div className="w-8 h-8 rounded-full bg-white flex items-center justify-center">
                <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.8-5.5 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.9 1.5l2.7-2.6C16.9 3.2 14.7 2.2 12 2.2 6.6 2.2 2.2 6.6 2.2 12S6.6 21.8 12 21.8c6.9 0 9.6-4.8 9.6-7.3 0-.5-.1-.9-.1-1.3H12z"
                  />
                </svg>
              </div>
              <div>
                <h2 className="text-lg font-black tracking-wide text-white uppercase">
                  Sign in with Google Account
                </h2>
                <p className="text-xs text-zinc-400">
                  Enter your Gmail ID so your Player UID, BR Rank &amp; CS Rank stay saved.
                </p>
              </div>
            </div>

            {savedAccounts.length > 0 && (
              <div className="mt-4 mb-4">
                <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-2">
                  Saved Gmail Accounts on Device
                </div>
                <div className="space-y-2 max-h-36 overflow-y-auto pr-1">
                  {savedAccounts.map((acc) => (
                    <button
                      key={acc.gmail}
                      onClick={() => handleSelectSaved(acc)}
                      className="w-full flex items-center justify-between p-2.5 rounded-lg bg-zinc-950/90 hover:bg-zinc-800 border border-zinc-800 hover:border-orange-500/60 text-left cursor-pointer transition-colors"
                    >
                      <div>
                        <div className="text-sm font-bold text-white">{acc.nickname}</div>
                        <div className="text-xs text-zinc-400">{acc.gmail}</div>
                      </div>
                      <div className="text-right">
                        <div className="text-[11px] font-mono text-amber-400">UID {acc.uid}</div>
                        <div className="text-[11px] text-zinc-400">Lv.{acc.level}</div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <form onSubmit={handleGmailSubmit} className="space-y-3 mt-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-300 mb-1">
                  Gmail ID (Required to save your UID)
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={gmailInput}
                    onChange={(e) => setGmailInput(e.target.value)}
                    placeholder="yourname@gmail.com"
                    className="w-full pl-9 pr-3 py-2.5 bg-zinc-950 border border-zinc-700 focus:border-orange-500 rounded-lg text-sm text-white outline-none"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-300 mb-1">
                  Survivor Nickname (Optional)
                </label>
                <input
                  type="text"
                  value={nicknameInput}
                  onChange={(e) => setNicknameInput(e.target.value)}
                  maxLength={16}
                  placeholder="e.g. VARIS_KING"
                  className="w-full px-3 py-2.5 bg-zinc-950 border border-zinc-700 focus:border-orange-500 rounded-lg text-sm text-white outline-none"
                />
              </div>

              {errorMsg && (
                <div className="text-xs text-red-400 bg-red-950/40 border border-red-800/60 rounded px-3 py-2">
                  {errorMsg}
                </div>
              )}

              <button
                type="submit"
                className="w-full py-3 bg-white hover:bg-zinc-100 text-zinc-950 font-bold text-sm rounded-lg flex items-center justify-center gap-2 cursor-pointer transition-colors shadow"
              >
                <LogIn className="w-4 h-4 text-orange-600" />
                <span>Sign in with Google / Gmail ID</span>
              </button>
            </form>
          </div>
        )}
      </div>

      {/* Footer notice */}
      <div className="relative z-10 flex items-center justify-between text-[11px] text-zinc-500">
        <span>Varis FF Simulator · OB-48 WebGL Edition</span>
        <span className="flex items-center gap-1 text-zinc-400">
          <Sparkles className="w-3.5 h-3.5 text-amber-400" />
          ID saved locally per Gmail address
        </span>
      </div>
    </div>
  );
};
