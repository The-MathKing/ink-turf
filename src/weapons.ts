import * as THREE from 'three';
import { SubWeaponId, TeamId } from './types';
import { TEAM_COLORS, WEAPON_CONFIG } from './config';
import { SUB_WEAPONS } from './loadouts';
import type { Arena } from './arena';
import type { AudioManager } from './audio';
import type { Character, SplatCallback } from './player';

interface InkProjectile {
  mesh: THREE.Mesh;
  owner: Character;
  team: TeamId;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  age: number;
  baseDamage: number;
  minDamage: number;
  straightPhaseSec: number;
  falloffStartSec: number;
  falloffEndSec: number;
  gravity: number;
  splatRadius: number;
  shouldDrip: boolean;
  drippedMid: boolean;
  airburstAfterSec?: number;
  splashRadius?: number;
  splashDamage?: number;
  isRainmaker?: boolean;
}

interface TrizookaShot {
  group: THREE.Group;
  owner: Character;
  team: TeamId;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  age: number;
}

interface SubBomb {
  subId: SubWeaponId;
  mesh: THREE.Mesh;
  warningRing: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  owner: Character;
  team: TeamId;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  age: number;
  landed: boolean;
  stuck: boolean;
  fuseStarted: boolean;
  fuseTimer: number;
  tickAccum: number;
  trailAccum: number;
  spinAxis: THREE.Vector3;
  bumpedIds: Set<string>;
}

interface BeamTrail {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  age: number;
  lifetime: number;
}

interface InkStormCloud {
  group: THREE.Group;
  owner: Character;
  team: TeamId;
  position: THREE.Vector3;
  dirX: number;
  dirZ: number;
  age: number;
  duration: number;
  dropAccum: number;
  deployed: boolean;
  velocity: THREE.Vector3;
}

interface BooyahVortex {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  owner: Character;
  team: TeamId;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  age: number;
  exploded: boolean;
  explodeAge: number;
  paintAccum: number;
}

interface SuperJumpMarker {
  ring: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  age: number;
  duration: number;
}

interface InkParticle {
  mesh: THREE.Mesh;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  age: number;
  lifetime: number;
  initialScale: number;
}

const MAX_ACTIVE_PARTICLES = 260;

export class WeaponSystem {
  private readonly scene: THREE.Scene;
  private projectiles: InkProjectile[] = [];
  private trizookaShots: TrizookaShot[] = [];
  private bombs: SubBomb[] = [];
  private beamTrails: BeamTrail[] = [];
  private inkStorms: InkStormCloud[] = [];
  private waveBreakers: Array<{
    group: THREE.Group;
    ring: THREE.Mesh;
    ringMat: THREE.MeshBasicMaterial;
    owner: Character;
    team: TeamId;
    position: THREE.Vector3;
    age: number;
    waveIdx: number;
    waveRadius: number;
    hitIds: Set<string>;
  }> = [];
  private booyahVortices: BooyahVortex[] = [];
  private jumpMarkers: SuperJumpMarker[] = [];
  private particles: InkParticle[] = [];

  private shotCounter = 0;

  // Shared geometries & materials for 60 FPS performance
  private readonly projectileGeo: THREE.SphereGeometry;
  private readonly trizookaOrbGeo: THREE.SphereGeometry;
  private readonly splatBombGeo: THREE.TetrahedronGeometry;
  private readonly suctionBombGeo: THREE.CylinderGeometry;
  private readonly burstBombGeo: THREE.SphereGeometry;
  private readonly curlingBombGeo: THREE.CylinderGeometry;
  private readonly particleGeo: THREE.SphereGeometry;
  private readonly teamBlobMaterials: Record<TeamId, THREE.MeshStandardMaterial>;

  private readonly tmpVecA = new THREE.Vector3();
  private readonly tmpVecB = new THREE.Vector3();
  private readonly tmpUp = new THREE.Vector3(0, 1, 0);

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    this.projectileGeo = new THREE.SphereGeometry(0.17, 16, 12);
    this.trizookaOrbGeo = new THREE.SphereGeometry(0.25, 16, 12);
    this.splatBombGeo = new THREE.TetrahedronGeometry(0.28, 0);
    this.suctionBombGeo = new THREE.CylinderGeometry(0.16, 0.24, 0.36, 8);
    this.burstBombGeo = new THREE.SphereGeometry(0.2, 8, 6);
    this.curlingBombGeo = new THREE.CylinderGeometry(0.32, 0.34, 0.22, 10);
    this.particleGeo = new THREE.SphereGeometry(0.09, 10, 8);

    this.teamBlobMaterials = {
      0: this.createInkMaterial(0),
      1: this.createInkMaterial(1),
      2: this.createInkMaterial(2),
    };
  }

  public refreshTeamColors(): void {
    for (const tid of [1, 2] as TeamId[]) {
      const c = new THREE.Color(TEAM_COLORS[tid].hex);
      this.teamBlobMaterials[tid].color.copy(c);
      this.teamBlobMaterials[tid].emissive.copy(c);
    }
  }

  private createInkMaterial(team: TeamId): THREE.MeshStandardMaterial {
    const color = new THREE.Color(TEAM_COLORS[team].hex);
    return new THREE.MeshPhysicalMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.35,
      roughness: 0.06,
      metalness: 0.02,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.4,
    }) as unknown as THREE.MeshStandardMaterial;
  }

  spawnPrimaryShot(owner: Character, origin: THREE.Vector3, dir: THREE.Vector3): void {
    this.spawnShooterShot(owner, origin, dir);
  }

  spawnBlasterShot(owner: Character, origin: THREE.Vector3, dir: THREE.Vector3): void {
    const kit = owner.kit;
    const launchDir = dir.clone().normalize();
    const mesh = new THREE.Mesh(this.projectileGeo, this.teamBlobMaterials[owner.team]);
    mesh.position.copy(origin);
    mesh.scale.setScalar(1.55);
    this.scene.add(mesh);

    const speed = kit.speed || 24;
    const range = kit.blastAirburstRange ?? 10.5;
    this.projectiles.push({
      mesh,
      owner,
      team: owner.team,
      position: origin.clone(),
      velocity: launchDir.multiplyScalar(speed),
      age: 0,
      baseDamage: kit.baseDamage,
      minDamage: kit.minDamage,
      straightPhaseSec: 0.5,
      falloffStartSec: 0.5,
      falloffEndSec: 0.6,
      gravity: 5,
      splatRadius: kit.splatRadius,
      shouldDrip: false,
      drippedMid: true,
      airburstAfterSec: range / speed,
      splashRadius: kit.blastSplashRadius ?? 3.4,
      splashDamage: kit.blastSplashDamage ?? 60,
    });
  }

  spawnRainmakerTornado(owner: Character, origin: THREE.Vector3, dir: THREE.Vector3): void {
    const launchDir = dir.clone().normalize();
    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(TEAM_COLORS[owner.team].hex),
      emissive: new THREE.Color(0xffd000),
      emissiveIntensity: 0.85,
      roughness: 0.2,
    });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 8), mat);
    mesh.position.copy(origin);
    this.scene.add(mesh);

    const vel = launchDir.multiplyScalar(31);
    vel.y += 2.6;
    this.projectiles.push({
      mesh,
      owner,
      team: owner.team,
      position: origin.clone(),
      velocity: vel,
      age: 0,
      baseDamage: 180,
      minDamage: 60,
      straightPhaseSec: 0.08,
      falloffStartSec: 0.5,
      falloffEndSec: 1.0,
      gravity: 16,
      splatRadius: 4.4,
      shouldDrip: true,
      drippedMid: false,
      splashRadius: 5.2,
      splashDamage: 60,
      isRainmaker: true,
    });
  }

  spawnShooterShot(owner: Character, origin: THREE.Vector3, dir: THREE.Vector3): void {
    const kit = owner.kit;
    const spreadDeg = owner.getSpreadDegrees();
    const spreadRad = THREE.MathUtils.degToRad(spreadDeg * 0.5);
    const launchDir = dir.clone().normalize();

    const yawSpread = (Math.random() - 0.5) * 2 * spreadRad;
    const pitchSpread = (Math.random() - 0.5) * 2 * spreadRad;

    const right = this.tmpVecA.crossVectors(launchDir, this.tmpUp);
    if (right.lengthSq() < 1e-4) right.set(1, 0, 0);
    else right.normalize();
    const localUp = this.tmpVecB.crossVectors(right, launchDir).normalize();

    launchDir.addScaledVector(right, Math.tan(yawSpread));
    launchDir.addScaledVector(localUp, Math.tan(pitchSpread));
    launchDir.normalize();

    const mesh = new THREE.Mesh(this.projectileGeo, this.teamBlobMaterials[owner.team]);
    mesh.position.copy(origin);
    mesh.scale.set(0.9, 0.9, 1.65);
    this.scene.add(mesh);

    const velocity = launchDir.multiplyScalar(kit.speed);
    velocity.x += owner.velocity.x * WEAPON_CONFIG.primary.momentumInherit;
    velocity.z += owner.velocity.z * WEAPON_CONFIG.primary.momentumInherit;

    this.shotCounter++;
    this.projectiles.push({
      mesh,
      owner,
      team: owner.team,
      position: origin.clone(),
      velocity,
      age: 0,
      baseDamage: kit.baseDamage,
      minDamage: kit.minDamage,
      straightPhaseSec: kit.straightPhaseSec,
      falloffStartSec: kit.falloffStartSec,
      falloffEndSec: kit.falloffEndSec,
      gravity: kit.gravity,
      splatRadius: kit.splatRadius,
      shouldDrip: this.shotCounter % 2 === 0,
      drippedMid: false,
    });
  }

  spawnRollerFlick(
    owner: Character,
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    isVertical: boolean
  ): void {
    const baseDir = dir.clone().normalize();
    const right = new THREE.Vector3().crossVectors(baseDir, this.tmpUp);
    if (right.lengthSq() < 1e-4) right.set(1, 0, 0);
    else right.normalize();

    if (isVertical) {
      // Long narrow vertical column (5 globs)
      for (let i = 0; i < 5; i++) {
        const speed = 15 + i * 4.5;
        const vDir = baseDir.clone();
        vDir.y += 0.1 + i * 0.045;
        vDir.normalize();
        const mesh = new THREE.Mesh(this.projectileGeo, this.teamBlobMaterials[owner.team]);
        mesh.position.copy(origin);
        mesh.scale.set(1.2, 1.2, 1.5);
        this.scene.add(mesh);
        this.projectiles.push({
          mesh,
          owner,
          team: owner.team,
          position: origin.clone(),
          velocity: vDir.multiplyScalar(speed),
          age: 0,
          baseDamage: 150,
          minDamage: 40,
          straightPhaseSec: 0.06,
          falloffStartSec: 0.18,
          falloffEndSec: 0.45,
          gravity: 28,
          splatRadius: 1.75,
          shouldDrip: i % 2 === 0,
          drippedMid: false,
        });
      }
    } else {
      // Wide horizontal fan (7 globs)
      const count = 7;
      for (let i = 0; i < count; i++) {
        const frac = (i / (count - 1)) * 2 - 1; // -1..1
        const yawOff = frac * 0.42;
        const fDir = baseDir.clone().addScaledVector(right, Math.sin(yawOff));
        fDir.y += 0.14 + (1 - Math.abs(frac)) * 0.06;
        fDir.normalize();
        const spd = 21 + (1 - Math.abs(frac)) * 4;
        const mesh = new THREE.Mesh(this.projectileGeo, this.teamBlobMaterials[owner.team]);
        mesh.position.copy(origin);
        mesh.scale.set(1.35, 1.0, 1.35);
        this.scene.add(mesh);
        this.projectiles.push({
          mesh,
          owner,
          team: owner.team,
          position: origin.clone(),
          velocity: fDir.multiplyScalar(spd),
          age: 0,
          baseDamage: 150,
          minDamage: 35,
          straightPhaseSec: 0.05,
          falloffStartSec: 0.13,
          falloffEndSec: 0.34,
          gravity: 31,
          splatRadius: 1.7,
          shouldDrip: true,
          drippedMid: false,
        });
      }
    }
  }

  spawnSlosherGlob(owner: Character, origin: THREE.Vector3, dir: THREE.Vector3): void {
    const baseDir = dir.clone().normalize();
    // 4 cascading arcing globs (authentic Slosher arc over cover walls!)
    for (let i = 0; i < 4; i++) {
      const mesh = new THREE.Mesh(this.projectileGeo, this.teamBlobMaterials[owner.team]);
      mesh.position.copy(origin);
      const s = 1.65 - i * 0.24;
      mesh.scale.set(s, s, s * 1.2);
      this.scene.add(mesh);

      const vDir = baseDir.clone();
      vDir.y += 0.26 - i * 0.035;
      vDir.normalize();
      const speed = 25 - i * 4.2;

      this.projectiles.push({
        mesh,
        owner,
        team: owner.team,
        position: origin.clone(),
        velocity: vDir.multiplyScalar(speed),
        age: 0,
        baseDamage: i === 0 ? 70 : 40,
        minDamage: i === 0 ? 60 : 25,
        straightPhaseSec: 0.06,
        falloffStartSec: 0.5,
        falloffEndSec: 0.9,
        gravity: 30,
        splatRadius: i === 0 ? 1.95 : 1.4,
        shouldDrip: i < 2,
        drippedMid: false,
      });
    }
  }

  spawnChargerBeam(
    owner: Character,
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    chargeRatio: number,
    arena: Arena,
    characters: Character[],
    audio: AudioManager,
    onHitConfirm: (attacker: Character) => void,
    onSplat: SplatCallback,
    visualOnly = false
  ): void {
    const kit = owner.kit;
    const isFull = chargeRatio >= 0.98;
    const maxLen = THREE.MathUtils.lerp(9, kit.beamLength ?? 30, chargeRatio);
    const endPos = origin.clone().addScaledVector(dir, maxLen);
    const hit = arena.raycastSegment(origin, endPos);
    const finalEnd = hit ? hit.point : endPos;
    const beamLen = origin.distanceTo(finalEnd);

    // Visual glowing piercing beam trail
    const geo = new THREE.CylinderGeometry(isFull ? 0.16 : 0.09, isFull ? 0.16 : 0.09, beamLen, 8);
    geo.rotateX(Math.PI * 0.5);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(TEAM_COLORS[owner.team].brightCss),
      transparent: true,
      opacity: isFull ? 0.95 : 0.72,
    });
    const beamMesh = new THREE.Mesh(geo, mat);
    beamMesh.position.copy(origin).lerp(finalEnd, 0.5);
    beamMesh.lookAt(finalEnd);
    this.scene.add(beamMesh);
    this.beamTrails.push({
      mesh: beamMesh,
      material: mat,
      age: 0,
      lifetime: isFull ? 0.28 : 0.18,
    });

    if (hit) {
      this.spawnInkBurst(hit.point, owner.team, isFull ? 14 : 6, isFull ? 8 : 5);
    }

    if (visualOnly) return;

    // Paint continuous line beneath the beam on the arena floor
    const painted = arena.paintLine(origin, finalEnd, isFull ? 1.25 : 0.85, owner.team);
    owner.awardTurfPoints(painted, audio);

    if (hit) {
      const endPainted = arena.paintAtWorldPos(hit.point, hit.normal, isFull ? 1.55 : 0.95, owner.team);
      owner.awardTurfPoints(endPainted, audio);
    }

    // Piercing damage to ALL enemies along the beam segment
    const dmg = isFull
      ? kit.baseDamage
      : THREE.MathUtils.lerp(kit.partialMinDamage ?? 40, kit.partialMaxDamage ?? 80, chargeRatio);
    const segVec = this.tmpVecA.subVectors(finalEnd, origin);
    const segLenSq = Math.max(0.001, segVec.lengthSq());

    for (const c of characters) {
      if (!c.alive || c.team === owner.team) continue;
      const hb = c.getHitbox();
      const toC = this.tmpVecB.subVectors(hb.center, origin);
      const t = THREE.MathUtils.clamp(toC.dot(segVec) / segLenSq, 0, 1);
      const cx = origin.x + segVec.x * t;
      const cy = origin.y + segVec.y * t;
      const cz = origin.z + segVec.z * t;
      const dist = Math.hypot(cx - hb.center.x, cy - hb.center.y, cz - hb.center.z);
      if (dist <= hb.radius + (isFull ? 0.48 : 0.34)) {
        const splatted = c.takeDamage(dmg, owner, arena, audio, onSplat);
        onHitConfirm(owner);
        this.spawnInkBurst(hb.center, owner.team, splatted ? 24 : 9, 10);
      }
    }
  }

  spawnTrizookaShot(owner: Character, origin: THREE.Vector3, dir: THREE.Vector3): void {
    const group = new THREE.Group();
    const mat = this.teamBlobMaterials[owner.team];
    for (let i = 0; i < 3; i++) {
      const orb = new THREE.Mesh(this.trizookaOrbGeo, mat);
      const a = (i / 3) * Math.PI * 2;
      orb.position.set(Math.cos(a) * 0.28, Math.sin(a) * 0.28, 0);
      group.add(orb);
    }
    group.position.copy(origin);
    this.scene.add(group);

    const velocity = dir.clone().normalize().multiplyScalar(WEAPON_CONFIG.special.speed);
    velocity.y += 2.2;

    this.trizookaShots.push({
      group,
      owner,
      team: owner.team,
      position: origin.clone(),
      velocity,
      age: 0,
    });
  }

  spawnWaveBreaker(owner: Character, origin: THREE.Vector3, arena: Arena): void {
    const group = new THREE.Group();
    const gy = arena.getGroundHeight(origin.x, origin.z, origin.y + 1, 0.2);
    const col = new THREE.Color(TEAM_COLORS[owner.team].hex);
    const pylon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.42, 2.1, 8),
      new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.45, flatShading: false })
    );
    pylon.position.y = 1.05;
    group.add(pylon);
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(0.36, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    cap.position.y = 2.15;
    group.add(cap);
    group.position.set(origin.x, gy, origin.z);
    this.scene.add(group);

    const ringMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(TEAM_COLORS[owner.team].brightCss),
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.82, 1.0, 32), ringMat);
    ring.rotation.x = -Math.PI * 0.5;
    ring.position.set(origin.x, gy + 0.14, origin.z);
    this.scene.add(ring);

    this.waveBreakers.push({
      group,
      ring,
      ringMat,
      owner,
      team: owner.team,
      position: new THREE.Vector3(origin.x, gy, origin.z),
      age: 0,
      waveIdx: 0,
      waveRadius: 0.5,
      hitIds: new Set(),
    });
  }

  spawnInkStorm(owner: Character, origin: THREE.Vector3, dir: THREE.Vector3): void {
    const group = new THREE.Group();
    const cloudMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(TEAM_COLORS[owner.team].css),
      emissive: new THREE.Color(TEAM_COLORS[owner.team].css),
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 0.88,
      flatShading: false,
    });
    const puffGeo = new THREE.SphereGeometry(1.48, 16, 12);
    const offsets: [number, number, number, number][] = [
      [0, 0.1, 0, 1.38],
      [-1.75, -0.22, 0.35, 0.98],
      [1.75, -0.18, -0.3, 1.04],
      [0.2, 0.38, 1.3, 0.88],
      [-0.3, 0.28, -1.35, 0.92],
      [0.95, 0.45, 0.55, 0.78],
      [-1.0, 0.42, -0.5, 0.76],
    ];
    for (const [ox, oy, oz, s] of offsets) {
      const m = new THREE.Mesh(puffGeo, cloudMat);
      m.position.set(ox, oy, oz);
      m.scale.set(s, s * 0.74, s * 0.92);
      group.add(m);
    }
    group.scale.setScalar(0.28);
    group.position.copy(origin);
    this.scene.add(group);

    const horiz = new THREE.Vector2(dir.x, dir.z).normalize();
    const velocity = dir.clone().normalize().multiplyScalar(17);
    velocity.y += 5.5;

    this.inkStorms.push({
      group,
      owner,
      team: owner.team,
      position: origin.clone(),
      dirX: horiz.x,
      dirZ: horiz.y,
      age: 0,
      duration: 8.0,
      dropAccum: 0,
      deployed: false,
      velocity,
    });
  }

  spawnBooyahBomb(owner: Character, origin: THREE.Vector3, dir: THREE.Vector3): void {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(TEAM_COLORS[owner.team].brightCss),
      transparent: true,
      opacity: 0.85,
    });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1.3, 18, 14), mat);
    mesh.position.copy(origin);
    this.scene.add(mesh);

    const velocity = dir.clone().normalize().multiplyScalar(25);
    velocity.y += 2.5;

    this.booyahVortices.push({
      mesh,
      material: mat,
      owner,
      team: owner.team,
      position: origin.clone(),
      velocity,
      age: 0,
      exploded: false,
      explodeAge: 0,
      paintAccum: 0,
    });
  }

  detonateReefslider(
    owner: Character,
    pos: THREE.Vector3,
    arena: Arena,
    characters: Character[],
    audio: AudioManager,
    onHitConfirm: (attacker: Character) => void,
    onSplat: SplatCallback,
    visualOnly = false
  ): void {
    this.spawnInkBurst(pos, owner.team, 36, 14);
    audio.playBooyahExplode();
    if (visualOnly) return;

    const painted = arena.paintAtWorldPos(pos, new THREE.Vector3(0, 1, 0), 6.2, owner.team);
    owner.awardTurfPoints(painted, audio);

    for (const c of characters) {
      if (!c.alive || c.team === owner.team) continue;
      const dist = c.getHitbox().center.distanceTo(pos);
      if (dist <= 7.0) {
        const dmg = dist <= 4.2 ? 220 : 70;
        c.takeDamage(dmg, owner, arena, audio, onSplat);
        onHitConfirm(owner);
      }
    }
  }

  spawnSuperJumpMarker(pos: THREE.Vector3, team: TeamId, duration = 1.4): void {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(TEAM_COLORS[team].brightCss),
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.65, 1.05, 24), mat);
    ring.rotation.x = -Math.PI * 0.5;
    ring.position.set(pos.x, pos.y + 0.08, pos.z);
    this.scene.add(ring);
    this.jumpMarkers.push({ ring, material: mat, age: 0, duration });
  }

  spawnSplatBomb(owner: Character, origin: THREE.Vector3, dir: THREE.Vector3): void {
    this.spawnSubWeapon(owner, origin, dir, owner.kit.subId);
  }

  spawnSubWeapon(
    owner: Character,
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    subId: SubWeaponId
  ): void {
    const def = SUB_WEAPONS[subId];
    const color = new THREE.Color(TEAM_COLORS[owner.team].hex);
    const material = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.5,
      roughness: 0.22,
      metalness: 0.12,
      flatShading: false,
    });

    const geo =
      subId === 'suction_bomb'
        ? this.suctionBombGeo
        : subId === 'burst_bomb'
          ? this.burstBombGeo
          : subId === 'curling_bomb'
            ? this.curlingBombGeo
            : this.splatBombGeo;

    const mesh = new THREE.Mesh(geo, material);
    mesh.position.copy(origin);
    mesh.castShadow = true;
    this.scene.add(mesh);

    const ringGeo = new THREE.RingGeometry(Math.max(0.2, def.outerRadius - 0.16), def.outerRadius, 28);
    const ringMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const warningRing = new THREE.Mesh(ringGeo, ringMat);
    warningRing.rotation.x = -Math.PI * 0.5;
    warningRing.position.set(origin.x, 0.06, origin.z);
    this.scene.add(warningRing);

    const velocity = dir.clone().normalize().multiplyScalar(def.throwSpeed);
    if (subId === 'curling_bomb') {
      velocity.y = def.throwUpBoost;
    } else {
      velocity.y += def.throwUpBoost;
    }

    const spinAxis = new THREE.Vector3(
      Math.random() - 0.5,
      Math.random() - 0.5,
      Math.random() - 0.5
    ).normalize();

    this.bombs.push({
      subId,
      mesh,
      warningRing,
      material,
      owner,
      team: owner.team,
      position: origin.clone(),
      velocity,
      age: 0,
      landed: false,
      stuck: false,
      fuseStarted: subId === 'curling_bomb',
      fuseTimer: def.fuseAfterLand,
      tickAccum: 0,
      trailAccum: 0,
      spinAxis,
      bumpedIds: new Set(),
    });
  }

  spawnInkBurst(pos: THREE.Vector3, team: TeamId, count = 8, speed = 7): void {
    const mat = this.teamBlobMaterials[team];
    while (this.particles.length + count > MAX_ACTIVE_PARTICLES && this.particles.length > 0) {
      const oldest = this.particles.shift()!;
      this.scene.remove(oldest.mesh);
    }

    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.particleGeo, mat);
      const initialScale = 0.55 + Math.random() * 0.95;
      mesh.scale.setScalar(initialScale);
      mesh.position.copy(pos);
      this.scene.add(mesh);

      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.6;
      const spd = speed * (0.45 + Math.random() * 0.75);

      const velocity = new THREE.Vector3(
        Math.cos(theta) * Math.sin(phi) * spd,
        Math.cos(phi) * spd * 0.95 + 1.8,
        Math.sin(theta) * Math.sin(phi) * spd
      );

      this.particles.push({
        mesh,
        position: pos.clone(),
        velocity,
        age: 0,
        lifetime: 0.32 + Math.random() * 0.38,
        initialScale,
      });
    }
  }

  update(
    dt: number,
    arena: Arena,
    characters: Character[],
    audio: AudioManager,
    onHitConfirm: (attacker: Character) => void,
    onSplat: SplatCallback,
    visualOnly = false,
    onRainmakerShieldHit?: (pos: THREE.Vector3, dmg: number, team: TeamId, owner: Character) => boolean
  ): void {
    const safeDt = Math.min(dt, 0.05);
    const humanChar = characters.find((c) => c.isHuman) ?? null;

    this.updateProjectiles(safeDt, arena, characters, humanChar, audio, onHitConfirm, onSplat, visualOnly, onRainmakerShieldHit);
    this.updateTrizookaShots(safeDt, arena, characters, humanChar, audio, onHitConfirm, onSplat, visualOnly);
    this.updateBombs(safeDt, arena, characters, humanChar, audio, onHitConfirm, onSplat, visualOnly);
    this.updateInkStorms(safeDt, arena, characters, audio, onHitConfirm, onSplat, visualOnly);
    this.updateWaveBreakers(safeDt, arena, characters, audio, onHitConfirm, onSplat, visualOnly);
    this.updateBooyahVortices(safeDt, arena, characters, audio, onHitConfirm, onSplat, visualOnly);
    this.updateBeamTrails(safeDt);
    this.updateJumpMarkers(safeDt);
    this.updateParticles(safeDt);
  }

  private updateProjectiles(
    dt: number,
    arena: Arena,
    characters: Character[],
    humanChar: Character | null,
    audio: AudioManager,
    onHitConfirm: (attacker: Character) => void,
    onSplat: SplatCallback,
    visualOnly = false,
    onRainmakerShieldHit?: (pos: THREE.Vector3, dmg: number, team: TeamId, owner: Character) => boolean
  ): void {
    const prevPos = new THREE.Vector3();
    const nextPos = new THREE.Vector3();
    const hitPoint = new THREE.Vector3();

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const proj = this.projectiles[i];
      proj.age += dt;

      if (proj.airburstAfterSec !== undefined && proj.age >= proj.airburstAfterSec) {
        const sr = proj.splashRadius ?? 3.4;
        const sd = proj.splashDamage ?? 60;
        this.spawnInkBurst(proj.position, proj.team, 18, 10);
        audio.playBombExplode(humanChar ? humanChar.position.distanceTo(proj.position) : 0);
        if (!visualOnly) {
          const gy = arena.getGroundHeight(proj.position.x, proj.position.z, proj.position.y + 0.5, 0.1);
          const p = arena.paintAtWorldPos(new THREE.Vector3(proj.position.x, gy, proj.position.z), new THREE.Vector3(0, 1, 0), proj.splatRadius, proj.team);
          proj.owner.awardTurfPoints(p, audio);
          for (const c of characters) {
            if (!c.alive || c.team === proj.team) continue;
            if (c.getHitbox().center.distanceTo(proj.position) <= sr) {
              c.takeDamage(sd, proj.owner, arena, audio, onSplat);
              onHitConfirm(proj.owner);
            }
          }
          onRainmakerShieldHit?.(proj.position, sd, proj.team, proj.owner);
        }
        this.scene.remove(proj.mesh);
        this.projectiles.splice(i, 1);
        continue;
      }

      if (proj.age >= WEAPON_CONFIG.primary.maxLifetime || proj.position.y < -10) {
        this.scene.remove(proj.mesh);
        this.projectiles.splice(i, 1);
        continue;
      }

      prevPos.copy(proj.position);

      if (proj.age > proj.straightPhaseSec) {
        proj.velocity.y -= proj.gravity * dt;
        const drag = Math.max(0.85, 1 - dt * 1.4);
        proj.velocity.x *= drag;
        proj.velocity.z *= drag;
      }

      if (!visualOnly && proj.shouldDrip && !proj.drippedMid && proj.age >= 0.14 && proj.position.y > 0.3) {
        proj.drippedMid = true;
        const dripHit = arena.raycastSegment(
          proj.position,
          new THREE.Vector3(proj.position.x, -0.5, proj.position.z)
        );
        if (dripHit) {
          const painted = arena.paintAtWorldPos(
            dripHit.point,
            dripHit.normal,
            proj.splatRadius * 0.65,
            proj.team
          );
          proj.owner.awardTurfPoints(painted, audio);
        }
      }

      nextPos.copy(prevPos).addScaledVector(proj.velocity, dt);
      const arenaHit = arena.raycastSegment(prevPos, nextPos);
      const maxDist = arenaHit ? arenaHit.distance : prevPos.distanceTo(nextPos);

      let bestTarget: Character | null = null;
      let bestDist = maxDist;
      const segVec = this.tmpVecA.subVectors(nextPos, prevPos);
      const segLen = segVec.length();

      if (segLen > 1e-5) {
        for (const char of characters) {
          if (!char.alive || char.team === proj.team) continue;
          const hb = char.getHitbox();
          const toCenter = this.tmpVecB.subVectors(hb.center, prevPos);
          const t = THREE.MathUtils.clamp(toCenter.dot(segVec) / (segLen * segLen), 0, 1);
          const closestX = prevPos.x + segVec.x * t;
          const closestY = prevPos.y + segVec.y * t;
          const closestZ = prevPos.z + segVec.z * t;

          const dx = closestX - hb.center.x;
          const dz = closestZ - hb.center.z;
          const hitRadius = hb.radius + 0.25;
          const minY = char.position.y - 0.1;
          const maxY = char.position.y + hb.height + 0.15;

          if (dx * dx + dz * dz <= hitRadius * hitRadius && closestY >= minY && closestY <= maxY) {
            const dist = t * segLen;
            if (dist < bestDist) {
              bestDist = dist;
              bestTarget = char;
              hitPoint.set(closestX, closestY, closestZ);
            }
          }
        }
      }

      if (!visualOnly && onRainmakerShieldHit && onRainmakerShieldHit(nextPos, proj.baseDamage, proj.team, proj.owner)) {
        this.spawnInkBurst(nextPos, proj.team, 10, 7);
        this.scene.remove(proj.mesh);
        this.projectiles.splice(i, 1);
        continue;
      }

      if (bestTarget) {
        if (!visualOnly) {
          let dmg = proj.baseDamage;
          if (proj.age > proj.falloffStartSec) {
            const ft = THREE.MathUtils.clamp(
              (proj.age - proj.falloffStartSec) / Math.max(0.01, proj.falloffEndSec - proj.falloffStartSec),
              0,
              1
            );
            dmg = THREE.MathUtils.lerp(proj.baseDamage, proj.minDamage, ft);
          }

          const splatted = bestTarget.takeDamage(dmg, proj.owner, arena, audio, onSplat);
          onHitConfirm(proj.owner);
          this.spawnInkBurst(hitPoint, proj.team, splatted ? 22 : 6, splatted ? 10 : 6);
        } else {
          this.spawnInkBurst(hitPoint, proj.team, 6, 6);
        }

        this.scene.remove(proj.mesh);
        this.projectiles.splice(i, 1);
        continue;
      }

      if (arenaHit) {
        if (!visualOnly) {
          const painted = arena.paintAtWorldPos(
            arenaHit.point,
            arenaHit.normal,
            proj.splatRadius,
            proj.team
          );
          proj.owner.awardTurfPoints(painted, audio);
          if (proj.splashRadius && proj.splashDamage) {
            for (const c of characters) {
              if (!c.alive || c.team === proj.team) continue;
              if (c.getHitbox().center.distanceTo(arenaHit.point) <= proj.splashRadius) {
                c.takeDamage(proj.splashDamage, proj.owner, arena, audio, onSplat);
                onHitConfirm(proj.owner);
              }
            }
          }
        }
        if (proj.isRainmaker) {
          this.spawnInkBurst(arenaHit.point, proj.team, 26, 13);
          audio.playBombExplode(humanChar ? humanChar.position.distanceTo(arenaHit.point) : 0);
        }
        this.spawnInkBurst(arenaHit.point, proj.team, 4, 4.5);

        let vol = 0.25;
        if (humanChar) {
          const distToHuman = humanChar.position.distanceTo(arenaHit.point);
          vol = THREE.MathUtils.clamp(1 - distToHuman / 34, 0.03, 0.35);
        }
        if (proj.owner.isHuman || vol > 0.08) {
          audio.playSplat(false, vol);
        }

        this.scene.remove(proj.mesh);
        this.projectiles.splice(i, 1);
        continue;
      }

      proj.position.copy(nextPos);
      proj.mesh.position.copy(nextPos);
      if (proj.velocity.lengthSq() > 0.01) {
        this.tmpVecA.copy(nextPos).add(proj.velocity);
        proj.mesh.lookAt(this.tmpVecA);
      }
    }
  }

  private updateTrizookaShots(
    dt: number,
    arena: Arena,
    characters: Character[],
    humanChar: Character | null,
    audio: AudioManager,
    onHitConfirm: (attacker: Character) => void,
    onSplat: SplatCallback,
    visualOnly = false
  ): void {
    const prevPos = new THREE.Vector3();
    const nextPos = new THREE.Vector3();
    const sCfg = WEAPON_CONFIG.special;

    for (let i = this.trizookaShots.length - 1; i >= 0; i--) {
      const shot = this.trizookaShots[i];
      shot.age += dt;
      if (shot.age >= 2.2 || shot.position.y < -10) {
        this.scene.remove(shot.group);
        this.trizookaShots.splice(i, 1);
        continue;
      }

      prevPos.copy(shot.position);
      shot.velocity.y -= sCfg.gravity * dt;
      nextPos.copy(prevPos).addScaledVector(shot.velocity, dt);

      let directHit = false;
      for (const c of characters) {
        if (!c.alive || c.team === shot.team) continue;
        if (c.getHitbox().center.distanceTo(nextPos) < 1.15) {
          directHit = true;
          break;
        }
      }

      const arenaHit = arena.raycastSegment(prevPos, nextPos);
      if (arenaHit || directHit) {
        const hitPos = arenaHit ? arenaHit.point : nextPos;
        const hitNorm = arenaHit ? arenaHit.normal : new THREE.Vector3(0, 1, 0);

        this.spawnInkBurst(hitPos, shot.team, 30, 13);
        const distToHuman = humanChar ? humanChar.position.distanceTo(hitPos) : 0;
        audio.playBombExplode(distToHuman);

        if (!visualOnly) {
          const painted = arena.paintAtWorldPos(hitPos, hitNorm, sCfg.splatRadius, shot.team);
          shot.owner.awardTurfPoints(painted, audio);

          for (const c of characters) {
            if (!c.alive || c.team === shot.team) continue;
            const dist = c.getHitbox().center.distanceTo(hitPos);
            if (dist <= sCfg.blastRadius) {
              const dmg = THREE.MathUtils.lerp(sCfg.maxDamage, 45, dist / sCfg.blastRadius);
              c.takeDamage(dmg, shot.owner, arena, audio, onSplat);
              onHitConfirm(shot.owner);
            }
          }
        }

        this.scene.remove(shot.group);
        this.trizookaShots.splice(i, 1);
        continue;
      }

      shot.position.copy(nextPos);
      shot.group.position.copy(nextPos);
      this.tmpVecA.copy(nextPos).add(shot.velocity);
      shot.group.lookAt(this.tmpVecA);
      shot.group.rotateZ(shot.age * 16);
    }
  }

  private updateBombs(
    dt: number,
    arena: Arena,
    characters: Character[],
    humanChar: Character | null,
    audio: AudioManager,
    onHitConfirm: (attacker: Character) => void,
    onSplat: SplatCallback,
    visualOnly = false
  ): void {
    const prevPos = new THREE.Vector3();
    const nextPos = new THREE.Vector3();

    for (let i = this.bombs.length - 1; i >= 0; i--) {
      const bomb = this.bombs[i];
      const def = SUB_WEAPONS[bomb.subId];
      bomb.age += dt;

      if (bomb.subId === 'autobomb' && bomb.landed) {
        // Walk & chase nearest enemy!
        let target: Character | null = null;
        let bestD = 16;
        for (const c of characters) {
          if (!c.alive || c.team === bomb.team) continue;
          const d = c.position.distanceTo(bomb.position);
          if (d < bestD) { bestD = d; target = c; }
        }
        if (target) {
          const dx = target.position.x - bomb.position.x;
          const dz = target.position.z - bomb.position.z;
          const len = Math.max(0.1, Math.hypot(dx, dz));
          bomb.position.x += (dx / len) * 6.8 * dt;
          bomb.position.z += (dz / len) * 6.8 * dt;
          bomb.mesh.position.y = arena.getGroundHeight(bomb.position.x, bomb.position.z, bomb.position.y + 0.5, 0.2) + 0.24 + Math.abs(Math.sin(bomb.age * 16)) * 0.14;
          if (len < 1.8 && bomb.fuseTimer > 0.55) bomb.fuseTimer = 0.55;
        }
      }

      if (bomb.subId === 'curling_bomb') {
        // Curling Bomb slides smoothly along the ground, painting a swim lane & bouncing off walls!
        prevPos.copy(bomb.position);
        bomb.velocity.y -= def.gravity * dt;
        nextPos.copy(prevPos).addScaledVector(bomb.velocity, dt);

        const hit = arena.raycastSegment(prevPos, nextPos);
        if (hit && hit.isWall) {
          bomb.velocity.reflect(hit.normal);
          bomb.velocity.y = 0;
          bomb.position.copy(hit.point).addScaledVector(hit.normal, 0.36);
          audio.playCurlingSlide();
        } else {
          bomb.position.copy(nextPos);
        }

        const gy = arena.getGroundHeight(bomb.position.x, bomb.position.z, bomb.position.y + 0.5, 0.3);
        if (bomb.position.y <= gy + 0.14) {
          bomb.position.y = gy + 0.14;
          bomb.velocity.y = 0;
          bomb.trailAccum += dt;
          if (!visualOnly && bomb.trailAccum >= 0.06) {
            bomb.trailAccum = 0;
            const p = arena.paintAtWorldPos(
              new THREE.Vector3(bomb.position.x, gy, bomb.position.z),
              new THREE.Vector3(0, 1, 0),
              1.35,
              bomb.team
            );
            bomb.owner.awardTurfPoints(p, audio);
          }
        }

        // Contact bump damage (20 HP)
        if (!visualOnly) {
          for (const c of characters) {
            if (!c.alive || c.team === bomb.team || bomb.bumpedIds.has(c.id)) continue;
            if (c.position.distanceTo(bomb.position) < 1.15) {
              bomb.bumpedIds.add(c.id);
              c.takeDamage(20, bomb.owner, arena, audio, onSplat);
              onHitConfirm(bomb.owner);
            }
          }
        }
        bomb.mesh.rotation.y += dt * 10;
      } else if (!bomb.landed && !bomb.stuck) {
        prevPos.copy(bomb.position);
        bomb.velocity.y -= def.gravity * dt;
        nextPos.copy(prevPos).addScaledVector(bomb.velocity, dt);

        // Burst Bomb direct hit on enemy!
        if (bomb.subId === 'burst_bomb') {
          let hitEnemy = false;
          for (const c of characters) {
            if (!c.alive || c.team === bomb.team) continue;
            if (c.getHitbox().center.distanceTo(nextPos) < 0.85) {
              hitEnemy = true;
              break;
            }
          }
          if (hitEnemy) {
            bomb.position.copy(nextPos);
            this.detonateBomb(bomb, arena, characters, humanChar, audio, onHitConfirm, onSplat, visualOnly);
            this.removeBomb(i);
            continue;
          }
        }

        const hit = arena.raycastSegment(prevPos, nextPos);
        if (hit) {
          bomb.position.copy(hit.point).addScaledVector(hit.normal, 0.22);

          if (bomb.subId === 'burst_bomb') {
            this.detonateBomb(bomb, arena, characters, humanChar, audio, onHitConfirm, onSplat, visualOnly);
            this.removeBomb(i);
            continue;
          }

          if (bomb.subId === 'suction_bomb') {
            // Sticks to ANY surface (floor OR vertical wall!)
            bomb.stuck = true;
            bomb.landed = true;
            bomb.velocity.set(0, 0, 0);
            bomb.fuseStarted = true;
            bomb.fuseTimer = def.fuseAfterLand;
            const targetLook = bomb.position.clone().add(hit.normal);
            bomb.mesh.lookAt(targetLook);
            bomb.mesh.rotateX(Math.PI * 0.5);
            audio.playBombFuseTick();
          } else {
            // Splat Bomb: fuse starts strictly on FIRST surface contact
            if (!bomb.fuseStarted) {
              bomb.fuseStarted = true;
              bomb.fuseTimer = def.fuseAfterLand;
              bomb.tickAccum = 0;
              audio.playBombFuseTick();
            }
            if (hit.isWall || hit.normal.y < 0.5) {
              bomb.velocity.reflect(hit.normal).multiplyScalar(0.35);
            } else {
              bomb.velocity.set(0, 0, 0);
              bomb.landed = true;
            }
          }
        } else {
          bomb.position.copy(nextPos);
          bomb.mesh.rotateOnAxis(bomb.spinAxis, dt * 8.5);
        }
      }

      if (bomb.fuseStarted) {
        bomb.fuseTimer -= dt;
        bomb.tickAccum += dt;

        const dur = Math.max(0.1, def.fuseAfterLand);
        const progress = THREE.MathUtils.clamp(1 - bomb.fuseTimer / dur, 0, 1);
        const tickInterval = THREE.MathUtils.lerp(0.3, 0.08, progress);
        if (bomb.tickAccum >= tickInterval) {
          bomb.tickAccum = 0;
          audio.playBombFuseTick();
        }

        const pulseFreq = 14 + progress * 26;
        const pulse = 1 + Math.sin(bomb.age * pulseFreq) * (0.12 + progress * 0.22);
        bomb.mesh.scale.setScalar(pulse);
        bomb.material.emissiveIntensity = 0.5 + progress * 1.6 + Math.sin(bomb.age * pulseFreq) * 0.4;

        const rMat = bomb.warningRing.material as THREE.MeshBasicMaterial;
        rMat.opacity = 0.25 + progress * 0.52;
        const groundY = arena.getGroundHeight(bomb.position.x, bomb.position.z, bomb.position.y + 0.5, 0.2);
        bomb.warningRing.position.set(bomb.position.x, groundY + 0.06, bomb.position.z);
        bomb.warningRing.scale.setScalar(0.86 + Math.sin(bomb.age * pulseFreq) * 0.06);
      }

      bomb.mesh.position.copy(bomb.position);

      const shouldDetonate =
        (bomb.fuseStarted && bomb.fuseTimer <= 0) ||
        bomb.age >= def.maxFuse ||
        bomb.position.y < -10;

      if (shouldDetonate) {
        this.detonateBomb(bomb, arena, characters, humanChar, audio, onHitConfirm, onSplat, visualOnly);
        this.removeBomb(i);
      }
    }
  }

  private removeBomb(index: number): void {
    const bomb = this.bombs[index];
    this.scene.remove(bomb.mesh);
    this.scene.remove(bomb.warningRing);
    bomb.material.dispose();
    (bomb.warningRing.geometry as THREE.BufferGeometry).dispose();
    (bomb.warningRing.material as THREE.Material).dispose();
    this.bombs.splice(index, 1);
  }

  private detonateBomb(
    bomb: SubBomb,
    arena: Arena,
    characters: Character[],
    humanChar: Character | null,
    audio: AudioManager,
    onHitConfirm: (attacker: Character) => void,
    onSplat: SplatCallback,
    visualOnly = false
  ): void {
    const def = SUB_WEAPONS[bomb.subId];
    this.spawnInkBurst(
      bomb.position,
      bomb.team,
      bomb.subId === 'burst_bomb' ? 14 : 30,
      bomb.subId === 'burst_bomb' ? 9 : 12.5
    );

    const distToHuman = humanChar ? humanChar.position.distanceTo(bomb.position) : 0;
    if (bomb.subId === 'burst_bomb') {
      audio.playBurstBombPop();
    } else {
      audio.playBombExplode(distToHuman);
    }

    if (visualOnly) return;

    const painted = arena.paintAtWorldPos(
      bomb.position,
      new THREE.Vector3(0, 1, 0),
      def.splatRadius,
      bomb.team
    );
    bomb.owner.awardTurfPoints(painted, audio);

    for (const char of characters) {
      if (!char.alive || char.team === bomb.team) continue;
      const hb = char.getHitbox();
      const dist = hb.center.distanceTo(bomb.position);
      if (dist <= def.outerRadius) {
        let dmg = def.outerDamage;
        if (dist <= def.innerRadius) {
          dmg = def.innerDamage;
        } else if (def.midDamage && dist <= (def.innerRadius + def.outerRadius) * 0.5) {
          dmg = def.midDamage;
        }
        const splatted = char.takeDamage(dmg, bomb.owner, arena, audio, onSplat);
        onHitConfirm(bomb.owner);
        if (splatted) {
          this.spawnInkBurst(char.position, bomb.team, 22, 10);
        }
      }
    }
  }

  private updateInkStorms(
    dt: number,
    arena: Arena,
    characters: Character[],
    audio: AudioManager,
    onHitConfirm: (attacker: Character) => void,
    onSplat: SplatCallback,
    visualOnly = false
  ): void {
    for (let i = this.inkStorms.length - 1; i >= 0; i--) {
      const s = this.inkStorms[i];
      if (!s.deployed) {
        s.velocity.y -= 24 * dt;
        s.position.addScaledVector(s.velocity, dt);
        const gy = arena.getGroundHeight(s.position.x, s.position.z, s.position.y + 0.5, 0.2);
        if (s.position.y <= gy + 0.4) {
          s.deployed = true;
          s.position.y = gy + 7.2;
          s.group.scale.setScalar(1.3);
          audio.playInkStormDeploy();
        }
        s.group.position.copy(s.position);
      } else {
        s.age += dt;
        s.position.x += s.dirX * 2.1 * dt;
        s.position.z += s.dirZ * 2.1 * dt;
        s.group.position.copy(s.position);
        s.group.rotation.y += dt * 0.4;

        // Rain ink drops & chip enemy HP (24 dmg/s)
        s.dropAccum += dt;
        if (s.dropAccum >= 0.1) {
          s.dropAccum = 0;
          const r = 6.5;
          const rx = s.position.x + (Math.random() - 0.5) * 2 * r;
          const rz = s.position.z + (Math.random() - 0.5) * 2 * r;
          const gy = arena.getGroundHeight(rx, rz, 10, 0.1);
          if (!visualOnly) {
            const p = arena.paintAtWorldPos(
              new THREE.Vector3(rx, gy, rz),
              new THREE.Vector3(0, 1, 0),
              1.45,
              s.team
            );
            s.owner.awardTurfPoints(p, audio);
          }
          this.spawnInkBurst(new THREE.Vector3(rx, s.position.y - 1.5, rz), s.team, 1, 2);
        }

        if (!visualOnly) {
          for (const c of characters) {
            if (!c.alive || c.team === s.team) continue;
            const dx = c.position.x - s.position.x;
            const dz = c.position.z - s.position.z;
            if (dx * dx + dz * dz <= 7.2 * 7.2) {
              c.takeDamage(24 * dt, s.owner, arena, audio, onSplat);
              if (Math.random() < 0.08) onHitConfirm(s.owner);
            }
          }
        }

        if (s.age >= s.duration) {
          this.scene.remove(s.group);
          this.inkStorms.splice(i, 1);
        }
      }
    }
  }

  private updateBooyahVortices(
    dt: number,
    arena: Arena,
    characters: Character[],
    audio: AudioManager,
    onHitConfirm: (attacker: Character) => void,
    onSplat: SplatCallback,
    visualOnly = false
  ): void {
    for (let i = this.booyahVortices.length - 1; i >= 0; i--) {
      const b = this.booyahVortices[i];
      if (!b.exploded) {
        const prev = b.position.clone();
        b.velocity.y -= 16 * dt;
        b.position.addScaledVector(b.velocity, dt);
        const hit = arena.raycastSegment(prev, b.position);
        if (hit || b.position.y <= 0.6 || b.age > 3.5) {
          b.exploded = true;
          if (hit) b.position.copy(hit.point);
          b.explodeAge = 0;
          audio.playBooyahExplode();
          this.spawnInkBurst(b.position, b.team, 34, 15);
        }
        b.age += dt;
        b.mesh.position.copy(b.position);
      } else {
        b.explodeAge += dt;
        const t = b.explodeAge / 1.5;
        const scale = 1 + t * 5.2;
        b.mesh.scale.setScalar(scale);
        b.material.opacity = Math.max(0, 0.72 * (1 - t));

        b.paintAccum += dt;
        if (!visualOnly && b.paintAccum >= 0.14) {
          b.paintAccum = 0;
          const painted = arena.paintAtWorldPos(
            b.position,
            new THREE.Vector3(0, 1, 0),
            Math.min(7.5, 2.5 + t * 5.5),
            b.team
          );
          b.owner.awardTurfPoints(painted, audio);
        }

        if (!visualOnly) {
          const blastR = 1.5 + t * 6.0;
          for (const c of characters) {
            if (!c.alive || c.team === b.team) continue;
            if (c.getHitbox().center.distanceTo(b.position) <= blastR) {
              c.takeDamage(180 * dt, b.owner, arena, audio, onSplat);
              if (Math.random() < 0.15) onHitConfirm(b.owner);
            }
          }
        }

        if (b.explodeAge >= 1.5) {
          this.scene.remove(b.mesh);
          b.mesh.geometry.dispose();
          b.material.dispose();
          this.booyahVortices.splice(i, 1);
        }
      }
    }
  }

  private updateBeamTrails(dt: number): void {
    for (let i = this.beamTrails.length - 1; i >= 0; i--) {
      const t = this.beamTrails[i];
      t.age += dt;
      if (t.age >= t.lifetime) {
        this.scene.remove(t.mesh);
        t.mesh.geometry.dispose();
        t.material.dispose();
        this.beamTrails.splice(i, 1);
      } else {
        t.material.opacity = (1 - t.age / t.lifetime) * 0.9;
      }
    }
  }

  private updateJumpMarkers(dt: number): void {
    for (let i = this.jumpMarkers.length - 1; i >= 0; i--) {
      const m = this.jumpMarkers[i];
      m.age += dt;
      if (m.age >= m.duration) {
        this.scene.remove(m.ring);
        m.ring.geometry.dispose();
        m.material.dispose();
        this.jumpMarkers.splice(i, 1);
      } else {
        const s = 1 + Math.sin(m.age * 16) * 0.22;
        m.ring.scale.setScalar(s);
        m.material.opacity = (1 - m.age / m.duration) * 0.9 + 0.1;
      }
    }
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;

      if (p.age >= p.lifetime || p.position.y < -5) {
        this.scene.remove(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }

      p.velocity.y -= WEAPON_CONFIG.primary.gravity * 0.85 * dt;
      p.position.addScaledVector(p.velocity, dt);
      p.mesh.position.copy(p.position);

      const lifeRatio = 1 - p.age / p.lifetime;
      p.mesh.scale.setScalar(Math.max(0.05, p.initialScale * lifeRatio));
    }
  }

  reset(): void {
    for (const proj of this.projectiles) this.scene.remove(proj.mesh);
    this.projectiles = [];

    for (const shot of this.trizookaShots) this.scene.remove(shot.group);
    this.trizookaShots = [];

    while (this.bombs.length > 0) this.removeBomb(this.bombs.length - 1);

    for (const t of this.beamTrails) {
      this.scene.remove(t.mesh);
      t.mesh.geometry.dispose();
      t.material.dispose();
    }
    this.beamTrails = [];

    for (const wb of this.waveBreakers) {
      this.scene.remove(wb.group);
      this.scene.remove(wb.ring);
      wb.ring.geometry.dispose();
      wb.ringMat.dispose();
    }
    this.waveBreakers = [];
    for (const s of this.inkStorms) this.scene.remove(s.group);
    this.inkStorms = [];

    for (const b of this.booyahVortices) {
      this.scene.remove(b.mesh);
      b.mesh.geometry.dispose();
      b.material.dispose();
    }
    this.booyahVortices = [];

    for (const m of this.jumpMarkers) {
      this.scene.remove(m.ring);
      m.ring.geometry.dispose();
      m.material.dispose();
    }
    this.jumpMarkers = [];

    for (const p of this.particles) this.scene.remove(p.mesh);
    this.particles = [];
  }

  private updateWaveBreakers(
    dt: number,
    arena: Arena,
    characters: Character[],
    audio: AudioManager,
    onHitConfirm: (attacker: Character) => void,
    onSplat: SplatCallback,
    visualOnly = false
  ): void {
    for (let i = this.waveBreakers.length - 1; i >= 0; i--) {
      const wb = this.waveBreakers[i];
      wb.age += dt;
      wb.waveRadius += dt * 11.5;

      if (wb.waveRadius > 14.5) {
        wb.waveRadius = 0.5;
        wb.waveIdx++;
        wb.hitIds.clear();
        audio.playSquidSurgeCharge();
        if (wb.waveIdx >= 3) {
          this.scene.remove(wb.group);
          this.scene.remove(wb.ring);
          wb.ring.geometry.dispose();
          wb.ringMat.dispose();
          this.waveBreakers.splice(i, 1);
          continue;
        }
      }

      wb.ring.scale.setScalar(wb.waveRadius);
      wb.ringMat.opacity = Math.max(0.08, 0.9 * (1 - wb.waveRadius / 15));

      if (!visualOnly) {
        for (const c of characters) {
          if (!c.alive || c.team === wb.team || wb.hitIds.has(c.id)) continue;
          // Jump over Wave Breaker rings cleanly!
          const gy = arena.getGroundHeight(c.position.x, c.position.z, c.position.y + 0.3, 0.2);
          if (c.position.y > gy + 0.65) continue;
          const dist = Math.hypot(c.position.x - wb.position.x, c.position.z - wb.position.z);
          if (Math.abs(dist - wb.waveRadius) < 1.15) {
            wb.hitIds.add(c.id);
            c.takeDamage(45, wb.owner, arena, audio, onSplat);
            onHitConfirm(wb.owner);
          }
        }
      }
    }
  }
}
