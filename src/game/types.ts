export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export type HolePlayPhase = 'aiming' | 'rolling' | 'sinking' | 'holed' | 'resetting';

export type SurfaceMaterialType = 'turf' | 'wood' | 'sand' | 'stone' | 'boost' | 'water';

export interface SurfaceRect {
  id: string;
  x: number; // center X
  z: number; // center Z
  w: number; // width along X
  d: number; // depth along Z
  yStart: number; // elevation at min-axis edge (or flat elevation when slopeAxis === 'none')
  yEnd: number; // elevation at max-axis edge
  slopeAxis: 'none' | 'x' | 'z';
  material: SurfaceMaterialType;
  boostDir?: [number, number]; // unit vector in XZ for 'boost' strips
  boostAccel?: number;
  hasBridgeUnderneath?: boolean; // visual support pillars when elevated
}

export interface WallBox {
  id: string;
  cx: number;
  cz: number;
  w: number;
  d: number;
  angle?: number; // radians around Y
  yMin: number;
  yMax: number;
  restitution?: number;
  style?: 'rail' | 'wood' | 'stone' | 'brass';
}

export type BumperKind =
  | 'oscillating_box'
  | 'oscillating_post'
  | 'rotating_blade'
  | 'orbiting_post'
  | 'static_post';

export interface BumperDef {
  id: string;
  kind: BumperKind;
  cx: number;
  cz: number;
  y: number; // bottom resting elevation
  radius?: number; // for posts
  w?: number; // for box/blade length
  d?: number; // for box/blade thickness
  height: number;
  ampX?: number;
  ampZ?: number;
  orbitRadius?: number;
  speed: number; // radians/sec
  phase?: number;
  restitution?: number;
  accentColor?: number;
}

export type PropKind =
  | 'cypress'
  | 'bonsai'
  | 'lantern'
  | 'windmill'
  | 'archway'
  | 'fountain'
  | 'rock_cluster'
  | 'bench'
  | 'flag_banner';

export interface DioramaProp {
  kind: PropKind;
  x: number;
  y: number;
  z: number;
  rotation?: number;
  scale?: number;
  accentColor?: number;
}

export interface HoleTheme {
  accentHex: number;
  turfPrimary: string;
  turfSecondary: string;
  plinthColor: number;
  skyTop: number;
  skyBottom: number;
}

export interface HoleDef {
  number: number; // 1..9
  name: string;
  subtitle: string;
  par: number;
  theme: HoleTheme;
  plinthWidth: number;
  plinthDepth: number;
  tee: { x: number; y: number; z: number };
  cup: { x: number; y: number; z: number };
  defaultCamYaw: number;
  surfaces: SurfaceRect[];
  walls: WallBox[];
  bumpers: BumperDef[];
  props: DioramaProp[];
}

export interface BallState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  lastSafeX: number;
  lastSafeY: number;
  lastSafeZ: number;
  sinkProgress: number; // 0..1 when dropping into cup
  onGround: boolean;
  currentMaterial: SurfaceMaterialType;
  spinX: number;
  spinZ: number;
}

export interface WindState {
  dirX: number; // unit X
  dirZ: number; // unit Z
  strength: number; // 0..1 normalized
  mph: number; // integer display speed (e.g. 2..12)
  angleRad: number; // atan2(dirX, dirZ)
  accelX: number; // subtle horizontal acceleration X
  accelZ: number; // subtle horizontal acceleration Z
}

export interface PhysicsEvent {
  type: 'wall' | 'bumper' | 'cup' | 'lipout' | 'hazard' | 'boost' | 'sand';
  x: number;
  y: number;
  z: number;
  intensity: number; // 0..1
}

export interface ScorecardEntry {
  holeNumber: number;
  name: string;
  par: number;
  strokes: number | null;
}

export interface CourseSnapshot {
  totalStrokes: number;
  totalPar: number;
  holesCompleted: number;
  holesInOne: number;
  bestTotalStrokes: number | null;
  entries: ScorecardEntry[];
}
