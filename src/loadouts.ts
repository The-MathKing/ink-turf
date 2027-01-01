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
    badge: 'CLASSIC',
    accent: '#ff6b00',
    defaultDurationSec: 180,
    desc: 'Paint the highest percentage of the arena floor before time expires.',
    ruleSummary: '3:00 match · Overhead floor coverage decides the winner · +1000p win bonus.',
  },
  splat_zones: {
    id: 'splat_zones',
    name: 'Splat Zones',
    shortName: 'SPLAT ZONES',
    badge: 'RANKED',
    accent: '#ff3b7f',
    defaultDurationSec: 300,
    desc: 'Capture & hold the marked zone(s) by inking ~70% to count down from 100 to 0.',
    ruleSummary: 'Losing control triggers a +Penalty count · Reach 0 for KNOCKOUT · Overtime supported.',
  },
  tower_control: {
    id: 'tower_control',
    name: 'Tower Control',
    shortName: 'TOWER',
    badge: 'RANKED',
    accent: '#00c2ff',
    defaultDurationSec: 300,
    desc: 'Jump onto the moving Tower and ride it along the rail to the enemy goal.',
    ruleSummary: 'Pause at checkpoints · Push closest to 0 · Ride past 0:00 triggers Overtime!',
  },
  rainmaker: {
    id: 'rainmaker',
    name: 'Rainmaker',
    shortName: 'RAINMAKER',
    badge: 'RANKED',
    accent: '#f5b700',
    defaultDurationSec: 300,
    desc: 'Pop the barrier shield, grab the golden Rainmaker, and carry it to the enemy pedestal.',
    ruleSummary: 'Carrier fires explosive Tornado Blasts (no sub/special) · Goal = KNOCKOUT!',
  },
  clam_blitz: {
    id: 'clam_blitz',
    name: 'Clam Blitz',
    shortName: 'CLAM BLITZ',
    badge: 'RANKED',
    accent: '#8f4dff',
    defaultDurationSec: 300,
    desc: 'Collect 8 clams to forge a Power Clam, shatter the enemy basket barrier, and score!',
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
  trizooka: {
    id: 'trizooka',
    name: 'Trizooka',
    shortName: 'TRIZOOKA',
    badge: '3-SHOT',
    desc: 'Fires 3 spiral triple-orb ink blasts with high AoE damage.',
  },
  ink_storm: {
    id: 'ink_storm',
    name: 'Ink Storm',
    shortName: 'STORM',
    badge: '8s CLOUD',
    desc: 'Throws a drifting rain cloud that inks turf and chips enemies.',
  },
  booyah_bomb: {
    id: 'booyah_bomb',
    name: 'Booyah Bomb',
    shortName: 'BOOYAH',
    badge: 'VORTEX',
    desc: 'Hover armored, mash Space/Q to charge, hurl a massive ink vortex.',
  },
  reefslider: {
    id: 'reefslider',
    name: 'Reefslider',
    shortName: 'SLIDER',
    badge: 'RUSH',
    desc: 'Charge forward on an armored shark float and explode on impact.',
  },
};

export const WEAPON_KITS: Record<WeaponKitId, WeaponKitDef> = {
  splattershot: {
    id: 'splattershot',
    name: 'Splattershot',
    weaponClass: 'shooter',
    classLabel: 'SHOOTER',
    subId: 'splat_bomb',
    specialId: 'trizooka',
    specialPoints: 180,
    desc: 'Balanced 3-shot splat shooter with crisp mobility and reliable turf coverage.',
    stats: {
      statA: { label: 'RANGE', value: 52 },
      statB: { label: 'DAMAGE', value: 48 },
      statC: { label: 'FIRE RATE', value: 65 },
    },
    fireRate: 10,
    inkCost: 0.9,
    inkRecoveryDelay: 0.333,
    baseDamage: 35,
    minDamage: 17.5,
    speed: 36,
    gravity: 28,
    straightPhaseSec: 0.067,
    falloffStartSec: 0.067,
    falloffEndSec: 0.25,
    splatRadius: 1.45,
    groundSpreadDeg: 6,
    airSpreadDeg: 15,
    bloomMaxShots: 13,
    effectiveRange: 14.5,
  },
  splat_roller: {
    id: 'splat_roller',
    name: 'Splat Roller',
    weaponClass: 'roller',
    classLabel: 'ROLLER',
    subId: 'curling_bomb',
    specialId: 'reefslider',
    specialPoints: 190,
    desc: 'Tap LMB for horizontal/vertical flicks; hold LMB to roll a wide ink carpet & crush foes.',
    stats: {
      statA: { label: 'RANGE', value: 46 },
      statB: { label: 'INK SPEED', value: 62 },
      statC: { label: 'HANDLING', value: 56 },
    },
    fireRate: 1.75,
    inkCost: 8.5,
    inkRecoveryDelay: 0.52,
    baseDamage: 150,
    minDamage: 35,
    speed: 28,
    gravity: 30,
    straightPhaseSec: 0.05,
    falloffStartSec: 0.14,
    falloffEndSec: 0.38,
    splatRadius: 1.6,
    groundSpreadDeg: 0,
    airSpreadDeg: 0,
    bloomMaxShots: 1,
    effectiveRange: 11,
    rollSpeed: 7.4,
    rollInkPerSec: 5.5,
    rollWidth: 2.2,
    crushDamage: 125,
  },
  splat_charger: {
    id: 'splat_charger',
    name: 'Splat Charger',
    weaponClass: 'charger',
    classLabel: 'CHARGER',
    subId: 'splat_bomb',
    specialId: 'ink_storm',
    specialPoints: 190,
    desc: 'Hold LMB to charge a 1-hit piercing beam with laser sight. Hold charge while swimming!',
    stats: {
      statA: { label: 'RANGE', value: 88 },
      statB: { label: 'CHARGE', value: 52 },
      statC: { label: 'MOBILITY', value: 40 },
    },
    fireRate: 1,
    inkCost: 18,
    inkRecoveryDelay: 0.35,
    baseDamage: 160,
    minDamage: 40,
    speed: 90,
    gravity: 0,
    straightPhaseSec: 1,
    falloffStartSec: 1,
    falloffEndSec: 1,
    splatRadius: 1.15,
    groundSpreadDeg: 0,
    airSpreadDeg: 0,
    bloomMaxShots: 1,
    effectiveRange: 30,
    chargeTimeSec: 1.0,
    chargeHoldSec: 1.25,
    minChargeInkCost: 2.25,
    partialMinDamage: 40,
    partialMaxDamage: 80,
    beamLength: 30,
  },
  splat_dualies: {
    id: 'splat_dualies',
    name: 'Splat Dualies',
    weaponClass: 'dualies',
    classLabel: 'DUALIES',
    subId: 'suction_bomb',
    specialId: 'reefslider',
    specialPoints: 190,
    desc: 'Twin blasters. Press SPACE + direction while firing to Dodge Roll into pinpoint Turret Mode!',
    stats: {
      statA: { label: 'RANGE', value: 50 },
      statB: { label: 'DAMAGE', value: 38 },
      statC: { label: 'MOBILITY', value: 78 },
    },
    fireRate: 12,
    inkCost: 0.72,
    inkRecoveryDelay: 0.3,
    baseDamage: 30,
    minDamage: 15,
    speed: 35,
    gravity: 27,
    straightPhaseSec: 0.065,
    falloffStartSec: 0.065,
    falloffEndSec: 0.24,
    splatRadius: 1.32,
    groundSpreadDeg: 7.5,
    airSpreadDeg: 14,
    bloomMaxShots: 12,
    effectiveRange: 14,
    dodgeRollInkCost: 7,
    turretFireRate: 15,
    turretSpreadDeg: 1.0,
  },
  slosher: {
    id: 'slosher',
    name: 'Slosher',
    weaponClass: 'slosher',
    classLabel: 'SLOSHER',
    subId: 'splat_bomb',
    specialId: 'booyah_bomb',
    specialPoints: 200,
    desc: 'Heavy ink bucket that arcs cascading 70-damage waves cleanly over walls and ledges.',
    stats: {
      statA: { label: 'RANGE', value: 58 },
      statB: { label: 'DAMAGE', value: 70 },
      statC: { label: 'HANDLING', value: 50 },
    },
    fireRate: 2.0,
    inkCost: 7.2,
    inkRecoveryDelay: 0.65,
    baseDamage: 70,
    minDamage: 40,
    speed: 25,
    gravity: 28,
    straightPhaseSec: 0.08,
    falloffStartSec: 0.4,
    falloffEndSec: 0.8,
    splatRadius: 1.85,
    groundSpreadDeg: 0,
    airSpreadDeg: 0,
    bloomMaxShots: 1,
    effectiveRange: 15,
  },
  aerospray: {
    id: 'aerospray',
    name: 'Aerospray MG',
    weaponClass: 'shooter',
    classLabel: 'SHOOTER',
    subId: 'burst_bomb',
    specialId: 'booyah_bomb',
    specialPoints: 170,
    desc: 'Ultra-rapid turf-painting sprayer with Burst Bombs and fast Booyah Bomb charge.',
    stats: {
      statA: { label: 'RANGE', value: 38 },
      statB: { label: 'DAMAGE', value: 26 },
      statC: { label: 'FIRE RATE', value: 94 },
    },
    fireRate: 15,
    inkCost: 0.55,
    inkRecoveryDelay: 0.25,
    baseDamage: 24,
    minDamage: 12,
    speed: 31,
    gravity: 31,
    straightPhaseSec: 0.05,
    falloffStartSec: 0.05,
    falloffEndSec: 0.19,
    splatRadius: 1.48,
    groundSpreadDeg: 13,
    airSpreadDeg: 18,
    bloomMaxShots: 10,
    effectiveRange: 11,
  },
  blaster: {
    id: 'blaster',
    name: 'Blaster',
    weaponClass: 'blaster',
    classLabel: 'BLASTER',
    subId: 'splat_bomb',
    specialId: 'trizooka',
    specialPoints: 180,
    desc: 'Fires explosive ink rounds: 125 direct 1-shot or 60 airburst splash around corners!',
    stats: {
      statA: { label: 'RANGE', value: 44 },
      statB: { label: 'IMPACT', value: 86 },
      statC: { label: 'FIRE RATE', value: 26 },
    },
    fireRate: 1.2,
    inkCost: 10.0,
    inkRecoveryDelay: 0.65,
    baseDamage: 125,
    minDamage: 50,
    speed: 24,
    gravity: 6,
    straightPhaseSec: 0.45,
    falloffStartSec: 0.45,
    falloffEndSec: 0.55,
    splatRadius: 2.2,
    groundSpreadDeg: 1.5,
    airSpreadDeg: 8,
    bloomMaxShots: 1,
    effectiveRange: 11.5,
    blastAirburstRange: 10.5,
    blastSplashRadius: 3.4,
    blastSplashDamage: 60,
  },
  heavy_splatling: {
    id: 'heavy_splatling',
    name: 'Heavy Splatling',
    weaponClass: 'splatling',
    classLabel: 'SPLATLING',
    subId: 'suction_bomb',
    specialId: 'ink_storm',
    specialPoints: 190,
    desc: 'Hold LMB to spin up the rotary gatling, then unleash a scorching 18/s long-range stream!',
    stats: {
      statA: { label: 'RANGE', value: 78 },
      statB: { label: 'CHARGE', value: 42 },
      statC: { label: 'FIRE RATE', value: 98 },
    },
    fireRate: 18,
    inkCost: 22.5,
    inkRecoveryDelay: 0.45,
    baseDamage: 28,
    minDamage: 14,
    speed: 44,
    gravity: 22,
    straightPhaseSec: 0.12,
    falloffStartSec: 0.12,
    falloffEndSec: 0.34,
    splatRadius: 1.28,
    groundSpreadDeg: 4.5,
    airSpreadDeg: 11,
    bloomMaxShots: 1,
    effectiveRange: 23,
    chargeTimeSec: 1.1,
    splatlingFireDuration: 2.2,
    splatlingFireRate: 18,
  },
};

export const WEAPON_KIT_LIST: WeaponKitDef[] = [
  WEAPON_KITS.splattershot,
  WEAPON_KITS.splat_roller,
  WEAPON_KITS.splat_charger,
  WEAPON_KITS.splat_dualies,
  WEAPON_KITS.slosher,
  WEAPON_KITS.aerospray,
  WEAPON_KITS.blaster,
  WEAPON_KITS.heavy_splatling,
];

export const COLOR_PRESETS: Record<ColorPresetId, ColorPair> = {
  orange_blue: {
    id: 'orange_blue',
    label: 'Orange vs Blue',
    team1: { hex: 0xff6b00, css: '#ff6b00', brightCss: '#ff9436', name: 'Neon Orange' },
    team2: { hex: 0x0077ff, css: '#0077ff', brightCss: '#38b6ff', name: 'Electric Blue' },
  },
  pink_lime: {
    id: 'pink_lime',
    label: 'Pink vs Lime',
    team1: { hex: 0xff2d88, css: '#ff2d88', brightCss: '#ff6eb0', name: 'Hot Pink' },
    team2: { hex: 0x62d900, css: '#62d900', brightCss: '#9cff38', name: 'Acid Lime' },
  },
  yellow_purple: {
    id: 'yellow_purple',
    label: 'Yellow vs Purple',
    team1: { hex: 0xf5c400, css: '#f5c400', brightCss: '#ffe84d', name: 'Sunburst Gold' },
    team2: { hex: 0x7b2cff, css: '#7b2cff', brightCss: '#ae7aff', name: 'Royal Purple' },
  },
  mint_coral: {
    id: 'mint_coral',
    label: 'Mint vs Coral',
    team1: { hex: 0x00d1a0, css: '#00d1a0', brightCss: '#4cf7ce', name: 'Seafoam Mint' },
    team2: { hex: 0xff4b4b, css: '#ff4b4b', brightCss: '#ff8585', name: 'Solar Coral' },
  },
};

export const COLOR_PRESET_LIST: ColorPair[] = [
  COLOR_PRESETS.orange_blue,
  COLOR_PRESETS.pink_lime,
  COLOR_PRESETS.yellow_purple,
  COLOR_PRESETS.mint_coral,
];

export const STAGE_PRESETS: Record<StageId, { id: StageId; name: string; subtitle: string; dualZone?: boolean }> = {
  urchin_underpass: {
    id: 'urchin_underpass',
    name: 'Urchin Underpass',
    subtitle: 'Twin alleys, courtyard bridges & dual zones',
    dualZone: true,
  },
  moray_towers: {
    id: 'moray_towers',
    name: 'Moray Towers',
    subtitle: '3-tier vertical terraces & tall ink walls',
  },
  walleye_warehouse: {
    id: 'walleye_warehouse',
    name: 'Walleye Warehouse',
    subtitle: 'Shipping containers & overhead grates',
    dualZone: true,
  },
  blackbelly_skatepark: {
    id: 'blackbelly_skatepark',
    name: 'Blackbelly Skatepark',
    subtitle: 'Central spire, 4 radial ramps & bowls',
  },
  saltspray_rig: {
    id: 'saltspray_rig',
    name: 'Saltspray Rig',
    subtitle: 'Crane deck, steel catwalks & flank yards',
  },
};

export const STAGE_LIST = [
  STAGE_PRESETS.urchin_underpass,
  STAGE_PRESETS.moray_towers,
  STAGE_PRESETS.walleye_warehouse,
  STAGE_PRESETS.blackbelly_skatepark,
  STAGE_PRESETS.saltspray_rig,
];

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
  let swimCount = 0;
  let runCount = 0;
  let mainSaveCount = 0;
  let subSaveCount = 0;
  let specCount = 0;
  let resCount = 0;
  let respawnCount = 0;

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
