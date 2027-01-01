import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import {
  ActorInput,
  ColorPresetId,
  GameModeId,
  GearAbilityId,
  PlayerLoadout,
  StageId,
  TeamId,
  TurfScoreResult,
  WeaponClass,
  WeaponKitId,
} from './types';
import { applyColorPreset, MATCH_CONFIG, PLAYER_CONFIG, TEAM_COLORS } from './config';
import {
  COLOR_PRESET_LIST,
  GAME_MODE_LIST,
  GAME_MODES,
  GEAR_ABILITIES,
  GEAR_ABILITY_LIST,
  SPECIAL_WEAPONS,
  STAGE_LIST,
  SUB_WEAPONS,
  getWeaponIconSvg,
  WEAPON_CLASSES,
  WEAPON_KIT_LIST,
  WEAPON_KITS,
} from './loadouts';
import { Arena } from './arena';
import { AudioManager } from './audio';
import { Character, WeaponActionCallbacks } from './player';
import { WeaponSystem } from './weapons';
import { BotController } from './ai';
import { ModeController } from './modes';
import {
  ActorInitInfo,
  FxNetEvent,
  getInviteUrl,
  LobbyMember,
  LobbyState,
  NetMessage,
  NetworkManager,
  ScoreboardEntry,
  SerializedInput,
} from './network';

type MatchPhase = 'start' | 'playing' | 'finished';

const BOT_KIT_POOL: WeaponKitId[] = [
  'splattershot',
  'splat_roller',
  'splat_dualies',
  'slosher',
  'splat_charger',
  'aerospray',
  'blaster',
  'heavy_splatling',
];

const ALLY_NAMES = ['Splash', 'Fizz', 'Blaze', 'Pebble'];
const ENEMY_NAMES = ['Drift', 'Volt', 'Nova', 'Surge'];

interface RemoteInputBuffer {
  latest: SerializedInput;
  fireJustPressed: boolean;
  fireJustReleased: boolean;
  throwBomb: boolean;
  activateSpecial: boolean;
  dodgeRoll: boolean;
  booyahMash: boolean;
  superJumpTarget: [number, number, number] | null;
}

export class Game {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly composer: EffectComposer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly audio: AudioManager;
  private readonly arena: Arena;
  private readonly weapons: WeaponSystem;
  private readonly modes: ModeController;
  private readonly net = new NetworkManager();
  private inMatchMenu = false;
  private activeHubTab: 'battle' | 'equip' | 'guide' = 'battle';
  private weaponFilter: 'all' | WeaponClass = 'all';

  private characters: Character[] = [];
  private bots: { character: Character; controller: BotController }[] = [];
  private player!: Character;
  private readonly actions: WeaponActionCallbacks;

  private playerName = 'Player';
  private localPlayerId = 'local';
  private localTeam: 1 | 2 = 1;
  private fillBots = true;
  private lobbyMembers: LobbyMember[] = [];
  private remoteInputs = new Map<string, RemoteInputBuffer>();
  private stateBroadcastAccum = 0;
  private clientInputAccum = 0;
  private lastClientSnapshots = new Map<string, import('./network').ActorSnapshot>();

  private loadout: PlayerLoadout = {
    modeId: 'turf_war',
    weaponId: 'splattershot',
    stageId: 'urchin_underpass',
    colorPresetId: 'orange_blue',
    gear: ['swim_speed', 'ink_saver_main', 'special_charge'],
    matchDurationSec: MATCH_CONFIG.durationSeconds,
  };

  private phase: MatchPhase = 'start';
  private timeRemaining = MATCH_CONFIG.durationSeconds;
  private lastFrameTime = 0;

  // Input state
  private keys = new Set<string>();
  private mouseDownLeft = false;
  private fireJustPressedQueued = false;
  private fireJustReleasedQueued = false;
  private bombQueued = false;
  private specialQueued = false;
  private clamQueued = false;
  private pendingSuperJumpTarget: [number, number, number] | null = null;
  private mapVisible = false;
  private pointerLocked = false;
  private cameraYaw = 0;
  private cameraPitch = -0.12;
  private hitMarkerTimer = 0;
  private bannerTimer = 0;
  private oneMinuteAnnounced = false;
  private lastCountdownSec = 11;
  private crushCooldowns = new Map<string, number>();

  // DOM elements
  private readonly hudEl = document.getElementById('hud')!;
  private readonly startOverlayEl = document.getElementById('start-overlay')!;
  private readonly resultsOverlayEl = document.getElementById('results-overlay')!;
  private readonly timerBoxEl = document.getElementById('timer-box')!;
  private readonly timerTextEl = document.getElementById('timer-text')!;
  private readonly netPillEl = document.getElementById('net-pill')!;
  private readonly team1LabelEl = document.getElementById('team1-label')!;
  private readonly team2LabelEl = document.getElementById('team2-label')!;
  private readonly orangeIconsEl = document.getElementById('orange-team-icons')!;
  private readonly blueIconsEl = document.getElementById('blue-team-icons')!;
  private readonly specialWrapEl = document.getElementById('special-gauge-wrap')!;
  private readonly specialRingFillEl = document.getElementById('special-ring-fill') as unknown as SVGCircleElement;
  private readonly specialPctEl = document.getElementById('special-pct')!;
  private readonly specialKeyEl = document.getElementById('special-key')!;
  private readonly chRingEl = document.getElementById('ch-ring')!;
  private readonly chTargetXEl = document.getElementById('ch-target-x')!;
  private readonly chargerRingSvgEl = document.getElementById('charger-ring-svg')!;
  private readonly chargerRingFillEl = document.getElementById('charger-ring-fill') as unknown as SVGCircleElement;
  private readonly dualiesReticleEl = document.getElementById('dualies-reticle')!;
  private readonly rollerBracketEl = document.getElementById('roller-bracket')!;
  private readonly muzzleReticleEl = document.getElementById('muzzle-reticle')!;
  private readonly hitMarkerEl = document.getElementById('hit-marker')!;
  private readonly turfMapOverlayEl = document.getElementById('turf-map-overlay')!;
  private readonly turfMapCanvas = document.getElementById('turf-map-canvas') as HTMLCanvasElement;
  private readonly turfMapLivePctEl = document.getElementById('turf-map-live-pct')!;
  private readonly killFeedEl = document.getElementById('kill-feed')!;
  private readonly statusBannerEl = document.getElementById('status-banner')!;
  private readonly damageVignetteEl = document.getElementById('damage-vignette')!;
  private readonly respawnOverlayEl = document.getElementById('respawn-overlay')!;
  private readonly respawnByEl = document.getElementById('respawn-by')!;
  private readonly respawnTimerEl = document.getElementById('respawn-timer')!;
  private readonly formIndicatorEl = document.getElementById('form-indicator')!;
  private readonly hudKitLineEl = document.getElementById('hud-kit-line')!;
  private readonly inkLabelEl = document.getElementById('ink-label')!;
  private readonly turfPTextEl = document.getElementById('turf-p-text')!;
  private readonly inkPctTextEl = document.getElementById('ink-pct-text')!;
  private readonly inkBarFillEl = document.getElementById('ink-bar-fill')!;
  private readonly inkBombLineEl = document.getElementById('ink-bomb-line')!;
  private readonly hpTextEl = document.getElementById('hp-text')!;
  private readonly hpBarFillEl = document.getElementById('hp-bar-fill')!;
  private readonly winnerTitleEl = document.getElementById('winner-title')!;
  private readonly resultTeam1NameEl = document.getElementById('result-team1-name')!;
  private readonly resultTeam2NameEl = document.getElementById('result-team2-name')!;
  private readonly resultBarOrangeEl = document.getElementById('result-bar-orange')!;
  private readonly resultBarBlueEl = document.getElementById('result-bar-blue')!;
  private readonly resultOrangePctEl = document.getElementById('result-orange-pct')!;
  private readonly resultBluePctEl = document.getElementById('result-blue-pct')!;
  private readonly resultStatsEl = document.getElementById('result-player-stats')!;
  private readonly resultsScoreboardEl = document.getElementById('results-scoreboard')!;
  private readonly playBtn = document.getElementById('play-btn') as HTMLButtonElement;
  private readonly playAgainBtn = document.getElementById('play-again-btn') as HTMLButtonElement;
  private readonly changeLoadoutBtn = document.getElementById('change-loadout-btn') as HTMLButtonElement;
  private readonly weaponGridEl = document.getElementById('weapon-grid')!;
  private readonly weaponDetailBarEl = document.getElementById('weapon-detail-bar')!;
  private readonly stageListEl = document.getElementById('stage-list')!;
  private readonly colorListEl = document.getElementById('color-list')!;
  private readonly gearRowEl = document.getElementById('gear-row')!;

  // Multiplayer DOM
  private readonly playerNameInput = document.getElementById('player-name-input') as HTMLInputElement;
  private readonly modeSoloBtn = document.getElementById('mode-solo-btn')!;
  private readonly modeHostBtn = document.getElementById('mode-host-btn')!;
  private readonly modeJoinBtn = document.getElementById('mode-join-btn')!;
  private readonly mpPanelEl = document.getElementById('mp-panel')!;
  private readonly mpHostControlsEl = document.getElementById('mp-host-controls')!;
  private readonly mpJoinControlsEl = document.getElementById('mp-join-controls')!;
  private readonly roomCodeDisplayEl = document.getElementById('room-code-display')!;
  private readonly copyInviteBtn = document.getElementById('copy-invite-btn')!;
  private readonly fillBotsToggle = document.getElementById('fill-bots-toggle') as HTMLInputElement;
  private readonly hostLeaveBtn = document.getElementById('host-leave-btn')!;
  private readonly joinCodeInput = document.getElementById('join-code-input') as HTMLInputElement;
  private readonly joinRoomBtn = document.getElementById('join-room-btn')!;
  private readonly joinCancelBtn = document.getElementById('join-cancel-btn')!;
  private readonly mpStatusEl = document.getElementById('mp-status')!;
  private readonly switchTeamBtn = document.getElementById('switch-team-btn')!;
  private readonly mpRosterEl = document.getElementById('mp-roster')!;
  private readonly rosterHdrT1El = document.getElementById('roster-hdr-t1')!;
  private readonly rosterHdrT2El = document.getElementById('roster-hdr-t2')!;
  private readonly mpRosterTeam1El = document.getElementById('mp-roster-team1')!;
  private readonly mpRosterTeam2El = document.getElementById('mp-roster-team2')!;
  private readonly modeGridEl = document.getElementById('mode-grid')!;
  private readonly hubSummaryEl = document.getElementById('hub-summary')!;
  private readonly endMatchBtn = document.getElementById('end-match-btn') as HTMLButtonElement;
  private readonly tabBattleBtn = document.getElementById('tab-battle-btn')!;
  private readonly tabEquipBtn = document.getElementById('tab-equip-btn')!;
  private readonly tabGuideBtn = document.getElementById('tab-guide-btn')!;
  private readonly tabBattleEl = document.getElementById('tab-battle')!;
  private readonly tabEquipEl = document.getElementById('tab-equip')!;
  private readonly tabGuideEl = document.getElementById('tab-guide')!;
  private readonly rankedHudEl = document.getElementById('ranked-hud')!;
  private readonly rhScore1El = document.getElementById('rh-score1')!;
  private readonly rhScore2El = document.getElementById('rh-score2')!;
  private readonly rhPen1El = document.getElementById('rh-pen1')!;
  private readonly rhPen2El = document.getElementById('rh-pen2')!;
  private readonly rhModeLabelEl = document.getElementById('rh-mode-label')!;
  private readonly rhStatusTextEl = document.getElementById('rh-status-text')!;
  private readonly resultsBannerEl = document.getElementById('results-banner')!;
  private readonly weaponClassTabsEl = document.getElementById('weapon-class-tabs')!;
  private readonly openEquipBtn = document.getElementById('open-equip-btn')!;
  private readonly equipDoneBtn = document.getElementById('equip-done-btn')!;
  private readonly guideDoneBtn = document.getElementById('guide-done-btn')!;
  private readonly footerWpnIconEl = document.getElementById('footer-wpn-icon')!;
  private readonly footerWpnNameEl = document.getElementById('footer-wpn-name')!;
  private readonly footerWpnKitEl = document.getElementById('footer-wpn-kit')!;

  constructor(private readonly canvas: HTMLCanvasElement) {
    try {
      const saved = localStorage.getItem('inkturf_name');
      if (saved) this.playerName = saved.slice(0, 14);
    } catch { /* ignore */ }
    this.playerNameInput.value = this.playerName;

    applyColorPreset(this.loadout.colorPresetId);

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.88;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x7fd4ff);
    this.scene.fog = new THREE.Fog(0xdff5ff, 68, 155);

    // Procedural PMREM studio environment map for crisp wet-ink specular reflections (low intensity so concrete stays rich grey)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.35;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(64, window.innerWidth / window.innerHeight, 0.1, 220);

    // Post-processing: subtle UnrealBloomPass tuned above diffuse concrete luminance + OutputPass
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.16, // subtle bloom only on true emissive/specular glints, no haze on concrete
      0.3,
      1.15
    );
    this.composer.addPass(bloomPass);
    this.composer.addPass(new OutputPass());

    this.audio = new AudioManager();
    this.arena = new Arena(this.scene);
    this.weapons = new WeaponSystem(this.scene);
    this.modes = new ModeController(this.scene);

    // Broadcast paint events when hosting
    this.arena.onPaintBroadcast = (ev) => {
      if (this.net.mode === 'host') {
        this.net.broadcast({ type: 'paint', ev });
      }
    };
    this.arena.onPaintLineBroadcast = (ev) => {
      if (this.net.mode === 'host') {
        this.net.broadcast({ type: 'paint_line', ev });
      }
    };

    this.actions = {
      onShooterFire: (shooter, origin, dir) => {
        this.weapons.spawnShooterShot(shooter, origin, dir);
        this.emitFx({ kind: 'shooter', ownerId: shooter.id, ox: origin.x, oy: origin.y, oz: origin.z, dx: dir.x, dy: dir.y, dz: dir.z });
      },
      onBlasterFire: (shooter, origin, dir) => {
        this.weapons.spawnBlasterShot(shooter, origin, dir);
        this.emitFx({ kind: 'blaster', ownerId: shooter.id, ox: origin.x, oy: origin.y, oz: origin.z, dx: dir.x, dy: dir.y, dz: dir.z });
      },
      onRainmakerFire: (shooter, origin, dir) => {
        this.weapons.spawnRainmakerTornado(shooter, origin, dir);
        this.emitFx({ kind: 'rainmaker', ownerId: shooter.id, ox: origin.x, oy: origin.y, oz: origin.z, dx: dir.x, dy: dir.y, dz: dir.z });
      },
      onRollerFlick: (shooter, origin, dir, isVertical) => {
        this.weapons.spawnRollerFlick(shooter, origin, dir, isVertical);
        this.emitFx({ kind: 'roller_flick', ownerId: shooter.id, ox: origin.x, oy: origin.y, oz: origin.z, dx: dir.x, dy: dir.y, dz: dir.z, isVertical });
      },
      onChargerFire: (shooter, origin, dir, chargeRatio) => {
        this.weapons.spawnChargerBeam(shooter, origin, dir, chargeRatio, this.arena, this.characters, this.audio, this.handleHitConfirm, this.handleSplat);
        this.emitFx({ kind: 'charger_beam', ownerId: shooter.id, ox: origin.x, oy: origin.y, oz: origin.z, dx: dir.x, dy: dir.y, dz: dir.z, chargeRatio });
      },
      onSlosherFire: (shooter, origin, dir) => {
        this.weapons.spawnSlosherGlob(shooter, origin, dir);
        this.emitFx({ kind: 'slosher', ownerId: shooter.id, ox: origin.x, oy: origin.y, oz: origin.z, dx: dir.x, dy: dir.y, dz: dir.z });
      },
      onThrowSub: (shooter, origin, dir) => {
        this.weapons.spawnSubWeapon(shooter, origin, dir, shooter.kit.subId);
        this.emitFx({ kind: 'sub', ownerId: shooter.id, ox: origin.x, oy: origin.y, oz: origin.z, dx: dir.x, dy: dir.y, dz: dir.z, subId: shooter.kit.subId });
      },
      onTrizookaFire: (shooter, origin, dir) => {
        this.weapons.spawnTrizookaShot(shooter, origin, dir);
        this.emitFx({ kind: 'trizooka', ownerId: shooter.id, ox: origin.x, oy: origin.y, oz: origin.z, dx: dir.x, dy: dir.y, dz: dir.z });
      },
      onInkStormDeploy: (shooter, origin, dir) => {
        this.weapons.spawnInkStorm(shooter, origin, dir);
        this.emitFx({ kind: 'ink_storm', ownerId: shooter.id, ox: origin.x, oy: origin.y, oz: origin.z, dx: dir.x, dy: dir.y, dz: dir.z });
      },
      onWaveBreakerDeploy: (shooter, origin, dir) => {
        this.weapons.spawnWaveBreaker(shooter, origin, this.arena);
        this.emitFx({ kind: 'wave_breaker', ownerId: shooter.id, ox: origin.x, oy: origin.y, oz: origin.z, dx: dir.x, dy: dir.y, dz: dir.z });
      },
      onBooyahLaunch: (shooter, origin, dir) => {
        this.weapons.spawnBooyahBomb(shooter, origin, dir);
        this.emitFx({ kind: 'booyah', ownerId: shooter.id, ox: origin.x, oy: origin.y, oz: origin.z, dx: dir.x, dy: dir.y, dz: dir.z });
      },
      onReefsliderDetonate: (owner, pos) => {
        this.weapons.detonateReefslider(owner, pos, this.arena, this.characters, this.audio, this.handleHitConfirm, this.handleSplat);
        this.emitFx({ kind: 'reefslider', ownerId: owner.id, ox: pos.x, oy: pos.y, oz: pos.z, dx: 0, dy: 1, dz: 0 });
      },
      onCrushEnemy: (victim, attacker, dmg) => {
        victim.takeDamage(dmg, attacker, this.arena, this.audio, this.handleSplat);
        this.handleHitConfirm(attacker);
      },
    };

    this.setupNetworkCallbacks();
    this.rebuildRoster(this.buildSoloActors());
    this.renderLobbyUI();
    this.syncTeamLabels();
    this.bindEvents();
    this.checkUrlRoomInvite();
    this.updateCamera(0.016);

    this.lastFrameTime = performance.now();
    requestAnimationFrame(this.loop);
  }

  private emitFx(ev: FxNetEvent): void {
    if (this.net.mode === 'host') {
      this.net.broadcast({ type: 'fx', ev });
    }
  }

  private checkUrlRoomInvite(): void {
    try {
      const params = new URLSearchParams(window.location.search);
      const room = params.get('room');
      if (room && room.trim().length >= 4) {
        const clean = room.trim().toUpperCase().slice(0, 4);
        this.joinCodeInput.value = clean;
        this.selectModeTab('join');
        this.mpStatusEl.textContent = `Invite link detected for room ${clean}! Enter your name & click JOIN.`;
      }
    } catch { /* ignore */ }
  }

  private setupNetworkCallbacks(): void {
    this.net.onStatusChange = (text, _connected) => {
      this.mpStatusEl.textContent = text;
      if (this.net.mode === 'host') {
        this.roomCodeDisplayEl.textContent = this.net.roomCode || '----';
      }
    };

    this.net.onClientJoined = (peerId) => {
      if (this.net.mode === 'host') {
        this.updateLobbyMemberDisplay();
        this.net.broadcast({ type: 'lobby', lobby: this.getLobbyState() });
      }
      void peerId;
    };

    this.net.onClientLeft = (peerId) => {
      if (this.net.mode !== 'host') return;
      const leftMember = this.lobbyMembers.find((m) => m.id === peerId);
      this.lobbyMembers = this.lobbyMembers.filter((m) => m.id !== peerId);
      this.remoteInputs.delete(peerId);
      if (leftMember) {
        this.mpStatusEl.textContent = `${leftMember.name} left the room. (${this.lobbyMembers.length}/8)`;
      }

      // If mid-match, convert disconnected player into an AI bot seamlessly!
      if (this.phase === 'playing') {
        const char = this.characters.find((c) => c.id === peerId);
        if (char && !this.bots.some((b) => b.character.id === peerId)) {
          char.name = `${char.name} (BOT)`;
          this.bots.push({ character: char, controller: new BotController(char) });
        }
      }
      this.renderLobbyUI();
      this.net.broadcast({ type: 'lobby', lobby: this.getLobbyState() });
    };

    this.net.onHostDisconnected = () => {
      this.lobbyMembers = [];
      this.selectModeTab('solo');
      this.openLobby();
      this.mpPanelEl.classList.remove('hidden');
      this.mpStatusEl.textContent = 'Host disconnected. Returned to lobby.';
    };

    this.net.onMessage = (fromPeerId, msg) => {
      this.handleNetMessage(fromPeerId, msg);
    };
  }

  private handleNetMessage(fromPeerId: string, msg: NetMessage): void {
    if (this.net.mode === 'host') {
      if (msg.type === 'hello') {
        const t1Count = this.lobbyMembers.filter((m) => m.team === 1).length;
        const t2Count = this.lobbyMembers.filter((m) => m.team === 2).length;
        const team: 1 | 2 = t2Count <= t1Count ? 2 : 1;
        const existing = this.lobbyMembers.find((m) => m.id === fromPeerId);
        if (!existing) {
          this.lobbyMembers.push({
            id: fromPeerId,
            name: (msg.name || 'Inkling').slice(0, 14),
            team,
            kitId: msg.kitId,
            gear: msg.gear,
            isHost: false,
          });
        }
        const joinedName = (msg.name || 'Inkling').slice(0, 14);
        const lobby = this.getLobbyState();
        this.net.sendToPeer(fromPeerId, { type: 'welcome', yourId: fromPeerId, lobby });
        this.net.broadcast({ type: 'lobby', lobby });
        this.mpStatusEl.textContent = `✓ ${joinedName} joined! (${this.lobbyMembers.length}/8 in room)`;
        this.audio.unlock();
        this.audio.playSpecialReady();
        this.renderLobbyUI();
      } else if (msg.type === 'change_kit_live') {
        const ch = this.characters.find((c) => c.id === fromPeerId);
        if (ch) {
          ch.setLoadout(msg.kitId, msg.gear);
          this.net.broadcast({ type: 'actor_kit_changed', actorId: fromPeerId, kitId: msg.kitId, gear: msg.gear });
        }
        const m = this.lobbyMembers.find((x) => x.id === fromPeerId);
        if (m) {
          m.kitId = msg.kitId;
          m.gear = msg.gear;
        }
      } else if (msg.type === 'update_profile') {
        const m = this.lobbyMembers.find((x) => x.id === fromPeerId);
        if (m) {
          if (msg.name) m.name = msg.name.slice(0, 14);
          if (msg.kitId) m.kitId = msg.kitId;
          if (msg.gear) m.gear = msg.gear;
          if (msg.team) m.team = msg.team;
          this.renderLobbyUI();
          this.net.broadcast({ type: 'lobby', lobby: this.getLobbyState() });
        }
      } else if (msg.type === 'input') {
        let buf = this.remoteInputs.get(fromPeerId);
        if (!buf) {
          buf = {
            latest: msg.input,
            fireJustPressed: false,
            fireJustReleased: false,
            throwBomb: false,
            activateSpecial: false,
            dodgeRoll: false,
            booyahMash: false,
            superJumpTarget: null,
          };
          this.remoteInputs.set(fromPeerId, buf);
        }
        buf.latest = msg.input;
        if (msg.input.fireJustPressed) buf.fireJustPressed = true;
        if (msg.input.fireJustReleased) buf.fireJustReleased = true;
        if (msg.input.throwBomb) buf.throwBomb = true;
        if (msg.input.activateSpecial) buf.activateSpecial = true;
        if (msg.input.throwClam) (buf as RemoteInputBuffer & { throwClam?: boolean }).throwClam = true;
        if (msg.input.dodgeRoll) buf.dodgeRoll = true;
        if (msg.input.booyahMash) buf.booyahMash = true;
        if (msg.input.superJumpTarget) buf.superJumpTarget = msg.input.superJumpTarget;
      }
      return;
    }

    // ===== CLIENT MESSAGE HANDLING =====
    if (this.net.mode !== 'client') return;
    if (msg.type === 'welcome') {
      this.localPlayerId = msg.yourId;
      this.applyLobbyState(msg.lobby);
    } else if (msg.type === 'lobby') {
      this.applyLobbyState(msg.lobby);
    } else if (msg.type === 'actor_kit_changed') {
      const ch = this.characters.find((c) => c.id === msg.actorId);
      if (ch) ch.setLoadout(msg.kitId, msg.gear);
    } else if (msg.type === 'start_match') {
      this.loadout.modeId = msg.modeId;
      this.loadout.stageId = msg.stageId;
      this.loadout.colorPresetId = msg.colorPresetId;
      this.loadout.matchDurationSec = msg.durationSec;
      applyColorPreset(msg.colorPresetId);
      this.arena.loadStage(msg.stageId);
      this.modes.setup(msg.modeId, msg.stageId, this.arena);
      this.weapons.reset();
      this.weapons.refreshTeamColors();
      this.rebuildRoster(msg.actors);
      this.lastClientSnapshots.clear();
      this.killFeedEl.innerHTML = '';
      this.syncTeamLabels();
      this.startMatchLocal(msg.durationSec);
      this.requestPointerLock();
    } else if (msg.type === 'state') {
      this.timeRemaining = msg.timeRemaining;
      for (const s of msg.actors) {
        this.lastClientSnapshots.set(s.id, s);
      }
      if (msg.modeSnap) {
        this.modes.applySnapshot(msg.modeSnap, this.arena);
      }
    } else if (msg.type === 'paint') {
      const ev = msg.ev;
      this.arena.paintAtWorldPos(
        new THREE.Vector3(ev.x, ev.y, ev.z),
        new THREE.Vector3(ev.nx, ev.ny, ev.nz),
        ev.r,
        ev.team,
        ev.seed,
        true
      );
    } else if (msg.type === 'paint_line') {
      const ev = msg.ev;
      this.arena.paintLine(
        new THREE.Vector3(ev.sx, ev.sy, ev.sz),
        new THREE.Vector3(ev.ex, ev.ey, ev.ez),
        ev.r,
        ev.team,
        true
      );
    } else if (msg.type === 'fx') {
      this.playRemoteFx(msg.ev);
    } else if (msg.type === 'hit_confirm') {
      if (msg.attackerId === this.localPlayerId) {
        this.hitMarkerTimer = 0.14;
        this.audio.playHitConfirm();
      }
    } else if (msg.type === 'splat') {
      this.addKillFeed(msg.attackerName, msg.victimName, msg.attackerTeam);
      this.weapons.spawnInkBurst(new THREE.Vector3(msg.x, msg.y + 0.9, msg.z), msg.attackerTeam, 26, 10);
      if (msg.victimId === this.localPlayerId) {
        this.audio.playSplatKO(true);
      } else if (msg.attackerId === this.localPlayerId) {
        this.audio.playSplatKO(false);
      }
    } else if (msg.type === 'match_end') {
      this.finishMatchWithData(msg.scores, msg.scoreboard, msg.modeId, msg.rankedWinner, msg.rankedScore1, msg.rankedScore2, msg.knockout);
    } else if (msg.type === 'return_lobby') {
      this.openLobby(true);
    }
  }

  private playRemoteFx(ev: FxNetEvent): void {
    const owner = this.characters.find((c) => c.id === ev.ownerId);
    if (!owner) return;
    const origin = new THREE.Vector3(ev.ox, ev.oy, ev.oz);
    const dir = new THREE.Vector3(ev.dx, ev.dy, ev.dz);
    const isLocal = owner.id === this.localPlayerId;

    if (ev.kind === 'shooter') {
      this.weapons.spawnShooterShot(owner, origin, dir);
      this.audio.playShoot(isLocal);
    } else if (ev.kind === 'blaster') {
      this.weapons.spawnBlasterShot(owner, origin, dir);
      this.audio.playTrizookaFire();
    } else if (ev.kind === 'rainmaker') {
      this.weapons.spawnRainmakerTornado(owner, origin, dir);
      this.audio.playTrizookaFire();
    } else if (ev.kind === 'roller_flick') {
      this.weapons.spawnRollerFlick(owner, origin, dir, Boolean(ev.isVertical));
      this.audio.playRollerFlick(Boolean(ev.isVertical));
    } else if (ev.kind === 'charger_beam') {
      this.weapons.spawnChargerBeam(owner, origin, dir, ev.chargeRatio ?? 1, this.arena, this.characters, this.audio, () => {}, () => false, true);
      this.audio.playChargerShot((ev.chargeRatio ?? 1) >= 0.96);
    } else if (ev.kind === 'slosher') {
      this.weapons.spawnSlosherGlob(owner, origin, dir);
      this.audio.playSlosherSplash();
    } else if (ev.kind === 'sub') {
      this.weapons.spawnSubWeapon(owner, origin, dir, ev.subId ?? owner.kit.subId);
      if (isLocal || this.player.position.distanceTo(origin) < 25) this.audio.playBombThrow();
    } else if (ev.kind === 'trizooka') {
      this.weapons.spawnTrizookaShot(owner, origin, dir);
      this.audio.playTrizookaFire();
    } else if (ev.kind === 'ink_storm') {
      this.weapons.spawnInkStorm(owner, origin, dir);
      this.audio.playInkStormDeploy();
    } else if (ev.kind === 'wave_breaker') {
      this.weapons.spawnWaveBreaker(owner, origin, this.arena);
      this.audio.playInkStormDeploy();
    } else if (ev.kind === 'booyah') {
      this.weapons.spawnBooyahBomb(owner, origin, dir);
      this.audio.playBombThrow();
    } else if (ev.kind === 'reefslider') {
      this.weapons.detonateReefslider(owner, origin, this.arena, this.characters, this.audio, () => {}, () => false, true);
    } else if (ev.kind === 'super_jump') {
      this.weapons.spawnSuperJumpMarker(origin, owner.team, 1.4);
      if (isLocal) this.audio.playSuperJumpLaunch();
    }
  }

  private getLobbyState(): LobbyState {
    return {
      roomCode: this.net.roomCode,
      modeId: this.loadout.modeId,
      stageId: this.loadout.stageId,
      colorPresetId: this.loadout.colorPresetId,
      matchDurationSec: this.loadout.matchDurationSec,
      fillBots: this.fillBots,
      members: this.lobbyMembers,
      phase: this.phase === 'playing' ? 'playing' : this.phase === 'finished' ? 'finished' : 'lobby',
    };
  }

  private applyLobbyState(lobby: LobbyState): void {
    this.lobbyMembers = lobby.members;
    const me = this.lobbyMembers.find((m) => m.id === this.localPlayerId);
    if (me) this.localTeam = me.team;

    const colorChanged = this.loadout.colorPresetId !== lobby.colorPresetId;
    const stageChanged = this.loadout.stageId !== lobby.stageId;
    this.loadout.modeId = lobby.modeId;
    this.loadout.stageId = lobby.stageId;
    this.loadout.colorPresetId = lobby.colorPresetId;
    this.loadout.matchDurationSec = lobby.matchDurationSec;
    this.fillBots = lobby.fillBots;
    if (colorChanged) {
      applyColorPreset(lobby.colorPresetId);
      this.weapons.refreshTeamColors();
      for (const c of this.characters) c.refreshTeamColors();
      this.syncTeamLabels();
    }
    if (stageChanged || colorChanged) {
      this.arena.loadStage(lobby.stageId);
    }
    this.renderLobbyUI();
  }

  private updateLobbyMemberDisplay(): void {
    const me = this.lobbyMembers.find((m) => m.id === this.localPlayerId);
    if (me) {
      me.name = this.playerName;
      me.kitId = this.loadout.weaponId;
      me.gear = [...this.loadout.gear];
      me.team = this.localTeam;
    }
  }

  private selectModeTab(mode: 'solo' | 'host' | 'join'): void {
    this.modeSoloBtn.classList.toggle('active', mode === 'solo');
    this.modeHostBtn.classList.toggle('active', mode === 'host');
    this.modeJoinBtn.classList.toggle('active', mode === 'join');

    if (mode === 'solo') {
      if (this.net.mode !== 'offline') this.net.disconnect();
      this.lobbyMembers = [];
      this.localPlayerId = 'local';
      this.localTeam = 1;
      this.mpPanelEl.classList.add('hidden');
      this.mpHostControlsEl.classList.add('hidden');
      this.mpJoinControlsEl.classList.add('hidden');
      this.mpRosterEl.classList.add('hidden');
      this.switchTeamBtn.classList.add('hidden');
      this.playBtn.disabled = false;
      this.playBtn.textContent = 'LET\'S GO!';
    } else if (mode === 'host') {
      this.mpPanelEl.classList.remove('hidden');
      this.mpHostControlsEl.classList.remove('hidden');
      this.mpJoinControlsEl.classList.add('hidden');
      this.mpRosterEl.classList.remove('hidden');
      this.switchTeamBtn.classList.remove('hidden');
      this.playBtn.disabled = false;
      this.playBtn.textContent = 'LET\'S GO!';
      if (this.net.mode !== 'host') {
        this.net.hostRoom();
        this.localPlayerId = this.net.localId;
        this.localTeam = 1;
        this.lobbyMembers = [{
          id: this.localPlayerId,
          name: this.playerName,
          team: 1,
          kitId: this.loadout.weaponId,
          gear: [...this.loadout.gear],
          isHost: true,
        }];
      }
      this.roomCodeDisplayEl.textContent = this.net.roomCode || '----';
    } else {
      if (this.net.mode === 'host') this.net.disconnect();
      this.mpPanelEl.classList.remove('hidden');
      this.mpHostControlsEl.classList.add('hidden');
      this.mpJoinControlsEl.classList.remove('hidden');
      this.mpRosterEl.classList.toggle('hidden', this.net.mode !== 'client');
      this.switchTeamBtn.classList.toggle('hidden', this.net.mode !== 'client');
      this.playBtn.disabled = true;
      this.playBtn.textContent = 'WAITING FOR HOST...';
    }
    this.renderLobbyUI();
  }

  private buildSoloActors(): ActorInitInfo[] {
    const actors: ActorInitInfo[] = [
      {
        id: 'local',
        name: this.playerName,
        team: 1,
        kitId: this.loadout.weaponId,
        gear: [...this.loadout.gear],
        isHuman: true,
        slotIndex: 0,
      },
    ];
    for (let i = 1; i < MATCH_CONFIG.teamSize; i++) {
      actors.push({
        id: `bot-t1-${i}`,
        name: ALLY_NAMES[i] ?? `Ally-${i}`,
        team: 1,
        kitId: BOT_KIT_POOL[i % BOT_KIT_POOL.length],
        gear: ['swim_speed', 'ink_saver_main', 'special_charge'],
        isHuman: false,
        slotIndex: i,
      });
    }
    for (let i = 0; i < MATCH_CONFIG.teamSize; i++) {
      actors.push({
        id: `bot-t2-${i}`,
        name: ENEMY_NAMES[i] ?? `Rival-${i}`,
        team: 2,
        kitId: BOT_KIT_POOL[(i + 1) % BOT_KIT_POOL.length],
        gear: ['swim_speed', 'ink_saver_main', 'special_charge'],
        isHuman: false,
        slotIndex: i,
      });
    }
    return actors;
  }

  private buildOnlineActors(): ActorInitInfo[] {
    this.updateLobbyMemberDisplay();
    const actors: ActorInitInfo[] = [];
    let t1Slot = 0;
    let t2Slot = 0;

    for (const m of this.lobbyMembers) {
      const slotIndex = m.team === 1 ? t1Slot++ : t2Slot++;
      actors.push({
        id: m.id,
        name: m.name,
        team: m.team,
        kitId: m.kitId,
        gear: [...m.gear],
        isHuman: true,
        slotIndex,
      });
    }

    if (this.fillBots) {
      while (t1Slot < MATCH_CONFIG.teamSize) {
        actors.push({
          id: `bot-t1-${t1Slot}`,
          name: ALLY_NAMES[t1Slot % ALLY_NAMES.length],
          team: 1,
          kitId: BOT_KIT_POOL[t1Slot % BOT_KIT_POOL.length],
          gear: ['swim_speed', 'ink_saver_main', 'special_charge'],
          isHuman: false,
          slotIndex: t1Slot,
        });
        t1Slot++;
      }
      while (t2Slot < MATCH_CONFIG.teamSize) {
        actors.push({
          id: `bot-t2-${t2Slot}`,
          name: ENEMY_NAMES[t2Slot % ENEMY_NAMES.length],
          team: 2,
          kitId: BOT_KIT_POOL[(t2Slot + 1) % BOT_KIT_POOL.length],
          gear: ['swim_speed', 'ink_saver_main', 'special_charge'],
          isHuman: false,
          slotIndex: t2Slot,
        });
        t2Slot++;
      }
    }
    return actors;
  }

  private rebuildRoster(actors: ActorInitInfo[]): void {
    for (const c of this.characters) c.dispose(this.scene);
    this.characters = [];
    this.bots = [];

    for (const a of actors) {
      const c = new Character({
        id: a.id,
        name: a.name,
        team: a.team,
        isHuman: a.id === this.localPlayerId,
        spawnPos: this.arena.getSpawnPosition(a.team, a.slotIndex),
        kitId: a.kitId,
        gear: a.gear,
        scene: this.scene,
      });
      this.characters.push(c);
      if (a.id === this.localPlayerId) {
        this.player = c;
        this.localTeam = a.team;
      }
      if (!a.isHuman && this.net.mode !== 'client') {
        this.bots.push({ character: c, controller: new BotController(c) });
      }
    }

    if (!this.player && this.characters.length > 0) {
      this.player = this.characters[0];
      this.player.isHuman = true;
      this.localTeam = this.player.team as 1 | 2;
    }

    this.buildTeamPips();
  }

  private setHubTab(tab: 'battle' | 'equip' | 'guide'): void {
    this.activeHubTab = tab;
    this.tabBattleBtn.classList.toggle('active', tab === 'battle');
    this.tabEquipBtn.classList.toggle('active', tab === 'equip');
    this.tabGuideBtn.classList.toggle('active', tab === 'guide');
    this.tabBattleEl.classList.toggle('hidden', tab !== 'battle');
    this.tabEquipEl.classList.toggle('hidden', tab !== 'equip');
    this.tabGuideEl.classList.toggle('hidden', tab !== 'guide');
  }

  private renderLobbyUI(): void {
    const isClient = this.net.mode === 'client';

    // Game mode cards
    this.modeGridEl.innerHTML = '';
    for (const gm of GAME_MODE_LIST) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.disabled = isClient;
      btn.className = `mode-card ${gm.id === this.loadout.modeId ? 'selected' : ''}`;
      btn.innerHTML = `<div class="mc-badge">${gm.badge}</div><strong>${gm.name}</strong><span>${gm.desc}</span>`;
      btn.addEventListener('click', () => {
        if (isClient) return;
        this.loadout.modeId = gm.id as GameModeId;
        this.loadout.matchDurationSec = gm.defaultDurationSec;
        if (this.net.mode === 'host') this.net.broadcast({ type: 'lobby', lobby: this.getLobbyState() });
        this.renderLobbyUI();
      });
      this.modeGridEl.appendChild(btn);
    }

    // Class filter tabs
    this.weaponClassTabsEl.innerHTML = '';
    for (const cls of WEAPON_CLASSES) {
      const tbtn = document.createElement('button');
      tbtn.type = 'button';
      tbtn.className = `pb-cls-tab ${this.weaponFilter === cls.id ? 'active' : ''}`;
      tbtn.textContent = cls.label;
      tbtn.addEventListener('click', () => {
        this.weaponFilter = cls.id;
        this.renderLobbyUI();
      });
      this.weaponClassTabsEl.appendChild(tbtn);
    }

    // Weapon cards (filtered by selected class)
    this.weaponGridEl.innerHTML = '';
    const filteredKits = this.weaponFilter === 'all'
      ? WEAPON_KIT_LIST
      : WEAPON_KIT_LIST.filter((k) => k.weaponClass === this.weaponFilter);
    for (const kit of filteredKits) {
      const sub = SUB_WEAPONS[kit.subId];
      const sp = SPECIAL_WEAPONS[kit.specialId];
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `weapon-card ${kit.id === this.loadout.weaponId ? 'selected' : ''}`;
      card.innerHTML = `
        <div class="wc-top">
          <span class="wc-icon-wrap">${getWeaponIconSvg(kit.weaponClass)}</span>
          <span class="wc-class">${kit.classLabel}</span>
        </div>
        <div class="wc-name" style="margin-bottom:4px">${kit.name}</div>
        <div class="wc-kit-tags">
          <span class="wc-tag">Sub: ${sub.name}</span>
          <span class="wc-tag">Sp: ${sp.name} (${kit.specialPoints}p)</span>
        </div>
        <div class="wc-stat-row"><span class="wc-stat-label">${kit.stats.statA.label}</span><div class="wc-stat-track"><div class="wc-stat-fill" style="width:${kit.stats.statA.value}%"></div></div></div>
        <div class="wc-stat-row"><span class="wc-stat-label">${kit.stats.statB.label}</span><div class="wc-stat-track"><div class="wc-stat-fill" style="width:${kit.stats.statB.value}%"></div></div></div>
        <div class="wc-stat-row"><span class="wc-stat-label">${kit.stats.statC.label}</span><div class="wc-stat-track"><div class="wc-stat-fill" style="width:${kit.stats.statC.value}%"></div></div></div>
      `;
      card.addEventListener('click', () => {
        this.loadout.weaponId = kit.id;
        this.player?.setLoadout(kit.id, this.loadout.gear);
        this.updateKitHudLine();
        if (this.phase === 'playing') {
          this.notifyLiveKitChange();
        } else {
          this.notifyProfileChanged();
        }
        this.renderLobbyUI();
      });
      this.weaponGridEl.appendChild(card);
    }

    const activeKit = WEAPON_KITS[this.loadout.weaponId];
    this.weaponDetailBarEl.innerHTML = `<strong>${activeKit.name}</strong> — ${activeKit.desc}`;

    // Stages (host/solo controls)
    this.stageListEl.innerHTML = '';
    for (const st of STAGE_LIST) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.disabled = isClient;
      btn.className = `stage-btn ${st.id === this.loadout.stageId ? 'selected' : ''}`;
      btn.innerHTML = `<div><strong>${st.name}</strong><span>${st.subtitle}</span></div>`;
      btn.addEventListener('click', () => {
        if (isClient) return;
        this.loadout.stageId = st.id as StageId;
        this.arena.loadStage(st.id);
        if (this.net.mode === 'host') this.net.broadcast({ type: 'lobby', lobby: this.getLobbyState() });
        this.renderLobbyUI();
      });
      this.stageListEl.appendChild(btn);
    }

    // Ink colors (host/solo controls)
    this.colorListEl.innerHTML = '';
    for (const cp of COLOR_PRESET_LIST) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.disabled = isClient;
      btn.className = `color-btn ${cp.id === this.loadout.colorPresetId ? 'selected' : ''}`;
      btn.innerHTML = `<span class="swatch-pair"><i style="background:${cp.team1.css}"></i><i style="background:${cp.team2.css}"></i></span><span>${cp.label}</span>`;
      btn.addEventListener('click', () => {
        if (isClient) return;
        this.loadout.colorPresetId = cp.id as ColorPresetId;
        applyColorPreset(cp.id);
        this.arena.loadStage(this.loadout.stageId);
        this.weapons.refreshTeamColors();
        for (const c of this.characters) c.refreshTeamColors();
        this.syncTeamLabels();
        if (this.net.mode === 'host') this.net.broadcast({ type: 'lobby', lobby: this.getLobbyState() });
        this.renderLobbyUI();
      });
      this.colorListEl.appendChild(btn);
    }

    // Gear abilities
    const pieceLabels = ['HEAD', 'CLOTHES', 'SHOES'];
    this.gearRowEl.innerHTML = '';
    this.loadout.gear.forEach((gid, idx) => {
      const def = GEAR_ABILITIES[gid];
      const slot = document.createElement('button');
      slot.type = 'button';
      slot.className = 'gear-slot';
      slot.title = `${def.name}: ${def.desc}`;
      slot.innerHTML = `<div class="gs-piece">${pieceLabels[idx]}</div><div class="gs-short">${def.short}</div><div class="gs-name">${def.name}</div>`;
      slot.addEventListener('click', () => {
        const curIndex = GEAR_ABILITY_LIST.findIndex((a) => a.id === gid);
        const next = GEAR_ABILITY_LIST[(curIndex + 1) % GEAR_ABILITY_LIST.length];
        this.loadout.gear[idx] = next.id as GearAbilityId;
        this.player?.setLoadout(this.loadout.weaponId, this.loadout.gear);
        this.updateKitHudLine();
        if (this.phase === 'playing') this.notifyLiveKitChange();
        else this.notifyProfileChanged();
        this.renderLobbyUI();
      });
      this.gearRowEl.appendChild(slot);
    });

    // Duration buttons
    document.querySelectorAll<HTMLButtonElement>('.dur-btn').forEach((btn) => {
      btn.disabled = isClient;
      const sec = Number(btn.dataset.sec);
      btn.classList.toggle('active', sec === this.loadout.matchDurationSec);
    });

    // Multiplayer roster rendering
    // Persistent summary footer
    const gmName = GAME_MODES[this.loadout.modeId].name;
    const stName = STAGE_LIST.find((s) => s.id === this.loadout.stageId)?.name ?? this.loadout.stageId;
    const eqKit = WEAPON_KITS[this.loadout.weaponId];
    this.footerWpnIconEl.innerHTML = getWeaponIconSvg(eqKit.weaponClass);
    this.footerWpnNameEl.textContent = eqKit.name;
    this.footerWpnKitEl.textContent = `${SUB_WEAPONS[eqKit.subId].name} · ${SPECIAL_WEAPONS[eqKit.specialId].name}`;
    this.hubSummaryEl.textContent = `${gmName}  ·  ${stName}`;
    this.endMatchBtn.classList.toggle('hidden', !this.inMatchMenu || this.net.mode === 'client');
    if (this.inMatchMenu) {
      this.playBtn.disabled = false;
      this.playBtn.textContent = 'RESUME MATCH';
    }

    // Authentic 4-slot Alpha vs Bravo Private Battle cards (Solo & Online!)
    this.rosterHdrT1El.textContent = TEAM_COLORS[1].name.toUpperCase();
    this.rosterHdrT2El.textContent = TEAM_COLORS[2].name.toUpperCase();
    const membersToShow: LobbyMember[] =
      this.net.mode === 'offline'
        ? [{
            id: this.localPlayerId,
            name: this.playerName,
            team: this.localTeam,
            kitId: this.loadout.weaponId,
            gear: [...this.loadout.gear],
            isHost: true,
          }]
        : this.lobbyMembers;

    const renderTeamSlots = (el: HTMLElement, team: 1 | 2) => {
      el.innerHTML = '';
      const humans = membersToShow.filter((m) => m.team === team);
      for (let i = 0; i < 4; i++) {
        const slot = document.createElement('div');
        if (i < humans.length) {
          const m = humans[i];
          const isYou = m.id === this.localPlayerId;
          const k = WEAPON_KITS[m.kitId];
          slot.className = `pb-slot ${isYou ? 'you' : ''}`;
          slot.innerHTML = `
            <span class="pb-slot-icon">${getWeaponIconSvg(k.weaponClass)}</span>
            <div class="pb-slot-info">
              <div class="pb-slot-name">${m.name}${m.isHost ? ' ★' : ''}</div>
              <div class="pb-slot-wpn">${k.name}</div>
            </div>
            ${isYou ? '<span class="pb-slot-badge">YOU</span>' : ''}
          `;
        } else if (this.fillBots) {
          const botName = team === 1 ? ALLY_NAMES[i % ALLY_NAMES.length] : ENEMY_NAMES[i % ENEMY_NAMES.length];
          const botKit = WEAPON_KITS[BOT_KIT_POOL[(i + (team === 2 ? 2 : 0)) % BOT_KIT_POOL.length]];
          slot.className = 'pb-slot bot';
          slot.innerHTML = `
            <span class="pb-slot-icon">${getWeaponIconSvg(botKit.weaponClass)}</span>
            <div class="pb-slot-info">
              <div class="pb-slot-name">${botName}</div>
              <div class="pb-slot-wpn">${botKit.name}</div>
            </div>
            <span class="pb-slot-badge bot-b">BOT</span>
          `;
        } else {
          slot.className = 'pb-slot empty';
          slot.textContent = 'OPEN SLOT';
        }
        el.appendChild(slot);
      }
    };
    renderTeamSlots(this.mpRosterTeam1El, 1);
    renderTeamSlots(this.mpRosterTeam2El, 2);

    if (this.net.mode === 'client' && !this.inMatchMenu) {
      this.playBtn.disabled = true;
      this.playBtn.textContent = 'WAITING FOR HOST...';
    }
  }

  private notifyLiveKitChange(): void {
    if (this.net.mode === 'host') {
      this.net.broadcast({ type: 'actor_kit_changed', actorId: this.localPlayerId, kitId: this.loadout.weaponId, gear: [...this.loadout.gear] });
    } else if (this.net.mode === 'client') {
      this.net.sendToHost({ type: 'change_kit_live', kitId: this.loadout.weaponId, gear: [...this.loadout.gear] });
    }
    this.notifyProfileChanged();
  }

  private updateKitHudLine(): void {
    if (!this.player) return;
    const kit = this.player.kit;
    const sub = SUB_WEAPONS[kit.subId];
    this.hudKitLineEl.textContent = `${kit.name} · ${sub.name}`;
    const effCost = Math.min(100, Math.round(sub.inkCost * this.player.gearMods.subInkCostMult));
    this.inkBombLineEl.style.left = `${effCost}%`;
  }

  private notifyProfileChanged(): void {
    if (this.net.mode === 'host') {
      this.updateLobbyMemberDisplay();
      this.net.broadcast({ type: 'lobby', lobby: this.getLobbyState() });
    } else if (this.net.mode === 'client') {
      this.net.sendToHost({
        type: 'update_profile',
        name: this.playerName,
        kitId: this.loadout.weaponId,
        gear: [...this.loadout.gear],
        team: this.localTeam,
      });
    }
  }

  private syncTeamLabels(): void {
    this.team1LabelEl.textContent = TEAM_COLORS[1].name.toUpperCase().split(' ').pop() ?? 'TEAM 1';
    this.team2LabelEl.textContent = TEAM_COLORS[2].name.toUpperCase().split(' ').pop() ?? 'TEAM 2';
    this.resultTeam1NameEl.textContent = TEAM_COLORS[1].name.toUpperCase();
    this.resultTeam2NameEl.textContent = TEAM_COLORS[2].name.toUpperCase();
  }

  private buildTeamPips(): void {
    this.orangeIconsEl.innerHTML = '';
    this.blueIconsEl.innerHTML = '';
    for (const c of this.characters) {
      const pip = document.createElement('div');
      pip.className = `squid-pip ${c.team === 1 ? 'orange' : 'blue'}`;
      pip.dataset.charId = c.id;
      if (c.team === 1) this.orangeIconsEl.appendChild(pip);
      else this.blueIconsEl.appendChild(pip);
    }
  }

  private bindEvents(): void {
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this.composer.setSize(window.innerWidth, window.innerHeight);
    });

    this.playerNameInput.addEventListener('input', () => {
      const val = this.playerNameInput.value.trim().slice(0, 14) || 'Player';
      this.playerName = val;
      try { localStorage.setItem('inkturf_name', val); } catch { /* ignore */ }
      this.notifyProfileChanged();
    });

    this.tabBattleBtn.addEventListener('click', () => this.setHubTab('battle'));
    this.tabEquipBtn.addEventListener('click', () => this.setHubTab('equip'));
    this.tabGuideBtn.addEventListener('click', () => this.setHubTab('guide'));
    this.openEquipBtn.addEventListener('click', () => this.setHubTab('equip'));
    this.equipDoneBtn.addEventListener('click', () => this.setHubTab('battle'));
    this.guideDoneBtn.addEventListener('click', () => this.setHubTab('battle'));
    this.endMatchBtn.addEventListener('click', () => {
      this.inMatchMenu = false;
      if (this.net.mode === 'host') this.net.broadcast({ type: 'return_lobby' });
      this.openLobby(true);
    });
    this.modeSoloBtn.addEventListener('click', () => this.selectModeTab('solo'));
    this.modeHostBtn.addEventListener('click', () => this.selectModeTab('host'));
    this.modeJoinBtn.addEventListener('click', () => this.selectModeTab('join'));

    this.copyInviteBtn.addEventListener('click', () => {
      if (!this.net.roomCode) return;
      const url = getInviteUrl(this.net.roomCode);
      navigator.clipboard?.writeText(url).catch(() => undefined);
      this.copyInviteBtn.textContent = 'COPIED!';
      setTimeout(() => { this.copyInviteBtn.textContent = 'COPY INVITE LINK'; }, 1600);
    });

    this.fillBotsToggle.addEventListener('change', () => {
      this.fillBots = this.fillBotsToggle.checked;
      if (this.net.mode === 'host') {
        this.net.broadcast({ type: 'lobby', lobby: this.getLobbyState() });
      }
    });

    this.hostLeaveBtn.addEventListener('click', () => this.selectModeTab('solo'));
    this.joinCancelBtn.addEventListener('click', () => this.selectModeTab('solo'));

    this.joinRoomBtn.addEventListener('click', () => {
      const code = this.joinCodeInput.value.trim().toUpperCase();
      this.net.joinRoom(code, {
        name: this.playerName,
        kitId: this.loadout.weaponId,
        gear: [...this.loadout.gear],
      });
    });

    this.switchTeamBtn.addEventListener('click', () => {
      this.localTeam = this.localTeam === 1 ? 2 : 1;
      this.notifyProfileChanged();
      this.renderLobbyUI();
    });

    document.querySelectorAll<HTMLButtonElement>('.dur-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.net.mode === 'client') return;
        this.loadout.matchDurationSec = Number(btn.dataset.sec) || 180;
        if (this.net.mode === 'host') this.net.broadcast({ type: 'lobby', lobby: this.getLobbyState() });
        this.renderLobbyUI();
      });
    });

    this.playBtn.addEventListener('click', () => {
      if (this.inMatchMenu) {
        this.inMatchMenu = false;
        this.startOverlayEl.classList.add('hidden');
        this.hudEl.classList.remove('hidden');
        this.requestPointerLock();
        return;
      }
      if (this.net.mode === 'client') return;
      this.audio.unlock();
      this.launchMatch();
      this.requestPointerLock();
    });

    this.playAgainBtn.addEventListener('click', () => {
      if (this.net.mode === 'client') {
        this.openLobby(true);
        return;
      }
      this.audio.unlock();
      this.launchMatch();
      this.requestPointerLock();
    });

    this.changeLoadoutBtn.addEventListener('click', () => {
      if (this.net.mode === 'host') {
        this.net.broadcast({ type: 'return_lobby' });
      }
      this.openLobby(true);
    });

    this.canvas.addEventListener('click', () => {
      if (this.phase === 'playing' && !this.pointerLocked) {
        this.audio.unlock();
        this.requestPointerLock();
      }
    });

    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === this.canvas;
      if (!this.pointerLocked) {
        this.mouseDownLeft = false;
        this.keys.clear();
      }
    });

    document.addEventListener('mousemove', (e) => {
      if (!this.pointerLocked || this.phase !== 'playing') return;
      const sensitivity = 0.0022;
      this.cameraYaw -= e.movementX * sensitivity;
      this.cameraPitch = THREE.MathUtils.clamp(this.cameraPitch - e.movementY * sensitivity, -0.78, 0.65);
    });

    window.addEventListener('keydown', (e) => {
      if (document.activeElement === this.playerNameInput || document.activeElement === this.joinCodeInput) {
        return;
      }
      this.keys.add(e.code);
      if ((e.code === 'Escape' || e.code === 'KeyL') && this.phase === 'playing') {
        // Open EQUIP tab mid-match WITHOUT disconnecting from the online room!
        this.inMatchMenu = !this.inMatchMenu;
        if (this.inMatchMenu) {
          if (document.pointerLockElement) document.exitPointerLock?.();
          this.setHubTab('equip');
          this.startOverlayEl.classList.remove('hidden');
          this.renderLobbyUI();
        } else {
          this.startOverlayEl.classList.add('hidden');
          this.hudEl.classList.remove('hidden');
          this.requestPointerLock();
        }
        return;
      }
      if (e.code === 'KeyE' && this.phase === 'playing') this.bombQueued = true;
      if (e.code === 'KeyQ' && this.phase === 'playing') this.specialQueued = true;
      if (e.code === 'KeyF' && this.phase === 'playing') this.clamQueued = true;
      if (e.code === 'KeyV') {
        const on = this.audio.toggleMusic();
        this.showBanner(on ? 'MUSIC: ON' : 'MUSIC: OFF', 1.1);
      }

      if ((e.code === 'KeyM' || e.code === 'Tab') && this.phase === 'playing') {
        e.preventDefault();
        this.mapVisible = e.code === 'KeyM' ? !this.mapVisible : true;
        this.turfMapOverlayEl.classList.toggle('hidden', !this.mapVisible);
      }

      if (this.mapVisible && this.phase === 'playing') {
        const myTeam = this.player.team as 1 | 2;
        const allies = this.characters.filter((c) => c.team === myTeam && c.id !== this.localPlayerId && c.alive);
        if (e.code === 'Digit0') this.triggerSuperJump(this.arena.getSpawnPosition(myTeam, 0));
        else if (e.code === 'Digit1' && allies[0]) this.triggerSuperJump(allies[0].position.clone());
        else if (e.code === 'Digit2' && allies[1]) this.triggerSuperJump(allies[1].position.clone());
        else if (e.code === 'Digit3' && allies[2]) this.triggerSuperJump(allies[2].position.clone());
      }

      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        e.preventDefault();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'Tab' && this.phase === 'playing') {
        this.mapVisible = false;
        this.turfMapOverlayEl.classList.add('hidden');
      }
    });

    window.addEventListener('mousedown', (e) => {
      if (this.phase !== 'playing' || !this.pointerLocked) return;
      if (e.button === 0) {
        this.mouseDownLeft = true;
        this.fireJustPressedQueued = true;
      } else if (e.button === 1) {
        e.preventDefault();
        this.specialQueued = true;
      } else if (e.button === 2) {
        this.bombQueued = true;
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) {
        this.mouseDownLeft = false;
        this.fireJustReleasedQueued = true;
      }
    });

    window.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private triggerSuperJump(pos: THREE.Vector3): void {
    this.mapVisible = false;
    this.turfMapOverlayEl.classList.add('hidden');
    if (this.net.mode === 'client') {
      this.pendingSuperJumpTarget = [pos.x, pos.y, pos.z];
      this.weapons.spawnSuperJumpMarker(pos, this.player.team, 1.4);
      this.showBanner('SUPER JUMP!', 1.2);
      return;
    }
    this.weapons.spawnSuperJumpMarker(pos, this.player.team, 1.4);
    this.emitFx({ kind: 'super_jump', ownerId: this.player.id, ox: pos.x, oy: pos.y, oz: pos.z, dx: 0, dy: 1, dz: 0 });
    this.player.startSuperJump(pos, this.audio);
    this.showBanner('SUPER JUMP!', 1.2);
  }

  private openLobby(keepNetwork = false): void {
    if (!keepNetwork && this.net.mode !== 'offline') {
      this.selectModeTab('solo');
    }
    this.phase = 'start';
    this.inMatchMenu = false;
    this.playBtn.disabled = this.net.mode === 'client';
    this.playBtn.textContent = this.net.mode === 'client' ? 'WAITING FOR HOST...' : 'LET\'S GO!';
    if (document.pointerLockElement) document.exitPointerLock?.();
    this.audio.playSwimLoopUpdate(false, 0);
    this.hudEl.classList.add('hidden');
    this.resultsOverlayEl.classList.add('hidden');
    this.startOverlayEl.classList.remove('hidden');
    this.renderLobbyUI();
  }

  private requestPointerLock(): void {
    try {
      const result = this.canvas.requestPointerLock?.() as unknown as Promise<void> | undefined;
      if (result && typeof result.catch === 'function') result.catch(() => undefined);
    } catch { /* ignore */ }
  }

  private launchMatch(): void {
    const actors = this.net.mode === 'host' ? this.buildOnlineActors() : this.buildSoloActors();
    this.arena.loadStage(this.loadout.stageId);
    this.modes.setup(this.loadout.modeId, this.loadout.stageId, this.arena);
    this.weapons.reset();
    this.weapons.refreshTeamColors();
    this.remoteInputs.clear();
    this.crushCooldowns.clear();
    this.killFeedEl.innerHTML = '';

    this.rebuildRoster(actors);

    if (this.net.mode === 'host') {
      this.net.broadcast({
        type: 'start_match',
        modeId: this.loadout.modeId,
        stageId: this.loadout.stageId,
        colorPresetId: this.loadout.colorPresetId,
        durationSec: this.loadout.matchDurationSec,
        actors,
      });
    }

    this.startMatchLocal(this.loadout.matchDurationSec);
  }

  private startMatchLocal(durationSec: number): void {
    this.phase = 'playing';
    this.timeRemaining = durationSec;
    this.oneMinuteAnnounced = false;
    this.lastCountdownSec = 11;
    this.mapVisible = false;
    this.turfMapOverlayEl.classList.add('hidden');
    this.startOverlayEl.classList.add('hidden');
    this.resultsOverlayEl.classList.add('hidden');
    this.hudEl.classList.remove('hidden');

    this.cameraYaw = this.player.team === 2 ? Math.PI : 0;
    this.cameraPitch = -0.12;
    this.bombQueued = false;
    this.specialQueued = false;
    this.fireJustPressedQueued = false;
    this.fireJustReleasedQueued = false;
    this.pendingSuperJumpTarget = null;
    this.mouseDownLeft = false;
    this.keys.clear();

    this.inMatchMenu = false;
    this.updateKitHudLine();
    this.rankedHudEl.classList.toggle('hidden', this.loadout.modeId === 'turf_war');
    this.rhModeLabelEl.textContent = GAME_MODES[this.loadout.modeId].shortName;

    this.netPillEl.classList.toggle('hidden', this.net.mode === 'offline');
    this.audio.playWhistle(false);
    this.showBanner('READY...', 0.9);
    setTimeout(() => {
      if (this.phase === 'playing') {
        this.showBanner(`GO! — ${GAME_MODES[this.loadout.modeId].shortName}!`, 1.6);
      }
    }, 950);
  }

  private buildScoreboard(): ScoreboardEntry[] {
    return this.characters.map((c) => ({
      id: c.id,
      name: c.name,
      team: c.team as 1 | 2,
      kitName: c.kit.name,
      turfPoints: Math.floor(c.turfPoints),
      kills: c.kills,
      deaths: c.deaths,
      isHuman: c.id === this.localPlayerId || this.lobbyMembers.some((m) => m.id === c.id),
    }));
  }

  private finishMatch(knockoutWinner: TeamId = 0): void {
    const scores = this.arena.computeTurfScores();
    const scoreboard = this.buildScoreboard();
    const isRanked = this.loadout.modeId !== 'turf_war';
    let rankedWinner: TeamId = 0;
    if (isRanked) {
      rankedWinner = knockoutWinner || (this.modes.score1 < this.modes.score2 ? 1 : this.modes.score2 < this.modes.score1 ? 2 : 0);
    }
    if (this.net.mode === 'host') {
      this.net.broadcast({
        type: 'match_end',
        modeId: this.loadout.modeId,
        scores,
        scoreboard,
        rankedWinner,
        rankedScore1: Math.round(this.modes.score1),
        rankedScore2: Math.round(this.modes.score2),
        knockout: knockoutWinner !== 0,
      });
    }
    this.finishMatchWithData(scores, scoreboard, this.loadout.modeId, rankedWinner, Math.round(this.modes.score1), Math.round(this.modes.score2), knockoutWinner !== 0);
  }

  private finishMatchWithData(
    scores: TurfScoreResult,
    scoreboard: ScoreboardEntry[],
    modeId: GameModeId = 'turf_war',
    rankedWinner?: TeamId,
    rankedScore1?: number,
    rankedScore2?: number,
    knockout?: boolean
  ): void {
    this.phase = 'finished';
    this.mouseDownLeft = false;
    this.keys.clear();
    if (document.pointerLockElement) document.exitPointerLock?.();
    this.audio.playSwimLoopUpdate(false, 0);
    this.audio.playWhistle(true);

    this.hudEl.classList.add('hidden');
    this.resultsOverlayEl.classList.remove('hidden');

    this.resultBarOrangeEl.style.width = '0%';
    this.resultBarBlueEl.style.width = '0%';

    const totalPainted = Math.max(0.001, scores.orangePct + scores.bluePct);
    const orangeBarW = (scores.orangePct / totalPainted) * 100;
    const blueBarW = (scores.bluePct / totalPainted) * 100;

    const isRanked = modeId !== 'turf_war';
    this.resultsBannerEl.textContent = knockout ? 'KNOCKOUT!!' : "TIME'S UP!";
    const winningTeam: TeamId = isRanked
      ? (rankedWinner ?? 0)
      : (scores.orangePct > scores.bluePct ? 1 : scores.bluePct > scores.orangePct ? 2 : 0);
    if (winningTeam === 1) {
      this.winnerTitleEl.textContent = `${TEAM_COLORS[1].name.toUpperCase()} WINS!`;
      this.winnerTitleEl.style.color = TEAM_COLORS[1].brightCss;
    } else if (winningTeam === 2) {
      this.winnerTitleEl.textContent = `${TEAM_COLORS[2].name.toUpperCase()} WINS!`;
      this.winnerTitleEl.style.color = TEAM_COLORS[2].brightCss;
    } else {
      this.winnerTitleEl.textContent = "IT'S A DRAW!";
      this.winnerTitleEl.style.color = '#ffffff';
    }

    const iWon = winningTeam === this.player.team;
    const finalTurfP = Math.floor(this.player.turfPoints) + (iWon ? MATCH_CONFIG.winBonusPoints : 0);
    this.resultStatsEl.textContent = `${this.player.kit.name}  ·  Turf Inked: ${Math.floor(this.player.turfPoints)}p${iWon ? ' (+1000p Win!)' : ''} = ${finalTurfP}p  ·  Splats: ${this.player.kills}  ·  Splatted: ${this.player.deaths}`;

    // Render full match scoreboard
    const t1 = scoreboard.filter((s) => s.team === 1).sort((a, b) => b.turfPoints - a.turfPoints);
    const t2 = scoreboard.filter((s) => s.team === 2).sort((a, b) => b.turfPoints - a.turfPoints);
    const mkCol = (rows: ScoreboardEntry[], cls: string, title: string) =>
      `<div class="sb-col ${cls}"><div class="roster-hdr">${title}</div>${rows
        .map(
          (r) =>
            `<div class="sb-row"><span>${r.name} <small style="opacity:.6">${r.kitName}</small></span><span>${r.turfPoints}p · ${r.kills}/${r.deaths}</span></div>`
        )
        .join('')}</div>`;
    this.resultsScoreboardEl.innerHTML =
      mkCol(t1, 't1', TEAM_COLORS[1].name.toUpperCase()) +
      mkCol(t2, 't2', TEAM_COLORS[2].name.toUpperCase());

    this.playAgainBtn.textContent = this.net.mode === 'client' ? 'BACK TO LOBBY' : 'PLAY AGAIN';

    requestAnimationFrame(() => {
      this.resultBarOrangeEl.style.width = `${orangeBarW.toFixed(1)}%`;
      this.resultBarBlueEl.style.width = `${blueBarW.toFixed(1)}%`;
    });

    const animStart = performance.now();
    const animDur = 1100;
    const tickScore = (now: number) => {
      const t = Math.min(1, (now - animStart) / animDur);
      const ease = 1 - Math.pow(1 - t, 3);
      if (isRanked) {
        this.resultOrangePctEl.textContent = `${Math.round(rankedScore1 ?? 100)}`;
        this.resultBluePctEl.textContent = `${Math.round(rankedScore2 ?? 100)}`;
      } else {
        this.resultOrangePctEl.textContent = `${(scores.orangePct * ease).toFixed(1)}%`;
        this.resultBluePctEl.textContent = `${(scores.bluePct * ease).toFixed(1)}%`;
      }
      if (t < 1 && this.phase === 'finished') requestAnimationFrame(tickScore);
    };
    requestAnimationFrame(tickScore);
  }

  private getHumanInput(): ActorInput {
    let moveForward = 0;
    let moveRight = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveForward += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveForward -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveRight += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveRight -= 1;

    const throwBomb = this.bombQueued;
    this.bombQueued = false;
    const throwClam = this.clamQueued;
    this.clamQueued = false;
    const activateSpecial = this.specialQueued;
    this.specialQueued = false;
    const fireJustPressed = this.fireJustPressedQueued;
    this.fireJustPressedQueued = false;
    const fireJustReleased = this.fireJustReleasedQueued;
    this.fireJustReleasedQueued = false;

    return {
      moveForward,
      moveRight,
      yaw: this.cameraYaw,
      pitch: this.cameraPitch,
      jump: this.keys.has('Space'),
      swim: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
      firePrimary: this.mouseDownLeft,
      fireJustPressed,
      fireJustReleased,
      throwBomb,
      activateSpecial,
      throwClam,
    };
  }

  private showBanner(msg: string, duration = 1.6): void {
    this.statusBannerEl.textContent = msg;
    this.statusBannerEl.classList.remove('hidden');
    this.bannerTimer = duration;
  }

  private addKillFeed(attackerName: string, victimName: string, attackerTeam: TeamId): void {
    const item = document.createElement('div');
    item.className = `kill-item ${attackerTeam === 2 ? 'blue' : 'orange'}`;
    item.textContent = `${attackerName} splatted ${victimName}!`;
    this.killFeedEl.prepend(item);
    while (this.killFeedEl.children.length > 4) this.killFeedEl.lastChild?.remove();
    setTimeout(() => item.remove(), 4500);
  }

  private handleSplat = (victim: Character, attacker: Character | null): void => {
    this.modes.onCharacterSplatted(victim);
    const atkName = attacker ? attacker.name : 'Enemy Ink';
    const atkTeam: TeamId = attacker ? attacker.team : victim.team === 1 ? 2 : 1;
    this.addKillFeed(atkName, victim.name, atkTeam);
    this.weapons.spawnInkBurst(
      new THREE.Vector3(victim.position.x, victim.position.y + 0.9, victim.position.z),
      atkTeam,
      26,
      10
    );
    if (this.net.mode === 'host') {
      this.net.broadcast({
        type: 'splat',
        victimId: victim.id,
        attackerId: attacker?.id ?? null,
        attackerName: atkName,
        victimName: victim.name,
        attackerTeam: atkTeam,
        x: victim.position.x,
        y: victim.position.y,
        z: victim.position.z,
      });
    }
  };

  private handleHitConfirm = (attacker: Character): void => {
    if (attacker.isHuman) {
      this.hitMarkerTimer = 0.14;
      this.audio.playHitConfirm();
    } else if (this.net.mode === 'host') {
      this.net.sendToPeer(attacker.id, { type: 'hit_confirm', attackerId: attacker.id });
    }
  };

  private loop = (now: number): void => {
    requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;

    if (this.phase === 'playing') {
      this.audio.updateBattleMusic(dt, true, this.timeRemaining <= 60);
      if (this.net.mode === 'client') {
        this.stepClient(dt);
        this.updateHud(dt);
      } else {
        this.timeRemaining = Math.max(0, this.timeRemaining - dt);
        const mRes = this.modes.update(dt, this.timeRemaining, this.arena, this.characters, this.audio, (msg) => this.showBanner(msg, 2.0));
        if (mRes.knockoutWinner !== 0) {
          this.finishMatch(mRes.knockoutWinner);
        } else if (this.timeRemaining <= 0 && !mRes.overtime) {
          this.finishMatch(0);
        } else {
          this.stepSimulation(dt);
          this.updateHud(dt);
        }
      }
    } else if (this.phase === 'start') {
      const t = now * 0.00018;
      this.camera.position.set(Math.sin(t) * 28, 17, Math.cos(t) * 28);
      this.camera.lookAt(0, 2, 0);
    } else if (this.phase === 'finished') {
      const overhead = new THREE.Vector3(0, 56, 4);
      this.camera.position.lerp(overhead, Math.min(1, dt * 3.5));
      this.camera.lookAt(0, 0, 0);
    }

    this.arena.flushDirtyTextures();
    this.composer.render();
  };

  private stepClient(dt: number): void {
    const humanInput = this.getHumanInput();
    this.player.yaw = this.cameraYaw;
    this.player.pitch = this.cameraPitch;

    const hasEdge =
      humanInput.fireJustPressed ||
      humanInput.fireJustReleased ||
      humanInput.throwBomb ||
      humanInput.activateSpecial ||
      this.pendingSuperJumpTarget !== null;

    this.clientInputAccum += dt;
    if (hasEdge || this.clientInputAccum >= 0.033) {
      this.clientInputAccum = 0;
      const serialized: SerializedInput = {
        moveForward: humanInput.moveForward,
        moveRight: humanInput.moveRight,
        yaw: humanInput.yaw,
        pitch: humanInput.pitch,
        jump: humanInput.jump,
        swim: humanInput.swim,
        firePrimary: humanInput.firePrimary,
        fireJustPressed: humanInput.fireJustPressed,
        fireJustReleased: humanInput.fireJustReleased,
        throwBomb: humanInput.throwBomb,
        activateSpecial: humanInput.activateSpecial,
        throwClam: humanInput.throwClam,
        superJumpTarget: this.pendingSuperJumpTarget,
      };
      this.pendingSuperJumpTarget = null;
      this.net.sendToHost({ type: 'input', input: serialized });
    }

    for (const c of this.characters) {
      const snap = this.lastClientSnapshots.get(c.id);
      if (snap) {
        c.applyNetworkSnapshot(snap, dt, this.arena, c.id === this.localPlayerId);
      }
    }

    // Visual-only local FX stepping
    this.weapons.update(dt, this.arena, this.characters, this.audio, () => {}, () => false, true);

    const horizSpeed = Math.hypot(this.player.velocity.x, this.player.velocity.z);
    const isSwimmingWell = this.player.alive && this.player.form === 'squid' && (this.player.inFriendlyInk || this.player.isClimbingWall);
    this.audio.playSwimLoopUpdate(isSwimmingWell, Math.min(1, horizSpeed / 14));

    this.updateCamera(dt);
  }

  private stepSimulation(dt: number): void {
    const humanInput = this.getHumanInput();
    if (
      humanInput.firePrimary &&
      this.player.alive &&
      this.player.form === 'humanoid' &&
      this.player.ink < 1.5 &&
      !this.player.specialActive &&
      !this.player.booyahActive &&
      !this.player.reefsliderActive
    ) {
      if (this.bannerTimer <= 0) this.showBanner('LOW INK! HOLD SHIFT IN FRIENDLY INK', 1.4);
    }
    if (humanInput.throwClam) this.modes.tryThrowClam(this.player, this.audio, (m) => this.showBanner(m, 1.8));
    this.player.update(dt, humanInput, this.arena, this.audio, this.actions);

    // Update remote human players (when hosting)
    if (this.net.mode === 'host') {
      for (const c of this.characters) {
        if (c.id === this.localPlayerId || this.bots.some((b) => b.character.id === c.id)) continue;
        const buf = this.remoteInputs.get(c.id);
        if (!buf) continue;
        const inp: ActorInput = {
          ...buf.latest,
          fireJustPressed: buf.fireJustPressed,
          fireJustReleased: buf.fireJustReleased,
          throwBomb: buf.throwBomb,
          activateSpecial: buf.activateSpecial,
          dodgeRoll: buf.dodgeRoll,
          booyahMash: buf.booyahMash,
          superJumpTargetPos: buf.superJumpTarget
            ? new THREE.Vector3(buf.superJumpTarget[0], buf.superJumpTarget[1], buf.superJumpTarget[2])
            : null,
        };
        if (inp.superJumpTargetPos) {
          this.weapons.spawnSuperJumpMarker(inp.superJumpTargetPos, c.team, 1.4);
          this.emitFx({ kind: 'super_jump', ownerId: c.id, ox: inp.superJumpTargetPos.x, oy: inp.superJumpTargetPos.y, oz: inp.superJumpTargetPos.z, dx: 0, dy: 1, dz: 0 });
        }
        buf.fireJustPressed = false;
        buf.fireJustReleased = false;
        buf.throwBomb = false;
        buf.activateSpecial = false;
        buf.dodgeRoll = false;
        buf.booyahMash = false;
        buf.superJumpTarget = null;
        c.update(dt, inp, this.arena, this.audio, this.actions);
      }
    }

    // Respawn checks
    let t1Idx = 0;
    let t2Idx = 0;
    for (const c of this.characters) {
      const slot = c.team === 1 ? t1Idx++ : t2Idx++;
      if (!c.alive && c.respawnTimer <= 0) {
        c.respawn(this.arena.getSpawnPosition(c.team, slot));
      }
    }

    for (const bot of this.bots) {
      const botInput = bot.controller.computeInput(dt, this.arena, this.characters, this.modes);
      if (botInput.throwClam) this.modes.tryThrowClam(bot.character, this.audio, (m) => this.showBanner(m, 1.8));
      bot.character.update(dt, botInput, this.arena, this.audio, this.actions);
    }

    // Roller crush checks
    for (const [key, cd] of this.crushCooldowns.entries()) {
      if (cd - dt <= 0) this.crushCooldowns.delete(key);
      else this.crushCooldowns.set(key, cd - dt);
    }
    for (const roller of this.characters) {
      if (!roller.alive || !roller.isRolling) continue;
      const fx = -Math.sin(roller.yaw);
      const fz = -Math.cos(roller.yaw);
      const crushX = roller.position.x + fx * 1.1;
      const crushZ = roller.position.z + fz * 1.1;
      for (const victim of this.characters) {
        if (!victim.alive || victim.team === roller.team) continue;
        const key = `${roller.id}:${victim.id}`;
        if (this.crushCooldowns.has(key)) continue;
        if (Math.hypot(victim.position.x - crushX, victim.position.z - crushZ) < 1.45 && Math.abs(victim.position.y - roller.position.y) < 1.5) {
          this.crushCooldowns.set(key, 0.55);
          this.actions.onCrushEnemy(victim, roller, roller.kit.crushDamage ?? 125);
        }
      }
    }

    this.weapons.update(dt, this.arena, this.characters, this.audio, this.handleHitConfirm, this.handleSplat, false, (pos, dmg, team, owner) => {
      if (this.modes.mode === 'rainmaker' && this.modes.rmShieldHp > 0 && !this.modes.rmCarrierId && pos.distanceTo(this.modes.rmPos) < 2.5) {
        this.modes.damageRainmakerShield(dmg, team, owner, this.arena, this.audio);
        return true;
      }
      return false;
    });

    // Host broadcasts 20Hz state snapshots
    if (this.net.mode === 'host') {
      this.stateBroadcastAccum += dt;
      if (this.stateBroadcastAccum >= 0.05) {
        this.stateBroadcastAccum = 0;
        this.net.broadcast({
          type: 'state',
          timeRemaining: this.timeRemaining,
          actors: this.characters.map((c) => c.toNetworkSnapshot()),
          modeSnap: this.modes.getSnapshot(),
        });
      }
    }

    const horizSpeed = Math.hypot(this.player.velocity.x, this.player.velocity.z);
    const isSwimmingWell =
      this.player.alive &&
      this.player.form === 'squid' &&
      (this.player.inFriendlyInk || this.player.isClimbingWall);
    this.audio.playSwimLoopUpdate(isSwimmingWell, Math.min(1, horizSpeed / 14));

    this.updateCamera(dt);
  }

  private updateCamera(dt: number): void {
    const p = this.player;
    if (!p) return;
    const isSquid = p.form === 'squid';
    const pivotY = p.position.y + (isSquid ? 0.95 : 1.55);
    const pivot = new THREE.Vector3(p.position.x, pivotY, p.position.z);

    const backDist = p.isSuperJumping ? 7.2 : p.booyahActive ? 7.6 : isSquid ? 4.8 : 5.4;
    const rightOffset = 0.85;

    const sinY = Math.sin(this.cameraYaw);
    const cosY = Math.cos(this.cameraYaw);
    const cosP = Math.cos(this.cameraPitch);
    const sinP = Math.sin(this.cameraPitch);

    const forward = new THREE.Vector3(-sinY * cosP, sinP, -cosY * cosP);
    const right = new THREE.Vector3(cosY, 0, -sinY);

    const desiredPos = pivot
      .clone()
      .addScaledVector(forward, -backDist)
      .addScaledVector(right, rightOffset);
    desiredPos.y = Math.max(0.6, desiredPos.y);

    if (!p.isSuperJumping) {
      const hit = this.arena.raycastSegment(pivot, desiredPos);
      if (hit && hit.distance > 0.6) {
        desiredPos.copy(hit.point).addScaledVector(forward, 0.35);
      }
    }

    this.camera.position.lerp(desiredPos, Math.min(1, dt * 18));
    const lookTarget = pivot.clone().addScaledVector(forward, 18).addScaledVector(right, rightOffset * 0.35);
    this.camera.lookAt(lookTarget);
  }

  private updateHud(dt: number): void {
    if (this.net.mode === 'host') {
      this.netPillEl.textContent = `HOST ${this.net.roomCode} · ${this.net.connectedClientCount + 1}P`;
    } else if (this.net.mode === 'client') {
      this.netPillEl.textContent = `ONLINE · ${this.net.pingMs}ms`;
    }

    const secs = Math.ceil(this.timeRemaining);
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    this.timerTextEl.textContent = `${m}:${s.toString().padStart(2, '0')}`;
    this.timerBoxEl.classList.toggle('urgent', secs <= 15);
    if (!this.oneMinuteAnnounced && secs <= 60) {
      this.oneMinuteAnnounced = true;
      this.showBanner('1 MINUTE LEFT! NOW OR NEVER!', 2.6);
      this.audio.playWhistle(false);
    }
    if (secs <= 10 && secs >= 1 && secs < this.lastCountdownSec) {
      this.lastCountdownSec = secs;
      this.audio.playCountdownTick(secs <= 3);
    }

    if (this.loadout.modeId !== 'turf_war') {
      this.rhScore1El.textContent = `${Math.round(this.modes.score1)}`;
      this.rhScore2El.textContent = `${Math.round(this.modes.score2)}`;
      this.rhPen1El.textContent = this.modes.penalty1 > 0 ? `+${Math.round(this.modes.penalty1)}` : '';
      this.rhPen2El.textContent = this.modes.penalty2 > 0 ? `+${Math.round(this.modes.penalty2)}` : '';
      this.rhStatusTextEl.textContent = this.modes.overtime ? 'OVERTIME!' : this.modes.statusText;
      if (this.modes.mode === 'clam_blitz') {
        const extra = this.player.hasPowerClam ? ' · POWER CLAM [F]!' : ` · CLAMS ${this.player.clamsCount}/8`;
        this.rhStatusTextEl.textContent += extra;
      }
    }

    if (this.player.booyahActive && this.bannerTimer <= 0.1) {
      this.showBanner(
        this.player.booyahCharge >= 1 ? 'CLICK LMB TO HURL BOOYAH BOMB!' : 'MASH SPACE / Q TO CHARGE BOOYAH!',
        0.2
      );
    }

    const inkPct = Math.round((this.player.ink / PLAYER_CONFIG.maxInk) * 100);
    this.inkPctTextEl.textContent = `${inkPct}%`;
    this.inkBarFillEl.style.width = `${inkPct}%`;
    this.inkBarFillEl.classList.toggle('locked', this.player.bombInkLock);
    this.inkLabelEl.textContent = this.player.bombInkLock ? 'LOCKED' : 'INK';
    this.turfPTextEl.textContent = `${Math.floor(this.player.turfPoints)}p`;

    const spDef = SPECIAL_WEAPONS[this.player.kit.specialId];
    const spReq = this.player.kit.specialPoints;
    const spRatio = this.player.specialActive
      ? this.player.specialShotsRemaining / 3
      : this.player.booyahActive
        ? this.player.booyahCharge
        : Math.min(1, this.player.specialCharge / spReq);
    this.specialRingFillEl.style.strokeDashoffset = `${(213.6 * (1 - spRatio)).toFixed(1)}`;
    const spReady = !this.player.specialActive && !this.player.reefsliderActive && !this.player.booyahActive && this.player.specialCharge >= spReq;
    this.specialWrapEl.classList.toggle('ready', spReady);
    this.specialWrapEl.classList.toggle('active', this.player.specialActive || this.player.booyahActive || this.player.reefsliderActive);
    if (this.player.specialActive) {
      this.specialPctEl.textContent = `${this.player.specialShotsRemaining}`;
      this.specialKeyEl.textContent = 'SHOTS';
    } else if (this.player.booyahActive) {
      this.specialPctEl.textContent = `${Math.round(this.player.booyahCharge * 100)}%`;
      this.specialKeyEl.textContent = 'BOOYAH';
    } else if (this.player.reefsliderActive) {
      this.specialPctEl.textContent = 'GO!';
      this.specialKeyEl.textContent = 'SLIDER';
    } else if (spReady) {
      this.specialPctEl.textContent = 'Q!';
      this.specialKeyEl.textContent = 'READY';
    } else {
      this.specialPctEl.textContent = `${Math.floor(this.player.specialCharge)}p`;
      this.specialKeyEl.textContent = spDef.shortName;
    }

    const wc = this.player.kit.weaponClass;
    this.chargerRingSvgEl.classList.toggle('hidden', wc !== 'charger');
    this.dualiesReticleEl.classList.toggle('hidden', wc !== 'dualies');
    this.rollerBracketEl.classList.toggle('hidden', wc !== 'roller');
    this.chRingEl.style.display = wc === 'roller' || wc === 'dualies' ? 'none' : 'block';

    if (wc === 'charger') {
      const chg = Math.min(1, this.player.chargerCharge);
      this.chargerRingFillEl.style.strokeDashoffset = `${(150.8 * (1 - chg)).toFixed(1)}`;
    } else if (wc === 'dualies') {
      this.dualiesReticleEl.classList.toggle('turret', this.player.turretModeTimer > 0);
    } else if (wc === 'roller') {
      this.rollerBracketEl.classList.toggle('vertical', !this.player.isGrounded);
    } else {
      const base = Math.max(1, this.player.kit.groundSpreadDeg);
      const spreadScale = Math.min(1.8, this.player.getSpreadDegrees() / base);
      this.chRingEl.style.transform = `scale(${spreadScale.toFixed(2)})`;
    }

    this.updateDualReticle();

    if (this.mapVisible) this.renderTurfMap();

    const hpPct = Math.max(0, Math.round((this.player.hp / this.player.maxHp) * 100));
    this.hpTextEl.textContent = `${hpPct}`;
    this.hpBarFillEl.style.width = `${hpPct}%`;
    this.hpBarFillEl.style.background = hpPct > 45 ? '#3be87a' : hpPct > 20 ? '#ffbd2e' : '#ff3b5c';

    if (this.player.isSuperJumping) {
      this.formIndicatorEl.textContent = 'SUPER JUMPING';
      this.formIndicatorEl.classList.add('swimming');
    } else if (this.player.isRolling) {
      this.formIndicatorEl.textContent = 'ROLLING';
      this.formIndicatorEl.classList.add('swimming');
    } else if (this.player.turretModeTimer > 0) {
      this.formIndicatorEl.textContent = 'TURRET MODE';
      this.formIndicatorEl.classList.add('swimming');
    } else if (this.player.storedChargeTimer > 0) {
      this.formIndicatorEl.textContent = 'CHARGE HELD';
      this.formIndicatorEl.classList.add('swimming');
    } else if (this.player.isClimbingWall) {
      this.formIndicatorEl.textContent = 'WALL CLIMBING';
      this.formIndicatorEl.classList.add('swimming');
    } else if (this.player.form === 'squid') {
      this.formIndicatorEl.textContent = this.player.inFriendlyInk ? 'SWIMMING (REFILLING)' : 'SQUID FORM';
      this.formIndicatorEl.classList.toggle('swimming', this.player.inFriendlyInk);
    } else {
      this.formIndicatorEl.textContent = this.player.inEnemyInk ? 'SLOWED (ENEMY INK)' : 'HUMANOID';
      this.formIndicatorEl.classList.remove('swimming');
    }

    if (this.hitMarkerTimer > 0) {
      this.hitMarkerTimer -= dt;
      this.hitMarkerEl.classList.add('active');
    } else {
      this.hitMarkerEl.classList.remove('active');
    }

    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.statusBannerEl.classList.add('hidden');
    }

    const enemyTeam: TeamId = this.player.team === 1 ? 2 : 1;
    const dmgIntensity = Math.max(
      this.player.damageFlashTimer > 0 ? 0.65 : 0,
      this.player.inEnemyInk && this.player.alive ? 0.35 : 0,
      this.player.hp < 40 && this.player.alive ? 0.45 : 0
    );
    this.damageVignetteEl.style.boxShadow =
      dmgIntensity > 0
        ? `inset 0 0 ${Math.round(dmgIntensity * 110)}px ${TEAM_COLORS[enemyTeam].css}`
        : 'inset 0 0 0px transparent';

    if (!this.player.alive) {
      this.respawnOverlayEl.classList.remove('hidden');
      this.respawnByEl.textContent = `by ${this.player.lastAttackerName || 'Enemy'}`;
      this.respawnTimerEl.textContent = Math.max(0, this.player.respawnTimer).toFixed(1);
    } else {
      this.respawnOverlayEl.classList.add('hidden');
    }

    for (const c of this.characters) {
      const pip = document.querySelector(`.squid-pip[data-char-id="${c.id}"]`);
      if (pip) pip.classList.toggle('dead', !c.alive);
    }
  }

  private updateDualReticle(): void {
    if (!this.player.alive || this.player.form === 'squid') {
      this.muzzleReticleEl.classList.add('hidden');
      this.chTargetXEl.classList.remove('locked');
      return;
    }

    const muzzle = this.player.getMuzzleWorldPos();
    const aimDir = this.player.getAimDirection();
    const maxRange = this.player.kit.effectiveRange;
    const endPt = muzzle.clone().addScaledVector(aimDir, maxRange);

    const wallHit = this.arena.raycastSegment(muzzle, endPt);
    const hitDist = wallHit ? wallHit.distance : maxRange;
    if (wallHit && hitDist < maxRange - 1.2) {
      const proj = wallHit.point.clone().project(this.camera);
      if (proj.z >= -1 && proj.z <= 1) {
        const sx = (proj.x * 0.5 + 0.5) * window.innerWidth;
        const sy = (-proj.y * 0.5 + 0.5) * window.innerHeight;
        this.muzzleReticleEl.style.left = `${sx.toFixed(0)}px`;
        this.muzzleReticleEl.style.top = `${sy.toFixed(0)}px`;
        this.muzzleReticleEl.classList.remove('hidden');
      } else {
        this.muzzleReticleEl.classList.add('hidden');
      }
    } else {
      this.muzzleReticleEl.classList.add('hidden');
    }

    let locked = false;
    for (const c of this.characters) {
      if (!c.alive || c.team === this.player.team) continue;
      const toC = c.getHitbox().center.clone().sub(muzzle);
      const dist = toC.length();
      if (dist > Math.min(maxRange, hitDist + 0.4)) continue;
      if (toC.normalize().dot(aimDir) > 0.965) {
        locked = true;
        break;
      }
    }
    this.chTargetXEl.classList.toggle('locked', locked);
  }

  private renderTurfMap(): void {
    const ctx = this.turfMapCanvas.getContext('2d');
    if (!ctx) return;
    const w = this.turfMapCanvas.width;
    const h = this.turfMapCanvas.height;

    ctx.drawImage(this.arena.getFloorCanvas(), 0, 0, w, h);

    const toMapX = (wx: number) => THREE.MathUtils.clamp(((wx + 40) / 80) * w, 12, w - 12);
    const toMapY = (wz: number) => THREE.MathUtils.clamp(((wz + 40) / 80) * h, 12, h - 12);

    ctx.fillStyle = 'rgba(42, 48, 64, 0.72)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 1.5;
    for (const b of this.arena.boxes) {
      const rx = toMapX(b.minX);
      const ry = toMapY(b.minZ);
      ctx.fillRect(rx, ry, toMapX(b.maxX) - rx, toMapY(b.maxZ) - ry);
      ctx.strokeRect(rx, ry, toMapX(b.maxX) - rx, toMapY(b.maxZ) - ry);
    }

    const myTeam = this.player.team as 1 | 2;
    const sp = this.arena.getSpawnPosition(myTeam, 0);
    const spx = toMapX(sp.x);
    const spy = toMapY(sp.z);
    ctx.fillStyle = TEAM_COLORS[myTeam].css;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(spx, spy, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#141722';
    ctx.fillRect(spx - 10, spy + 12, 20, 14);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('0', spx, spy + 19);

    let allyNum = 1;
    for (const c of this.characters) {
      if (!c.alive) continue;
      const isEnemy = c.team !== myTeam;
      if (isEnemy && c.form === 'squid' && c.inFriendlyInk) continue;

      const mx = toMapX(c.position.x);
      const my = toMapY(c.position.z);

      ctx.save();
      ctx.translate(mx, my);
      ctx.fillStyle = c.team === 1 ? TEAM_COLORS[1].css : TEAM_COLORS[2].css;
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;

      if (c.id === this.localPlayerId) {
        ctx.rotate(-c.yaw);
        ctx.beginPath();
        ctx.moveTo(0, -9);
        ctx.lineTo(7, 7);
        ctx.lineTo(0, 4);
        ctx.lineTo(-7, 7);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (!isEnemy) {
        ctx.beginPath();
        ctx.arc(0, 0, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(allyNum++), 0, 0);
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    this.modes.renderOnTurfMap(ctx, w, h);
    const scores = this.arena.computeTurfScores();
    this.turfMapLivePctEl.textContent = `${scores.orangePct.toFixed(1)}% — ${scores.bluePct.toFixed(1)}%`;
  }
}
