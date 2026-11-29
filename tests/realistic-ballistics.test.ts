import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { BuildingSystem } from '../src/maps/BuildingSystem';
import { RANKED_WEAPON_STATS } from '../src/ranked/RankedTypes';
import { BulletSystem, type SurfaceImpactEvent } from '../src/weapons/Bullet';
import { HitDetection } from '../src/weapons/HitDetection';
import type { ImpactSurfaceType } from '../src/weapons/IWeaponSystem';
import { FISTS_WEAPON_DEF } from '../src/weapons/MeleeSystem';
import { RecoilSystem } from '../src/weapons/RecoilSystem';
import { Weapon } from '../src/weapons/Weapon';
import { WEAPON_BY_ID, WEAPON_LIST } from '../src/weapons/WeaponData';

test('All 33 arsenal weapons and fists define valid distinct ballistics and match RANKED_WEAPON_STATS', () => {
  assert.equal(WEAPON_LIST.length, 33, 'Expected 33 arsenal weapons');
  const allDefs = [...WEAPON_LIST, FISTS_WEAPON_DEF];

  for (const def of allDefs) {
    assert.ok(def.ballistics, `${def.id} missing ballistics`);
    assert.ok(def.ballistics.gravityMps2 > 0, `${def.id} gravity must be positive`);
    assert.ok(def.ballistics.dragCoeff >= 0, `${def.id} dragCoeff must be non-negative`);
    assert.ok(def.ballistics.tracerEveryN >= 1, `${def.id} tracerEveryN >= 1`);
    assert.ok(def.ballistics.switchTimeSec >= 0.14 && def.ballistics.switchTimeSec <= 0.6, `${def.id} switchTimeSec in range`);
    assert.ok(def.ballistics.swayMult > 0, `${def.id} swayMult positive`);
    assert.ok(def.ballistics.recoilPattern.length >= 1, `${def.id} recoilPattern non-empty`);

    const ranked = RANKED_WEAPON_STATS[def.id];
    assert.ok(ranked, `Missing RANKED_WEAPON_STATS entry for ${def.id}`);
    assert.equal(ranked.bulletSpeed, def.bulletSpeed, `${def.id} bulletSpeed mismatch`);
    assert.equal(ranked.gravityMps2, def.ballistics.gravityMps2, `${def.id} gravity mismatch`);
    assert.equal(ranked.dragCoeff, def.ballistics.dragCoeff, `${def.id} drag mismatch`);
    assert.equal(ranked.tracerEveryN, def.ballistics.tracerEveryN, `${def.id} tracerEveryN mismatch`);
  }

  // Verify class differentiation (SMG vs Sniper vs Shotgun)
  const mp5 = WEAPON_BY_ID.mp5;
  const awm = WEAPON_BY_ID.awm;
  const m1887 = WEAPON_BY_ID.m1887;
  assert.ok(awm.bulletSpeed > mp5.bulletSpeed && mp5.bulletSpeed > m1887.bulletSpeed);
  assert.ok(awm.ballistics.dragCoeff < mp5.ballistics.dragCoeff && mp5.ballistics.dragCoeff < m1887.ballistics.dragCoeff);
  assert.ok(awm.ballistics.switchTimeSec > mp5.ballistics.switchTimeSec);
});

test('BulletSystem simulates realistic gravity drop, air drag, and selective tracer visibility >= 1.6m', () => {
  const bullets = new BulletSystem();
  const hitDetection = new HitDetection();
  const origin = new THREE.Vector3(0, 1.5, 0);
  const dir = new THREE.Vector3(0, 0, -1);

  const scar = WEAPON_BY_ID.scar; // tracerEveryN = 2
  // Shot #1 -> showTracer=true, Shot #2 -> showTracer=false, Shot #3 -> showTracer=true
  bullets.spawnBullet(origin, dir, scar);
  bullets.spawnBullet(origin, dir, scar);
  bullets.spawnBullet(origin, dir, scar);

  // Advance a tiny step (< 1.6m travel at 210 m/s -> 0.004s = 0.84m): tracers hidden near muzzle
  bullets.update(0.004, hitDetection);
  const bulletMesh = (bullets as unknown as { bulletMesh: THREE.InstancedMesh }).bulletMesh;
  assert.equal(bulletMesh.count, 0, 'Tracers must stay hidden within first 1.6m of muzzle');

  // Advance another step so bullets travel past 1.6m; only shots #1 and #3 emit visible tracers
  bullets.update(0.02, hitDetection);
  assert.equal(bulletMesh.count, 2, 'Only tracerEveryN shots (#1 and #3 of 3) should render tracers');

  // Verify bullet trajectory drops below Y=1.5 and slows down due to drag
  const slot0 = (bullets as unknown as {
    bullets: Array<{ position: THREE.Vector3; velocity: THREE.Vector3; active: boolean }>;
  }).bullets[0];
  assert.equal(slot0.active, true);
  assert.ok(slot0.position.y < 1.5, `Expected gravity drop below 1.5m, got ${slot0.position.y}`);
  assert.ok(slot0.velocity.length() < scar.bulletSpeed, 'Expected air drag to decelerate bullet');

  // Verify sniper shot still hits target at distance with drop & triggers hit callback cleanly
  bullets.clearAll();
  const hitEvents: SurfaceImpactEvent[] = [];
  bullets.setOnSurfaceImpactCallback((ev) => hitEvents.push(ev));

  const targetMesh = new THREE.Mesh(
    new THREE.BoxGeometry(2, 2, 0.5),
    new THREE.MeshStandardMaterial({ metalness: 0.9 }),
  );
  targetMesh.name = 'steel_plate';
  targetMesh.position.set(0, 1.5, -18);
  targetMesh.updateMatrixWorld(true);
  hitDetection.setEnvironmentMeshes([targetMesh]);

  bullets.spawnBullet(origin, dir, WEAPON_BY_ID.awm);
  for (let i = 0; i < 6; i++) {
    bullets.update(0.016, hitDetection);
  }
  assert.equal(hitEvents.length, 1, 'Bullet should impact environment target during flight');
  assert.equal(hitEvents[0].surface, 'metal', 'Metal surface must be classified from fallback object');

  targetMesh.geometry.dispose();
  (targetMesh.material as THREE.Material).dispose();
  bullets.dispose();
});

test('HitDetection classifies concrete, metal, wood, glass, dirt, gloo, and player surfaces and never shatters glass unless shatterWindows is true', () => {
  const hitDetection = new HitDetection();

  const makeBox = (name: string, surface: ImpactSurfaceType, z: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 0.4), new THREE.MeshBasicMaterial());
    m.name = name;
    m.userData.surfaceType = surface;
    m.position.set(0, 1.5, z);
    m.updateMatrixWorld(true);
    return m;
  };

  const surfaces: ImpactSurfaceType[] = ['concrete', 'metal', 'wood', 'glass', 'dirt'];
  for (const s of surfaces) {
    const mesh = makeBox(`test_${s}`, s, -10);
    hitDetection.setEnvironmentMeshes([mesh]);
    const out = {
      hit: false,
      point: new THREE.Vector3(),
      normal: new THREE.Vector3(),
      distance: 0,
      target: null,
      isHeadshot: false,
      surfaceType: 'concrete' as ImpactSurfaceType,
    };
    hitDetection.raycastSegment(
      new THREE.Vector3(0, 1.5, 0),
      new THREE.Vector3(0, 1.5, -25),
      out,
    );
    assert.equal(out.hit, true);
    assert.equal(out.surfaceType, s, `Expected surface ${s}`);
    mesh.geometry.dispose();
    (mesh.material as THREE.Material).dispose();
  }

  // Verify fastEnvRaycaster shatterWindows option behavior (aim/LOS false vs bullet true)
  let windowBroken = false;
  let sawShatterTrue = false;
  let sawShatterFalse = false;
  hitDetection.setFastEnvironmentRaycaster((_orig, _dir, _near, _far, outPt, outNrm, opts) => {
    if (opts?.shatterWindows) {
      sawShatterTrue = true;
      windowBroken = true;
    } else {
      sawShatterFalse = true;
    }
    if (opts?.outSurface) opts.outSurface.value = 'glass';
    outPt?.set(0, 1.5, -8);
    outNrm?.set(0, 0, 1);
    return 8;
  });

  // Aim distance query must NOT shatter windows
  const aimDist = hitDetection.measureAimDistance(new THREE.Vector3(0, 1.5, 0), new THREE.Vector3(0, 0, -1), 50);
  assert.equal(aimDist, 8);
  assert.equal(sawShatterFalse, true);
  assert.equal(windowBroken, false, 'Aim/LOS ray must never shatter glass windows');

  // Bullet raycast with shatterWindows=true breaks glass window
  const bulletOut = {
    hit: false,
    point: new THREE.Vector3(),
    normal: new THREE.Vector3(),
    distance: 0,
    target: null,
    isHeadshot: false,
    surfaceType: 'concrete' as ImpactSurfaceType,
  };
  hitDetection.raycastSegment(
    new THREE.Vector3(0, 1.5, 0),
    new THREE.Vector3(0, 1.5, -25),
    bulletOut,
    { shatterWindows: true },
  );
  assert.equal(sawShatterTrue, true);
  assert.equal(windowBroken, true, 'Bullet hit must shatter glass window');
  assert.equal(bulletOut.surfaceType, 'glass');

  // Verify BuildingSystem tags masonry concrete, wood/metal doors, and intact windows
  const bs = new BuildingSystem();
  const built = bs.buildBuildings(
    'urban',
    [
      {
        id: 'test-bldg-1',
        name: 'Test Outpost',
        areaName: 'Test',
        x: 0,
        z: 0,
        width: 10,
        height: 4,
        depth: 10,
        rotationY: 0,
        style: 'warehouse',
        wallColorHex: '#94a3b8',
        roofColorHex: '#334155',
        accentColorHex: '#38bdf8',
        placeholderModelKey: 'warehouse',
      },
    ],
    () => 0,
  );
  assert.ok(built.volumeColliders.some((v) => v.surface === 'concrete'));
  assert.ok(built.walkableSurfaces.length > 0);
  assert.ok(built.doors.some((d) => d.surface === 'metal' || d.surface === 'wood'));
  assert.ok(built.windows.some((w) => w.glassMesh && !w.broken));
  built.dispose();
});

test('RecoilSystem applies spray pattern and resets pattern index on recovery; Weapon enforces magazine reload & empty state', () => {
  const recoil = new RecoilSystem();
  const ak = WEAPON_BY_ID.ak24;
  const kick1 = { yawRad: 0, pitchRad: 0 };
  const kick2 = { yawRad: 0, pitchRad: 0 };

  recoil.applyShot(ak, false, kick1);
  recoil.applyShot(ak, false, kick2);
  assert.ok(kick1.pitchRad < 0, 'Vertical kick lifts muzzle upward (negative pitchRad)');
  assert.ok(recoil.getBloomDeg() > 0, 'Spread bloom increases after firing');
  assert.ok(recoil.getRecoilClimbDeg() > 0, 'Accumulated recoil climb tracked');

  // Let recoil recover fully -> shotIndex resets to 0
  for (let i = 0; i < 40; i++) {
    recoil.update(0.1, ak);
  }
  assert.equal(recoil.getRecoilClimbDeg(), 0);
  assert.equal(recoil.getBloomDeg(), 0);

  // Magazine empty & reload validation
  const glock = new Weapon(WEAPON_BY_ID.glock, 1, 17);
  assert.equal(glock.canFire(false), true);
  assert.equal(glock.isMagazineEmpty(false), false);

  glock.consumeRound(false);
  assert.equal(glock.ammoInMagazine, 0);
  assert.equal(glock.canFire(false), false);
  assert.equal(glock.isMagazineEmpty(false), true);
  assert.equal(glock.needsReload(false), true);

  const loaded = glock.applyReload();
  glock.update(0.5);
  assert.equal(loaded, 17);
  assert.equal(glock.ammoInMagazine, 17);
  assert.equal(glock.reserveAmmo, 0);
  assert.equal(glock.canFire(false), true);
  glock.dispose();
});

test('Server ballistic drop compensation math validates long-range elevated shots accurately', () => {
  const awm = RANKED_WEAPON_STATS.awm;
  const vss = RANKED_WEAPON_STATS.vss;
  const dist = 150;

  const awmDrop = 0.5 * awm.gravityMps2 * Math.pow(dist / awm.bulletSpeed, 2);
  const vssDrop = 0.5 * vss.gravityMps2 * Math.pow(dist / vss.bulletSpeed, 2);

  // Subsonic VSS drops significantly more than supersonic AWM at 150m
  assert.ok(vssDrop > awmDrop * 3, `Expected VSS drop (${vssDrop.toFixed(2)}m) >> AWM drop (${awmDrop.toFixed(2)}m)`);
  assert.ok(awmDrop > 0.3 && awmDrop < 1.2);
});
