import {
  ColorPresetId,
  GameModeId,
  GearAbilityId,
  SpecialWeaponId,
  StageId,
  SubWeaponId,
  WeaponClass,
  WeaponKitId,
} from './types';

export interface GameModeDef {
  id: GameModeId;
  name: string;
  shortName: string;
  badge: string;
  accent: string;
  defaultDurationSec: number;
  desc: string;
  ruleSummary: string;
}

export const GAME_MODES: Record<GameModeId, GameModeDef> = {
  turf_war: {
    id: 'turf_war',
    name: 'Turf War',
    shortName: 'TURF WAR',
    badge: 'REGULAR',
    accent: '#c8f900',
    defaultDurationSec: 180,
    desc: 'Ink the most ground in 3:00. Highest turf % wins!',
    ruleSummary: '3:00 match · Overhead floor coverage decides the winner · +1000p win bonus.',
  },
  splat_zones: {
    id: 'splat_zones',
    name: 'Splat Zones',
    shortName: 'SPLAT ZONES',
    badge: 'ANARCHY',
    accent: '#ff3b7f',
    defaultDurationSec: 300,
    desc: 'Capture & hold the marked zone(s) to tick 100 → 0.',
    ruleSummary: 'Losing control adds a +Penalty · Reach 0 for KNOCKOUT · Overtime supported.',
  },
  tower_control: {
    id: 'tower_control',
    name: 'Tower Control',
    shortName: 'TOWER CONTROL',
    badge: 'ANARCHY',
    accent: '#00d2ff',
    defaultDurationSec: 300,
    desc: 'Ride the moving Tower along the rail to the enemy goal.',
    ruleSummary: 'Pause at checkpoints · Push closest to 0 · Ride past 0:00 triggers Overtime!',
  },
  rainmaker: {
    id: 'rainmaker',
    name: 'Rainmaker',
    shortName: 'RAINMAKER',
    badge: 'ANARCHY',
    accent: '#ffd000',
    defaultDurationSec: 300,
    desc: 'Pop the shield & carry the Rainmaker to the enemy pedestal.',
    ruleSummary: 'Carrier fires explosive Tornado Blasts (no sub/special) · Goal = KNOCKOUT!',
  },
  clam_blitz: {
    id: 'clam_blitz',
    name: 'Clam Blitz',
    shortName: 'CLAM BLITZ',
    badge: 'ANARCHY',
    accent: '#9a5cff',
    defaultDurationSec: 300,
    desc: 'Gather 8 clams for a Power Clam & smash the enemy basket!',
    ruleSummary: 'Press F to throw · Power Clam = 20 pts & opens basket · Regular clam = 3 pts.',
  },
};

export const GAME_MODE_LIST: GameModeDef[] = [
  GAME_MODES.turf_war,
  GAME_MODES.splat_zones,
  GAME_MODES.tower_control,
  GAME_MODES.rainmaker,
  GAME_MODES.clam_blitz,
];

export interface SubWeaponDef {
  id: SubWeaponId;
  name: string;
  shortName: string;
  inkCost: number;
  inkLockSec: number;
  throwSpeed: number;
  throwUpBoost: number;
  gravity: number;
  fuseAfterLand: number;
  maxFuse: number;
  innerRadius: number;
  outerRadius: number;
  splatRadius: number;
  innerDamage: number;
  outerDamage: number;
  midDamage?: number;
}

export interface SpecialWeaponDef {
  id: SpecialWeaponId;
  name: string;
  shortName: string;
  badge: string;
  desc: string;
}

export interface WeaponKitDef {
  id: WeaponKitId;
  name: string;
  weaponClass: WeaponClass;
  classLabel: string;
  subId: SubWeaponId;
  specialId: SpecialWeaponId;
  specialPoints: number;
  desc: string;
  stats: {
    statA: { label: string; value: number };
    statB: { label: string; value: number };
    statC: { label: string; value: number };
  };
  fireRate: number;
  inkCost: number;
  inkRecoveryDelay: number;
  baseDamage: number;
  minDamage: number;
  speed: number;
  gravity: number;
  straightPhaseSec: number;
  falloffStartSec: number;
  falloffEndSec: number;
  splatRadius: number;
  groundSpreadDeg: number;
  airSpreadDeg: number;
  bloomMaxShots: number;
  effectiveRange: number;
  rollSpeed?: number;
  rollInkPerSec?: number;
  rollWidth?: number;
  crushDamage?: number;
  chargeTimeSec?: number;
  chargeHoldSec?: number;
  minChargeInkCost?: number;
  partialMinDamage?: number;
  partialMaxDamage?: number;
  beamLength?: number;
  dodgeRollInkCost?: number;
  turretFireRate?: number;
  turretSpreadDeg?: number;
  blastAirburstRange?: number;
  blastSplashRadius?: number;
  blastSplashDamage?: number;
  splatlingFireDuration?: number;
  splatlingFireRate?: number;
}

export interface ColorPair {
  id: ColorPresetId;
  label: string;
  team1: { hex: number; css: string; brightCss: string; name: string };
  team2: { hex: number; css: string; brightCss: string; name: string };
}

export interface GearAbilityDef {
  id: GearAbilityId;
  name: string;
  short: string;
  desc: string;
}

export interface GearModifiers {
  swimSpeedMult: number;
  runSpeedMult: number;
  mainInkCostMult: number;
  subInkCostMult: number;
  specialChargeMult: number;
  enemyInkSpeedBonus: number;
  enemyInkFloorHp: number;
  respawnTimeDelta: number;
}

export const SUB_WEAPONS: Record<SubWeaponId, SubWeaponDef> = {
  splat_bomb: {
    id: 'splat_bomb',
    name: 'Splat Bomb',
    shortName: 'SPLAT',
    inkCost: 70,
    inkLockSec: 1.0,
    throwSpeed: 21,
    throwUpBoost: 6.8,
    gravity: 26,
    fuseAfterLand: 1.0,
    maxFuse: 3.5,
    innerRadius: 2.6,
    outerRadius: 4.8,
    splatRadius: 4.4,
    innerDamage: 180,
    outerDamage: 30,
  },
  suction_bomb: {
    id: 'suction_bomb',
    name: 'Suction Bomb',
    shortName: 'SUCTION',
    inkCost: 70,
    inkLockSec: 1.0,
    throwSpeed: 20,
    throwUpBoost: 6.5,
    gravity: 25,
    fuseAfterLand: 2.0,
    maxFuse: 4.5,
    innerRadius: 3.2,
    outerRadius: 5.8,
    splatRadius: 5.2,
    innerDamage: 180,
    outerDamage: 30,
  },
  burst_bomb: {
    id: 'burst_bomb',
    name: 'Burst Bomb',
    shortName: 'BURST',
    inkCost: 45,
    inkLockSec: 0.45,
    throwSpeed: 26,
    throwUpBoost: 4.8,
    gravity: 24,
    fuseAfterLand: 0.0,
    maxFuse: 2.5,
    innerRadius: 1.5,
    outerRadius: 3.1,
    splatRadius: 2.6,
    innerDamage: 60,
    midDamage: 35,
    outerDamage: 25,
  },
  autobomb: {
    id: 'autobomb',
    name: 'Autobomb',
    shortName: 'AUTO',
    inkCost: 55,
    inkLockSec: 0.75,
    throwSpeed: 19,
    throwUpBoost: 5.5,
    gravity: 26,
    fuseAfterLand: 3.2,
    maxFuse: 4.5,
    innerRadius: 2.3,
    outerRadius: 4.4,
    splatRadius: 3.8,
    innerDamage: 180,
    outerDamage: 30,
  },
  curling_bomb: {
    id: 'curling_bomb',
    name: 'Curling Bomb',
    shortName: 'CURLING',
    inkCost: 65,
    inkLockSec: 1.0,
    throwSpeed: 13.5,
    throwUpBoost: 0.6,
    gravity: 28,
    fuseAfterLand: 2.2,
    maxFuse: 2.6,
    innerRadius: 2.4,
    outerRadius: 4.4,
    splatRadius: 3.8,
    innerDamage: 180,
    outerDamage: 30,
  },
};

export const SPECIAL_WEAPONS: Record<SpecialWeaponId, SpecialWeaponDef> = {
  trizooka: { id: 'trizooka', name: 'Trizooka', shortName: 'TRIZOOKA', badge: '3-SHOT', desc: 'Fires 3 spiral triple-orb ink blasts with high AoE damage.' },
  ink_storm: { id: 'ink_storm', name: 'Ink Storm', shortName: 'STORM', badge: '8s CLOUD', desc: 'Throws a drifting rain cloud that inks turf and chips enemies.' },
  booyah_bomb: { id: 'booyah_bomb', name: 'Booyah Bomb', shortName: 'BOOYAH', badge: 'VORTEX', desc: 'Hover armored, mash Space/Q to charge, hurl a massive ink vortex.' },
  wave_breaker: { id: 'wave_breaker', name: 'Wave Breaker', shortName: 'WAVE', badge: 'PULSE', desc: 'Drops a pylon that sends 3 expanding shockwave rings — jump over them!' },
  reefslider: { id: 'reefslider', name: 'Reefslider', shortName: 'SLIDER', badge: 'RUSH', desc: 'Charge forward on an armored shark float and explode on impact.' },
};

export const WEAPON_KITS: Record<WeaponKitId, WeaponKitDef> = {
  // ===== SHOOTERS (7) =====
  splattershot_jr: {
    id: 'splattershot_jr', name: 'Splattershot Jr.', weaponClass: 'shooter', classLabel: 'SHOOTER',
    subId: 'splat_bomb', specialId: 'ink_storm', specialPoints: 180,
    desc: 'Beginner-friendly sprayer with a generous ink tank and wide turf coverage.',
    stats: { statA: { label: 'RANGE', value: 35 }, statB: { label: 'DAMAGE', value: 30 }, statC: { label: 'FIRE RATE', value: 78 } },
    fireRate: 12, inkCost: 0.43, inkRecoveryDelay: 0.28, baseDamage: 28, minDamage: 14, speed: 32, gravity: 30,
    straightPhaseSec: 0.055, falloffStartSec: 0.055, falloffEndSec: 0.21, splatRadius: 1.48, groundSpreadDeg: 11, airSpreadDeg: 16, bloomMaxShots: 10, effectiveRange: 11.5,
  },
  splattershot: {
    id: 'splattershot', name: 'Splattershot', weaponClass: 'shooter', classLabel: 'SHOOTER',
    subId: 'splat_bomb', specialId: 'trizooka', specialPoints: 180,
    desc: 'Balanced 3-shot splat shooter with crisp mobility and reliable turf coverage.',
    stats: { statA: { label: 'RANGE', value: 52 }, statB: { label: 'DAMAGE', value: 48 }, statC: { label: 'FIRE RATE', value: 65 } },
    fireRate: 10, inkCost: 0.9, inkRecoveryDelay: 0.333, baseDamage: 35, minDamage: 17.5, speed: 36, gravity: 28,
    straightPhaseSec: 0.067, falloffStartSec: 0.067, falloffEndSec: 0.25, splatRadius: 1.45, groundSpreadDeg: 6, airSpreadDeg: 15, bloomMaxShots: 13, effectiveRange: 14.5,
  },
  tentatek_splattershot: {
    id: 'tentatek_splattershot', name: 'Tentatek Splattershot', weaponClass: 'shooter', classLabel: 'SHOOTER',
    subId: 'suction_bomb', specialId: 'booyah_bomb', specialPoints: 190,
    desc: 'Pro-edition Splattershot paired with sticky Suction Bombs and Booyah Bomb.',
    stats: { statA: { label: 'RANGE', value: 52 }, statB: { label: 'DAMAGE', value: 48 }, statC: { label: 'FIRE RATE', value: 65 } },
    fireRate: 10, inkCost: 0.9, inkRecoveryDelay: 0.333, baseDamage: 35, minDamage: 17.5, speed: 36, gravity: 28,
    straightPhaseSec: 0.067, falloffStartSec: 0.067, falloffEndSec: 0.25, splatRadius: 1.45, groundSpreadDeg: 6, airSpreadDeg: 15, bloomMaxShots: 13, effectiveRange: 14.5,
  },
  nzap_85: {
    id: 'nzap_85', name: "N-ZAP '85", weaponClass: 'shooter', classLabel: 'SHOOTER',
    subId: 'suction_bomb', specialId: 'ink_storm', specialPoints: 180,
    desc: 'Lightweight rapid-fire shooter modeled after the classic NES Zapper.',
    stats: { statA: { label: 'RANGE', value: 50 }, statB: { label: 'DAMAGE', value: 36 }, statC: { label: 'FIRE RATE', value: 80 } },
    fireRate: 12, inkCost: 0.72, inkRecoveryDelay: 0.3, baseDamage: 28, minDamage: 14, speed: 35, gravity: 28,
    straightPhaseSec: 0.062, falloffStartSec: 0.062, falloffEndSec: 0.23, splatRadius: 1.38, groundSpreadDeg: 5.5, airSpreadDeg: 12, bloomMaxShots: 12, effectiveRange: 13.8,
  },
  gal_52: {
    id: 'gal_52', name: '.52 Gal', weaponClass: 'shooter', classLabel: 'SHOOTER',
    subId: 'splat_bomb', specialId: 'booyah_bomb', specialPoints: 190,
    desc: 'Heavy-hitting 2-shot splat shooter with slower cadence and huge impact.',
    stats: { statA: { label: 'RANGE', value: 56 }, statB: { label: 'DAMAGE', value: 78 }, statC: { label: 'FIRE RATE', value: 42 } },
    fireRate: 6.7, inkCost: 1.35, inkRecoveryDelay: 0.38, baseDamage: 52, minDamage: 26, speed: 37, gravity: 27,
    straightPhaseSec: 0.072, falloffStartSec: 0.072, falloffEndSec: 0.26, splatRadius: 1.52, groundSpreadDeg: 7.5, airSpreadDeg: 15, bloomMaxShots: 9, effectiveRange: 15.2,
  },
  aerospray: {
    id: 'aerospray', name: 'Aerospray MG', weaponClass: 'shooter', classLabel: 'SHOOTER',
    subId: 'burst_bomb', specialId: 'booyah_bomb', specialPoints: 170,
    desc: 'Ultra-rapid turf-painting sprayer with Burst Bombs and fast Booyah Bomb charge.',
    stats: { statA: { label: 'RANGE', value: 38 }, statB: { label: 'DAMAGE', value: 26 }, statC: { label: 'FIRE RATE', value: 94 } },
    fireRate: 15, inkCost: 0.55, inkRecoveryDelay: 0.25, baseDamage: 24, minDamage: 12, speed: 31, gravity: 31,
    straightPhaseSec: 0.05, falloffStartSec: 0.05, falloffEndSec: 0.19, splatRadius: 1.48, groundSpreadDeg: 13, airSpreadDeg: 18, bloomMaxShots: 10, effectiveRange: 11,
  },
  jet_squelcher: {
    id: 'jet_squelcher', name: 'Jet Squelcher', weaponClass: 'shooter', classLabel: 'SHOOTER',
    subId: 'burst_bomb', specialId: 'ink_storm', specialPoints: 190,
    desc: 'Long-range precision shooter that out-ranges midliners with tight shots.',
    stats: { statA: { label: 'RANGE', value: 80 }, statB: { label: 'DAMAGE', value: 38 }, statC: { label: 'FIRE RATE', value: 48 } },
    fireRate: 7.5, inkCost: 1.6, inkRecoveryDelay: 0.36, baseDamage: 32, minDamage: 16, speed: 46, gravity: 20,
    straightPhaseSec: 0.14, falloffStartSec: 0.14, falloffEndSec: 0.38, splatRadius: 1.25, groundSpreadDeg: 3.5, airSpreadDeg: 9, bloomMaxShots: 10, effectiveRange: 22.5,
  },

  // ===== ROLLERS (3) =====
  splat_roller: {
    id: 'splat_roller', name: 'Splat Roller', weaponClass: 'roller', classLabel: 'ROLLER',
    subId: 'curling_bomb', specialId: 'reefslider', specialPoints: 190,
    desc: 'Tap LMB for horizontal/vertical flicks; hold LMB to roll a wide ink carpet & crush foes.',
    stats: { statA: { label: 'RANGE', value: 46 }, statB: { label: 'INK SPEED', value: 62 }, statC: { label: 'HANDLING', value: 56 } },
    fireRate: 1.75, inkCost: 8.5, inkRecoveryDelay: 0.52, baseDamage: 150, minDamage: 35, speed: 28, gravity: 30,
    straightPhaseSec: 0.05, falloffStartSec: 0.14, falloffEndSec: 0.38, splatRadius: 1.6, groundSpreadDeg: 0, airSpreadDeg: 0, bloomMaxShots: 1, effectiveRange: 11,
    rollSpeed: 7.4, rollInkPerSec: 5.5, rollWidth: 2.2, crushDamage: 125,
  },
  carbon_roller: {
    id: 'carbon_roller', name: 'Carbon Roller', weaponClass: 'roller', classLabel: 'ROLLER',
    subId: 'autobomb', specialId: 'trizooka', specialPoints: 180,
    desc: 'Ultra-light high-speed roller with rapid flicks and speedy ink rolling.',
    stats: { statA: { label: 'RANGE', value: 36 }, statB: { label: 'INK SPEED', value: 84 }, statC: { label: 'HANDLING', value: 82 } },
    fireRate: 2.6, inkCost: 5.0, inkRecoveryDelay: 0.4, baseDamage: 125, minDamage: 28, speed: 26, gravity: 30,
    straightPhaseSec: 0.04, falloffStartSec: 0.12, falloffEndSec: 0.32, splatRadius: 1.45, groundSpreadDeg: 0, airSpreadDeg: 0, bloomMaxShots: 1, effectiveRange: 9.5,
    rollSpeed: 9.2, rollInkPerSec: 4.5, rollWidth: 1.9, crushDamage: 75,
  },
  dynamo_roller: {
    id: 'dynamo_roller', name: 'Dynamo Roller', weaponClass: 'roller', classLabel: 'ROLLER',
    subId: 'splat_bomb', specialId: 'booyah_bomb', specialPoints: 200,
    desc: 'Colossal heavyweight roller flinging massive long-range ink waves!',
    stats: { statA: { label: 'RANGE', value: 72 }, statB: { label: 'INK SPEED', value: 40 }, statC: { label: 'HANDLING', value: 22 } },
    fireRate: 1.0, inkCost: 16.0, inkRecoveryDelay: 0.8, baseDamage: 180, minDamage: 45, speed: 34, gravity: 28,
    straightPhaseSec: 0.08, falloffStartSec: 0.22, falloffEndSec: 0.55, splatRadius: 2.3, groundSpreadDeg: 0, airSpreadDeg: 0, bloomMaxShots: 1, effectiveRange: 17,
    rollSpeed: 5.6, rollInkPerSec: 7.5, rollWidth: 2.9, crushDamage: 150,
  },

  // ===== CHARGERS (3) =====
  splat_charger: {
    id: 'splat_charger', name: 'Splat Charger', weaponClass: 'charger', classLabel: 'CHARGER',
    subId: 'splat_bomb', specialId: 'ink_storm', specialPoints: 190,
    desc: 'Hold LMB to charge a 1-hit piercing beam with laser sight. Hold charge while swimming!',
    stats: { statA: { label: 'RANGE', value: 88 }, statB: { label: 'CHARGE', value: 52 }, statC: { label: 'MOBILITY', value: 40 } },
    fireRate: 1, inkCost: 18, inkRecoveryDelay: 0.35, baseDamage: 160, minDamage: 40, speed: 90, gravity: 0,
    straightPhaseSec: 1, falloffStartSec: 1, falloffEndSec: 1, splatRadius: 1.15, groundSpreadDeg: 0, airSpreadDeg: 0, bloomMaxShots: 1, effectiveRange: 30,
    chargeTimeSec: 1.0, chargeHoldSec: 1.25, minChargeInkCost: 2.25, partialMinDamage: 40, partialMaxDamage: 80, beamLength: 30,
  },
  eliter_4k: {
    id: 'eliter_4k', name: 'E-liter 4K', weaponClass: 'charger', classLabel: 'CHARGER',
    subId: 'suction_bomb', specialId: 'wave_breaker', specialPoints: 200,
    desc: 'Longest-range sniper in the game with devastating 180-damage piercing beams.',
    stats: { statA: { label: 'RANGE', value: 98 }, statB: { label: 'CHARGE', value: 28 }, statC: { label: 'MOBILITY', value: 24 } },
    fireRate: 1, inkCost: 25, inkRecoveryDelay: 0.48, baseDamage: 180, minDamage: 50, speed: 100, gravity: 0,
    straightPhaseSec: 1, falloffStartSec: 1, falloffEndSec: 1, splatRadius: 1.35, groundSpreadDeg: 0, airSpreadDeg: 0, bloomMaxShots: 1, effectiveRange: 40,
    chargeTimeSec: 1.45, chargeHoldSec: 1.25, minChargeInkCost: 3.5, partialMinDamage: 40, partialMaxDamage: 95, beamLength: 40,
  },
  squiffer: {
    id: 'squiffer', name: 'Classic Squiffer', weaponClass: 'charger', classLabel: 'CHARGER',
    subId: 'burst_bomb', specialId: 'reefslider', specialPoints: 180,
    desc: 'Nimble frontline charger that charges fast for aggressive close-mid snipes.',
    stats: { statA: { label: 'RANGE', value: 70 }, statB: { label: 'CHARGE', value: 78 }, statC: { label: 'MOBILITY', value: 72 } },
    fireRate: 1, inkCost: 11, inkRecoveryDelay: 0.25, baseDamage: 140, minDamage: 40, speed: 90, gravity: 0,
    straightPhaseSec: 1, falloffStartSec: 1, falloffEndSec: 1, splatRadius: 1.1, groundSpreadDeg: 0, airSpreadDeg: 0, bloomMaxShots: 1, effectiveRange: 23,
    chargeTimeSec: 0.65, chargeHoldSec: 1.25, minChargeInkCost: 2.0, partialMinDamage: 40, partialMaxDamage: 75, beamLength: 23,
  },

  // ===== DUALIES (2) =====
  splat_dualies: {
    id: 'splat_dualies', name: 'Splat Dualies', weaponClass: 'dualies', classLabel: 'DUALIES',
    subId: 'suction_bomb', specialId: 'reefslider', specialPoints: 190,
    desc: 'Twin blasters. Press SPACE + direction while firing to Dodge Roll into pinpoint Turret Mode!',
    stats: { statA: { label: 'RANGE', value: 50 }, statB: { label: 'DAMAGE', value: 38 }, statC: { label: 'MOBILITY', value: 78 } },
    fireRate: 12, inkCost: 0.72, inkRecoveryDelay: 0.3, baseDamage: 30, minDamage: 15, speed: 35, gravity: 27,
    straightPhaseSec: 0.065, falloffStartSec: 0.065, falloffEndSec: 0.24, splatRadius: 1.32, groundSpreadDeg: 7.5, airSpreadDeg: 14, bloomMaxShots: 12, effectiveRange: 14,
    dodgeRollInkCost: 7, turretFireRate: 15, turretSpreadDeg: 1.0,
  },
  dapple_dualies: {
    id: 'dapple_dualies', name: 'Dapple Dualies', weaponClass: 'dualies', classLabel: 'DUALIES',
    subId: 'curling_bomb', specialId: 'trizooka', specialPoints: 180,
    desc: 'Close-quarters hyper-roll dualies with blazing post-roll fire rate.',
    stats: { statA: { label: 'RANGE', value: 36 }, statB: { label: 'DAMAGE', value: 50 }, statC: { label: 'MOBILITY', value: 94 } },
    fireRate: 13.5, inkCost: 0.65, inkRecoveryDelay: 0.25, baseDamage: 36, minDamage: 18, speed: 33, gravity: 29,
    straightPhaseSec: 0.052, falloffStartSec: 0.052, falloffEndSec: 0.2, splatRadius: 1.35, groundSpreadDeg: 9.5, airSpreadDeg: 16, bloomMaxShots: 10, effectiveRange: 11.2,
    dodgeRollInkCost: 5.5, turretFireRate: 18, turretSpreadDeg: 1.5,
  },

  // ===== SLOSHERS (2) =====
  slosher: {
    id: 'slosher', name: 'Slosher', weaponClass: 'slosher', classLabel: 'SLOSHER',
    subId: 'splat_bomb', specialId: 'booyah_bomb', specialPoints: 200,
    desc: 'Heavy ink bucket that arcs cascading 70-damage waves cleanly over walls and ledges.',
    stats: { statA: { label: 'RANGE', value: 58 }, statB: { label: 'DAMAGE', value: 70 }, statC: { label: 'HANDLING', value: 50 } },
    fireRate: 2.0, inkCost: 7.2, inkRecoveryDelay: 0.65, baseDamage: 70, minDamage: 40, speed: 25, gravity: 28,
    straightPhaseSec: 0.08, falloffStartSec: 0.4, falloffEndSec: 0.8, splatRadius: 1.85, groundSpreadDeg: 0, airSpreadDeg: 0, bloomMaxShots: 1, effectiveRange: 15,
  },
  tri_slosher: {
    id: 'tri_slosher', name: 'Tri-Slosher', weaponClass: 'slosher', classLabel: 'SLOSHER',
    subId: 'burst_bomb', specialId: 'ink_storm', specialPoints: 180,
    desc: 'Fast-swinging triple-bucket splashing wide aggressive ink arcs.',
    stats: { statA: { label: 'RANGE', value: 44 }, statB: { label: 'DAMAGE', value: 62 }, statC: { label: 'HANDLING', value: 74 } },
    fireRate: 2.6, inkCost: 6.0, inkRecoveryDelay: 0.5, baseDamage: 62, minDamage: 35, speed: 23, gravity: 29,
    straightPhaseSec: 0.06, falloffStartSec: 0.35, falloffEndSec: 0.7, splatRadius: 2.1, groundSpreadDeg: 0, airSpreadDeg: 0, bloomMaxShots: 1, effectiveRange: 12.5,
  },

  // ===== BLASTERS (2) =====
  blaster: {
    id: 'blaster', name: 'Blaster', weaponClass: 'blaster', classLabel: 'BLASTER',
    subId: 'autobomb', specialId: 'trizooka', specialPoints: 180,
    desc: 'Fires explosive ink rounds: 125 direct 1-shot or 60 airburst splash around corners!',
    stats: { statA: { label: 'RANGE', value: 44 }, statB: { label: 'IMPACT', value: 86 }, statC: { label: 'FIRE RATE', value: 26 } },
    fireRate: 1.2, inkCost: 10.0, inkRecoveryDelay: 0.65, baseDamage: 125, minDamage: 50, speed: 24, gravity: 6,
    straightPhaseSec: 0.45, falloffStartSec: 0.45, falloffEndSec: 0.55, splatRadius: 2.2, groundSpreadDeg: 1.5, airSpreadDeg: 8, bloomMaxShots: 1, effectiveRange: 11.5,
    blastAirburstRange: 10.5, blastSplashRadius: 3.4, blastSplashDamage: 60,
  },
  rapid_blaster: {
    id: 'rapid_blaster', name: 'Rapid Blaster', weaponClass: 'blaster', classLabel: 'BLASTER',
    subId: 'burst_bomb', specialId: 'ink_storm', specialPoints: 180,
    desc: 'Long-range rapid-fire blaster popping explosive ink rounds faster at safe range.',
    stats: { statA: { label: 'RANGE', value: 64 }, statB: { label: 'IMPACT', value: 62 }, statC: { label: 'FIRE RATE', value: 52 } },
    fireRate: 1.9, inkCost: 7.0, inkRecoveryDelay: 0.52, baseDamage: 85, minDamage: 35, speed: 30, gravity: 5,
    straightPhaseSec: 0.55, falloffStartSec: 0.55, falloffEndSec: 0.65, splatRadius: 1.9, groundSpreadDeg: 1.2, airSpreadDeg: 7, bloomMaxShots: 1, effectiveRange: 16.5,
    blastAirburstRange: 15.5, blastSplashRadius: 3.0, blastSplashDamage: 40,
  },

  // ===== SPLATLINGS (2) =====
  heavy_splatling: {
    id: 'heavy_splatling', name: 'Heavy Splatling', weaponClass: 'splatling', classLabel: 'SPLATLING',
    subId: 'suction_bomb', specialId: 'wave_breaker', specialPoints: 190,
    desc: 'Hold LMB to spin up the rotary gatling, then unleash a scorching 18/s long-range stream!',
    stats: { statA: { label: 'RANGE', value: 78 }, statB: { label: 'CHARGE', value: 42 }, statC: { label: 'FIRE RATE', value: 98 } },
    fireRate: 18, inkCost: 22.5, inkRecoveryDelay: 0.45, baseDamage: 28, minDamage: 14, speed: 44, gravity: 22,
    straightPhaseSec: 0.12, falloffStartSec: 0.12, falloffEndSec: 0.34, splatRadius: 1.28, groundSpreadDeg: 4.5, airSpreadDeg: 11, bloomMaxShots: 1, effectiveRange: 23,
    chargeTimeSec: 1.1, splatlingFireDuration: 2.2, splatlingFireRate: 18,
  },
  mini_splatling: {
    id: 'mini_splatling', name: 'Mini Splatling', weaponClass: 'splatling', classLabel: 'SPLATLING',
    subId: 'burst_bomb', specialId: 'reefslider', specialPoints: 180,
    desc: 'Compact mobile splatling with super quick spin-up and snappy strafe speed.',
    stats: { statA: { label: 'RANGE', value: 60 }, statB: { label: 'CHARGE', value: 76 }, statC: { label: 'FIRE RATE', value: 92 } },
    fireRate: 16, inkCost: 15, inkRecoveryDelay: 0.35, baseDamage: 30, minDamage: 15, speed: 39, gravity: 24,
    straightPhaseSec: 0.09, falloffStartSec: 0.09, falloffEndSec: 0.28, splatRadius: 1.32, groundSpreadDeg: 5.5, airSpreadDeg: 12, bloomMaxShots: 1, effectiveRange: 17.5,
    chargeTimeSec: 0.55, splatlingFireDuration: 1.5, splatlingFireRate: 16,
  },

  // ===== BRUSHES (2) =====
  inkbrush: {
    id: 'inkbrush', name: 'Inkbrush', weaponClass: 'brush', classLabel: 'BRUSH',
    subId: 'splat_bomb', specialId: 'reefslider', specialPoints: 180,
    desc: 'Ultra-fast melee painter! Tap LMB to fling ink rapidly; hold LMB to sprint-roll at top speed!',
    stats: { statA: { label: 'RANGE', value: 26 }, statB: { label: 'INK SPEED', value: 98 }, statC: { label: 'HANDLING', value: 98 } },
    fireRate: 6.5, inkCost: 2.2, inkRecoveryDelay: 0.3, baseDamage: 30, minDamage: 20, speed: 22, gravity: 32,
    straightPhaseSec: 0.03, falloffStartSec: 0.08, falloffEndSec: 0.22, splatRadius: 1.35, groundSpreadDeg: 14, airSpreadDeg: 18, bloomMaxShots: 1, effectiveRange: 7.5,
    rollSpeed: 11.4, rollInkPerSec: 6.5, rollWidth: 1.5, crushDamage: 25,
  },
  octobrush: {
    id: 'octobrush', name: 'Octobrush', weaponClass: 'brush', classLabel: 'BRUSH',
    subId: 'suction_bomb', specialId: 'trizooka', specialPoints: 190,
    desc: 'Wider, harder-hitting combat brush trading sprint speed for heavy splat swings.',
    stats: { statA: { label: 'RANGE', value: 36 }, statB: { label: 'INK SPEED', value: 82 }, statC: { label: 'HANDLING', value: 80 } },
    fireRate: 4.0, inkCost: 3.6, inkRecoveryDelay: 0.38, baseDamage: 40, minDamage: 24, speed: 25, gravity: 31,
    straightPhaseSec: 0.04, falloffStartSec: 0.1, falloffEndSec: 0.26, splatRadius: 1.65, groundSpreadDeg: 12, airSpreadDeg: 16, bloomMaxShots: 1, effectiveRange: 9.5,
    rollSpeed: 9.8, rollInkPerSec: 7.0, rollWidth: 1.9, crushDamage: 35,
  },
};

export const WEAPON_KIT_LIST: WeaponKitDef[] = Object.values(WEAPON_KITS);

export const WEAPON_CLASSES: Array<{ id: 'all' | WeaponClass; label: string }> = [
  { id: 'all', label: 'ALL (23)' },
  { id: 'shooter', label: 'SHOOTER' },
  { id: 'roller', label: 'ROLLER' },
  { id: 'charger', label: 'CHARGER' },
  { id: 'dualies', label: 'DUALIES' },
  { id: 'slosher', label: 'SLOSHER' },
  { id: 'blaster', label: 'BLASTER' },
  { id: 'splatling', label: 'SPLATLING' },
  { id: 'brush', label: 'BRUSH' },
];

export function getWeaponIconSvg(wc: WeaponClass): string {
  switch (wc) {
    case 'shooter':
      return `<svg viewBox="0 0 36 24" class="wc-svg"><rect x="4" y="8" width="22" height="8" rx="3" fill="currentColor"/><rect x="10" y="3" width="11" height="6" rx="2" fill="currentColor" opacity="0.65"/><rect x="25" y="10" width="8" height="4" rx="1" fill="currentColor"/><rect x="7" y="15" width="5" height="7" rx="1.5" fill="currentColor"/></svg>`;
    case 'roller':
      return `<svg viewBox="0 0 36 24" class="wc-svg"><rect x="5" y="5" width="14" height="14" rx="3" fill="currentColor"/><line x1="19" y1="12" x2="32" y2="12" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/><circle cx="12" cy="12" r="3" fill="#171b28"/></svg>`;
    case 'charger':
      return `<svg viewBox="0 0 36 24" class="wc-svg"><rect x="2" y="10" width="32" height="4" rx="2" fill="currentColor"/><rect x="8" y="6" width="10" height="5" rx="2" fill="currentColor" opacity="0.7"/><polygon points="29,9 35,12 29,15" fill="currentColor"/></svg>`;
    case 'dualies':
      return `<svg viewBox="0 0 36 24" class="wc-svg"><rect x="3" y="4" width="16" height="5.5" rx="2" fill="currentColor"/><rect x="6" y="9" width="4" height="5" rx="1" fill="currentColor"/><rect x="16" y="11" width="16" height="5.5" rx="2" fill="currentColor" opacity="0.85"/><rect x="19" y="16" width="4" height="5" rx="1" fill="currentColor" opacity="0.85"/></svg>`;
    case 'slosher':
      return `<svg viewBox="0 0 36 24" class="wc-svg"><polygon points="9,7 27,7 24,21 12,21" fill="currentColor"/><path d="M12 7 Q18 1 24 7" fill="none" stroke="currentColor" stroke-width="2.5"/></svg>`;
    case 'blaster':
      return `<svg viewBox="0 0 36 24" class="wc-svg"><rect x="3" y="8" width="18" height="9" rx="3" fill="currentColor"/><polygon points="21,6 32,4 32,20 21,18" fill="currentColor" opacity="0.85"/></svg>`;
    case 'splatling':
      return `<svg viewBox="0 0 36 24" class="wc-svg"><rect x="4" y="6" width="13" height="12" rx="3" fill="currentColor"/><rect x="17" y="7" width="16" height="2.6" rx="1" fill="currentColor"/><rect x="17" y="10.8" width="16" height="2.6" rx="1" fill="currentColor"/><rect x="17" y="14.6" width="16" height="2.6" rx="1" fill="currentColor"/></svg>`;
    case 'brush':
      return `<svg viewBox="0 0 36 24" class="wc-svg"><rect x="3" y="10.5" width="21" height="3" rx="1.5" fill="currentColor"/><path d="M23 7 Q33 8 33 12 Q33 16 23 17 Z" fill="currentColor"/></svg>`;
  }
}

export const COLOR_PRESETS: Record<ColorPresetId, ColorPair> = {
  orange_blue: {
    id: 'orange_blue', label: 'Orange vs Blue',
    team1: { hex: 0xff6b00, css: '#ff6b00', brightCss: '#ff9436', name: 'Neon Orange' },
    team2: { hex: 0x0077ff, css: '#0077ff', brightCss: '#38b6ff', name: 'Electric Blue' },
  },
  pink_lime: {
    id: 'pink_lime', label: 'Pink vs Lime',
    team1: { hex: 0xff2d88, css: '#ff2d88', brightCss: '#ff6eb0', name: 'Hot Pink' },
    team2: { hex: 0x62d900, css: '#62d900', brightCss: '#9cff38', name: 'Acid Lime' },
  },
  yellow_purple: {
    id: 'yellow_purple', label: 'Yellow vs Purple',
    team1: { hex: 0xf5c400, css: '#f5c400', brightCss: '#ffe84d', name: 'Sunburst Gold' },
    team2: { hex: 0x7b2cff, css: '#7b2cff', brightCss: '#ae7aff', name: 'Royal Purple' },
  },
  mint_coral: {
    id: 'mint_coral', label: 'Mint vs Coral',
    team1: { hex: 0x00d1a0, css: '#00d1a0', brightCss: '#4cf7ce', name: 'Seafoam Mint' },
    team2: { hex: 0xff4b4b, css: '#ff4b4b', brightCss: '#ff8585', name: 'Solar Coral' },
  },
};

export const COLOR_PRESET_LIST: ColorPair[] = Object.values(COLOR_PRESETS);

export const STAGE_PRESETS: Record<StageId, { id: StageId; name: string; subtitle: string; dualZone?: boolean }> = {
  urchin_underpass: { id: 'urchin_underpass', name: 'Urchin Underpass', subtitle: 'Twin alleys, courtyard bridges & dual zones', dualZone: true },
  moray_towers: { id: 'moray_towers', name: 'Moray Towers', subtitle: '3-tier vertical terraces & tall ink walls' },
  walleye_warehouse: { id: 'walleye_warehouse', name: 'Walleye Warehouse', subtitle: 'Shipping containers & overhead grates', dualZone: true },
  blackbelly_skatepark: { id: 'blackbelly_skatepark', name: 'Blackbelly Skatepark', subtitle: 'Central spire, 4 radial ramps & bowls' },
  saltspray_rig: { id: 'saltspray_rig', name: 'Saltspray Rig', subtitle: 'Crane deck, steel catwalks & flank yards' },
};

export const STAGE_LIST = Object.values(STAGE_PRESETS);

export const GEAR_ABILITIES: Record<GearAbilityId, GearAbilityDef> = {
  swim_speed: { id: 'swim_speed', name: 'Swim Speed Up', short: 'SWIM+', desc: '+14% swim speed per slot' },
  run_speed: { id: 'run_speed', name: 'Run Speed Up', short: 'RUN+', desc: '+12% walking speed per slot' },
  ink_saver_main: { id: 'ink_saver_main', name: 'Ink Saver (Main)', short: 'MAIN-', desc: '-16% main ink cost per slot' },
  ink_saver_sub: { id: 'ink_saver_sub', name: 'Ink Saver (Sub)', short: 'SUB-', desc: '-12% bomb ink cost per slot' },
  special_charge: { id: 'special_charge', name: 'Special Charge Up', short: 'SPEC+', desc: '+16% special gain per slot' },
  ink_resistance: { id: 'ink_resistance', name: 'Ink Resistance Up', short: 'RES+', desc: 'Faster enemy ink walk & lower slip cap' },
  quick_respawn: { id: 'quick_respawn', name: 'Quick Respawn', short: 'RESP-', desc: '-0.6s respawn timer per slot' },
};

export const GEAR_ABILITY_LIST: GearAbilityDef[] = Object.values(GEAR_ABILITIES);

export function computeGearModifiers(gear: GearAbilityId[]): GearModifiers {
  let swimCount = 0, runCount = 0, mainSaveCount = 0, subSaveCount = 0, specCount = 0, resCount = 0, respawnCount = 0;
  for (const g of gear) {
    if (g === 'swim_speed') swimCount++;
    else if (g === 'run_speed') runCount++;
    else if (g === 'ink_saver_main') mainSaveCount++;
    else if (g === 'ink_saver_sub') subSaveCount++;
    else if (g === 'special_charge') specCount++;
    else if (g === 'ink_resistance') resCount++;
    else if (g === 'quick_respawn') respawnCount++;
  }
  return {
    swimSpeedMult: 1 + swimCount * 0.14,
    runSpeedMult: 1 + runCount * 0.12,
    mainInkCostMult: Math.max(0.55, 1 - mainSaveCount * 0.16),
    subInkCostMult: Math.max(0.68, 1 - subSaveCount * 0.12),
    specialChargeMult: 1 + specCount * 0.16,
    enemyInkSpeedBonus: resCount * 0.12,
    enemyInkFloorHp: Math.min(82, 50 + resCount * 10),
    respawnTimeDelta: -respawnCount * 0.6,
  };
}
