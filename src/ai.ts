import * as THREE from 'three';
import { ActorInput } from './types';
import { SUB_WEAPONS } from './loadouts';
import { Arena } from './arena';
import { Character } from './player';
import type { ModeController } from './modes';

type BotState = 'paint' | 'refill' | 'combat';

export class BotController {
  private state: BotState = 'paint';
  private targetPos = new THREE.Vector3();
  private retargetTimer = 0;
  private strafeDir = 1;
  private strafeTimer = 0;
  private sweepPhase = Math.random() * Math.PI * 2;
  private stuckTimer = 0;
  private lastPos = new THREE.Vector3();
  private jumpCooldown = 0;
  private bombCooldown = 2 + Math.random() * 4;
  private chargeHoldTimer = 0;
  private flickCooldown = 0;
  private rollCooldown = 2.0;

  constructor(private readonly character: Character) {
    this.lastPos.copy(character.position);
  }

  public reset(): void {
    this.state = 'paint';
    this.retargetTimer = 0;
    this.stuckTimer = 0;
    this.jumpCooldown = 0;
    this.bombCooldown = 2 + Math.random() * 4;
    this.chargeHoldTimer = 0;
    this.flickCooldown = 0;
    this.rollCooldown = 2.0;
    this.lastPos.copy(this.character.position);
  }

  public computeInput(
    dt: number,
    arena: Arena,
    allCharacters: Character[],
    modeController?: ModeController
  ): ActorInput {
    const input: ActorInput = {
      moveForward: 0,
      moveRight: 0,
      yaw: this.character.yaw,
      pitch: -0.15,
      jump: false,
      swim: false,
      firePrimary: false,
      throwBomb: false,
      activateSpecial: false,
      booyahMash: false,
      dodgeRoll: false,
      throwClam: false,
    };

    if (!this.character.alive) return input;

    if (this.character.booyahActive) {
      input.booyahMash = Math.random() < 0.2;
      if (this.character.booyahCharge >= 1) {
        input.firePrimary = true;
        input.fireJustPressed = true;
      }
      return input;
    }

    // Rainmaker carrier rushes directly toward the enemy goal pedestal!
    if (this.character.hasRainmaker) {
      const goalZ = this.character.team === 1 ? -26 : 26;
      const dx = -this.character.position.x;
      const dz = goalZ - this.character.position.z;
      input.yaw = Math.atan2(-dx, -dz);
      input.moveForward = 1;
      input.pitch = -0.05;
      this.chargeHoldTimer += dt;
      if (this.chargeHoldTimer < 0.72) input.firePrimary = true;
      else {
        input.fireJustReleased = true;
        this.chargeHoldTimer = 0;
      }
      return input;
    }

    this.retargetTimer -= dt;
    this.strafeTimer -= dt;
    this.jumpCooldown -= dt;
    this.bombCooldown -= dt;
    this.flickCooldown -= dt;
    this.rollCooldown -= dt;
    this.sweepPhase += dt * 3.2;

    const movedDist = this.character.position.distanceTo(this.lastPos);
    if (movedDist < 0.08 * dt * 10) this.stuckTimer += dt;
    else this.stuckTimer = Math.max(0, this.stuckTimer - dt * 2);
    this.lastPos.copy(this.character.position);

    if (this.stuckTimer > 0.65) {
      if (this.jumpCooldown <= 0) {
        input.jump = true;
        this.jumpCooldown = 0.9;
      }
      this.retargetTimer = 0;
      this.strafeDir *= -1;
      this.stuckTimer = 0;
    }

    const wc = this.character.kit.weaponClass;
    const maxSight = wc === 'charger' || wc === 'splatling' ? 28 : (wc === 'roller' || wc === 'brush') ? 13 : 19;

    let nearestEnemy: Character | null = null;
    let nearestEnemyDist = maxSight;
    for (const other of allCharacters) {
      if (!other.alive || other.team === this.character.team) continue;
      const maxDetect = other.form === 'squid' && other.inFriendlyInk ? 7.0 : maxSight;
      const d = this.character.position.distanceTo(other.position);
      if (d < Math.min(nearestEnemyDist, maxDetect)) {
        nearestEnemyDist = d;
        nearestEnemy = other;
      }
    }

    if (this.character.ink < 18) this.state = 'refill';
    else if (this.state === 'refill' && this.character.ink >= 82) this.state = nearestEnemy ? 'combat' : 'paint';
    else if (this.state !== 'refill') this.state = nearestEnemy ? 'combat' : 'paint';

    if (this.state === 'refill') {
      this.handleRefill(arena, input);
    } else if (this.state === 'combat' && nearestEnemy) {
      this.handleCombat(dt, nearestEnemy, nearestEnemyDist, input);
    } else {
      this.handleObjectiveOrPaint(dt, arena, input, modeController);
    }

    // Clam Blitz auto-throw near enemy basket
    if (modeController && modeController.mode === 'clam_blitz') {
      const bz = this.character.team === 1 ? -23 : 23;
      if (Math.hypot(this.character.position.x, this.character.position.z - bz) < 9.5) {
        input.throwClam = true;
      }
    }

    return input;
  }

  private handleRefill(arena: Arena, input: ActorInput): void {
    if (this.character.inFriendlyInk) {
      input.swim = true;
      input.moveForward = 0.35;
      input.moveRight = Math.sin(this.sweepPhase) * 0.4;
      return;
    }
    const friendlySpot = arena.findNearestFriendlyInkPoint(this.character.position.x, this.character.position.z, this.character.team);
    if (friendlySpot) {
      const dx = friendlySpot.x - this.character.position.x;
      const dz = friendlySpot.z - this.character.position.z;
      input.yaw = Math.atan2(-dx, -dz);
      input.moveForward = 1;
      if (Math.hypot(dx, dz) < 1.5) input.swim = true;
    } else if (this.character.ink >= 5) {
      input.pitch = -0.65;
      input.firePrimary = true;
      input.moveForward = 0.3;
    } else {
      input.moveForward = 0.4;
    }
  }

  private handleCombat(dt: number, enemy: Character, dist: number, input: ActorInput): void {
    const wc = this.character.kit.weaponClass;
    const dx = enemy.position.x - this.character.position.x;
    const dz = enemy.position.z - this.character.position.z;
    const dy = (enemy.position.y + 0.85) - (this.character.position.y + 1.15);

    input.yaw = Math.atan2(-dx, -dz) + Math.sin(this.sweepPhase * 1.4) * (wc === 'charger' ? 0.025 : 0.06);
    const arcBoost = wc === 'charger' || wc === 'blaster' ? 0 : wc === 'slosher' ? Math.min(0.4, dist * 0.022) : Math.min(0.28, dist * 0.015);
    input.pitch = THREE.MathUtils.clamp(Math.atan2(dy, Math.max(1, Math.hypot(dx, dz))) + arcBoost, -0.5, 0.5);

    if (this.strafeTimer <= 0) {
      this.strafeDir = Math.random() < 0.5 ? -1 : 1;
      this.strafeTimer = 0.8 + Math.random() * 1.1;
    }

    if (!this.character.specialActive && this.character.specialCharge >= this.character.kit.specialPoints && dist > 4 && dist < 22) {
      input.activateSpecial = true;
      return;
    }

    if (wc === 'charger') {
      input.moveRight = this.strafeDir * 0.35;
      input.moveForward = dist < 13 ? -0.65 : dist > 23 ? 0.5 : 0;
      this.chargeHoldTimer += dt;
      if (this.chargeHoldTimer < 1.0) input.firePrimary = true;
      else {
        input.firePrimary = false;
        input.fireJustReleased = true;
        this.chargeHoldTimer = 0;
      }
      return;
    }

    if (wc === 'splatling') {
      input.moveRight = this.strafeDir * 0.45;
      input.moveForward = dist < 11 ? -0.5 : dist > 20 ? 0.5 : 0;
      if (this.character.splatlingFiringTimer > 0) {
        input.firePrimary = false;
      } else {
        this.chargeHoldTimer += dt;
        if (this.chargeHoldTimer < 0.9) input.firePrimary = true;
        else {
          input.fireJustReleased = true;
          this.chargeHoldTimer = 0;
        }
      }
      return;
    }

    if ((wc === 'roller' || wc === 'brush')) {
      input.moveForward = dist > 5 ? 1 : 0.5;
      input.moveRight = this.strafeDir * 0.35;
      if (dist < 8.5 && this.flickCooldown <= 0) {
        input.firePrimary = true;
        input.fireJustPressed = true;
        this.flickCooldown = 0.72;
      } else {
        input.firePrimary = true;
      }
      return;
    }

    input.moveRight = this.strafeDir * 0.85;
    input.moveForward = dist > 11 ? 0.8 : dist < 5.5 ? -0.6 : 0.15;

    if (wc === 'dualies' && this.rollCooldown <= 0 && dist < 14 && Math.random() < 0.08) {
      input.dodgeRoll = true;
      this.rollCooldown = 2.6 + Math.random() * 1.5;
    } else if (Math.random() < 0.015 && this.jumpCooldown <= 0) {
      input.jump = true;
      this.jumpCooldown = 1.4;
    }

    const subDef = SUB_WEAPONS[this.character.kit.subId];
    if (!this.character.specialActive && this.bombCooldown <= 0 && this.character.ink >= subDef.inkCost + 8 && dist > 6 && dist < 16) {
      input.throwBomb = true;
      this.bombCooldown = 6 + Math.random() * 5;
    } else {
      input.firePrimary = true;
    }
  }

  private handleObjectiveOrPaint(
    dt: number,
    arena: Arena,
    input: ActorInput,
    modeController?: ModeController
  ): void {
    const wc = this.character.kit.weaponClass;
    const obj = modeController?.getObjectiveTargetForBot(this.character) ?? null;

    if (obj) {
      const dx = obj.x - this.character.position.x;
      const dz = obj.z - this.character.position.z;
      const d = Math.hypot(dx, dz);
      input.yaw = Math.atan2(-dx, -dz) + (obj.action === 'paint' ? Math.sin(this.sweepPhase) * 0.32 : 0);
      input.pitch = obj.action === 'shoot_shield' ? -0.05 : -0.18;
      input.moveForward = d > 1.8 ? 1 : 0.2;
      if (obj.action === 'paint' || obj.action === 'shoot_shield') input.firePrimary = true;
      else if (d > 6 && this.character.inFriendlyInk && this.character.ink > 35) input.swim = true;
      else if (obj.action === 'ride' && d < 3.5 && this.jumpCooldown <= 0) {
        input.jump = true;
        this.jumpCooldown = 1.4;
      }
      return;
    }

    const distToTarget = Math.hypot(this.targetPos.x - this.character.position.x, this.targetPos.z - this.character.position.z);
    if (this.retargetTimer <= 0 || distToTarget < 2.2) {
      const pt = arena.findNearestUnpaintedOrEnemyPoint(this.character.position.x, this.character.position.z, this.character.team);
      this.targetPos.set(pt.x, 0, pt.z);
      this.retargetTimer = 2.4 + Math.random() * 2.0;
    }

    const dx = this.targetPos.x - this.character.position.x;
    const dz = this.targetPos.z - this.character.position.z;
    const baseYaw = Math.atan2(-dx, -dz);

    if (distToTarget > 10 && this.character.inFriendlyInk && this.character.ink > 35) {
      input.yaw = baseYaw;
      input.moveForward = 1;
      input.swim = true;
      return;
    }

    if ((wc === 'roller' || wc === 'brush')) {
      input.yaw = baseYaw + Math.sin(this.sweepPhase * 0.5) * 0.22;
      input.moveForward = 1;
      input.firePrimary = true;
      return;
    }
    if (wc === 'charger' || wc === 'splatling') {
      input.yaw = baseYaw + Math.sin(this.sweepPhase * 0.6) * 0.3;
      input.pitch = -0.18;
      input.moveForward = 0.7;
      this.chargeHoldTimer += dt;
      if (this.chargeHoldTimer < 0.55) input.firePrimary = true;
      else {
        input.firePrimary = false;
        input.fireJustReleased = true;
        this.chargeHoldTimer = 0;
      }
      return;
    }

    input.yaw = baseYaw + Math.sin(this.sweepPhase) * 0.28;
    input.pitch = -0.18 + Math.sin(this.sweepPhase * 0.7) * 0.08;
    input.moveForward = 0.9;
    input.firePrimary = true;
  }
}
