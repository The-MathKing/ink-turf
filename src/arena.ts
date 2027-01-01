import * as THREE from 'three';
import {
  ArenaHit,
  BoxCollider,
  GrateCollider,
  RampCollider,
  StageId,
  TeamId,
  TurfScoreResult,
  WallClimbInfo,
} from './types';
import { ARENA_CONFIG, TEAM_COLORS } from './config';

interface PaintableSurface {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
  bumpCanvas: HTMLCanvasElement;
  bumpCtx: CanvasRenderingContext2D;
  bumpTexture: THREE.CanvasTexture;
  roughCanvas: HTMLCanvasElement;
  roughCtx: CanvasRenderingContext2D;
  roughTexture: THREE.CanvasTexture;
  grid: Uint8Array;
  gridW: number;
  gridH: number;
  worldW: number;
  worldH: number;
  dirty: boolean;
  mapsDirty?: boolean;
}

type FaceName = 'px' | 'nx' | 'pz' | 'nz' | 'py';

interface PaintableBoxSurfaces {
  box: BoxCollider;
  faces: Record<FaceName, PaintableSurface>;
}

/** Deterministic fast PRNG for organic ink splatter shapes */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function darkenHex(hex: string, factor = 0.72): string {
  const num = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.round(((num >> 16) & 255) * factor));
  const g = Math.max(0, Math.round(((num >> 8) & 255) * factor));
  const b = Math.max(0, Math.round((num & 255) * factor));
  return `rgb(${r},${g},${b})`;
}

export class Arena {
  readonly group = new THREE.Group();
  readonly boxes: BoxCollider[] = [];
  readonly ramps: RampCollider[] = [];
  readonly grates: GrateCollider[] = [];

  private readonly floorSurface: PaintableSurface;
  private readonly floorScoreMask: Uint8Array; // 1 = walkable/scorable floor cell, 0 = under solid box
  private readonly boxSurfaces = new Map<string, PaintableBoxSurfaces>();
  private readonly allSurfaces: PaintableSurface[] = [];
  private readonly cloudGroups: THREE.Group[] = [];
  private flushFrame = 0;
  private readonly stageGroup = new THREE.Group();
  private stageId: StageId = 'urchin_underpass';
  private readonly gradientMap: THREE.DataTexture;

  /** Optional moving solid platform (Tower Control) */
  public dynamicPlatform: {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
    minY: number;
    maxY: number;
  } | null = null;

  private readonly halfSize = ARENA_CONFIG.halfSize;
  private readonly arenaSize = ARENA_CONFIG.size;
  private seedCounter = 1;

  public onPaintBroadcast?: (ev: {
    x: number; y: number; z: number;
    nx: number; ny: number; nz: number;
    r: number; team: TeamId; seed: number;
  }) => void;
  public onPaintLineBroadcast?: (ev: {
    sx: number; sy: number; sz: number;
    ex: number; ey: number; ez: number;
    r: number; team: TeamId;
  }) => void;

  // Color palette (neutral concrete mid-greys so vibrant neon ink pops with high contrast)
  private readonly floorBaseColor = '#bcc4d2';
  private readonly wallBaseColor = '#9ea8b8';
  private readonly topBaseColor = '#adb6c6';

  constructor(scene: THREE.Scene) {
    // 3-step toon gradient map for bright crisp cel-shading
    const gradData = new Uint8Array([
      135, 135, 135, 255,
      210, 210, 210, 255,
      255, 255, 255, 255,
    ]);
    this.gradientMap = new THREE.DataTexture(gradData, 3, 1, THREE.RGBAFormat);
    this.gradientMap.minFilter = THREE.NearestFilter;
    this.gradientMap.magFilter = THREE.NearestFilter;
    this.gradientMap.needsUpdate = true;

    this.setupLighting(scene);

    // Build paintable floor
    this.floorSurface = this.createSurface(
      ARENA_CONFIG.floorCanvasRes,
      ARENA_CONFIG.floorCanvasRes,
      ARENA_CONFIG.floorGridRes,
      ARENA_CONFIG.floorGridRes,
      this.arenaSize,
      this.arenaSize
    );
    this.floorScoreMask = new Uint8Array(ARENA_CONFIG.floorGridRes * ARENA_CONFIG.floorGridRes);
    this.floorScoreMask.fill(1);
    this.drawFloorBase();

    const floorGeo = new THREE.PlaneGeometry(this.arenaSize, this.arenaSize);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshPhysicalMaterial({
      map: this.floorSurface.texture,
      bumpMap: this.floorSurface.bumpTexture,
      bumpScale: 0.32,
      roughnessMap: this.floorSurface.roughTexture,
      roughness: 1.0,
      metalness: 0.02,
      clearcoat: 1.0,
      clearcoatRoughnessMap: this.floorSurface.roughTexture,
      clearcoatRoughness: 0.05,
      envMapIntensity: 1.0,
    });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.receiveShadow = true;
    this.group.add(floorMesh);
    this.group.add(this.stageGroup);

    this.buildStage('urchin_underpass');
    this.buildFloorScoreMask();
    this.stampInitialSpawnInk();

    scene.add(this.group);
  }

  public getStageId(): StageId {
    return this.stageId;
  }

  public loadStage(stageId: StageId): void {
    this.stageId = stageId;
    this.clearStage();
    this.buildStage(stageId);
    this.buildFloorScoreMask();
    this.resetInk();
  }

  private clearStage(): void {
    // Remove and dispose stage-specific paintable surfaces (keep floorSurface at index 0)
    while (this.allSurfaces.length > 1) {
      const s = this.allSurfaces.pop()!;
      s.texture.dispose();
      s.bumpTexture.dispose();
      s.roughTexture.dispose();
    }
    this.boxSurfaces.clear();
    this.boxes.length = 0;
    this.ramps.length = 0;
    this.grates.length = 0;

    // Remove meshes from stageGroup
    while (this.stageGroup.children.length > 0) {
      const child = this.stageGroup.children.pop()!;
      this.stageGroup.remove(child);
      child.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        if (mesh.material) {
          if (Array.isArray(mesh.material)) {
            mesh.material.forEach((m) => m.dispose());
          } else {
            mesh.material.dispose();
          }
        }
      });
    }
  }

  public getFloorCanvas(): HTMLCanvasElement {
    return this.floorSurface.canvas;
  }

  private setupLighting(scene: THREE.Scene): void {
    const hemi = new THREE.HemisphereLight(0xdff4ff, 0x5c667a, 0.62);
    hemi.position.set(0, 40, 0);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff5e0, 1.35);
    sun.position.set(28, 48, 22);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 130;
    const d = 42;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    scene.add(sun);

    const fill = new THREE.DirectionalLight(0x9ecaff, 0.32);
    fill.position.set(-24, 18, -26);
    scene.add(fill);

    // Stylized Nintendo-grade gradient Sky Dome + sun glow + drifting clouds
    const skyGeo = new THREE.SphereGeometry(155, 32, 20);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x1f8fff) },
        midColor: { value: new THREE.Color(0x7fd4ff) },
        horizonColor: { value: new THREE.Color(0xeaf8ff) },
        sunDir: { value: new THREE.Vector3(28, 48, 22).normalize() },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 midColor;
        uniform vec3 horizonColor;
        uniform vec3 sunDir;
        varying vec3 vWorldPos;
        void main() {
          vec3 dir = normalize(vWorldPos);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.35, h));
          col = mix(col, topColor, smoothstep(0.28, 0.92, h));
          float sunDot = max(dot(dir, sunDir), 0.0);
          col += vec3(1.0, 0.95, 0.78) * pow(sunDot, 28.0) * 0.45;
          col += vec3(1.0, 0.99, 0.92) * smoothstep(0.996, 0.999, sunDot) * 0.9;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    scene.add(new THREE.Mesh(skyGeo, skyMat));

    // Stylized fluffy white cloud clusters framing the sky
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xdff2ff,
      emissiveIntensity: 0.25,
      roughness: 0.95,
    });
    const puffGeo = new THREE.SphereGeometry(1, 14, 10);
    const cloudCoords: [number, number, number, number][] = [
      [-55, 36, -65, 9], [42, 40, -72, 11], [68, 34, -18, 8],
      [-70, 38, 28, 10], [52, 42, 62, 10], [-20, 44, 76, 9],
    ];
    for (const [cx, cy, cz, s] of cloudCoords) {
      const grp = new THREE.Group();
      for (const [ox, oy, oz, r] of [[0, 0, 0, 1.0], [-0.9, -0.2, 0.2, 0.72], [0.95, -0.18, -0.1, 0.78], [0.1, 0.3, 0.45, 0.65]]) {
        const m = new THREE.Mesh(puffGeo, cloudMat);
        m.position.set(ox * s, oy * s * 0.6, oz * s);
        m.scale.set(r * s, r * s * 0.55, r * s * 0.72);
        grp.add(m);
      }
      grp.position.set(cx, cy, cz);
      grp.lookAt(0, cy, 0);
      scene.add(grp);
      this.cloudGroups.push(grp);
    }
  }

  public updateClouds(dt: number): void {
    const angle = dt * 0.012;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    for (const c of this.cloudGroups) {
      const x = c.position.x;
      const z = c.position.z;
      c.position.x = x * cos - z * sin;
      c.position.z = x * sin + z * cos;
      c.lookAt(0, c.position.y, 0);
    }
  }

  private createSurface(
    canvasW: number,
    canvasH: number,
    gridW: number,
    gridH: number,
    worldW: number,
    worldH: number
  ): PaintableSurface {
    const canvas = document.createElement('canvas');
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext('2d')!;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;

    // Compact paired bump & roughness canvases (4x cheaper GPU uploads, smooth under bilinear filtering)
    const bw = Math.max(64, Math.min(256, canvasW >> 2));
    const bh = Math.max(64, Math.min(256, canvasH >> 2));
    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = bw;
    bumpCanvas.height = bh;
    const bumpCtx = bumpCanvas.getContext('2d')!;
    bumpCtx.fillStyle = '#000000';
    bumpCtx.fillRect(0, 0, bw, bh);
    const bumpTexture = new THREE.CanvasTexture(bumpCanvas);

    const roughCanvas = document.createElement('canvas');
    roughCanvas.width = bw;
    roughCanvas.height = bh;
    const roughCtx = roughCanvas.getContext('2d')!;
    roughCtx.fillStyle = '#e0e0e0'; // matte concrete base (~0.88 roughness)
    roughCtx.fillRect(0, 0, bw, bh);
    const roughTexture = new THREE.CanvasTexture(roughCanvas);

    const surface: PaintableSurface = {
      canvas,
      ctx,
      texture,
      bumpCanvas,
      bumpCtx,
      bumpTexture,
      roughCanvas,
      roughCtx,
      roughTexture,
      grid: new Uint8Array(gridW * gridH),
      gridW,
      gridH,
      worldW,
      worldH,
      dirty: true,
    };
    this.allSurfaces.push(surface);
    return surface;
  }

  private drawFloorBase(): void {
    const { ctx, canvas } = this.floorSurface;
    const w = canvas.width;
    const h = canvas.height;

    ctx.fillStyle = this.floorBaseColor;
    ctx.fillRect(0, 0, w, h);

    // Subtle concrete tile checkerboard (rich mid-grey urban tone so neon ink pops!)
    const tiles = 16;
    const tilePx = w / tiles;
    ctx.fillStyle = '#b2bac9';
    for (let y = 0; y < tiles; y++) {
      for (let x = 0; x < tiles; x++) {
        if ((x + y) % 2 === 0) {
          ctx.fillRect(x * tilePx, y * tilePx, tilePx, tilePx);
        }
      }
    }

    // Crisp architectural expansion seams
    ctx.strokeStyle = 'rgba(72, 82, 102, 0.28)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= tiles; i++) {
      const p = i * tilePx;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, h);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(w, p);
      ctx.stroke();
    }

    // Center court stripe, tactical circle & directional Splatoon lane arrows
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w * 0.14, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 4;
    for (const dir of [-1, 1]) {
      for (const offset of [0.22, 0.27]) {
        const cy = h * (0.5 + dir * offset);
        ctx.beginPath();
        ctx.moveTo(w * 0.44, cy + dir * 20);
        ctx.lineTo(w * 0.5, cy);
        ctx.lineTo(w * 0.56, cy + dir * 20);
        ctx.stroke();
      }
    }

    // Urban yellow/charcoal hazard border curb frame
    const band = 14;
    ctx.save();
    ctx.fillStyle = '#2a3040';
    ctx.fillRect(0, 0, w, band);
    ctx.fillRect(0, h - band, w, band);
    ctx.fillRect(0, 0, band, h);
    ctx.fillRect(w - band, 0, band, h);
    ctx.fillStyle = 'rgba(244, 196, 37, 0.85)';
    for (let i = -h; i < w + h; i += 44) {
      ctx.fillRect(i, 0, 22, band);
      ctx.fillRect(i, h - band, 22, band);
    }
    ctx.restore();

    // Subtle team lane accents near spawn zones (uses current TEAM_COLORS!)
    ctx.fillStyle = TEAM_COLORS[1].css;
    ctx.globalAlpha = 0.16;
    ctx.beginPath();
    ctx.arc(w / 2, h * ((ARENA_CONFIG.orangeSpawn.z + this.halfSize) / this.arenaSize), 58, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = TEAM_COLORS[2].css;
    ctx.beginPath();
    ctx.arc(w / 2, h * ((ARENA_CONFIG.blueSpawn.z + this.halfSize) / this.arenaSize), 58, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    this.floorSurface.bumpCtx.fillStyle = '#000000';
    this.floorSurface.bumpCtx.fillRect(0, 0, this.floorSurface.bumpCanvas.width, this.floorSurface.bumpCanvas.height);
    this.floorSurface.roughCtx.fillStyle = '#e0e0e0';
    this.floorSurface.roughCtx.fillRect(0, 0, this.floorSurface.roughCanvas.width, this.floorSurface.roughCanvas.height);
    this.floorSurface.dirty = true;
    this.floorSurface.mapsDirty = true;
  }

  private drawBoxFaceBase(surface: PaintableSurface, isTop: boolean): void {
    const { ctx, canvas } = surface;
    const w = canvas.width;
    const h = canvas.height;

    ctx.fillStyle = isTop ? this.topBaseColor : this.wallBaseColor;
    ctx.fillRect(0, 0, w, h);

    // Subtle panel lines for Splatoon skatepark/arena aesthetic
    ctx.strokeStyle = isTop ? 'rgba(130, 145, 175, 0.25)' : 'rgba(100, 115, 145, 0.26)';
    ctx.lineWidth = 2;
    const step = 32;
    for (let x = 0; x <= w; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y <= h; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Bright top lip stripe on vertical walls so climbable edges pop
    if (!isTop) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.fillRect(0, 0, w, 6);
      ctx.fillStyle = 'rgba(60, 72, 95, 0.18)';
      ctx.fillRect(0, h - 8, w, 8);
    }

    surface.bumpCtx.fillStyle = '#000000';
    surface.bumpCtx.fillRect(0, 0, surface.bumpCanvas.width, surface.bumpCanvas.height);
    surface.roughCtx.fillStyle = '#dcdcdc';
    surface.roughCtx.fillRect(0, 0, surface.roughCanvas.width, surface.roughCanvas.height);
    surface.dirty = true;
    surface.mapsDirty = true;
  }

  private addPaintableBox(
    id: string,
    centerX: number,
    centerZ: number,
    sizeX: number,
    height: number,
    sizeZ: number,
    baseY = 0
  ): BoxCollider {
    const box: BoxCollider = {
      id,
      minX: centerX - sizeX / 2,
      maxX: centerX + sizeX / 2,
      minY: baseY,
      maxY: baseY + height,
      minZ: centerZ - sizeZ / 2,
      maxZ: centerZ + sizeZ / 2,
      paintable: true,
    };
    this.boxes.push(box);

    const pxPerM = ARENA_CONFIG.wallCanvasPxPerMeter;
    const cellsPerM = ARENA_CONFIG.wallGridCellsPerMeter;

    const mkFace = (wM: number, hM: number, isTop: boolean): PaintableSurface => {
      const cw = Math.max(32, Math.min(512, Math.round(wM * pxPerM)));
      const ch = Math.max(32, Math.min(512, Math.round(hM * pxPerM)));
      const gw = Math.max(4, Math.round(wM * cellsPerM));
      const gh = Math.max(4, Math.round(hM * cellsPerM));
      const s = this.createSurface(cw, ch, gw, gh, wM, hM);
      this.drawBoxFaceBase(s, isTop);
      return s;
    };

    const faces: Record<FaceName, PaintableSurface> = {
      px: mkFace(sizeZ, height, false),
      nx: mkFace(sizeZ, height, false),
      py: mkFace(sizeX, sizeZ, true),
      pz: mkFace(sizeX, height, false),
      nz: mkFace(sizeX, height, false),
    };
    this.boxSurfaces.set(id, { box, faces });

    // Three.js BoxGeometry material order: +x, -x, +y, -y, +z, -z
    const makeMat = (s: PaintableSurface) =>
      new THREE.MeshPhysicalMaterial({
        map: s.texture,
        bumpMap: s.bumpTexture,
        bumpScale: 0.24,
        roughnessMap: s.roughTexture,
        roughness: 1.0,
        metalness: 0.02,
        clearcoat: 1.0,
        clearcoatRoughnessMap: s.roughTexture,
        clearcoatRoughness: 0.05,
        envMapIntensity: 1.0,
      });

    const bottomMat = new THREE.MeshStandardMaterial({ color: 0x8e99b0, roughness: 0.9 });
    const mats = [
      makeMat(faces.px),
      makeMat(faces.nx),
      makeMat(faces.py),
      bottomMat,
      makeMat(faces.pz),
      makeMat(faces.nz),
    ];

    const mesh = new THREE.Mesh(new THREE.BoxGeometry(sizeX, height, sizeZ), mats);
    mesh.position.set(centerX, baseY + height / 2, centerZ);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.stageGroup.add(mesh);

    // Subtle crisp edge trim around top rim
    const trim = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(sizeX + 0.02, height + 0.02, sizeZ + 0.02)),
      new THREE.LineBasicMaterial({ color: 0x3b455e, transparent: true, opacity: 0.35 })
    );
    trim.position.copy(mesh.position);
    this.stageGroup.add(trim);

    return box;
  }

  private addRamp(
    id: string,
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    baseY: number,
    topY: number,
    slopeDir: RampCollider['slopeDir']
  ): void {
    const ramp: RampCollider = { id, minX, maxX, minZ, maxZ, baseY, topY, slopeDir };
    this.ramps.push(ramp);

    // Build triangular wedge geometry
    const geo = new THREE.BufferGeometry();
    const x0 = minX, x1 = maxX, z0 = minZ, z1 = maxZ, y0 = baseY, y1 = topY;

    let verts: number[];
    if (slopeDir === '-z') {
      // Low at maxZ, high at minZ
      verts = [
        // Top slope
        x0, y0, z1,  x1, y0, z1,  x1, y1, z0,
        x0, y0, z1,  x1, y1, z0,  x0, y1, z0,
        // Back wall (minZ)
        x1, y0, z0,  x0, y0, z0,  x0, y1, z0,
        x1, y0, z0,  x0, y1, z0,  x1, y1, z0,
        // Left side (minX)
        x0, y0, z0,  x0, y0, z1,  x0, y1, z0,
        // Right side (maxX)
        x1, y0, z1,  x1, y0, z0,  x1, y1, z0,
      ];
    } else if (slopeDir === '+z') {
      // Low at minZ, high at maxZ
      verts = [
        // Top slope
        x1, y0, z0,  x0, y0, z0,  x0, y1, z1,
        x1, y0, z0,  x0, y1, z1,  x1, y1, z1,
        // Back wall (maxZ)
        x0, y0, z1,  x1, y0, z1,  x1, y1, z1,
        x0, y0, z1,  x1, y1, z1,  x0, y1, z1,
        // Left side (minX)
        x0, y0, z0,  x0, y0, z1,  x0, y1, z1,
        // Right side (maxX)
        x1, y0, z1,  x1, y0, z0,  x1, y1, z1,
      ];
    } else if (slopeDir === '+x') {
      verts = [
        x0, y0, z0,  x0, y0, z1,  x1, y1, z1,
        x0, y0, z0,  x1, y1, z1,  x1, y1, z0,
        x1, y0, z1,  x1, y0, z0,  x1, y1, z0,
        x1, y0, z1,  x1, y1, z0,  x1, y1, z1,
        x0, y0, z1,  x1, y0, z1,  x1, y1, z1,
        x1, y0, z0,  x0, y0, z0,  x1, y1, z0,
      ];
    } else {
      verts = [
        x1, y0, z1,  x1, y0, z0,  x0, y1, z0,
        x1, y0, z1,  x0, y1, z0,  x0, y1, z1,
        x0, y0, z0,  x0, y0, z1,  x0, y1, z1,
        x0, y0, z0,  x0, y1, z1,  x0, y1, z0,
        x0, y0, z1,  x1, y0, z1,  x0, y1, z1,
        x1, y0, z0,  x0, y0, z0,  x0, y1, z0,
      ];
    }

    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.computeVertexNormals();

    const mat = new THREE.MeshToonMaterial({
      color: 0xd5dce8,
      gradientMap: this.gradientMap,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.stageGroup.add(mesh);

    // Accent strip along ramp edges
    const stripeMat = new THREE.MeshBasicMaterial({ color: 0xffd026 });
    const stripeW = maxX - minX;
    const stripeLen = Math.hypot(maxZ - minZ, topY - baseY);
    const angle = Math.atan2(topY - baseY, maxZ - minZ);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(stripeW, 0.06, 0.25), stripeMat);
    stripe.position.set(
      (minX + maxX) / 2,
      (baseY + topY) / 2 + 0.02,
      (minZ + maxZ) / 2
    );
    stripe.rotation.x = slopeDir === '-z' ? angle : -angle;
    void stripeLen;
    this.stageGroup.add(stripe);
  }

  private buildSpawnPad(team: TeamId, pos: { x: number; y: number; z: number }): void {
    const padGroup = new THREE.Group();
    let padY = 0;
    for (const b of this.boxes) {
      if (pos.x >= b.minX && pos.x <= b.maxX && pos.z >= b.minZ && pos.z <= b.maxZ) {
        padY = Math.max(padY, b.maxY);
      }
    }
    padGroup.position.set(pos.x, padY, pos.z);

    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(3.4, 3.8, 0.28, 12),
      new THREE.MeshToonMaterial({ color: 0x262c3d, gradientMap: this.gradientMap })
    );
    base.position.y = 0.14;
    base.receiveShadow = true;
    padGroup.add(base);

    const ring = new THREE.Mesh(
      new THREE.CylinderGeometry(2.6, 2.6, 0.31, 16),
      new THREE.MeshStandardMaterial({
        color: TEAM_COLORS[team].hex,
        emissive: TEAM_COLORS[team].hex,
        emissiveIntensity: 0.4,
        roughness: 0.25,
      })
    );
    ring.position.y = 0.15;
    padGroup.add(ring);

    const core = new THREE.Mesh(
      new THREE.CylinderGeometry(1.7, 1.7, 0.34, 16),
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: TEAM_COLORS[team].hex,
        emissiveIntensity: 0.18,
        roughness: 0.2,
      })
    );
    core.position.y = 0.16;
    padGroup.add(core);

    this.stageGroup.add(padGroup);
  }

  private buildStage(stageId: StageId): void {
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x2f3648, roughness: 0.55, metalness: 0.45 });
    const concreteDecorMat = new THREE.MeshStandardMaterial({ color: 0x8d97aa, roughness: 0.85, metalness: 0.05 });
    const hazardYellowMat = new THREE.MeshStandardMaterial({ color: 0xf4c425, roughness: 0.45, metalness: 0.1 });
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4a33, roughness: 0.9 });
    const leafDarkMat = new THREE.MeshStandardMaterial({ color: 0x2f8e48, roughness: 0.78 });
    const leafBrightMat = new THREE.MeshStandardMaterial({ color: 0x4db85c, roughness: 0.72 });

    // Reusable low-cost Splatoon prop: stylized courtyard tree (iconic Urchin Underpass landmark)
    const addTree = (x: number, y: number, z: number, scale = 1): void => {
      const grp = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.38 * scale, 0.52 * scale, 3.8 * scale, 10), trunkMat);
      trunk.position.y = 1.9 * scale;
      trunk.castShadow = true;
      grp.add(trunk);

      const canopy1 = new THREE.Mesh(new THREE.SphereGeometry(2.1 * scale, 12, 10), leafDarkMat);
      canopy1.position.set(0, 4.4 * scale, 0);
      canopy1.scale.set(1.15, 0.82, 1.15);
      canopy1.castShadow = true;
      grp.add(canopy1);

      const canopy2 = new THREE.Mesh(new THREE.SphereGeometry(1.55 * scale, 10, 8), leafBrightMat);
      canopy2.position.set(0.65 * scale, 5.1 * scale, -0.4 * scale);
      canopy2.scale.set(1.05, 0.8, 1.05);
      grp.add(canopy2);

      const canopy3 = new THREE.Mesh(new THREE.SphereGeometry(1.35 * scale, 10, 8), leafBrightMat);
      canopy3.position.set(-0.75 * scale, 4.8 * scale, 0.55 * scale);
      canopy3.scale.set(1.0, 0.78, 1.0);
      grp.add(canopy3);

      grp.position.set(x, y, z);
      this.stageGroup.add(grp);
    };

    // Reusable low-cost Splatoon prop: industrial safety bollard stripe
    const addBollard = (x: number, y: number, z: number): void => {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.9, 8), hazardYellowMat);
      b.position.set(x, y + 0.45, z);
      this.stageGroup.add(b);
    };

    if (stageId === 'urchin_underpass') {
      // === URCHIN UNDERPASS (Inkipedia-faithful layout) ===
      // Elevated spawn decks with wide central ramps into the lowered plaza
      this.addPaintableBox('u-spawn-s', 0, 31, 22, 2.0, 9);
      this.addRamp('u-sramp-s', -4.5, 4.5, 20.5, 26.5, 0, 2.0, '+z');
      this.addPaintableBox('u-spawn-n', 0, -31, 22, 2.0, 9);
      this.addRamp('u-sramp-n', -4.5, 4.5, -26.5, -20.5, 0, 2.0, '-z');

      // Raised L-shaped inner side decks & outer winding alley walls
      this.addPaintableBox('u-wall-w1', -18.5, 0, 2.8, 3.8, 22);
      this.addPaintableBox('u-wall-e1', 18.5, 0, 2.8, 3.8, 22);
      this.addPaintableBox('u-alley-sw', -30, 15, 8.5, 2.8, 9);
      this.addPaintableBox('u-alley-se', 30, 15, 8.5, 2.8, 9);
      this.addPaintableBox('u-alley-nw', -30, -15, 8.5, 2.8, 9);
      this.addPaintableBox('u-alley-ne', 30, -15, 8.5, 2.8, 9);
      this.addRamp('u-aramp-sw', -33, -27, 6.5, 10.5, 0, 2.8, '+z');
      this.addRamp('u-aramp-ne', 27, 33, -10.5, -6.5, 0, 2.8, '-z');

      // Courtyard elevated side bridges + metal grates connecting inner walls
      this.addPaintableBox('u-bridge-w', -10.8, 0, 4.8, 2.6, 12);
      this.addPaintableBox('u-bridge-e', 10.8, 0, 4.8, 2.6, 12);
      this.addGrate('u-grate-w', -17.1, -13.2, -2.5, 2.5, 2.6);
      this.addGrate('u-grate-e', 13.2, 17.1, -2.5, 2.5, 2.6);

      // Iconic Urchin Underpass twin planter boxes + LUSH TREES flanking central plaza!
      this.addPaintableBox('u-planter-sw', -10.5, 18.5, 4.6, 2.1, 4.6);
      this.addPaintableBox('u-planter-se', 10.5, 18.5, 4.6, 2.1, 4.6);
      this.addPaintableBox('u-planter-nw', -10.5, -18.5, 4.6, 2.1, 4.6);
      this.addPaintableBox('u-planter-ne', 10.5, -18.5, 4.6, 2.1, 4.6);
      addTree(-10.5, 2.1, 18.5, 1.05);
      addTree(10.5, 2.1, -18.5, 1.05);
      addTree(10.5, 2.1, 18.5, 0.88);
      addTree(-10.5, 2.1, -18.5, 0.88);

      // Central choke cover blocks
      this.addPaintableBox('u-mid-s', 0, 12.5, 6.8, 1.9, 2.6);
      this.addPaintableBox('u-mid-n', 0, -12.5, 6.8, 1.9, 2.6);

      // Iconic overhead concrete highway overpass viaduct spanning east-west!
      const overpassDeck = new THREE.Mesh(new THREE.BoxGeometry(86, 1.6, 9.5), concreteDecorMat);
      overpassDeck.position.set(0, 14.5, 0);
      this.stageGroup.add(overpassDeck);
      const overpassRailMat = new THREE.MeshStandardMaterial({ color: 0x5d677a, roughness: 0.7 });
      for (const rz of [-4.5, 4.5]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(86, 1.1, 0.5), overpassRailMat);
        rail.position.set(0, 15.8, rz);
        this.stageGroup.add(rail);
      }
      for (const px of [-24, 24]) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(2.8, 14.5, 3.2), concreteDecorMat);
        pillar.position.set(px, 7.25, 0);
        pillar.receiveShadow = true;
        this.stageGroup.add(pillar);
      }
      // Subtle yellow road center stripe under the overpass
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(84, 0.08, 0.45), hazardYellowMat);
      stripe.position.set(0, 13.68, 0);
      this.stageGroup.add(stripe);
    } else if (stageId === 'moray_towers') {
      // === MORAY TOWERS (Inkipedia-faithful vertical switchback parking garage!) ===
      // Opposing high spawn towers (Level 3)
      this.addPaintableBox('m-t3-s', 0, 32, 30, 5.2, 10);
      this.addPaintableBox('m-t3-n', 0, -32, 30, 5.2, 10);

      // Switchback Tier 2 decks + long descending zigzag ramps
      this.addPaintableBox('m-t2-s', -12, 22, 24, 3.4, 8);
      this.addRamp('m-r32-s', 0, 11, 22, 27, 3.4, 5.2, '+z');
      this.addPaintableBox('m-t2-n', 12, -22, 24, 3.4, 8);
      this.addRamp('m-r32-n', -11, 0, -27, -22, 3.4, 5.2, '-z');

      // Switchback Tier 1 decks + second descending zigzag ramps into central pit
      this.addPaintableBox('m-t1-s', 12, 12.5, 22, 1.8, 7);
      this.addRamp('m-r21-s', -11, -1, 12.5, 18, 1.8, 3.4, '+z');
      this.addPaintableBox('m-t1-n', -12, -12.5, 22, 1.8, 7);
      this.addRamp('m-r21-n', 1, 11, -18, -12.5, 1.8, 3.4, '-z');

      // Ground-level ramps connecting Tier 1 down into the central chasm floor
      this.addRamp('m-r10-s', 12, 21, 5.5, 9.2, 0, 1.8, '+z');
      this.addRamp('m-r10-n', -21, -12, -9.2, -5.5, 0, 1.8, '-z');

      // Iconic central chasm pillar + high opposing Charger snipe perches & metal grates
      this.addPaintableBox('m-mid-pillar', 0, 0, 7, 4.2, 7);
      this.addPaintableBox('m-snipe-w', -28, 0, 9, 4.2, 18);
      this.addPaintableBox('m-snipe-e', 28, 0, 9, 4.2, 18);
      this.addGrate('m-grate-w', -23.5, -10.5, -2.0, 2.0, 3.8);
      this.addGrate('m-grate-e', 10.5, 23.5, -2.0, 2.0, 3.8);

      // Towering parking-garage facade columns behind each tower + yellow safety bollards
      for (const tz of [38, -38]) {
        for (const tx of [-28, -14, 0, 14, 28]) {
          const col = new THREE.Mesh(new THREE.BoxGeometry(1.6, 18, 1.6), concreteDecorMat);
          col.position.set(tx, 9, tz);
          this.stageGroup.add(col);
        }
        const deckLip = new THREE.Mesh(new THREE.BoxGeometry(62, 1.2, 2.2), hazardYellowMat);
        deckLip.position.set(0, 11.5, tz);
        this.stageGroup.add(deckLip);
      }
      addBollard(-13, 5.2, 27.6);
      addBollard(13, 5.2, -27.6);
      addBollard(-22, 3.4, 18.4);
      addBollard(22, 3.4, -18.4);
    } else if (stageId === 'walleye_warehouse') {
      // === WALLEYE WAREHOUSE (Inkipedia-faithful indoor shipping warehouse!) ===
      // Raised spawn drop decks with wide approach ramps
      this.addPaintableBox('w-spawn-s', 0, 32, 22, 1.6, 7);
      this.addRamp('w-sramp-s', -4.5, 4.5, 23.5, 28.5, 0, 1.6, '+z');
      this.addPaintableBox('w-spawn-n', 0, -32, 22, 1.6, 7);
      this.addRamp('w-sramp-n', -4.5, 4.5, -28.5, -23.5, 0, 1.6, '-z');

      // Central U-shaped crate stack dividing the wide square battlefield
      this.addPaintableBox('w-mid-w', -8.8, 0, 4.8, 2.5, 8.5);
      this.addPaintableBox('w-mid-e', 8.8, 0, 4.8, 2.5, 8.5);
      this.addGrate('w-grate-mid', -6.4, 6.4, -2.1, 2.1, 2.5);

      // Symmetrical shipping container lanes creating direct + outer flank alleys
      this.addPaintableBox('w-cont-sw1', -14.5, 16, 6.2, 2.8, 12);
      this.addPaintableBox('w-cont-se1', 14.5, 16, 6.2, 2.8, 12);
      this.addPaintableBox('w-cont-nw1', -14.5, -16, 6.2, 2.8, 12);
      this.addPaintableBox('w-cont-ne1', 14.5, -16, 6.2, 2.8, 12);

      // Outer corridor perimeter containers (roller & sneaky flank routes!)
      this.addPaintableBox('w-cont-w', -28.5, 0, 6.8, 3.2, 24);
      this.addPaintableBox('w-cont-e', 28.5, 0, 6.8, 3.2, 24);
      this.addRamp('w-ramp-sw', -25, -18.5, 10, 17, 0, 2.8, '+x');
      this.addRamp('w-ramp-ne', 18.5, 25, -17, -10, 0, 2.8, '-x');

      // Side sniper/harassment crates
      this.addPaintableBox('w-box-s', 0, 23, 8.8, 1.9, 2.8);
      this.addPaintableBox('w-box-n', 0, -23, 8.8, 1.9, 2.8);

      // Industrial warehouse container accent caps (teal / coral / amber industrial markings)
      const cTeal = new THREE.MeshStandardMaterial({ color: 0x199ca8, roughness: 0.5, metalness: 0.25 });
      const cCoral = new THREE.MeshStandardMaterial({ color: 0xd94d41, roughness: 0.5, metalness: 0.25 });
      const addContainerStripe = (x: number, y: number, z: number, sx: number, sz: number, mat: THREE.Material): void => {
        const cap = new THREE.Mesh(new THREE.BoxGeometry(sx + 0.14, 0.28, sz + 0.14), mat);
        cap.position.set(x, y, z);
        this.stageGroup.add(cap);
      };
      addContainerStripe(-14.5, 2.86, 16, 6.2, 12, cTeal);
      addContainerStripe(14.5, 2.86, -16, 6.2, 12, cTeal);
      addContainerStripe(14.5, 2.86, 16, 6.2, 12, cCoral);
      addContainerStripe(-14.5, 2.86, -16, 6.2, 12, cCoral);
      // Overhead steel warehouse roof trusses framing the indoor feel
      for (const tz of [-20, 0, 20]) {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(82, 0.65, 0.65), steelMat);
        beam.position.set(0, 14.5, tz);
        this.stageGroup.add(beam);
      }
    } else if (stageId === 'blackbelly_skatepark') {
      // === BLACKBELLY SKATEPARK (Inkipedia-faithful central spire & skate bowls!) ===
      // Iconic tall central spire tower with 4 radial inkable skate ramps
      this.addPaintableBox('b-spire', 0, 0, 9.8, 4.0, 9.8);
      this.addRamp('b-ramp-s', -3.4, 3.4, 4.9, 13.0, 0, 4.0, '-z');
      this.addRamp('b-ramp-n', -3.4, 3.4, -13.0, -4.9, 0, 4.0, '+z');
      this.addRamp('b-ramp-w', -13.0, -4.9, -3.4, 3.4, 0, 4.0, '+x');
      this.addRamp('b-ramp-e', 4.9, 13.0, -3.4, 3.4, 0, 4.0, '-x');

      // Flanking skatepark half-pipe decks with banked inkable ramps down into side bowls!
      this.addPaintableBox('b-deck-w', -27, 0, 9.5, 2.8, 24);
      this.addPaintableBox('b-deck-e', 27, 0, 9.5, 2.8, 24);
      this.addRamp('b-bowl-w', -22.25, -16.5, -9, 9, 0, 2.8, '-x');
      this.addRamp('b-bowl-e', 16.5, 22.25, -9, 9, 0, 2.8, '+x');

      // Corner sniper ledges & banked quarter-pipe ledges
      this.addPaintableBox('b-ledge-sw', -15, 19, 8.5, 2.0, 3.8);
      this.addPaintableBox('b-ledge-se', 15, 19, 8.5, 2.0, 3.8);
      this.addPaintableBox('b-ledge-nw', -15, -19, 8.5, 2.0, 3.8);
      this.addPaintableBox('b-ledge-ne', 15, -19, 8.5, 2.0, 3.8);
      this.addPaintableBox('b-guard-s', 0, 25, 9, 1.9, 2.6);
      this.addPaintableBox('b-guard-n', 0, -25, 9, 1.9, 2.6);

      // Skatepark steel coping rails on the decks + colorful skate park palms/trees outside
      for (const rx of [-22.2, 22.2]) {
        const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 24, 8), steelMat);
        rail.rotation.x = Math.PI * 0.5;
        rail.position.set(rx, 2.9, 0);
        this.stageGroup.add(rail);
      }
      addTree(-35, 0, -22, 1.15);
      addTree(35, 0, 22, 1.15);
      addTree(-35, 0, 22, 0.95);
      addTree(35, 0, -22, 0.95);
      // Iconic bright accent ring around top rim of the central skate tower
      const spireCap = new THREE.Mesh(new THREE.BoxGeometry(10.0, 0.25, 10.0), hazardYellowMat);
      spireCap.position.set(0, 3.92, 0);
      this.stageGroup.add(spireCap);
    } else {
      // === SALTSPRAY RIG (Inkipedia-faithful industrial oil rig + crane + catwalks!) ===
      // Central heavy rig deck & twin ramp approaches
      this.addPaintableBox('s-crane-mid', 0, 0, 12, 3.0, 12);
      this.addRamp('s-ramp-s', -3.8, 3.8, 6.0, 14.0, 0, 3.0, '-z');
      this.addRamp('s-ramp-n', -3.8, 3.8, -14.0, -6.0, 0, 3.0, '+z');

      // High side rig decks connected by long industrial steel grate catwalks
      this.addPaintableBox('s-rig-w', -27.5, 0, 10.5, 3.0, 20);
      this.addPaintableBox('s-rig-e', 27.5, 0, 10.5, 3.0, 20);
      this.addGrate('s-cat-w', -22.2, -6.0, -2.4, 2.4, 3.0);
      this.addGrate('s-cat-e', 6.0, 22.2, -2.4, 2.4, 3.0);

      // North Warehouse raised fortress + southern low combat bunkers
      this.addPaintableBox('s-north-wh', 0, -25, 22, 2.6, 7);
      this.addRamp('s-nwh-r', -4.5, 4.5, -21.5, -16.5, 0, 2.6, '-z');
      this.addPaintableBox('s-bunker-sw', -16, 17, 7.5, 2.5, 4.2);
      this.addPaintableBox('s-bunker-se', 16, 17, 7.5, 2.5, 4.2);
      this.addPaintableBox('s-bunker-nw', -16, -17, 7.5, 2.5, 4.2);
      this.addPaintableBox('s-bunker-ne', 16, -17, 7.5, 2.5, 4.2);
      this.addPaintableBox('s-wall-s', 0, 24, 12, 2.0, 2.5);

      // Iconic Saltspray Rig towering yellow gantry crane & industrial oil tanks!
      const craneMast = new THREE.Mesh(new THREE.BoxGeometry(1.4, 16, 1.4), hazardYellowMat);
      craneMast.position.set(-29, 11, -7);
      this.stageGroup.add(craneMast);
      const craneBoom = new THREE.Mesh(new THREE.BoxGeometry(28, 1.0, 1.2), hazardYellowMat);
      craneBoom.position.set(-16, 18.5, -7);
      this.stageGroup.add(craneBoom);
      const craneCable = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 8.5, 6), steelMat);
      craneCable.position.set(-6, 14.2, -7);
      this.stageGroup.add(craneCable);
      const craneHookBlock = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.2, 1.5), steelMat);
      craneHookBlock.position.set(-6, 9.8, -7);
      this.stageGroup.add(craneHookBlock);

      // Oil storage silos outside corners
      const siloMat = new THREE.MeshStandardMaterial({ color: 0xbac4d4, roughness: 0.4, metalness: 0.5 });
      for (const [sx, sz] of [[-35, -34], [35, -34], [-35, 34], [35, 34]]) {
        const silo = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 9.5, 16), siloMat);
        silo.position.set(sx, 4.75, sz);
        this.stageGroup.add(silo);
        const rim = new THREE.Mesh(new THREE.TorusGeometry(3.22, 0.16, 8, 16), hazardYellowMat);
        rim.rotation.x = Math.PI * 0.5;
        rim.position.set(sx, 8.2, sz);
        this.stageGroup.add(rim);
      }

      // Red aviation warning beacon atop the yellow gantry crane
      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.45, 10, 8),
        new THREE.MeshBasicMaterial({ color: 0xff3b30 })
      );
      beacon.position.set(-29, 19.4, -7);
      this.stageGroup.add(beacon);

      // Horizontal industrial pipelines linking the outer oil silos
      const pipeMat = new THREE.MeshStandardMaterial({ color: 0xd94d41, roughness: 0.42, metalness: 0.45 });
      for (const sz of [-34, 34]) {
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 66, 10), pipeMat);
        pipe.rotation.z = Math.PI * 0.5;
        pipe.position.set(0, 6.2, sz);
        this.stageGroup.add(pipe);
      }

      // Surrounding deep ocean sea plane stretching out beneath the offshore rig!
      const ocean = new THREE.Mesh(
        new THREE.PlaneGeometry(340, 340),
        new THREE.MeshStandardMaterial({ color: 0x0d5c91, roughness: 0.24, metalness: 0.35 })
      );
      ocean.rotation.x = -Math.PI * 0.5;
      ocean.position.y = -1.6;
      this.stageGroup.add(ocean);

      // Helipad painted ring marking on top of the central crane deck
      const heliRing = new THREE.Mesh(
        new THREE.RingGeometry(3.1, 3.65, 28),
        new THREE.MeshBasicMaterial({ color: 0xf4c425, side: THREE.DoubleSide })
      );
      heliRing.rotation.x = -Math.PI * 0.5;
      heliRing.position.set(0, 3.04, 0);
      this.stageGroup.add(heliRing);
    }

    // Per-stage environmental storytelling props & distant Inkopolis skyline backdrop!
    if (stageId !== 'saltspray_rig') {
      // Distant Inkopolis city skyline framing the horizon outside the arena walls
      const bldgColors = [0x6e7b94, 0x7f8ca6, 0x5c6880, 0x8f9cb5, 0x4f5a72];
      const skylineCoords: [number, number, number, number, number][] = [
        [-62, -58, 12, 26, 10], [-42, -62, 10, 34, 10], [-18, -64, 14, 22, 10],
        [8, -64, 11, 38, 10], [32, -62, 13, 28, 10], [58, -56, 12, 32, 10],
        [-62, 58, 13, 28, 10], [-36, 62, 11, 22, 10], [18, 62, 14, 30, 10],
        [48, 58, 12, 25, 10], [-66, -14, 10, 29, 14], [-66, 22, 10, 21, 13],
        [66, -20, 10, 27, 14], [66, 18, 10, 35, 13],
      ];
      skylineCoords.forEach(([bx, bz, bw, bh, bd], idx) => {
        const bldg = new THREE.Mesh(
          new THREE.BoxGeometry(bw, bh, bd),
          new THREE.MeshStandardMaterial({ color: bldgColors[idx % bldgColors.length], roughness: 0.85, metalness: 0.05 })
        );
        bldg.position.set(bx, bh * 0.5 - 0.5, bz);
        this.stageGroup.add(bldg);
      });
    }

    if (stageId === 'urchin_underpass') {
      // Green overhead highway exit signs mounted onto the concrete viaduct
      const signGreen = new THREE.MeshBasicMaterial({ color: 0x1f8a55 });
      for (const sx of [-12, 12]) {
        const sign = new THREE.Mesh(new THREE.BoxGeometry(6.8, 2.1, 0.3), signGreen);
        sign.position.set(sx, 15.8, 4.9);
        this.stageGroup.add(sign);
        const signN = new THREE.Mesh(new THREE.BoxGeometry(6.8, 2.1, 0.3), signGreen);
        signN.position.set(sx, 15.8, -4.9);
        this.stageGroup.add(signN);
      }
      // Trim outer park hedge rows along west/east walls
      for (const hx of [-38.2, 38.2]) {
        for (const hz of [-22, -8, 8, 22]) {
          const hedge = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.5, 6.2), leafDarkMat);
          hedge.position.set(hx, 0.75, hz);
          this.stageGroup.add(hedge);
        }
      }
    } else if (stageId === 'moray_towers') {
      // Towering illuminated stairwell elevator shafts beside both spawn towers
      const glassShaft = new THREE.MeshStandardMaterial({ color: 0x67b8de, roughness: 0.2, metalness: 0.5, transparent: true, opacity: 0.75 });
      for (const [ex, ez] of [[-22, 38], [22, -38]]) {
        const shaft = new THREE.Mesh(new THREE.BoxGeometry(5.5, 22, 5.5), glassShaft);
        shaft.position.set(ex, 11, ez);
        this.stageGroup.add(shaft);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(6.2, 1.4, 6.2), hazardYellowMat);
        cap.position.set(ex, 22.5, ez);
        this.stageGroup.add(cap);
      }
    } else if (stageId === 'walleye_warehouse') {
      // Hanging industrial pendant floodlights under the roof trusses
      const lampBulb = new THREE.MeshBasicMaterial({ color: 0xfff4c2 });
      for (const tz of [-20, 0, 20]) {
        for (const lx of [-18, 0, 18]) {
          const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.2, 6), steelMat);
          cord.position.set(lx, 13.4, tz);
          this.stageGroup.add(cord);
          const shade = new THREE.Mesh(new THREE.ConeGeometry(0.85, 0.55, 10), steelMat);
          shade.position.set(lx, 12.1, tz);
          this.stageGroup.add(shade);
          const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 6), lampBulb);
          bulb.position.set(lx, 11.82, tz);
          this.stageGroup.add(bulb);
        }
      }
      // Port container stacks outside east/west walls
      const stackColors = [0x199ca8, 0xd94d41, 0xf4c425, 0x3b6ea5];
      for (let i = 0; i < 4; i++) {
        const m = new THREE.MeshStandardMaterial({ color: stackColors[i], roughness: 0.6, metalness: 0.25 });
        const cw = new THREE.Mesh(new THREE.BoxGeometry(4.5, 4.2, 11), m);
        cw.position.set(-45, 2.1 + (i % 2) * 4.2, -18 + i * 12);
        this.stageGroup.add(cw);
        const ce = new THREE.Mesh(new THREE.BoxGeometry(4.5, 4.2, 11), m);
        ce.position.set(45, 2.1 + ((i + 1) % 2) * 4.2, -18 + i * 12);
        this.stageGroup.add(ce);
      }
    } else if (stageId === 'blackbelly_skatepark') {
      // Vibrant skatepark mural accent stripes along outer perimeter walls
      const muralColors = [0xff4d7d, 0x37d4ff, 0xffe44d, 0x45f2b3];
      for (let i = 0; i < 4; i++) {
        const panelW = new THREE.Mesh(
          new THREE.BoxGeometry(0.35, 3.4, 12),
          new THREE.MeshBasicMaterial({ color: muralColors[i] })
        );
        panelW.position.set(-39.7, 2.7, -22 + i * 14.5);
        this.stageGroup.add(panelW);
        const panelE = new THREE.Mesh(
          new THREE.BoxGeometry(0.35, 3.4, 12),
          new THREE.MeshBasicMaterial({ color: muralColors[(i + 2) % 4] })
        );
        panelE.position.set(39.7, 2.7, -22 + i * 14.5);
        this.stageGroup.add(panelE);
      }
    }

    // Spawn platforms
    this.buildSpawnPad(1, ARENA_CONFIG.orangeSpawn);
    this.buildSpawnPad(2, ARENA_CONFIG.blueSpawn);

    // Perimeter boundary walls
    const wallH = 5.2;
    const wallT = 1.8;
    const perimMat = new THREE.MeshStandardMaterial({ color: 0x4d5873, roughness: 0.72, metalness: 0.08 });
    const topTrimTeam1 = new THREE.MeshBasicMaterial({ color: TEAM_COLORS[1].hex });
    const topTrimTeam2 = new THREE.MeshBasicMaterial({ color: TEAM_COLORS[2].hex });
    const topTrimNeutral = new THREE.MeshBasicMaterial({ color: 0xffe44d });

    const walls: Array<[number, number, number, number, THREE.Material]> = [
      [0, this.halfSize + wallT / 2, this.arenaSize + wallT * 2, wallT, topTrimTeam1],
      [0, -(this.halfSize + wallT / 2), this.arenaSize + wallT * 2, wallT, topTrimTeam2],
      [this.halfSize + wallT / 2, 0, wallT, this.arenaSize, topTrimNeutral],
      [-(this.halfSize + wallT / 2), 0, wallT, this.arenaSize, topTrimNeutral],
    ];
    for (const [cx, cz, sx, sz, capMat] of walls) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(sx, wallH, sz), perimMat);
      m.position.set(cx, wallH / 2, cz);
      m.receiveShadow = true;
      this.stageGroup.add(m);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(sx, 0.35, sz), capMat);
      cap.position.set(cx, wallH + 0.17, cz);
      this.stageGroup.add(cap);
    }

    // Stadium light towers at corners
    const poleMat = new THREE.MeshToonMaterial({ color: 0x2f364a, gradientMap: this.gradientMap });
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff8d6 });
    const cDist = this.halfSize + 2.5;
    for (const [lx, lz] of [[-cDist, -cDist], [cDist, -cDist], [-cDist, cDist], [cDist, cDist]]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.68, 22, 8), poleMat);
      pole.position.set(lx, 11, lz);
      this.stageGroup.add(pole);

      const lamp = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.5, 1.2), lampMat);
      lamp.position.set(lx, 22.2, lz);
      lamp.lookAt(0, 0, 0);
      this.stageGroup.add(lamp);
    }

    // Grounded decorative stadium banners
    const bannerColors = [TEAM_COLORS[1].hex, 0xffe44d, TEAM_COLORS[2].hex, 0x45f2b3];
    for (let i = 0; i < 4; i++) {
      const angle = (i * Math.PI) / 2 + Math.PI / 4;
      const bx = Math.cos(angle) * (this.halfSize + 3.5);
      const bz = Math.sin(angle) * (this.halfSize + 3.5);
      const b = new THREE.Mesh(
        new THREE.BoxGeometry(7.2, 2.4, 0.28),
        new THREE.MeshBasicMaterial({ color: bannerColors[i] })
      );
      b.position.set(bx, 11.5, bz);
      b.lookAt(0, 11.5, 0);
      this.stageGroup.add(b);

      const support = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 11.5, 6), poleMat);
      support.position.set(bx, 5.75, bz);
      this.stageGroup.add(support);
    }

    // Overhead Splatoon-style stadium gantry truss arches over spawn fronts
    const trussMat = new THREE.MeshStandardMaterial({ color: 0x48536e, roughness: 0.55, metalness: 0.35 });
    for (const [gz, tColor] of [[24, TEAM_COLORS[1].hex], [-24, TEAM_COLORS[2].hex]] as [number, number][]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(22, 0.7, 0.8), trussMat);
      beam.position.set(0, 9.2, gz);
      this.stageGroup.add(beam);
      const glow = new THREE.Mesh(new THREE.BoxGeometry(16, 0.24, 0.86), new THREE.MeshBasicMaterial({ color: tColor }));
      glow.position.set(0, 9.2, gz);
      this.stageGroup.add(glow);
      for (const sx of [-10.8, 10.8]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 9.2, 6), trussMat);
        leg.position.set(sx, 4.6, gz);
        this.stageGroup.add(leg);
      }
    }
  }

  private buildFloorScoreMask(): void {
    const g = ARENA_CONFIG.floorGridRes;
    for (let gy = 0; gy < g; gy++) {
      const z = ((gy + 0.5) / g) * this.arenaSize - this.halfSize;
      for (let gx = 0; gx < g; gx++) {
        const x = ((gx + 0.5) / g) * this.arenaSize - this.halfSize;
        let insideBox = false;
        for (const box of this.boxes) {
          if (box.minY <= 0.1 && x > box.minX && x < box.maxX && z > box.minZ && z < box.maxZ) {
            insideBox = true;
            break;
          }
        }
        this.floorScoreMask[gy * g + gx] = insideBox ? 0 : 1;
      }
    }
  }

  private stampInitialSpawnInk(): void {
    const o = ARENA_CONFIG.orangeSpawn;
    const b = ARENA_CONFIG.blueSpawn;
    this.paintAtWorldPos(new THREE.Vector3(o.x, 0, o.z), new THREE.Vector3(0, 1, 0), 5.2, 1, 101);
    this.paintAtWorldPos(new THREE.Vector3(b.x, 0, b.z), new THREE.Vector3(0, 1, 0), 5.2, 2, 202);
  }

  /**
   * Stamps an organic glossy splatter onto the corresponding surface canvas and grid.
   * Returns the number of newly painted horizontal floor/top cells (for Turf Points / Special charge).
   */
  public paintAtWorldPos(
    pos: THREE.Vector3,
    normal: THREE.Vector3,
    radius: number,
    team: TeamId,
    seed?: number,
    suppressBroadcast = false
  ): number {
    if (team === 0 || radius <= 0) return 0;
    const useSeed = seed ?? this.seedCounter++;

    if (!suppressBroadcast && this.onPaintBroadcast) {
      this.onPaintBroadcast({
        x: pos.x, y: pos.y, z: pos.z,
        nx: normal.x, ny: normal.y, nz: normal.z,
        r: radius, team, seed: useSeed,
      });
    }

    // Vertical wall hit?
    if (Math.abs(normal.y) < 0.5) {
      const target = this.findNearestWallFace(pos, normal);
      if (!target) return 0;
      const { surface, u, v } = target;
      this.stampSurface(surface, u, v, radius, team, useSeed, false);
      return 0; // Vertical walls do not count toward Turf War score
    }

    // Check if hitting a paintable box top
    if (pos.y > 0.35) {
      for (const box of this.boxes) {
        if (!box.paintable) continue;
        if (
          Math.abs(pos.y - box.maxY) < 0.45 &&
          pos.x >= box.minX - 0.15 &&
          pos.x <= box.maxX + 0.15 &&
          pos.z >= box.minZ - 0.15 &&
          pos.z <= box.maxZ + 0.15
        ) {
          const entry = this.boxSurfaces.get(box.id);
          if (entry) {
            const u = (pos.x - box.minX) / (box.maxX - box.minX);
            const v = (pos.z - box.minZ) / (box.maxZ - box.minZ);
            return this.stampSurface(entry.faces.py, u, v, radius, team, useSeed, true);
          }
        }
      }
    }

    // Otherwise floor plane
    const u = (pos.x + this.halfSize) / this.arenaSize;
    const v = (pos.z + this.halfSize) / this.arenaSize;
    if (u < -0.05 || u > 1.05 || v < -0.05 || v > 1.05) return 0;
    return this.stampSurface(this.floorSurface, u, v, radius, team, useSeed, true);
  }

  private findNearestWallFace(
    pos: THREE.Vector3,
    normal: THREE.Vector3
  ): { surface: PaintableSurface; u: number; v: number } | null {
    const absX = Math.abs(normal.x);
    const absZ = Math.abs(normal.z);
    let bestDist = 0.75;
    let best: { surface: PaintableSurface; u: number; v: number } | null = null;

    for (const box of this.boxes) {
      if (!box.paintable) continue;
      if (pos.y < box.minY - 0.3 || pos.y > box.maxY + 0.3) continue;
      const entry = this.boxSurfaces.get(box.id);
      if (!entry) continue;

      const v = THREE.MathUtils.clamp(1 - (pos.y - box.minY) / (box.maxY - box.minY), 0, 1);

      if (absX >= absZ) {
        if (pos.z < box.minZ - 0.3 || pos.z > box.maxZ + 0.3) continue;
        if (normal.x > 0) {
          const d = Math.abs(pos.x - box.maxX);
          if (d < bestDist) {
            bestDist = d;
            const u = THREE.MathUtils.clamp(1 - (pos.z - box.minZ) / (box.maxZ - box.minZ), 0, 1);
            best = { surface: entry.faces.px, u, v };
          }
        } else {
          const d = Math.abs(pos.x - box.minX);
          if (d < bestDist) {
            bestDist = d;
            const u = THREE.MathUtils.clamp((pos.z - box.minZ) / (box.maxZ - box.minZ), 0, 1);
            best = { surface: entry.faces.nx, u, v };
          }
        }
      } else {
        if (pos.x < box.minX - 0.3 || pos.x > box.maxX + 0.3) continue;
        if (normal.z > 0) {
          const d = Math.abs(pos.z - box.maxZ);
          if (d < bestDist) {
            bestDist = d;
            const u = THREE.MathUtils.clamp((pos.x - box.minX) / (box.maxX - box.minX), 0, 1);
            best = { surface: entry.faces.pz, u, v };
          }
        } else {
          const d = Math.abs(pos.z - box.minZ);
          if (d < bestDist) {
            bestDist = d;
            const u = THREE.MathUtils.clamp(1 - (pos.x - box.minX) / (box.maxX - box.minX), 0, 1);
            best = { surface: entry.faces.nz, u, v };
          }
        }
      }
    }

    return best;
  }

  private stampSurface(
    surface: PaintableSurface,
    u: number,
    v: number,
    radiusWorld: number,
    team: TeamId,
    seed: number,
    countScore: boolean
  ): number {
    const rng = mulberry32(seed);
    const { ctx, canvas } = surface;
    const cx = u * canvas.width;
    const cy = v * canvas.height;
    const rx = (radiusWorld / surface.worldW) * canvas.width;
    const ry = (radiusWorld / surface.worldH) * canvas.height;
    const avgR = (rx + ry) * 0.5;

    const baseColor = TEAM_COLORS[team].css;
    const edgeColor = darkenHex(baseColor, 0.72);
    const glossColor = TEAM_COLORS[team].brightCss;

    // 1. Darkened wet border outline for crisp Splatoon gelatinous pop
    const lobes = 10;
    const radii: number[] = [];
    for (let i = 0; i < lobes; i++) {
      radii.push(0.76 + rng() * 0.42);
    }

    const drawBlobPath = (scale: number) => {
      ctx.beginPath();
      for (let i = 0; i < lobes; i++) {
        const a0 = (i / lobes) * Math.PI * 2;
        const a1 = ((i + 0.5) / lobes) * Math.PI * 2;
        const a2 = ((i + 1) / lobes) * Math.PI * 2;
        const r0 = radii[i] * scale;
        const r1 = (radii[i] * 0.65 + radii[(i + 1) % lobes] * 0.35 + (rng() - 0.3) * 0.14) * scale;
        const r2 = radii[(i + 1) % lobes] * scale;
        if (i === 0) {
          ctx.moveTo(cx + Math.cos(a0) * rx * r0, cy + Math.sin(a0) * ry * r0);
        }
        ctx.quadraticCurveTo(
          cx + Math.cos(a1) * rx * r1,
          cy + Math.sin(a1) * ry * r1,
          cx + Math.cos(a2) * rx * r2,
          cy + Math.sin(a2) * ry * r2
        );
      }
      ctx.closePath();
    };

    ctx.save();
    // Outer wet rim
    drawBlobPath(1.06);
    ctx.fillStyle = edgeColor;
    ctx.fill();

    // Inner vibrant ink fill
    drawBlobPath(0.98);
    ctx.fillStyle = baseColor;
    ctx.fill();

    // Satellite splatter droplets
    const dropCount = Math.min(10, 6 + Math.floor(radiusWorld * 0.9));
    for (let i = 0; i < dropCount; i++) {
      const ang = rng() * Math.PI * 2;
      const dist = (0.95 + rng() * 0.72) * avgR;
      const dropR = (0.14 + rng() * 0.22) * avgR;
      const dx = cx + Math.cos(ang) * dist;
      const dy = cy + Math.sin(ang) * dist;

      ctx.beginPath();
      ctx.arc(dx, dy, dropR * 1.12, 0, Math.PI * 2);
      ctx.fillStyle = edgeColor;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(dx, dy, dropR, 0, Math.PI * 2);
      ctx.fillStyle = baseColor;
      ctx.fill();
    }

    // Glossy specular highlights (Splatoon wet gel sheen)
    ctx.fillStyle = glossColor;
    ctx.globalAlpha = 0.52;
    ctx.beginPath();
    ctx.ellipse(cx - rx * 0.24, cy - ry * 0.22, rx * 0.28, ry * 0.16, -0.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.globalAlpha = 0.36;
    ctx.beginPath();
    ctx.ellipse(cx - rx * 0.28, cy - ry * 0.26, rx * 0.13, ry * 0.065, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Stamp thick raised gel height onto bumpMap & mirror-wet smoothness onto roughnessMap!
    const bx = u * surface.bumpCanvas.width;
    const by = v * surface.bumpCanvas.height;
    const brx = (radiusWorld / surface.worldW) * surface.bumpCanvas.width;
    const bry = (radiusWorld / surface.worldH) * surface.bumpCanvas.height;
    const bAvg = Math.max(2, (brx + bry) * 0.5);

    const bCtx = surface.bumpCtx;
    const bGrad = bCtx.createRadialGradient(bx, by, bAvg * 0.15, bx, by, bAvg * 1.05);
    bGrad.addColorStop(0, '#c8c8c8');
    bGrad.addColorStop(0.75, '#ffffff'); // pillowy thick ink border rim!
    bGrad.addColorStop(1, 'rgba(0,0,0,0)');
    bCtx.fillStyle = bGrad;
    bCtx.beginPath();
    bCtx.arc(bx, by, bAvg * 1.05, 0, Math.PI * 2);
    bCtx.fill();

    const rCtx = surface.roughCtx;
    rCtx.fillStyle = '#141414'; // ultra-glossy mirror-wet ink (~0.08 roughness)
    rCtx.beginPath();
    rCtx.arc(bx, by, bAvg * 0.98, 0, Math.PI * 2);
    rCtx.fill();

    surface.dirty = true;
    surface.mapsDirty = true;

    // Update lightweight ownership grid
    const gcx = u * surface.gridW;
    const gcy = v * surface.gridH;
    const grx = (radiusWorld / surface.worldW) * surface.gridW;
    const gry = (radiusWorld / surface.worldH) * surface.gridH;
    const minGX = Math.max(0, Math.floor(gcx - grx));
    const maxGX = Math.min(surface.gridW - 1, Math.ceil(gcx + grx));
    const minGY = Math.max(0, Math.floor(gcy - gry));
    const maxGY = Math.min(surface.gridH - 1, Math.ceil(gcy + gry));

    let newlyPainted = 0;
    const isFloor = surface === this.floorSurface;
    for (let gy = minGY; gy <= maxGY; gy++) {
      const dy = (gy + 0.5 - gcy) / gry;
      for (let gx = minGX; gx <= maxGX; gx++) {
        const dx = (gx + 0.5 - gcx) / grx;
        if (dx * dx + dy * dy <= 0.96) {
          const idx = gy * surface.gridW + gx;
          if (surface.grid[idx] !== team) {
            surface.grid[idx] = team;
            if (countScore && (!isFloor || this.floorScoreMask[idx] === 1)) {
              newlyPainted++;
            }
          }
        }
      }
    }

    return newlyPainted;
  }

  public sampleFloorInk(x: number, z: number, y = 0): TeamId {
    // Check paintable box tops first when elevated
    if (y > 0.4) {
      for (const box of this.boxes) {
        if (!box.paintable) continue;
        if (
          Math.abs(y - box.maxY) < 0.65 &&
          x >= box.minX &&
          x <= box.maxX &&
          z >= box.minZ &&
          z <= box.maxZ
        ) {
          const entry = this.boxSurfaces.get(box.id);
          if (entry) {
            const top = entry.faces.py;
            const gx = THREE.MathUtils.clamp(
              Math.floor(((x - box.minX) / (box.maxX - box.minX)) * top.gridW),
              0,
              top.gridW - 1
            );
            const gy = THREE.MathUtils.clamp(
              Math.floor(((z - box.minZ) / (box.maxZ - box.minZ)) * top.gridH),
              0,
              top.gridH - 1
            );
            return top.grid[gy * top.gridW + gx] as TeamId;
          }
        }
      }
    }

    const u = (x + this.halfSize) / this.arenaSize;
    const v = (z + this.halfSize) / this.arenaSize;
    if (u < 0 || u >= 1 || v < 0 || v >= 1) return 0;
    const gx = Math.floor(u * this.floorSurface.gridW);
    const gy = Math.floor(v * this.floorSurface.gridH);
    return this.floorSurface.grid[gy * this.floorSurface.gridW + gx] as TeamId;
  }

  public sampleWallInk(
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirZ: number
  ): WallClimbInfo | null {
    const dirLen = Math.hypot(dirX, dirZ);
    if (dirLen < 0.1) return null;
    const ndx = dirX / dirLen;
    const ndz = dirZ / dirLen;

    const maxAdjDist = 0.92;
    let bestDist = maxAdjDist;
    let bestInfo: WallClimbInfo | null = null;

    for (const box of this.boxes) {
      if (!box.paintable) continue;
      if (y < box.minY - 0.1 || y > box.maxY + 0.25) continue;
      const entry = this.boxSurfaces.get(box.id);
      if (!entry) continue;

      const v = THREE.MathUtils.clamp(1 - (y - box.minY) / (box.maxY - box.minY), 0, 1);

      const candidates: Array<{
        face: FaceName;
        nx: number;
        nz: number;
        dist: number;
        inSpan: boolean;
        u: number;
      }> = [
        {
          face: 'px',
          nx: 1,
          nz: 0,
          dist: x - box.maxX,
          inSpan: z >= box.minZ - 0.2 && z <= box.maxZ + 0.2,
          u: THREE.MathUtils.clamp(1 - (z - box.minZ) / (box.maxZ - box.minZ), 0, 1),
        },
        {
          face: 'nx',
          nx: -1,
          nz: 0,
          dist: box.minX - x,
          inSpan: z >= box.minZ - 0.2 && z <= box.maxZ + 0.2,
          u: THREE.MathUtils.clamp((z - box.minZ) / (box.maxZ - box.minZ), 0, 1),
        },
        {
          face: 'pz',
          nx: 0,
          nz: 1,
          dist: z - box.maxZ,
          inSpan: x >= box.minX - 0.2 && x <= box.maxX + 0.2,
          u: THREE.MathUtils.clamp((x - box.minX) / (box.maxX - box.minX), 0, 1),
        },
        {
          face: 'nz',
          nx: 0,
          nz: -1,
          dist: box.minZ - z,
          inSpan: x >= box.minX - 0.2 && x <= box.maxX + 0.2,
          u: THREE.MathUtils.clamp(1 - (x - box.minX) / (box.maxX - box.minX), 0, 1),
        },
      ];

      for (const c of candidates) {
        if (!c.inSpan || c.dist < -0.15 || c.dist > bestDist) continue;
        // Player must be pushing toward the wall
        const pushDot = ndx * -c.nx + ndz * -c.nz;
        if (pushDot <= 0.25) continue;

        const surf = entry.faces[c.face];
        const gx = THREE.MathUtils.clamp(Math.floor(c.u * surf.gridW), 0, surf.gridW - 1);
        const gy = THREE.MathUtils.clamp(Math.floor(v * surf.gridH), 0, surf.gridH - 1);
        const inkTeam = surf.grid[gy * surf.gridW + gx] as TeamId;

        bestDist = c.dist;
        bestInfo = {
          wallNormal: new THREE.Vector3(c.nx, 0, c.nz),
          topY: box.maxY,
          inkTeam,
          box,
        };
      }
    }

    return bestInfo;
  }

  private addGrate(
    id: string,
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    y: number
  ): void {
    this.grates.push({ id, minX, maxX, minZ, maxZ, y });

    // Create crisp semi-transparent diamond/grid steel mesh texture
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, 128, 128);
    ctx.strokeStyle = '#5c667a';
    ctx.lineWidth = 8;
    for (let i = 0; i <= 128; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 128);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(128, i);
      ctx.stroke();
    }
    ctx.strokeStyle = '#929eb5';
    ctx.lineWidth = 2;
    for (let i = -128; i <= 256; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 128, 128);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(i + 128, 0);
      ctx.lineTo(i, 128);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    const w = maxX - minX;
    const d = maxZ - minZ;
    tex.repeat.set(Math.max(1, w / 2), Math.max(1, d / 2));

    const geo = new THREE.PlaneGeometry(w, d);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      transparent: true,
      alphaTest: 0.15,
      side: THREE.DoubleSide,
      roughness: 0.4,
      metalness: 0.55,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set((minX + maxX) / 2, y, (minZ + maxZ) / 2);
    this.stageGroup.add(mesh);

    // Side steel beams framing the grate walkway
    const railMat = new THREE.MeshStandardMaterial({ color: 0x3f4759, metalness: 0.5, roughness: 0.5 });
    for (const rz of [minZ, maxZ]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(w, 0.16, 0.14), railMat);
      rail.position.set((minX + maxX) / 2, y - 0.05, rz);
      this.stageGroup.add(rail);
    }
  }

  /**
   * Paints a continuous line of ink splotches on the floor/surfaces (for Charger beams, Roller trails, etc.).
   */
  public paintLine(
    start: THREE.Vector3,
    end: THREE.Vector3,
    radius: number,
    team: TeamId,
    suppressBroadcast = false
  ): number {
    if (!suppressBroadcast && this.onPaintLineBroadcast) {
      this.onPaintLineBroadcast({
        sx: start.x, sy: start.y, sz: start.z,
        ex: end.x, ey: end.y, ez: end.z,
        r: radius, team,
      });
    }
    const dist = Math.hypot(end.x - start.x, end.z - start.z);
    const step = Math.max(0.65, radius * 0.6);
    const steps = Math.max(1, Math.min(40, Math.ceil(dist / step)));
    const pt = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    let total = 0;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      pt.lerpVectors(start, end, t);
      const gy = this.getGroundHeight(pt.x, pt.z, Math.max(pt.y + 0.5, 0.5), 0.1);
      pt.y = gy;
      total += this.paintAtWorldPos(pt, up, radius, team, undefined, true);
    }
    return total;
  }

  public getGroundHeight(x: number, z: number, currentY: number, radius: number, isSquid = false): number {
    let highest = 0;

    // Ramps
    for (const r of this.ramps) {
      if (x + radius < r.minX || x - radius > r.maxX || z + radius < r.minZ || z - radius > r.maxZ) {
        continue;
      }
      let t = 0;
      if (r.slopeDir === '-z') t = (r.maxZ - z) / (r.maxZ - r.minZ);
      else if (r.slopeDir === '+z') t = (z - r.minZ) / (r.maxZ - r.minZ);
      else if (r.slopeDir === '+x') t = (x - r.minX) / (r.maxX - r.minX);
      else t = (r.maxX - x) / (r.maxX - r.minX);
      t = THREE.MathUtils.clamp(t, 0, 1);
      const ry = r.baseY + (r.topY - r.baseY) * t;
      if (ry <= currentY + 0.65 && ry > highest) {
        highest = ry;
      }
    }

    // Box tops
    for (const b of this.boxes) {
      if (
        x + radius * 0.55 >= b.minX &&
        x - radius * 0.55 <= b.maxX &&
        z + radius * 0.55 >= b.minZ &&
        z - radius * 0.55 <= b.maxZ &&
        currentY >= b.maxY - 0.55 &&
        b.maxY > highest
      ) {
        highest = b.maxY;
      }
    }

    // Metal grates: solid only in humanoid form! Squids fall straight through.
    if (!isSquid) {
      for (const g of this.grates) {
        if (
          x + radius * 0.4 >= g.minX &&
          x - radius * 0.4 <= g.maxX &&
          z + radius * 0.4 >= g.minZ &&
          z - radius * 0.4 <= g.maxZ &&
          currentY >= g.y - 0.45 &&
          g.y > highest
        ) {
          highest = g.y;
        }
      }
    }

    // Moving Tower Control platform
    const dp = this.dynamicPlatform;
    if (
      dp &&
      x + radius * 0.5 >= dp.minX &&
      x - radius * 0.5 <= dp.maxX &&
      z + radius * 0.5 >= dp.minZ &&
      z - radius * 0.5 <= dp.maxZ &&
      currentY >= dp.maxY - 0.9 &&
      dp.maxY > highest
    ) {
      highest = dp.maxY;
    }

    return highest;
  }

  public sampleRegionInk(
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number
  ): { team1Pct: number; team2Pct: number } {
    const g = this.floorSurface.gridW;
    const grid = this.floorSurface.grid;
    const gx0 = THREE.MathUtils.clamp(Math.floor(((minX + this.halfSize) / this.arenaSize) * g), 0, g - 1);
    const gx1 = THREE.MathUtils.clamp(Math.ceil(((maxX + this.halfSize) / this.arenaSize) * g), 0, g - 1);
    const gz0 = THREE.MathUtils.clamp(Math.floor(((minZ + this.halfSize) / this.arenaSize) * g), 0, g - 1);
    const gz1 = THREE.MathUtils.clamp(Math.ceil(((maxZ + this.halfSize) / this.arenaSize) * g), 0, g - 1);

    let t1 = 0;
    let t2 = 0;
    let total = 0;
    for (let gz = gz0; gz <= gz1; gz++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        const idx = gz * g + gx;
        if (this.floorScoreMask[idx] === 0) continue;
        total++;
        if (grid[idx] === 1) t1++;
        else if (grid[idx] === 2) t2++;
      }
    }
    const denom = Math.max(1, total);
    return { team1Pct: (t1 / denom) * 100, team2Pct: (t2 / denom) * 100 };
  }

  public resolveHorizontalCollisions(
    pos: THREE.Vector3,
    radius: number,
    height: number
  ): { hitWall: boolean; wallNormal: THREE.Vector3; hitBox?: BoxCollider } {
    let hitWall = false;
    const wallNormal = new THREE.Vector3();
    let hitBox: BoxCollider | undefined;

    const bound = this.halfSize - radius;
    if (pos.x > bound) {
      pos.x = bound;
      hitWall = true;
      wallNormal.set(-1, 0, 0);
    } else if (pos.x < -bound) {
      pos.x = -bound;
      hitWall = true;
      wallNormal.set(1, 0, 0);
    }
    if (pos.z > bound) {
      pos.z = bound;
      hitWall = true;
      wallNormal.set(0, 0, -1);
    } else if (pos.z < -bound) {
      pos.z = -bound;
      hitWall = true;
      wallNormal.set(0, 0, 1);
    }

    for (const b of this.boxes) {
      if (pos.y + height <= b.minY + 0.05 || pos.y + 0.35 >= b.maxY) continue;

      const closestX = THREE.MathUtils.clamp(pos.x, b.minX, b.maxX);
      const closestZ = THREE.MathUtils.clamp(pos.z, b.minZ, b.maxZ);
      const dx = pos.x - closestX;
      const dz = pos.z - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < radius * radius) {
        hitWall = true;
        hitBox = b;
        if (distSq > 1e-6) {
          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const nz = dz / dist;
          const push = radius - dist;
          pos.x += nx * push;
          pos.z += nz * push;
          wallNormal.set(nx, 0, nz);
        } else {
          // Inside box center — push out nearest face
          const dLeft = pos.x - b.minX;
          const dRight = b.maxX - pos.x;
          const dBack = pos.z - b.minZ;
          const dFront = b.maxZ - pos.z;
          const m = Math.min(dLeft, dRight, dBack, dFront);
          if (m === dLeft) {
            pos.x = b.minX - radius;
            wallNormal.set(-1, 0, 0);
          } else if (m === dRight) {
            pos.x = b.maxX + radius;
            wallNormal.set(1, 0, 0);
          } else if (m === dBack) {
            pos.z = b.minZ - radius;
            wallNormal.set(0, 0, -1);
          } else {
            pos.z = b.maxZ + radius;
            wallNormal.set(0, 0, 1);
          }
        }
      }
    }

    return { hitWall, wallNormal, hitBox };
  }

  public raycastSegment(start: THREE.Vector3, end: THREE.Vector3): ArenaHit | null {
    const dir = new THREE.Vector3().subVectors(end, start);
    const segLen = dir.length();
    if (segLen < 1e-6) return null;
    dir.divideScalar(segLen);

    let bestT = segLen;
    let bestHit: ArenaHit | null = null;

    // 1. Floor y = 0
    if (dir.y < -1e-6 && start.y >= 0) {
      const t = -start.y / dir.y;
      if (t >= 0 && t <= bestT) {
        const px = start.x + dir.x * t;
        const pz = start.z + dir.z * t;
        if (Math.abs(px) <= this.halfSize + 0.1 && Math.abs(pz) <= this.halfSize + 0.1) {
          bestT = t;
          bestHit = {
            point: new THREE.Vector3(px, 0, pz),
            normal: new THREE.Vector3(0, 1, 0),
            distance: t,
            isWall: false,
          };
        }
      }
    }

    // 2. Perimeter walls
    const checkPlane = (axis: 'x' | 'z', val: number, normal: THREE.Vector3) => {
      const d = dir[axis];
      if (Math.abs(d) < 1e-6) return;
      const t = (val - start[axis]) / d;
      if (t >= 0 && t <= bestT) {
        const py = start.y + dir.y * t;
        if (py >= 0 && py <= 5.2) {
          bestT = t;
          bestHit = {
            point: new THREE.Vector3(start.x + dir.x * t, py, start.z + dir.z * t),
            normal: normal.clone(),
            distance: t,
            isWall: true,
          };
        }
      }
    };
    checkPlane('x', this.halfSize, new THREE.Vector3(-1, 0, 0));
    checkPlane('x', -this.halfSize, new THREE.Vector3(1, 0, 0));
    checkPlane('z', this.halfSize, new THREE.Vector3(0, 0, -1));
    checkPlane('z', -this.halfSize, new THREE.Vector3(0, 0, 1));

    // 3. Boxes (slab intersection)
    for (const b of this.boxes) {
      let tmin = 0;
      let tmax = bestT;
      let hitNx = 0, hitNy = 0, hitNz = 0;

      const slabs: Array<[number, number, number, number, number, number, number]> = [
        [start.x, dir.x, b.minX, b.maxX, -1, 0, 0],
        [start.y, dir.y, b.minY, b.maxY, 0, -1, 0],
        [start.z, dir.z, b.minZ, b.maxZ, 0, 0, -1],
      ];

      let missed = false;
      for (const [o, d, bmin, bmax, nx, ny, nz] of slabs) {
        if (Math.abs(d) < 1e-6) {
          if (o < bmin || o > bmax) {
            missed = true;
            break;
          }
        } else {
          const inv = 1 / d;
          let t1 = (bmin - o) * inv;
          let t2 = (bmax - o) * inv;
          let s = 1;
          if (t1 > t2) {
            const tmp = t1;
            t1 = t2;
            t2 = tmp;
            s = -1;
          }
          if (t1 > tmin) {
            tmin = t1;
            hitNx = nx * s;
            hitNy = ny * s;
            hitNz = nz * s;
          }
          if (t2 < tmax) tmax = t2;
          if (tmin > tmax) {
            missed = true;
            break;
          }
        }
      }

      if (!missed && tmin > 0 && tmin <= bestT) {
        bestT = tmin;
        bestHit = {
          point: new THREE.Vector3(start.x + dir.x * tmin, start.y + dir.y * tmin, start.z + dir.z * tmin),
          normal: new THREE.Vector3(hitNx, hitNy, hitNz),
          distance: tmin,
          isWall: Math.abs(hitNy) < 0.5,
        };
      }
    }

    // 4. Ramps (simple stepped check along segment for accurate slope hits)
    if (this.ramps.length > 0) {
      const steps = Math.max(2, Math.ceil(segLen * 4));
      for (let i = 1; i <= steps; i++) {
        const t = (i / steps) * bestT;
        const px = start.x + dir.x * t;
        const py = start.y + dir.y * t;
        const pz = start.z + dir.z * t;
        for (const r of this.ramps) {
          if (px >= r.minX && px <= r.maxX && pz >= r.minZ && pz <= r.maxZ) {
            let rt = 0;
            if (r.slopeDir === '-z') rt = (r.maxZ - pz) / (r.maxZ - r.minZ);
            else if (r.slopeDir === '+z') rt = (pz - r.minZ) / (r.maxZ - r.minZ);
            else if (r.slopeDir === '+x') rt = (px - r.minX) / (r.maxX - r.minX);
            else rt = (r.maxX - px) / (r.maxX - r.minX);
            const ry = r.baseY + (r.topY - r.baseY) * THREE.MathUtils.clamp(rt, 0, 1);
            if (py <= ry && start.y >= ry - 0.5) {
              bestT = t;
              bestHit = {
                point: new THREE.Vector3(px, Math.max(0, ry), pz),
                normal: new THREE.Vector3(0, 1, 0),
                distance: t,
                isWall: false,
              };
              i = steps + 1;
              break;
            }
          }
        }
      }
    }

    return bestHit;
  }

  public computeTurfScores(): TurfScoreResult {
    const grid = this.floorSurface.grid;
    const mask = this.floorScoreMask;
    let orangeCount = 0;
    let blueCount = 0;
    let totalCount = 0;

    for (let i = 0; i < grid.length; i++) {
      if (mask[i] === 0) continue;
      totalCount++;
      if (grid[i] === 1) orangeCount++;
      else if (grid[i] === 2) blueCount++;
    }

    // Also include paintable box tops (visible from overhead!)
    for (const entry of this.boxSurfaces.values()) {
      const tg = entry.faces.py.grid;
      for (let i = 0; i < tg.length; i++) {
        totalCount++;
        if (tg[i] === 1) orangeCount++;
        else if (tg[i] === 2) blueCount++;
      }
    }

    const denom = Math.max(1, totalCount);
    const orangePct = (orangeCount / denom) * 100;
    const bluePct = (blueCount / denom) * 100;
    const neutralPct = Math.max(0, 100 - orangePct - bluePct);
    return { orangePct, bluePct, neutralPct, orangeCount, blueCount, totalCount };
  }

  public getSpawnPosition(team: TeamId, slotIndex: number): THREE.Vector3 {
    const base = team === 1 ? ARENA_CONFIG.orangeSpawn : ARENA_CONFIG.blueSpawn;
    const offsets = [
      { x: 0, z: 0 },
      { x: -2.2, z: team === 1 ? 1.0 : -1.0 },
      { x: 2.2, z: team === 1 ? 1.0 : -1.0 },
      { x: 0, z: team === 1 ? 2.2 : -2.2 },
    ];
    const off = offsets[slotIndex % offsets.length];
    const sx = base.x + off.x;
    const sz = base.z + off.z;
    let deckY = 0;
    for (const b of this.boxes) {
      if (sx >= b.minX && sx <= b.maxX && sz >= b.minZ && sz <= b.maxZ) {
        deckY = Math.max(deckY, b.maxY);
      }
    }
    return new THREE.Vector3(sx, deckY + 0.35, sz);
  }

  public findNearestUnpaintedOrEnemyPoint(
    fromX: number,
    fromZ: number,
    myTeam: TeamId
  ): { x: number; z: number } {
    const g = this.floorSurface.gridW;
    const grid = this.floorSurface.grid;
    const mask = this.floorScoreMask;

    let bestScore = Infinity;
    let bestX = (Math.random() - 0.5) * 32;
    let bestZ = (Math.random() - 0.5) * 32;

    // Sample random candidate cells biased slightly closer & toward enemy/neutral turf
    for (let i = 0; i < 64; i++) {
      const gx = Math.floor(Math.random() * g);
      const gy = Math.floor(Math.random() * g);
      const idx = gy * g + gx;
      if (mask[idx] === 0) continue;
      const cell = grid[idx];
      if (cell === myTeam) continue;

      const wx = ((gx + 0.5) / g) * this.arenaSize - this.halfSize;
      const wz = ((gy + 0.5) / g) * this.arenaSize - this.halfSize;
      const dist = Math.hypot(wx - fromX, wz - fromZ);
      // Slight preference for enemy ink & nearer targets
      const priority = dist + (cell === 0 ? 3 : 0);
      if (priority < bestScore && dist > 2.5) {
        bestScore = priority;
        bestX = wx;
        bestZ = wz;
      }
    }

    return { x: bestX, z: bestZ };
  }

  public findNearestFriendlyInkPoint(
    fromX: number,
    fromZ: number,
    myTeam: TeamId
  ): { x: number; z: number } | null {
    const g = this.floorSurface.gridW;
    const grid = this.floorSurface.grid;
    const fgx = THREE.MathUtils.clamp(Math.floor(((fromX + this.halfSize) / this.arenaSize) * g), 0, g - 1);
    const fgy = THREE.MathUtils.clamp(Math.floor(((fromZ + this.halfSize) / this.arenaSize) * g), 0, g - 1);

    // Expanding ring search up to 28 cells (7m)
    for (let r = 1; r <= 28; r += 2) {
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const gx = fgx + Math.round(Math.cos(a) * r);
        const gy = fgy + Math.round(Math.sin(a) * r);
        if (gx < 0 || gx >= g || gy < 0 || gy >= g) continue;
        if (grid[gy * g + gx] === myTeam) {
          return {
            x: ((gx + 0.5) / g) * this.arenaSize - this.halfSize,
            z: ((gy + 0.5) / g) * this.arenaSize - this.halfSize,
          };
        }
      }
    }
    return null;
  }

  public flushDirtyTextures(forceAll = false): void {
    this.flushFrame++;
    const flushMaps = forceAll || (this.flushFrame & 3) === 0;
    for (const s of this.allSurfaces) {
      if (s.dirty) {
        s.texture.needsUpdate = true;
        s.dirty = false;
      }
      if (flushMaps && s.mapsDirty) {
        s.bumpTexture.needsUpdate = true;
        s.roughTexture.needsUpdate = true;
        s.mapsDirty = false;
      }
    }
  }

  public resetInk(): void {
    this.floorSurface.grid.fill(0);
    this.drawFloorBase();

    for (const entry of this.boxSurfaces.values()) {
      for (const faceName of ['px', 'nx', 'pz', 'nz', 'py'] as FaceName[]) {
        const surf = entry.faces[faceName];
        surf.grid.fill(0);
        this.drawBoxFaceBase(surf, faceName === 'py');
      }
    }

    this.stampInitialSpawnInk();
    this.flushDirtyTextures(true);
  }
}
