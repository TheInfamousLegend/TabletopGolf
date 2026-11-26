import test from 'node:test';
import assert from 'node:assert/strict';
import { HOLES } from './holes';
import {
  BALL_RADIUS,
  CUP_DEPTH,
  CUP_RADIUS,
  applyPutt,
  computeAimPreview,
  createBallAtTee,
  createWind,
  evaluateBumper,
  findSurfaceAt,
  generateRandomWind,
  stepBallPhysics,
} from './physics';

test('all 9 holes have valid tee and cup surfaces with consistent elevations', () => {
  assert.equal(HOLES.length, 9);
  for (const hole of HOLES) {
    const teeSurf = findSurfaceAt(hole, hole.tee.x, hole.tee.z, hole.tee.y);
    assert.ok(teeSurf, `Hole ${hole.number} tee must rest on a surface`);
    assert.ok(
      Math.abs(teeSurf.y - hole.tee.y) < 0.05,
      `Hole ${hole.number} tee elevation mismatch: expected ${hole.tee.y}, got ${teeSurf.y}`
    );

    const cupSurf = findSurfaceAt(hole, hole.cup.x, hole.cup.z, hole.cup.y);
    assert.ok(cupSurf, `Hole ${hole.number} cup must rest on a surface`);
    assert.ok(
      Math.abs(cupSurf.y - hole.cup.y) < 0.05,
      `Hole ${hole.number} cup elevation mismatch: expected ${hole.cup.y}, got ${cupSurf.y}`
    );
    assert.notEqual(cupSurf.surface.material, 'water', `Hole ${hole.number} cup cannot be in water`);
  }
});

test('hole 1 straight putt banks off 45-degree corner toward cup', () => {
  const hole1 = HOLES[0];
  const ball = createBallAtTee(hole1);
  // Aim slightly left-north toward (-2.25, -3.05) so it reflects right (+X) toward the cup
  const dx = -2.25 - ball.x;
  const dz = -3.05 - ball.z;
  applyPutt(ball, dx, dz, 0.85);

  let hitWall = false;
  for (let i = 0; i < 240; i++) {
    const res = stepBallPhysics(hole1, ball, 1 / 60, i / 60, true);
    if (res.events.some((e) => e.type === 'wall')) hitWall = true;
    if (res.holed || !res.stillMoving) break;
  }
  assert.equal(hitWall, true);
  assert.ok(ball.x > 0, `Ball should bank right (+X) down dogleg, got x=${ball.x}`);
});

test('ramp gravity pulls underpowered ball back down uphill ramp on hole 2', () => {
  const hole2 = HOLES[1];
  const ball = createBallAtTee(hole2);
  applyPutt(ball, 0, -1, 0.42);

  let reachedRamp = false;
  for (let i = 0; i < 300; i++) {
    const res = stepBallPhysics(hole2, ball, 1 / 60, i / 60, true);
    if (ball.z < 1.8) reachedRamp = true;
    if (!res.stillMoving) break;
  }
  assert.equal(reachedRamp, true);
  assert.ok(ball.z > 1.6, `Expected ball to roll back down ramp, got z=${ball.z}`);
});

test('strong putt climbs hole 2 ramp onto upper plateau', () => {
  const hole2 = HOLES[1];
  const ball = createBallAtTee(hole2);
  applyPutt(ball, 0, -1, 0.72);

  let maxY = 0;
  for (let i = 0; i < 240; i++) {
    const res = stepBallPhysics(hole2, ball, 1 / 60, i / 60, true);
    maxY = Math.max(maxY, ball.y - BALL_RADIUS);
    if (!res.stillMoving) break;
  }
  assert.ok(maxY > 0.65, `Expected ball to climb to ~0.72 plateau, reached y=${maxY}`);
});

test('moving bumper evaluates motion and reflects ball with impulse', () => {
  const hole2 = HOLES[1];
  const bumper = hole2.bumpers[0];
  const pose0 = evaluateBumper(bumper, 0);
  const poseQuarter = evaluateBumper(bumper, Math.PI / (2 * bumper.speed));
  assert.notEqual(pose0.cx, poseQuarter.cx);

  const ball = createBallAtTee(hole2);
  ball.x = pose0.cx;
  ball.y = 0.72 + BALL_RADIUS;
  ball.z = bumper.cz + 0.35;
  applyPutt(ball, 0, -1, 0.45);

  let hitBumper = false;
  for (let i = 0; i < 60; i++) {
    const res = stepBallPhysics(hole2, ball, 1 / 60, i / 60, true);
    if (res.events.some((e) => e.type === 'bumper')) {
      hitBumper = true;
      break;
    }
  }
  assert.equal(hitBumper, true);
  assert.ok(ball.vz > 0, 'Ball should bounce backward (+Z) off bumper');
});

test('ball physically falls into recessed cup while fast grazing/center shots skip or lip-out', () => {
  const hole1 = HOLES[0];
  const slowBall = createBallAtTee(hole1);
  slowBall.x = hole1.cup.x;
  slowBall.z = hole1.cup.z + 0.6;
  applyPutt(slowBall, 0, -1, 0.22);

  let holed = false;
  let minY = Infinity;
  for (let i = 0; i < 180; i++) {
    const res = stepBallPhysics(hole1, slowBall, 1 / 60, i / 60, true);
    minY = Math.min(minY, slowBall.y);
    assert.equal(res.hazardReset, false);
    if (res.holed) {
      holed = true;
      break;
    }
  }
  assert.equal(holed, true);
  assert.ok(
    Math.abs(slowBall.y - (hole1.cup.y - CUP_DEPTH + BALL_RADIUS)) < 0.01,
    `Expected ball to fall to cup floor, got y=${slowBall.y}`
  );
  assert.ok(minY < hole1.cup.y, 'Ball center must drop below green surface into hole');

  // Fast grazing shot lips out physically
  const fastBall = createBallAtTee(hole1);
  fastBall.x = hole1.cup.x + 0.16;
  fastBall.z = hole1.cup.z + 0.45;
  applyPutt(fastBall, 0, -1, 0.95);
  let lipped = false;
  let fastHoled = false;
  for (let i = 0; i < 60; i++) {
    const res = stepBallPhysics(hole1, fastBall, 1 / 60, i / 60, true);
    if (res.events.some((e) => e.type === 'lipout')) lipped = true;
    if (res.holed) fastHoled = true;
  }
  assert.equal(fastHoled, false);
  assert.equal(lipped, true);

  // Fast dead-center shot skips across far lip instead of being sucked in
  const rocketBall = createBallAtTee(hole1);
  rocketBall.x = hole1.cup.x;
  rocketBall.z = hole1.cup.z + 0.55;
  applyPutt(rocketBall, 0, -1, 0.9);
  let rocketHoled = false;
  let rocketMinZ = rocketBall.z;
  for (let i = 0; i < 60; i++) {
    const res = stepBallPhysics(hole1, rocketBall, 1 / 60, i / 60, true);
    rocketMinZ = Math.min(rocketMinZ, rocketBall.z);
    if (res.holed) rocketHoled = true;
  }
  assert.equal(rocketHoled, false);
  assert.ok(
    rocketMinZ < hole1.cup.z - CUP_RADIUS,
    `Expected fast dead-center putt to skip past hole, got minZ=${rocketMinZ}`
  );

  // Elevated cup (Hole 9) also drops physically into cup well
  const hole9 = HOLES[8];
  const elevBall = createBallAtTee(hole9);
  elevBall.x = hole9.cup.x;
  elevBall.y = hole9.cup.y + BALL_RADIUS;
  elevBall.z = hole9.cup.z + 0.5;
  applyPutt(elevBall, 0, -1, 0.2);
  let elevHoled = false;
  for (let i = 0; i < 180; i++) {
    const res = stepBallPhysics(hole9, elevBall, 1 / 60, i / 60, true);
    assert.equal(res.hazardReset, false);
    if (res.holed) {
      elevHoled = true;
      break;
    }
  }
  assert.equal(elevHoled, true);
  assert.ok(
    Math.abs(elevBall.y - (hole9.cup.y - CUP_DEPTH + BALL_RADIUS)) < 0.01,
    `Expected elevated ball to fall to cup floor, got y=${elevBall.y}`
  );
});

test('water hazard on hole 5 resets ball to lastSafe position and bridge edge is sealed', () => {
  const hole5 = HOLES[4];
  const ball = createBallAtTee(hole5);
  ball.lastSafeX = -2.8;
  ball.lastSafeY = BALL_RADIUS;
  ball.lastSafeZ = 4.1;
  ball.x = 0.1;
  ball.y = BALL_RADIUS;
  ball.z = 0.4;
  ball.vx = 1.0;

  const res = stepBallPhysics(hole5, ball, 1 / 60, 0, true);
  assert.equal(res.hazardReset, true);
  assert.equal(ball.x, -2.8);
  assert.equal(ball.z, 4.1);

  // Verify sealed wall at right-green west edge (x=1.58, z=-1.45)
  const sealTestBall = createBallAtTee(hole5);
  sealTestBall.x = 2.0;
  sealTestBall.y = BALL_RADIUS;
  sealTestBall.z = -1.45;
  applyPutt(sealTestBall, -1, 0, 0.5);
  let bounced = false;
  for (let i = 0; i < 40; i++) {
    const step = stepBallPhysics(hole5, sealTestBall, 1 / 60, i / 60, true);
    if (step.events.some((e) => e.type === 'wall')) bounced = true;
    if (step.hazardReset) assert.fail('Ball leaked through sealed Hole 5 wall gap into water');
  }
  assert.equal(bounced, true);
});

test('sand and boost inset surfaces take priority over underlying base turf', () => {
  const hole5 = HOLES[4];
  const sandSample = findSurfaceAt(hole5, -1.95, 0.6, 0);
  assert.equal(sandSample?.surface.material, 'sand');

  const hole6 = HOLES[5];
  const boost6 = findSurfaceAt(hole6, -2.1, 0.3, 0);
  assert.equal(boost6?.surface.material, 'boost');

  const hole8 = HOLES[7];
  const boost8 = findSurfaceAt(hole8, 0, 3.3, 0);
  assert.equal(boost8?.surface.material, 'boost');
});

test('wind deflects rolling ball horizontally without moving a resting ball', () => {
  const hole6 = HOLES[5];
  const eastWind = createWind(Math.PI / 2, 1.0); // blows toward +X
  assert.ok(eastWind.accelX > 0.5);
  assert.ok(Math.abs(eastWind.accelZ) < 1e-6);

  // Stationary ball stays put
  const resting = createBallAtTee(hole6);
  const restRes = stepBallPhysics(hole6, resting, 1 / 60, 0, false, eastWind);
  assert.equal(restRes.stillMoving, false);
  assert.equal(resting.x, hole6.tee.x);

  // Rolling ball putted straight north (-Z) curves noticeably east (+X)
  const rolling = createBallAtTee(hole6);
  rolling.x = 0;
  rolling.z = 2.0;
  applyPutt(rolling, 0, -1, 0.55);
  for (let i = 0; i < 90; i++) {
    const r = stepBallPhysics(hole6, rolling, 1 / 60, i / 60, true, eastWind);
    if (!r.stillMoving) break;
  }
  assert.ok(rolling.x > 0.25, `Expected east wind to curve ball +X, got x=${rolling.x}`);

  const randWind = generateRandomWind(() => 0.5);
  assert.ok(randWind.mph >= 1 && randWind.mph <= 12);
  assert.ok(Math.abs(Math.hypot(randWind.dirX, randWind.dirZ) - 1) < 1e-6);
});

test('aim preview produces trajectory points and detects wall bounce', () => {
  const hole1 = HOLES[0];
  const ball = createBallAtTee(hole1);
  const preview = computeAimPreview(hole1, ball, -1, -0.2, 0.9, 0);
  assert.ok(preview.points.length > 5);
  assert.equal(preview.hitWall, true);
});
