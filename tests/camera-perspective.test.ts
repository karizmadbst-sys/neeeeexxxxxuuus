import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { SettingsManager } from '../src/core/SettingsManager';
import type { DeviceProfile, ViewportMetrics } from '../src/core/Types';
import { ControlSettings } from '../src/input/ControlSettings';
import { FirstPersonViewmodel } from '../src/player/FirstPersonViewmodel';
import type { PlayerCollisionWorld, PlayerStateSnapshot } from '../src/player/IPlayerController';
import { PlayerCamera } from '../src/player/PlayerCamera';
import type { R6Customization } from '../src/player/R6CustomizationData';
import { HitDetection } from '../src/weapons/HitDetection';
import { WEAPON_BY_ID, WEAPON_LIST } from '../src/weapons/WeaponData';

function ensureStoragePolyfill(): void {
  if (typeof (globalThis as Record<string, unknown>).localStorage === 'undefined') {
    const store = new Map<string, string>();
    (globalThis as Record<string, unknown>).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => {
        store.clear();
      },
      key: (idx: number) => Array.from(store.keys())[idx] ?? null,
      get length() {
        return store.size;
      },
    };
  }
}

function makeMetrics(width = 1280, height = 720): ViewportMetrics {
  return {
    width,
    height,
    dpr: 1,
    aspectRatio: width / height,
    orientation: width >= height ? 'landscape' : 'portrait',
    aspectBand: 'standard',
    isTouchPrimary: false,
    safeArea: { top: 0, right: 0, bottom: 0, left: 0 },
  };
}

function makeDeviceProfile(): DeviceProfile {
  return {
    category: 'desktop',
    performanceTier: 'high',
    hasTouch: false,
    coarsePointer: false,
    hardwareConcurrency: 8,
    deviceMemoryGb: 8,
    maxTouchPoints: 0,
    recommendedQuality: 'high',
    recommendedFps: 60,
    maxRefreshHz: 120,
    supportedFpsOptions: [30, 60, 90, 120],
  };
}

function makeCollisionWorld(meshes: THREE.Object3D[] = []): PlayerCollisionWorld {
  return {
    resolvePlayerCylinder: (x, y, z) => ({ x, y, z, grounded: true }),
    getGroundHeightAt: () => 0,
    getCameraCollisionMeshes: () => meshes,
    updateFrustum: () => {},
  };
}

function makeSnapshot(overrides: Partial<PlayerStateSnapshot> = {}): PlayerStateSnapshot {
  return {
    position: new THREE.Vector3(),
    rotation: new THREE.Euler(),
    velocity: new THREE.Vector3(),
    movementSpeed: 5,
    sprintSpeed: 7.5,
    jumpForce: 6,
    health: 200,
    maxHealth: 200,
    shield: 50,
    maxShield: 100,
    isAlive: true,
    isSprinting: false,
    isCrouching: false,
    isProne: false,
    isGrounded: true,
    isAiming: false,
    aimPitch: 0,
    ...overrides,
  };
}

test('PlayerCamera defaults to TPS and smoothly transitions between TPS and FPS', () => {
  const cam = new PlayerCamera(makeMetrics());
  const world = makeCollisionWorld();
  const playerPos = new THREE.Vector3(0, 0, 0);

  assert.equal(cam.getPerspective(), 'tps');
  assert.equal(cam.getFpsBlend(), 0);
  assert.equal(cam.isFirstPersonCamera(), false);
  assert.equal(cam.shouldHidePlayerMesh(), false);

  cam.snapToPlayer(playerPos);
  const tpsStartZ = cam.camera.position.z;
  assert.ok(tpsStartZ > 2.0, `Expected TPS camera behind player (+Z), got ${tpsStartZ}`);

  const toggled = cam.togglePerspective();
  assert.equal(toggled, 'fps');
  assert.equal(cam.isFirstPersonCamera(), true);

  // Smooth transition: single step increases fpsBlend partially rather than snapping to 1 instantly
  cam.update(0.05, playerPos, false, world, false, false, false, false);
  const midBlend = cam.getFpsBlend();
  assert.ok(midBlend > 0.05 && midBlend < 0.99, `Expected smooth fpsBlend transition, got ${midBlend}`);

  // Converge fully to FPS
  for (let i = 0; i < 60; i++) {
    cam.update(0.016, playerPos, false, world, false, false, false, false);
  }
  assert.ok(cam.getFpsBlend() > 0.98, `Expected fpsBlend ~ 1, got ${cam.getFpsBlend()}`);
  assert.equal(cam.shouldHidePlayerMesh(), true);
  assert.ok(cam.camera.near <= 0.04, `Expected tight near plane in FPS, got ${cam.camera.near}`);
  assert.ok(
    Math.hypot(cam.camera.position.x - playerPos.x, cam.camera.position.z - playerPos.z) < 0.15,
    'FPS camera must sit centered over player eye pivot',
  );
  assert.ok(
    cam.camera.position.y > 1.38 && cam.camera.position.y < 1.55,
    `FPS standing eye height ~1.46m, got ${cam.camera.position.y}`,
  );

  // Crouch and prone adjust FPS eye height accurately
  for (let i = 0; i < 60; i++) {
    cam.update(0.016, playerPos, false, world, true, false, false, false);
  }
  assert.ok(
    cam.camera.position.y > 1.0 && cam.camera.position.y < 1.18,
    `FPS crouch eye height ~1.09m, got ${cam.camera.position.y}`,
  );

  for (let i = 0; i < 60; i++) {
    cam.update(0.016, playerPos, false, world, false, false, false, true);
  }
  assert.ok(
    cam.camera.position.y > 0.45 && cam.camera.position.y < 0.60,
    `FPS prone eye height ~0.52m, got ${cam.camera.position.y}`,
  );

  // Toggle back to TPS restores player mesh visibility
  cam.togglePerspective();
  for (let i = 0; i < 60; i++) {
    cam.update(0.016, playerPos, false, world, false, false, false, false);
  }
  assert.equal(cam.getPerspective(), 'tps');
  assert.equal(cam.shouldHidePlayerMesh(), false);
  assert.ok(cam.camera.position.z > 2.5, 'TPS camera returns behind player');

  cam.dispose();
});

test('PlayerCamera TPS over-the-shoulder supports adjustable distance, height, and smooth left/right swap', () => {
  const cam = new PlayerCamera(makeMetrics());
  const world = makeCollisionWorld();
  const playerPos = new THREE.Vector3(0, 0, 0);

  cam.setTpsCameraConfig({ distance: 9.0, heightOffset: 1.5, shoulderSide: 'right' }, true);
  cam.snapToPlayer(playerPos);
  const clampedRightPos = cam.camera.position.clone();
  assert.ok(clampedRightPos.x > 0.25, `Right shoulder should offset +X when facing -Z, got ${clampedRightPos.x}`);
  assert.ok(clampedRightPos.z <= 6.1 && clampedRightPos.z >= 5.0, `TPS distance must clamp to <= 6.0m, got ${clampedRightPos.z}`);

  // Raise vs lower TPS height offset
  cam.setTpsCameraConfig({ distance: 3.65, heightOffset: 0.45, shoulderSide: 'right' }, true);
  cam.snapToPlayer(playerPos);
  const highY = cam.camera.position.y;

  cam.setTpsCameraConfig({ distance: 3.65, heightOffset: -0.25, shoulderSide: 'right' }, true);
  cam.snapToPlayer(playerPos);
  const lowY = cam.camera.position.y;
  assert.ok(highY - lowY > 0.55, `Expected TPS height offset to move camera vertically (${lowY} vs ${highY})`);

  // Swap shoulder smoothly from right (+X) to left (-X)
  const swapped = cam.swapTpsShoulder();
  assert.equal(swapped, 'left');
  cam.update(0.032, playerPos, false, world, false, false, false, false);
  assert.ok(cam.camera.position.x < clampedRightPos.x, 'Shoulder swap must move X toward left shoulder');
  for (let i = 0; i < 60; i++) {
    cam.update(0.016, playerPos, false, world, false, false, false, false);
  }
  assert.ok(cam.camera.position.x < -0.25, `Left shoulder should settle on -X, got ${cam.camera.position.x}`);

  cam.dispose();
});

test('PlayerCamera prevents wall clipping in both TPS shoulders, preserves airborne TPS framing, and aligns aim ray', () => {
  const cam = new PlayerCamera(makeMetrics());
  const wallGeo = new THREE.BoxGeometry(8, 5, 0.5);
  const wallMat = new THREE.MeshBasicMaterial();
  const backWall = new THREE.Mesh(wallGeo, wallMat);
  backWall.position.set(0, 1.5, 1.4); // 1.4m behind player; front surface at z = 1.15
  backWall.updateMatrixWorld(true);

  const world = makeCollisionWorld([backWall]);
  const playerPos = new THREE.Vector3(0, 0, 0);

  cam.setPerspective('tps', true);
  cam.setTpsCameraConfig({ distance: 4.5, heightOffset: 0, shoulderSide: 'right' }, true);
  cam.snapToPlayer(playerPos);
  for (let i = 0; i < 30; i++) {
    cam.update(0.016, playerPos, false, world, false, false, false, false);
  }
  assert.ok(
    cam.camera.position.z < 1.15,
    `Right-shoulder TPS camera must stop in front of back wall (z < 1.15), got ${cam.camera.position.z}`,
  );

  cam.setTpsCameraConfig({ shoulderSide: 'left' }, true);
  for (let i = 0; i < 30; i++) {
    cam.update(0.016, playerPos, false, world, false, false, false, false);
  }
  assert.ok(
    cam.camera.position.z < 1.15,
    `Left-shoulder TPS camera must stop in front of back wall (z < 1.15), got ${cam.camera.position.z}`,
  );

  // Airborne drop pulls out of FPS cleanly without losing perspective preference
  cam.setPerspective('fps', true);
  assert.equal(cam.getPerspective(), 'fps');
  for (let i = 0; i < 40; i++) {
    cam.updateAirborne(0.016, i * 0.016, new THREE.Vector3(0, 120, 0), 'freefall', 45, world);
  }
  assert.equal(cam.getPerspective(), 'fps', 'Airborne phase should preserve user perspective setting');
  assert.equal(cam.shouldHidePlayerMesh(), false, 'Airborne drop should show third-person character');

  // Aim ray matches camera origin and world direction
  cam.setPerspective('fps', true);
  for (let i = 0; i < 20; i++) {
    cam.update(0.016, playerPos, false, makeCollisionWorld(), false, false, false, false);
  }
  const rayOrig = new THREE.Vector3();
  const rayDir = new THREE.Vector3();
  const camWorldDir = new THREE.Vector3();
  cam.getAimRay(rayOrig, rayDir);
  cam.camera.getWorldDirection(camWorldDir);
  assert.ok(rayOrig.distanceTo(cam.camera.position) < 0.001, 'getAimRay origin must match camera position');
  assert.ok(rayDir.distanceTo(camWorldDir) < 0.001, 'getAimRay direction must match camera forward');

  // FPS eye-camera wall clearance pushes back cleanly when world.getSafeCameraDistance reports a close wall ahead (-Z)
  const frontSafeWorld: PlayerCollisionWorld = {
    ...makeCollisionWorld(),
    getSafeCameraDistance: (_orig, dir, maxDist) => (dir.z < -0.5 ? 0.14 : maxDist),
  };
  for (let i = 0; i < 5; i++) {
    cam.update(0.016, playerPos, false, frontSafeWorld, false, false, false, false);
  }
  assert.ok(
    cam.camera.position.z > playerPos.z + 0.05,
    `FPS eye camera should pull back from close front wall, got z=${cam.camera.position.z}`,
  );

  wallGeo.dispose();
  wallMat.dispose();
  cam.dispose();
});

test('FirstPersonViewmodel renders arms and weapons in FPS and ADS/optics, hides in orbit, tucks near walls, and aligns anchors', () => {
  const vm = new FirstPersonViewmodel();
  const camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.035, 1000);
  camera.position.set(0, 1.62, 0);
  camera.lookAt(0, 1.62, -10);
  camera.updateMatrixWorld(true);

  const custom: R6Customization = {
    bodyProfile: 'classic',
    skinId: 'amber',
    hairId: 'short',
    hairColorHex: '#111827',
    topId: 'tactical',
    bottomId: 'cargo',
    shoesId: 'boots',
    faceId: 'determined',
    armorId: 'none',
    accessoryId: 'none',
    petId: 'none',
    petEnabled: false,
  };
  vm.syncAppearance(custom, '#38bdf8');

  const scar = WEAPON_BY_ID.scar;
  const awm = WEAPON_BY_ID.awm;
  const emptyWorld = makeCollisionWorld();
  const baseParams = {
    delta: 0.016,
    elapsed: 0.5,
    camera,
    fpsBlend: 1,
    scopeBlend: 0,
    isScopedOpticOverlay: false,
    isAiming: false,
    isSprinting: false,
    isCrouching: false,
    isProne: false,
    isGrounded: true,
    isAlive: true,
    isEmoting: false,
    isHealing: false,
    isZiplining: false,
    isVaulting: false,
    isSitting: false,
    isOrbitCamera: false,
    isAirborne: false,
    isReloading: false,
    reloadProgress: 0,
    isSwitchingWeapon: false,
    snapshot: makeSnapshot(),
    weaponDef: scar,
    weaponSkin: null,
    world: emptyWorld,
  };

  vm.update(baseParams);
  assert.equal(vm.isActiveAndVisible(), true, 'Viewmodel should be visible in grounded FPS mode');

  const muzzle = new THREE.Vector3();
  const eject = new THREE.Vector3();
  assert.equal(vm.getMuzzleWorldPosition(muzzle, camera), true);
  assert.equal(vm.getEjectionWorldPosition(eject, camera), true);

  const camForward = new THREE.Vector3();
  camera.getWorldDirection(camForward);
  const toMuzzle = muzzle.clone().sub(camera.position);
  assert.ok(camForward.dot(toMuzzle) > 0.1, 'FPS muzzle anchor must sit ahead of FPS camera');

  // Weapon and hands MUST remain visible during ADS/scoping and align SightAnchor to camera center across ALL firearms!
  const camRight = new THREE.Vector3();
  const camUp = new THREE.Vector3();
  camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
  camUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
  const sightWorld = new THREE.Vector3();

  const sightRaycaster = new THREE.Raycaster();
  sightRaycaster.near = 0.01;
  sightRaycaster.far = 2.0;

  for (const weaponDef of WEAPON_LIST) {
    if (weaponDef.type === 'MELEE') continue;
    for (let i = 0; i < 45; i++) {
      vm.update({
        ...baseParams,
        delta: 0.02,
        weaponDef,
        isAiming: true,
        isScopedOpticOverlay: true,
        scopeBlend: 1,
      });
    }
    assert.equal(
      vm.isActiveAndVisible(),
      true,
      `Weapon and hands must stay visible during ADS/scoped view for ${weaponDef.id} (${weaponDef.type})`,
    );
    assert.equal(vm.getSightWorldPosition(sightWorld, camera), true);
    const offset = sightWorld.clone().sub(camera.position);
    const errX = Math.abs(offset.dot(camRight));
    const errY = Math.abs(offset.dot(camUp));
    const depthZ = offset.dot(camForward);
    assert.ok(errX < 0.004, `ADS horizontal sight error for ${weaponDef.id} should be < 4mm, got ${errX}`);
    assert.ok(errY < 0.004, `ADS vertical sight error for ${weaponDef.id} should be < 4mm, got ${errY}`);
    assert.ok(depthZ > 0.06 && depthZ < 0.4, `ADS sight eye relief for ${weaponDef.id} out of range: ${depthZ}`);

    // Verify ZERO opaque weapon or hand meshes obstruct the center line of sight through the scope/sights
    sightRaycaster.set(camera.position, camForward);
    const hits = sightRaycaster.intersectObject(vm.root, true);
    const opaqueHits = hits.filter((h) => {
      const m = h.object as THREE.Mesh;
      const mat = Array.isArray(m.material) ? m.material[0] : m.material;
      return !(mat && (mat as THREE.Material).transparent);
    });
    assert.equal(
      opaqueHits.length,
      0,
      `Center sightline for ${weaponDef.id} must be completely unobstructed by opaque weapon/hand geometry (hit ${opaqueHits.map((h) => h.object.name || h.object.type).join(', ')})`,
    );
  }

  // TPS player pressing AIM smoothly brings up first-person weapon aiming view
  vm.update({
    ...baseParams,
    fpsBlend: 0,
    scopeBlend: 0.65,
    isAiming: true,
    isScopedOpticOverlay: true,
    weaponDef: awm,
  });
  assert.equal(vm.isActiveAndVisible(), true, 'TPS ADS should show first-person aiming weapon & scope');

  vm.update({
    ...baseParams,
    isOrbitCamera: true,
  });
  assert.equal(vm.isActiveAndVisible(), false, 'Viewmodel should hide in ORBIT camera');

  // Wall proximity triggers viewmodel pullback without error
  const frontWallGeo = new THREE.BoxGeometry(3, 3, 0.2);
  const frontWallMat = new THREE.MeshBasicMaterial();
  const frontWall = new THREE.Mesh(frontWallGeo, frontWallMat);
  frontWall.position.set(0, 1.62, -0.42);
  frontWall.updateMatrixWorld(true);
  const wallWorld = makeCollisionWorld([frontWall]);

  vm.update({ ...baseParams, world: emptyWorld });
  const clearMuzzle = new THREE.Vector3();
  vm.getMuzzleWorldPosition(clearMuzzle, camera);
  for (let i = 0; i < 25; i++) {
    vm.update({ ...baseParams, delta: 0.04, world: wallWorld });
  }
  const tuckedMuzzle = new THREE.Vector3();
  vm.getMuzzleWorldPosition(tuckedMuzzle, camera);
  assert.ok(
    tuckedMuzzle.distanceTo(camera.position) < clearMuzzle.distanceTo(camera.position),
    'Viewmodel should pull weapon back when facing a close wall',
  );

  frontWallGeo.dispose();
  frontWallMat.dispose();
  vm.dispose();
});

test('SettingsManager clamps FPS/TPS camera settings and ControlSettings registers perspective/shoulder keybinds', () => {
  ensureStoragePolyfill();
  localStorage.clear();

  const settingsMgr = new SettingsManager(makeDeviceProfile());
  const controls = new ControlSettings();

  assert.equal(settingsMgr.getSettings().controls.cameraPerspective, 'tps');
  assert.equal(settingsMgr.getSettings().controls.tpsShoulderSide, 'right');
  assert.equal(controls.getBinding('togglePerspective'), 'KeyT');
  assert.equal(controls.getBinding('swapShoulder'), 'KeyY');

  settingsMgr.update({
    controls: {
      cameraPerspective: 'fps',
      tpsDistance: 12.0,
      tpsHeightOffset: -2.0,
      tpsShoulderSide: 'left',
    },
  });

  const updated = settingsMgr.getSettings().controls;
  assert.equal(updated.cameraPerspective, 'fps');
  assert.equal(updated.tpsDistance, 6.0);
  assert.equal(updated.tpsHeightOffset, -0.25);
  assert.equal(updated.tpsShoulderSide, 'left');

  // Verify HitDetection crosshair check respects nearDist in FPS mode even close to camera
  const hitDetection = new HitDetection();
  const bodyGeo = new THREE.BoxGeometry(0.8, 1.4, 0.8);
  const headGeo = new THREE.BoxGeometry(0.4, 0.4, 0.4);
  const targetMat = new THREE.MeshBasicMaterial();
  const bodyMesh = new THREE.Mesh(bodyGeo, targetMat);
  bodyMesh.position.set(0, 1.0, -2);
  bodyMesh.updateMatrixWorld(true);
  const headMesh = new THREE.Mesh(headGeo, targetMat);
  headMesh.position.set(0, 1.65, -2);
  headMesh.updateMatrixWorld(true);

  hitDetection.registerTarget({
    id: 'enemy-1',
    name: 'Enemy',
    headMesh,
    bodyMesh,
    isAlive: true,
    shield: 0,
    health: 100,
    damageReductionPct: 0,
    applyHitDamage: () => {},
  });
  assert.equal(
    hitDetection.hasEnemyInCrosshair(new THREE.Vector3(0, 1.46, 0), new THREE.Vector3(0, 0, -1), 100, 0.15),
    true,
  );

  bodyGeo.dispose();
  headGeo.dispose();
  targetMat.dispose();
  settingsMgr.dispose();
  controls.dispose();
});

test('All arsenal firearms support unified scope zoom with sniper optical priority and zero scope camera sway', () => {
  for (const weapon of WEAPON_LIST) {
    if (weapon.type === 'MELEE') {
      assert.equal(weapon.scope, undefined, `${weapon.id} melee weapon should not define firearm optics`);
      continue;
    }
    assert.ok(weapon.scope, `${weapon.id} (${weapon.type}) must define a scope configuration`);
    assert.ok(weapon.scope.defaultZoom >= 1.25, `${weapon.id} defaultZoom must zoom smoothly`);
    if (weapon.type === 'SNIPER') {
      assert.ok(weapon.scope.defaultZoom >= 4, `Sniper ${weapon.id} must have strong optical zoom >= 4x`);
    } else {
      assert.ok(weapon.scope.defaultZoom <= 2.5, `Non-sniper ${weapon.id} should use balanced ADS zoom`);
    }
  }

  const cam = new PlayerCamera(makeMetrics());
  const world = makeCollisionWorld();
  const playerPos = new THREE.Vector3(0, 0, 0);
  cam.setScopeTargetZoom(6.0);
  cam.snapToPlayer(playerPos);

  for (let i = 0; i < 30; i++) {
    cam.update(0.016, playerPos, false, world, false, true, false, false);
  }
  assert.equal(cam.shouldHidePlayerMesh(), true, 'TPS mesh must hide while scoped so weapon never blocks scope');
  assert.equal(cam.isFirstPersonScoped(), true);

  const yawBefore = cam.getYaw();
  const pitchBefore = cam.getPitch();
  for (let i = 0; i < 40; i++) {
    cam.update(0.016, playerPos, false, world, false, true, false, false);
  }
  assert.ok(Math.abs(cam.getYaw() - yawBefore) < 0.0001, 'Scoped camera yaw must remain stable without sway drift');
  assert.ok(Math.abs(cam.getPitch() - pitchBefore) < 0.0001, 'Scoped camera pitch must remain stable without sway drift');

  cam.dispose();
});
