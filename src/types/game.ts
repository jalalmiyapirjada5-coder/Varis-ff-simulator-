export type GameScreen = 'intro' | 'loading' | 'login' | 'lobby' | 'playing';

export type GameMode = 'battle_royale' | 'clash_squad' | 'training';

export type WeaponId = 'm1887' | 'mp40' | 'ak47' | 'scar' | 'awm' | 'pan';

export type CharacterId = 'blaze' | 'swift' | 'cyber' | 'ronin';

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  category: 'shotgun' | 'smg' | 'ar' | 'sniper' | 'melee';
  slot: 1 | 2 | 3;
  damage: number;
  headshotMult: number;
  fireRate: number; // shots per second
  magSize: number;
  reloadTime: number; // seconds
  range: number;
  spread: number;
  adsSpread: number;
  pellets: number;
  scopeZoom: number; // FOV when scoped
  moveSpeedMult: number;
  color: string;
  accentColor: string;
  unlockCostGold: number;
  description: string;
}

export interface CharacterSpec {
  id: CharacterId;
  name: string;
  title: string;
  abilityName: string;
  abilityDesc: string;
  jacketColor: number;
  accentColor: number;
  visorColor: number;
  skinColor: number;
  hairColor: number;
  speedBonus: number;
  maxHpBonus: number;
  damageReduction: number;
  headshotBonus: number;
  unlockCostGold: number;
}

export interface MatchRecord {
  id: string;
  mode: GameMode;
  placement: number;
  totalPlayers: number;
  kills: number;
  headshots: number;
  damage: number;
  booyah: boolean;
  rpDelta: number;
  goldEarned: number;
  timestamp: number;
}

export interface PlayerProfile {
  uid: string;
  gmail: string;
  nickname: string;
  level: number;
  xp: number;
  rankPoints: number; // BR-Ranked RP
  csRankPoints: number; // CS-Ranked RP
  gold: number;
  diamonds: number;
  selectedCharacter: CharacterId;
  unlockedCharacters: CharacterId[];
  lobbyWeapon: WeaponId;
  unlockedWeaponSkins: WeaponId[];
  matchesPlayed: number;
  booyahs: number;
  totalKills: number;
  totalHeadshots: number;
  recentMatches: MatchRecord[];
  createdAt: number;
  lastLoginAt: number;
}

export interface RankInfo {
  tier: string;
  division: string;
  color: string;
  badgeBg: string;
  minRp: number;
  nextRp: number;
}

export interface DamagePopup {
  id: number;
  amount: number;
  headshot: boolean;
  x: number; // screen % 0-100
  y: number; // screen % 0-100
  createdAt: number;
}

export interface KillFeedItem {
  id: number;
  killer: string;
  victim: string;
  weapon: string;
  headshot: boolean;
  isPlayerKiller: boolean;
  isPlayerVictim: boolean;
  timestamp: number;
}

export interface MinimapBlip {
  x: number;
  z: number;
  type: 'enemy' | 'airdrop' | 'loot';
}

export interface WeaponRuntimeState {
  id: WeaponId;
  ammo: number;
  reserve: number;
}

export interface MatchHudState {
  mode: GameMode;
  phase: 'plane' | 'skydive' | 'combat' | 'buy_phase' | 'victory' | 'defeat';
  aliveCount: number;
  totalCount: number;
  kills: number;
  headshots: number;
  damageDealt: number;
  hp: number;
  maxHp: number;
  ep: number;
  vestLevel: number;
  vestDurability: number;
  helmetLevel: number;
  helmetDurability: number;
  medkits: number;
  glooWalls: number;
  isHealing: boolean;
  healProgress: number;
  isReloading: boolean;
  reloadProgress: number;
  isScoped: boolean;
  isCrouching: boolean;
  isSprinting: boolean;
  activeSlot: 1 | 2 | 3;
  weapons: Record<1 | 2 | 3, WeaponRuntimeState | null>;
  zoneRadius: number;
  nextZoneRadius: number;
  zoneCenterX: number;
  zoneCenterZ: number;
  zoneTimer: number;
  zonePhase: number;
  outsideZone: boolean;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  altitude: number;
  nearbyLootLabel: string | null;
  pointerLocked: boolean;
  hitFlash: number; // 0-1 red vignette
  hitMarker: 'none' | 'body' | 'head';
  crosshairSpread: number;
  minimapBlips: MinimapBlip[];
  killFeed: KillFeedItem[];
  // Clash squad specifics
  csRound: number;
  csPlayerScore: number;
  csEnemyScore: number;
  csCash: number;
  csBuyTimer: number;
  csFriendlyAlive: number;
  csEnemyAlive: number;
  placement: number;
}

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  ak47: {
    id: 'ak47',
    name: 'AK47 Dragon',
    category: 'ar',
    slot: 1,
    damage: 34,
    headshotMult: 3.1,
    fireRate: 7.5,
    magSize: 30,
    reloadTime: 1.85,
    range: 145,
    spread: 0.026,
    adsSpread: 0.008,
    pellets: 1,
    scopeZoom: 44,
    moveSpeedMult: 0.94,
    color: '#d97706',
    accentColor: '#ef4444',
    unlockCostGold: 0,
    description: 'High-impact Assault Rifle with ferocious headshot multiplier.',
  },
  scar: {
    id: 'scar',
    name: 'SCAR Titan',
    category: 'ar',
    slot: 1,
    damage: 30,
    headshotMult: 2.9,
    fireRate: 8.8,
    magSize: 30,
    reloadTime: 1.65,
    range: 140,
    spread: 0.018,
    adsSpread: 0.005,
    pellets: 1,
    scopeZoom: 44,
    moveSpeedMult: 0.96,
    color: '#ca8a04',
    accentColor: '#38bdf8',
    unlockCostGold: 600,
    description: 'Laser-stable Assault Rifle built for mid-range spray control.',
  },
  mp40: {
    id: 'mp40',
    name: 'MP40 Cobra',
    category: 'smg',
    slot: 2,
    damage: 21,
    headshotMult: 2.6,
    fireRate: 13.5,
    magSize: 28,
    reloadTime: 1.35,
    range: 72,
    spread: 0.032,
    adsSpread: 0.014,
    pellets: 1,
    scopeZoom: 54,
    moveSpeedMult: 1.04,
    color: '#dc2626',
    accentColor: '#facc15',
    unlockCostGold: 0,
    description: 'Blistering close-quarters SMG that shreds vests in seconds.',
  },
  m1887: {
    id: 'm1887',
    name: 'M1887 One-Tap',
    category: 'shotgun',
    slot: 2,
    damage: 19,
    headshotMult: 2.8,
    fireRate: 1.5,
    magSize: 2,
    reloadTime: 1.55,
    range: 34,
    spread: 0.065,
    adsSpread: 0.042,
    pellets: 7,
    scopeZoom: 58,
    moveSpeedMult: 1.03,
    color: '#0ea5e9',
    accentColor: '#f59e0b',
    unlockCostGold: 850,
    description: 'Iconic double-barrel shotgun. Drag upward for instant One-Tap.',
  },
  awm: {
    id: 'awm',
    name: 'AWM Apex',
    category: 'sniper',
    slot: 1,
    damage: 125,
    headshotMult: 3.4,
    fireRate: 0.72,
    magSize: 5,
    reloadTime: 2.35,
    range: 260,
    spread: 0.045,
    adsSpread: 0.001,
    pellets: 1,
    scopeZoom: 18,
    moveSpeedMult: 0.88,
    color: '#15803d',
    accentColor: '#eab308',
    unlockCostGold: 1200,
    description: '8x scoped bolt-action sniper. One headshot ends any fight.',
  },
  pan: {
    id: 'pan',
    name: 'Tactical Pan',
    category: 'melee',
    slot: 3,
    damage: 65,
    headshotMult: 1.8,
    fireRate: 2.2,
    magSize: 1,
    reloadTime: 0,
    range: 3.4,
    spread: 0,
    adsSpread: 0,
    pellets: 1,
    scopeZoom: 62,
    moveSpeedMult: 1.12,
    color: '#3f3f46',
    accentColor: '#f59e0b',
    unlockCostGold: 0,
    description: 'Maximum sprint speed while rotating to the Safe Zone.',
  },
};

export const CHARACTERS: Record<CharacterId, CharacterSpec> = {
  blaze: {
    id: 'blaze',
    name: 'DJ Blaze',
    title: 'Beat Dropper',
    abilityName: 'Drop the Beat',
    abilityDesc: '+10% Movement Speed & +25 Max HP Aura',
    jacketColor: 0x18181b,
    accentColor: 0xf97316,
    visorColor: 0x38bdf8,
    skinColor: 0xd69e72,
    hairColor: 0x27272a,
    speedBonus: 0.08,
    maxHpBonus: 25,
    damageReduction: 0,
    headshotBonus: 0,
    unlockCostGold: 0,
  },
  swift: {
    id: 'swift',
    name: 'Kira Swift',
    title: 'Track Sprinter',
    abilityName: 'Dash',
    abilityDesc: '+15% Sprint Speed for aggressive rushes',
    jacketColor: 0xfacc15,
    accentColor: 0x18181b,
    visorColor: 0xf43f5e,
    skinColor: 0xf1c29b,
    hairColor: 0x451a03,
    speedBonus: 0.15,
    maxHpBonus: 0,
    damageReduction: 0,
    headshotBonus: 0.05,
    unlockCostGold: 500,
  },
  cyber: {
    id: 'cyber',
    name: 'Chrono-X',
    title: 'Time Sentinel',
    abilityName: 'Time Turner',
    abilityDesc: '12% Incoming Damage Reduction',
    jacketColor: 0x1e293b,
    accentColor: 0x06b6d4,
    visorColor: 0x22d3ee,
    skinColor: 0xc68b59,
    hairColor: 0x0f172a,
    speedBonus: 0.03,
    maxHpBonus: 15,
    damageReduction: 0.12,
    headshotBonus: 0,
    unlockCostGold: 900,
  },
  ronin: {
    id: 'ronin',
    name: 'Kuro Ronin',
    title: 'Blade Master',
    abilityName: 'Bushido',
    abilityDesc: '+15% Headshot Damage Multiplier',
    jacketColor: 0x7f1d1d,
    accentColor: 0xfbbf24,
    visorColor: 0xef4444,
    skinColor: 0xe5b890,
    hairColor: 0x18181b,
    speedBonus: 0.05,
    maxHpBonus: 10,
    damageReduction: 0.04,
    headshotBonus: 0.15,
    unlockCostGold: 1100,
  },
};
