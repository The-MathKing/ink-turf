import * as THREE from 'three';
import { GameModeId, StageId, TeamId } from './types';
import { ARENA_CONFIG, TEAM_COLORS } from './config';
import { STAGE_PRESETS } from './loadouts';
import type { Arena } from './arena';
import type { AudioManager } from './audio';
import type { Character } from './player';

interface ZoneDef {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  mesh?: THREE.Mesh;
  mat?: THREE.MeshBasicMaterial;
  owner: TeamId;
}

interface ClamItem {
  id: number;
  x: number;
  y: number;
  z: number;
  active: boolean;
  mesh: THREE.Mesh;
}

export interface ModeSnapshot {
  mode: GameModeId;
  score1: number; // 100 -> 0 countdown (lower is better!)
  score2: number;
  penalty1: number;
  penalty2: number;
  overtime: boolean;
  knockoutWinner: TeamId;
  statusText: string;
  // Splat Zones
  zoneOwners?: TeamId[];
  // Tower Control
  towerZ?: number;
  towerY?: number;
  towerOwner?: TeamId;
  // Rainmaker
  rmX?: number;
  rmY?: number;
  rmZ?: number;
  rmShieldHp?: number;
  rmCarrierId?: string | null;
  // Clam Blitz
  basket1Open?: number;
  basket2Open?: number;
  basket1Broken?: boolean;
  basket2Broken?: boolean;
  clamCounts?: Record<string, number>;
  powerClams?: Record<string, number>;
}

export class ModeController {
  public mode: GameModeId = 'turf_war';
  public stageId: StageId = 'urchin_underpass';
  public score1 = 100;
  public score2 = 100;
  public penalty1 = 0;
  public penalty2 = 0;
  public overtime = false;
  public knockoutWinner: TeamId = 0;
  public statusText = '';

  private readonly group = new THREE.Group();
  private zones: ZoneDef[] = [];
  private zoneOwner: TeamId = 0;

  // Tower Control
  private towerMesh: THREE.Group | null = null;
  private towerRimMat: THREE.MeshBasicMaterial | null = null;
  private towerZ = 0;
  private towerY = 2.0;
  private towerOwner: TeamId = 0;
  private checkpointPause = 0;
  private cpReached = { s1: false, s2: false };

  // Rainmaker
  private rmGroup: THREE.Group | null = null;
  private rmShieldMesh: THREE.Mesh | null = null;
  private rmShieldMat: THREE.MeshBasicMaterial | null = null;
  public rmPos = new THREE.Vector3(0, 1.2, 0);
  public rmShieldHp = 350;
  public rmShieldTeam: TeamId = 0;
  public rmCarrierId: string | null = null;
  private rmCarrierTimer = 0;
  private rmBeaconMesh: THREE.Mesh | null = null;

  // Clam Blitz
  private clams: ClamItem[] = [];
  private basket1Mesh: THREE.Group | null = null;
  private basket2Mesh: THREE.Group | null = null;
  private basket1Barrier: THREE.Mesh | null = null;
  private basket2Barrier: THREE.Mesh | null = null;
  public basket1OpenTimer = 0; // team 1's own basket (attacked by team 2)
  public basket2OpenTimer = 0; // team 2's own basket (attacked by team 1)
  public clamCounts = new Map<string, number>();
  public powerClams = new Map<string, number>();
  private clamRespawnAccum = 0;

  private animTime = 0;

  constructor(private readonly scene: THREE.Scene) {
    this.scene.add(this.group);
  }

  public setup(mode: GameModeId, stageId: StageId, arena: Arena): void {
    this.mode = mode;
    this.stageId = stageId;
    this.clearObjects(arena);

    this.score1 = 100;
    this.score2 = 100;
    this.penalty1 = 0;
    this.penalty2 = 0;
    this.overtime = false;
    this.knockoutWinner = 0;
    this.zoneOwner = 0;
    this.statusText = '';
    this.clamCounts.clear();
    this.powerClams.clear();
    this.basket1OpenTimer = 0;
    this.basket2OpenTimer = 0;

    if (mode === 'splat_zones') {
      this.setupSplatZones(stageId, arena);
    } else if (mode === 'tower_control') {
      this.setupTowerControl(arena);
    } else if (mode === 'rainmaker') {
      this.setupRainmaker(arena);
    } else if (mode === 'clam_blitz') {
      this.setupClamBlitz(arena);
    }
  }

  private clearObjects(arena: Arena): void {
    arena.dynamicPlatform = null;
    while (this.group.children.length > 0) {
      const ch = this.group.children.pop()!;
      this.group.remove(ch);
      ch.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        if (m.material) {
          if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose());
          else m.material.dispose();
        }
      });
    }
    this.zones = [];
    this.towerMesh = null;
    this.towerRimMat = null;
    this.rmGroup = null;
    this.rmShieldMesh = null;
    this.rmShieldMat = null;
    this.rmBeaconMesh = null;
    this.clams = [];
    this.basket1Mesh = null;
    this.basket2Mesh = null;
    this.basket1Barrier = null;
    this.basket2Barrier = null;
    this.rmCarrierId = null;
  }

  private setupSplatZones(stageId: StageId, arena: Arena): void {
    const dual = Boolean(STAGE_PRESETS[stageId].dualZone);
    const defs = dual
      ? [
          { minX: -16.5, maxX: -4.5, minZ: -6.5, maxZ: 6.5 },
          { minX: 4.5, maxX: 16.5, minZ: -6.5, maxZ: 6.5 },
        ]
      : [{ minX: -9.5, maxX: 9.5, minZ: -7.5, maxZ: 7.5 }];

    for (const d of defs) {
      const w = d.maxX - d.minX;
      const len = d.maxZ - d.minZ;
      const cx = (d.minX + d.maxX) / 2;
      const cz = (d.minZ + d.maxZ) / 2;
      const gy = arena.getGroundHeight(cx, cz, 5, 0.2);

      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
      });
      const border = new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(d.minX, gy + 0.14, d.minZ),
          new THREE.Vector3(d.maxX, gy + 0.14, d.minZ),
          new THREE.Vector3(d.maxX, gy + 0.14, d.maxZ),
          new THREE.Vector3(d.minX, gy + 0.14, d.maxZ),
        ]),
        new THREE.LineBasicMaterial({ color: 0xffffff })
      );
      this.group.add(border);

      const pad = new THREE.Mesh(new THREE.PlaneGeometry(w, len), mat);
      pad.rotation.x = -Math.PI * 0.5;
      pad.position.set(cx, gy + 0.08, cz);
      pad.material.opacity = 0.2;
      this.group.add(pad);

      this.zones.push({ ...d, mesh: pad, mat, owner: 0 });
    }
    this.statusText = 'INK THE ZONE!';
  }

  private setupTowerControl(arena: Arena): void {
    this.towerZ = 0;
    this.towerY = Math.max(arena.getGroundHeight(0, 0, 10, 0.2) + 2.0, 2.2);
    this.towerOwner = 0;
    this.checkpointPause = 0;
    this.cpReached = { s1: false, s2: false };

    // Glowing rail track along z = -26..+26
    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 0.2, 54),
      new THREE.MeshBasicMaterial({ color: 0xffe44d })
    );
    rail.position.set(0, 0.18, 0);
    this.group.add(rail);

    // Goal rings at z = ±26 and checkpoints at z = ±13
    for (const [z, col, r] of [
      [-26, TEAM_COLORS[1].hex, 2.8],
      [26, TEAM_COLORS[2].hex, 2.8],
      [-13, 0xffffff, 1.8],
      [13, 0xffffff, 1.8],
    ] as [number, number, number][]) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(r - 0.35, r, 24),
        new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide })
      );
      ring.rotation.x = -Math.PI * 0.5;
      ring.position.set(0, 0.14, z);
      this.group.add(ring);
    }

    // Walkable moving 3D Tower platform
    this.towerMesh = new THREE.Group();
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(4.0, 0.5, 4.0),
      new THREE.MeshStandardMaterial({ color: 0x2a3145, roughness: 0.4, metalness: 0.3 })
    );
    deck.castShadow = true;
    deck.receiveShadow = true;
    this.towerMesh.add(deck);

    this.towerRimMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const rim = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.18, 4.2), this.towerRimMat);
    rim.position.y = 0.22;
    this.towerMesh.add(rim);

    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.16, 2.8, 8),
      new THREE.MeshStandardMaterial({ color: 0xd0d8ea, metalness: 0.6, roughness: 0.25 })
    );
    pole.position.y = 1.65;
    this.towerMesh.add(pole);

    this.towerMesh.position.set(0, this.towerY, this.towerZ);
    this.group.add(this.towerMesh);
    this.syncTowerCollider(arena);
    this.statusText = 'RIDE THE TOWER!';
  }

  private syncTowerCollider(arena: Arena): void {
    if (!this.towerMesh) return;
    arena.dynamicPlatform = {
      minX: -2.0,
      maxX: 2.0,
      minZ: this.towerZ - 2.0,
      maxZ: this.towerZ + 2.0,
      minY: this.towerY - 0.25,
      maxY: this.towerY + 0.25,
    };
    this.towerMesh.position.set(0, this.towerY, this.towerZ);
  }

  private setupRainmaker(arena: Arena): void {
    const midY = arena.getGroundHeight(0, 0, 10, 0.2);
    this.rmPos.set(0, midY + 1.2, 0);
    this.rmShieldHp = 350;
    this.rmShieldTeam = 0;
    this.rmCarrierId = null;
    this.rmCarrierTimer = 0;

    // Two Goal Pedestals (Team 1 goal is at enemy base z = -26, Team 2 goal is at z = +26)
    for (const [z, col] of [[-26, TEAM_COLORS[1].hex], [26, TEAM_COLORS[2].hex]] as [number, number][]) {
      const py = arena.getGroundHeight(0, z, 10, 0.2);
      const ped = new THREE.Mesh(
        new THREE.CylinderGeometry(2.2, 2.8, 1.4, 12),
        new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.35, flatShading: true })
      );
      ped.position.set(0, py + 0.7, z);
      this.group.add(ped);

      const beacon = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.18, 14, 8),
        new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.32 })
      );
      beacon.position.set(0, py + 7.5, z);
      this.group.add(beacon);
    }

    // Golden Rainmaker Fish-Cannon + Barrier Shield
    this.rmGroup = new THREE.Group();
    const fish = new THREE.Mesh(
      new THREE.ConeGeometry(0.55, 1.8, 8),
      new THREE.MeshStandardMaterial({ color: 0xffd000, emissive: 0xffa800, emissiveIntensity: 0.65, metalness: 0.6, roughness: 0.2 })
    );
    fish.rotation.x = Math.PI * 0.5;
    this.rmGroup.add(fish);

    this.rmShieldMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.42,
      wireframe: false,
      depthWrite: false,
    });
    this.rmShieldMesh = new THREE.Mesh(new THREE.SphereGeometry(2.1, 18, 14), this.rmShieldMat);
    this.rmGroup.add(this.rmShieldMesh);

    this.rmBeaconMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.12, 16, 6),
      new THREE.MeshBasicMaterial({ color: 0xffea00, transparent: true, opacity: 0.35 })
    );
    this.rmBeaconMesh.position.y = 8;
    this.rmGroup.add(this.rmBeaconMesh);

    this.rmGroup.position.copy(this.rmPos);
    this.group.add(this.rmGroup);
    this.statusText = 'POP THE SHIELD!';
  }

  private setupClamBlitz(arena: Arena): void {
    const mkBasket = (z: number, team: TeamId) => {
      const grp = new THREE.Group();
      const gy = arena.getGroundHeight(0, z, 10, 0.2);
      const col = TEAM_COLORS[team].hex;
      const rim = new THREE.Mesh(
        new THREE.TorusGeometry(2.0, 0.24, 10, 22),
        new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.45 })
      );
      rim.rotation.x = Math.PI * 0.5;
      grp.add(rim);

      const barrier = new THREE.Mesh(
        new THREE.SphereGeometry(2.35, 16, 12),
        new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.34, depthWrite: false })
      );
      grp.add(barrier);
      grp.position.set(0, gy + 3.0, z);
      this.group.add(grp);
      return { grp, barrier };
    };

    // Basket 1 (Team 1 defends at +23) / Basket 2 (Team 2 defends at -23)
    const b1 = mkBasket(23, 1);
    this.basket1Mesh = b1.grp;
    this.basket1Barrier = b1.barrier;
    const b2 = mkBasket(-23, 2);
    this.basket2Mesh = b2.grp;
    this.basket2Barrier = b2.barrier;

    // Spawn 24 glowing floating clams around the map
    const clamGeo = new THREE.OctahedronGeometry(0.42, 0);
    const clamMat = new THREE.MeshStandardMaterial({
      color: 0xffe44d,
      emissive: 0xffb300,
      emissiveIntensity: 0.55,
      flatShading: true,
    });
    for (let i = 0; i < 24; i++) {
      const ang = (i / 24) * Math.PI * 2;
      const dist = 7 + (i % 3) * 8.5;
      const x = Math.cos(ang) * dist * 1.1;
      const z = Math.sin(ang) * dist * 0.9;
      const gy = arena.getGroundHeight(x, z, 8, 0.2);
      const mesh = new THREE.Mesh(clamGeo, clamMat);
      mesh.position.set(x, gy + 0.55, z);
      this.group.add(mesh);
      this.clams.push({ id: i, x, y: gy + 0.55, z, active: true, mesh });
    }
    this.statusText = 'COLLECT 8 CLAMS!';
  }

  public damageRainmakerShield(
    amount: number,
    team: TeamId,
    attacker: Character | null,
    arena: Arena,
    audio: AudioManager
  ): boolean {
    if (this.mode !== 'rainmaker' || this.rmCarrierId || this.rmShieldHp <= 0 || !this.rmShieldMesh) {
      return false;
    }
    this.rmShieldHp = Math.max(0, this.rmShieldHp - amount);
    this.rmShieldTeam = team;
    if (this.rmShieldMat) {
      this.rmShieldMat.color.setHex(TEAM_COLORS[team].hex);
      const scale = 0.8 + (1 - this.rmShieldHp / 350) * 0.45;
      this.rmShieldMesh.scale.setScalar(scale);
    }
    if (this.rmShieldHp <= 0) {
      this.rmShieldMesh.visible = false;
      const p = arena.paintAtWorldPos(this.rmPos, new THREE.Vector3(0, 1, 0), 6.2, team);
      if (attacker) attacker.awardTurfPoints(p, audio);
      audio.playBooyahExplode();
      this.statusText = 'RAINMAKER FREE!';
      return true;
    }
    return false;
  }

  public tryThrowClam(
    char: Character,
    audio: AudioManager,
    onBanner: (msg: string) => void
  ): boolean {
    if (this.mode !== 'clam_blitz') return false;
    const enemyBasketZ = char.team === 1 ? -23 : 23;
    const dist = Math.hypot(char.position.x, char.position.z - enemyBasketZ);
    if (dist > 11.5) return false;

    const pwr = this.powerClams.get(char.id) ?? 0;
    const reg = this.clamCounts.get(char.id) ?? 0;
    if (pwr <= 0 && reg <= 0) return false;

    if (char.team === 1) {
      const isOpen = this.basket2OpenTimer > 0;
      if (pwr > 0) {
        this.powerClams.set(char.id, pwr - 1);
        this.score1 = Math.max(0, this.score1 - 20);
        this.basket2OpenTimer = isOpen ? Math.min(12, this.basket2OpenTimer + 4) : 10;
        audio.playBooyahExplode();
        onBanner(isOpen ? '+20 POWER CLAM!' : 'BARRIER BROKEN! +20');
      } else if (isOpen) {
        this.clamCounts.set(char.id, reg - 1);
        this.score1 = Math.max(0, this.score1 - 3);
        this.basket2OpenTimer = Math.min(12, this.basket2OpenTimer + 3);
        audio.playHitConfirm();
      } else {
        onBanner('NEED POWER CLAM (8) TO BREAK BARRIER!');
        return false;
      }
    } else {
      const isOpen = this.basket1OpenTimer > 0;
      if (pwr > 0) {
        this.powerClams.set(char.id, pwr - 1);
        this.score2 = Math.max(0, this.score2 - 20);
        this.basket1OpenTimer = isOpen ? Math.min(12, this.basket1OpenTimer + 4) : 10;
        audio.playBooyahExplode();
        onBanner(isOpen ? 'ENEMY +20 POWER CLAM!' : 'YOUR BARRIER BROKEN!');
      } else if (isOpen) {
        this.clamCounts.set(char.id, reg - 1);
        this.score2 = Math.max(0, this.score2 - 3);
        this.basket1OpenTimer = Math.min(12, this.basket1OpenTimer + 3);
      } else {
        return false;
      }
    }
    this.syncCharClamFields(char);
    return true;
  }

  private syncCharClamFields(char: Character): void {
    char.clamsCount = this.clamCounts.get(char.id) ?? 0;
    char.hasPowerClam = (this.powerClams.get(char.id) ?? 0) > 0;
  }

  public onCharacterSplatted(victim: Character): void {
    if (this.mode === 'rainmaker' && this.rmCarrierId === victim.id) {
      this.rmCarrierId = null;
      victim.hasRainmaker = false;
      this.rmPos.set(victim.position.x, victim.position.y + 1.1, victim.position.z);
      this.rmShieldHp = 350;
      if (this.rmShieldMesh) {
        this.rmShieldMesh.visible = true;
        this.rmShieldMesh.scale.setScalar(1);
      }
      this.statusText = 'RAINMAKER DROPPED!';
    }
    if (this.mode === 'clam_blitz') {
      const c = this.clamCounts.get(victim.id) ?? 0;
      this.clamCounts.set(victim.id, Math.floor(c / 2));
      this.powerClams.set(victim.id, 0);
      this.syncCharClamFields(victim);
    }
  }

  public update(
    dt: number,
    timeRemaining: number,
    arena: Arena,
    characters: Character[],
    audio: AudioManager,
    onBanner: (msg: string) => void
  ): { knockoutWinner: TeamId; overtime: boolean } {
    this.animTime += dt;
    if (this.mode === 'turf_war') {
      return { knockoutWinner: 0, overtime: false };
    }

    if (this.mode === 'splat_zones') {
      let t1All = true;
      let t2All = true;
      for (const z of this.zones) {
        const res = arena.sampleRegionInk(z.minX, z.maxX, z.minZ, z.maxZ);
        if (res.team1Pct >= 66) z.owner = 1;
        else if (res.team2Pct >= 66) z.owner = 2;
        else if (res.team1Pct < 50 && res.team2Pct < 50) z.owner = 0;
        if (z.owner !== 1) t1All = false;
        if (z.owner !== 2) t2All = false;
        if (z.mat) {
          z.mat.color.setHex(z.owner === 1 ? TEAM_COLORS[1].hex : z.owner === 2 ? TEAM_COLORS[2].hex : 0xffffff);
        }
      }

      const prevOwner = this.zoneOwner;
      this.zoneOwner = t1All ? 1 : t2All ? 2 : 0;

      if (prevOwner !== this.zoneOwner) {
        if (prevOwner === 1 && this.score1 < 100) {
          this.penalty1 += Math.min(20, Math.round((100 - this.score1) * 0.65));
        } else if (prevOwner === 2 && this.score2 < 100) {
          this.penalty2 += Math.min(20, Math.round((100 - this.score2) * 0.65));
        }
        if (this.zoneOwner === 1) onBanner(`${TEAM_COLORS[1].name.toUpperCase()} CAPTURED THE ZONE!`);
        else if (this.zoneOwner === 2) onBanner(`${TEAM_COLORS[2].name.toUpperCase()} CAPTURED THE ZONE!`);
      }

      if (this.zoneOwner === 1) {
        if (this.penalty1 > 0) this.penalty1 = Math.max(0, this.penalty1 - dt * 1.4);
        else this.score1 = Math.max(0, this.score1 - dt * 1.4);
        this.statusText = `${TEAM_COLORS[1].name.toUpperCase()} CONTROL`;
      } else if (this.zoneOwner === 2) {
        if (this.penalty2 > 0) this.penalty2 = Math.max(0, this.penalty2 - dt * 1.4);
        else this.score2 = Math.max(0, this.score2 - dt * 1.4);
        this.statusText = `${TEAM_COLORS[2].name.toUpperCase()} CONTROL`;
      } else {
        this.statusText = 'CONTESTED ZONE';
      }

      if (this.score1 <= 0) this.knockoutWinner = 1;
      else if (this.score2 <= 0) this.knockoutWinner = 2;

      const losing = this.score1 > this.score2 ? 1 : this.score2 > this.score1 ? 2 : 0;
      this.overtime = timeRemaining <= 0 && losing !== 0 && this.zoneOwner === losing;
    } else if (this.mode === 'tower_control') {
      let t1On = 0;
      let t2On = 0;
      for (const c of characters) {
        if (!c.alive || c.form === 'squid') continue;
        if (Math.abs(c.position.x) <= 2.3 && Math.abs(c.position.z - this.towerZ) <= 2.3 && Math.abs(c.position.y - (this.towerY + 0.25)) < 1.2) {
          if (c.team === 1) t1On++;
          else t2On++;
        }
      }

      if (t1On > 0 && t2On === 0) this.towerOwner = 1;
      else if (t2On > 0 && t1On === 0) this.towerOwner = 2;
      else if (t1On > 0 && t2On > 0) this.towerOwner = 0;

      if (this.towerRimMat) {
        this.towerRimMat.color.setHex(
          this.towerOwner === 1 ? TEAM_COLORS[1].hex : this.towerOwner === 2 ? TEAM_COLORS[2].hex : 0xffffff
        );
      }

      if (this.checkpointPause > 0) {
        this.checkpointPause -= dt;
        this.statusText = 'CHECKPOINT!';
      } else if (t1On > 0 && t2On === 0) {
        this.towerZ = Math.max(-26, this.towerZ - dt * 3.8);
        if (!this.cpReached.s1 && this.towerZ <= -13) {
          this.cpReached.s1 = true;
          this.checkpointPause = 2.5;
          onBanner('CHECKPOINT REACHED!');
        }
        const distScore = Math.max(0, Math.round(((this.towerZ + 26) / 26) * 100));
        this.score1 = Math.min(this.score1, distScore);
        this.statusText = `${TEAM_COLORS[1].name.toUpperCase()} ON TOWER`;
      } else if (t2On > 0 && t1On === 0) {
        this.towerZ = Math.min(26, this.towerZ + dt * 3.8);
        if (!this.cpReached.s2 && this.towerZ >= 13) {
          this.cpReached.s2 = true;
          this.checkpointPause = 2.5;
          onBanner('ENEMY CHECKPOINT!');
        }
        const distScore = Math.max(0, Math.round(((26 - this.towerZ) / 26) * 100));
        this.score2 = Math.min(this.score2, distScore);
        this.statusText = `${TEAM_COLORS[2].name.toUpperCase()} ON TOWER`;
      } else if (t1On === 0 && t2On === 0) {
        this.towerOwner = 0;
        if (Math.abs(this.towerZ) > 0.2) {
          this.towerZ -= Math.sign(this.towerZ) * dt * 2.2;
        }
        this.statusText = 'TOWER UNOCCUPIED';
      } else {
        this.statusText = 'TOWER CONTESTED!';
      }

      this.towerY = Math.max(arena.getGroundHeight(0, this.towerZ, 10, 0.2) + 2.0, 2.2);
      this.syncTowerCollider(arena);

      if (this.score1 <= 0) this.knockoutWinner = 1;
      else if (this.score2 <= 0) this.knockoutWinner = 2;

      const losing = this.score1 > this.score2 ? 1 : this.score2 > this.score1 ? 2 : 0;
      this.overtime = timeRemaining <= 0 && losing !== 0 && this.towerOwner === losing;
    } else if (this.mode === 'rainmaker') {
      if (this.rmCarrierId) {
        const carrier = characters.find((c) => c.id === this.rmCarrierId && c.alive);
        if (!carrier) {
          this.rmCarrierId = null;
          this.rmShieldHp = 350;
          if (this.rmShieldMesh) this.rmShieldMesh.visible = true;
        } else {
          this.rmCarrierTimer -= dt;
          this.rmPos.copy(carrier.position);
          if (carrier.team === 1) {
            const distScore = Math.max(0, Math.round(((carrier.position.z + 26) / 26) * 100));
            this.score1 = Math.min(this.score1, distScore);
            if (Math.hypot(carrier.position.x, carrier.position.z + 26) < 3.4) {
              this.score1 = 0;
              this.knockoutWinner = 1;
            }
          } else {
            const distScore = Math.max(0, Math.round(((26 - carrier.position.z) / 26) * 100));
            this.score2 = Math.min(this.score2, distScore);
            if (Math.hypot(carrier.position.x, carrier.position.z - 26) < 3.4) {
              this.score2 = 0;
              this.knockoutWinner = 2;
            }
          }
          if (this.rmCarrierTimer <= 0) {
            carrier.takeDamage(999, null, arena, audio, () => false);
            this.onCharacterSplatted(carrier);
          }
          if (this.rmGroup) this.rmGroup.visible = false;
          this.statusText = `${carrier.name} HAS RAINMAKER! (${Math.ceil(this.rmCarrierTimer)}s)`;
        }
      } else {
        if (this.rmGroup) {
          this.rmGroup.visible = true;
          this.rmGroup.position.set(this.rmPos.x, this.rmPos.y + Math.sin(this.animTime * 4) * 0.16, this.rmPos.z);
          this.rmGroup.rotation.y += dt * 1.4;
        }
        if (this.rmShieldHp <= 0) {
          for (const c of characters) {
            if (!c.alive || c.form === 'squid') continue;
            if (Math.hypot(c.position.x - this.rmPos.x, c.position.z - this.rmPos.z) < 2.2) {
              this.rmCarrierId = c.id;
              this.rmCarrierTimer = 60;
              c.hasRainmaker = true;
              onBanner(`${c.name} GRABBED THE RAINMAKER!`);
              audio.playSpecialReady();
              break;
            }
          }
        }
      }

      const carrier = this.rmCarrierId ? characters.find((c) => c.id === this.rmCarrierId) : null;
      const losing = this.score1 > this.score2 ? 1 : this.score2 > this.score1 ? 2 : 0;
      this.overtime = timeRemaining <= 0 && losing !== 0 && Boolean(carrier && carrier.team === losing);
    } else if (this.mode === 'clam_blitz') {
      this.basket1OpenTimer = Math.max(0, this.basket1OpenTimer - dt);
      this.basket2OpenTimer = Math.max(0, this.basket2OpenTimer - dt);
      if (this.basket1Barrier) this.basket1Barrier.visible = this.basket1OpenTimer <= 0;
      if (this.basket2Barrier) this.basket2Barrier.visible = this.basket2OpenTimer <= 0;

      // Animate & collect clams
      for (const cl of this.clams) {
        cl.mesh.visible = cl.active;
        if (!cl.active) continue;
        cl.mesh.rotation.y += dt * 2.4;
        cl.mesh.position.y = cl.y + Math.sin(this.animTime * 4 + cl.id) * 0.14;
        for (const c of characters) {
          if (!c.alive) continue;
          if (Math.hypot(c.position.x - cl.x, c.position.z - cl.z) < 1.6) {
            cl.active = false;
            const cur = (this.clamCounts.get(c.id) ?? 0) + 1;
            if (cur >= 8) {
              this.clamCounts.set(c.id, 0);
              this.powerClams.set(c.id, (this.powerClams.get(c.id) ?? 0) + 1);
              if (c.isHuman) {
                onBanner('POWER CLAM FORGED! PRESS F AT ENEMY BASKET!');
                audio.playSpecialReady();
              }
            } else {
              this.clamCounts.set(c.id, cur);
              if (c.isHuman) audio.playHitConfirm();
            }
            this.syncCharClamFields(c);
            break;
          }
        }
      }

      this.clamRespawnAccum += dt;
      if (this.clamRespawnAccum >= 3.5) {
        this.clamRespawnAccum = 0;
        const inactive = this.clams.find((x) => !x.active);
        if (inactive) inactive.active = true;
      }

      if (this.score1 <= 0) this.knockoutWinner = 1;
      else if (this.score2 <= 0) this.knockoutWinner = 2;

      const losing = this.score1 > this.score2 ? 1 : this.score2 > this.score1 ? 2 : 0;
      const anyPwr = Array.from(this.powerClams.values()).some((v) => v > 0);
      this.overtime =
        timeRemaining <= 0 &&
        losing !== 0 &&
        (anyPwr || (losing === 1 && this.basket2OpenTimer > 0) || (losing === 2 && this.basket1OpenTimer > 0));
      this.statusText =
        this.basket2OpenTimer > 0
          ? `ENEMY BASKET OPEN (${Math.ceil(this.basket2OpenTimer)}s)!`
          : this.basket1OpenTimer > 0
            ? `YOUR BASKET OPEN (${Math.ceil(this.basket1OpenTimer)}s)!`
            : 'COLLECT 8 CLAMS!';
    }

    return { knockoutWinner: this.knockoutWinner, overtime: this.overtime };
  }

  public getSnapshot(): ModeSnapshot {
    const snap: ModeSnapshot = {
      mode: this.mode,
      score1: Math.round(this.score1),
      score2: Math.round(this.score2),
      penalty1: Math.round(this.penalty1),
      penalty2: Math.round(this.penalty2),
      overtime: this.overtime,
      knockoutWinner: this.knockoutWinner,
      statusText: this.statusText,
    };
    if (this.mode === 'splat_zones') snap.zoneOwners = this.zones.map((z) => z.owner);
    if (this.mode === 'tower_control') {
      snap.towerZ = Number(this.towerZ.toFixed(2));
      snap.towerY = Number(this.towerY.toFixed(2));
      snap.towerOwner = this.towerOwner;
    }
    if (this.mode === 'rainmaker') {
      snap.rmX = Number(this.rmPos.x.toFixed(2));
      snap.rmY = Number(this.rmPos.y.toFixed(2));
      snap.rmZ = Number(this.rmPos.z.toFixed(2));
      snap.rmShieldHp = Math.round(this.rmShieldHp);
      snap.rmCarrierId = this.rmCarrierId;
    }
    if (this.mode === 'clam_blitz') {
      snap.basket1Open = Number(this.basket1OpenTimer.toFixed(1));
      snap.basket2Open = Number(this.basket2OpenTimer.toFixed(1));
      snap.clamCounts = Object.fromEntries(this.clamCounts.entries());
      snap.powerClams = Object.fromEntries(this.powerClams.entries());
    }
    return snap;
  }

  public applySnapshot(snap: ModeSnapshot, arena: Arena): void {
    this.score1 = snap.score1;
    this.score2 = snap.score2;
    this.penalty1 = snap.penalty1;
    this.penalty2 = snap.penalty2;
    this.overtime = snap.overtime;
    this.knockoutWinner = snap.knockoutWinner;
    this.statusText = snap.statusText;

    if (this.mode === 'splat_zones' && snap.zoneOwners) {
      snap.zoneOwners.forEach((ow, i) => {
        const z = this.zones[i];
        if (z && z.mat) {
          z.owner = ow;
          z.mat.color.setHex(ow === 1 ? TEAM_COLORS[1].hex : ow === 2 ? TEAM_COLORS[2].hex : 0xffffff);
        }
      });
    } else if (this.mode === 'tower_control' && snap.towerZ !== undefined && snap.towerY !== undefined) {
      this.towerZ = snap.towerZ;
      this.towerY = snap.towerY;
      this.towerOwner = snap.towerOwner ?? 0;
      this.syncTowerCollider(arena);
      if (this.towerRimMat) {
        this.towerRimMat.color.setHex(
          this.towerOwner === 1 ? TEAM_COLORS[1].hex : this.towerOwner === 2 ? TEAM_COLORS[2].hex : 0xffffff
        );
      }
    } else if (this.mode === 'rainmaker' && snap.rmX !== undefined) {
      this.rmPos.set(snap.rmX, snap.rmY ?? 1.2, snap.rmZ ?? 0);
      this.rmShieldHp = snap.rmShieldHp ?? 0;
      this.rmCarrierId = snap.rmCarrierId ?? null;
      if (this.rmGroup) {
        this.rmGroup.visible = !this.rmCarrierId;
        this.rmGroup.position.copy(this.rmPos);
      }
      if (this.rmShieldMesh) {
        this.rmShieldMesh.visible = this.rmShieldHp > 0;
      }
    } else if (this.mode === 'clam_blitz') {
      this.basket1OpenTimer = snap.basket1Open ?? 0;
      this.basket2OpenTimer = snap.basket2Open ?? 0;
      if (this.basket1Barrier) this.basket1Barrier.visible = this.basket1OpenTimer <= 0;
      if (this.basket2Barrier) this.basket2Barrier.visible = this.basket2OpenTimer <= 0;
      if (snap.clamCounts) {
        this.clamCounts = new Map(Object.entries(snap.clamCounts));
      }
      if (snap.powerClams) {
        this.powerClams = new Map(Object.entries(snap.powerClams));
      }
    }
  }

  public getObjectiveTargetForBot(
    bot: Character
  ): { x: number; z: number; action: 'paint' | 'ride' | 'shoot_shield' | 'push_goal' | 'collect_clam' | 'score_basket' } | null {
    if (this.mode === 'splat_zones' && this.zones.length > 0) {
      const target = this.zones.find((z) => z.owner !== bot.team) ?? this.zones[0];
      return { x: (target.minX + target.maxX) / 2, z: (target.minZ + target.maxZ) / 2, action: 'paint' };
    }
    if (this.mode === 'tower_control') {
      return { x: 0, z: this.towerZ, action: 'ride' };
    }
    if (this.mode === 'rainmaker') {
      if (this.rmCarrierId === bot.id) {
        return { x: 0, z: bot.team === 1 ? -26 : 26, action: 'push_goal' };
      }
      return { x: this.rmPos.x, z: this.rmPos.z, action: this.rmShieldHp > 0 ? 'shoot_shield' : 'ride' };
    }
    if (this.mode === 'clam_blitz') {
      const pwr = this.powerClams.get(bot.id) ?? 0;
      const enemyBasketZ = bot.team === 1 ? -23 : 23;
      const enemyOpen = bot.team === 1 ? this.basket2OpenTimer > 0 : this.basket1OpenTimer > 0;
      if (pwr > 0 || (enemyOpen && (this.clamCounts.get(bot.id) ?? 0) > 0)) {
        return { x: 0, z: enemyBasketZ, action: 'score_basket' };
      }
      const active = this.clams.find((c) => c.active);
      if (active) return { x: active.x, z: active.z, action: 'collect_clam' };
    }
    return null;
  }

  public renderOnTurfMap(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const hs = ARENA_CONFIG.halfSize;
    const size = ARENA_CONFIG.size;
    const tx = (wx: number) => ((wx + hs) / size) * w;
    const ty = (wz: number) => ((wz + hs) / size) * h;

    if (this.mode === 'splat_zones') {
      for (const z of this.zones) {
        ctx.strokeStyle = z.owner === 1 ? TEAM_COLORS[1].css : z.owner === 2 ? TEAM_COLORS[2].css : '#ffea00';
        ctx.lineWidth = 3;
        ctx.strokeRect(tx(z.minX), ty(z.minZ), tx(z.maxX) - tx(z.minX), ty(z.maxZ) - ty(z.minZ));
      }
    } else if (this.mode === 'tower_control') {
      ctx.strokeStyle = '#ffea00';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(tx(0), ty(-26));
      ctx.lineTo(tx(0), ty(26));
      ctx.stroke();
      ctx.fillStyle = '#ffea00';
      ctx.fillRect(tx(-2.5), ty(this.towerZ - 2.5), 24, 24);
    } else if (this.mode === 'rainmaker') {
      ctx.fillStyle = '#ffd000';
      ctx.beginPath();
      ctx.arc(tx(this.rmPos.x), ty(this.rmPos.z), 8, 0, Math.PI * 2);
      ctx.fill();
    } else if (this.mode === 'clam_blitz') {
      ctx.fillStyle = TEAM_COLORS[1].css;
      ctx.beginPath();
      ctx.arc(tx(0), ty(23), 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = TEAM_COLORS[2].css;
      ctx.beginPath();
      ctx.arc(tx(0), ty(-23), 8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
