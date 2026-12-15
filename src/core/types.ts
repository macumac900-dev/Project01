export type Team = 'blue' | 'red';
export type UnitKind = 'militia' | 'spear' | 'knight';
export type FormationStyle = 'line' | 'shield' | 'loose';

export interface Vec {
  x: number;
  y: number;
}

export interface UnitStats {
  name: string;
  short: string;
  hp: number;
  speed: number;
  damage: number;
  /** Reach measured from the unit centre, in world pixels. */
  reach: number;
  cooldown: number;
  aggro: number;
  radius: number;
  desc: string;
}

export const UNIT_STATS: Record<UnitKind, UnitStats> = {
  militia: {
    name: 'Militia',
    short: 'MIL',
    hp: 100,
    speed: 40,
    damage: 10,
    reach: 12,
    cooldown: 0.95,
    aggro: 122,
    radius: 4.6,
    desc: 'Sword & shield. Steady line infantry.',
  },
  spear: {
    name: 'Spearman',
    short: 'SPR',
    hp: 78,
    speed: 38,
    damage: 13,
    reach: 19,
    cooldown: 1.15,
    aggro: 134,
    radius: 4.4,
    desc: 'Long reach. Strikes before the enemy closes.',
  },
  knight: {
    name: 'Knight',
    short: 'KNI',
    hp: 215,
    speed: 34,
    damage: 26,
    reach: 15,
    cooldown: 1.45,
    aggro: 142,
    radius: 5.5,
    desc: 'Armoured champion. Slow, but devastating.',
  },
};

/** Small balance edge for the player so 16 can beat 25 with good orders. */
export const TEAM_MODS: Record<Team, { hp: number; damage: number }> = {
  blue: { hp: 1.1, damage: 1.05 },
  red: { hp: 0.85, damage: 0.85 },
};

export const TEAM_PALETTE: Record<
  Team,
  { main: string; dark: string; light: string; glow: string; name: string }
> = {
  blue: {
    main: '#3f6fd8',
    dark: '#203f8f',
    light: '#7ea6ff',
    glow: '#6fa2ff',
    name: 'Blue Company',
  },
  red: {
    main: '#cf3f3f',
    dark: '#7d1d24',
    light: '#ff8174',
    glow: '#ff6a5e',
    name: 'Red Banner',
  },
};

export interface Squad {
  id: number;
  team: Team;
  anchor: Vec;
  aggro: number;
  alerted: boolean;
  alive: number;
  total: number;
}

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
}
