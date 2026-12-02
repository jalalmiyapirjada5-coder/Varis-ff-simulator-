import { useState, useCallback } from 'react';
import { GameMode, GameScreen, MatchRecord, PlayerProfile } from './types/game';
import {
  getActiveProfile,
  recordMatchResult,
  signOutAccount,
} from './services/profileService';
import { IntroAndLogin } from './components/IntroAndLogin';
import { Lobby3D } from './components/Lobby3D';
import { GameArena } from './components/GameArena';

export default function App() {
  const [screen, setScreen] = useState<GameScreen>('intro');
  const [profile, setProfile] = useState<PlayerProfile | null>(() => getActiveProfile());
  const [activeMode, setActiveMode] = useState<GameMode>('battle_royale');

  const handleAuthenticated = useCallback((prof: PlayerProfile) => {
    setProfile(prof);
    setScreen('lobby');
  }, []);

  const handleStartMatch = useCallback((mode: GameMode) => {
    setActiveMode(mode);
    setScreen('playing');
  }, []);

  const handleSignOut = useCallback(() => {
    signOutAccount();
    setProfile(null);
    setScreen('login');
  }, []);

  const handleMatchRecorded = useCallback(
    (summary: {
      booyah: boolean;
      placement: number;
      totalPlayers: number;
      kills: number;
      headshots: number;
      damage: number;
    }): MatchRecord => {
      if (!profile) {
        return {
          id: 'guest',
          mode: activeMode,
          ...summary,
          rpDelta: 0,
          goldEarned: 0,
          timestamp: Date.now(),
        };
      }
      const { profile: updated, record } = recordMatchResult(profile, {
        mode: activeMode,
        ...summary,
      });
      setProfile(updated);
      return record;
    },
    [profile, activeMode],
  );

  if (screen === 'intro' || screen === 'loading' || screen === 'login' || !profile) {
    return (
      <IntroAndLogin
        screen={screen === 'lobby' || screen === 'playing' ? 'login' : screen}
        onAdvanceScreen={setScreen}
        onAuthenticated={handleAuthenticated}
        existingProfile={profile}
      />
    );
  }

  if (screen === 'lobby') {
    return (
      <Lobby3D
        profile={profile}
        onProfileChange={setProfile}
        onStartMatch={handleStartMatch}
        onSignOut={handleSignOut}
      />
    );
  }

  return (
    <GameArena
      mode={activeMode}
      profile={profile}
      onMatchRecorded={handleMatchRecorded}
      onExitToLobby={() => setScreen('lobby')}
    />
  );
}
