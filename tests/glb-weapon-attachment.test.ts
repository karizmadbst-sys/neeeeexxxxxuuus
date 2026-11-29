import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import type { AssetManager } from '../src/core/AssetManager';
import { buildGlbHumanoidRig } from '../src/player/GlbHumanoidRig';
import type { PlayerAnimationState, PlayerStateSnapshot } from '../src/player/IPlayerController';
import { PlayerVisuals } from '../src/player/PlayerVisuals';
import type { InstantiatedGlbModel } from '../src/shop/GlbModelCache';

if (typeof (globalThis as { document?: unknown }).document === 'undefined') {
  const noop = () => {};
  const fakeGrad = { addColorStop: noop };
  const fakeCtx = {
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    globalAlpha: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'top',
    fillRect: noop,
    strokeRect: noop,
    clearRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    ellipse: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    fill: noop,
    stroke: noop,
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    fillText: noop,
    createLinearGradient: () => fakeGrad,
    createRadialGradient: () => fakeGrad,
  };
  (globalThis as { document: unknown }).document = {
    createElement: () => ({
      width: 256,
      height: 256,
      getContext: () => fakeCtx,
    }),
  };
}

interface RigStyle {
  prefix: string;
  sideFormat: 'prefix' | 'suffix_upper' | 'suffix_lower';
  flippedForward?: boolean;
  scale?: number;
}

function makeBoneName(base: string, side: 'Left' | 'Right' | null, style: RigStyle): string {
  if (!side) return `${style.prefix}${base}`;
  if (style.sideFormat === 'prefix') {
    return `${style.prefix}${side}${base}`;
  }
  const s = style.sideFormat === 'suffix_upper' ? side[0] : side[0].toLowerCase();
  return `${style.prefix}${base}_${s}`;
}

function buildSyntheticHumanoidGlb(style: RigStyle): {
  model: InstantiatedGlbModel;
  rightHandBone: THREE.Bone;
  hipsBone: THREE.Bone;
} {
  const root = new THREE.Group();
  const s = style.scale ?? 1;
  root.scale.setScalar(s);
  if (style.flippedForward) {
    root.rotation.y = Math.PI;
  }

  const armature = new THREE.Group();
  armature.name = 'Armature';
  root.add(armature);

  const hips = new THREE.Bone();
  hips.name = makeBoneName('Hips', null, style);
  hips.position.set(0, 0.96, 0);
  armature.add(hips);

  const spine = new THREE.Bone();
  spine.name = makeBoneName('Spine', null, style);
  spine.position.set(0, 0.16, 0);
  hips.add(spine);

  const chest = new THREE.Bone();
  chest.name = makeBoneName('Chest', null, style);
  chest.position.set(0, 0.2, 0);
  spine.add(chest);

  const neck = new THREE.Bone();
  neck.name = makeBoneName('Neck', null, style);
  neck.position.set(0, 0.18, 0);
  chest.add(neck);

  const head = new THREE.Bone();
  head.name = makeBoneName('Head', null, style);
  head.position.set(0, 0.12, 0);
  neck.add(head);

  // Arms (+X left or -X right depending on facing; R6 convention: right is -X when facing +Z)
  const makeArm = (side: 'Left' | 'Right') => {
    const sign = side === 'Left' ? 1 : -1;
    const shoulder = new THREE.Bone();
    shoulder.name = makeBoneName('Shoulder', side, style);
    shoulder.position.set(sign * 0.12, 0.12, 0);
    chest.add(shoulder);

    const upperArm = new THREE.Bone();
    upperArm.name = makeBoneName('UpperArm', side, style);
    upperArm.position.set(sign * 0.14, 0, 0);
    shoulder.add(upperArm);

    const forearm = new THREE.Bone();
    forearm.name = makeBoneName('Forearm', side, style);
    forearm.position.set(0, -0.26, 0);
    upperArm.add(forearm);

    const hand = new THREE.Bone();
    hand.name = makeBoneName('Hand', side, style);
    hand.position.set(0, -0.24, 0);
    forearm.add(hand);

    return hand;
  };

  makeArm('Left');
  const rightHand = makeArm('Right');

  const makeLeg = (side: 'Left' | 'Right') => {
    const sign = side === 'Left' ? 1 : -1;
    const thigh = new THREE.Bone();
    thigh.name = makeBoneName('Thigh', side, style);
    thigh.position.set(sign * 0.11, -0.04, 0);
    hips.add(thigh);

    const shin = new THREE.Bone();
    shin.name = makeBoneName('Shin', side, style);
    shin.position.set(0, -0.42, 0);
    thigh.add(shin);

    const foot = new THREE.Bone();
    foot.name = makeBoneName('Foot', side, style);
    foot.position.set(0, -0.4, 0);
    shin.add(foot);
  };

  makeLeg('Left');
  makeLeg('Right');

  // Simple skinned mesh so bones exist cleanly in hierarchy
  const geo = new THREE.BoxGeometry(0.4, 1.75, 0.3);
  const mat = new THREE.MeshStandardMaterial();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, 0.88, 0);
  root.add(mesh);

  root.updateMatrixWorld(true);

  let disposed = false;
  const model: InstantiatedGlbModel = {
    root,
    animations: [],
    boundsSize: new THREE.Vector3(0.7, 1.78, 0.4),
    hasSkeleton: true,
    dispose: () => {
      disposed = true;
      geo.dispose();
      mat.dispose();
    },
  };
  Object.defineProperty(model, '_wasDisposed', { get: () => disposed });

  return { model, rightHandBone: rightHand, hipsBone: hips };
}

function makeStubAssetManager(): AssetManager {
  return {
    createRadialShadowTexture: () => new THREE.Texture(),
  } as unknown as AssetManager;
}

function makeSnapshot(anim: PlayerAnimationState, overrides?: Partial<PlayerStateSnapshot>): PlayerStateSnapshot {
  return {
    position: new THREE.Vector3(0, 0, 0),
    rotation: new THREE.Euler(0, 0, 0, 'YXZ'),
    velocity: new THREE.Vector3(0, 0, 0),
    health: 200,
    maxHealth: 200,
    shield: 50,
    maxShield: 100,
    movementSpeed: 5.2,
    sprintSpeed: 8.6,
    jumpForce: 8.4,
    isAlive: true,
    isSprinting: false,
    isCrouching: false,
    isProne: false,
    isGrounded: true,
    isAiming: false,
    aimPitchRad: 0,
    weaponId: 'scar',
    animationState: anim,
    ...overrides,
  };
}

test('buildGlbHumanoidRig maps Mixamo, Blender, UE, and rotated humanoid skeletons accurately', () => {
  const styles: RigStyle[] = [
    { prefix: 'mixamorig', sideFormat: 'prefix' },
    { prefix: '', sideFormat: 'suffix_upper' },
    { prefix: 'Armature_', sideFormat: 'suffix_lower', flippedForward: true, scale: 0.01 },
  ];

  for (const style of styles) {
    const { model, rightHandBone } = buildSyntheticHumanoidGlb(style);
    const rig = buildGlbHumanoidRig(model.root, model.animations);

    assert.equal(rig.hasRightHandBone, true, `hasRightHandBone failed for ${style.prefix}`);
    assert.equal(rig.hasFullArmIK, true, `hasFullArmIK failed for ${style.prefix}`);
    assert.equal(rig.hasFullLegIK, true, `hasFullLegIK failed for ${style.prefix}`);
    assert.equal(rig.bones.RightHand, rightHandBone);
    assert.ok(rig.bones.Hips, 'Hips mapped');
    assert.ok(rig.bones.Chest, 'Chest mapped');
    assert.ok(rig.bones.RightUpperArm && rig.bones.RightForearm, 'Right arm chain mapped');
    assert.ok(rig.rightHandWorldScale > 0, 'Right hand world scale positive');
    assert.ok(rig.retargetedClips.Idle, 'Idle clip retargeted');
    assert.ok(rig.retargetedClips.Run, 'Run clip retargeted');
    model.dispose();
  }
});

test('GLB character keeps weapon attached to RightHand (never between legs) across movements, ADS, shoot, reload, swap, and rebuildModel', () => {
  const visuals = new PlayerVisuals(makeStubAssetManager());
  const { model, rightHandBone, hipsBone } = buildSyntheticHumanoidGlb({
    prefix: 'mixamorig',
    sideFormat: 'prefix',
  });

  // Apply GLB body directly as PlayerVisuals.setGlbLoadout does once loaded
  (visuals as unknown as { applyGlbBodyInstance: (inst: InstantiatedGlbModel) => void }).applyGlbBodyInstance(model);

  const weaponGroup = new THREE.Group();
  weaponGroup.name = 'weapon_scar';
  weaponGroup.userData.weaponId = 'scar';
  const barrelTip = new THREE.Object3D();
  barrelTip.position.set(0, 0.05, 0.45);
  weaponGroup.add(barrelTip);

  visuals.setWeaponHandlingStats(0.94, 0.29);
  visuals.transitionLoadout(weaponGroup, [], false, 'scar');

  const socket = (visuals as unknown as { weaponSocket: THREE.Object3D }).weaponSocket;
  assert.equal(socket.parent, rightHandBone, 'weaponSocket must be parented directly to GLB RightHand bone');
  assert.equal(weaponGroup.parent, socket, 'weapon mesh must be parented inside weaponSocket');

  // Verify rebuildModel() does NOT self-dispose active glbBodyInstance
  visuals.setModelScale(1.02);
  assert.equal(model.root.parent !== null, true, 'GLB root must remain mounted after rebuildModel');
  assert.equal((model as unknown as { _wasDisposed: boolean })._wasDisposed, false, 'GLB instance must not self-dispose on rebuildModel');
  assert.equal(socket.parent, rightHandBone, 'weaponSocket remains attached to RightHand after rebuildModel');

  const states: Array<{ anim: PlayerAnimationState; extra?: Partial<PlayerStateSnapshot> }> = [
    { anim: 'Idle' },
    { anim: 'Walk', extra: { velocity: new THREE.Vector3(0, 0, 4.5) } },
    { anim: 'Run', extra: { isSprinting: true, velocity: new THREE.Vector3(0, 0, 8.2) } },
    { anim: 'CrouchIdle', extra: { isCrouching: true } },
    { anim: 'CrouchWalk', extra: { isCrouching: true, velocity: new THREE.Vector3(0, 0, 2.8) } },
    { anim: 'ProneIdle', extra: { isProne: true } },
    { anim: 'ProneMove', extra: { isProne: true, velocity: new THREE.Vector3(0, 0, 1.8) } },
    { anim: 'Jump', extra: { isGrounded: false, velocity: new THREE.Vector3(0, 5.2, 4) } },
    { anim: 'Fall', extra: { isGrounded: false, velocity: new THREE.Vector3(0, -6.0, 3) } },
    { anim: 'Land', extra: { isGrounded: true } },
    { anim: 'Idle', extra: { isAiming: true, aimPitchRad: 0.25 } },
    { anim: 'Run', extra: { isAiming: true, isSprinting: true, actionTriggerSeq: 1, activeActionName: 'Shoot' } },
  ];

  const handWorld = new THREE.Vector3();
  const weaponWorld = new THREE.Vector3();
  const hipsWorld = new THREE.Vector3();

  for (let i = 0; i < states.length; i++) {
    const s = states[i];
    const snap = makeSnapshot(s.anim, s.extra);
    visuals.sync(snap, 0.032, (i + 1) * 0.15);
    visuals.root.updateMatrixWorld(true);

    rightHandBone.getWorldPosition(handWorld);
    weaponGroup.getWorldPosition(weaponWorld);
    hipsBone.getWorldPosition(hipsWorld);

    const handDist = weaponWorld.distanceTo(handWorld);
    assert.ok(
      handDist < 0.24,
      `Weapon drifted ${handDist.toFixed(3)}m from RightHand during ${s.anim}`,
    );

    if (s.anim !== 'ProneIdle' && s.anim !== 'ProneMove') {
      // Weapon must not collapse down between the legs below pelvis/groin
      assert.ok(
        weaponWorld.y >= hipsWorld.y - 0.12,
        `Weapon dropped below hips (${weaponWorld.y.toFixed(3)} < ${hipsWorld.y.toFixed(3)}) during ${s.anim}`,
      );
    }
  }

  // Test reload animation + weapon switch preserves RightHand attachment
  visuals.sync(
    makeSnapshot('Idle', {
      activeActionName: 'Reload',
      actionTriggerSeq: 2,
      reloadProgress: 0.5,
      reloadStyle: 'ar',
    }),
    0.05,
    2.0,
  );
  visuals.root.updateMatrixWorld(true);
  rightHandBone.getWorldPosition(handWorld);
  weaponGroup.getWorldPosition(weaponWorld);
  assert.ok(weaponWorld.distanceTo(handWorld) < 0.25, 'Weapon tracks RightHand during reload');

  const pistolGroup = new THREE.Group();
  pistolGroup.name = 'weapon_glock';
  pistolGroup.userData.weaponId = 'glock';
  visuals.setWeaponHandlingStats(0.66, 0.18);
  visuals.transitionLoadout(pistolGroup, [weaponGroup], true, 'glock');
  for (let step = 0; step < 12; step++) {
    visuals.sync(makeSnapshot('Idle', { weaponId: 'glock' }), 0.03, 2.2 + step * 0.03);
  }
  visuals.root.updateMatrixWorld(true);
  assert.equal(socket.parent, rightHandBone);
  assert.equal(pistolGroup.parent, socket, 'New swapped weapon attaches to RightHand weaponSocket');

  visuals.dispose();
});
