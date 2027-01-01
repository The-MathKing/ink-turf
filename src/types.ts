import * as THREE from 'three';

/** 0 = unpainted/neutral, 1 = Team A (Alpha), 2 = Team B (Bravo) */
export type TeamId = 0 | 1 | 2;

export type InkSurfaceState = 'friendly' | 'enemy' | 'neutral';

export type CharacterForm = 'humanoid' | 'squid';

export type GameModeId =
  | 'turf_war'
  | 'splat_zones'
  | 'tower_control'
  | 'rainmaker'
  | 'clam_blitz';

export type WeaponClass =
  | 'shooter'
  | 'roller'
  | 'charger'
  | 'dualies'
  | 'slosher'
  | 'blaster'
  | 'splatling'
  | 'brush';

export type WeaponKitId =
  | 'splattershot_jr'
  | 'splattershot'
  | 'tentatek_splattershot'
  | 'nzap_85'
  | 'gal_52'
  | 'aerospray'
  | 'jet_squelcher'
  | 'splat_roller'
  | 'carbon_roller'
  | 'dynamo_roller'
  | 'splat_charger'
  | 'eliter_4k'
  | 'squiffer'
  | 'splat_dualies'
  | 'dapple_dualies'
  | 'slosher'
  | 'tri_slosher'
  | 'blaster'
  | 'rapid_blaster'
  | 'heavy_splatling'
  | 'mini_splatling'
  | 'inkbrush'
  | 'octobrush';

export type SubWeaponId = 'splat_bomb' | 'suction_bomb' | 'burst_bomb' | 'curling_bomb' | 'autobomb';

export type SpecialWeaponId = 'trizooka' | 'ink_storm' | 'booyah_bomb' | 'reefslider' | 'wave_breaker';

export type StageId =
  | 'urchin_underpass'
  | 'moray_towers'
  | 'walleye_warehouse'
  | 'blackbelly_skatepark'
  | 'saltspray_rig';

export type ColorPresetId = 'orange_blue' | 'pink_lime' | 'yellow_purple' | 'mint_coral';

export type GearAbilityId =
  | 'swim_speed'
  | 'run_speed'
  | 'ink_saver_main'
  | 'ink_saver_sub'
  | 'special_charge'
  | 'ink_resistance'
  | 'quick_respawn';

export interface PlayerLoadout {
  modeId: GameModeId;
  weaponId: WeaponKitId;
  stageId: StageId;
  colorPresetId: ColorPresetId;
  gear: [GearAbilityId, GearAbilityId, GearAbilityId];
  matchDurationSec: number;
}

/**
 * Network-ready input command snapshot for any actor (local player, AI bot, or future remote client).
 */
export interface ActorInput {
  /** Forward/back axis (-1 to 1) relative to yaw */
  moveForward: number;
  /** Right/left axis (-1 to 1) relative to yaw */
  moveRight: number;
  /** Horizontal look angle in radians */
  yaw: number;
  /** Vertical look pitch in radians */
  pitch: number;
  /** Jump pressed/held */
  jump: boolean;
  /** Hold swim / squid form */
  swim: boolean;
  /** Primary fire held */
  firePrimary: boolean;
  /** Primary fire edge triggers */
  fireJustPressed?: boolean;
  fireJustReleased?: boolean;
  /** Booyah Bomb charge mash */
  booyahMash?: boolean;
  /** Explicit Dualies dodge roll trigger */
  dodgeRoll?: boolean;
  /** Sub weapon triggered */
  throwBomb: boolean;
  /** Special weapon activation triggered */
  activateSpecial?: boolean;
  /** Clam Blitz throw trigger (F) */
  throwClam?: boolean;
  /** Optional Super Jump destination */
  superJumpTargetPos?: THREE.Vector3 | null;
}

export interface BoxCollider {
  id: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  paintable: boolean;
}

export interface RampCollider {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  baseY: number;
  topY: number;
  slopeDir: '+x' | '-x' | '+z' | '-z';
}

export interface GrateCollider {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  y: number;
}

export interface WallClimbInfo {
  wallNormal: THREE.Vector3;
  topY: number;
  inkTeam: TeamId;
  box: BoxCollider;
}

export interface ArenaHit {
  point: THREE.Vector3;
  normal: THREE.Vector3;
  distance: number;
  isWall: boolean;
}

export interface TurfScoreResult {
  orangePct: number;
  bluePct: number;
  neutralPct: number;
  orangeCount: number;
  blueCount: number;
  totalCount: number;
}

export interface CombatantInfo {
  id: string;
  name: string;
  team: TeamId;
  isHuman: boolean;
  alive: boolean;
  respawnTimer: number;
  hp: number;
  maxHp: number;
  ink: number;
  form: CharacterForm;
  position: THREE.Vector3;
  yaw: number;
  pitch: number;
  kills: number;
  deaths: number;
  turfPoints: number;
  specialCharge: number;
  specialActive: boolean;
  specialShotsRemaining: number;
}
