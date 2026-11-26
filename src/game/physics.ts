import type {
  BallState,
  BumperDef,
  HoleDef,
  PhysicsEvent,
  SurfaceMaterialType,
  SurfaceRect,
  WallBox,
  WindState,
} from './types';

export const BALL_RADIUS = 0.14;
export const CUP_RADIUS = 0.24;
export const CUP_DEPTH = 0.32;
export const MAX_PUTT_SPEED = 14.5;
export const STOP_SPEED_THRESHOLD = 0.085;
export const GRAVITY = 14.5;
export const MAX_WIND_ACCEL = 0.72;

export const ZERO_WIND: WindState = {
  dirX: 0,
  dirZ: -1,
  strength: 0,
  mph: 0,
  angleRad: Math.PI,
  accelX: 0,
  accelZ: 0,
};

export function createWind(angleRad: number, strength: number): WindState {
  const s = Math.max(0, Math.min(1, strength));
  const dirX = Math.sin(angleRad);
  const dirZ = Math.cos(angleRad);
  const accelMag = s * MAX_WIND_ACCEL;
  return {
    dirX,
    dirZ,
    strength: s,
    mph: Math.max(1, Math.round(s * 12)),
    angleRad,
    accelX: dirX * accelMag,
    accelZ: dirZ * accelMag,
  };
}

export function generateRandomWind(rng: () => number = Math.random): WindState {
  const angleRad = rng() * Math.PI * 2;
  const strength = 0.22 + rng() * 0.78;
  return createWind(angleRad, strength);
}

export interface SurfaceSample {
  y: number;
  slopeX: number; // dy/dx
  slopeZ: number; // dy/dz
  surface: SurfaceRect;
}

export interface BumperPose {
  cx: number;
  cz: number;
  y: number;
  angle: number;
  vx: number;
  vz: number;
  omega: number; // angular velocity rad/s around Y
}

export interface AimPreviewResult {
  points: Array<{ x: number; y: number; z: number }>;
  hitWall: boolean;
}

export function createBallAtTee(hole: HoleDef): BallState {
  return {
    x: hole.tee.x,
    y: hole.tee.y + BALL_RADIUS,
    z: hole.tee.z,
    vx: 0,
    vy: 0,
    vz: 0,
    lastSafeX: hole.tee.x,
    lastSafeY: hole.tee.y + BALL_RADIUS,
    lastSafeZ: hole.tee.z,
    sinkProgress: 0,
    onGround: true,
    currentMaterial: 'turf',
    spinX: 0,
    spinZ: 0,
  };
}

export function sampleSurfaceElevation(s: SurfaceRect, x: number, z: number): {
  y: number;
  slopeX: number;
  slopeZ: number;
} {
  if (s.slopeAxis === 'none') {
    return { y: s.yStart, slopeX: 0, slopeZ: 0 };
  }
  if (s.slopeAxis === 'x') {
    const t = Math.max(0, Math.min(1, (x - (s.x - s.w * 0.5)) / s.w));
    return {
      y: s.yStart + (s.yEnd - s.yStart) * t,
      slopeX: (s.yEnd - s.yStart) / s.w,
      slopeZ: 0,
    };
  }
  const t = Math.max(0, Math.min(1, (z - (s.z - s.d * 0.5)) / s.d));
  return {
    y: s.yStart + (s.yEnd - s.yStart) * t,
    slopeX: 0,
    slopeZ: (s.yEnd - s.yStart) / s.d,
  };
}

/**
 * Finds the best supporting surface under (x, z) given the ball's current foot height.
 * Supports multi-level bridges/viaducts passing over lower surfaces!
 */
export function findSurfaceAt(
  hole: HoleDef,
  x: number,
  z: number,
  footY: number
): SurfaceSample | null {
  let best: SurfaceSample | null = null;
  let bestScore = Infinity;

  for (let i = 0; i < hole.surfaces.length; i++) {
    const s = hole.surfaces[i];
    const halfW = s.w * 0.5 + 0.02;
    const halfD = s.d * 0.5 + 0.02;
    if (x < s.x - halfW || x > s.x + halfW || z < s.z - halfD || z > s.z + halfD) {
      continue;
    }

    const sampled = sampleSurfaceElevation(s, x, z);
    // Reject decks way above the ball (e.g., ball rolling underneath a viaduct bridge)
    if (sampled.y > footY + 0.28) {
      continue;
    }
    const diff = Math.abs(footY - sampled.y);
    // Give priority to special inset surfaces (sand, boost) placed slightly above base turf,
    // and slight penalty to water when edges overlap.
    const overlayBonus = s.material === 'sand' || s.material === 'boost' ? -0.025 : 0;
    const waterPenalty = s.material === 'water' ? 0.04 : 0;
    const score = diff + overlayBonus + waterPenalty;
    if (score < bestScore) {
      bestScore = score;
      best = {
        y: sampled.y,
        slopeX: sampled.slopeX,
        slopeZ: sampled.slopeZ,
        surface: s,
      };
    }
  }

  return best;
}

export function evaluateBumper(b: BumperDef, time: number): BumperPose {
  const phase = b.phase ?? 0;
  const theta = time * b.speed + phase;

  switch (b.kind) {
    case 'oscillating_box':
    case 'oscillating_post': {
      const ampX = b.ampX ?? 0;
      const ampZ = b.ampZ ?? 0;
      const s = Math.sin(theta);
      const c = Math.cos(theta);
      return {
        cx: b.cx + ampX * s,
        cz: b.cz + ampZ * s,
        y: b.y,
        angle: 0,
        vx: ampX * b.speed * c,
        vz: ampZ * b.speed * c,
        omega: 0,
      };
    }
    case 'rotating_blade': {
      return {
        cx: b.cx,
        cz: b.cz,
        y: b.y,
        angle: theta,
        vx: 0,
        vz: 0,
        omega: b.speed,
      };
    }
    case 'orbiting_post': {
      const r = b.orbitRadius ?? 1.0;
      return {
        cx: b.cx + Math.cos(theta) * r,
        cz: b.cz + Math.sin(theta) * r,
        y: b.y,
        angle: 0,
        vx: -Math.sin(theta) * r * b.speed,
        vz: Math.cos(theta) * r * b.speed,
        omega: 0,
      };
    }
    case 'static_post':
    default:
      return {
        cx: b.cx,
        cz: b.cz,
        y: b.y,
        angle: 0,
        vx: 0,
        vz: 0,
        omega: 0,
      };
  }
}

function collideBallWithOBB(
  ball: BallState,
  cx: number,
  cz: number,
  w: number,
  d: number,
  angle: number,
  restitution: number,
  objVx: number,
  objVz: number,
  objOmega: number
): { hit: boolean; impactSpeed: number; hitX: number; hitZ: number } {
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);
  const dx = ball.x - cx;
  const dz = ball.z - cz;

  // Transform ball center from world space into OBB local space (inverse Three.js rotation.y)
  const lx = dx * cosA - dz * sinA;
  const lz = dx * sinA + dz * cosA;

  const hw = w * 0.5;
  const hd = d * 0.5;
  const clampedX = Math.max(-hw, Math.min(hw, lx));
  const clampedZ = Math.max(-hd, Math.min(hd, lz));

  const diffX = lx - clampedX;
  const diffZ = lz - clampedZ;
  const distSq = diffX * diffX + diffZ * diffZ;

  // Handle deep overlap (ball center inside OBB)
  let nxLocal = 0;
  let nzLocal = 0;
  let penetration = 0;

  if (distSq < 1e-8) {
    const penLeft = hw + lx;
    const penRight = hw - lx;
    const penTop = hd + lz;
    const penBot = hd - lz;
    const minPen = Math.min(penLeft, penRight, penTop, penBot);
    if (minPen === penLeft) nxLocal = -1;
    else if (minPen === penRight) nxLocal = 1;
    else if (minPen === penTop) nzLocal = -1;
    else nzLocal = 1;
    penetration = minPen + BALL_RADIUS;
  } else if (distSq < BALL_RADIUS * BALL_RADIUS) {
    const dist = Math.sqrt(distSq);
    nxLocal = diffX / dist;
    nzLocal = diffZ / dist;
    penetration = BALL_RADIUS - dist;
  } else {
    return { hit: false, impactSpeed: 0, hitX: 0, hitZ: 0 };
  }

  // Transform normal and contact offset back to world space (Three.js rotation.y = +angle)
  const nx = nxLocal * cosA + nzLocal * sinA;
  const nz = -nxLocal * sinA + nzLocal * cosA;

  const contactLocalX = clampedX;
  const contactLocalZ = clampedZ;
  const rx = contactLocalX * cosA + contactLocalZ * sinA;
  const rz = -contactLocalX * sinA + contactLocalZ * cosA;

  // Push ball out of penetration
  ball.x += nx * (penetration + 0.001);
  ball.z += nz * (penetration + 0.001);

  // Instantaneous surface velocity at contact point (v_obj + omega x r in Y-up)
  const surfVx = objVx + objOmega * rz;
  const surfVz = objVz - objOmega * rx;

  const relVx = ball.vx - surfVx;
  const relVz = ball.vz - surfVz;
  const relVn = relVx * nx + relVz * nz;

  if (relVn < 0) {
    const j = -(1 + restitution) * relVn;
    ball.vx += j * nx;
    ball.vz += j * nz;
    return {
      hit: true,
      impactSpeed: Math.abs(relVn),
      hitX: cx + rx,
      hitZ: cz + rz,
    };
  }

  return { hit: false, impactSpeed: 0, hitX: 0, hitZ: 0 };
}

function collideBallWithCircle(
  ball: BallState,
  cx: number,
  cz: number,
  radius: number,
  restitution: number,
  objVx: number,
  objVz: number,
  minBounceSpeed = 0
): { hit: boolean; impactSpeed: number; hitX: number; hitZ: number } {
  const dx = ball.x - cx;
  const dz = ball.z - cz;
  const minDist = radius + BALL_RADIUS;
  const distSq = dx * dx + dz * dz;
  if (distSq >= minDist * minDist) {
    return { hit: false, impactSpeed: 0, hitX: 0, hitZ: 0 };
  }

  const dist = Math.sqrt(distSq);
  const nx = dist > 1e-6 ? dx / dist : 1;
  const nz = dist > 1e-6 ? dz / dist : 0;
  const pen = minDist - dist;

  ball.x += nx * (pen + 0.001);
  ball.z += nz * (pen + 0.001);

  const relVx = ball.vx - objVx;
  const relVz = ball.vz - objVz;
  const relVn = relVx * nx + relVz * nz;

  if (relVn < 0) {
    let j = -(1 + restitution) * relVn;
    if (minBounceSpeed > 0 && Math.abs(relVn) < minBounceSpeed) {
      j = Math.max(j, minBounceSpeed - relVn);
    }
    ball.vx += j * nx;
    ball.vz += j * nz;
    return {
      hit: true,
      impactSpeed: Math.abs(relVn),
      hitX: cx + nx * radius,
      hitZ: cz + nz * radius,
    };
  }

  return { hit: false, impactSpeed: 0, hitX: 0, hitZ: 0 };
}

export interface StepResult {
  stillMoving: boolean;
  holed: boolean;
  hazardReset: boolean;
  events: PhysicsEvent[];
}

export function applyPutt(ball: BallState, dirX: number, dirZ: number, power01: number): void {
  const len = Math.hypot(dirX, dirZ);
  if (len < 1e-5 || power01 <= 0.01) return;
  const clamped = Math.max(0.03, Math.min(1, power01));
  // Smooth non-linear power curve so gentle short putts have fine precision
  const speed = MAX_PUTT_SPEED * Math.pow(clamped, 1.18);
  ball.lastSafeX = ball.x;
  ball.lastSafeY = ball.y;
  ball.lastSafeZ = ball.z;
  ball.vx = (dirX / len) * speed;
  ball.vz = (dirZ / len) * speed;
  ball.vy = 0;
  ball.sinkProgress = 0;
}

export function stepBallPhysics(
  hole: HoleDef,
  ball: BallState,
  dt: number,
  simTime: number,
  isRolling: boolean,
  wind: WindState = ZERO_WIND
): StepResult {
  const clampedDt = Math.min(dt, 0.05);
  const substeps = 12;
  const subDt = clampedDt / substeps;
  const events: PhysicsEvent[] = [];

  if (!isRolling) {
    return { stillMoving: false, holed: false, hazardReset: false, events };
  }

  let wallCooldown = 0;
  let bumperCooldown = 0;
  let boostCooldown = 0;
  let lipCooldown = 0;
  let dippedInCup = false;

  const cupX = hole.cup.x;
  const cupY = hole.cup.y;
  const cupZ = hole.cup.z;
  const cupFloorY = cupY - CUP_DEPTH;
  const innerWallMaxR = Math.max(0.02, CUP_RADIUS - BALL_RADIUS);
  const cupFloorSample: SurfaceSample = {
    y: cupFloorY,
    slopeX: 0,
    slopeZ: 0,
    surface: {
      id: 'cup-floor',
      x: cupX,
      z: cupZ,
      w: CUP_RADIUS * 2,
      d: CUP_RADIUS * 2,
      yStart: cupFloorY,
      yEnd: cupFloorY,
      slopeAxis: 'none',
      material: 'stone',
    },
  };

  for (let step = 0; step < substeps; step++) {
    const stepTime = simTime + step * subDt;

    // 1. Sample supporting surface under ball (accounting for actual circular cup opening!)
    const footY = ball.y - BALL_RADIUS;
    const preCupDx = ball.x - cupX;
    const preCupDz = ball.z - cupZ;
    const preCupR = Math.hypot(preCupDx, preCupDz);
    const inCupFootprint =
      preCupR < CUP_RADIUS &&
      ball.y <= cupY + BALL_RADIUS + 0.06 &&
      ball.y >= cupFloorY - 0.08;

    const surf = inCupFootprint ? cupFloorSample : findSurfaceAt(hole, ball.x, ball.z, footY);

    if (!surf) {
      // Fell off tabletop / outside playfield -> fall briefly then reset
      ball.onGround = false;
      ball.vy -= GRAVITY * subDt;
      ball.vx += wind.accelX * 1.35 * subDt;
      ball.vz += wind.accelZ * 1.35 * subDt;
      ball.x += ball.vx * subDt;
      ball.y += ball.vy * subDt;
      ball.z += ball.vz * subDt;
      if (ball.y < -0.55) {
        events.push({ type: 'hazard', x: ball.x, y: ball.y, z: ball.z, intensity: 1 });
        ball.x = ball.lastSafeX;
        ball.y = ball.lastSafeY;
        ball.z = ball.lastSafeZ;
        ball.vx = 0;
        ball.vy = 0;
        ball.vz = 0;
        ball.onGround = true;
        return { stillMoving: false, holed: false, hazardReset: true, events };
      }
      continue;
    }

    if (surf.surface.material === 'water' && footY <= surf.y + 0.08) {
      events.push({ type: 'hazard', x: ball.x, y: surf.y, z: ball.z, intensity: 1 });
      ball.x = ball.lastSafeX;
      ball.y = ball.lastSafeY;
      ball.z = ball.lastSafeZ;
      ball.vx = 0;
      ball.vy = 0;
      ball.vz = 0;
      ball.onGround = true;
      return { stillMoving: false, holed: false, hazardReset: true, events };
    }

    ball.currentMaterial = surf.surface.material;
    const targetY = surf.y + BALL_RADIUS;

    if (ball.y > targetY + 0.025) {
      ball.onGround = false;
      ball.vy -= GRAVITY * subDt;
      // Wind applies outside/above the recessed cup, sheltered once below rim
      if (ball.y >= cupY || !inCupFootprint) {
        ball.vx += wind.accelX * 1.35 * subDt;
        ball.vz += wind.accelZ * 1.35 * subDt;
      }
    } else {
      if (!ball.onGround && ball.vy < -1.4) {
        ball.vy = -ball.vy * 0.24;
      } else {
        ball.vy = 0;
      }
      ball.y = targetY;
      ball.onGround = true;
    }

    // 2. Slope gravity, wind, boost, & surface rolling friction when grounded
    if (ball.onGround) {
      if (surf.slopeX !== 0 || surf.slopeZ !== 0) {
        ball.vx += -GRAVITY * surf.slopeX * subDt;
        ball.vz += -GRAVITY * surf.slopeZ * subDt;
      }

      if (surf.surface.material === 'boost' && surf.surface.boostDir) {
        const accel = surf.surface.boostAccel ?? 18.0;
        ball.vx += surf.surface.boostDir[0] * accel * subDt;
        ball.vz += surf.surface.boostDir[1] * accel * subDt;
        if (boostCooldown <= 0) {
          events.push({ type: 'boost', x: ball.x, y: ball.y, z: ball.z, intensity: 0.7 });
          boostCooldown = 0.2;
        }
      }

      const speed = Math.hypot(ball.vx, ball.vz);
      if (speed > 0.04 && !inCupFootprint) {
        // Subtle horizontal wind deflection only while ball is moving (static friction holds resting ball)
        const windFactor = surf.surface.material === 'sand' ? 0.35 : 1.0;
        ball.vx += wind.accelX * windFactor * subDt;
        ball.vz += wind.accelZ * windFactor * subDt;
      }

      const postWindSpeed = Math.hypot(ball.vx, ball.vz);
      if (postWindSpeed > 1e-5) {
        const mat: SurfaceMaterialType = surf.surface.material;
        const linearDrag = inCupFootprint
          ? 3.8
          : mat === 'sand'
            ? 7.2
            : mat === 'wood'
              ? 1.15
              : mat === 'stone'
                ? 1.35
                : 1.7;
        const viscous = inCupFootprint ? 1.8 : mat === 'sand' ? 2.5 : 0.32;
        const newSpeed = Math.max(
          0,
          postWindSpeed * Math.exp(-viscous * subDt) - linearDrag * subDt
        );
        const scale = newSpeed / postWindSpeed;
        ball.vx *= scale;
        ball.vz *= scale;
      }
    }

    // 3. Integrate position
    ball.x += ball.vx * subDt;
    ball.y += ball.vy * subDt;
    ball.z += ball.vz * subDt;

    const postCupDx = ball.x - cupX;
    const postCupDz = ball.z - cupZ;
    const postCupR = Math.hypot(postCupDx, postCupDz);

    if (postCupR < CUP_RADIUS && ball.y < cupY + BALL_RADIUS - 0.002 && ball.y > cupFloorY) {
      dippedInCup = true;
    }

    // Keep grounded against uphill ramp climbing (never snap to flat green while inside cup opening)
    if (postCupR >= CUP_RADIUS) {
      const postSurf = findSurfaceAt(hole, ball.x, ball.z, ball.y - BALL_RADIUS);
      if (postSurf && ball.onGround && ball.y < postSurf.y + BALL_RADIUS + 0.04) {
        ball.y = postSurf.y + BALL_RADIUS;
      }
    } else if (ball.y < cupFloorY + BALL_RADIUS) {
      ball.y = cupFloorY + BALL_RADIUS;
      if (ball.vy < -1.1) ball.vy = -ball.vy * 0.24;
      else ball.vy = 0;
      ball.onGround = true;
    }

    // 4. Physical Cup Rim & Inner Liner Wall Collisions (no artificial suction!)
    const cupRelY = ball.y - cupY;
    const nearCupVertically = cupRelY <= BALL_RADIUS + 0.02 && ball.y >= cupFloorY - 0.02;

    if (nearCupVertically && postCupR < CUP_RADIUS + BALL_RADIUS + 0.02) {
      const ux = postCupR > 1e-6 ? postCupDx / postCupR : 1;
      const uz = postCupR > 1e-6 ? postCupDz / postCupR : 0;

      // 4a. Inner cylindrical liner wall keeps ball inside cup once center drops below rim
      if (cupRelY <= 0 && postCupR > innerWallMaxR) {
        const penWall = postCupR - innerWallMaxR;
        const nx = -ux;
        const nz = -uz;
        ball.x += nx * penWall;
        ball.z += nz * penWall;
        const vnWall = ball.vx * nx + ball.vz * nz;
        if (vnWall < 0) {
          const eWall = Math.abs(vnWall) > 0.6 ? 0.42 : 0;
          const j = -(1 + eWall) * vnWall;
          ball.vx += j * nx;
          ball.vz += j * nz;
          ball.vx *= 0.92;
          ball.vz *= 0.92;
        }
      }

      // 4b. Circular rim edge (radius CUP_RADIUS at y = cupY):
      //     Causes slow balls to tip naturally over the lip, and fast shots to skip/lip-out!
      const dr = postCupR - CUP_RADIUS;
      const rimDist = Math.hypot(dr, cupRelY);
      if (rimDist < BALL_RADIUS && rimDist > 1e-6) {
        // If ball dipped slightly below surface and stepped past CUP_RADIUS, clamp inward
        const nr = dr > 0 && cupRelY < BALL_RADIUS - 0.001 ? -Math.abs(dr) / rimDist : dr / rimDist;
        const ny = cupRelY / rimDist;
        const nx = nr * ux;
        const nz = nr * uz;
        const pen = BALL_RADIUS - rimDist;

        ball.x += nx * pen;
        ball.y += ny * pen;
        ball.z += nz * pen;

        const vn = ball.vx * nx + ball.vy * ny + ball.vz * nz;
        if (vn < 0) {
          const impact = Math.abs(vn);
          const eRim = impact > 0.55 ? 0.36 : 0;
          const j = -(1 + eRim) * vn;
          ball.vx += j * nx;
          ball.vy += j * ny;
          ball.vz += j * nz;

          // Subtle lip-out deflection feedback on fast grazing or far-lip hits
          const horizSpeed = Math.hypot(ball.vx, ball.vz);
          if (dippedInCup && horizSpeed > 3.2 && cupRelY > -0.02 && lipCooldown <= 0) {
            events.push({
              type: 'lipout',
              x: cupX + ux * CUP_RADIUS,
              y: cupY,
              z: cupZ + uz * CUP_RADIUS,
              intensity: Math.min(1, horizSpeed / 12),
            });
            lipCooldown = 0.08;
          }
        }
      }
    }

    // 5. Wall collisions (vertical band filtered so bridge rails don't hit lower ground)
    for (let wIdx = 0; wIdx < hole.walls.length; wIdx++) {
      const wall: WallBox = hole.walls[wIdx];
      if (ball.y + BALL_RADIUS < wall.yMin || ball.y - BALL_RADIUS > wall.yMax) {
        continue;
      }
      const res = collideBallWithOBB(
        ball,
        wall.cx,
        wall.cz,
        wall.w,
        wall.d,
        wall.angle ?? 0,
        wall.restitution ?? 0.78,
        0,
        0,
        0
      );
      if (res.hit && res.impactSpeed > 0.35 && wallCooldown <= 0) {
        events.push({
          type: 'wall',
          x: res.hitX,
          y: ball.y,
          z: res.hitZ,
          intensity: Math.min(1, res.impactSpeed / 10),
        });
        wallCooldown = 0.04;
      }
    }

    // 6. Moving & static bumper collisions
    for (let bIdx = 0; bIdx < hole.bumpers.length; bIdx++) {
      const bumper = hole.bumpers[bIdx];
      if (ball.y + BALL_RADIUS < bumper.y || ball.y - BALL_RADIUS > bumper.y + bumper.height) {
        continue;
      }
      const pose = evaluateBumper(bumper, stepTime);
      const rest = bumper.restitution ?? 1.2;

      if (bumper.kind === 'oscillating_box' || bumper.kind === 'rotating_blade') {
        const res = collideBallWithOBB(
          ball,
          pose.cx,
          pose.cz,
          bumper.w ?? 1.2,
          bumper.d ?? 0.25,
          pose.angle,
          rest,
          pose.vx,
          pose.vz,
          pose.omega
        );
        if (res.hit && bumperCooldown <= 0) {
          events.push({
            type: 'bumper',
            x: res.hitX,
            y: ball.y,
            z: res.hitZ,
            intensity: Math.min(1, Math.max(0.3, res.impactSpeed / 8)),
          });
          bumperCooldown = 0.05;
        }
      } else {
        const minKick = bumper.kind === 'static_post' ? 3.2 : 1.6;
        const res = collideBallWithCircle(
          ball,
          pose.cx,
          pose.cz,
          bumper.radius ?? 0.28,
          rest,
          pose.vx,
          pose.vz,
          minKick
        );
        if (res.hit && bumperCooldown <= 0) {
          events.push({
            type: 'bumper',
            x: res.hitX,
            y: ball.y,
            z: res.hitZ,
            intensity: Math.min(1, Math.max(0.35, res.impactSpeed / 7)),
          });
          bumperCooldown = 0.05;
        }
      }
    }

    // 7. True Physical Hole-Out Check:
    //    Only complete once the ball has physically fallen to the cup floor and settled!
    const cupRNow = Math.hypot(ball.x - cupX, ball.z - cupZ);
    const speedNow = Math.hypot(ball.vx, ball.vz);
    const settledInCup =
      cupRNow < CUP_RADIUS &&
      ball.y <= cupFloorY + BALL_RADIUS + 0.03 &&
      Math.abs(ball.vy) < 0.35 &&
      speedNow < 0.45;

    if (settledInCup) {
      ball.vx = 0;
      ball.vy = 0;
      ball.vz = 0;
      ball.y = cupFloorY + BALL_RADIUS;
      ball.onGround = true;
      events.push({
        type: 'cup',
        x: cupX,
        y: cupFloorY,
        z: cupZ,
        intensity: 1,
      });
      return { stillMoving: false, holed: true, hazardReset: false, events };
    }

    if (wallCooldown > 0) wallCooldown -= subDt;
    if (bumperCooldown > 0) bumperCooldown -= subDt;
    if (boostCooldown > 0) boostCooldown -= subDt;
    if (lipCooldown > 0) lipCooldown -= subDt;
  }

  // Rolling spin integration for visual ball rotation
  ball.spinX += (ball.vz * clampedDt) / BALL_RADIUS;
  ball.spinZ -= (ball.vx * clampedDt) / BALL_RADIUS;

  const finalSpeed = Math.hypot(ball.vx, ball.vz);
  const finalCupR = Math.hypot(ball.x - cupX, ball.z - cupZ);
  const insideHoleOpening = finalCupR < CUP_RADIUS && ball.y <= cupY + BALL_RADIUS + 0.04;
  const surfEnd = insideHoleOpening
    ? null
    : findSurfaceAt(hole, ball.x, ball.z, ball.y - BALL_RADIUS);
  const onSlope = surfEnd ? Math.abs(surfEnd.slopeX) > 0.02 || Math.abs(surfEnd.slopeZ) > 0.02 : false;
  const onBoost = surfEnd?.surface.material === 'boost';

  if (
    finalSpeed < STOP_SPEED_THRESHOLD &&
    ball.onGround &&
    !onSlope &&
    !onBoost &&
    !insideHoleOpening
  ) {
    ball.vx = 0;
    ball.vz = 0;
    return { stillMoving: false, holed: false, hazardReset: false, events };
  }

  return { stillMoving: true, holed: false, hazardReset: false, events };
}

/**
 * Simulates a short preview path (including first wall ricochet) for the dotted aim arc.
 */
export function computeAimPreview(
  hole: HoleDef,
  ball: BallState,
  dirX: number,
  dirZ: number,
  power01: number,
  simTime: number
): AimPreviewResult {
  const points: Array<{ x: number; y: number; z: number }> = [];
  const len = Math.hypot(dirX, dirZ);
  if (len < 1e-5 || power01 < 0.03) {
    return { points, hitWall: false };
  }

  const ghost: BallState = { ...ball };
  applyPutt(ghost, dirX, dirZ, power01);

  let hitWall = false;
  const maxSteps = 20;
  const stepDt = 0.028;
  points.push({ x: ghost.x, y: ghost.y, z: ghost.z });

  for (let i = 0; i < maxSteps; i++) {
    const res = stepBallPhysics(hole, ghost, stepDt, simTime + i * stepDt, true);
    for (const ev of res.events) {
      if (ev.type === 'wall' || ev.type === 'bumper') hitWall = true;
    }
    points.push({ x: ghost.x, y: ghost.y, z: ghost.z });
    if (!res.stillMoving || res.holed || res.hazardReset) break;
  }

  return { points, hitWall };
}
