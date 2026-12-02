import * as THREE from 'three';
import {
  CHARACTERS,
  CharacterId,
  DamagePopup,
  GameMode,
  KillFeedItem,
  MatchHudState,
  MinimapBlip,
  WEAPONS,
  WeaponId,
  WeaponRuntimeState,
} from '../types/game';
import {
  applyRoomEnvironment,
  createConfiguredRenderer,
  detectSoftwareWebGL,
  groundHeightAt,
  PLAYABLE_RADIUS,
} from './worldMaterials';
import {
  BuildingCollider,
  CharacterRig,
  createCargoPlane,
  createCharacterModel,
  createGlooWallMesh,
  createIslandBuildings,
  createIslandEnvironment,
  createWeaponModel,
} from './models';
import { soundEngine } from '../audio/soundEngine';

interface BotEntity {
  id: number;
  name: string;
  team: 'enemy' | 'ally';
  rig: CharacterRig;
  pos: THREE.Vector3;
  yaw: number;
  hp: number;
  maxHp: number;
  vestLevel: number;
  alive: boolean;
  weaponId: WeaponId;
  fireCooldown: number;
  strafeDir: number;
  strafeTimer: number;
  targetPos: THREE.Vector3;
  respawnTimer: number;
  hitFlashTimer: number;
}

interface LootEntity {
  id: number;
  mesh: THREE.Group;
  pos: THREE.Vector3;
  kind: 'weapon' | 'medkit' | 'gloo' | 'vest' | 'helmet' | 'airdrop';
  weaponId?: WeaponId;
  level?: number;
  label: string;
  collected: boolean;
  falling?: boolean;
}

interface GlooWallEntity {
  mesh: THREE.Group;
  pos: THREE.Vector3;
  yaw: number;
  hp: number;
}

interface TracerEffect {
  line: THREE.Line;
  life: number;
}

interface ParticleBurst {
  points: THREE.Points;
  velocities: Float32Array;
  life: number;
}

export interface BattleEngineCallbacks {
  onHudUpdate: (hud: MatchHudState) => void;
  onDamagePopup: (popup: DamagePopup) => void;
  onMatchEnd: (summary: {
    booyah: boolean;
    placement: number;
    totalPlayers: number;
    kills: number;
    headshots: number;
    damage: number;
  }) => void;
  onPauseToggle: () => void;
}

const BOT_NAMES = [
  'RAISTAR_99', 'SHADOW_FF', 'COBRA_X', 'VIPER_IND', 'TOXIC_BOT', 'APEX_KING',
  'TITAN_PRO', 'BLAZE_OP', 'NOOB_SLAYER', 'GARUDA_77', 'SULTAN_FF', 'KILLER_YT',
  'VENOM_91', 'STORM_BR', 'DESERT_FOX', 'PHANTOM_X', 'RYUK_FF', 'ALFA_PRO',
  'ZORO_SAMA', 'ROOK_FF', 'KIRA_ACE', 'RONIN_88', 'GHOST_OP', 'FLASH_FF',
];

export class BattleEngine {
  private container: HTMLElement;
  private mode: GameMode;
  private charId: CharacterId;
  private nickname: string;
  private callbacks: BattleEngineCallbacks;

  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private envTex!: THREE.Texture;
  private isSoftwareGl = false;
  private alive = true;
  private paused = false;
  private frameId = 0;

  // World & Colliders
  private buildingColliders: BuildingCollider[] = [];
  private treeColliders: Array<{ x: number; z: number; r: number }> = [];
  private glooWalls: GlooWallEntity[] = [];
  private loots: LootEntity[] = [];
  private bots: BotEntity[] = [];
  private tracers: TracerEffect[] = [];
  private particles: ParticleBurst[] = [];

  // Plane & Safe Zone
  private planeGroup!: THREE.Group;
  private planeProps: THREE.Mesh[] = [];
  private planePos = new THREE.Vector3(-125, 68, -40);
  private planeDir = new THREE.Vector3(1, 0, 0.32).normalize();
  private zoneRingMesh!: THREE.Mesh;
  private zoneWallMesh!: THREE.Mesh;
  private zoneCenter = new THREE.Vector2(0, 0);
  private zoneRadius = 138;
  private nextZoneRadius = 92;
  private zoneTimer = 38;
  private zonePhase = 1;

  // Player state
  private playerRig!: CharacterRig;
  private playerPos = new THREE.Vector3(0, 2.5, 0);
  private playerVel = new THREE.Vector3();
  private playerYaw = 0;
  private playerPitch = 0.08;
  private isGrounded = true;
  private hp = 200;
  private maxHp = 200;
  private ep = 50;
  private vestLevel = 0;
  private vestDurability = 0;
  private helmetLevel = 0;
  private helmetDurability = 0;
  private medkits = 2;
  private glooWallsCount = 2;
  private kills = 0;
  private headshots = 0;
  private damageDealt = 0;
  private phase: MatchHudState['phase'] = 'plane';

  // Weapons
  private activeSlot: 1 | 2 | 3 = 1;
  private weapons: Record<1 | 2 | 3, WeaponRuntimeState | null> = {
    1: null,
    2: null,
    3: { id: 'pan', ammo: 1, reserve: 999 },
  };
  private fireCooldown = 0;
  private isReloading = false;
  private reloadTimer = 0;
  private isHealing = false;
  private healTimer = 0;
  private isScoped = false;
  private isCrouching = false;

  // Clash Squad round state
  private csRound = 1;
  private csPlayerScore = 0;
  private csEnemyScore = 0;
  private csCash = 900;
  private csBuyTimer = 10;

  // Input & Game feel
  private heldKeys = new Set<string>();
  private fireHeld = false;
  private touchMove = new THREE.Vector2(0, 0);
  private pointerLocked = false;
  private pointerLockFailed = false;
  private draggingLook = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private hitstopTimer = 0;
  private shakeIntensity = 0;
  private hitFlash = 0;
  private hitMarker: 'none' | 'body' | 'head' = 'none';
  private hitMarkerTimer = 0;
  private recoilKick = 0;
  private hudSyncTimer = 0;
  private killFeed: KillFeedItem[] = [];
  private nextId = 1;
  private matchEnded = false;

  // Reusable zero-GC math objects
  private readonly _v1 = new THREE.Vector3();
  private readonly _v2 = new THREE.Vector3();
  private readonly _v3 = new THREE.Vector3();
  private readonly _raycaster = new THREE.Raycaster();
  private readonly _clock = new THREE.Clock();
  private readonly _camTarget = new THREE.Vector3();
  private readonly _camDesired = new THREE.Vector3();
  private readonly _camCurrent = new THREE.Vector3();

  constructor(
    container: HTMLElement,
    mode: GameMode,
    charId: CharacterId,
    nickname: string,
    callbacks: BattleEngineCallbacks,
  ) {
    this.container = container;
    this.mode = mode;
    this.charId = charId;
    this.nickname = nickname;
    this.callbacks = callbacks;

    const charSpec = CHARACTERS[charId];
    this.maxHp = 200 + charSpec.maxHpBonus;
    this.hp = this.maxHp;

    this.initScene();
    this.setupMode();
    this.bindEvents();
    this.startLoop();
  }

  private initScene(): void {
    this.isSoftwareGl = detectSoftwareWebGL();
    this.renderer = createConfiguredRenderer(this.isSoftwareGl);
    this.renderer.setSize(this.container.clientWidth, this.container.clientHeight);
    this.container.innerHTML = '';
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x7cc4f5);
    this.scene.fog = new THREE.FogExp2(0x9bd2f5, 0.0042);

    this.envTex = applyRoomEnvironment(this.renderer, this.scene);

    this.camera = new THREE.PerspectiveCamera(
      62,
      this.container.clientWidth / this.container.clientHeight,
      0.15,
      520,
    );

    // Outdoor Daylight Lighting Rig
    const hemi = new THREE.HemisphereLight(0xbae6fd, 0x5c4d3c, 0.85);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff4dc, 2.1);
    sun.position.set(70, 110, 50);
    if (!this.isSoftwareGl) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048);
      const d = 110;
      sun.shadow.camera.left = -d;
      sun.shadow.camera.right = d;
      sun.shadow.camera.top = d;
      sun.shadow.camera.bottom = -d;
      sun.shadow.camera.near = 10;
      sun.shadow.camera.far = 260;
      sun.shadow.bias = -0.0005;
      sun.shadow.normalBias = 0.025;
    }
    this.scene.add(sun);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const { colliders } = createIslandBuildings(this.scene, maxAniso);
    this.buildingColliders = colliders;
    const { treeColliders } = createIslandEnvironment(this.scene, maxAniso, colliders);
    this.treeColliders = treeColliders;

    // Blue Safe Zone visual ring & cylindrical barrier
    const ringGeo = new THREE.RingGeometry(0.985, 1.0, 64);
    ringGeo.rotateX(-Math.PI / 2);
    this.zoneRingMesh = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide }),
    );
    this.zoneRingMesh.position.y = 0.5;
    this.scene.add(this.zoneRingMesh);

    const wallGeo = new THREE.CylinderGeometry(1, 1, 80, 48, 1, true);
    this.zoneWallMesh = new THREE.Mesh(
      wallGeo,
      new THREE.MeshBasicMaterial({
        color: 0x0284c7,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.zoneWallMesh.position.y = 35;
    this.scene.add(this.zoneWallMesh);

    // Cargo Plane
    const plane = createCargoPlane();
    this.planeGroup = plane.group;
    this.planeProps = plane.propellers;
    this.scene.add(this.planeGroup);

    // Player Rig
    this.playerRig = createCharacterModel(this.charId, 'pan', false);
    this.scene.add(this.playerRig.root);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
  }

  private setupMode(): void {
    if (this.mode === 'battle_royale') {
      this.phase = 'plane';
      this.planePos.set(-120, 68, -32);
      this.planeDir.set(1, 0, 0.25).normalize();
      this.playerPos.copy(this.planePos);
      this.playerRig.root.visible = false;
      this.planeGroup.visible = true;

      this.weapons = {
        1: null,
        2: { id: 'mp40', ammo: 18, reserve: 40 },
        3: { id: 'pan', ammo: 1, reserve: 999 },
      };
      this.equipSlot(2);
      this.medkits = 2;
      this.glooWallsCount = 2;

      this.zoneCenter.set((Math.random() - 0.5) * 30, (Math.random() - 0.5) * 30);
      this.zoneRadius = 138;
      this.nextZoneRadius = 90;
      this.zoneTimer = 35;
      this.zonePhase = 1;

      this.spawnIslandLoot();
      this.spawnBots(23, 'enemy', false);
    } else if (this.mode === 'clash_squad') {
      this.planeGroup.visible = false;
      this.zoneCenter.set(0, -4);
      this.zoneRadius = 56;
      this.nextZoneRadius = 32;
      this.csRound = 1;
      this.csPlayerScore = 0;
      this.csEnemyScore = 0;
      this.csCash = 900;
      this.startClashRound();
    } else {
      // Training Grounds
      this.planeGroup.visible = false;
      this.phase = 'combat';
      this.zoneRadius = 140;
      this.nextZoneRadius = 140;
      this.playerPos.set(0, groundHeightAt(0, 18), 18);
      this.playerRig.root.visible = true;
      this.weapons = {
        1: { id: 'ak47', ammo: 30, reserve: 999 },
        2: { id: 'm1887', ammo: 2, reserve: 999 },
        3: { id: 'pan', ammo: 1, reserve: 999 },
      };
      this.equipSlot(1);
      this.vestLevel = 2;
      this.vestDurability = 100;
      this.helmetLevel = 2;
      this.helmetDurability = 100;
      this.medkits = 5;
      this.glooWallsCount = 5;
      this.syncPlayerArmorVisuals();
      this.spawnIslandLoot();
      this.spawnBots(8, 'enemy', true);
    }

    this._camCurrent.copy(this.playerPos).add(new THREE.Vector3(0, 3, 6));
    this.emitHud();
  }

  private startClashRound(): void {
    this.clearDynamicEntities();
    this.phase = 'buy_phase';
    this.csBuyTimer = 10;
    this.hp = this.maxHp;
    this.isReloading = false;
    this.isHealing = false;
    this.zoneCenter.set(0, -4);
    this.zoneRadius = 56;
    this.nextZoneRadius = 26;
    this.zoneTimer = 35;

    this.playerPos.set(0, groundHeightAt(0, 32), 32);
    this.playerYaw = 0;
    this.playerRig.root.visible = true;

    if (!this.weapons[1] && !this.weapons[2]) {
      this.weapons[2] = { id: 'mp40', ammo: 28, reserve: 140 };
      this.equipSlot(2);
    } else {
      // Refill mags each round
      ([1, 2] as const).forEach((s) => {
        const w = this.weapons[s];
        if (w) {
          w.ammo = WEAPONS[w.id].magSize;
          w.reserve = Math.max(w.reserve, WEAPONS[w.id].magSize * 4);
        }
      });
    }

    this.spawnBots(3, 'ally', false);
    this.spawnBots(4, 'enemy', false);
  }

  private clearDynamicEntities(): void {
    this.bots.forEach((b) => this.scene.remove(b.rig.root));
    this.bots = [];
    this.glooWalls.forEach((g) => this.scene.remove(g.mesh));
    this.glooWalls = [];
  }

  private spawnIslandLoot(): void {
    const lootTypes: Array<{ kind: LootEntity['kind']; weaponId?: WeaponId; level?: number; label: string; color: number }> = [
      { kind: 'weapon', weaponId: 'ak47', label: 'AK47 Dragon', color: 0xf97316 },
      { kind: 'weapon', weaponId: 'scar', label: 'SCAR Titan', color: 0xfacc15 },
      { kind: 'weapon', weaponId: 'mp40', label: 'MP40 Cobra', color: 0xef4444 },
      { kind: 'weapon', weaponId: 'm1887', label: 'M1887 One-Tap', color: 0x0ea5e9 },
      { kind: 'weapon', weaponId: 'awm', label: 'AWM Apex', color: 0x22c55e },
      { kind: 'medkit', label: 'Medkit', color: 0x10b981 },
      { kind: 'gloo', label: 'Gloo Wall ×2', color: 0x38bdf8 },
      { kind: 'vest', level: 2, label: 'Armor Vest Lv.2', color: 0x64748b },
      { kind: 'helmet', level: 2, label: 'Helmet Lv.2', color: 0x94a3b8 },
      { kind: 'vest', level: 3, label: 'Armor Vest Lv.3', color: 0xf59e0b },
    ];

    for (let i = 0; i < 42; i++) {
      const a = (i * 2.41) % (Math.PI * 2);
      const r = 10 + ((i * 29) % 102);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (this.isInsideBuilding(x, z, 1.2)) continue;

      const spec = lootTypes[i % lootTypes.length];
      const g = new THREE.Group();
      const base = new THREE.Mesh(
        new THREE.BoxGeometry(0.62, 0.36, 0.45),
        new THREE.MeshStandardMaterial({
          color: spec.color,
          emissive: spec.color,
          emissiveIntensity: 0.35,
          roughness: 0.35,
          metalness: 0.5,
        }),
      );
      base.position.y = 0.25;
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.45, 0.56, 18),
        new THREE.MeshBasicMaterial({ color: spec.color, side: THREE.DoubleSide }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.04;
      g.add(base, ring);

      const y = groundHeightAt(x, z);
      g.position.set(x, y, z);
      this.scene.add(g);

      this.loots.push({
        id: this.nextId++,
        mesh: g,
        pos: new THREE.Vector3(x, y, z),
        kind: spec.kind,
        weaponId: spec.weaponId,
        level: spec.level,
        label: spec.label,
        collected: false,
      });
    }
  }

  private spawnAirdrop(): void {
    const x = this.zoneCenter.x + (Math.random() - 0.5) * this.zoneRadius * 0.6;
    const z = this.zoneCenter.y + (Math.random() - 0.5) * this.zoneRadius * 0.6;
    const g = new THREE.Group();
    const crate = new THREE.Mesh(
      new THREE.BoxGeometry(1.3, 1.2, 1.3),
      new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.4, metalness: 0.5 }),
    );
    crate.position.y = 0.6;
    const beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.35, 18, 10),
      new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.35,
        depthWrite: false,
      }),
    );
    beacon.position.y = 9;
    g.add(crate, beacon);
    g.position.set(x, 45, z);
    this.scene.add(g);

    this.loots.push({
      id: this.nextId++,
      mesh: g,
      pos: new THREE.Vector3(x, 45, z),
      kind: 'airdrop',
      weaponId: 'awm',
      label: 'Supply Airdrop (AWM + Lv.3 Armor)',
      collected: false,
      falling: true,
    });
  }

  private spawnBots(count: number, team: 'enemy' | 'ally', closeRange: boolean): void {
    const botWeapons: WeaponId[] = ['ak47', 'scar', 'mp40', 'm1887'];
    const charIds: CharacterId[] = ['blaze', 'swift', 'cyber', 'ronin'];

    for (let i = 0; i < count; i++) {
      let x = 0;
      let z = 0;
      if (this.mode === 'clash_squad') {
        x = (i - count / 2) * 7 + (Math.random() - 0.5) * 4;
        z = team === 'enemy' ? -32 : 30;
      } else if (closeRange) {
        const a = (i / count) * Math.PI * 2;
        const r = 18 + Math.random() * 25;
        x = Math.cos(a) * r;
        z = Math.sin(a) * r;
      } else {
        const a = Math.random() * Math.PI * 2;
        const r = 24 + Math.random() * 88;
        x = Math.cos(a) * r;
        z = Math.sin(a) * r;
      }

      const wId = botWeapons[i % botWeapons.length];
      const cId = charIds[i % charIds.length];
      const rig = createCharacterModel(cId, wId, team === 'enemy');
      const y = groundHeightAt(x, z);
      rig.root.position.set(x, y, z);
      this.scene.add(rig.root);

      const bot: BotEntity = {
        id: this.nextId++,
        name: team === 'ally' ? `ALLY_${i + 1}` : BOT_NAMES[i % BOT_NAMES.length],
        team,
        rig,
        pos: new THREE.Vector3(x, y, z),
        yaw: Math.random() * Math.PI * 2,
        hp: 150,
        maxHp: 150,
        vestLevel: this.mode === 'clash_squad' ? 1 : 0,
        alive: true,
        weaponId: wId,
        fireCooldown: 0.6 + Math.random() * 1.2,
        strafeDir: Math.random() > 0.5 ? 1 : -1,
        strafeTimer: 1.5,
        targetPos: new THREE.Vector3(x, y, z),
        respawnTimer: 0,
        hitFlashTimer: 0,
      };
      this.bots.push(bot);
    }
  }

  private isInsideBuilding(x: number, z: number, pad = 0.55): boolean {
    for (const b of this.buildingColliders) {
      if (x > b.minX - pad && x < b.maxX + pad && z > b.minZ - pad && z < b.maxZ + pad) {
        return true;
      }
    }
    for (const t of this.treeColliders) {
      if (Math.hypot(x - t.x, z - t.z) < t.r + pad) return true;
    }
    for (const gw of this.glooWalls) {
      if (Math.hypot(x - gw.pos.x, z - gw.pos.z) < 1.8) return true;
    }
    return false;
  }

  // Public actions callable from React HUD
  public setPaused(p: boolean): void {
    this.paused = p;
    try {
      if (p && document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
    } catch {
      // ignore pointer lock exit errors in restricted iframes
    }
  }

  public requestLock(): void {
    if (
      this.pointerLockFailed ||
      this.phase === 'buy_phase' ||
      this.phase === 'victory' ||
      this.phase === 'defeat'
    ) {
      return;
    }
    const el = this.renderer.domElement as HTMLCanvasElement & {
      requestPointerLock?: () => Promise<void> | void;
    };
    if (typeof el.requestPointerLock !== 'function') {
      this.pointerLockFailed = true;
      return;
    }
    try {
      const res = el.requestPointerLock();
      if (res && typeof (res as Promise<void>).catch === 'function') {
        (res as Promise<void>).catch(() => {
          this.pointerLockFailed = true;
          this.pointerLocked = false;
        });
      }
    } catch {
      this.pointerLockFailed = true;
      this.pointerLocked = false;
    }
  }

  public jumpFromPlane(): void {
    if (this.mode !== 'battle_royale' || this.phase !== 'plane') return;
    this.phase = 'skydive';
    this.playerPos.copy(this.planePos);
    this.playerVel.set(0, -8, 0);
    this.playerRig.root.visible = true;
    this.playerRig.parachuteGroup.visible = false;
    soundEngine.playPickup();
  }

  public deployGlooWall(): void {
    if (this.phase !== 'combat' || this.glooWallsCount <= 0) return;
    this.glooWallsCount -= 1;
    const dist = 3.2;
    const x = this.playerPos.x - Math.sin(this.playerYaw) * dist;
    const z = this.playerPos.z - Math.cos(this.playerYaw) * dist;
    const y = groundHeightAt(x, z);

    const mesh = createGlooWallMesh();
    mesh.position.set(x, y, z);
    mesh.rotation.y = this.playerYaw;
    this.scene.add(mesh);

    this.glooWalls.push({
      mesh,
      pos: new THREE.Vector3(x, y, z),
      yaw: this.playerYaw,
      hp: 360,
    });
    soundEngine.playGlooDeploy();
  }

  public useMedkit(): void {
    if (this.phase !== 'combat' || this.medkits <= 0 || this.hp >= this.maxHp || this.isHealing) return;
    this.isHealing = true;
    this.healTimer = 0;
    this.isReloading = false;
  }

  public reloadWeapon(): void {
    const slot = this.activeSlot;
    const w = this.weapons[slot];
    if (!w || w.id === 'pan' || this.isReloading) return;
    const spec = WEAPONS[w.id];
    if (w.ammo >= spec.magSize || w.reserve <= 0) return;
    this.isReloading = true;
    this.reloadTimer = 0;
    this.isHealing = false;
    soundEngine.playReload();
  }

  public equipSlot(slot: 1 | 2 | 3): void {
    if (!this.weapons[slot]) return;
    this.activeSlot = slot;
    this.isReloading = false;
    this.isScoped = false;
    const wId = this.weapons[slot]!.id;
    this.playerRig.weaponMount.clear();
    this.playerRig.weaponMount.add(createWeaponModel(wId));
    soundEngine.playUiClick();
  }

  public toggleScope(): void {
    if (this.phase !== 'combat') return;
    const active = this.weapons[this.activeSlot];
    if (!active || active.id === 'pan') return;
    this.isScoped = !this.isScoped;
    soundEngine.playUiClick();
  }

  public toggleCrouch(): void {
    this.isCrouching = !this.isCrouching;
  }

  public setTouchMove(nx: number, ny: number): void {
    this.touchMove.set(nx, ny);
  }

  public setTouchFire(firing: boolean): void {
    this.fireHeld = firing;
  }

  public buyClashItem(item: WeaponId | 'vest' | 'gloo' | 'medkit' | 'ready'): void {
    if (this.mode !== 'clash_squad' || this.phase !== 'buy_phase') return;
    if (item === 'ready') {
      this.phase = 'combat';
      return;
    }
    const costs: Record<string, number> = {
      mp40: 400,
      m1887: 600,
      ak47: 800,
      scar: 850,
      awm: 1300,
      vest: 350,
      gloo: 250,
      medkit: 200,
    };
    const cost = costs[item] ?? 0;
    if (this.csCash < cost) return;
    this.csCash -= cost;
    soundEngine.playPickup();

    if (item === 'vest') {
      this.vestLevel = 2;
      this.vestDurability = 100;
      this.helmetLevel = 2;
      this.helmetDurability = 100;
      this.syncPlayerArmorVisuals();
    } else if (item === 'gloo') {
      this.glooWallsCount += 2;
    } else if (item === 'medkit') {
      this.medkits += 2;
    } else {
      const spec = WEAPONS[item];
      this.weapons[spec.slot] = {
        id: item,
        ammo: spec.magSize,
        reserve: spec.magSize * 4,
      };
      this.equipSlot(spec.slot);
    }
  }

  private syncPlayerArmorVisuals(): void {
    this.playerRig.vestMesh.visible = this.vestLevel > 0;
    this.playerRig.helmetMesh.visible = this.helmetLevel > 0;
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.code === 'Escape') {
      this.callbacks.onPauseToggle();
      return;
    }
    if (this.paused) return;
    this.heldKeys.add(e.code);

    if (e.code === 'Digit1') this.equipSlot(1);
    if (e.code === 'Digit2') this.equipSlot(2);
    if (e.code === 'Digit3') this.equipSlot(3);
    if (e.code === 'KeyR') this.reloadWeapon();
    if (e.code === 'KeyQ' || e.code === 'KeyG') this.deployGlooWall();
    if (e.code === 'KeyH') this.useMedkit();
    if (e.code === 'KeyC') this.toggleCrouch();
    if (e.code === 'KeyE' || e.code === 'KeyF') {
      if (this.phase === 'plane') this.jumpFromPlane();
      else this.tryPickupNearbyLoot();
    }
    if (e.code === 'Space') {
      if (this.phase === 'plane') {
        this.jumpFromPlane();
      } else if (this.phase === 'skydive') {
        this.playerRig.parachuteGroup.visible = true;
      } else if (this.phase === 'combat' && this.isGrounded) {
        this.playerVel.y = 7.8;
        this.isGrounded = false;
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.heldKeys.delete(e.code);
  };

  private onWindowBlur = () => {
    this.heldKeys.clear();
    this.fireHeld = false;
    this.draggingLook = false;
  };

  private onMouseDown = (e: MouseEvent) => {
    if (this.paused || this.phase === 'buy_phase' || this.phase === 'victory' || this.phase === 'defeat') return;
    if (e.button === 0) {
      if (!this.pointerLocked) {
        this.requestLock();
        this.draggingLook = true;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
      }
      this.fireHeld = true;
    } else if (e.button === 2) {
      this.toggleScope();
    }
  };

  private onMouseUp = (e: MouseEvent) => {
    if (e.button === 0) {
      this.fireHeld = false;
      this.draggingLook = false;
    }
  };

  private onMouseMove = (e: MouseEvent) => {
    if (this.paused) return;
    if (this.pointerLocked) {
      const sens = this.isScoped ? 0.0012 : 0.0022;
      this.playerYaw -= e.movementX * sens;
      this.playerPitch = THREE.MathUtils.clamp(this.playerPitch - e.movementY * sens, -0.55, 0.72);
    } else if (this.draggingLook) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      const sens = this.isScoped ? 0.0024 : 0.0042;
      this.playerYaw -= dx * sens;
      this.playerPitch = THREE.MathUtils.clamp(this.playerPitch - dy * sens, -0.55, 0.72);
    }
  };

  private onContextMenu = (e: MouseEvent) => e.preventDefault();

  private onPointerLockChange = () => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
  };

  private onPointerLockError = () => {
    this.pointerLockFailed = true;
    this.pointerLocked = false;
  };

  private onResize = () => {
    if (!this.container) return;
    this.camera.aspect = this.container.clientWidth / this.container.clientHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(this.container.clientWidth, this.container.clientHeight);
  };

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    window.addEventListener('resize', this.onResize);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    document.addEventListener('pointerlockerror', this.onPointerLockError);
    dom.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('mousemove', this.onMouseMove);
    dom.addEventListener('contextmenu', this.onContextMenu);
  }

  private startLoop(): void {
    const afterDraw = (cb: () => void) => {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      if (!gl || gl.isContextLost?.() || typeof gl.fenceSync !== 'function') {
        this.frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (!sync) {
        this.frameId = window.setTimeout(cb, 80);
        return;
      }
      gl.flush();
      const poll = () => {
        if (!this.alive || gl.isContextLost?.()) return;
        const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (!this.alive) return;
      const rawDt = this._clock.getDelta();
      const dt = Math.min(rawDt, 0.05);

      if (!this.paused && !this.matchEnded) {
        if (this.hitstopTimer > 0) {
          this.hitstopTimer -= dt;
        } else {
          this.stepSimulation(dt);
        }
      }

      this.renderer.render(this.scene, this.camera);
      if (this.isSoftwareGl) afterDraw(tick);
      else this.frameId = requestAnimationFrame(tick);
    };

    tick();
  }

  private stepSimulation(dt: number): void {
    // 1. Decay visual juice timers
    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 2.8);
    this.hitFlash = Math.max(0, this.hitFlash - dt * 2.2);
    this.recoilKick = Math.max(0, this.recoilKick - dt * 6.5);
    if (this.hitMarkerTimer > 0) {
      this.hitMarkerTimer -= dt;
      if (this.hitMarkerTimer <= 0) this.hitMarker = 'none';
    }

    // 2. Buy phase timer (Clash Squad)
    if (this.phase === 'buy_phase') {
      this.csBuyTimer -= dt;
      if (this.csBuyTimer <= 0) {
        this.phase = 'combat';
      }
    }

    // 3. Plane phase
    if (this.phase === 'plane') {
      this.planePos.addScaledVector(this.planeDir, 28 * dt);
      this.planeGroup.position.copy(this.planePos);
      this.planeGroup.rotation.y = Math.atan2(this.planeDir.x, this.planeDir.z);
      this.planeProps.forEach((p) => {
        p.rotation.z += dt * 32;
      });
      this.playerPos.copy(this.planePos);
      if (this.planePos.x > 115) {
        this.jumpFromPlane();
      }
      this.updateCamera(dt);
      this.hudSyncTimer += dt;
      if (this.hudSyncTimer >= 0.06) {
        this.hudSyncTimer = 0;
        this.emitHud();
      }
      return;
    }

    // 4. Skydive / Parachute phase
    if (this.phase === 'skydive') {
      const moveX = (this.heldKeys.has('KeyD') ? 1 : 0) - (this.heldKeys.has('KeyA') ? 1 : 0) + this.touchMove.x;
      const moveZ = (this.heldKeys.has('KeyS') ? 1 : 0) - (this.heldKeys.has('KeyW') ? 1 : 0) + this.touchMove.y;

      const sinY = Math.sin(this.playerYaw);
      const cosY = Math.cos(this.playerYaw);
      const fwdX = -sinY;
      const fwdZ = -cosY;
      const rightX = cosY;
      const rightZ = -sinY;

      const chuteOpen = this.playerPos.y < 32 || this.playerRig.parachuteGroup.visible;
      if (chuteOpen) {
        this.playerRig.parachuteGroup.visible = true;
      }

      const fallSpeed = chuteOpen ? 7.5 : 22;
      const glideSpeed = chuteOpen ? 12 : 16;

      this.playerPos.x += (fwdX * -moveZ + rightX * moveX) * glideSpeed * dt;
      this.playerPos.z += (fwdZ * -moveZ + rightZ * moveX) * glideSpeed * dt;
      this.playerPos.y -= fallSpeed * dt;

      const gy = groundHeightAt(this.playerPos.x, this.playerPos.z);
      if (this.playerPos.y <= gy) {
        this.playerPos.y = gy;
        this.playerRig.parachuteGroup.visible = false;
        this.phase = 'combat';
        this.isGrounded = true;
        soundEngine.playPickup();
      }

      this.playerRig.root.position.copy(this.playerPos);
      this.playerRig.root.rotation.y = this.playerYaw + Math.PI;
    }

    // 5. Combat Movement
    if (this.phase === 'combat') {
      this.updatePlayerMovement(dt);
      this.updatePlayerCombat(dt);
    }

    // 6. Safe Zone Shrink & Damage
    this.updateZone(dt);

    // 7. Loot animations & auto-pickup medkits/ammo
    this.updateLoots(dt);

    // 8. Bots AI
    this.updateBots(dt);

    // 9. Tracers & Particles
    this.updateEffects(dt);

    // 10. Camera & HUD sync
    this.updateCamera(dt);
    this.hudSyncTimer += dt;
    if (this.hudSyncTimer >= 0.06) {
      this.hudSyncTimer = 0;
      this.emitHud();
    }
  }

  private updatePlayerMovement(dt: number): void {
    const charSpec = CHARACTERS[this.charId];
    const activeW = this.weapons[this.activeSlot];
    const wMoveMult = activeW ? WEAPONS[activeW.id].moveSpeedMult : 1;

    const moveRight = (this.heldKeys.has('KeyD') ? 1 : 0) - (this.heldKeys.has('KeyA') ? 1 : 0) + this.touchMove.x;
    const moveFwd = (this.heldKeys.has('KeyW') ? 1 : 0) - (this.heldKeys.has('KeyS') ? 1 : 0) - this.touchMove.y;

    const inputLen = Math.hypot(moveRight, moveFwd);
    const sprinting = this.heldKeys.has('ShiftLeft') && inputLen > 0.1 && !this.isScoped && !this.isCrouching;
    const baseSpeed = this.isCrouching ? 4.4 : this.isScoped ? 4.8 : sprinting ? 10.4 : 7.6;
    const speed = baseSpeed * (1 + charSpec.speedBonus) * wMoveMult;

    if (inputLen > 0.05) {
      const nx = moveRight / Math.max(1, inputLen);
      const nz = moveFwd / Math.max(1, inputLen);
      const sinY = Math.sin(this.playerYaw);
      const cosY = Math.cos(this.playerYaw);

      const dx = (-sinY * nz + cosY * nx) * speed * dt;
      const dz = (-cosY * nz - sinY * nx) * speed * dt;

      if (!this.isInsideBuilding(this.playerPos.x + dx, this.playerPos.z)) {
        this.playerPos.x += dx;
      }
      if (!this.isInsideBuilding(this.playerPos.x, this.playerPos.z + dz)) {
        this.playerPos.z += dz;
      }

      if (this.isHealing && sprinting) {
        this.isHealing = false;
      }
    }

    // Clamp to island playable radius
    const distCenter = Math.hypot(this.playerPos.x, this.playerPos.z);
    if (distCenter > PLAYABLE_RADIUS) {
      const s = PLAYABLE_RADIUS / distCenter;
      this.playerPos.x *= s;
      this.playerPos.z *= s;
    }

    // Gravity & Jump
    this.playerVel.y -= 21 * dt;
    this.playerPos.y += this.playerVel.y * dt;
    const gy = groundHeightAt(this.playerPos.x, this.playerPos.z);
    if (this.playerPos.y <= gy) {
      this.playerPos.y = gy;
      this.playerVel.y = 0;
      this.isGrounded = true;
    }

    // Character rig animation
    this.playerRig.root.position.copy(this.playerPos);
    this.playerRig.root.rotation.y = this.playerYaw + Math.PI;
    const crouchY = this.isCrouching ? -0.35 : 0;
    this.playerRig.bodyPivot.position.y = THREE.MathUtils.damp(
      this.playerRig.bodyPivot.position.y,
      crouchY,
      12,
      dt,
    );

    const stride = inputLen > 0.1 ? Math.sin(this._clock.elapsedTime * (sprinting ? 14 : 9)) * 0.65 : 0;
    this.playerRig.leftLeg.rotation.x = THREE.MathUtils.damp(this.playerRig.leftLeg.rotation.x, stride, 14, dt);
    this.playerRig.rightLeg.rotation.x = THREE.MathUtils.damp(this.playerRig.rightLeg.rotation.x, -stride, 14, dt);
    this.playerRig.rightArm.rotation.x = -0.75 + this.playerPitch * 0.65 + this.recoilKick;
    this.playerRig.leftArm.rotation.x = -0.35 + stride * 0.35;
  }

  private updatePlayerCombat(dt: number): void {
    // Reload timer
    if (this.isReloading) {
      const w = this.weapons[this.activeSlot];
      if (!w) {
        this.isReloading = false;
      } else {
        const spec = WEAPONS[w.id];
        this.reloadTimer += dt;
        if (this.reloadTimer >= spec.reloadTime) {
          const needed = spec.magSize - w.ammo;
          const load = Math.min(needed, w.reserve);
          w.ammo += load;
          w.reserve -= load;
          this.isReloading = false;
        }
      }
    }

    // Healing timer
    if (this.isHealing) {
      this.healTimer += dt;
      if (this.healTimer >= 2.2) {
        this.isHealing = false;
        this.medkits = Math.max(0, this.medkits - 1);
        this.hp = Math.min(this.maxHp, this.hp + 80);
        soundEngine.playHeal();
      }
    }

    // Passive EP -> HP conversion
    if (this.ep > 0 && this.hp < this.maxHp) {
      const conv = Math.min(this.ep, dt * 2.5, this.maxHp - this.hp);
      this.ep -= conv;
      this.hp += conv;
    }

    // Firing
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    if (this.fireHeld && this.fireCooldown <= 0 && !this.isReloading) {
      const w = this.weapons[this.activeSlot];
      if (!w) return;
      const spec = WEAPONS[w.id];

      if (w.id !== 'pan' && w.ammo <= 0) {
        this.reloadWeapon();
        return;
      }

      this.isHealing = false;
      this.fireCooldown = 1 / spec.fireRate;
      if (w.id !== 'pan') {
        w.ammo -= 1;
      }

      this.recoilKick = Math.min(0.45, this.recoilKick + (w.id === 'm1887' || w.id === 'awm' ? 0.3 : 0.1));
      this.shakeIntensity = Math.min(0.28, this.shakeIntensity + (w.id === 'awm' ? 0.16 : 0.04));
      soundEngine.playGunshot(w.id, 1);

      const spread = this.isScoped ? spec.adsSpread : spec.spread;
      const charSpec = CHARACTERS[this.charId];

      // Gather raycastable targets
      const targets: THREE.Object3D[] = [];
      for (const b of this.bots) {
        if (b.alive && b.team === 'enemy') {
          targets.push(b.rig.hitTargetHead, b.rig.hitTargetBody);
        }
      }
      for (const gw of this.glooWalls) {
        targets.push(gw.mesh);
      }

      for (let p = 0; p < spec.pellets; p++) {
        const sx = (Math.random() - 0.5) * spread * 2;
        const sy = (Math.random() - 0.5) * spread * 2;
        this._raycaster.setFromCamera(new THREE.Vector2(sx, sy), this.camera);
        this._raycaster.far = spec.range;

        const hits = this._raycaster.intersectObjects(targets, true);
        const startPos = this.playerPos.clone().add(new THREE.Vector3(0, 1.38, 0));
        let endPos = this._raycaster.ray.origin
          .clone()
          .addScaledVector(this._raycaster.ray.direction, Math.min(spec.range, 60));

        if (hits.length > 0) {
          const hit = hits[0];
          endPos = hit.point.clone();

          // Check gloo wall
          const gwIdx = this.glooWalls.findIndex((g) => g.mesh === hit.object || g.mesh.children.includes(hit.object));
          if (gwIdx >= 0) {
            this.glooWalls[gwIdx].hp -= spec.damage;
            this.spawnParticles(hit.point, 0x38bdf8, 8);
            if (this.glooWalls[gwIdx].hp <= 0) {
              this.scene.remove(this.glooWalls[gwIdx].mesh);
              this.glooWalls.splice(gwIdx, 1);
            }
          } else {
            // Check bot hit
            const isHead = hit.object.userData.hitZone === 'head';
            const bot = this.bots.find(
              (b) => b.rig.hitTargetHead === hit.object || b.rig.hitTargetBody === hit.object,
            );
            if (bot && bot.alive) {
              let dmg = spec.damage;
              if (isHead) {
                dmg = Math.round(dmg * spec.headshotMult * (1 + charSpec.headshotBonus));
              } else if (bot.vestLevel > 0) {
                dmg = Math.round(dmg * (1 - bot.vestLevel * 0.14));
              }

              bot.hp -= dmg;
              bot.hitFlashTimer = 0.12;
              this.damageDealt += dmg;
              this.hitMarker = isHead ? 'head' : 'body';
              this.hitMarkerTimer = 0.22;
              soundEngine.playHitmarker(isHead);

              if (isHead) {
                this.hitstopTimer = 0.032;
                this.shakeIntensity = Math.min(0.32, this.shakeIntensity + 0.12);
              }

              this.spawnParticles(hit.point, isHead ? 0xef4444 : 0xfacc15, isHead ? 14 : 7);

              // Project 3D hit point to screen percentage for Damage Popup
              const proj = hit.point.clone().project(this.camera);
              this.callbacks.onDamagePopup({
                id: this.nextId++,
                amount: dmg,
                headshot: isHead,
                x: ((proj.x + 1) / 2) * 100,
                y: ((-proj.y + 1) / 2) * 100,
                createdAt: performance.now(),
              });

              if (bot.hp <= 0) {
                this.handleBotEliminated(bot, this.nickname, spec.name, isHead, true);
              }
            }
          }
        }

        if (w.id !== 'pan') {
          this.spawnTracer(startPos, endPos, 0xfbbf24);
        }
      }
    }
  }

  private handleBotEliminated(
    bot: BotEntity,
    killerName: string,
    weaponName: string,
    headshot: boolean,
    playerIsKiller: boolean,
  ): void {
    bot.alive = false;
    bot.rig.root.visible = false;

    if (playerIsKiller) {
      this.kills += 1;
      if (headshot) this.headshots += 1;
      if (this.mode === 'clash_squad') this.csCash += 300;
    }

    // Drop loot box in BR mode
    if (this.mode === 'battle_royale') {
      const crate = new THREE.Group();
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(0.75, 0.5, 0.55),
        new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4, metalness: 0.5 }),
      );
      box.position.y = 0.25;
      crate.add(box);
      crate.position.copy(bot.pos);
      this.scene.add(crate);
      this.loots.push({
        id: this.nextId++,
        mesh: crate,
        pos: bot.pos.clone(),
        kind: 'medkit',
        label: `${bot.name}'s Loot Box (+Medkit & Gloo)`,
        collected: false,
      });
    }

    this.killFeed = [
      {
        id: this.nextId++,
        killer: killerName,
        victim: bot.name,
        weapon: weaponName,
        headshot,
        isPlayerKiller: playerIsKiller,
        isPlayerVictim: false,
        timestamp: Date.now(),
      },
      ...this.killFeed,
    ].slice(0, 5);

    if (this.mode === 'training') {
      bot.respawnTimer = 3.5;
      return;
    }

    if (this.mode === 'battle_royale') {
      const enemiesAlive = this.bots.filter((b) => b.alive && b.team === 'enemy').length;
      if (enemiesAlive === 0) {
        this.finishMatch(true, 1, 24);
      }
    } else if (this.mode === 'clash_squad') {
      const enemiesAlive = this.bots.filter((b) => b.alive && b.team === 'enemy').length;
      if (enemiesAlive === 0) {
        this.csPlayerScore += 1;
        this.csCash += 1100;
        if (this.csPlayerScore >= 3) {
          this.finishMatch(true, 1, 8);
        } else {
          this.csRound += 1;
          this.startClashRound();
        }
      }
    }
  }

  private updateZone(dt: number): void {
    if (this.mode === 'training') return;

    this.zoneTimer -= dt;
    if (this.zoneTimer <= 0 && this.zonePhase < 4) {
      this.zonePhase += 1;
      this.zoneTimer = 30;
      this.nextZoneRadius = Math.max(14, this.nextZoneRadius * 0.62);
    }

    if (this.zoneRadius > this.nextZoneRadius) {
      this.zoneRadius = Math.max(this.nextZoneRadius, this.zoneRadius - dt * 1.45);
    }

    this.zoneRingMesh.position.set(this.zoneCenter.x, 0.5, this.zoneCenter.y);
    this.zoneRingMesh.scale.setScalar(this.zoneRadius);
    this.zoneWallMesh.position.set(this.zoneCenter.x, 35, this.zoneCenter.y);
    this.zoneWallMesh.scale.set(this.zoneRadius, 1, this.zoneRadius);

    // Spawn periodic airdrop in BR
    if (this.mode === 'battle_royale' && Math.random() < dt * 0.04 && this.loots.filter((l) => l.kind === 'airdrop').length < 2) {
      this.spawnAirdrop();
    }

    // Blue zone damage tick
    if (this.phase === 'combat') {
      const dist = Math.hypot(this.playerPos.x - this.zoneCenter.x, this.playerPos.z - this.zoneCenter.y);
      if (dist > this.zoneRadius) {
        this.applyDamageToPlayer(dt * (3 + this.zonePhase * 2.5), false);
      }
    }
  }

  private updateLoots(dt: number): void {
    for (const l of this.loots) {
      if (l.collected) continue;
      if (l.falling) {
        const gy = groundHeightAt(l.pos.x, l.pos.z);
        l.pos.y = Math.max(gy, l.pos.y - dt * 6);
        l.mesh.position.copy(l.pos);
        if (l.pos.y <= gy) l.falling = false;
      } else {
        l.mesh.rotation.y += dt * 1.4;
      }

      // Auto-pickup medkit/gloo when walking directly over
      if (this.phase === 'combat' && l.pos.distanceTo(this.playerPos) < 1.8) {
        if (l.kind === 'medkit' || l.kind === 'gloo' || l.kind === 'vest' || l.kind === 'helmet') {
          this.collectLoot(l);
        }
      }
    }
  }

  private tryPickupNearbyLoot(): void {
    let best: LootEntity | null = null;
    let bestDist = 3.2;
    for (const l of this.loots) {
      if (l.collected) continue;
      const d = l.pos.distanceTo(this.playerPos);
      if (d < bestDist) {
        bestDist = d;
        best = l;
      }
    }
    if (best) this.collectLoot(best);
  }

  private collectLoot(l: LootEntity): void {
    l.collected = true;
    this.scene.remove(l.mesh);
    soundEngine.playPickup();

    if (l.kind === 'medkit') {
      this.medkits += 1;
    } else if (l.kind === 'gloo') {
      this.glooWallsCount += 2;
    } else if (l.kind === 'vest') {
      this.vestLevel = Math.max(this.vestLevel, l.level ?? 2);
      this.vestDurability = 100;
      this.syncPlayerArmorVisuals();
    } else if (l.kind === 'helmet') {
      this.helmetLevel = Math.max(this.helmetLevel, l.level ?? 2);
      this.helmetDurability = 100;
      this.syncPlayerArmorVisuals();
    } else if (l.kind === 'airdrop') {
      const spec = WEAPONS.awm;
      this.weapons[1] = { id: 'awm', ammo: spec.magSize, reserve: 25 };
      this.equipSlot(1);
      this.vestLevel = 3;
      this.vestDurability = 120;
      this.helmetLevel = 3;
      this.helmetDurability = 120;
      this.glooWallsCount += 3;
      this.medkits += 2;
      this.syncPlayerArmorVisuals();
    } else if (l.kind === 'weapon' && l.weaponId) {
      const spec = WEAPONS[l.weaponId];
      this.weapons[spec.slot] = {
        id: l.weaponId,
        ammo: spec.magSize,
        reserve: spec.magSize * 4,
      };
      this.equipSlot(spec.slot);
    }
  }

  private updateBots(dt: number): void {
    for (const bot of this.bots) {
      if (!bot.alive) {
        if (this.mode === 'training' && bot.respawnTimer > 0) {
          bot.respawnTimer -= dt;
          if (bot.respawnTimer <= 0) {
            bot.alive = true;
            bot.hp = bot.maxHp;
            bot.rig.root.visible = true;
          }
        }
        continue;
      }

      if (bot.hitFlashTimer > 0) {
        bot.hitFlashTimer -= dt;
      }

      if (this.phase === 'buy_phase') continue;

      // Zone pull for BR bots
      const distZone = Math.hypot(bot.pos.x - this.zoneCenter.x, bot.pos.z - this.zoneCenter.y);
      if (distZone > this.zoneRadius * 0.92) {
        bot.targetPos.set(this.zoneCenter.x, 0, this.zoneCenter.y);
      }

      // Find nearest target (player or opposing bot)
      let nearestTargetPos: THREE.Vector3 | null = null;
      let nearestDist = 52;
      let targetIsPlayer = false;
      let targetBot: BotEntity | null = null;

      if (bot.team === 'enemy' && this.phase === 'combat') {
        const dp = bot.pos.distanceTo(this.playerPos);
        if (dp < nearestDist) {
          nearestDist = dp;
          nearestTargetPos = this.playerPos;
          targetIsPlayer = true;
        }
      }

      for (const other of this.bots) {
        if (!other.alive || other.id === bot.id || other.team === bot.team) continue;
        const d = bot.pos.distanceTo(other.pos);
        if (d < nearestDist) {
          nearestDist = d;
          nearestTargetPos = other.pos;
          targetIsPlayer = false;
          targetBot = other;
        }
      }

      // Movement & Strafe
      bot.strafeTimer -= dt;
      if (bot.strafeTimer <= 0) {
        bot.strafeTimer = 1.4 + Math.random() * 1.5;
        bot.strafeDir *= -1;
      }

      let moveSpeed = 4.6;
      if (nearestTargetPos) {
        const dx = nearestTargetPos.x - bot.pos.x;
        const dz = nearestTargetPos.z - bot.pos.z;
        bot.yaw = Math.atan2(dx, dz);

        if (nearestDist > 16) {
          this._v1.set(dx, 0, dz).normalize();
        } else {
          // Strafe during gunfight
          this._v1.set(-dz * bot.strafeDir, 0, dx * bot.strafeDir).normalize();
          moveSpeed = 3.2;
        }
      } else {
        // Patrol toward zone center
        if (bot.pos.distanceTo(bot.targetPos) < 3) {
          const a = Math.random() * Math.PI * 2;
          const r = Math.random() * Math.min(75, this.zoneRadius * 0.7);
          bot.targetPos.set(this.zoneCenter.x + Math.cos(a) * r, 0, this.zoneCenter.y + Math.sin(a) * r);
        }
        this._v1.set(bot.targetPos.x - bot.pos.x, 0, bot.targetPos.z - bot.pos.z).normalize();
        bot.yaw = Math.atan2(this._v1.x, this._v1.z);
      }

      const nx = bot.pos.x + this._v1.x * moveSpeed * dt;
      const nz = bot.pos.z + this._v1.z * moveSpeed * dt;
      if (!this.isInsideBuilding(nx, bot.pos.z, 0.5)) bot.pos.x = nx;
      if (!this.isInsideBuilding(bot.pos.x, nz, 0.5)) bot.pos.z = nz;
      bot.pos.y = groundHeightAt(bot.pos.x, bot.pos.z);

      bot.rig.root.position.copy(bot.pos);
      bot.rig.root.rotation.y = bot.yaw;
      const swing = Math.sin(this._clock.elapsedTime * 8 + bot.id) * 0.48;
      bot.rig.leftLeg.rotation.x = swing;
      bot.rig.rightLeg.rotation.x = -swing;
      bot.rig.rightArm.rotation.x = -0.7;

      // Shooting with line-of-sight & gloo-wall check
      bot.fireCooldown -= dt;
      if (nearestTargetPos && nearestDist < 42 && bot.fireCooldown <= 0) {
        bot.fireCooldown = 0.75 + Math.random() * 0.75;
        const origin = this._v2.copy(bot.pos).add(new THREE.Vector3(0, 1.35, 0));
        const aimAt = this._v3.copy(nearestTargetPos).add(new THREE.Vector3(0, 1.2, 0));
        const dir = aimAt.clone().sub(origin).normalize();

        // Check if blocked by a Gloo Wall
        this._raycaster.set(origin, dir);
        this._raycaster.far = nearestDist;
        const gwMeshes = this.glooWalls.map((g) => g.mesh);
        const gwHits = gwMeshes.length > 0 ? this._raycaster.intersectObjects(gwMeshes, true) : [];

        if (gwHits.length > 0) {
          this.spawnTracer(origin, gwHits[0].point, 0xf87171);
          const idx = this.glooWalls.findIndex(
            (g) => g.mesh === gwHits[0].object || g.mesh.children.includes(gwHits[0].object),
          );
          if (idx >= 0) {
            this.glooWalls[idx].hp -= 28;
            if (this.glooWalls[idx].hp <= 0) {
              this.scene.remove(this.glooWalls[idx].mesh);
              this.glooWalls.splice(idx, 1);
            }
          }
        } else {
          const hitProb = Math.max(0.18, 0.55 - nearestDist / 85);
          this.spawnTracer(origin, aimAt, bot.team === 'enemy' ? 0xf87171 : 0x38bdf8);

          if (Math.random() < hitProb) {
            if (targetIsPlayer) {
              if (nearestDist < 50) {
                soundEngine.playGunshot(bot.weaponId, Math.max(0.1, 1 - nearestDist / 50));
              }
              const rawDmg = this.mode === 'training' ? 4 : 9 + Math.random() * 6;
              this.applyDamageToPlayer(rawDmg, true);
            } else if (targetBot && targetBot.alive) {
              targetBot.hp -= 24;
              if (targetBot.hp <= 0) {
                this.handleBotEliminated(
                  targetBot,
                  bot.name,
                  WEAPONS[bot.weaponId].name,
                  Math.random() < 0.25,
                  false,
                );
              }
            }
          }
        }
      }
    }
  }

  private applyDamageToPlayer(rawDmg: number, fromCombat: boolean): void {
    if (this.matchEnded) return;
    const charSpec = CHARACTERS[this.charId];
    let dmg = rawDmg * (1 - charSpec.damageReduction);
    if (fromCombat && this.vestLevel > 0) {
      dmg *= 1 - this.vestLevel * 0.14;
      this.vestDurability = Math.max(0, this.vestDurability - rawDmg * 0.45);
      if (this.vestDurability <= 0) {
        this.vestLevel = 0;
        this.syncPlayerArmorVisuals();
      }
    }
    this.hp = Math.max(0, this.hp - dmg);
    if (fromCombat) {
      this.hitFlash = Math.min(0.85, this.hitFlash + 0.45);
    }

    if (this.hp <= 0) {
      if (this.mode === 'training') {
        this.hp = this.maxHp;
        return;
      }
      if (this.mode === 'clash_squad') {
        this.csEnemyScore += 1;
        if (this.csEnemyScore >= 3) {
          this.finishMatch(false, 2, 8);
        } else {
          this.csRound += 1;
          this.startClashRound();
        }
        return;
      }
      const aliveRemaining = this.bots.filter((b) => b.alive && b.team === 'enemy').length + 1;
      this.finishMatch(false, aliveRemaining, 24);
    }
  }

  private finishMatch(booyah: boolean, placement: number, totalPlayers: number): void {
    if (this.matchEnded) return;
    this.matchEnded = true;
    this.phase = booyah ? 'victory' : 'defeat';
    try {
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
    } catch {
      // ignore
    }
    if (booyah) soundEngine.playBooyah();
    else soundEngine.playDefeat();
    this.emitHud();
    this.callbacks.onMatchEnd({
      booyah,
      placement,
      totalPlayers,
      kills: this.kills,
      headshots: this.headshots,
      damage: Math.round(this.damageDealt),
    });
  }

  private spawnTracer(start: THREE.Vector3, end: THREE.Vector3, colorHex: number): void {
    const geo = new THREE.BufferGeometry().setFromPoints([start, end]);
    const mat = new THREE.LineBasicMaterial({ color: colorHex, transparent: true, opacity: 0.9 });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);
    this.tracers.push({ line, life: 0.08 });
  }

  private spawnParticles(origin: THREE.Vector3, colorHex: number, count: number): void {
    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = origin.x;
      positions[i * 3 + 1] = origin.y;
      positions[i * 3 + 2] = origin.z;
      velocities[i * 3] = (Math.random() - 0.5) * 6;
      velocities[i * 3 + 1] = Math.random() * 4;
      velocities[i * 3 + 2] = (Math.random() - 0.5) * 6;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({ color: colorHex, size: 0.18, transparent: true, opacity: 1 });
    const points = new THREE.Points(geo, mat);
    this.scene.add(points);
    this.particles.push({ points, velocities, life: 0.35 });
  }

  private updateEffects(dt: number): void {
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      this.tracers[i].life -= dt;
      if (this.tracers[i].life <= 0) {
        this.scene.remove(this.tracers[i].line);
        this.tracers[i].line.geometry.dispose();
        (this.tracers[i].line.material as THREE.Material).dispose();
        this.tracers.splice(i, 1);
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      const posAttr = p.points.geometry.attributes.position as THREE.BufferAttribute;
      for (let j = 0; j < posAttr.count; j++) {
        posAttr.setXYZ(
          j,
          posAttr.getX(j) + p.velocities[j * 3] * dt,
          posAttr.getY(j) + p.velocities[j * 3 + 1] * dt,
          posAttr.getZ(j) + p.velocities[j * 3 + 2] * dt,
        );
      }
      posAttr.needsUpdate = true;
      (p.points.material as THREE.PointsMaterial).opacity = Math.max(0, p.life * 2.8);
      if (p.life <= 0) {
        this.scene.remove(p.points);
        p.points.geometry.dispose();
        (p.points.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
      }
    }
  }

  private updateCamera(dt: number): void {
    if (this.phase === 'plane') {
      this._camDesired.set(this.planePos.x - 16, this.planePos.y + 11, this.planePos.z + 18);
      this._camCurrent.lerp(this._camDesired, 1 - Math.exp(-4 * dt));
      this.camera.position.copy(this._camCurrent);
      this.camera.lookAt(this.planePos);
      return;
    }

    const active = this.weapons[this.activeSlot];
    const targetFov = this.isScoped && active ? WEAPONS[active.id].scopeZoom : 62;
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 14, dt);
    this.camera.updateProjectionMatrix();

    const distBack = this.phase === 'skydive' ? 6.8 : this.isScoped ? 1.4 : 3.9;
    const rightShoulder = this.isScoped ? 0.55 : 0.72;
    const heightOffset = this.isCrouching ? 1.18 : 1.58;

    const sinY = Math.sin(this.playerYaw);
    const cosY = Math.cos(this.playerYaw);

    this._camDesired.set(
      this.playerPos.x + sinY * distBack + cosY * rightShoulder,
      this.playerPos.y + heightOffset + Math.sin(this.playerPitch) * distBack * 0.75,
      this.playerPos.z + cosY * distBack - sinY * rightShoulder,
    );

    // Ensure camera stays above ground
    const camGround = groundHeightAt(this._camDesired.x, this._camDesired.z) + 0.45;
    if (this._camDesired.y < camGround) this._camDesired.y = camGround;

    this._camCurrent.x = THREE.MathUtils.damp(this._camCurrent.x, this._camDesired.x, 18, dt);
    this._camCurrent.y = THREE.MathUtils.damp(this._camCurrent.y, this._camDesired.y, 18, dt);
    this._camCurrent.z = THREE.MathUtils.damp(this._camCurrent.z, this._camDesired.z, 18, dt);

    // Camera shake
    const sx = (Math.random() - 0.5) * this.shakeIntensity;
    const sy = (Math.random() - 0.5) * this.shakeIntensity;

    this.camera.position.set(this._camCurrent.x + sx, this._camCurrent.y + sy, this._camCurrent.z);

    this._camTarget.set(
      this.playerPos.x - sinY * 18 + cosY * rightShoulder * 0.4,
      this.playerPos.y + heightOffset - Math.sin(this.playerPitch) * 18,
      this.playerPos.z - cosY * 18 - sinY * rightShoulder * 0.4,
    );
    this.camera.lookAt(this._camTarget);
  }

  private emitHud(): void {
    const enemiesAlive = this.bots.filter((b) => b.alive && b.team === 'enemy').length;
    const alliesAlive = this.bots.filter((b) => b.alive && b.team === 'ally').length + (this.hp > 0 ? 1 : 0);

    let nearbyLootLabel: string | null = null;
    if (this.phase === 'combat') {
      let bestDist = 3.2;
      for (const l of this.loots) {
        if (l.collected) continue;
        const d = l.pos.distanceTo(this.playerPos);
        if (d < bestDist) {
          bestDist = d;
          nearbyLootLabel = l.label;
        }
      }
    }

    const active = this.weapons[this.activeSlot];
    const activeSpec = active ? WEAPONS[active.id] : null;
    const reloadProgress =
      this.isReloading && activeSpec ? Math.min(1, this.reloadTimer / activeSpec.reloadTime) : 0;

    const blips: MinimapBlip[] = [];
    for (const b of this.bots) {
      if (!b.alive) continue;
      if (b.team === 'enemy' && b.pos.distanceTo(this.playerPos) < 55) {
        blips.push({ x: b.pos.x, z: b.pos.z, type: 'enemy' });
      }
    }
    for (const l of this.loots) {
      if (!l.collected && l.kind === 'airdrop') {
        blips.push({ x: l.pos.x, z: l.pos.z, type: 'airdrop' });
      }
    }

    const distZone = Math.hypot(this.playerPos.x - this.zoneCenter.x, this.playerPos.z - this.zoneCenter.y);

    this.callbacks.onHudUpdate({
      mode: this.mode,
      phase: this.phase,
      aliveCount: this.mode === 'clash_squad' ? enemiesAlive + alliesAlive : enemiesAlive + (this.hp > 0 ? 1 : 0),
      totalCount: this.mode === 'clash_squad' ? 8 : this.mode === 'training' ? 9 : 24,
      kills: this.kills,
      headshots: this.headshots,
      damageDealt: Math.round(this.damageDealt),
      hp: Math.ceil(this.hp),
      maxHp: this.maxHp,
      ep: Math.floor(this.ep),
      vestLevel: this.vestLevel,
      vestDurability: Math.ceil(this.vestDurability),
      helmetLevel: this.helmetLevel,
      helmetDurability: Math.ceil(this.helmetDurability),
      medkits: this.medkits,
      glooWalls: this.glooWallsCount,
      isHealing: this.isHealing,
      healProgress: this.isHealing ? Math.min(1, this.healTimer / 2.2) : 0,
      isReloading: this.isReloading,
      reloadProgress,
      isScoped: this.isScoped,
      isCrouching: this.isCrouching,
      isSprinting: this.heldKeys.has('ShiftLeft'),
      activeSlot: this.activeSlot,
      weapons: { ...this.weapons },
      zoneRadius: this.zoneRadius,
      nextZoneRadius: this.nextZoneRadius,
      zoneCenterX: this.zoneCenter.x,
      zoneCenterZ: this.zoneCenter.y,
      zoneTimer: Math.max(0, Math.ceil(this.zoneTimer)),
      zonePhase: this.zonePhase,
      outsideZone: distZone > this.zoneRadius && this.mode !== 'training',
      playerX: this.playerPos.x,
      playerZ: this.playerPos.z,
      playerYaw: this.playerYaw,
      altitude: Math.max(0, Math.round(this.playerPos.y - groundHeightAt(this.playerPos.x, this.playerPos.z))),
      nearbyLootLabel,
      pointerLocked: this.pointerLocked,
      hitFlash: this.hitFlash,
      hitMarker: this.hitMarker,
      crosshairSpread: this.recoilKick * 28 + (this.isScoped ? 2 : 8),
      minimapBlips: blips,
      killFeed: this.killFeed,
      csRound: this.csRound,
      csPlayerScore: this.csPlayerScore,
      csEnemyScore: this.csEnemyScore,
      csCash: this.csCash,
      csBuyTimer: Math.max(0, Math.ceil(this.csBuyTimer)),
      csFriendlyAlive: alliesAlive,
      csEnemyAlive: enemiesAlive,
      placement: 1,
    });
  }

  public dispose(): void {
    this.alive = false;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    try {
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
    } catch {
      // ignore
    }
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    window.removeEventListener('resize', this.onResize);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    document.removeEventListener('pointerlockerror', this.onPointerLockError);
    this.renderer.domElement.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    this.renderer.domElement.removeEventListener('contextmenu', this.onContextMenu);
    this.envTex.dispose();
    this.renderer.dispose();
  }
}
