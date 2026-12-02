import { CharacterId, GameMode, MatchRecord, PlayerProfile, RankInfo, WeaponId } from '../types/game';

const PROFILES_KEY = 'varis_ff_sim_profiles_v1';
const ACTIVE_GMAIL_KEY = 'varis_ff_sim_active_gmail_v1';

/**
 * Generates a deterministic 10-digit UID from a Gmail address so
 * signing back in with the same Gmail ID always restores the exact same UID.
 */
export function generateUidFromGmail(gmail: string): string {
  const clean = gmail.trim().toLowerCase();
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < clean.length; i++) {
    const c = clean.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
  }
  const combined = ((BigInt(h1) << 16n) ^ BigInt(h2)) % 8999999999n + 1000000000n;
  return combined.toString();
}

export function normalizeGmail(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return '';
  if (!trimmed.includes('@')) {
    return `${trimmed}@gmail.com`;
  }
  return trimmed;
}

export function isValidGmail(email: string): boolean {
  return /^[a-z0-9._%+-]+@(gmail\.com|googlemail\.com|[a-z0-9.-]+\.[a-z]{2,})$/i.test(email.trim());
}

function loadAllProfiles(): Record<string, PlayerProfile> {
  try {
    const raw = localStorage.getItem(PROFILES_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, PlayerProfile>;
  } catch {
    return {};
  }
}

function saveAllProfiles(map: Record<string, PlayerProfile>): void {
  try {
    localStorage.setItem(PROFILES_KEY, JSON.stringify(map));
  } catch {
    // ignore quota errors
  }
}

function normalizeProfile(p: PlayerProfile): PlayerProfile {
  return {
    ...p,
    csRankPoints: typeof p.csRankPoints === 'number' ? p.csRankPoints : 1050,
  };
}

export function getSavedAccounts(): PlayerProfile[] {
  const map = loadAllProfiles();
  return Object.values(map)
    .map(normalizeProfile)
    .sort((a, b) => b.lastLoginAt - a.lastLoginAt);
}

export function getActiveProfile(): PlayerProfile | null {
  try {
    const gmail = localStorage.getItem(ACTIVE_GMAIL_KEY);
    if (!gmail) return null;
    const map = loadAllProfiles();
    return map[gmail] ? normalizeProfile(map[gmail]) : null;
  } catch {
    return null;
  }
}

export function signInWithGmail(rawGmail: string, customNickname?: string): PlayerProfile {
  const gmail = normalizeGmail(rawGmail);
  const map = loadAllProfiles();
  const existing = map[gmail];

  if (existing) {
    const normalized = normalizeProfile(existing);
    normalized.lastLoginAt = Date.now();
    if (customNickname && customNickname.trim().length >= 2) {
      normalized.nickname = customNickname.trim().slice(0, 16);
    }
    map[gmail] = normalized;
    saveAllProfiles(map);
    localStorage.setItem(ACTIVE_GMAIL_KEY, gmail);
    return normalized;
  }

  const defaultNick =
    customNickname && customNickname.trim().length >= 2
      ? customNickname.trim().slice(0, 16)
      : gmail.split('@')[0].slice(0, 14).toUpperCase();

  const created: PlayerProfile = {
    uid: generateUidFromGmail(gmail),
    gmail,
    nickname: defaultNick,
    level: 1,
    xp: 0,
    rankPoints: 1050, // BR-Ranked starts Silver
    csRankPoints: 1050, // CS-Ranked starts Silver
    gold: 1200,
    diamonds: 100,
    selectedCharacter: 'blaze',
    unlockedCharacters: ['blaze'],
    lobbyWeapon: 'ak47',
    unlockedWeaponSkins: ['ak47', 'mp40', 'pan'],
    matchesPlayed: 0,
    booyahs: 0,
    totalKills: 0,
    totalHeadshots: 0,
    recentMatches: [],
    createdAt: Date.now(),
    lastLoginAt: Date.now(),
  };

  map[gmail] = created;
  saveAllProfiles(map);
  localStorage.setItem(ACTIVE_GMAIL_KEY, gmail);
  return created;
}

export function signOutAccount(): void {
  localStorage.removeItem(ACTIVE_GMAIL_KEY);
}

export function updateProfile(profile: PlayerProfile): PlayerProfile {
  const map = loadAllProfiles();
  map[profile.gmail] = profile;
  saveAllProfiles(map);
  return profile;
}

export function unlockCharacter(profile: PlayerProfile, charId: CharacterId, cost: number): PlayerProfile | null {
  if (profile.unlockedCharacters.includes(charId)) {
    return updateProfile({ ...profile, selectedCharacter: charId });
  }
  if (profile.gold < cost) return null;
  const updated: PlayerProfile = {
    ...profile,
    gold: profile.gold - cost,
    unlockedCharacters: [...profile.unlockedCharacters, charId],
    selectedCharacter: charId,
  };
  return updateProfile(updated);
}

export function unlockOrEquipWeapon(profile: PlayerProfile, weaponId: WeaponId, cost: number): PlayerProfile | null {
  if (profile.unlockedWeaponSkins.includes(weaponId)) {
    return updateProfile({ ...profile, lobbyWeapon: weaponId });
  }
  if (profile.gold < cost) return null;
  const updated: PlayerProfile = {
    ...profile,
    gold: profile.gold - cost,
    unlockedWeaponSkins: [...profile.unlockedWeaponSkins, weaponId],
    lobbyWeapon: weaponId,
  };
  return updateProfile(updated);
}

export function recordMatchResult(
  profile: PlayerProfile,
  params: {
    mode: GameMode;
    placement: number;
    totalPlayers: number;
    kills: number;
    headshots: number;
    damage: number;
    booyah: boolean;
  },
): { profile: PlayerProfile; record: MatchRecord } {
  const { mode, placement, totalPlayers, kills, headshots, damage, booyah } = params;

  let rpDelta = 0;
  let goldEarned = 40 + kills * 25 + headshots * 15;
  let diamondsEarned = 0;

  if (mode === 'battle_royale') {
    const survivalScore = Math.max(0, totalPlayers - placement) * 2;
    rpDelta = (booyah ? 45 : survivalScore - 14) + kills * 7 + headshots * 3;
    if (booyah) {
      goldEarned += 220;
      diamondsEarned += 15;
    } else if (placement <= 5) {
      goldEarned += 90;
      diamondsEarned += 5;
    }
  } else if (mode === 'clash_squad') {
    rpDelta = booyah ? 32 + kills * 4 : -10 + kills * 3;
    goldEarned += booyah ? 180 : 60;
    diamondsEarned += booyah ? 10 : 0;
  } else {
    rpDelta = 0;
    goldEarned = 30 + kills * 10;
  }

  const xpGain = 80 + kills * 35 + (booyah ? 150 : 0);
  let newXp = profile.xp + xpGain;
  let newLevel = profile.level;
  while (newXp >= newLevel * 300) {
    newXp -= newLevel * 300;
    newLevel += 1;
  }

  const record: MatchRecord = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    mode,
    placement,
    totalPlayers,
    kills,
    headshots,
    damage,
    booyah,
    rpDelta,
    goldEarned,
    timestamp: Date.now(),
  };

  const nextBrRp =
    mode === 'battle_royale' ? Math.max(800, profile.rankPoints + rpDelta) : profile.rankPoints;
  const nextCsRp =
    mode === 'clash_squad'
      ? Math.max(800, (profile.csRankPoints ?? 1050) + rpDelta)
      : (profile.csRankPoints ?? 1050);

  const updated: PlayerProfile = {
    ...profile,
    level: newLevel,
    xp: newXp,
    rankPoints: nextBrRp,
    csRankPoints: nextCsRp,
    gold: profile.gold + goldEarned,
    diamonds: profile.diamonds + diamondsEarned,
    matchesPlayed: profile.matchesPlayed + (mode === 'training' ? 0 : 1),
    booyahs: profile.booyahs + (booyah && mode !== 'training' ? 1 : 0),
    totalKills: profile.totalKills + kills,
    totalHeadshots: profile.totalHeadshots + headshots,
    recentMatches: [record, ...profile.recentMatches].slice(0, 12),
  };

  return {
    profile: updateProfile(updated),
    record,
  };
}

export function getRankInfo(rp: number): RankInfo {
  if (rp < 1100) {
    return { tier: 'Bronze', division: 'III', color: '#cd7f32', badgeBg: '#3b2412', minRp: 800, nextRp: 1100 };
  }
  if (rp < 1400) {
    return { tier: 'Silver', division: 'II', color: '#cbd5e1', badgeBg: '#1e293b', minRp: 1100, nextRp: 1400 };
  }
  if (rp < 1800) {
    return { tier: 'Gold', division: 'III', color: '#facc15', badgeBg: '#422006', minRp: 1400, nextRp: 1800 };
  }
  if (rp < 2250) {
    return { tier: 'Platinum', division: 'II', color: '#38bdf8', badgeBg: '#0c4a6e', minRp: 1800, nextRp: 2250 };
  }
  if (rp < 2800) {
    return { tier: 'Diamond', division: 'IV', color: '#a855f7', badgeBg: '#3b0764', minRp: 2250, nextRp: 2800 };
  }
  if (rp < 3500) {
    return { tier: 'Heroic', division: '★', color: '#ef4444', badgeBg: '#450a0a', minRp: 2800, nextRp: 3500 };
  }
  return { tier: 'Grandmaster', division: 'TOP', color: '#f59e0b', badgeBg: '#451a03', minRp: 3500, nextRp: 5000 };
}
