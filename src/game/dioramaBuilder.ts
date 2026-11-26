import * as THREE from 'three';
import { BALL_RADIUS, CUP_DEPTH, CUP_RADIUS, evaluateBumper } from './physics';
import { getTurfTexture, type ProceduralTextureSet } from './textures';
import type { BumperDef, DioramaProp, HoleDef, SurfaceRect, WallBox } from './types';

export interface BumperVisual {
  def: BumperDef;
  group: THREE.Group;
  flashMaterial: THREE.MeshStandardMaterial;
  flashTimer: number;
}

export interface BuiltHoleScene {
  root: THREE.Group;
  bumpers: BumperVisual[];
  windmillHubs: THREE.Object3D[];
  flagGroup: THREE.Group;
  flagCloth: THREE.Mesh;
  disposables: Array<{ dispose: () => void }>;
}

const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scale = new THREE.Vector3();
const _color = new THREE.Color();

export class ParticlePool {
  readonly mesh: THREE.InstancedMesh;
  private readonly capacity: number;
  private readonly active: Uint8Array;
  private readonly pos: Float32Array;
  private readonly vel: Float32Array;
  private readonly rot: Float32Array;
  private readonly life: Float32Array;
  private readonly maxLife: Float32Array;
  private readonly size: Float32Array;
  private cursor = 0;

  constructor(capacity = 180) {
    this.capacity = capacity;
    const geo = new THREE.BoxGeometry(0.11, 0.055, 0.11);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.35,
      metalness: 0.25,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;

    this.active = new Uint8Array(capacity);
    this.pos = new Float32Array(capacity * 3);
    this.vel = new Float32Array(capacity * 3);
    this.rot = new Float32Array(capacity * 3);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity);
    this.size = new Float32Array(capacity);

    // Initialize colors & zero matrices
    for (let i = 0; i < capacity; i++) {
      _color.setHex(0xffffff);
      this.mesh.setColorAt(i, _color);
      _scale.set(0, 0, 0);
      _mat4.compose(_pos.set(0, -100, 0), _quat.identity(), _scale);
      this.mesh.setMatrixAt(i, _mat4);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  emitBurst(
    x: number,
    y: number,
    z: number,
    count: number,
    palette: number[],
    speedMin: number,
    speedMax: number,
    upBias: number,
    lifeSec = 1.4,
    baseScale = 1.0
  ): void {
    for (let n = 0; n < count; n++) {
      const idx = this.cursor;
      this.cursor = (this.cursor + 1) % this.capacity;

      this.active[idx] = 1;
      const i3 = idx * 3;
      this.pos[i3] = x + (Math.random() - 0.5) * 0.18;
      this.pos[i3 + 1] = y + Math.random() * 0.12;
      this.pos[i3 + 2] = z + (Math.random() - 0.5) * 0.18;

      const angle = Math.random() * Math.PI * 2;
      const spd = speedMin + Math.random() * (speedMax - speedMin);
      this.vel[i3] = Math.cos(angle) * spd;
      this.vel[i3 + 1] = upBias * (0.6 + Math.random() * 0.7);
      this.vel[i3 + 2] = Math.sin(angle) * spd;

      this.rot[i3] = Math.random() * Math.PI * 2;
      this.rot[i3 + 1] = Math.random() * Math.PI * 2;
      this.rot[i3 + 2] = Math.random() * Math.PI * 2;

      this.life[idx] = 0;
      this.maxLife[idx] = lifeSec * (0.75 + Math.random() * 0.5);
      this.size[idx] = baseScale * (0.75 + Math.random() * 0.55);

      const hex = palette[n % palette.length];
      _color.setHex(hex);
      this.mesh.setColorAt(idx, _color);
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  update(dt: number): void {
    let anyChanged = false;
    for (let i = 0; i < this.capacity; i++) {
      if (!this.active[i]) continue;
      anyChanged = true;

      this.life[i] += dt;
      if (this.life[i] >= this.maxLife[i]) {
        this.active[i] = 0;
        _scale.set(0, 0, 0);
        _mat4.compose(_pos.set(0, -100, 0), _quat.identity(), _scale);
        this.mesh.setMatrixAt(i, _mat4);
        continue;
      }

      const i3 = i * 3;
      this.vel[i3 + 1] -= 9.5 * dt;
      this.vel[i3] *= Math.exp(-1.5 * dt);
      this.vel[i3 + 2] *= Math.exp(-1.5 * dt);

      this.pos[i3] += this.vel[i3] * dt;
      this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
      this.pos[i3 + 2] += this.vel[i3 + 2] * dt;

      this.rot[i3] += 6.2 * dt;
      this.rot[i3 + 1] += 4.8 * dt;

      const t = this.life[i] / this.maxLife[i];
      const s = this.size[i] * (1 - t * t);
      _pos.set(this.pos[i3], this.pos[i3 + 1], this.pos[i3 + 2]);
      _euler.set(this.rot[i3], this.rot[i3 + 1], this.rot[i3 + 2]);
      _quat.setFromEuler(_euler);
      _scale.set(s, s, s);
      _mat4.compose(_pos, _quat, _scale);
      this.mesh.setMatrixAt(i, _mat4);
    }

    if (anyChanged) {
      this.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  clear(): void {
    for (let i = 0; i < this.capacity; i++) {
      this.active[i] = 0;
      _scale.set(0, 0, 0);
      _mat4.compose(_pos.set(0, -100, 0), _quat.identity(), _scale);
      this.mesh.setMatrixAt(i, _mat4);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

function buildSlopedBoxGeometry(
  w: number,
  d: number,
  thickness: number,
  yStart: number,
  yEnd: number,
  slopeAxis: SurfaceRect['slopeAxis']
): THREE.BoxGeometry {
  const geo = new THREE.BoxGeometry(w, thickness, d, 1, 1, 1);
  // Shift down so top face starts at y = 0 before slope shear
  geo.translate(0, -thickness * 0.5, 0);

  if (slopeAxis !== 'none') {
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      if (slopeAxis === 'z') {
        const z = pos.getZ(i);
        const shift = z < 0 ? yStart : yEnd;
        pos.setY(i, pos.getY(i) + shift);
      } else {
        const x = pos.getX(i);
        const shift = x < 0 ? yStart : yEnd;
        pos.setY(i, pos.getY(i) + shift);
      }
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
  } else {
    geo.translate(0, yStart, 0);
  }
  return geo;
}

function buildRectWithCircularHoleGeometry(
  w: number,
  d: number,
  thickness: number,
  holeLocalX: number,
  holeLocalZ: number,
  holeRadius: number,
  yTop: number
): THREE.BufferGeometry {
  const hw = w * 0.5;
  const hd = d * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, -hd);
  shape.lineTo(hw, -hd);
  shape.lineTo(hw, hd);
  shape.lineTo(-hw, hd);
  shape.closePath();

  const holePath = new THREE.Path();
  holePath.absarc(holeLocalX, holeLocalZ, holeRadius, 0, Math.PI * 2, true);
  shape.holes.push(holePath);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: false,
    curveSegments: 32,
  });
  geo.rotateX(Math.PI / 2);
  geo.translate(0, yTop, 0);
  geo.computeVertexNormals();

  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const uv = geo.attributes.uv;
  const invT = 1 / Math.max(0.05, thickness);
  for (let i = 0; i < pos.count; i++) {
    const ny = Math.abs(norm.getY(i));
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    if (ny > 0.5) {
      uv.setXY(i, (px + hw) / w, 1 - (pz + hd) / d);
    } else {
      uv.setXY(i, (px + pz) * 0.25 + 0.5, (py - (yTop - thickness)) * invT);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

function buildPropMesh(
  prop: DioramaProp,
  textures: ProceduralTextureSet,
  disposables: Array<{ dispose: () => void }>,
  windmillHubs: THREE.Object3D[],
  castShadows: boolean
): THREE.Group {
  const g = new THREE.Group();
  const s = prop.scale ?? 1;
  g.position.set(prop.x, prop.y, prop.z);
  g.rotation.y = prop.rotation ?? 0;
  g.scale.setScalar(s);

  const reg = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const setShadows = (obj: THREE.Object3D) => {
    obj.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        c.castShadow = castShadows;
        c.receiveShadow = true;
      }
    });
  };

  switch (prop.kind) {
    case 'cypress': {
      // 4-part layered cypress miniature tree (root mound + trunk + 3 tapered foliage cones)
      const soilMat = reg(new THREE.MeshStandardMaterial({ color: 0x4d3a2a, roughness: 0.92 }));
      const barkMat = reg(new THREE.MeshStandardMaterial({ color: 0x5c3c24, roughness: 0.85 }));
      const leafMat1 = reg(new THREE.MeshStandardMaterial({ color: 0x265e3b, roughness: 0.78 }));
      const leafMat2 = reg(new THREE.MeshStandardMaterial({ color: 0x2f7349, roughness: 0.72 }));

      const mound = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.28, 0.34, 0.08, 12)), soilMat);
      mound.position.y = 0.04;
      const trunk = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.06, 0.09, 0.55, 8)), barkMat);
      trunk.position.y = 0.28;
      const tier1 = new THREE.Mesh(reg(new THREE.ConeGeometry(0.32, 0.72, 10)), leafMat1);
      tier1.position.y = 0.72;
      const tier2 = new THREE.Mesh(reg(new THREE.ConeGeometry(0.24, 0.65, 10)), leafMat2);
      tier2.position.y = 1.08;
      const tier3 = new THREE.Mesh(reg(new THREE.ConeGeometry(0.14, 0.48, 10)), leafMat1);
      tier3.position.y = 1.38;

      g.add(mound, trunk, tier1, tier2, tier3);
      break;
    }

    case 'bonsai': {
      // 5-part sculpted bonsai in ceramic planter
      const potMat = reg(new THREE.MeshStandardMaterial({ color: 0x8c4732, roughness: 0.55 }));
      const barkMat = reg(new THREE.MeshStandardMaterial({ color: 0x573b29, roughness: 0.85 }));
      const padMat = reg(new THREE.MeshStandardMaterial({ color: 0x357a4e, roughness: 0.75 }));

      const pot = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.32, 0.24, 0.2, 12)), potMat);
      pot.position.y = 0.1;
      const trunk1 = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.06, 0.09, 0.45, 8)), barkMat);
      trunk1.position.set(0, 0.35, 0);
      trunk1.rotation.z = 0.25;
      const trunk2 = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.045, 0.06, 0.38, 8)), barkMat);
      trunk2.position.set(-0.08, 0.62, 0.03);
      trunk2.rotation.z = -0.32;

      const padGeo = reg(new THREE.SphereGeometry(0.26, 12, 8));
      padGeo.scale(1.25, 0.52, 1.15);
      const pad1 = new THREE.Mesh(padGeo, padMat);
      pad1.position.set(0.16, 0.62, 0);
      const pad2 = new THREE.Mesh(padGeo, padMat);
      pad2.scale.setScalar(0.85);
      pad2.position.set(-0.14, 0.84, 0.05);

      g.add(pot, trunk1, trunk2, pad1, pad2);
      break;
    }

    case 'lantern': {
      // 5-part Japanese courtyard lantern with warm glowing paper core
      const stoneMat = reg(
        new THREE.MeshStandardMaterial({ map: textures.stoneMap, color: 0xffffff, roughness: 0.85 })
      );
      const glowMat = reg(
        new THREE.MeshStandardMaterial({
          color: 0xffdf9e,
          emissive: 0xffb347,
          emissiveIntensity: 0.85,
          roughness: 0.35,
        })
      );
      const base = new THREE.Mesh(reg(new THREE.BoxGeometry(0.36, 0.1, 0.36)), stoneMat);
      base.position.y = 0.05;
      const pillar = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.07, 0.09, 0.42, 8)), stoneMat);
      pillar.position.y = 0.31;
      const tray = new THREE.Mesh(reg(new THREE.BoxGeometry(0.3, 0.07, 0.3)), stoneMat);
      tray.position.y = 0.54;
      const core = new THREE.Mesh(reg(new THREE.BoxGeometry(0.2, 0.22, 0.2)), glowMat);
      core.position.y = 0.68;
      const roof = new THREE.Mesh(reg(new THREE.ConeGeometry(0.32, 0.2, 4)), stoneMat);
      roof.position.y = 0.88;
      roof.rotation.y = Math.PI / 4;

      g.add(base, pillar, tray, core, roof);
      break;
    }

    case 'windmill': {
      // 7-part timber & terracotta miniature windmill straddling bridge arch
      const stoneMat = reg(
        new THREE.MeshStandardMaterial({ map: textures.stoneMap, color: 0xffffff, roughness: 0.84 })
      );
      const woodMat = reg(
        new THREE.MeshStandardMaterial({ map: textures.woodMap, color: 0xffffff, roughness: 0.55 })
      );
      const roofMat = reg(
        new THREE.MeshStandardMaterial({
          color: prop.accentColor ?? 0xc9523b,
          roughness: 0.65,
        })
      );
      const sailMat = reg(new THREE.MeshStandardMaterial({ color: 0xf7efe0, roughness: 0.72 }));
      const brassMat = reg(
        new THREE.MeshStandardMaterial({ color: 0xd9a84e, metalness: 0.85, roughness: 0.24 })
      );

      const bridgeDeck = new THREE.Mesh(reg(new THREE.BoxGeometry(2.38, 0.14, 1.35)), stoneMat);
      bridgeDeck.position.y = 0.07;
      const tower = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.42, 0.54, 1.15, 8)), woodMat);
      tower.position.y = 0.7;
      const collar = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.47, 0.47, 0.1, 8)), brassMat);
      collar.position.y = 1.25;
      const roof = new THREE.Mesh(reg(new THREE.ConeGeometry(0.56, 0.52, 8)), roofMat);
      roof.position.y = 1.54;

      const hub = new THREE.Group();
      hub.position.set(0, 1.02, 0.5);
      const cap = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.09, 0.09, 0.14, 12)), brassMat);
      cap.rotation.x = Math.PI / 2;
      hub.add(cap);

      const armGeo = reg(new THREE.BoxGeometry(0.08, 1.72, 0.04));
      const sailGeo = reg(new THREE.BoxGeometry(0.24, 0.66, 0.02));
      for (let i = 0; i < 2; i++) {
        const arm = new THREE.Mesh(armGeo, woodMat);
        arm.rotation.z = (i * Math.PI) / 2;
        hub.add(arm);
      }
      for (let i = 0; i < 4; i++) {
        const sailPivot = new THREE.Group();
        sailPivot.rotation.z = (i * Math.PI) / 2;
        const sail = new THREE.Mesh(sailGeo, sailMat);
        sail.position.set(0.14, 0.52, 0.02);
        sailPivot.add(sail);
        hub.add(sailPivot);
      }
      windmillHubs.push(hub);
      g.add(bridgeDeck, tower, collar, roof, hub);
      break;
    }

    case 'archway': {
      // 5-part stone triumphal arch straddling path
      const stoneMat = reg(
        new THREE.MeshStandardMaterial({ map: textures.stoneMap, color: 0xffffff, roughness: 0.8 })
      );
      const brassMat = reg(
        new THREE.MeshStandardMaterial({ color: 0xd9a84e, metalness: 0.85, roughness: 0.25 })
      );
      const colGeo = reg(new THREE.BoxGeometry(0.24, 1.15, 0.34));
      const plinthGeo = reg(new THREE.BoxGeometry(0.32, 0.16, 0.42));

      const leftP = new THREE.Mesh(colGeo, stoneMat);
      leftP.position.set(-1.18, 0.575, 0);
      const rightP = new THREE.Mesh(colGeo, stoneMat);
      rightP.position.set(1.18, 0.575, 0);
      const leftB = new THREE.Mesh(plinthGeo, stoneMat);
      leftB.position.set(-1.18, 0.08, 0);
      const rightB = new THREE.Mesh(plinthGeo, stoneMat);
      rightB.position.set(1.18, 0.08, 0);
      const lintel = new THREE.Mesh(reg(new THREE.BoxGeometry(2.76, 0.24, 0.42)), stoneMat);
      lintel.position.set(0, 1.24, 0);
      const crest = new THREE.Mesh(reg(new THREE.OctahedronGeometry(0.16, 0)), brassMat);
      crest.position.set(0, 1.48, 0);

      g.add(leftP, rightP, leftB, rightB, lintel, crest);
      break;
    }

    case 'fountain': {
      // 4-part tiered courtyard fountain
      const stoneMat = reg(
        new THREE.MeshStandardMaterial({ map: textures.stoneMap, color: 0xffffff, roughness: 0.78 })
      );
      const waterMat = reg(
        new THREE.MeshStandardMaterial({
          map: textures.waterMap,
          color: 0xffffff,
          roughness: 0.18,
          metalness: 0.1,
        })
      );
      const brassMat = reg(
        new THREE.MeshStandardMaterial({ color: 0xd9a84e, metalness: 0.85, roughness: 0.22 })
      );

      const basin = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.48, 0.54, 0.24, 16)), stoneMat);
      basin.position.y = 0.12;
      const water = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.42, 0.42, 0.04, 16)), waterMat);
      water.position.y = 0.23;
      const stem = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.08, 0.12, 0.36, 12)), stoneMat);
      stem.position.y = 0.42;
      const spout = new THREE.Mesh(reg(new THREE.ConeGeometry(0.18, 0.16, 12)), brassMat);
      spout.position.y = 0.64;

      g.add(basin, water, stem, spout);
      break;
    }

    case 'rock_cluster': {
      // 4-part natural rock outcrop
      const rockMat = reg(new THREE.MeshStandardMaterial({ color: 0x8a847a, roughness: 0.9 }));
      const rockGeo = reg(new THREE.DodecahedronGeometry(0.24, 0));
      const offsets = [
        [0, 0.14, 0, 1.1],
        [-0.22, 0.09, 0.14, 0.72],
        [0.2, 0.1, -0.1, 0.8],
        [0.05, 0.08, 0.24, 0.58],
      ];
      for (const [rx, ry, rz, rs] of offsets) {
        const m = new THREE.Mesh(rockGeo, rockMat);
        m.position.set(rx, ry, rz);
        m.scale.set(rs, rs * 0.72, rs);
        m.rotation.set(rx * 2, rz * 3, 0.2);
        g.add(m);
      }
      break;
    }

    case 'bench': {
      // 4-part miniature park bench
      const woodMat = reg(
        new THREE.MeshStandardMaterial({ map: textures.woodMap, color: 0xffffff, roughness: 0.55 })
      );
      const ironMat = reg(new THREE.MeshStandardMaterial({ color: 0x2a2f33, metalness: 0.75, roughness: 0.35 }));
      const seat = new THREE.Mesh(reg(new THREE.BoxGeometry(0.84, 0.06, 0.3)), woodMat);
      seat.position.y = 0.22;
      const back = new THREE.Mesh(reg(new THREE.BoxGeometry(0.84, 0.22, 0.05)), woodMat);
      back.position.set(0, 0.38, -0.12);
      back.rotation.x = -0.15;
      const legGeo = reg(new THREE.BoxGeometry(0.06, 0.22, 0.28));
      const l1 = new THREE.Mesh(legGeo, ironMat);
      l1.position.set(-0.34, 0.11, 0);
      const l2 = new THREE.Mesh(legGeo, ironMat);
      l2.position.set(0.34, 0.11, 0);
      g.add(seat, back, l1, l2);
      break;
    }

    case 'flag_banner': {
      // 3-part decorative tournament pennant pole
      const brassMat = reg(
        new THREE.MeshStandardMaterial({ color: 0xd9a84e, metalness: 0.85, roughness: 0.22 })
      );
      const clothMat = reg(
        new THREE.MeshStandardMaterial({
          color: prop.accentColor ?? 0xd95f43,
          roughness: 0.75,
          side: THREE.DoubleSide,
        })
      );
      const base = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.12, 0.15, 0.08, 12)), brassMat);
      base.position.y = 0.04;
      const pole = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.025, 0.03, 1.05, 8)), brassMat);
      pole.position.y = 0.55;
      const pennant = new THREE.Mesh(reg(new THREE.PlaneGeometry(0.42, 0.24)), clothMat);
      pennant.position.set(0.21, 0.92, 0);
      g.add(base, pole, pennant);
      break;
    }
  }

  setShadows(g);
  return g;
}

function buildBumperVisual(
  def: BumperDef,
  disposables: Array<{ dispose: () => void }>,
  castShadows: boolean
): BumperVisual {
  const reg = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const group = new THREE.Group();
  const pose = evaluateBumper(def, 0);
  group.position.set(pose.cx, def.y, pose.cz);
  group.rotation.y = pose.angle;

  const brassMat = reg(
    new THREE.MeshStandardMaterial({ color: 0xd4a448, metalness: 0.86, roughness: 0.22 })
  );
  const darkMat = reg(new THREE.MeshStandardMaterial({ color: 0x26292e, roughness: 0.55 }));
  const flashMaterial = reg(
    new THREE.MeshStandardMaterial({
      color: def.accentColor ?? 0xe69f3a,
      emissive: 0x000000,
      emissiveIntensity: 0,
      roughness: 0.35,
      metalness: 0.2,
    })
  );

  if (def.kind === 'oscillating_box' || def.kind === 'rotating_blade') {
    const w = def.w ?? 1.0;
    const d = def.d ?? 0.26;
    const h = def.height;

    // 3-part mechanical bumper bar: core body + glowing bumper belt + brass end caps / hub
    const body = new THREE.Mesh(reg(new THREE.BoxGeometry(w, h * 0.72, d)), darkMat);
    body.position.y = h * 0.42;
    const belt = new THREE.Mesh(reg(new THREE.BoxGeometry(w + 0.03, h * 0.3, d + 0.03)), flashMaterial);
    belt.position.y = h * 0.35;
    const cap = new THREE.Mesh(
      reg(new THREE.CylinderGeometry(d * 0.55, d * 0.65, h + 0.04, 12)),
      brassMat
    );
    cap.position.y = (h + 0.04) * 0.5;
    group.add(body, belt, cap);
  } else {
    const r = def.radius ?? 0.28;
    const h = def.height;
    // 4-part pinball / brass post bumper: base skirt + rubber bounce ring + core + dome cap
    const skirt = new THREE.Mesh(reg(new THREE.CylinderGeometry(r * 0.9, r * 1.05, 0.06, 18)), darkMat);
    skirt.position.y = 0.03;
    const ring = new THREE.Mesh(
      reg(new THREE.CylinderGeometry(r, r, h * 0.5, 20)),
      flashMaterial
    );
    ring.position.y = h * 0.35;
    const core = new THREE.Mesh(reg(new THREE.CylinderGeometry(r * 0.72, r * 0.72, h * 0.85, 18)), brassMat);
    core.position.y = h * 0.45;
    const dome = new THREE.Mesh(reg(new THREE.SphereGeometry(r * 0.68, 16, 10)), brassMat);
    dome.position.y = h * 0.88;
    group.add(skirt, ring, core, dome);
  }

  group.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) {
      c.castShadow = castShadows;
      c.receiveShadow = true;
    }
  });

  return {
    def,
    group,
    flashMaterial,
    flashTimer: 0,
  };
}

export function buildHoleDiorama(
  hole: HoleDef,
  textures: ProceduralTextureSet,
  maxAnisotropy: number,
  castShadows: boolean
): BuiltHoleScene {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const bumpers: BumperVisual[] = [];
  const windmillHubs: THREE.Object3D[] = [];

  const reg = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // -------------------------------------------------------------------------
  // 1. Handcrafted Bevelled Tabletop Plinth (4-part assembly)
  // -------------------------------------------------------------------------
  const plinthMat = reg(
    new THREE.MeshStandardMaterial({
      map: textures.woodMap,
      bumpMap: textures.woodBump,
      bumpScale: 0.015,
      color: 0xffffff,
      roughness: 0.52,
      metalness: 0.06,
    })
  );
  const darkFeltMat = reg(new THREE.MeshStandardMaterial({ color: 0x1d2922, roughness: 0.95 }));
  const brassMat = reg(
    new THREE.MeshStandardMaterial({ color: 0xd6a547, metalness: 0.88, roughness: 0.22 })
  );

  const needsPlinthCutout =
    hole.cup.y < 0.35 &&
    Math.abs(hole.cup.x) <= hole.plinthWidth * 0.5 - CUP_RADIUS - 0.1 &&
    Math.abs(hole.cup.z) <= hole.plinthDepth * 0.5 - CUP_RADIUS - 0.1;

  const plinthGeo = reg(
    needsPlinthCutout
      ? buildRectWithCircularHoleGeometry(
          hole.plinthWidth,
          hole.plinthDepth,
          0.38,
          hole.cup.x,
          hole.cup.z,
          CUP_RADIUS,
          -0.03
        )
      : new THREE.BoxGeometry(hole.plinthWidth, 0.38, hole.plinthDepth)
  );
  const plinthDeck = new THREE.Mesh(plinthGeo, plinthMat);
  if (!needsPlinthCutout) {
    plinthDeck.position.y = -0.22;
  }
  plinthDeck.receiveShadow = true;
  plinthDeck.castShadow = castShadows;
  root.add(plinthDeck);

  const plinthSubBase = new THREE.Mesh(
    reg(new THREE.BoxGeometry(hole.plinthWidth - 0.35, 0.24, hole.plinthDepth - 0.35)),
    darkFeltMat
  );
  plinthSubBase.position.y = -0.52;
  plinthSubBase.castShadow = castShadows;
  root.add(plinthSubBase);

  // 4 brass corner brackets on tabletop plinth
  const cornerGeo = reg(new THREE.BoxGeometry(0.45, 0.41, 0.45));
  const hw = hole.plinthWidth * 0.5 - 0.16;
  const hd = hole.plinthDepth * 0.5 - 0.16;
  for (const [cx, cz] of [
    [-hw, -hd],
    [hw, -hd],
    [-hw, hd],
    [hw, hd],
  ]) {
    const bracket = new THREE.Mesh(cornerGeo, brassMat);
    bracket.position.set(cx, -0.22, cz);
    root.add(bracket);
  }

  // Engraved brass front nameplate on south edge
  const plaque = new THREE.Mesh(reg(new THREE.BoxGeometry(1.75, 0.18, 0.08)), brassMat);
  plaque.position.set(0, -0.22, hole.plinthDepth * 0.5 + 0.01);
  root.add(plaque);

  // -------------------------------------------------------------------------
  // 2. Fairway Surfaces, Sloped Ramps, Sand Traps, Boost Strips & Water
  // -------------------------------------------------------------------------
  const turfTex = getTurfTexture(
    textures,
    hole.theme.turfPrimary,
    hole.theme.turfSecondary,
    maxAnisotropy
  );

  const surfaceMats = new Map<SurfaceRect['material'], THREE.MeshStandardMaterial>();
  const getSurfaceMat = (kind: SurfaceRect['material']): THREE.MeshStandardMaterial => {
    const cached = surfaceMats.get(kind);
    if (cached) return cached;

    let mat: THREE.MeshStandardMaterial;
    if (kind === 'turf') {
      mat = reg(
        new THREE.MeshStandardMaterial({
          map: turfTex,
          bumpMap: textures.turfBump,
          bumpScale: 0.008,
          color: 0xffffff,
          roughness: 0.88,
          metalness: 0.0,
        })
      );
    } else if (kind === 'wood') {
      mat = reg(
        new THREE.MeshStandardMaterial({
          map: textures.woodMap,
          bumpMap: textures.woodBump,
          bumpScale: 0.014,
          color: 0xe3b888,
          roughness: 0.56,
        })
      );
    } else if (kind === 'stone') {
      mat = reg(
        new THREE.MeshStandardMaterial({
          map: textures.stoneMap,
          color: 0xffffff,
          roughness: 0.8,
        })
      );
    } else if (kind === 'sand') {
      mat = reg(
        new THREE.MeshStandardMaterial({
          map: textures.sandMap,
          color: 0xffffff,
          roughness: 0.94,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        })
      );
    } else if (kind === 'boost') {
      mat = reg(
        new THREE.MeshStandardMaterial({
          map: textures.boostMap,
          emissive: 0x168074,
          emissiveIntensity: 0.35,
          color: 0xffffff,
          roughness: 0.3,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        })
      );
    } else {
      mat = reg(
        new THREE.MeshStandardMaterial({
          map: textures.waterMap,
          color: 0xffffff,
          roughness: 0.16,
          metalness: 0.14,
        })
      );
    }
    surfaceMats.set(kind, mat);
    return mat;
  };

  for (const surf of hole.surfaces) {
    const thickness = surf.material === 'water' ? 0.06 : 0.12;
    const containsCupHole =
      surf.slopeAxis === 'none' &&
      surf.material !== 'water' &&
      Math.abs(surf.yStart - hole.cup.y) < 0.02 &&
      Math.abs(hole.cup.x - surf.x) <= surf.w * 0.5 - CUP_RADIUS &&
      Math.abs(hole.cup.z - surf.z) <= surf.d * 0.5 - CUP_RADIUS;

    const geo = reg(
      containsCupHole
        ? buildRectWithCircularHoleGeometry(
            surf.w,
            surf.d,
            thickness,
            hole.cup.x - surf.x,
            hole.cup.z - surf.z,
            CUP_RADIUS,
            surf.yStart
          )
        : buildSlopedBoxGeometry(surf.w, surf.d, thickness, surf.yStart, surf.yEnd, surf.slopeAxis)
    );

    const mesh = new THREE.Mesh(geo, getSurfaceMat(surf.material));
    mesh.position.set(surf.x, 0, surf.z);
    mesh.receiveShadow = true;
    mesh.castShadow = castShadows && surf.yStart > 0.1;
    root.add(mesh);

    // Bridge support piers for elevated decks
    if (surf.hasBridgeUnderneath && surf.yStart > 0.15) {
      const pierH = surf.yStart + 0.02;
      const pierGeo = reg(new THREE.CylinderGeometry(0.11, 0.14, pierH, 10));
      const pierMat = getSurfaceMat('stone');
      const px = Math.max(0.4, surf.w * 0.5 - 0.25);
      const pz = Math.max(0.4, surf.d * 0.5 - 0.25);
      for (const [ox, oz] of [
        [-px, -pz],
        [px, -pz],
        [-px, pz],
        [px, pz],
      ]) {
        const pier = new THREE.Mesh(pierGeo, pierMat);
        pier.position.set(surf.x + ox, pierH * 0.5 - 0.04, surf.z + oz);
        pier.castShadow = castShadows;
        pier.receiveShadow = true;
        root.add(pier);
      }
    }
  }

  // -------------------------------------------------------------------------
  // 3. Bevelled Course Rails & Walls
  // -------------------------------------------------------------------------
  const railWoodMat = reg(
    new THREE.MeshStandardMaterial({
      map: textures.woodMap,
      color: 0xdfb88f,
      roughness: 0.48,
      metalness: 0.05,
    })
  );
  const railStoneMat = reg(
    new THREE.MeshStandardMaterial({
      map: textures.stoneMap,
      color: 0xf0ebe0,
      roughness: 0.78,
    })
  );
  const railTrimMat = reg(
    new THREE.MeshStandardMaterial({
      color: hole.theme.accentHex,
      roughness: 0.42,
      metalness: 0.15,
    })
  );

  for (const wall of hole.walls) {
    const h = Math.max(0.18, wall.yMax - wall.yMin);
    const wallGroup = new THREE.Group();
    wallGroup.position.set(wall.cx, wall.yMin, wall.cz);
    wallGroup.rotation.y = wall.angle ?? 0;

    const mainMat =
      wall.style === 'stone' ? railStoneMat : wall.style === 'brass' ? brassMat : railWoodMat;

    const body = new THREE.Mesh(reg(new THREE.BoxGeometry(wall.w, h, wall.d)), mainMat);
    body.position.y = h * 0.5;
    body.castShadow = castShadows;
    body.receiveShadow = true;

    // Accent top bevel cap for clean tabletop craft read
    const cap = new THREE.Mesh(
      reg(new THREE.BoxGeometry(wall.w + 0.025, 0.045, wall.d + 0.025)),
      wall.style === 'brass' ? brassMat : railTrimMat
    );
    cap.position.y = h + 0.012;
    cap.castShadow = castShadows;
    cap.receiveShadow = true;

    wallGroup.add(body, cap);
    root.add(wallGroup);
  }

  // -------------------------------------------------------------------------
  // 4. Tee Marker Pegs & Sunken Cup + Flagstick
  // -------------------------------------------------------------------------
  const teeDisc = new THREE.Mesh(
    reg(new THREE.CylinderGeometry(0.18, 0.18, 0.012, 18)),
    reg(
      new THREE.MeshStandardMaterial({
        color: 0xf4efe4,
        roughness: 0.5,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      })
    )
  );
  teeDisc.position.set(hole.tee.x, hole.tee.y + 0.008, hole.tee.z);
  root.add(teeDisc);

  const pegGeo = reg(new THREE.SphereGeometry(0.055, 10, 8));
  const pegMat = reg(new THREE.MeshStandardMaterial({ color: 0xe6b647, metalness: 0.8, roughness: 0.25 }));
  for (const dx of [-0.34, 0.34]) {
    const peg = new THREE.Mesh(pegGeo, pegMat);
    peg.position.set(hole.tee.x + dx, hole.tee.y + 0.05, hole.tee.z);
    peg.castShadow = castShadows;
    root.add(peg);
  }

  // Real Recessed 3D Cup Cutout Assembly (rim ferrule + white collar + deep sleeve + floor + housing)
  const cupRimMat = reg(
    new THREE.MeshStandardMaterial({
      color: 0xd6a547,
      metalness: 0.88,
      roughness: 0.22,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const cupRim = new THREE.Mesh(
    reg(new THREE.RingGeometry(CUP_RADIUS, CUP_RADIUS + 0.024, 32)),
    cupRimMat
  );
  cupRim.rotation.x = -Math.PI / 2;
  cupRim.position.set(hole.cup.x, hole.cup.y + 0.003, hole.cup.z);
  root.add(cupRim);

  const cupUpperLiner = new THREE.Mesh(
    reg(new THREE.CylinderGeometry(CUP_RADIUS - 0.001, CUP_RADIUS - 0.001, 0.085, 32, 1, true)),
    reg(
      new THREE.MeshStandardMaterial({
        color: 0xd8d3c8,
        roughness: 0.52,
        side: THREE.BackSide,
      })
    )
  );
  cupUpperLiner.position.set(hole.cup.x, hole.cup.y - 0.043, hole.cup.z);
  cupUpperLiner.receiveShadow = true;
  root.add(cupUpperLiner);

  const lowerWallH = Math.max(0.08, CUP_DEPTH - 0.082);
  const cupLowerLiner = new THREE.Mesh(
    reg(new THREE.CylinderGeometry(CUP_RADIUS - 0.001, CUP_RADIUS - 0.001, lowerWallH, 32, 1, true)),
    reg(
      new THREE.MeshStandardMaterial({
        color: 0x181f1a,
        roughness: 0.88,
        side: THREE.BackSide,
      })
    )
  );
  cupLowerLiner.position.set(hole.cup.x, hole.cup.y - 0.085 - lowerWallH * 0.5, hole.cup.z);
  cupLowerLiner.receiveShadow = true;
  root.add(cupLowerLiner);

  // Outer cup casing visible from underneath elevated greens (Holes 2, 6, 9)
  const cupOuterMat = reg(
    new THREE.MeshStandardMaterial({ color: 0x26312a, roughness: 0.72, metalness: 0.15 })
  );
  const cupOuterCasing = new THREE.Mesh(
    reg(new THREE.CylinderGeometry(CUP_RADIUS + 0.024, CUP_RADIUS + 0.024, CUP_DEPTH + 0.015, 24, 1, true)),
    cupOuterMat
  );
  cupOuterCasing.position.set(hole.cup.x, hole.cup.y - (CUP_DEPTH + 0.015) * 0.5, hole.cup.z);
  cupOuterCasing.castShadow = castShadows;
  root.add(cupOuterCasing);

  const cupOuterBottom = new THREE.Mesh(
    reg(new THREE.CircleGeometry(CUP_RADIUS + 0.024, 24)),
    cupOuterMat
  );
  cupOuterBottom.rotation.x = Math.PI / 2;
  cupOuterBottom.position.set(hole.cup.x, hole.cup.y - CUP_DEPTH - 0.015, hole.cup.z);
  root.add(cupOuterBottom);

  const cupFloor = new THREE.Mesh(
    reg(new THREE.CircleGeometry(CUP_RADIUS, 32)),
    reg(new THREE.MeshStandardMaterial({ color: 0x0b100d, roughness: 0.94 }))
  );
  cupFloor.rotation.x = -Math.PI / 2;
  cupFloor.position.set(hole.cup.x, hole.cup.y - CUP_DEPTH + 0.001, hole.cup.z);
  cupFloor.receiveShadow = true;
  root.add(cupFloor);

  const flagSocket = new THREE.Mesh(
    reg(new THREE.CylinderGeometry(0.036, 0.044, 0.022, 14)),
    brassMat
  );
  flagSocket.position.set(hole.cup.x, hole.cup.y - CUP_DEPTH + 0.011, hole.cup.z);
  root.add(flagSocket);

  // Flagstick + waving pennant (extends down into the real cup socket)
  const flagGroup = new THREE.Group();
  flagGroup.position.set(hole.cup.x, hole.cup.y, hole.cup.z);

  const poleHeight = 1.45 + CUP_DEPTH - 0.02;
  const flagPole = new THREE.Mesh(
    reg(new THREE.CylinderGeometry(0.022, 0.026, poleHeight, 10)),
    brassMat
  );
  flagPole.position.y = -CUP_DEPTH + 0.02 + poleHeight * 0.5;
  flagPole.castShadow = castShadows;

  const finial = new THREE.Mesh(reg(new THREE.SphereGeometry(0.05, 10, 8)), brassMat);
  finial.position.y = 1.47;

  const flagClothMat = reg(
    new THREE.MeshStandardMaterial({
      color: 0xd9523b,
      roughness: 0.62,
      side: THREE.DoubleSide,
    })
  );
  const pennantShape = new THREE.Shape();
  pennantShape.moveTo(0, 0.16);
  pennantShape.lineTo(0.56, 0.01);
  pennantShape.lineTo(0, -0.14);
  pennantShape.closePath();
  const flagCloth = new THREE.Mesh(reg(new THREE.ShapeGeometry(pennantShape)), flagClothMat);
  flagCloth.position.set(0.01, 1.28, 0);
  flagCloth.rotation.y = 0.35;
  flagCloth.castShadow = castShadows;

  flagGroup.add(flagPole, finial, flagCloth);
  root.add(flagGroup);

  // -------------------------------------------------------------------------
  // 5. Moving & Static Bumpers
  // -------------------------------------------------------------------------
  for (const bDef of hole.bumpers) {
    const bv = buildBumperVisual(bDef, disposables, castShadows);
    bumpers.push(bv);
    root.add(bv.group);
  }

  // -------------------------------------------------------------------------
  // 6. Diorama Scenery Props (3-12 part composite models)
  // -------------------------------------------------------------------------
  for (const prop of hole.props) {
    const pMesh = buildPropMesh(prop, textures, disposables, windmillHubs, castShadows);
    root.add(pMesh);
  }

  return {
    root,
    bumpers,
    windmillHubs,
    flagGroup,
    flagCloth,
    disposables,
  };
}

export function createGolfBallRig(
  textures: ProceduralTextureSet,
  castShadows: boolean
): {
  ballMesh: THREE.Mesh;
  contactShadow: THREE.Mesh;
  dispose: () => void;
} {
  const ballGeo = new THREE.SphereGeometry(BALL_RADIUS, 24, 18);
  const ballMat = new THREE.MeshPhysicalMaterial({
    color: 0xfbf9f3,
    bumpMap: textures.ballBump,
    bumpScale: 0.008,
    roughness: 0.22,
    metalness: 0.02,
    clearcoat: 0.85,
    clearcoatRoughness: 0.15,
  });
  const ballMesh = new THREE.Mesh(ballGeo, ballMat);
  ballMesh.castShadow = castShadows;
  ballMesh.receiveShadow = true;

  const shadowGeo = new THREE.CircleGeometry(BALL_RADIUS * 1.45, 20);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    transparent: true,
    depthWrite: false,
    opacity: 0.55,
  });
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;

  return {
    ballMesh,
    contactShadow,
    dispose: () => {
      ballGeo.dispose();
      ballMat.dispose();
      shadowGeo.dispose();
      shadowMat.dispose();
    },
  };
}
