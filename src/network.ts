import { Peer, DataConnection } from 'peerjs';
import {
  ColorPresetId,
  GameModeId,
  GearAbilityId,
  StageId,
  SubWeaponId,
  TeamId,
  TurfScoreResult,
  WeaponKitId,
} from './types';
import type { ModeSnapshot } from './modes';

export type NetMode = 'offline' | 'host' | 'client';

export interface LobbyMember {
  id: string;
  name: string;
  team: 1 | 2;
  kitId: WeaponKitId;
  gear: [GearAbilityId, GearAbilityId, GearAbilityId];
  isHost: boolean;
}

export interface LobbyState {
  roomCode: string;
  modeId: GameModeId;
  stageId: StageId;
  colorPresetId: ColorPresetId;
  matchDurationSec: number;
  fillBots: boolean;
  members: LobbyMember[];
  phase: 'lobby' | 'playing' | 'finished';
}

export interface ActorInitInfo {
  id: string;
  name: string;
  team: 1 | 2;
  kitId: WeaponKitId;
  gear: GearAbilityId[];
  isHuman: boolean;
  slotIndex: number;
}

export interface ActorSnapshot {
  id: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  hp: number;
  ink: number;
  form: 'humanoid' | 'squid';
  alive: boolean;
  respawnTimer: number;
  kills: number;
  deaths: number;
  turfPoints: number;
  specialCharge: number;
  specialActive: boolean;
  specialShotsRemaining: number;
  isRolling: boolean;
  chargerCharge: number;
  storedChargeTimer: number;
  turretModeTimer: number;
  booyahActive: boolean;
  booyahCharge: number;
  reefsliderActive: boolean;
  isSuperJumping: boolean;
  armorHp: number;
  armorTimer: number;
  armorType: 'none' | 'spawn' | 'roll' | 'surge' | 'special';
  inFriendlyInk: boolean;
  inEnemyInk: boolean;
  isClimbingWall: boolean;
  bombInkLock: boolean;
  lastAttackerName: string;
  hasRainmaker?: boolean;
  clamsCount?: number;
  hasPowerClam?: boolean;
  splatlingCharge?: number;
  rainmakerCharge?: number;
}

export interface SerializedInput {
  moveForward: number;
  moveRight: number;
  yaw: number;
  pitch: number;
  jump: boolean;
  swim: boolean;
  firePrimary: boolean;
  fireJustPressed?: boolean;
  fireJustReleased?: boolean;
  booyahMash?: boolean;
  dodgeRoll?: boolean;
  throwBomb: boolean;
  activateSpecial?: boolean;
  throwClam?: boolean;
  superJumpTarget?: [number, number, number] | null;
}

export interface PaintNetEvent {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  r: number;
  team: TeamId;
  seed: number;
}

export interface PaintLineNetEvent {
  sx: number;
  sy: number;
  sz: number;
  ex: number;
  ey: number;
  ez: number;
  r: number;
  team: TeamId;
}

export type FxKind =
  | 'shooter'
  | 'blaster'
  | 'rainmaker'
  | 'roller_flick'
  | 'charger_beam'
  | 'slosher'
  | 'sub'
  | 'trizooka'
  | 'ink_storm'
  | 'wave_breaker'
  | 'booyah'
  | 'reefslider'
  | 'super_jump';

export interface FxNetEvent {
  kind: FxKind;
  ownerId: string;
  ox: number;
  oy: number;
  oz: number;
  dx: number;
  dy: number;
  dz: number;
  isVertical?: boolean;
  chargeRatio?: number;
  subId?: SubWeaponId;
}

export interface ScoreboardEntry {
  id: string;
  name: string;
  team: 1 | 2;
  kitName: string;
  turfPoints: number;
  kills: number;
  deaths: number;
  isHuman: boolean;
}

export type NetMessage =
  // Client -> Host
  | { type: 'hello'; name: string; kitId: WeaponKitId; gear: [GearAbilityId, GearAbilityId, GearAbilityId] }
  | { type: 'update_profile'; name?: string; kitId?: WeaponKitId; gear?: [GearAbilityId, GearAbilityId, GearAbilityId]; team?: 1 | 2 }
  | { type: 'change_kit_live'; kitId: WeaponKitId; gear: [GearAbilityId, GearAbilityId, GearAbilityId] }
  | { type: 'input'; input: SerializedInput }
  | { type: 'ping'; t: number }
  // Host -> Client
  | { type: 'welcome'; yourId: string; lobby: LobbyState }
  | { type: 'pong'; t: number }
  | { type: 'lobby'; lobby: LobbyState }
  | { type: 'start_match'; modeId: GameModeId; stageId: StageId; colorPresetId: ColorPresetId; durationSec: number; actors: ActorInitInfo[] }
  | { type: 'state'; timeRemaining: number; actors: ActorSnapshot[]; modeSnap?: ModeSnapshot }
  | { type: 'paint'; ev: PaintNetEvent }
  | { type: 'paint_line'; ev: PaintLineNetEvent }
  | { type: 'fx'; ev: FxNetEvent }
  | { type: 'hit_confirm'; attackerId: string }
  | { type: 'splat'; victimId: string; attackerId: string | null; attackerName: string; victimName: string; attackerTeam: TeamId; x: number; y: number; z: number }
  | { type: 'match_end'; modeId: GameModeId; scores: TurfScoreResult; scoreboard: ScoreboardEntry[]; rankedWinner?: TeamId; rankedScore1?: number; rankedScore2?: number; knockout?: boolean }
  | { type: 'actor_kit_changed'; actorId: string; kitId: WeaponKitId; gear: GearAbilityId[] }
  | { type: 'return_lobby' };

const ROOM_PREFIX = 'inkturf-room-';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const PEER_CONFIG = {
  config: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun.cloudflare.com:3478' },
    ],
  },
};

export function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
}

export function getInviteUrl(roomCode: string): string {
  if (typeof window === 'undefined') return '';
  return `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(roomCode)}`;
}

export class NetworkManager {
  public mode: NetMode = 'offline';
  public localId = 'local';
  public roomCode = '';
  public statusText = '';
  public pingMs = 0;

  private peer: Peer | null = null;
  private hostConn: DataConnection | null = null;
  private clientConns = new Map<string, DataConnection>();
  private pingTimer: number | null = null;
  private hostRetries = 0;

  public onStatusChange?: (status: string, connected: boolean) => void;
  public onMessage?: (fromPeerId: string, msg: NetMessage) => void;
  public onClientJoined?: (peerId: string) => void;
  public onClientLeft?: (peerId: string) => void;
  public onHostDisconnected?: () => void;
  public onError?: (errText: string) => void;

  public get connectedClientCount(): number {
    return this.clientConns.size;
  }

  public hostRoom(): void {
    this.disconnect();
    this.mode = 'host';
    this.hostRetries = 0;
    this.tryCreateHostPeer();
  }

  private tryCreateHostPeer(): void {
    const code = generateRoomCode();
    this.roomCode = code;
    this.localId = `${ROOM_PREFIX}${code}`;
    this.setStatus('Creating room...', false);

    try {
      const peer = new Peer(this.localId, PEER_CONFIG);
      this.peer = peer;

      peer.on('open', (id) => {
        this.localId = id;
        this.setStatus(`Room ${code} ready! Share code or link.`, true);
      });

      peer.on('connection', (conn) => {
        if (this.clientConns.size >= 7) {
          conn.on('open', () => conn.close());
          return;
        }
        conn.on('open', () => {
          this.clientConns.set(conn.peer, conn);
          this.onClientJoined?.(conn.peer);
          this.setStatus(`Room ${this.roomCode} · ${this.clientConns.size + 1} player(s)`, true);
        });
        conn.on('data', (raw) => {
          const msg = raw as NetMessage;
          if (!msg || typeof msg !== 'object') return;
          if (msg.type === 'ping') {
            conn.send({ type: 'pong', t: msg.t } satisfies NetMessage);
            return;
          }
          this.onMessage?.(conn.peer, msg);
        });
        conn.on('close', () => {
          this.clientConns.delete(conn.peer);
          this.onClientLeft?.(conn.peer);
          this.setStatus(`Room ${this.roomCode} · ${this.clientConns.size + 1} player(s)`, true);
        });
        conn.on('error', () => {
          this.clientConns.delete(conn.peer);
          this.onClientLeft?.(conn.peer);
        });
      });

      peer.on('error', (err) => {
        if (err.type === 'unavailable-id' && this.hostRetries < 4) {
          this.hostRetries++;
          peer.destroy();
          this.tryCreateHostPeer();
          return;
        }
        const message = `Hosting error: ${err.message || err.type}`;
        this.setStatus(message, false);
        this.onError?.(message);
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      this.setStatus(`WebRTC error: ${msg}`, false);
      this.onError?.(msg);
    }
  }

  public joinRoom(rawCode: string, profile: { name: string; kitId: WeaponKitId; gear: [GearAbilityId, GearAbilityId, GearAbilityId] }): void {
    const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length < 4) {
      this.setStatus('Enter a valid 4-character room code.', false);
      return;
    }

    this.disconnect();
    this.mode = 'client';
    this.roomCode = code;
    const hostPeerId = `${ROOM_PREFIX}${code}`;
    this.setStatus(`Connecting to room ${code}...`, false);

    try {
      const peer = new Peer(PEER_CONFIG);
      this.peer = peer;

      peer.on('open', (myId) => {
        this.localId = myId;
        const conn = peer.connect(hostPeerId, { reliable: false });
        this.hostConn = conn;

        conn.on('open', () => {
          this.setStatus(`Connected to room ${code}!`, true);
          conn.send({
            type: 'hello',
            name: profile.name,
            kitId: profile.kitId,
            gear: profile.gear,
          } satisfies NetMessage);
          this.startPingLoop();
        });

        conn.on('data', (raw) => {
          const msg = raw as NetMessage;
          if (!msg || typeof msg !== 'object') return;
          if (msg.type === 'pong') {
            this.pingMs = Math.max(0, Math.round(performance.now() - msg.t));
            return;
          }
          this.onMessage?.(hostPeerId, msg);
        });

        conn.on('close', () => {
          this.stopPingLoop();
          this.setStatus('Host disconnected.', false);
          this.onHostDisconnected?.();
        });

        conn.on('error', (err) => {
          this.setStatus(`Connection error: ${err.message || err.type}`, false);
          this.onError?.(String(err));
        });
      });

      peer.on('error', (err) => {
        const message =
          err.type === 'peer-unavailable'
            ? `Room ${code} not found. Check the code!`
            : `Network error: ${err.message || err.type}`;
        this.setStatus(message, false);
        this.onError?.(message);
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      this.setStatus(`WebRTC error: ${msg}`, false);
      this.onError?.(msg);
    }
  }

  private startPingLoop(): void {
    this.stopPingLoop();
    this.pingTimer = window.setInterval(() => {
      if (this.hostConn && this.hostConn.open) {
        this.hostConn.send({ type: 'ping', t: performance.now() } satisfies NetMessage);
      }
    }, 2000);
  }

  private stopPingLoop(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  public sendToHost(msg: NetMessage): void {
    if (this.mode === 'client' && this.hostConn && this.hostConn.open) {
      this.hostConn.send(msg);
    }
  }

  public sendToPeer(peerId: string, msg: NetMessage): void {
    const conn = this.clientConns.get(peerId);
    if (conn && conn.open) {
      conn.send(msg);
    }
  }

  public broadcast(msg: NetMessage, excludePeerId?: string): void {
    if (this.mode !== 'host') return;
    for (const [id, conn] of this.clientConns.entries()) {
      if (id === excludePeerId) continue;
      if (conn.open) {
        conn.send(msg);
      }
    }
  }

  public disconnect(): void {
    this.stopPingLoop();
    if (this.hostConn) {
      try { this.hostConn.close(); } catch { /* ignore */ }
      this.hostConn = null;
    }
    for (const conn of this.clientConns.values()) {
      try { conn.close(); } catch { /* ignore */ }
    }
    this.clientConns.clear();
    if (this.peer) {
      try { this.peer.destroy(); } catch { /* ignore */ }
      this.peer = null;
    }
    this.mode = 'offline';
    this.roomCode = '';
    this.pingMs = 0;
  }

  private setStatus(text: string, connected: boolean): void {
    this.statusText = text;
    this.onStatusChange?.(text, connected);
  }
}
