import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { soundEngine } from './audio';
import {
  buildHoleDiorama,
  createGolfBallRig,
  ParticlePool,
  type BuiltHoleScene,
} from './dioramaBuilder';
import { HOLES } from './holes';
import {
  applyPutt,
  BALL_RADIUS,
  computeAimPreview,
  createBallAtTee,
  CUP_DEPTH,
  CUP_RADIUS,
  evaluateBumper,
  findSurfaceAt,
  generateRandomWind,
  stepBallPhysics,
} from './physics';
import { createProceduralTextureSet, type ProceduralTextureSet } from './textures';
import type { BallState, GamePhase, HoleDef, HolePlayPhase, WindState } from './types';

export type CameraMode = 'follow' | 'overview' | 'cup';

export interface EngineHudState {
  holeIndex: number;
  strokes: number;
  holePhase: HolePlayPhase;
  aimPower: number; // 0..1
  isAimingDrag: boolean;
  cameraMode: CameraMode;
  hazardNotice: string | null;
  windMph: number;
  windStrength: number;
  windHudAngleDeg: number;
}

export interface EngineCallbacks {
  onHudUpdate: (state: EngineHudState) => void;
  onHoleCompleted: (holeIndex: number, strokes: number) => void;
}

const _raycaster = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
const _plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _hitPt = new THREE.Vector3();
const _camTargetDesired = new THREE.Vector3();
const _camPosDesired = new THREE.Vector3();
const _camLookCurrent = new THREE.Vector3();
const _camPosCurrent = new THREE.Vector3();
const _shakeOffset = new THREE.Vector3();
const _shakeLookOffset = new THREE.Vector3();

const AIM_DOT_COUNT = 18;
const ACE_CONFETTI_PALETTE = [0xf7c948, 0x3ee089, 0xff6b57, 0x52d1ff, 0xffffff];
const BIRDIE_CONFETTI_PALETTE = [0x6be89c, 0xf7d060, 0xffffff, 0x7ec8ff];
const BUMPER_SPARK_PALETTE = [0xffcf56, 0xffe8a3, 0xff7b47];
const WALL_SPARK_PALETTE = [0xf2e3c6, 0xd4a448];

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class MiniGolfEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: EngineCallbacks;
  private readonly isSoftwareGl: boolean;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly textures: ProceduralTextureSet;
  private readonly particles: ParticlePool;
  private readonly ballRig: ReturnType<typeof createGolfBallRig>;
  private readonly workbenchMesh: THREE.Mesh;
  private readonly envTexture: THREE.Texture;

  // Aim visuals
  private readonly aimGroup: THREE.Group;
  private readonly aimDots: THREE.Mesh[] = [];
  private readonly powerRing: THREE.Mesh;
  private readonly aimArrow: THREE.Mesh;
  private readonly aimDisposables: Array<{ dispose: () => void }> = [];

  // Simulation state
  private holeIndex = 0;
  private hole: HoleDef = HOLES[0];
  private builtHole: BuiltHoleScene | null = null;
  private ball: BallState = createBallAtTee(HOLES[0]);
  private gamePhase: GamePhase = 'title';
  private holePhase: HolePlayPhase = 'aiming';
  private strokes = 0;
  private simTime = 0;
  private hitstopTimer = 0;
  private trauma = 0;
  private shakePhase = 0;
  private hazardBannerTimer = 0;
  private hazardNotice: string | null = null;
  private flagLift = 0;
  private wind: WindState = generateRandomWind();

  // Camera state
  private cameraMode: CameraMode = 'follow';
  private camYaw = 0;
  private camPitch = 0.62;
  private camDist = 6.8;
  private titleOrbitAngle = 0.45;
  private cameraInitialized = false;

  // Input state
  private readonly keysPressed = new Set<string>();
  private isDraggingAim = false;
  private isDraggingOrbit = false;
  private dragStartWorld = new THREE.Vector3();
  private lastPointerX = 0;
  private lastPointerY = 0;
  private aimDirX = 0;
  private aimDirZ = -1;
  private aimPower = 0.45;
  private preDragDirX = 0;
  private preDragDirZ = -1;
  private preDragPower = 0.45;
  private pointerAimActive = false;

  // Lifecycle
  private frameId = 0;
  private disposed = false;
  private lastTimeMs = 0;
  private resizeObserver: ResizeObserver;
  private lastHudPushTime = 0;

  constructor(container: HTMLElement, callbacks: EngineCallbacks, initialHoleIndex = 0) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xd7d1c3);
    this.scene.fog = new THREE.Fog(0xd7d1c3, 18, 44);

    // Procedural Studio RoomEnvironment for crisp PBR metallic brass & ball reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envTexture = pmrem.fromScene(roomEnv, 0.04).texture;
    this.scene.environment = this.envTexture;
    roomEnv.dispose();
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 85);

    // Warm/cool 3-point sunlit tabletop studio lighting
    const hemi = new THREE.HemisphereLight(0xbbe0f5, 0x5c4738, 0.72);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff0d4, 2.05);
    keyLight.position.set(8.5, 14.5, 7.5);
    keyLight.castShadow = !this.isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 36;
    const d = 10;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x8ec5eb, 0.55);
    rimLight.position.set(-9, 7, -9);
    this.scene.add(rimLight);

    // Sunlit atelier workbench floor beneath plinth (avoids floating-in-void)
    const benchGeo = new THREE.CylinderGeometry(28, 28, 0.2, 48);
    const benchMat = new THREE.MeshStandardMaterial({
      color: 0xc4bca9,
      roughness: 0.9,
      metalness: 0.02,
    });
    this.workbenchMesh = new THREE.Mesh(benchGeo, benchMat);
    this.workbenchMesh.position.y = -0.74;
    this.workbenchMesh.receiveShadow = true;
    this.scene.add(this.workbenchMesh);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextureSet(maxAniso);
    this.ballRig = createGolfBallRig(this.textures, !this.isSoftwareGl);
    this.scene.add(this.ballRig.ballMesh, this.ballRig.contactShadow);

    this.particles = new ParticlePool(180);
    this.scene.add(this.particles.mesh);

    // Build aim visuals
    this.aimGroup = new THREE.Group();
    const dotGeo = new THREE.SphereGeometry(0.042, 10, 8);
    const dotMat = new THREE.MeshBasicMaterial({ color: 0xfff8e6 });
    this.aimDisposables.push(dotGeo, dotMat);
    for (let i = 0; i < AIM_DOT_COUNT; i++) {
      const m = new THREE.Mesh(dotGeo, dotMat);
      m.visible = false;
      this.aimDots.push(m);
      this.aimGroup.add(m);
    }

    const ringGeo = new THREE.RingGeometry(0.21, 0.27, 28);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xf7d060,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    this.powerRing = new THREE.Mesh(ringGeo, ringMat);
    this.powerRing.rotation.x = -Math.PI / 2;
    this.aimDisposables.push(ringGeo, ringMat);

    const arrowGeo = new THREE.ConeGeometry(0.095, 0.26, 10);
    arrowGeo.rotateX(Math.PI / 2);
    const arrowMat = new THREE.MeshBasicMaterial({ color: 0xf7d060 });
    this.aimArrow = new THREE.Mesh(arrowGeo, arrowMat);
    this.aimDisposables.push(arrowGeo, arrowMat);

    this.aimGroup.add(this.powerRing, this.aimArrow);
    this.scene.add(this.aimGroup);

    this.loadHole(initialHoleIndex, true);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    this.lastTimeMs = performance.now();
    this.updateBumpersAndProps(0);
    this.syncBallMesh();
    this.updateAimVisuals();
    this.updateCamera(0.016);
    this.renderer.render(this.scene, this.camera);
    this.scheduleNextFrame();
  }

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    dom.addEventListener('wheel', this.onWheel, { passive: false });
    dom.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.clearHeldInputs);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  private unbindEvents(): void {
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    dom.removeEventListener('wheel', this.onWheel);
    dom.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.clearHeldInputs);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
  }

  private onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  private onVisibilityChange = () => {
    if (document.hidden) this.clearHeldInputs();
  };

  clearHeldInputs = (): void => {
    this.keysPressed.clear();
    this.isDraggingAim = false;
    this.isDraggingOrbit = false;
  };

  setGamePhase(phase: GamePhase): void {
    const prevPhase = this.gamePhase;
    this.gamePhase = phase;
    this.clearHeldInputs();
    if (phase === 'playing') {
      if (prevPhase === 'title') {
        this.pointAimTowardCup();
      }
      this.pushHudState(true);
    }
  }

  loadHole(index: number, resetCamera = true): void {
    const clamped = Math.max(0, Math.min(HOLES.length - 1, index));
    this.holeIndex = clamped;
    this.hole = HOLES[clamped];

    if (this.builtHole) {
      this.scene.remove(this.builtHole.root);
      for (const d of this.builtHole.disposables) d.dispose();
    }

    this.builtHole = buildHoleDiorama(
      this.hole,
      this.textures,
      this.renderer.capabilities.getMaxAnisotropy(),
      !this.isSoftwareGl
    );
    this.scene.add(this.builtHole.root);

    // Tint sky/fog subtly per hole theme
    const skyColor = this.hole.theme.skyBottom;
    (this.scene.background as THREE.Color).setHex(skyColor);
    if (this.scene.fog) {
      this.scene.fog.color.setHex(skyColor);
    }

    this.ball = createBallAtTee(this.hole);
    this.strokes = 0;
    this.holePhase = 'aiming';
    this.hazardNotice = null;
    this.hazardBannerTimer = 0;
    this.trauma = 0;
    this.flagLift = 0;
    this.particles.clear();
    this.pointAimTowardCup();

    if (resetCamera) {
      this.wind = generateRandomWind();
      this.camYaw = this.hole.defaultCamYaw;
      this.camPitch = 0.62;
      this.camDist = 7.0;
      this.cameraMode = 'follow';
      if (!this.cameraInitialized) {
        this.cameraInitialized = true;
        _camLookCurrent.set(this.ball.x, this.ball.y + 0.2, this.ball.z);
        _camPosCurrent.set(
          this.ball.x + Math.sin(this.camYaw) * 7,
          this.ball.y + 5.5,
          this.ball.z + Math.cos(this.camYaw) * 7
        );
      }
    }

    this.syncBallMesh();
    this.pushHudState(true);
  }

  resetCurrentHole(): void {
    this.loadHole(this.holeIndex, false);
  }

  cycleCameraMode(): CameraMode {
    const order: CameraMode[] = ['follow', 'overview', 'cup'];
    const next = order[(order.indexOf(this.cameraMode) + 1) % order.length];
    this.cameraMode = next;
    this.pushHudState(true);
    return next;
  }

  private pointAimTowardCup(): void {
    const dx = this.hole.cup.x - this.ball.x;
    const dz = this.hole.cup.z - this.ball.z;
    const len = Math.hypot(dx, dz);
    if (len > 1e-4) {
      this.aimDirX = dx / len;
      this.aimDirZ = dz / len;
    } else {
      this.aimDirX = 0;
      this.aimDirZ = -1;
    }
    this.aimPower = 0.48;
    this.pointerAimActive = false;
  }

  private screenToBallPlane(clientX: number, clientY: number, out: THREE.Vector3): boolean {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    _ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    _raycaster.setFromCamera(_ndc, this.camera);
    _plane.constant = -this.ball.y;
    if (_raycaster.ray.intersectPlane(_plane, out) !== null) {
      return true;
    }
    // Fallback when cursor drags above horizon: project forward along ray direction onto ball Y
    const dir = _raycaster.ray.direction;
    const horizLen = Math.hypot(dir.x, dir.z);
    if (horizLen > 1e-4) {
      out.set(
        this.camera.position.x + (dir.x / horizLen) * 14,
        this.ball.y,
        this.camera.position.z + (dir.z / horizLen) * 14
      );
      return true;
    }
    return false;
  }

  private onPointerDown = (e: PointerEvent) => {
    if (this.gamePhase !== 'playing') return;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    // Right click or Shift+click or middle click -> orbit camera
    if (e.button === 2 || e.button === 1 || e.shiftKey) {
      if (this.isDraggingAim) {
        this.isDraggingAim = false;
        this.aimDirX = this.preDragDirX;
        this.aimDirZ = this.preDragDirZ;
        this.aimPower = this.preDragPower;
        this.pointerAimActive = false;
        this.pushHudState(true);
      }
      this.isDraggingOrbit = true;
      return;
    }

    if (e.button === 0 && this.holePhase === 'aiming') {
      if (this.screenToBallPlane(e.clientX, e.clientY, this.dragStartWorld)) {
        this.preDragDirX = this.aimDirX;
        this.preDragDirZ = this.aimDirZ;
        this.preDragPower = this.aimPower;
        this.isDraggingAim = true;
        this.pointerAimActive = true;
        this.aimPower = 0.08;
        this.pushHudState(true);
      }
    } else if (e.button === 0) {
      // Allow left-drag camera orbit while ball is rolling
      this.isDraggingOrbit = true;
    }
  };

  private onPointerMove = (e: PointerEvent) => {
    if (this.gamePhase !== 'playing') return;
    const dxScreen = e.clientX - this.lastPointerX;
    const dyScreen = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    if (this.isDraggingOrbit) {
      this.camYaw -= dxScreen * 0.0075;
      this.camPitch = THREE.MathUtils.clamp(this.camPitch + dyScreen * 0.0055, 0.28, 1.25);
      this.pushHudState(false);
      return;
    }

    if (this.isDraggingAim && this.holePhase === 'aiming') {
      if (this.screenToBallPlane(e.clientX, e.clientY, _hitPt)) {
        // Slingshot pull-back: pulling away from hole aims forward toward hole
        const pullX = this.dragStartWorld.x - _hitPt.x;
        const pullZ = this.dragStartWorld.z - _hitPt.z;
        const dist = Math.hypot(pullX, pullZ);
        if (dist > 0.14) {
          this.aimDirX = pullX / dist;
          this.aimDirZ = pullZ / dist;
          this.aimPower = THREE.MathUtils.clamp((dist - 0.1) / 3.1, 0.04, 1);
        } else {
          this.aimPower = 0;
        }
        this.pushHudState(false);
      }
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    this.isDraggingOrbit = false;

    if (this.isDraggingAim && (e.button === 0 || e.type === 'pointercancel')) {
      this.isDraggingAim = false;
      if (
        e.type !== 'pointercancel' &&
        this.gamePhase === 'playing' &&
        this.holePhase === 'aiming' &&
        this.aimPower >= 0.06
      ) {
        this.executePutt();
      } else {
        this.aimDirX = this.preDragDirX;
        this.aimDirZ = this.preDragDirZ;
        this.aimPower = this.preDragPower;
        this.pointerAimActive = false;
        this.pushHudState(true);
      }
    }
  };

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    this.camDist = THREE.MathUtils.clamp(this.camDist + e.deltaY * 0.005, 4.0, 15.0);
  };

  private onKeyDown = (e: KeyboardEvent) => {
    if (this.gamePhase !== 'playing') return;
    this.keysPressed.add(e.code);

    if ((e.code === 'Space' || e.code === 'Enter') && this.holePhase === 'aiming') {
      e.preventDefault();
      if (this.aimPower >= 0.05) {
        this.executePutt();
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keysPressed.delete(e.code);
  };

  executePutt(): void {
    if (this.holePhase !== 'aiming') return;
    const pwr = THREE.MathUtils.clamp(this.aimPower, 0.06, 1);
    applyPutt(this.ball, this.aimDirX, this.aimDirZ, pwr);
    this.strokes += 1;
    this.holePhase = 'rolling';
    this.pointerAimActive = false;
    soundEngine.playPutt(pwr);
    this.pushHudState(true);
  }

  private handleResize(): void {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private syncBallMesh(): void {
    this.ballRig.ballMesh.position.set(this.ball.x, this.ball.y, this.ball.z);
    this.ballRig.ballMesh.rotation.set(this.ball.spinX, 0, this.ball.spinZ);
    this.ballRig.ballMesh.scale.setScalar(1);

    const inCupShaft =
      Math.hypot(this.ball.x - this.hole.cup.x, this.ball.z - this.hole.cup.z) < CUP_RADIUS &&
      this.ball.y <= this.hole.cup.y + BALL_RADIUS + 0.06;
    const surf = inCupShaft
      ? null
      : findSurfaceAt(this.hole, this.ball.x, this.ball.z, this.ball.y - BALL_RADIUS);
    const groundY = inCupShaft
      ? this.hole.cup.y - CUP_DEPTH
      : surf
        ? surf.y
        : this.ball.y - BALL_RADIUS;
    const heightAbove = Math.max(0, this.ball.y - BALL_RADIUS - groundY);
    this.ballRig.contactShadow.position.set(this.ball.x, groundY + 0.012, this.ball.z);
    this.ballRig.contactShadow.visible = heightAbove < 0.9;
    const shadowMat = this.ballRig.contactShadow.material as THREE.MeshBasicMaterial;
    shadowMat.opacity = Math.max(0.1, 0.55 - heightAbove * 0.5);
  }

  private updateAimVisuals(): void {
    const showAim =
      this.gamePhase === 'playing' &&
      this.holePhase === 'aiming' &&
      this.aimPower >= 0.04;

    this.aimGroup.visible = showAim;
    if (!showAim) return;

    const surf = findSurfaceAt(this.hole, this.ball.x, this.ball.z, this.ball.y - BALL_RADIUS);
    const baseY = (surf ? surf.y : this.ball.y - BALL_RADIUS) + 0.025;

    // Color shifts emerald -> warm gold -> coral red as power ramps up
    const ringMat = this.powerRing.material as THREE.MeshBasicMaterial;
    const arrowMat = this.aimArrow.material as THREE.MeshBasicMaterial;
    if (this.aimPower < 0.45) {
      ringMat.color.setHex(0x52e093);
      arrowMat.color.setHex(0x52e093);
    } else if (this.aimPower < 0.78) {
      ringMat.color.setHex(0xf7c948);
      arrowMat.color.setHex(0xf7c948);
    } else {
      ringMat.color.setHex(0xff6b57);
      arrowMat.color.setHex(0xff6b57);
    }

    this.powerRing.position.set(this.ball.x, baseY, this.ball.z);
    const ringScale = 0.85 + this.aimPower * 0.75;
    this.powerRing.scale.setScalar(ringScale);

    const arrowDist = 0.34 + this.aimPower * 0.35;
    this.aimArrow.position.set(
      this.ball.x + this.aimDirX * arrowDist,
      baseY + 0.05,
      this.ball.z + this.aimDirZ * arrowDist
    );
    this.aimArrow.rotation.y = Math.atan2(this.aimDirX, this.aimDirZ);

    const preview = computeAimPreview(
      this.hole,
      this.ball,
      this.aimDirX,
      this.aimDirZ,
      this.aimPower,
      this.simTime
    );

    const pts = preview.points;
    for (let i = 0; i < AIM_DOT_COUNT; i++) {
      const dot = this.aimDots[i];
      const ptIdx = Math.min(pts.length - 1, i + 1);
      if (pts.length > 1 && i + 1 < pts.length) {
        dot.visible = true;
        dot.position.set(pts[ptIdx].x, pts[ptIdx].y - BALL_RADIUS + 0.06, pts[ptIdx].z);
        const s = 1 - (i / AIM_DOT_COUNT) * 0.55;
        dot.scale.setScalar(s);
      } else {
        dot.visible = false;
      }
    }
  }

  private updateBumpersAndProps(dt: number): void {
    if (!this.builtHole) return;

    for (const bv of this.builtHole.bumpers) {
      const pose = evaluateBumper(bv.def, this.simTime);
      bv.group.position.set(pose.cx, pose.y, pose.cz);
      bv.group.rotation.y = pose.angle;

      if (bv.flashTimer > 0) {
        bv.flashTimer = Math.max(0, bv.flashTimer - dt);
        bv.flashMaterial.emissive.setHex(0xfff1c2);
        bv.flashMaterial.emissiveIntensity = (bv.flashTimer / 0.1) * 1.4;
      } else {
        bv.flashMaterial.emissiveIntensity = 0;
      }
    }

    for (const hub of this.builtHole.windmillHubs) {
      hub.rotation.z += dt * 1.1;
    }

    // Lift flagstick smoothly when ball approaches cup & flutter pennant in the wind direction
    const distCup = Math.hypot(this.ball.x - this.hole.cup.x, this.ball.z - this.hole.cup.z);
    const targetLift = distCup < 1.25 || this.holePhase === 'sinking' || this.holePhase === 'holed' ? 1 : 0;
    this.flagLift = THREE.MathUtils.damp(this.flagLift, targetLift, 7.5, dt);
    this.builtHole.flagGroup.position.y = this.hole.cup.y + this.flagLift * 1.15;
    const windFlagAngle = Math.atan2(-this.wind.dirZ, this.wind.dirX);
    const flutterSpeed = 2.6 + this.wind.strength * 4.5;
    const flutterAmp = 0.08 + this.wind.strength * 0.14;
    this.builtHole.flagCloth.rotation.y =
      windFlagAngle + Math.sin(this.simTime * flutterSpeed) * flutterAmp;
  }

  private updateCamera(dt: number): void {
    if (this.gamePhase === 'title') {
      this.titleOrbitAngle += dt * 0.22;
      const radius = 10.5;
      _camPosDesired.set(
        Math.sin(this.titleOrbitAngle) * radius,
        6.2 + Math.sin(this.titleOrbitAngle * 0.6) * 0.5,
        Math.cos(this.titleOrbitAngle) * radius
      );
      _camTargetDesired.set(-0.6, 0.35, -0.3);
      _camPosCurrent.lerp(_camPosDesired, 1 - Math.exp(-3.5 * dt));
      _camLookCurrent.lerp(_camTargetDesired, 1 - Math.exp(-3.5 * dt));
      this.camera.position.copy(_camPosCurrent);
      this.camera.lookAt(_camLookCurrent);
      return;
    }

    // Keyboard camera orbit
    let orbited = false;
    if (this.keysPressed.has('KeyQ')) {
      this.camYaw += 1.8 * dt;
      orbited = true;
    }
    if (this.keysPressed.has('KeyE')) {
      this.camYaw -= 1.8 * dt;
      orbited = true;
    }
    if (orbited) {
      this.pushHudState(false);
    }

    if (this.cameraMode === 'overview') {
      _camTargetDesired.set(0, 0.3, -0.3);
      _camPosDesired.set(
        Math.sin(this.camYaw) * 10.2,
        10.8,
        Math.cos(this.camYaw) * 10.2
      );
    } else if (this.cameraMode === 'cup') {
      _camTargetDesired.set(this.hole.cup.x, this.hole.cup.y + 0.15, this.hole.cup.z);
      _camPosDesired.set(
        this.hole.cup.x + Math.sin(this.camYaw) * 4.4,
        this.hole.cup.y + 3.4,
        this.hole.cup.z + Math.cos(this.camYaw) * 4.4
      );
    } else {
      const targetX = this.ball.x * 0.85 + this.hole.cup.x * 0.15;
      const targetZ = this.ball.z * 0.85 + this.hole.cup.z * 0.15;
      _camTargetDesired.set(targetX, this.ball.y + 0.2, targetZ);

      const horiz = Math.cos(this.camPitch) * this.camDist;
      const vert = Math.sin(this.camPitch) * this.camDist;
      _camPosDesired.set(
        this.ball.x + Math.sin(this.camYaw) * horiz,
        this.ball.y + vert,
        this.ball.z + Math.cos(this.camYaw) * horiz
      );
    }

    const dampFactor = 1 - Math.exp(-7.5 * dt);
    _camPosCurrent.lerp(_camPosDesired, dampFactor);
    _camLookCurrent.lerp(_camTargetDesired, dampFactor);

    // Smooth damped multi-frequency camera shake on bumper impacts & hole drops
    if (this.trauma > 0.001) {
      this.trauma = Math.max(0, this.trauma - dt * 2.6);
      this.shakePhase += dt * 46;
      const amp = this.trauma * this.trauma;
      const sx = Math.sin(this.shakePhase) * 0.095 * amp;
      const sy = Math.cos(this.shakePhase * 1.43) * 0.12 * amp;
      const sz = Math.sin(this.shakePhase * 1.19 + 1.1) * 0.095 * amp;
      _shakeOffset.set(sx, sy, sz);
      _shakeLookOffset.set(sx * 0.45, sy * 0.45, sz * 0.45);
    } else {
      _shakeOffset.set(0, 0, 0);
      _shakeLookOffset.set(0, 0, 0);
    }

    this.camera.position.copy(_camPosCurrent).add(_shakeOffset);
    this.camera.lookAt(_camLookCurrent.x + _shakeLookOffset.x, _camLookCurrent.y + _shakeLookOffset.y, _camLookCurrent.z + _shakeLookOffset.z);
  }

  private handleKeyboardAim(dt: number): void {
    if (this.gamePhase !== 'playing' || this.holePhase !== 'aiming') return;

    let yawDelta = 0;
    if (this.keysPressed.has('ArrowLeft') || this.keysPressed.has('KeyA')) yawDelta += 1.65 * dt;
    if (this.keysPressed.has('ArrowRight') || this.keysPressed.has('KeyD')) yawDelta -= 1.65 * dt;

    if (yawDelta !== 0) {
      const cosA = Math.cos(yawDelta);
      const sinA = Math.sin(yawDelta);
      const nx = this.aimDirX * cosA + this.aimDirZ * sinA;
      const nz = -this.aimDirX * sinA + this.aimDirZ * cosA;
      this.aimDirX = nx;
      this.aimDirZ = nz;
    }

    let powerDelta = 0;
    if (this.keysPressed.has('ArrowUp') || this.keysPressed.has('KeyW')) powerDelta += 0.72 * dt;
    if (this.keysPressed.has('ArrowDown') || this.keysPressed.has('KeyS')) powerDelta -= 0.72 * dt;

    if (powerDelta !== 0) {
      this.aimPower = THREE.MathUtils.clamp(this.aimPower + powerDelta, 0.08, 1);
      this.pushHudState(false);
    }
  }

  private triggerBumperHitVisuals(x: number, y: number, z: number, intensity: number): void {
    if (!this.builtHole) return;
    let closest = this.builtHole.bumpers[0] ?? null;
    let bestDist = Infinity;
    for (const bv of this.builtHole.bumpers) {
      const d = Math.hypot(bv.group.position.x - x, bv.group.position.z - z);
      if (d < bestDist) {
        bestDist = d;
        closest = bv;
      }
    }
    if (closest) closest.flashTimer = 0.1;

    this.particles.emitBurst(x, y + 0.08, z, 14, BUMPER_SPARK_PALETTE, 1.5, 4.2, 3.0, 0.55, 0.85);
    this.hitstopTimer = Math.max(this.hitstopTimer, 0.035);
    this.trauma = Math.min(1, Math.max(this.trauma, 0.36 + intensity * 0.28));
  }

  private triggerCelebrationBurst(isAce: boolean, isUnderPar: boolean): void {
    const cx = this.hole.cup.x;
    const cy = this.hole.cup.y + 0.15;
    const cz = this.hole.cup.z;
    if (isAce) {
      this.particles.emitBurst(cx, cy, cz, 120, ACE_CONFETTI_PALETTE, 1.8, 6.2, 7.8, 2.1, 1.25);
      this.trauma = Math.min(1, Math.max(this.trauma, 0.65));
    } else if (isUnderPar) {
      this.particles.emitBurst(cx, cy, cz, 78, BIRDIE_CONFETTI_PALETTE, 1.5, 4.8, 6.2, 1.7, 1.1);
      this.trauma = Math.min(1, Math.max(this.trauma, 0.50));
    } else {
      this.particles.emitBurst(cx, cy, cz, 48, BIRDIE_CONFETTI_PALETTE, 1.2, 3.8, 5.2, 1.4, 0.95);
      this.trauma = Math.min(1, Math.max(this.trauma, 0.42));
    }
  }

  private computeHudWindAngleDeg(): number {
    const screenX =
      this.wind.dirX * Math.cos(this.camYaw) - this.wind.dirZ * Math.sin(this.camYaw);
    const screenUp =
      this.wind.dirX * -Math.sin(this.camYaw) + this.wind.dirZ * -Math.cos(this.camYaw);
    return Math.round((Math.atan2(screenX, screenUp) * 180) / Math.PI);
  }

  private pushHudState(immediate: boolean): void {
    const now = performance.now();
    if (!immediate && now - this.lastHudPushTime < 100) return;
    this.lastHudPushTime = now;

    this.callbacks.onHudUpdate({
      holeIndex: this.holeIndex,
      strokes: this.strokes,
      holePhase: this.holePhase,
      aimPower: this.aimPower,
      isAimingDrag: this.isDraggingAim,
      cameraMode: this.cameraMode,
      hazardNotice: this.hazardNotice,
      windMph: this.wind.mph,
      windStrength: this.wind.strength,
      windHudAngleDeg: this.computeHudWindAngleDeg(),
    });
  }

  private tick = (): void => {
    if (this.disposed) return;

    const nowMs = performance.now();
    const rawDt = (nowMs - this.lastTimeMs) / 1000;
    this.lastTimeMs = nowMs;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    if (this.hazardBannerTimer > 0) {
      this.hazardBannerTimer -= dt;
      if (this.hazardBannerTimer <= 0) {
        this.hazardNotice = null;
        this.pushHudState(true);
      }
    }

    if (this.gamePhase === 'playing') {
      if (this.hitstopTimer > 0) {
        this.hitstopTimer -= dt;
      } else {
        this.simTime += dt;
        this.handleKeyboardAim(dt);

        if (this.holePhase === 'rolling') {
          const stepRes = stepBallPhysics(this.hole, this.ball, dt, this.simTime, true, this.wind);

          for (const ev of stepRes.events) {
            if (ev.type === 'wall') {
              soundEngine.playWallHit(ev.intensity);
              this.particles.emitBurst(ev.x, ev.y, ev.z, 5, WALL_SPARK_PALETTE, 0.8, 2.2, 1.6, 0.35, 0.6);
            } else if (ev.type === 'bumper') {
              soundEngine.playBumperHit(ev.intensity);
              this.triggerBumperHitVisuals(ev.x, ev.y, ev.z, ev.intensity);
            } else if (ev.type === 'boost') {
              soundEngine.playBoost();
              this.particles.emitBurst(ev.x, ev.y, ev.z, 6, [0x38d9c0, 0xffffff], 0.8, 2.4, 1.8, 0.4, 0.65);
            } else if (ev.type === 'lipout') {
              soundEngine.playWallHit(0.6);
            } else if (ev.type === 'hazard') {
              soundEngine.playHazardSplash();
              this.particles.emitBurst(ev.x, ev.y + 0.1, ev.z, 22, [0x58d2e8, 0xffffff], 1.2, 3.6, 4.2, 0.8, 0.9);
            }
          }

          if (stepRes.hazardReset) {
            this.strokes += 1;
            this.hazardNotice = 'Water Hazard · +1 Penalty Stroke';
            this.hazardBannerTimer = 2.1;
            this.holePhase = 'aiming';
            this.pointAimTowardCup();
            this.pushHudState(true);
          } else if (stepRes.holed) {
            this.holePhase = 'sinking';
            this.ball.sinkProgress = 0;
            const isAce = this.strokes === 1;
            const isUnderPar = this.strokes < this.hole.par;
            soundEngine.playCupDrop(isAce, isUnderPar);
            this.triggerCelebrationBurst(isAce, isUnderPar);
            this.pushHudState(true);
          } else if (!stepRes.stillMoving) {
            this.holePhase = 'aiming';
            this.pointAimTowardCup();
            this.pushHudState(true);
          }
        } else if (this.holePhase === 'sinking') {
          this.ball.sinkProgress = Math.min(1, this.ball.sinkProgress + dt * 2.8);
          if (this.ball.sinkProgress >= 1) {
            this.holePhase = 'holed';
            this.pushHudState(true);
            this.callbacks.onHoleCompleted(this.holeIndex, this.strokes);
          }
        }
      }
    } else if (this.gamePhase === 'title') {
      this.simTime += dt;
    }

    this.updateBumpersAndProps(dt);
    this.syncBallMesh();
    this.updateAimVisuals();
    this.particles.update(dt);
    this.updateCamera(dt);

    this.renderer.render(this.scene, this.camera);
    this.scheduleNextFrame();
  };

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = typeof gl.fenceSync === 'function'
      ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
      : null;
    if (!sync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    this.unbindEvents();

    if (this.builtHole) {
      for (const d of this.builtHole.disposables) d.dispose();
    }
    for (const d of this.aimDisposables) d.dispose();
    this.ballRig.dispose();
    this.particles.dispose();
    this.textures.dispose();
    this.workbenchMesh.geometry.dispose();
    (this.workbenchMesh.material as THREE.Material).dispose();
    this.envTexture.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
