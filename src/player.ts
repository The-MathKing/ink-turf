import * as THREE from 'three';
import {
  ActorInput,
  CharacterForm,
  CombatantInfo,
  GearAbilityId,
  InkSurfaceState,
  TeamId,
  WeaponKitId,
} from './types';
import { PLAYER_CONFIG, TEAM_COLORS, WEAPON_CONFIG } from './config';
import {
  computeGearModifiers,
  GearModifiers,
  SUB_WEAPONS,
  WEAPON_KITS,
  WeaponKitDef,
} from './loadouts';
import type { Arena } from './arena';
import type { AudioManager } from './audio';
import type { ActorSnapshot } from './network';

export type FireCallback = (
  shooter: Character,
  muzzlePos: THREE.Vector3,
  aimDir: THREE.Vector3
) => void;

export type SplatCallback = (
  victim: Character,
  attacker: Character | null
) => void;

export interface WeaponActionCallbacks {
  onShooterFire: FireCallback;
  onBlasterFire: FireCallback;
  onRainmakerFire: FireCallback;
  onRollerFlick: (shooter: Character, origin: THREE.Vector3, dir: THREE.Vector3, isVertical: boolean) => void;
  onChargerFire: (shooter: Character, origin: THREE.Vector3, dir: THREE.Vector3, chargeRatio: number) => void;
  onSlosherFire: FireCallback;
  onThrowSub: FireCallback;
  onTrizookaFire: FireCallback;
  onInkStormDeploy: FireCallback;
  onWaveBreakerDeploy: FireCallback;
  onBooyahLaunch: FireCallback;
  onReefsliderDetonate: (owner: Character, pos: THREE.Vector3) => void;
  onCrushEnemy: (victim: Character, attacker: Character, damage: number) => void;
}

export interface CharacterOptions {
  id: string;
  name: string;
  team: TeamId;
  isHuman: boolean;
  spawnPos: THREE.Vector3;
  kitId?: WeaponKitId;
  gear?: GearAbilityId[];
  scene?: THREE.Scene;
}

export class Character implements CombatantInfo {
  id: string;
  name: string;
  team: TeamId;
  isHuman: boolean;
  alive = true;
  respawnTimer = 0;
  hp: number = PLAYER_CONFIG.maxHp;
  maxHp: number = PLAYER_CONFIG.maxHp;
  ink: number = PLAYER_CONFIG.maxInk;
  form: CharacterForm = 'humanoid';
  position: THREE.Vector3;
  yaw = 0;
  pitch = 0;
  kills = 0;
  deaths = 0;
  turfPoints = 0;
  specialCharge = 0;
  specialActive = false;
  specialShotsRemaining = 0;
  specialActiveTimer = 0;

  // Equipped Loadout
  kitId: WeaponKitId;
  kit: WeaponKitDef;
  gear: GearAbilityId[];
  gearMods: GearModifiers;

  readonly meshGroup: THREE.Group;
  readonly velocity: THREE.Vector3;

  isGrounded = false;
  isClimbingWall = false;
  surfaceState: InkSurfaceState = 'neutral';
  inFriendlyInk = false;
  inEnemyInk = false;
  lastAttackerName = '';
  emptyClickCooldown = 0;
  fireCooldown = 0;
  bombCooldown = 0;
  damageFlashTimer = 0;

  // Authentic Splatoon 3 state fields
  inkLockTimer = 0;
  bombInkLock = false;
  consecutiveShots = 0;
  armorHp = 0;
  armorTimer = 0;
  armorType: 'none' | 'spawn' | 'roll' | 'surge' | 'special' = 'none';
  squidRollSpinTimer = 0;
  surgeCharge = 0;

  // Weapon-class-specific states
  isRolling = false;
  private rollPaintAccum = 0;
  private flickAnimTimer = 0;
  chargerCharge = 0;
  storedChargeTimer = 0;
  private chargerTickAccum = 0;
  dodgeRollsLeft = 2;
  dodgeRollTimer = 0;
  dodgeRollRechargeTimer = 0;
  dodgeRollDir = new THREE.Vector2();
  turretModeTimer = 0;
  private dualieSide = 1;

  // Blaster / Splatling / Ranked objective states
  splatlingCharge = 0;
  splatlingFiringTimer = 0;
  hasRainmaker = false;
  rainmakerCharge = 0;
  clamsCount = 0;
  hasPowerClam = false;
  private splatlingBarrelGroup: THREE.Group | null = null;
  private rainmakerMesh!: THREE.Group;

  // Special-specific states
  reefsliderActive = false;
  reefsliderTimer = 0;
  reefsliderEndlag = 0;
  reefsliderDir = new THREE.Vector2();
  booyahActive = false;
  booyahCharge = 0;
  booyahHoldTimer = 0;

  // Super Jump state
  isSuperJumping = false;
  private jumpStart = new THREE.Vector3();
  private jumpTarget = new THREE.Vector3();
  private jumpElapsed = 0;
  private readonly jumpDuration = 1.4;

  private surgeChargeSfxTimer = 0;
  private prevJumpHeld = false;
  private prevFireHeld = false;
  private specialNotified = false;
  private timeSinceDamage: number = PLAYER_CONFIG.hpRegenDelay;
  private timeSinceShot = 1;
  private walkPhase = 0;
  private animTime = 0;
  private climbWallNormal = new THREE.Vector3(0, 0, 1);

  // Visual sub-groups & animated parts
  private humanoidGroup!: THREE.Group;
  private squidGroup!: THREE.Group;
  private leftLegPivot!: THREE.Group;
  private rightLegPivot!: THREE.Group;
  private leftArmPivot!: THREE.Group;
  private rightArmPivot!: THREE.Group;
  private heldWeaponGroup!: THREE.Group;
  private leftHeldWeaponGroup!: THREE.Group;
  private muzzleMarker!: THREE.Object3D;
  private leftMuzzleMarker!: THREE.Object3D;
  private inkLiquidMesh!: THREE.Mesh;
  private inkLiquidMat!: THREE.MeshStandardMaterial;
  private bombThresholdRingMat!: THREE.MeshStandardMaterial;
  private rippleRingOuter!: THREE.Mesh;
  private rippleRingInner!: THREE.Mesh;
  private enemySplashRing!: THREE.Mesh;
  private armorSphereMesh!: THREE.Mesh;
  private armorSphereMat!: THREE.MeshBasicMaterial;
  private trizookaMesh!: THREE.Group;
  private reefsliderMesh!: THREE.Group;
  private booyahOrbMesh!: THREE.Mesh;
  private chargerLaserLine!: THREE.Line;
  private chargerLaserMat!: THREE.LineBasicMaterial;
  private nameplateSprite: THREE.Sprite | null = null;
  private nameplateCanvas: HTMLCanvasElement | null = null;
  private teamColorMats: THREE.MeshStandardMaterial[] = [];
  private flashMaterials: { mat: THREE.MeshStandardMaterial; baseEmissive: THREE.Color; baseIntensity: number }[] = [];

  constructor(options: CharacterOptions) {
    this.id = options.id;
    this.name = options.name;
    this.team = options.team;
    this.isHuman = options.isHuman;
    this.position = options.spawnPos.clone();
    this.velocity = new THREE.Vector3();
    this.kitId = options.kitId ?? 'splattershot';
    this.kit = WEAPON_KITS[this.kitId];
    this.gear = options.gear ? [...options.gear] : ['swim_speed', 'ink_saver_main', 'special_charge'];
    this.gearMods = computeGearModifiers(this.gear);

    this.meshGroup = new THREE.Group();
    this.meshGroup.position.copy(this.position);

    this.buildCharacterMesh();
    const shadowDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.62, 20),
      new THREE.MeshBasicMaterial({ color: 0x0b1020, transparent: true, opacity: 0.28, depthWrite: false })
    );
    shadowDisc.rotation.x = -Math.PI * 0.5;
    shadowDisc.position.y = 0.03;
    this.meshGroup.add(shadowDisc);
    this.rebuildWeaponMesh();

    if (options.scene) {
      options.scene.add(this.meshGroup);
      options.scene.add(this.chargerLaserLine);
    }
  }

  public setLoadout(kitId: WeaponKitId, gear?: GearAbilityId[], refreshColors = false): void {
    this.kitId = kitId;
    this.kit = WEAPON_KITS[kitId];
    if (gear) {
      this.gear = [...gear];
      this.gearMods = computeGearModifiers(this.gear);
    }
    this.isRolling = false;
    this.chargerCharge = 0;
    this.storedChargeTimer = 0;
    this.dodgeRollsLeft = 2;
    this.turretModeTimer = 0;
    this.splatlingCharge = 0;
    this.splatlingFiringTimer = 0;
    this.rainmakerCharge = 0;
    this.splatlingBarrelGroup = null;
    this.specialActive = false;
    this.reefsliderActive = false;
    this.booyahActive = false;
    this.rebuildWeaponMesh();
    if (refreshColors) {
      this.refreshTeamColors();
    }
  }

  public refreshTeamColors(): void {
    const c = new THREE.Color(TEAM_COLORS[this.team].hex);
    const bright = new THREE.Color(TEAM_COLORS[this.team].brightCss);
    const enemyTeam: TeamId = this.team === 1 ? 2 : 1;
    const ec = new THREE.Color(TEAM_COLORS[enemyTeam].hex);

    for (const m of this.teamColorMats) {
      m.color.copy(c);
      m.emissive.copy(c);
    }
    for (const f of this.flashMaterials) {
      if (this.teamColorMats.includes(f.mat)) {
        f.baseEmissive.copy(c);
      }
    }
    this.inkLiquidMat.color.copy(c);
    this.inkLiquidMat.emissive.copy(c);
    (this.rippleRingOuter.material as THREE.MeshBasicMaterial).color.copy(bright);
    (this.rippleRingInner.material as THREE.MeshBasicMaterial).color.copy(bright);
    (this.enemySplashRing.material as THREE.MeshBasicMaterial).color.copy(ec);
    this.chargerLaserMat.color.copy(bright);
    (this.booyahOrbMesh.material as THREE.MeshBasicMaterial).color.copy(bright);
    this.redrawNameplate();
  }

  private registerFlashMaterial(mat: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
    this.flashMaterials.push({
      mat,
      baseEmissive: mat.emissive.clone(),
      baseIntensity: mat.emissiveIntensity,
    });
    return mat;
  }

  private buildCharacterMesh(): void {
    const teamColor = new THREE.Color(TEAM_COLORS[this.team].hex);
    const enemyTeam: TeamId = this.team === 1 ? 2 : 1;
    const enemyColor = new THREE.Color(TEAM_COLORS[enemyTeam].hex);

    // Glossy vinyl Splatoon ink-hair & gear material (signature Nintendo clearcoat sheen)
    const teamMat = this.registerFlashMaterial(
      new THREE.MeshPhysicalMaterial({
        color: teamColor,
        emissive: teamColor,
        emissiveIntensity: 0.16,
        roughness: 0.14,
        metalness: 0.04,
        clearcoat: 1.0,
        clearcoatRoughness: 0.08,
        flatShading: false,
      })
    );
    this.teamColorMats.push(teamMat);

    const suckerMat = this.registerFlashMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xfff3e6,
        emissive: teamColor,
        emissiveIntensity: 0.12,
        roughness: 0.35,
        flatShading: false,
      })
    );
    const darkSuitMat = this.registerFlashMaterial(
      new THREE.MeshStandardMaterial({ color: 0x1e222e, roughness: 0.55, metalness: 0.08, flatShading: false })
    );
    const slateMat = this.registerFlashMaterial(
      new THREE.MeshStandardMaterial({ color: 0x2e3446, roughness: 0.5, metalness: 0.1, flatShading: false })
    );
    const shirtMat = this.registerFlashMaterial(
      new THREE.MeshStandardMaterial({ color: 0xeef1f7, roughness: 0.48, metalness: 0.02, flatShading: false })
    );
    const soleMat = this.registerFlashMaterial(
      new THREE.MeshStandardMaterial({ color: 0xf6f7fb, roughness: 0.42, metalness: 0.02, flatShading: false })
    );
    const metalMat = this.registerFlashMaterial(
      new THREE.MeshStandardMaterial({ color: 0x454d61, roughness: 0.3, metalness: 0.65, flatShading: false })
    );
    const skinMat = this.registerFlashMaterial(
      new THREE.MeshStandardMaterial({ color: 0xffd7ba, roughness: 0.52, metalness: 0.01, flatShading: false })
    );
    const maskMat = new THREE.MeshStandardMaterial({ color: 0x12141c, roughness: 0.35, metalness: 0.05 });
    const eyeWhiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.15 });
    const irisMat = new THREE.MeshStandardMaterial({
      color: teamColor,
      emissive: teamColor,
      emissiveIntensity: 0.25,
      roughness: 0.12,
    });
    const pupilMat = new THREE.MeshStandardMaterial({ color: 0x0e1018, roughness: 0.08 });

    // Helper: build a smooth curved, tapered Splatoon hair tentacle with glossy rounded tip + underside suckers
    const makeCurvedTentacle = (
      points: THREE.Vector3[],
      baseRadius: number,
      tipRadius: number,
      addSuckers: boolean
    ): THREE.Group => {
      const grp = new THREE.Group();
      const curve = new THREE.CatmullRomCurve3(points);
      const tubularSegs = 20;
      const radialSegs = 12;
      const geo = new THREE.TubeGeometry(curve, tubularSegs, 1, radialSegs, false);
      const pos = geo.attributes.position as THREE.BufferAttribute;
      const center = new THREE.Vector3();
      const vtx = new THREE.Vector3();

      for (let i = 0; i <= tubularSegs; i++) {
        const t = i / tubularSegs;
        curve.getPointAt(t, center);
        // Classic Inkling tentacle profile: full body widening slightly toward tip, then rounding off
        const swell = Math.sin(t * Math.PI) * 0.28;
        const r = (baseRadius * (1 - t) + tipRadius * t) * (0.9 + swell);
        const capScale = t > 0.88 ? Math.max(0.18, Math.cos(((t - 0.88) / 0.12) * Math.PI * 0.45)) : 1;
        for (let j = 0; j <= radialSegs; j++) {
          const idx = i * (radialSegs + 1) + j;
          vtx.fromBufferAttribute(pos, idx);
          vtx.sub(center).multiplyScalar(r * capScale).add(center);
          pos.setXYZ(idx, vtx.x, vtx.y, vtx.z);
        }
      }
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, teamMat);
      mesh.castShadow = true;
      grp.add(mesh);

      // Rounded vinyl tip bulb
      const tipPos = curve.getPointAt(1);
      const tipBulb = new THREE.Mesh(new THREE.SphereGeometry(tipRadius * 0.92, 14, 12), teamMat);
      tipBulb.position.copy(tipPos);
      tipBulb.castShadow = true;
      grp.add(tipBulb);

      if (addSuckers) {
        const suckerGeo = new THREE.SphereGeometry(0.036, 10, 8);
        for (const st of [0.45, 0.68, 0.88]) {
          const sp = curve.getPointAt(st);
          const s = new THREE.Mesh(suckerGeo, suckerMat);
          s.position.set(sp.x, sp.y - 0.02, sp.z - 0.055);
          s.scale.set(1.0, 1.0, 0.45);
          grp.add(s);
        }
      }
      return grp;
    };

    // ===================== HUMANOID INKLING FORM =====================
    this.humanoidGroup = new THREE.Group();
    this.meshGroup.add(this.humanoidGroup);

    // Streetwear graphic jersey / hoodie torso (high contrast against neutral grey concrete)
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.245, 0.56, 20), shirtMat);
    torso.position.set(0, 0.91, 0);
    torso.scale.set(1.08, 1.0, 0.82);
    torso.castShadow = true;
    this.humanoidGroup.add(torso);

    // Dark athletic shoulder yoke & collar framing the neck
    const yoke = new THREE.Mesh(new THREE.CylinderGeometry(0.222, 0.232, 0.16, 20), darkSuitMat);
    yoke.position.set(0, 1.11, 0);
    yoke.scale.set(1.09, 1.0, 0.84);
    yoke.castShadow = true;
    this.humanoidGroup.add(yoke);

    const collarRing = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.032, 10, 20), teamMat);
    collarRing.rotation.x = Math.PI * 0.5;
    collarRing.position.set(0, 1.19, 0);
    this.humanoidGroup.add(collarRing);

    // Bold team-colored chest stripe + hem band (Splatoon varsity look)
    const chestStripe = new THREE.Mesh(new THREE.CylinderGeometry(0.226, 0.234, 0.1, 20), teamMat);
    chestStripe.position.set(0, 0.96, 0);
    chestStripe.scale.set(1.095, 1.0, 0.84);
    this.humanoidGroup.add(chestStripe);

    const hemBand = new THREE.Mesh(new THREE.CylinderGeometry(0.248, 0.242, 0.065, 20), darkSuitMat);
    hemBand.position.set(0, 0.65, 0);
    hemBand.scale.set(1.08, 1.0, 0.82);
    this.humanoidGroup.add(hemBand);

    // Fitted athletic shorts / pelvis
    const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.238, 0.255, 0.24, 20), darkSuitMat);
    pelvis.position.set(0, 0.54, 0);
    pelvis.scale.set(1.06, 1.0, 0.86);
    pelvis.castShadow = true;
    this.humanoidGroup.add(pelvis);

    const shortBand = new THREE.Mesh(new THREE.CylinderGeometry(0.257, 0.259, 0.04, 20), teamMat);
    shortBand.position.set(0, 0.45, 0);
    shortBand.scale.set(1.065, 1.0, 0.865);
    this.humanoidGroup.add(shortBand);

    // Neck
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.092, 0.14, 14), skinMat);
    neck.position.set(0, 1.21, 0);
    this.humanoidGroup.add(neck);

    // Head (classic slightly oversized stylized Nintendo proportions)
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.285, 26, 22), skinMat);
    head.position.set(0, 1.46, 0);
    head.scale.set(1.02, 0.96, 0.96);
    head.castShadow = true;
    this.humanoidGroup.add(head);

    // Pointed Inkling ears
    const earGeo = new THREE.ConeGeometry(0.068, 0.15, 12);
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(earGeo, skinMat);
      ear.position.set(side * 0.295, 1.42, 0.01);
      ear.rotation.z = -side * Math.PI * 0.46;
      ear.rotation.y = side * 0.22;
      ear.scale.set(0.65, 1.0, 1.15);
      ear.castShadow = true;
      this.humanoidGroup.add(ear);
    }

    // Iconic connected black Inkling eye-mask (curved wraparound pill, NOT a box!)
    const maskBridge = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.21, 10, 18), maskMat);
    maskBridge.rotation.z = Math.PI * 0.5;
    maskBridge.position.set(0, 1.44, -0.242);
    maskBridge.scale.set(1.0, 1.0, 0.48);
    this.humanoidGroup.add(maskBridge);

    // Expressive large Splatoon eyes with colored iris, pupil & glossy catchlight
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.066, 16, 12), eyeWhiteMat);
      eye.position.set(side * 0.095, 1.44, -0.248);
      eye.scale.set(0.95, 1.12, 0.42);
      this.humanoidGroup.add(eye);

      const iris = new THREE.Mesh(new THREE.SphereGeometry(0.044, 14, 10), irisMat);
      iris.position.set(side * 0.095, 1.438, -0.268);
      iris.scale.set(0.95, 1.1, 0.35);
      this.humanoidGroup.add(iris);

      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.025, 12, 10), pupilMat);
      pupil.position.set(side * 0.095, 1.438, -0.278);
      pupil.scale.set(0.9, 1.08, 0.35);
      this.humanoidGroup.add(pupil);

      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 8), eyeWhiteMat);
      glint.position.set(side * 0.095 - 0.016, 1.462, -0.285);
      this.humanoidGroup.add(glint);
    }

    // Glossy Inkling dome hair cap hugging the skull
    const hairCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.305, 28, 20, 0, Math.PI * 2, 0, Math.PI * 0.58),
      teamMat
    );
    hairCap.position.set(0, 1.485, 0.015);
    hairCap.rotation.x = 0.22;
    hairCap.scale.set(1.03, 0.98, 1.02);
    hairCap.castShadow = true;
    this.humanoidGroup.add(hairCap);

    // Swept side bangs framing the forehead
    this.humanoidGroup.add(
      makeCurvedTentacle(
        [
          new THREE.Vector3(-0.08, 1.71, -0.11),
          new THREE.Vector3(-0.22, 1.62, -0.21),
          new THREE.Vector3(-0.29, 1.47, -0.2),
        ],
        0.095,
        0.055,
        false
      )
    );
    this.humanoidGroup.add(
      makeCurvedTentacle(
        [
          new THREE.Vector3(0.06, 1.72, -0.1),
          new THREE.Vector3(0.21, 1.64, -0.2),
          new THREE.Vector3(0.28, 1.49, -0.21),
        ],
        0.1,
        0.058,
        false
      )
    );

    // Signature long twin Inkling back tentacles flaring slightly outward to frame the ink tank cleanly!
    this.humanoidGroup.add(
      makeCurvedTentacle(
        [
          new THREE.Vector3(-0.14, 1.63, 0.14),
          new THREE.Vector3(-0.31, 1.44, 0.26),
          new THREE.Vector3(-0.39, 1.15, 0.29),
          new THREE.Vector3(-0.36, 0.91, 0.24),
        ],
        0.115,
        0.072,
        true
      )
    );
    this.humanoidGroup.add(
      makeCurvedTentacle(
        [
          new THREE.Vector3(0.14, 1.63, 0.14),
          new THREE.Vector3(0.31, 1.44, 0.26),
          new THREE.Vector3(0.39, 1.15, 0.29),
          new THREE.Vector3(0.36, 0.91, 0.24),
        ],
        0.115,
        0.072,
        true
      )
    );
    // Center rear hair tentacle tucked cleanly above the ink tank nozzle
    this.humanoidGroup.add(
      makeCurvedTentacle(
        [
          new THREE.Vector3(0, 1.68, 0.15),
          new THREE.Vector3(0, 1.56, 0.3),
          new THREE.Vector3(0, 1.42, 0.35),
        ],
        0.105,
        0.064,
        true
      )
    );

    // Iconic Splatoon streetwear headphones over the ears
    const hpBand = new THREE.Mesh(
      new THREE.TorusGeometry(0.33, 0.032, 12, 28, Math.PI * 0.94),
      darkSuitMat
    );
    hpBand.position.set(0, 1.49, 0.0);
    hpBand.rotation.z = Math.PI * 0.03;
    this.humanoidGroup.add(hpBand);

    for (const side of [-1, 1]) {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.068, 20), slateMat);
      cup.rotation.z = Math.PI * 0.5;
      cup.position.set(side * 0.325, 1.5, 0.0);
      cup.castShadow = true;
      this.humanoidGroup.add(cup);

      const cupTrim = new THREE.Mesh(new THREE.TorusGeometry(0.082, 0.016, 10, 20), teamMat);
      cupTrim.rotation.y = Math.PI * 0.5;
      cupTrim.position.set(side * 0.36, 1.5, 0.0);
      this.humanoidGroup.add(cupTrim);
    }

    // Helper: chunky sculpted Splatoon hi-top sneaker
    const makeSneaker = (): THREE.Group => {
      const shoe = new THREE.Group();
      const midsole = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.15, 8, 14), soleMat);
      midsole.rotation.x = Math.PI * 0.5;
      midsole.scale.set(1.18, 0.62, 1.0);
      midsole.position.set(0, -0.025, -0.035);
      midsole.castShadow = true;
      shoe.add(midsole);

      const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.11, 8, 14), teamMat);
      upper.rotation.x = Math.PI * 0.5;
      upper.scale.set(1.12, 0.85, 0.92);
      upper.position.set(0, 0.015, -0.028);
      upper.castShadow = true;
      shoe.add(upper);

      const ankleCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.078, 0.08, 16), darkSuitMat);
      ankleCuff.position.set(0, 0.05, 0.015);
      shoe.add(ankleCuff);

      const toeCap = new THREE.Mesh(new THREE.SphereGeometry(0.068, 14, 10), soleMat);
      toeCap.position.set(0, 0.0, -0.115);
      toeCap.scale.set(1.08, 0.62, 0.9);
      shoe.add(toeCap);
      return shoe;
    };

    // Legs & chunky hi-top sneakers
    const legGeo = new THREE.CylinderGeometry(0.072, 0.06, 0.42, 14);
    const sockGeo = new THREE.CylinderGeometry(0.065, 0.062, 0.12, 14);

    this.leftLegPivot = new THREE.Group();
    this.leftLegPivot.position.set(-0.125, 0.48, 0);
    const leftLeg = new THREE.Mesh(legGeo, skinMat);
    leftLeg.position.set(0, -0.2, 0);
    leftLeg.castShadow = true;
    const leftSock = new THREE.Mesh(sockGeo, darkSuitMat);
    leftSock.position.set(0, -0.34, 0);
    const leftShoe = makeSneaker();
    leftShoe.position.set(0, -0.43, -0.02);
    this.leftLegPivot.add(leftLeg, leftSock, leftShoe);
    this.humanoidGroup.add(this.leftLegPivot);

    this.rightLegPivot = new THREE.Group();
    this.rightLegPivot.position.set(0.125, 0.48, 0);
    const rightLeg = new THREE.Mesh(legGeo, skinMat);
    rightLeg.position.set(0, -0.2, 0);
    rightLeg.castShadow = true;
    const rightSock = new THREE.Mesh(sockGeo, darkSuitMat);
    rightSock.position.set(0, -0.34, 0);
    const rightShoe = makeSneaker();
    rightShoe.position.set(0, -0.43, -0.02);
    this.rightLegPivot.add(rightLeg, rightSock, rightShoe);
    this.humanoidGroup.add(this.rightLegPivot);

    // Arms with short jersey sleeves, wristbands & weapon mounts
    const sleeveGeo = new THREE.CylinderGeometry(0.072, 0.068, 0.15, 14);
    const armGeo = new THREE.CylinderGeometry(0.056, 0.048, 0.34, 14);
    const bandGeo = new THREE.CylinderGeometry(0.056, 0.056, 0.055, 14);

    this.leftArmPivot = new THREE.Group();
    this.leftArmPivot.position.set(-0.295, 1.08, 0);
    const leftSleeve = new THREE.Mesh(sleeveGeo, darkSuitMat);
    leftSleeve.position.set(0, -0.04, 0);
    const leftArm = new THREE.Mesh(armGeo, skinMat);
    leftArm.position.set(0, -0.22, 0);
    leftArm.castShadow = true;
    const leftBand = new THREE.Mesh(bandGeo, teamMat);
    leftBand.position.set(0, -0.34, 0);
    this.leftArmPivot.add(leftSleeve, leftArm, leftBand);
    this.leftHeldWeaponGroup = new THREE.Group();
    this.leftHeldWeaponGroup.position.set(-0.04, -0.16, -0.28);
    this.leftArmPivot.add(this.leftHeldWeaponGroup);
    this.leftMuzzleMarker = new THREE.Object3D();
    this.leftMuzzleMarker.position.set(0, 0.01, -0.48);
    this.leftHeldWeaponGroup.add(this.leftMuzzleMarker);
    this.humanoidGroup.add(this.leftArmPivot);

    this.rightArmPivot = new THREE.Group();
    this.rightArmPivot.position.set(0.295, 1.08, 0);
    const rightSleeve = new THREE.Mesh(sleeveGeo, darkSuitMat);
    rightSleeve.position.set(0, -0.04, -0.03);
    rightSleeve.rotation.x = Math.PI * 0.38;
    const rightArm = new THREE.Mesh(armGeo, skinMat);
    rightArm.position.set(0, -0.14, -0.14);
    rightArm.rotation.x = Math.PI * 0.38;
    rightArm.castShadow = true;
    this.rightArmPivot.add(rightSleeve, rightArm);

    this.heldWeaponGroup = new THREE.Group();
    this.heldWeaponGroup.position.set(0.04, -0.16, -0.28);
    this.rightArmPivot.add(this.heldWeaponGroup);
    this.muzzleMarker = new THREE.Object3D();
    this.muzzleMarker.position.set(0, 0.01, -0.56);
    this.heldWeaponGroup.add(this.muzzleMarker);
    this.humanoidGroup.add(this.rightArmPivot);

    // ===================== DIEGETIC BACK INK TANK =====================
    const tankGroup = new THREE.Group();
    tankGroup.position.set(0, 0.94, 0.28);
    tankGroup.rotation.x = -0.06;
    const tankHeight = 0.58;
    const tankRadius = 0.132;

    // Shoulder harness straps wrapping forward into the torso
    for (const side of [-1, 1]) {
      const strap = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.022, 8, 18, Math.PI * 0.85), darkSuitMat);
      strap.position.set(side * 0.14, 1.02, 0.05);
      strap.rotation.y = Math.PI * 0.5;
      strap.rotation.z = -Math.PI * 0.05;
      this.humanoidGroup.add(strap);
    }

    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xe6f6ff,
      transparent: true,
      opacity: 0.28,
      roughness: 0.06,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      depthWrite: false,
    });
    tankGroup.add(new THREE.Mesh(new THREE.CylinderGeometry(tankRadius, tankRadius, tankHeight, 22), glassMat));
    const capGeo = new THREE.CylinderGeometry(tankRadius * 1.12, tankRadius * 1.12, 0.075, 22);
    const topCap = new THREE.Mesh(capGeo, metalMat);
    topCap.position.y = tankHeight * 0.5 + 0.02;
    const bottomCap = new THREE.Mesh(capGeo, metalMat);
    bottomCap.position.y = -tankHeight * 0.5 - 0.02;
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.042, 0.1, 12), darkSuitMat);
    nozzle.position.y = tankHeight * 0.5 + 0.08;
    tankGroup.add(topCap, bottomCap, nozzle);

    this.bombThresholdRingMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xffe44d,
      emissiveIntensity: 0.85,
      roughness: 0.2,
    });
    const thresholdRing = new THREE.Mesh(
      new THREE.TorusGeometry(tankRadius * 1.08, 0.015, 8, 24),
      this.bombThresholdRingMat
    );
    thresholdRing.rotation.x = Math.PI * 0.5;
    thresholdRing.position.y = -tankHeight * 0.5 + tankHeight * 0.7;
    tankGroup.add(thresholdRing);

    const innerHeight = tankHeight - 0.05;
    const liquidGeo = new THREE.CylinderGeometry(tankRadius * 0.84, tankRadius * 0.84, innerHeight, 18);
    liquidGeo.translate(0, innerHeight * 0.5, 0);
    this.inkLiquidMat = new THREE.MeshStandardMaterial({
      color: teamColor,
      emissive: teamColor,
      emissiveIntensity: 0.65,
      roughness: 0.15,
    });
    this.inkLiquidMesh = new THREE.Mesh(liquidGeo, this.inkLiquidMat);
    this.inkLiquidMesh.position.y = -innerHeight * 0.5;
    tankGroup.add(this.inkLiquidMesh);
    this.humanoidGroup.add(tankGroup);

    // ===================== SQUID FORM =====================
    this.squidGroup = new THREE.Group();
    this.squidGroup.visible = false;
    this.meshGroup.add(this.squidGroup);

    const squidMat = this.registerFlashMaterial(
      new THREE.MeshPhysicalMaterial({
        color: teamColor,
        emissive: teamColor,
        emissiveIntensity: 0.22,
        roughness: 0.1,
        metalness: 0.04,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
        flatShading: false,
      })
    );
    this.teamColorMats.push(squidMat);

    // Sculpted glossy streamlined squid mantle
    const mantle = new THREE.Mesh(new THREE.SphereGeometry(0.32, 22, 16), squidMat);
    mantle.scale.set(1.05, 0.42, 1.48);
    mantle.position.set(0, 0.2, -0.06);
    mantle.castShadow = true;
    this.squidGroup.add(mantle);

    // Swept iconic arrow fins on top-front
    const finShape = new THREE.Shape();
    finShape.moveTo(0, 0.42);
    finShape.quadraticCurveTo(0.42, 0.05, 0.48, -0.18);
    finShape.lineTo(0.18, -0.08);
    finShape.lineTo(0, -0.2);
    finShape.lineTo(-0.18, -0.08);
    finShape.lineTo(-0.48, -0.18);
    finShape.quadraticCurveTo(-0.42, 0.05, 0, 0.42);
    const finGeo = new THREE.ExtrudeGeometry(finShape, {
      depth: 0.065,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.025,
      bevelSegments: 3,
    });
    finGeo.rotateX(Math.PI * 0.5);
    const fins = new THREE.Mesh(finGeo, squidMat);
    fins.position.set(0, 0.22, -0.18);
    fins.castShadow = true;
    this.squidGroup.add(fins);

    // Iconic trailing squid tentacles fanning out behind
    for (const tx of [-0.2, -0.1, 0, 0.1, 0.2]) {
      const length = Math.abs(tx) < 0.05 ? 0.55 : Math.abs(tx) < 0.15 ? 0.48 : 0.4;
      const trail = makeCurvedTentacle(
        [
          new THREE.Vector3(tx * 0.9, 0.18, 0.28),
          new THREE.Vector3(tx * 1.15, 0.15, 0.28 + length * 0.55),
          new THREE.Vector3(tx * 1.35, 0.12, 0.28 + length),
        ],
        0.072,
        0.042,
        false
      );
      this.squidGroup.add(trail);
    }

    // Connected black squid eye mask + big expressive eyes
    const sMask = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.2, 8, 16), maskMat);
    sMask.rotation.z = Math.PI * 0.5;
    sMask.scale.set(1.0, 0.52, 0.95);
    sMask.position.set(0, 0.305, -0.02);
    this.squidGroup.add(sMask);

    for (const side of [-1, 1]) {
      const sEye = new THREE.Mesh(new THREE.SphereGeometry(0.075, 14, 12), eyeWhiteMat);
      sEye.position.set(side * 0.105, 0.32, -0.03);
      sEye.scale.set(0.95, 0.6, 1.05);
      this.squidGroup.add(sEye);

      const sPupil = new THREE.Mesh(new THREE.SphereGeometry(0.038, 12, 10), pupilMat);
      sPupil.position.set(side * 0.105, 0.345, -0.06);
      sPupil.scale.set(0.95, 0.55, 1.05);
      this.squidGroup.add(sPupil);
    }

    // Ripple wakes & enemy ink foot ring
    const rippleMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(TEAM_COLORS[this.team].brightCss),
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.rippleRingOuter = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.48, 20), rippleMat);
    this.rippleRingOuter.rotation.x = -Math.PI * 0.5;
    this.rippleRingOuter.position.y = 0.04;
    this.rippleRingOuter.visible = false;
    this.meshGroup.add(this.rippleRingOuter);

    this.rippleRingInner = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.28, 16), rippleMat.clone());
    this.rippleRingInner.rotation.x = -Math.PI * 0.5;
    this.rippleRingInner.position.y = 0.045;
    this.rippleRingInner.visible = false;
    this.meshGroup.add(this.rippleRingInner);

    this.enemySplashRing = new THREE.Mesh(
      new THREE.RingGeometry(0.28, 0.54, 14),
      new THREE.MeshBasicMaterial({
        color: enemyColor,
        transparent: true,
        opacity: 0.75,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.enemySplashRing.rotation.x = -Math.PI * 0.5;
    this.enemySplashRing.position.y = 0.05;
    this.enemySplashRing.visible = false;
    this.meshGroup.add(this.enemySplashRing);

    // Armor sphere
    this.armorSphereMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    this.armorSphereMesh = new THREE.Mesh(new THREE.SphereGeometry(0.95, 14, 12), this.armorSphereMat);
    this.armorSphereMesh.position.set(0, 0.92, 0);
    this.armorSphereMesh.visible = false;
    this.meshGroup.add(this.armorSphereMesh);

    // Trizooka shoulder launcher
    this.trizookaMesh = new THREE.Group();
    this.trizookaMesh.position.set(0.18, 1.38, -0.15);
    const zookaMat = new THREE.MeshStandardMaterial({ color: 0x262c3d, roughness: 0.35, metalness: 0.4, flatShading: false });
    this.trizookaMesh.add(new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.85), zookaMat));
    for (const dx of [-0.07, 0.07]) {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.95, 8), teamMat);
      barrel.rotation.x = Math.PI * 0.5;
      barrel.position.set(dx, 0.05, -0.2);
      this.trizookaMesh.add(barrel);
    }
    this.trizookaMesh.visible = false;
    this.humanoidGroup.add(this.trizookaMesh);

    // Reefslider shark float
    this.reefsliderMesh = new THREE.Group();
    const sharkBody = new THREE.Mesh(new THREE.ConeGeometry(0.55, 2.2, 8), teamMat);
    sharkBody.rotation.x = -Math.PI * 0.5;
    sharkBody.position.set(0, 0.42, -0.2);
    this.reefsliderMesh.add(sharkBody);
    const fin = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.72, 4), teamMat);
    fin.position.set(0, 0.95, 0.15);
    this.reefsliderMesh.add(fin);
    this.reefsliderMesh.visible = false;
    this.meshGroup.add(this.reefsliderMesh);

    // Golden Rainmaker Fish-Bazooka held mesh (shown when carrying Rainmaker)
    this.rainmakerMesh = new THREE.Group();
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xffd000, emissive: 0xffa800, emissiveIntensity: 0.55, metalness: 0.65, roughness: 0.22, flatShading: false });
    const rmBody = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.05, 8), goldMat);
    rmBody.rotation.x = -Math.PI * 0.5;
    rmBody.position.set(0.0, 0.05, -0.25);
    this.rainmakerMesh.add(rmBody);
    const rmBeacon = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.6, 6), new THREE.MeshBasicMaterial({ color: 0xffea00, transparent: true, opacity: 0.6 }));
    rmBeacon.position.set(0, 2.1, 0);
    this.rainmakerMesh.add(rmBeacon);
    this.rainmakerMesh.visible = false;
    this.rightArmPivot.add(this.rainmakerMesh);

    // Overhead Booyah Bomb charging orb
    this.booyahOrbMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.65, 16, 12),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(TEAM_COLORS[this.team].brightCss),
        transparent: true,
        opacity: 0.85,
      })
    );
    this.booyahOrbMesh.position.set(0, 2.7, 0);
    this.booyahOrbMesh.visible = false;
    this.meshGroup.add(this.booyahOrbMesh);

    // Charger live 3D laser sight
    this.chargerLaserMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(TEAM_COLORS[this.team].brightCss),
      transparent: true,
      opacity: 0.82,
    });
    const laserGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(0, 0, -1),
    ]);
    this.chargerLaserLine = new THREE.Line(laserGeo, this.chargerLaserMat);
    this.chargerLaserLine.visible = false;

    // Floating 3D overhead nameplate sprite (hidden for local player & submerged squids!)
    const nc = document.createElement('canvas');
    nc.width = 256;
    nc.height = 64;
    this.nameplateCanvas = nc;
    const ntex = new THREE.CanvasTexture(nc);
    ntex.colorSpace = THREE.SRGBColorSpace;
    const nmat = new THREE.SpriteMaterial({ map: ntex, transparent: true, depthTest: false });
    this.nameplateSprite = new THREE.Sprite(nmat);
    this.nameplateSprite.scale.set(2.3, 0.58, 1);
    this.nameplateSprite.position.set(0, 2.28, 0);
    this.nameplateSprite.renderOrder = 20;
    this.meshGroup.add(this.nameplateSprite);
    this.redrawNameplate();
  }

  public redrawNameplate(): void {
    if (!this.nameplateCanvas || !this.nameplateSprite) return;
    const ctx = this.nameplateCanvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, 256, 64);
    ctx.fillStyle = 'rgba(18, 22, 34, 0.82)';
    ctx.beginPath();
    ctx.roundRect(18, 10, 220, 42, 21);
    ctx.fill();
    ctx.strokeStyle = TEAM_COLORS[this.team].css;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.name.slice(0, 12), 128, 32);
    const mat = this.nameplateSprite.material as THREE.SpriteMaterial;
    if (mat.map) mat.map.needsUpdate = true;
  }

  private rebuildWeaponMesh(): void {
    // Clear existing meshes while preserving muzzle markers
    const clearExcept = (group: THREE.Group, keep: THREE.Object3D) => {
      for (let i = group.children.length - 1; i >= 0; i--) {
        const ch = group.children[i];
        if (ch !== keep) group.remove(ch);
      }
    };
    clearExcept(this.heldWeaponGroup, this.muzzleMarker);
    clearExcept(this.leftHeldWeaponGroup, this.leftMuzzleMarker);

    const accentMat = this.teamColorMats[0];
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x262c3d, roughness: 0.4, metalness: 0.3, flatShading: false });
    const yellowMat = new THREE.MeshStandardMaterial({ color: 0xffd22b, roughness: 0.32, metalness: 0.15, flatShading: false });

    const wc = this.kit.weaponClass;
    if (wc === 'shooter') {
      const bodyColor = this.kitId === 'aerospray' ? 0xc8d2e6 : 0xffd22b;
      const bodyMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.3, metalness: this.kitId === 'aerospray' ? 0.6 : 0.15, flatShading: false });
      this.heldWeaponGroup.add(new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.46), bodyMat));
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.24, 8), accentMat);
      tank.rotation.x = Math.PI * 0.5;
      tank.position.set(0, 0.11, 0.02);
      this.heldWeaponGroup.add(tank);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.28, 8), darkMat);
      barrel.rotation.x = Math.PI * 0.5;
      barrel.position.set(0, 0.01, -0.32);
      this.heldWeaponGroup.add(barrel);
      this.muzzleMarker.position.set(0, 0.01, -0.52);
    } else if (wc === 'roller') {
      // Wide iconic paint roller
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.95, 6), darkMat);
      shaft.rotation.x = Math.PI * 0.5;
      shaft.position.set(-0.22, -0.1, -0.45);
      this.heldWeaponGroup.add(shaft);
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.5, 12), accentMat);
      drum.rotation.z = Math.PI * 0.5;
      drum.position.set(-0.22, -0.1, -0.92);
      this.heldWeaponGroup.add(drum);
      this.muzzleMarker.position.set(-0.22, 0.0, -1.0);
    } else if (wc === 'charger') {
      // Long sleek sniper rifle
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.55), yellowMat);
      this.heldWeaponGroup.add(body);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.048, 0.95, 8), accentMat);
      barrel.rotation.x = Math.PI * 0.5;
      barrel.position.set(0, 0.02, -0.68);
      this.heldWeaponGroup.add(barrel);
      this.muzzleMarker.position.set(0, 0.02, -1.2);
    } else if (wc === 'dualies') {
      // Twin blasters (right + left)
      for (const grp of [this.heldWeaponGroup, this.leftHeldWeaponGroup]) {
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.13, 0.34), darkMat);
        grp.add(body);
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.2, 8), accentMat);
        cap.rotation.x = Math.PI * 0.5;
        cap.position.set(0, 0.08, -0.02);
        grp.add(cap);
      }
      this.muzzleMarker.position.set(0, 0.0, -0.34);
      this.leftMuzzleMarker.position.set(0, 0.0, -0.34);
    } else if (wc === 'slosher') {
      // Iconic red/team ink bucket
      const bucketMat = new THREE.MeshStandardMaterial({ color: 0xe82b3b, roughness: 0.3, flatShading: false });
      const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.18, 0.36, 10), bucketMat);
      bucket.rotation.x = Math.PI * 0.3;
      bucket.position.set(-0.08, -0.02, -0.22);
      this.heldWeaponGroup.add(bucket);
      const inkFill = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.06, 10), accentMat);
      inkFill.rotation.x = Math.PI * 0.3;
      inkFill.position.set(-0.08, 0.08, -0.32);
      this.heldWeaponGroup.add(inkFill);
      this.muzzleMarker.position.set(-0.08, 0.15, -0.45);
    } else if (wc === 'blaster') {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 0.44), accentMat);
      this.heldWeaponGroup.add(body);
      const flare = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.09, 0.28, 10), darkMat);
      flare.rotation.x = Math.PI * 0.5;
      flare.position.set(0, 0.02, -0.32);
      this.heldWeaponGroup.add(flare);
      this.muzzleMarker.position.set(0, 0.02, -0.5);
    } else if (wc === 'brush') {
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 1.05, 6), darkMat);
      handle.rotation.x = Math.PI * 0.5;
      handle.position.set(-0.08, -0.06, -0.45);
      this.heldWeaponGroup.add(handle);
      const bristles = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.42), accentMat);
      bristles.position.set(-0.08, -0.06, -1.0);
      this.heldWeaponGroup.add(bristles);
      this.muzzleMarker.position.set(-0.08, -0.02, -1.1);
    } else if (wc === 'splatling') {
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.36, 10), accentMat);
      tank.rotation.x = Math.PI * 0.5;
      tank.position.set(0, 0.06, 0.05);
      this.heldWeaponGroup.add(tank);
      const barrels = new THREE.Group();
      barrels.position.set(0, 0.0, -0.38);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const b = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.72, 6), darkMat);
        b.rotation.x = Math.PI * 0.5;
        b.position.set(Math.cos(a) * 0.06, Math.sin(a) * 0.06, 0);
        barrels.add(b);
      }
      this.splatlingBarrelGroup = barrels;
      this.heldWeaponGroup.add(barrels);
      this.muzzleMarker.position.set(0, 0.0, -0.78);
    }
  }

  public grantArmor(hp: number, duration: number, type: Character['armorType']): void {
    if (hp >= this.armorHp || duration >= this.armorTimer) {
      this.armorHp = hp;
      this.armorTimer = duration;
      this.armorType = type;
    }
  }

  public awardTurfPoints(cells: number, audio?: AudioManager): void {
    if (cells <= 0) return;
    const pts = cells * 0.28;
    this.turfPoints += pts;
    const spMult = this.gearMods.specialChargeMult;
    const req = this.kit.specialPoints;
    if (!this.specialActive && !this.reefsliderActive && !this.booyahActive && this.specialCharge < req) {
      this.specialCharge = Math.min(req, this.specialCharge + pts * spMult);
      if (this.specialCharge >= req && !this.specialNotified) {
        this.specialNotified = true;
        if (this.isHuman && audio) {
          audio.playSpecialReady();
        }
      }
    }
  }

  public startSuperJump(targetPos: THREE.Vector3, audio: AudioManager): void {
    if (!this.alive || this.isSuperJumping || this.reefsliderActive || this.booyahActive) return;
    this.isSuperJumping = true;
    this.jumpStart.copy(this.position);
    this.jumpTarget.copy(targetPos);
    this.jumpElapsed = 0;
    this.form = 'squid';
    this.chargerCharge = 0;
    this.isRolling = false;
    this.grantArmor(120, this.jumpDuration, 'special');
    if (this.isHuman) {
      audio.playSuperJumpLaunch();
    }
  }

  public tryActivateSpecial(audio: AudioManager, actions: WeaponActionCallbacks): boolean {
    const req = this.kit.specialPoints;
    if (
      !this.alive ||
      this.hasRainmaker ||
      this.isSuperJumping ||
      this.specialActive ||
      this.reefsliderActive ||
      this.booyahActive ||
      this.specialCharge < req
    ) {
      return false;
    }

    this.specialCharge = 0;
    this.specialNotified = false;
    // Authentic Splatoon: activating any Special refills ink tank immediately!
    this.ink = PLAYER_CONFIG.maxInk;
    this.inkLockTimer = 0;
    this.bombInkLock = false;
    this.isRolling = false;
    this.chargerCharge = 0;

    const sp = this.kit.specialId;
    if (sp === 'trizooka') {
      this.specialActive = true;
      this.specialShotsRemaining = WEAPON_CONFIG.special.shots;
      this.specialActiveTimer = WEAPON_CONFIG.special.durationSec;
      this.fireCooldown = 0.15;
      if (this.isHuman) audio.playSpecialReady();
    } else if (sp === 'ink_storm') {
      this.meshGroup.updateMatrixWorld(true);
      actions.onInkStormDeploy(this, this.getMuzzleWorldPos(), this.getAimDirection());
      audio.playInkStormDeploy();
    } else if (sp === 'wave_breaker') {
      actions.onWaveBreakerDeploy(this, this.position.clone(), this.getAimDirection());
      audio.playInkStormDeploy();
    } else if (sp === 'reefslider') {
      this.reefsliderActive = true;
      this.reefsliderTimer = 0.9;
      this.reefsliderDir.set(-Math.sin(this.yaw), -Math.cos(this.yaw));
      this.grantArmor(250, 1.0, 'special');
      audio.playReefsliderRush();
    } else if (sp === 'booyah_bomb') {
      this.booyahActive = true;
      this.booyahCharge = 0.12;
      this.booyahHoldTimer = 4.2;
      this.grantArmor(250, 4.5, 'special');
      this.position.y += 0.2;
      if (this.isHuman) audio.playBooyahShout();
    }
    return true;
  }

  public getSpreadDegrees(): number {
    if (this.turretModeTimer > 0 && this.kit.turretSpreadDeg !== undefined) {
      return this.kit.turretSpreadDeg;
    }
    const base = this.isGrounded ? this.kit.groundSpreadDeg : this.kit.airSpreadDeg;
    const bloomRatio = Math.min(1, this.consecutiveShots / Math.max(1, this.kit.bloomMaxShots));
    return base + bloomRatio * 3.5;
  }

  update(
    dt: number,
    input: ActorInput,
    arena: Arena,
    audio: AudioManager,
    actions: WeaponActionCallbacks
  ): void {
    const safeDt = Math.min(dt, 0.05);
    this.animTime += safeDt;

    this.fireCooldown = Math.max(0, this.fireCooldown - safeDt);
    this.bombCooldown = Math.max(0, this.bombCooldown - safeDt);
    this.emptyClickCooldown = Math.max(0, this.emptyClickCooldown - safeDt);
    this.damageFlashTimer = Math.max(0, this.damageFlashTimer - safeDt);
    this.squidRollSpinTimer = Math.max(0, this.squidRollSpinTimer - safeDt);
    this.flickAnimTimer = Math.max(0, this.flickAnimTimer - safeDt);
    this.dodgeRollTimer = Math.max(0, this.dodgeRollTimer - safeDt);
    this.turretModeTimer = Math.max(0, this.turretModeTimer - safeDt);
    this.reefsliderEndlag = Math.max(0, this.reefsliderEndlag - safeDt);
    this.inkLockTimer = Math.max(0, this.inkLockTimer - safeDt);
    if (this.inkLockTimer <= 0) this.bombInkLock = false;

    if (this.dodgeRollsLeft < 2) {
      this.dodgeRollRechargeTimer += safeDt;
      if (this.dodgeRollRechargeTimer >= 0.85) {
        this.dodgeRollRechargeTimer = 0;
        this.dodgeRollsLeft = Math.min(2, this.dodgeRollsLeft + 1);
      }
    }

    if (this.armorTimer > 0) {
      this.armorTimer = Math.max(0, this.armorTimer - safeDt);
      if (this.armorTimer <= 0) {
        this.armorHp = 0;
        this.armorType = 'none';
      }
    }
    if (this.specialActive) {
      this.specialActiveTimer -= safeDt;
      if (this.specialActiveTimer <= 0 || this.specialShotsRemaining <= 0) {
        this.specialActive = false;
        this.specialShotsRemaining = 0;
        this.specialActiveTimer = 0;
      }
    }
    if (this.storedChargeTimer > 0) {
      this.storedChargeTimer = Math.max(0, this.storedChargeTimer - safeDt);
      if (this.storedChargeTimer <= 0 && !input.firePrimary) {
        this.chargerCharge = 0;
      }
    }

    this.timeSinceDamage += safeDt;
    this.timeSinceShot += safeDt;
    if (this.timeSinceShot > 0.25) {
      this.consecutiveShots = Math.max(0, this.consecutiveShots - safeDt * 18);
    }

    if (!this.alive) {
      this.respawnTimer = Math.max(0, this.respawnTimer - safeDt);
      this.meshGroup.visible = false;
      this.chargerLaserLine.visible = false;
      this.prevJumpHeld = input.jump;
      this.prevFireHeld = input.firePrimary;
      if (this.isHuman) audio.playSwimLoopUpdate(false, 0);
      return;
    }

    this.meshGroup.visible = true;
    this.yaw = input.yaw;
    this.pitch = THREE.MathUtils.clamp(input.pitch, -1.25, 1.25);

    // Handle Super Jump flight
    if (this.isSuperJumping) {
      this.jumpElapsed += safeDt;
      const t = Math.min(1, this.jumpElapsed / this.jumpDuration);
      this.position.lerpVectors(this.jumpStart, this.jumpTarget, t);
      this.position.y += Math.sin(t * Math.PI) * 16;
      this.form = 'squid';
      this.squidRollSpinTimer = 0.35;
      this.updateVisuals(safeDt, arena);
      if (t >= 1) {
        this.isSuperJumping = false;
        this.position.copy(this.jumpTarget);
        arena.paintAtWorldPos(this.position, new THREE.Vector3(0, 1, 0), 1.8, this.team);
        if (this.isHuman) audio.playSuperJumpLand();
      }
      this.prevJumpHeld = input.jump;
      this.prevFireHeld = input.firePrimary;
      return;
    }

    if (input.superJumpTargetPos) {
      this.startSuperJump(input.superJumpTargetPos, audio);
      return;
    }

    // Special Activation
    if (input.activateSpecial && !this.booyahActive) {
      this.tryActivateSpecial(audio, actions);
    }

    const fireJustPressed = input.fireJustPressed ?? (input.firePrimary && !this.prevFireHeld);
    const fireJustReleased = input.fireJustReleased ?? (!input.firePrimary && this.prevFireHeld);
    const jumpJustPressed = input.jump && !this.prevJumpHeld;
    const jumpJustReleased = !input.jump && this.prevJumpHeld;

    // Handle active Reefslider rush
    if (this.reefsliderActive) {
      this.reefsliderTimer -= safeDt;
      this.position.x += this.reefsliderDir.x * 18.5 * safeDt;
      this.position.z += this.reefsliderDir.y * 18.5 * safeDt;
      const hitWall = arena.resolveHorizontalCollisions(this.position, 0.7, 1.4).hitWall;
      const gy = arena.getGroundHeight(this.position.x, this.position.z, this.position.y + 0.5, 0.5);
      this.position.y = gy;
      const p = arena.paintAtWorldPos(this.position, new THREE.Vector3(0, 1, 0), 2.1, this.team);
      this.awardTurfPoints(p, audio);
      this.updateVisuals(safeDt, arena);

      if (this.reefsliderTimer <= 0 || hitWall || fireJustPressed) {
        this.reefsliderActive = false;
        this.reefsliderEndlag = 0.42;
        actions.onReefsliderDetonate(this, this.position.clone());
      }
      this.prevJumpHeld = input.jump;
      this.prevFireHeld = input.firePrimary;
      return;
    }

    // Handle active Booyah Bomb hover & charging
    if (this.booyahActive) {
      this.booyahHoldTimer -= safeDt;
      const targetHoverY = arena.getGroundHeight(this.position.x, this.position.z, this.position.y + 5, 0.4) + 4.4;
      this.position.y += (targetHoverY - this.position.y) * Math.min(1, safeDt * 6);
      // Automatic teammate Booyah charge + mashing Space/Q
      this.booyahCharge = Math.min(1, this.booyahCharge + safeDt * 0.44);
      if (input.booyahMash || jumpJustPressed || input.activateSpecial) {
        this.booyahCharge = Math.min(1, this.booyahCharge + 0.14);
        if (this.isHuman) audio.playBooyahShout();
      }
      this.updateVisuals(safeDt, arena);

      if ((this.booyahCharge >= 1 && fireJustPressed) || this.booyahHoldTimer <= 0) {
        this.booyahActive = false;
        this.armorHp = 0;
        this.armorTimer = 0;
        this.meshGroup.updateMatrixWorld(true);
        actions.onBooyahLaunch(this, this.position.clone().add(new THREE.Vector3(0, 2.2, 0)), this.getAimDirection());
        audio.playBombThrow();
      }
      this.prevJumpHeld = input.jump;
      this.prevFireHeld = input.firePrimary;
      return;
    }

    // Camera-relative horizontal movement
    const forwardX = -Math.sin(this.yaw);
    const forwardZ = -Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);

    let moveX = forwardX * input.moveForward + rightX * input.moveRight;
    let moveZ = forwardZ * input.moveForward + rightZ * input.moveRight;
    const moveMag = Math.hypot(moveX, moveZ);
    if (moveMag > 1) {
      moveX /= moveMag;
      moveZ /= moveMag;
    }
    const moveDirX = moveMag > 0.001 ? moveX / Math.max(moveMag, 1e-4) : 0;
    const moveDirZ = moveMag > 0.001 ? moveZ / Math.max(moveMag, 1e-4) : 0;

    // Sample ink under feet
    const floorTeam = arena.sampleFloorInk(this.position.x, this.position.z, this.position.y);
    this.inFriendlyInk = floorTeam === this.team;
    this.inEnemyInk = floorTeam !== 0 && floorTeam !== this.team;
    this.surfaceState = this.inFriendlyInk ? 'friendly' : this.inEnemyInk ? 'enemy' : 'neutral';

    // Form switch
    const prevForm = this.form;
    this.form = input.swim ? 'squid' : 'humanoid';
    if (prevForm !== 'squid' && this.form === 'squid') {
      this.isRolling = false;
      // Charger Charge Hold!
      if (this.kit.weaponClass === 'charger' && this.chargerCharge >= 0.96 && this.inFriendlyInk) {
        this.storedChargeTimer = this.kit.chargeHoldSec ?? 1.25;
      } else if (this.kit.weaponClass === 'charger') {
        this.chargerCharge = 0;
      }
      if (this.isHuman) audio.playSwimStart();
    }

    const canRegenInk = this.inkLockTimer <= 0;
    const wasClimbing = this.isClimbingWall;
    this.isClimbingWall = false;
    let targetSpeed = PLAYER_CONFIG.walkSpeed * this.gearMods.runSpeedMult;
    let triggeredSquidRoll = false;
    let triggeredSquidSurge = false;

    if (this.reefsliderEndlag > 0) {
      targetSpeed *= 0.25;
    }

    if (this.form === 'squid') {
      if (moveMag > 0.1) {
        const wallInfo = arena.sampleWallInk(this.position.x, this.position.y + 0.5, this.position.z, moveDirX, moveDirZ);
        if (wallInfo && wallInfo.inkTeam === this.team) {
          this.isClimbingWall = true;
          this.climbWallNormal.copy(wallInfo.wallNormal);

          if (input.jump && this.position.y < wallInfo.topY - 0.5) {
            this.velocity.y = 0.2;
            this.surgeCharge = Math.min(1, this.surgeCharge + safeDt / PLAYER_CONFIG.squidSurgeChargeTime);
            this.surgeChargeSfxTimer -= safeDt;
            if (this.isHuman && this.surgeChargeSfxTimer <= 0 && this.surgeCharge < 1) {
              audio.playSquidSurgeCharge();
              this.surgeChargeSfxTimer = 0.12;
            }
          } else if (jumpJustReleased && this.surgeCharge >= 0.92) {
            this.velocity.y = PLAYER_CONFIG.squidSurgeLaunchVelY;
            this.grantArmor(PLAYER_CONFIG.squidSurgeArmorHp, PLAYER_CONFIG.squidSurgeArmorDuration, 'surge');
            this.surgeCharge = 0;
            this.squidRollSpinTimer = 0.36;
            triggeredSquidSurge = true;
            if (this.isHuman) audio.playSquidSurgeBurst();
          } else {
            this.surgeCharge = Math.max(0, this.surgeCharge - safeDt * 3);
            this.velocity.y = PLAYER_CONFIG.wallClimbSpeed * this.gearMods.swimSpeedMult;
          }

          if (canRegenInk) {
            this.ink = Math.min(PLAYER_CONFIG.maxInk, this.ink + PLAYER_CONFIG.inkRegenSwimFriendly * safeDt);
          }

          if (this.position.y >= wallInfo.topY - 0.25) {
            this.velocity.y = triggeredSquidSurge ? PLAYER_CONFIG.wallVaultBoostY * 1.35 : PLAYER_CONFIG.wallVaultBoostY;
            this.position.y = Math.max(this.position.y, wallInfo.topY + 0.05);
            this.position.x -= wallInfo.wallNormal.x * 0.48;
            this.position.z -= wallInfo.wallNormal.z * 0.48;
            this.isClimbingWall = false;
            this.surgeCharge = 0;
          }
        }
      }
      if (!this.isClimbingWall && wasClimbing) this.surgeCharge = 0;

      if (this.inFriendlyInk) {
        targetSpeed = PLAYER_CONFIG.walkSpeed * PLAYER_CONFIG.swimFriendlySpeedMultiplier * this.gearMods.swimSpeedMult;
        if (!this.isClimbingWall && canRegenInk) {
          this.ink = Math.min(PLAYER_CONFIG.maxInk, this.ink + PLAYER_CONFIG.inkRegenSwimFriendly * safeDt);
        }

        if (jumpJustPressed && this.isGrounded && !this.isClimbingWall && moveMag > 0.25) {
          const curSpeed = Math.hypot(this.velocity.x, this.velocity.z);
          if (curSpeed >= PLAYER_CONFIG.squidRollMinSpeed) {
            const dot = (this.velocity.x / curSpeed) * moveDirX + (this.velocity.z / curSpeed) * moveDirZ;
            if (dot < -0.17) {
              triggeredSquidRoll = true;
              this.velocity.x = moveDirX * PLAYER_CONFIG.squidRollBurstSpeed;
              this.velocity.z = moveDirZ * PLAYER_CONFIG.squidRollBurstSpeed;
              this.velocity.y = PLAYER_CONFIG.squidRollJumpVelocity;
              this.isGrounded = false;
              this.squidRollSpinTimer = 0.4;
              this.grantArmor(PLAYER_CONFIG.squidRollArmorHp, PLAYER_CONFIG.squidRollArmorDuration, 'roll');
              if (this.isHuman) audio.playSquidRoll();
            }
          }
        }
      } else if (this.inEnemyInk) {
        targetSpeed = PLAYER_CONFIG.walkSpeed * (PLAYER_CONFIG.swimEnemySpeedMultiplier + this.gearMods.enemyInkSpeedBonus * 0.5);
        this.applyEnemyInkTickDamage(safeDt);
      } else {
        targetSpeed = PLAYER_CONFIG.walkSpeed * PLAYER_CONFIG.swimUnpaintedSpeedMultiplier;
      }
    } else {
      this.surgeCharge = 0;
      if (this.inEnemyInk) {
        targetSpeed = PLAYER_CONFIG.walkSpeed * (PLAYER_CONFIG.enemyInkSpeedMultiplier + this.gearMods.enemyInkSpeedBonus);
        this.applyEnemyInkTickDamage(safeDt);
      }
      if (this.isRolling) {
        targetSpeed = Math.min(targetSpeed, this.kit.rollSpeed ?? 7.4);
      }
      if (this.kit.weaponClass === 'charger' && input.firePrimary && this.chargerCharge > 0) {
        targetSpeed *= 0.45;
      }
      if (this.kit.weaponClass === 'splatling' && input.firePrimary && this.splatlingCharge > 0 && this.splatlingFiringTimer <= 0) {
        targetSpeed *= 0.62;
      }
      if (this.hasRainmaker) {
        targetSpeed *= 0.88;
      }
      if (canRegenInk && !this.isRolling) {
        this.ink = Math.min(PLAYER_CONFIG.maxInk, this.ink + PLAYER_CONFIG.inkRegenPassive * safeDt);
      }
    }

    // Dualies Dodge Roll!
    let didDualiesRoll = false;
    if (
      this.kit.weaponClass === 'dualies' &&
      this.form === 'humanoid' &&
      this.dodgeRollsLeft > 0 &&
      this.dodgeRollTimer <= 0 &&
      (input.dodgeRoll || (jumpJustPressed && input.firePrimary && moveMag > 0.25))
    ) {
      const rollCost = (this.kit.dodgeRollInkCost ?? 7) * this.gearMods.mainInkCostMult;
      if (this.ink >= rollCost) {
        this.ink -= rollCost;
        this.dodgeRollsLeft -= 1;
        this.dodgeRollRechargeTimer = 0;
        this.dodgeRollTimer = 0.2;
        this.turretModeTimer = 0.9;
        this.dodgeRollDir.set(moveDirX || forwardX, moveDirZ || forwardZ).normalize();
        didDualiesRoll = true;
        if (this.isHuman) audio.playDualiesRoll();
      }
    }

    if (this.dodgeRollTimer > 0) {
      this.velocity.x = this.dodgeRollDir.x * 21;
      this.velocity.z = this.dodgeRollDir.y * 21;
    } else if (!triggeredSquidRoll) {
      const desiredVx = moveX * targetSpeed;
      const desiredVz = moveZ * targetSpeed;
      const accel = this.squidRollSpinTimer > 0.15 ? 4 : this.isGrounded ? 18 : 9;
      const blend = Math.min(1, safeDt * accel);
      this.velocity.x += (desiredVx - this.velocity.x) * blend;
      this.velocity.z += (desiredVz - this.velocity.z) * blend;
    }

    // Standard Jump
    if (input.jump && this.isGrounded && !this.isClimbingWall && !triggeredSquidRoll && !didDualiesRoll) {
      this.velocity.y = PLAYER_CONFIG.jumpVelocity;
      this.isGrounded = false;
      if (this.isHuman) audio.playJump();
    }

    if (!this.isClimbingWall) {
      this.velocity.y -= PLAYER_CONFIG.gravity * safeDt;
    }

    this.position.x += this.velocity.x * safeDt;
    this.position.z += this.velocity.z * safeDt;
    this.position.y += this.velocity.y * safeDt;

    const radius = this.form === 'squid' ? PLAYER_CONFIG.squidRadius : PLAYER_CONFIG.humanoidRadius;
    const height = this.form === 'squid' ? PLAYER_CONFIG.squidHeight : PLAYER_CONFIG.humanoidHeight;
    arena.resolveHorizontalCollisions(this.position, radius, height);

    const groundY = arena.getGroundHeight(this.position.x, this.position.z, this.position.y, radius, this.form === 'squid');
    if (!this.isClimbingWall && this.position.y <= groundY) {
      this.position.y = groundY;
      if (this.velocity.y < 0) this.velocity.y = 0;
      this.isGrounded = true;
    } else {
      this.isGrounded = false;
    }

    if (this.timeSinceDamage >= PLAYER_CONFIG.hpRegenDelay && this.hp < this.maxHp && !this.inEnemyInk) {
      const mult = this.form === 'squid' && (this.inFriendlyInk || this.isClimbingWall) ? 2.4 : 1.0;
      this.hp = Math.min(this.maxHp, this.hp + PLAYER_CONFIG.hpRegenRate * mult * safeDt);
    }

    this.updateVisuals(safeDt, arena);

    // Weapon Logic (Humanoid form only)
    if (this.form === 'humanoid' && this.reefsliderEndlag <= 0) {
      if (this.specialActive && this.specialShotsRemaining > 0) {
        if (input.firePrimary && this.fireCooldown <= 0) {
          this.specialShotsRemaining -= 1;
          this.fireCooldown = WEAPON_CONFIG.special.fireCooldown;
          this.timeSinceShot = 0;
          this.meshGroup.updateMatrixWorld(true);
          actions.onTrizookaFire(this, this.getMuzzleWorldPos(), this.getAimDirection());
          audio.playTrizookaFire();
          if (this.specialShotsRemaining <= 0) {
            this.specialActive = false;
            this.specialActiveTimer = 0;
          }
        }
      } else {
        this.updateMainWeapon(safeDt, input, fireJustPressed, fireJustReleased, arena, audio, actions);
      }

      // Sub Weapon
      if (input.throwBomb && this.bombCooldown <= 0 && !this.specialActive && !this.hasRainmaker) {
        const subDef = SUB_WEAPONS[this.kit.subId];
        const cost = subDef.inkCost * this.gearMods.subInkCostMult;
        if (this.ink >= cost) {
          this.ink = Math.max(0, this.ink - cost);
          this.bombCooldown = 0.45;
          this.inkLockTimer = subDef.inkLockSec;
          this.bombInkLock = subDef.inkLockSec >= 0.7;
          this.timeSinceShot = 0;
          this.meshGroup.updateMatrixWorld(true);
          actions.onThrowSub(this, this.getMuzzleWorldPos(), this.getAimDirection());
          audio.playBombThrow();
        } else if (this.emptyClickCooldown <= 0) {
          if (this.isHuman) audio.playEmptyClick();
          this.emptyClickCooldown = 0.28;
        }
      }
    }

    // Update Charger 3D Laser Sight
    this.updateChargerLaser(arena);

    this.prevJumpHeld = input.jump;
    this.prevFireHeld = input.firePrimary;

    if (this.isHuman) {
      const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
      const maxSwimSpeed = PLAYER_CONFIG.walkSpeed * PLAYER_CONFIG.swimFriendlySpeedMultiplier;
      const swimmingFriendly = this.form === 'squid' && (this.inFriendlyInk || this.isClimbingWall);
      audio.playSwimLoopUpdate(swimmingFriendly, this.isClimbingWall ? 0.85 : Math.min(1, horizSpeed / maxSwimSpeed));
    }
  }

  private updateMainWeapon(
    dt: number,
    input: ActorInput,
    fireJustPressed: boolean,
    fireJustReleased: boolean,
    arena: Arena,
    audio: AudioManager,
    actions: WeaponActionCallbacks
  ): void {
    const wc = this.kit.weaponClass;
    const costMult = this.gearMods.mainInkCostMult;

    // Rainmaker carrier overrides main weapon with chargeable Rainmaker Tornado Blast!
    if (this.hasRainmaker) {
      if (input.firePrimary) {
        this.rainmakerCharge = Math.min(1, this.rainmakerCharge + dt / 0.65);
      } else if (fireJustReleased && this.rainmakerCharge >= 0.45 && this.fireCooldown <= 0) {
        this.fireCooldown = 0.5;
        this.rainmakerCharge = 0;
        this.meshGroup.updateMatrixWorld(true);
        actions.onRainmakerFire(this, this.getMuzzleWorldPos(), this.getAimDirection());
        audio.playTrizookaFire();
      } else {
        this.rainmakerCharge = Math.max(0, this.rainmakerCharge - dt * 2.5);
      }
      return;
    }

    if (wc === 'blaster') {
      if (input.firePrimary && this.fireCooldown <= 0) {
        const cost = this.kit.inkCost * costMult;
        if (this.ink >= cost) {
          this.ink -= cost;
          this.fireCooldown = 1 / this.kit.fireRate;
          this.inkLockTimer = Math.max(this.inkLockTimer, this.kit.inkRecoveryDelay);
          this.timeSinceShot = 0;
          this.meshGroup.updateMatrixWorld(true);
          actions.onBlasterFire(this, this.getMuzzleWorldPos(), this.getAimDirection());
          audio.playTrizookaFire();
        } else if (this.emptyClickCooldown <= 0) {
          if (this.isHuman) audio.playEmptyClick();
          this.emptyClickCooldown = 0.28;
        }
      }
      return;
    }

    if (wc === 'splatling') {
      if (this.splatlingFiringTimer > 0) {
        this.splatlingFiringTimer = Math.max(0, this.splatlingFiringTimer - dt);
        if (this.splatlingBarrelGroup) this.splatlingBarrelGroup.rotation.z += dt * 28;
        if (this.fireCooldown <= 0) {
          this.fireCooldown = 1 / (this.kit.splatlingFireRate ?? 18);
          this.timeSinceShot = 0;
          this.meshGroup.updateMatrixWorld(true);
          actions.onShooterFire(this, this.getMuzzleWorldPos(), this.getAimDirection());
          audio.playShoot(this.isHuman);
        }
      } else if (input.firePrimary && this.ink >= 5) {
        this.splatlingCharge = Math.min(1, this.splatlingCharge + dt / (this.kit.chargeTimeSec ?? 1.1));
        if (this.splatlingBarrelGroup) this.splatlingBarrelGroup.rotation.z += dt * (4 + this.splatlingCharge * 18);
      } else if (fireJustReleased && this.splatlingCharge >= 0.2) {
        const cost = this.kit.inkCost * this.splatlingCharge * costMult;
        this.ink = Math.max(0, this.ink - cost);
        this.splatlingFiringTimer = (this.kit.splatlingFireDuration ?? 2.2) * this.splatlingCharge;
        this.inkLockTimer = Math.max(this.inkLockTimer, this.kit.inkRecoveryDelay);
        this.splatlingCharge = 0;
      } else if (!input.firePrimary) {
        this.splatlingCharge = Math.max(0, this.splatlingCharge - dt * 2.5);
      }
      return;
    }

    if (wc === 'shooter' || wc === 'dualies') {
      if (input.firePrimary && this.fireCooldown <= 0) {
        const cost = this.kit.inkCost * costMult;
        if (this.ink >= cost) {
          this.ink = Math.max(0, this.ink - cost);
          const rate = this.turretModeTimer > 0 && this.kit.turretFireRate ? this.kit.turretFireRate : this.kit.fireRate;
          this.fireCooldown = 1 / rate;
          this.inkLockTimer = Math.max(this.inkLockTimer, this.kit.inkRecoveryDelay);
          this.timeSinceShot = 0;
          this.consecutiveShots = Math.min(this.kit.bloomMaxShots, this.consecutiveShots + 1);
          this.meshGroup.updateMatrixWorld(true);
          const muzzle = wc === 'dualies' && (this.dualieSide *= -1) < 0 ? this.getLeftMuzzleWorldPos() : this.getMuzzleWorldPos();
          actions.onShooterFire(this, muzzle, this.getAimDirection());
          audio.playShoot(this.isHuman);
        } else if (this.emptyClickCooldown <= 0) {
          if (this.isHuman) audio.playEmptyClick();
          this.emptyClickCooldown = 0.28;
        }
      }
    } else if (wc === 'roller' || wc === 'brush') {
      if ((fireJustPressed || (wc === 'brush' && input.firePrimary && !this.isRolling)) && this.fireCooldown <= 0) {
        const cost = this.kit.inkCost * costMult;
        if (this.ink >= cost) {
          this.ink -= cost;
          this.fireCooldown = 1 / this.kit.fireRate;
          this.inkLockTimer = Math.max(this.inkLockTimer, this.kit.inkRecoveryDelay);
          this.flickAnimTimer = 0.28;
          this.timeSinceShot = 0;
          this.meshGroup.updateMatrixWorld(true);
          actions.onRollerFlick(this, this.getMuzzleWorldPos(), this.getAimDirection(), !this.isGrounded);
          audio.playRollerFlick(!this.isGrounded);
        } else if (this.emptyClickCooldown <= 0) {
          if (this.isHuman) audio.playEmptyClick();
          this.emptyClickCooldown = 0.28;
        }
      }
      // Hold LMB on ground after flick startup -> Roll wide ink carpet!
      if (input.firePrimary && this.isGrounded && this.flickAnimTimer <= 0.06 && this.ink > 0.5) {
        this.isRolling = true;
        const drain = (this.kit.rollInkPerSec ?? 5.5) * costMult * dt;
        this.ink = Math.max(0, this.ink - drain);
        this.timeSinceShot = 0;
        this.rollPaintAccum += dt;
        if (this.rollPaintAccum >= 0.065) {
          this.rollPaintAccum = 0;
          const fx = -Math.sin(this.yaw);
          const fz = -Math.cos(this.yaw);
          const rx = Math.cos(this.yaw);
          const rz = -Math.sin(this.yaw);
          const center = new THREE.Vector3(this.position.x + fx * 1.1, this.position.y, this.position.z + fz * 1.1);
          const left = center.clone().add(new THREE.Vector3(-rx * 0.72, 0, -rz * 0.72));
          const right = center.clone().add(new THREE.Vector3(rx * 0.72, 0, rz * 0.72));
          const cells = arena.paintLine(left, right, 0.95, this.team);
          this.awardTurfPoints(cells, audio);
        }
      } else {
        this.isRolling = false;
      }
    } else if (wc === 'charger') {
      if (input.firePrimary && this.fireCooldown <= 0) {
        const chargeTime = this.kit.chargeTimeSec ?? 1.0;
        if (this.storedChargeTimer > 0) {
          this.chargerCharge = 1.0;
        } else {
          const prev = this.chargerCharge;
          this.chargerCharge = Math.min(1, this.chargerCharge + dt / chargeTime);
          this.chargerTickAccum += dt;
          if (this.isHuman && this.chargerCharge < 1 && this.chargerTickAccum >= 0.14) {
            this.chargerTickAccum = 0;
            audio.playChargerTick(this.chargerCharge);
          } else if (this.isHuman && prev < 1 && this.chargerCharge >= 1) {
            audio.playChargerTick(1.0);
          }
        }
      } else if (fireJustReleased && this.chargerCharge > 0.05) {
        const cost = THREE.MathUtils.lerp(this.kit.minChargeInkCost ?? 2.25, this.kit.inkCost, this.chargerCharge) * costMult;
        if (this.ink >= cost) {
          this.ink -= cost;
          this.fireCooldown = 0.25;
          this.inkLockTimer = Math.max(this.inkLockTimer, this.kit.inkRecoveryDelay);
          this.timeSinceShot = 0;
          this.meshGroup.updateMatrixWorld(true);
          actions.onChargerFire(this, this.getMuzzleWorldPos(), this.getAimDirection(), this.chargerCharge);
          audio.playChargerShot(this.chargerCharge >= 0.96);
        } else if (this.isHuman) {
          audio.playEmptyClick();
        }
        this.chargerCharge = 0;
        this.storedChargeTimer = 0;
      }
    } else if (wc === 'slosher') {
      if (input.firePrimary && this.fireCooldown <= 0) {
        const cost = this.kit.inkCost * costMult;
        if (this.ink >= cost) {
          this.ink -= cost;
          this.fireCooldown = 1 / this.kit.fireRate;
          this.inkLockTimer = Math.max(this.inkLockTimer, this.kit.inkRecoveryDelay);
          this.flickAnimTimer = 0.28;
          this.timeSinceShot = 0;
          this.meshGroup.updateMatrixWorld(true);
          actions.onSlosherFire(this, this.getMuzzleWorldPos(), this.getAimDirection());
          audio.playSlosherSplash();
        } else if (this.emptyClickCooldown <= 0) {
          if (this.isHuman) audio.playEmptyClick();
          this.emptyClickCooldown = 0.28;
        }
      }
    }
  }

  private updateChargerLaser(arena: Arena): void {
    const show =
      this.alive &&
      this.form === 'humanoid' &&
      this.kit.weaponClass === 'charger' &&
      !this.specialActive &&
      this.chargerCharge > 0.08;
    this.chargerLaserLine.visible = show;
    if (!show) return;

    this.meshGroup.updateMatrixWorld(true);
    const start = this.getMuzzleWorldPos();
    const len = THREE.MathUtils.lerp(9, this.kit.beamLength ?? 30, this.chargerCharge);
    const end = start.clone().addScaledVector(this.getAimDirection(), len);
    const hit = arena.raycastSegment(start, end);
    const finalEnd = hit ? hit.point : end;
    const posAttr = this.chargerLaserLine.geometry.getAttribute('position') as THREE.BufferAttribute;
    posAttr.setXYZ(0, start.x, start.y, start.z);
    posAttr.setXYZ(1, finalEnd.x, finalEnd.y, finalEnd.z);
    posAttr.needsUpdate = true;
    this.chargerLaserMat.opacity = this.chargerCharge >= 0.96 ? 1.0 : 0.45 + this.chargerCharge * 0.45;
  }

  private applyEnemyInkTickDamage(dt: number): void {
    const floor = this.gearMods.enemyInkFloorHp;
    if (this.hp > floor) {
      this.hp = Math.max(floor, this.hp - PLAYER_CONFIG.enemyInkDamagePerSec * dt);
      this.timeSinceDamage = 0;
    }
  }

  private updateVisuals(dt: number, _arena?: Arena): void {
    this.meshGroup.position.copy(this.position);
    this.meshGroup.rotation.set(0, this.yaw, 0);

    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    const isSquid = this.form === 'squid' && !this.reefsliderActive && !this.booyahActive;

    this.humanoidGroup.visible = !isSquid;
    this.squidGroup.visible = isSquid;
    this.reefsliderMesh.visible = this.reefsliderActive;
    this.booyahOrbMesh.visible = this.booyahActive;
    if (this.booyahActive) {
      const s = 0.6 + this.booyahCharge * 1.9 + Math.sin(this.animTime * 22) * 0.08;
      this.booyahOrbMesh.scale.setScalar(s);
    }

    // Diegetic Ink Tank fill & white ink lock
    const inkRatio = THREE.MathUtils.clamp(this.ink / PLAYER_CONFIG.maxInk, 0, 1);
    this.inkLiquidMesh.visible = inkRatio > 0.01;
    this.inkLiquidMesh.scale.y = Math.max(0.01, inkRatio);
    const subDef = SUB_WEAPONS[this.kit.subId];
    const bombReady = this.ink >= subDef.inkCost * this.gearMods.subInkCostMult;
    this.bombThresholdRingMat.emissiveIntensity = bombReady ? 0.75 + Math.sin(this.animTime * 8) * 0.35 : 0.25;
    if (this.bombInkLock) {
      this.inkLiquidMat.color.setHex(0xffffff);
      this.inkLiquidMat.emissive.setHex(0xd8e4ff);
      this.inkLiquidMat.emissiveIntensity = 0.55 + Math.sin(this.animTime * 22) * 0.25;
    } else {
      this.inkLiquidMat.color.setHex(TEAM_COLORS[this.team].hex);
      this.inkLiquidMat.emissive.setHex(TEAM_COLORS[this.team].hex);
      this.inkLiquidMat.emissiveIntensity = bombReady ? 0.85 : 0.45;
    }

    this.trizookaMesh.visible = this.specialActive && this.kit.specialId === 'trizooka' && !isSquid;
    if (this.nameplateSprite) {
      // Hide nameplate on local player and on submerged enemy squids (authentic stealth!)
      const submerged = isSquid && this.inFriendlyInk;
      this.nameplateSprite.visible = !this.isHuman && this.alive && !submerged;
    }
    this.heldWeaponGroup.visible = !this.hasRainmaker;
    this.leftHeldWeaponGroup.visible = !this.hasRainmaker;
    this.rainmakerMesh.visible = this.hasRainmaker && !isSquid;

    this.armorSphereMesh.visible = this.armorHp > 0 && this.armorTimer > 0;
    if (this.armorSphereMesh.visible) {
      const s = isSquid ? 0.65 : 1.0 + Math.sin(this.animTime * 20) * 0.05;
      this.armorSphereMesh.scale.setScalar(s);
      this.armorSphereMesh.position.y = isSquid ? 0.35 : 0.92;
      this.armorSphereMat.color.setHex(this.armorType === 'spawn' ? 0xffffff : 0x7ef7ff);
      this.armorSphereMat.opacity = this.armorType === 'spawn' ? 0.26 : 0.42;
    }

    if (!isSquid) {
      if (this.isGrounded && horizSpeed > 0.4) {
        this.walkPhase += dt * horizSpeed * 1.65;
        const swing = Math.sin(this.walkPhase) * 0.55;
        this.leftLegPivot.rotation.x = swing;
        this.rightLegPivot.rotation.x = -swing;
        this.leftArmPivot.rotation.x = -swing * 0.5;
        this.humanoidGroup.position.y = Math.abs(Math.sin(this.walkPhase)) * 0.07;
      } else {
        this.leftLegPivot.rotation.x *= 0.8;
        this.rightLegPivot.rotation.x *= 0.8;
        this.leftArmPivot.rotation.x *= 0.8;
        this.humanoidGroup.position.y *= 0.8;
      }

      if (this.isRolling) {
        this.rightArmPivot.rotation.x = -0.58;
      } else if (this.flickAnimTimer > 0) {
        this.rightArmPivot.rotation.x = -0.9 + (1 - this.flickAnimTimer / 0.28) * 1.5;
      } else {
        this.rightArmPivot.rotation.x = THREE.MathUtils.clamp(this.pitch * 0.65, -0.6, 0.6);
      }

      if (this.kit.weaponClass === 'dualies') {
        this.leftArmPivot.rotation.x = this.rightArmPivot.rotation.x;
      }

      if (this.inEnemyInk) {
        this.humanoidGroup.rotation.z = Math.sin(this.animTime * 18) * 0.08;
        this.humanoidGroup.rotation.x = 0.06;
      } else {
        this.humanoidGroup.rotation.z = 0;
        this.humanoidGroup.rotation.x = this.dodgeRollTimer > 0 ? 0.45 : 0;
      }

      this.rippleRingOuter.visible = false;
      this.rippleRingInner.visible = false;
    } else {
      if (this.isClimbingWall) {
        const wallYaw = Math.atan2(this.climbWallNormal.x, this.climbWallNormal.z);
        this.meshGroup.rotation.set(0, wallYaw, 0);
        this.squidGroup.rotation.set(Math.PI * 0.5, 0, 0);
        this.squidGroup.position.set(0, 0.25, -0.08);
        const surgePulse = this.surgeCharge > 0 ? 1 + this.surgeCharge * 0.25 + Math.sin(this.animTime * 30) * 0.06 : 1;
        this.squidGroup.scale.setScalar(0.72 * surgePulse);
      } else if (this.squidRollSpinTimer > 0 || this.isSuperJumping) {
        const spin = this.animTime * 18;
        this.squidGroup.rotation.set(spin, 0, spin * 0.4);
        this.squidGroup.position.set(0, 0.32, 0);
        this.squidGroup.scale.setScalar(1.05);
      } else if (this.inFriendlyInk) {
        this.squidGroup.rotation.set(0, 0, Math.sin(this.animTime * 16) * 0.08);
        this.squidGroup.position.set(0, -0.14, 0);
        this.squidGroup.scale.set(0.68, 0.42, 0.78);
      } else {
        this.squidGroup.rotation.set(0, 0, Math.sin(this.animTime * 16) * 0.08);
        this.squidGroup.position.set(0, 0.02, 0);
        this.squidGroup.scale.set(1, 1, 1);
      }

      const showRipple = this.inFriendlyInk && !this.isClimbingWall && horizSpeed > 0.5;
      this.rippleRingOuter.visible = showRipple;
      this.rippleRingInner.visible = showRipple;
      if (showRipple) {
        const p1 = (this.animTime * 2.8) % 1;
        const p2 = (this.animTime * 2.8 + 0.5) % 1;
        this.rippleRingOuter.scale.set(0.7 + p1 * 1.15, 0.7 + p1 * 1.15, 1);
        (this.rippleRingOuter.material as THREE.MeshBasicMaterial).opacity = (1 - p1) * 0.75;
        this.rippleRingInner.scale.set(0.6 + p2 * 1.05, 0.6 + p2 * 1.05, 1);
        (this.rippleRingInner.material as THREE.MeshBasicMaterial).opacity = (1 - p2) * 0.75;
      }
    }

    this.enemySplashRing.visible = this.inEnemyInk && this.isGrounded;
    if (this.enemySplashRing.visible) {
      const s = 0.85 + Math.sin(this.animTime * 14) * 0.18;
      this.enemySplashRing.scale.set(s, s, 1);
    }

    const flashing = this.damageFlashTimer > 0;
    for (const entry of this.flashMaterials) {
      if (flashing) {
        entry.mat.emissive.setHex(0xffffff);
        entry.mat.emissiveIntensity = 0.85;
      } else {
        entry.mat.emissive.copy(entry.baseEmissive);
        entry.mat.emissiveIntensity = entry.baseIntensity;
      }
    }
  }

  takeDamage(
    amount: number,
    attacker: Character | null,
    arena: Arena,
    audio: AudioManager,
    onSplat: SplatCallback
  ): boolean {
    if (!this.alive || amount <= 0 || this.isSuperJumping) return false;

    let remaining = amount;
    if (this.armorHp > 0 && this.armorTimer > 0) {
      const absorbed = Math.min(this.armorHp, remaining);
      this.armorHp -= absorbed;
      remaining -= absorbed;
      this.damageFlashTimer = 0.08;
      if (this.armorHp <= 0) {
        this.armorTimer = 0;
        this.armorType = 'none';
      }
      if (remaining <= 0) return false;
    }

    this.hp = Math.max(0, this.hp - remaining);
    this.timeSinceDamage = 0;
    this.damageFlashTimer = 0.14;
    if (attacker) this.lastAttackerName = attacker.name;

    if (this.hp <= 0) {
      this.alive = false;
      this.respawnTimer = Math.max(1.2, PLAYER_CONFIG.respawnTime + this.gearMods.respawnTimeDelta);
      this.deaths += 1;
      this.isClimbingWall = false;
      this.isRolling = false;
      this.specialActive = false;
      this.reefsliderActive = false;
      this.booyahActive = false;
      this.specialShotsRemaining = 0;
      this.surgeCharge = 0;
      this.chargerCharge = 0;
      this.storedChargeTimer = 0;
      this.specialCharge *= 1 - WEAPON_CONFIG.special.deathPenaltyRatio;
      this.specialNotified = this.specialCharge >= this.kit.specialPoints;
      this.meshGroup.visible = false;
      this.chargerLaserLine.visible = false;

      if (attacker && attacker.team !== this.team) attacker.kills += 1;

      const burstTeam: TeamId = attacker ? attacker.team : this.team === 1 ? 2 : 1;
      const painted = arena.paintAtWorldPos(this.position, new THREE.Vector3(0, 1, 0), WEAPON_CONFIG.splatDeathBurstRadius, burstTeam);
      if (attacker && attacker.team === burstTeam) attacker.awardTurfPoints(painted, audio);

      audio.playSplatKO(this.isHuman);
      onSplat(this, attacker);
      return true;
    }
    return false;
  }

  respawn(spawnPos: THREE.Vector3): void {
    this.alive = true;
    this.respawnTimer = 0;
    this.hp = this.maxHp;
    this.ink = PLAYER_CONFIG.maxInk;
    this.form = 'humanoid';
    this.position.copy(spawnPos);
    this.velocity.set(0, 0, 0);
    this.isGrounded = false;
    this.isClimbingWall = false;
    this.isRolling = false;
    this.isSuperJumping = false;
    this.surfaceState = 'neutral';
    this.inFriendlyInk = false;
    this.inEnemyInk = false;
    this.fireCooldown = 0;
    this.bombCooldown = 0;
    this.emptyClickCooldown = 0;
    this.damageFlashTimer = 0;
    this.inkLockTimer = 0;
    this.bombInkLock = false;
    this.consecutiveShots = 0;
    this.surgeCharge = 0;
    this.chargerCharge = 0;
    this.storedChargeTimer = 0;
    this.dodgeRollsLeft = 2;
    this.turretModeTimer = 0;
    this.squidRollSpinTimer = 0;
    this.specialActive = false;
    this.reefsliderActive = false;
    this.booyahActive = false;
    this.specialShotsRemaining = 0;
    this.specialActiveTimer = 0;
    this.grantArmor(PLAYER_CONFIG.spawnArmorHp, PLAYER_CONFIG.spawnArmorDuration, 'spawn');
    this.timeSinceDamage = PLAYER_CONFIG.hpRegenDelay;
    this.timeSinceShot = 1;
    this.meshGroup.visible = true;
    this.updateVisuals(0);
  }

  getHitbox(): { center: THREE.Vector3; radius: number; height: number } {
    const radius = this.form === 'squid' ? PLAYER_CONFIG.squidRadius : PLAYER_CONFIG.humanoidRadius;
    const height = this.form === 'squid' ? PLAYER_CONFIG.squidHeight : PLAYER_CONFIG.humanoidHeight;
    return {
      center: new THREE.Vector3(this.position.x, this.position.y + height * 0.5, this.position.z),
      radius,
      height,
    };
  }

  getMuzzleWorldPos(): THREE.Vector3 {
    const worldPos = new THREE.Vector3();
    if (this.muzzleMarker) {
      this.muzzleMarker.getWorldPosition(worldPos);
      return worldPos;
    }
    return new THREE.Vector3(this.position.x, this.position.y + 1.05, this.position.z);
  }

  getLeftMuzzleWorldPos(): THREE.Vector3 {
    const worldPos = new THREE.Vector3();
    if (this.leftMuzzleMarker) {
      this.leftMuzzleMarker.getWorldPosition(worldPos);
      return worldPos;
    }
    return this.getMuzzleWorldPos();
  }

  getAimDirection(): THREE.Vector3 {
    const cosPitch = Math.cos(this.pitch);
    return new THREE.Vector3(-Math.sin(this.yaw) * cosPitch, Math.sin(this.pitch), -Math.cos(this.yaw) * cosPitch).normalize();
  }

  reset(spawnPos: THREE.Vector3): void {
    this.kills = 0;
    this.deaths = 0;
    this.turfPoints = 0;
    this.specialCharge = 0;
    this.specialNotified = false;
    this.lastAttackerName = '';
    this.respawn(spawnPos);
  }

  public toNetworkSnapshot(): ActorSnapshot {
    return {
      id: this.id,
      x: Number(this.position.x.toFixed(2)),
      y: Number(this.position.y.toFixed(2)),
      z: Number(this.position.z.toFixed(2)),
      vx: Number(this.velocity.x.toFixed(2)),
      vy: Number(this.velocity.y.toFixed(2)),
      vz: Number(this.velocity.z.toFixed(2)),
      yaw: Number(this.yaw.toFixed(3)),
      pitch: Number(this.pitch.toFixed(3)),
      hp: Math.round(this.hp),
      ink: Math.round(this.ink),
      form: this.form,
      alive: this.alive,
      respawnTimer: Number(this.respawnTimer.toFixed(2)),
      kills: this.kills,
      deaths: this.deaths,
      turfPoints: Number(this.turfPoints.toFixed(1)),
      specialCharge: Number(this.specialCharge.toFixed(1)),
      specialActive: this.specialActive,
      specialShotsRemaining: this.specialShotsRemaining,
      isRolling: this.isRolling,
      chargerCharge: Number(this.chargerCharge.toFixed(2)),
      storedChargeTimer: Number(this.storedChargeTimer.toFixed(2)),
      turretModeTimer: Number(this.turretModeTimer.toFixed(2)),
      booyahActive: this.booyahActive,
      booyahCharge: Number(this.booyahCharge.toFixed(2)),
      reefsliderActive: this.reefsliderActive,
      isSuperJumping: this.isSuperJumping,
      armorHp: Math.round(this.armorHp),
      armorTimer: Number(this.armorTimer.toFixed(2)),
      armorType: this.armorType,
      inFriendlyInk: this.inFriendlyInk,
      inEnemyInk: this.inEnemyInk,
      isClimbingWall: this.isClimbingWall,
      bombInkLock: this.bombInkLock,
      lastAttackerName: this.lastAttackerName,
      hasRainmaker: this.hasRainmaker,
      clamsCount: this.clamsCount,
      hasPowerClam: this.hasPowerClam,
      splatlingCharge: Number(this.splatlingCharge.toFixed(2)),
      rainmakerCharge: Number(this.rainmakerCharge.toFixed(2)),
    };
  }

  public applyNetworkSnapshot(
    snap: ActorSnapshot,
    dt: number,
    arena: Arena,
    isLocalPlayer: boolean
  ): void {
    this.animTime += dt;
    const targetPos = new THREE.Vector3(snap.x, snap.y, snap.z);
    if (this.position.distanceTo(targetPos) > 6.5 || !this.alive) {
      this.position.copy(targetPos);
    } else {
      this.position.lerp(targetPos, Math.min(1, dt * 16));
    }
    this.velocity.set(snap.vx, snap.vy, snap.vz);
    if (!isLocalPlayer) {
      this.yaw = snap.yaw;
      this.pitch = snap.pitch;
    }
    this.hp = snap.hp;
    this.ink = snap.ink;
    this.form = snap.form;
    this.alive = snap.alive;
    this.respawnTimer = snap.respawnTimer;
    this.kills = snap.kills;
    this.deaths = snap.deaths;
    this.turfPoints = snap.turfPoints;
    this.specialCharge = snap.specialCharge;
    this.specialActive = snap.specialActive;
    this.specialShotsRemaining = snap.specialShotsRemaining;
    this.isRolling = snap.isRolling;
    this.chargerCharge = snap.chargerCharge;
    this.storedChargeTimer = snap.storedChargeTimer;
    this.turretModeTimer = snap.turretModeTimer;
    this.booyahActive = snap.booyahActive;
    this.booyahCharge = snap.booyahCharge;
    this.reefsliderActive = snap.reefsliderActive;
    this.isSuperJumping = snap.isSuperJumping;
    this.armorHp = snap.armorHp;
    this.armorTimer = snap.armorTimer;
    this.armorType = snap.armorType;
    this.inFriendlyInk = snap.inFriendlyInk;
    this.inEnemyInk = snap.inEnemyInk;
    this.isClimbingWall = snap.isClimbingWall;
    this.bombInkLock = snap.bombInkLock;
    this.lastAttackerName = snap.lastAttackerName;
    this.hasRainmaker = Boolean(snap.hasRainmaker);
    this.clamsCount = snap.clamsCount ?? 0;
    this.hasPowerClam = Boolean(snap.hasPowerClam);
    this.splatlingCharge = snap.splatlingCharge ?? 0;
    this.rainmakerCharge = snap.rainmakerCharge ?? 0;

    this.meshGroup.visible = this.alive;
    if (this.alive) {
      this.updateVisuals(dt, arena);
      this.updateChargerLaser(arena);
    } else {
      this.chargerLaserLine.visible = false;
    }
  }

  public dispose(scene: THREE.Scene): void {
    scene.remove(this.meshGroup);
    scene.remove(this.chargerLaserLine);
  }
}
