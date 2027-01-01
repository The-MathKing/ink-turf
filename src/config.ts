import { ColorPresetId, TeamId } from './types';
import { COLOR_PRESETS } from './loadouts';

export const TEAM_COLORS: Record<TeamId, { hex: number; css: string; brightCss: string; name: string }> = {
  0: { hex: 0xd8dde8, css: '#d8dde8', brightCss: '#eef1f8', name: 'Neutral' },
  1: { ...COLOR_PRESETS.orange_blue.team1 },
  2: { ...COLOR_PRESETS.orange_blue.team2 },
};

export function applyColorPreset(presetId: ColorPresetId): void {
  const preset = COLOR_PRESETS[presetId];
  TEAM_COLORS[1] = { ...preset.team1 };
  TEAM_COLORS[2] = { ...preset.team2 };
  if (typeof document !== 'undefined') {
    const root = document.documentElement.style;
    root.setProperty('--orange', preset.team1.css);
    root.setProperty('--orange-glow', preset.team1.brightCss);
    root.setProperty('--blue', preset.team2.css);
    root.setProperty('--blue-glow', preset.team2.brightCss);
  }
}

export const ARENA_CONFIG = {
  size: 80, // Full-sized 80x80 Splatoon stage (-40 to +40)
  halfSize: 40,
  floorCanvasRes: 1024,
  floorGridRes: 256, // ~0.31m per grid cell
  wallCanvasPxPerMeter: 40,
  wallGridCellsPerMeter: 3,
  orangeSpawn: { x: 0, y: 0.6, z: 33 },
  blueSpawn: { x: 0, y: 0.6, z: -33 },
};

export const PLAYER_CONFIG = {
  maxHp: 100,
  hpRegenDelay: 1.5,
  hpRegenRate: 25,
  maxInk: 100,
  walkSpeed: 8.6,
  enemyInkSpeedMultiplier: 0.4,
  swimFriendlySpeedMultiplier: 1.82,
  swimUnpaintedSpeedMultiplier: 0.55,
  swimEnemySpeedMultiplier: 0.3,
  wallClimbSpeed: 9.0,
  jumpVelocity: 11.4,
  wallVaultBoostY: 8.0,
  gravity: 28,
  humanoidRadius: 0.55,
  humanoidHeight: 1.75,
  squidRadius: 0.32,
  squidHeight: 0.45,
  inkRegenSwimFriendly: 38,
  inkRegenPassive: 10,
  enemyInkDamagePerSec: 30,
  enemyInkDamageFloorHp: 50,
  respawnTime: 3.0,
  spawnArmorHp: 35,
  spawnArmorDuration: 3.5,
  squidRollMinSpeed: 8.5,
  squidRollBurstSpeed: 13.5,
  squidRollJumpVelocity: 10.6,
  squidRollArmorHp: 60,
  squidRollArmorDuration: 0.35,
  squidSurgeChargeTime: 0.65,
  squidSurgeLaunchVelY: 17,
  squidSurgeArmorHp: 60,
  squidSurgeArmorDuration: 0.35,
};

export const WEAPON_CONFIG = {
  primary: {
    fireRate: 10,
    inkCost: 0.9,
    inkRecoveryDelay: 0.333,
    speed: 36,
    straightPhaseSec: 0.067,
    gravity: 28,
    baseDamage: 35,
    minDamage: 17.5,
    falloffStartSec: 0.067,
    falloffEndSec: 0.25,
    splatRadius: 1.45,
    groundSpreadDeg: 6,
    airSpreadDeg: 15,
    bloomMaxShots: 13,
    momentumInherit: 0.35,
    maxLifetime: 1.25,
    effectiveRange: 14.5,
  },
  bomb: {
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
  special: {
    pointsRequired: 180,
    shots: 3,
    durationSec: 6.0,
    fireCooldown: 0.55,
    speed: 44,
    gravity: 16,
    blastRadius: 4.1,
    splatRadius: 3.8,
    maxDamage: 150,
    deathPenaltyRatio: 0.5,
  },
  splatDeathBurstRadius: 3.8,
};

export const MATCH_CONFIG = {
  durationSeconds: 180,
  teamSize: 4,
  winBonusPoints: 1000,
};
