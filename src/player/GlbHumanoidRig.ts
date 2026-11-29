import * as THREE from 'three';
import {
  getR6AnimationClips,
  R6_HIPS_REST_Y,
  type R6BoneName,
} from '../characters/R6AnimationClips';
import type { PlayerAnimationState } from './IPlayerController';

export type HumanoidBoneMap = Partial<Record<R6BoneName, THREE.Bone>>;

export interface GlbHumanoidRigData {
  bones: HumanoidBoneMap;
  /** Offset rotation mapping R6 canonical convention -> GLB bone world frame in rest pose: Q_glb = Q_r6 * offset */
  restOffsets: Partial<Record<R6BoneName, THREE.Quaternion>>;
  /** R6 alignment world rotation of each GLB bone in its bind/rest pose (used for retargeting). */
  r6AlignWorldQuats: Partial<Record<R6BoneName, THREE.Quaternion>>;
  /** Scalar world scale of the right hand bone inside root (for weaponSocket scale compensation). */
  rightHandWorldScale: number;
  /** Proportional scale of the GLB hand relative to R6 hand (used for palm offset). */
  rightHandPalmScale: number;
  /** Scalar world scale of the chest bone inside root (for back holster / backpack overlays). */
  chestWorldScale: number;
  /** Rest local Y height of Hips relative to root ground plane (in root world meters). */
  hipsRestWorldY: number;
  /** Rest local position of Hips in its parent frame. */
  hipsRestLocalPos: THREE.Vector3;
  /** Inverse of right hand rest offset quaternion to orient weaponSocket in GLB hand space. */
  rightHandSocketLocalQuat: THREE.Quaternion;
  /** Fallback local position if no rightHandBone was found (attached to chest or glbBodyGroup). */
  hasRightHandBone: boolean;
  hasFullArmIK: boolean;
  hasFullLegIK: boolean;
  retargetedClips: Partial<Record<PlayerAnimationState, THREE.AnimationClip>>;
  nativeClips: Partial<Record<PlayerAnimationState, THREE.AnimationClip>>;
}

const R6_PARENT_MAP: Record<R6BoneName, R6BoneName | null> = {
  Hips: null,
  Spine: 'Hips',
  Chest: 'Spine',
  Neck: 'Chest',
  Head: 'Neck',
  LeftShoulder: 'Chest',
  LeftUpperArm: 'LeftShoulder',
  LeftForearm: 'LeftUpperArm',
  LeftHand: 'LeftForearm',
  RightShoulder: 'Chest',
  RightUpperArm: 'RightShoulder',
  RightForearm: 'RightUpperArm',
  RightHand: 'RightForearm',
  LeftThigh: 'Hips',
  LeftShin: 'LeftThigh',
  LeftFoot: 'LeftShin',
  RightThigh: 'Hips',
  RightShin: 'RightThigh',
  RightFoot: 'RightShin',
};

const FINGER_OR_TOE_RE =
  /(thumb|index|middle|ring|pinky|little|finger|metacarpal|phalanx|carpal|toe|toes|ball|heel|end|nub|leaf|twist|roll|helper)/i;

const PREFIX_STRIP_RE =
  /^(mixamorig\d*[:_.-]?|bip\d*[:_.\s-]?|j_bip_?[clr]?_?|j_sec_?|armature[:_./-]?|character[:_./-]?|avatar[:_./-]?|cc_base_?|valvebiped_?|def[-_.]|org[-_.]|mch[-_.]|rig[:_./-]+)/i;

function normalizeBoneTokens(rawName: string): {
  cleaned: string;
  compact: string;
  side: 'left' | 'right' | null;
} {
  let s = rawName.trim();
  // Strip repeated leading rig namespace prefixes
  for (let i = 0; i < 3; i++) {
    const next = s.replace(PREFIX_STRIP_RE, '');
    if (next === s) break;
    s = next;
  }
  const lower = s.toLowerCase();

  let side: 'left' | 'right' | null = null;
  if (
    /(^|[^a-z])(left|lt|l)([^a-z]|$)/i.test(lower) ||
    /^(left|l_)/i.test(lower) ||
    /(left|[._-]l)$/i.test(lower) ||
    /j_bip_l_/i.test(rawName) ||
    /bip\d*[\s_.-]*l[\s_.-]/i.test(rawName)
  ) {
    side = 'left';
  }
  if (
    /(^|[^a-z])(right|rt|r)([^a-z]|$)/i.test(lower) ||
    /^(right|r_)/i.test(lower) ||
    /(right|[._-]r)$/i.test(lower) ||
    /j_bip_r_/i.test(rawName) ||
    /bip\d*[\s_.-]*r[\s_.-]/i.test(rawName)
  ) {
    // Prefer explicit right/left words if both tokens happened to appear
    if (lower.includes('left') && !lower.includes('right')) {
      side = 'left';
    } else {
      side = 'right';
    }
  }

  const cleaned = lower
    .replace(/(^|[^a-z])(left|right|lt|rt|l|r)([^a-z]|$)/g, ' ')
    .replace(/[\d:._/-]+/g, ' ')
    .trim();
  const compact = lower.replace(/[^a-z0-9]/g, '');

  return { cleaned, compact, side };
}

function classifyBoneSlot(bone: THREE.Bone): R6BoneName | null {
  const raw = bone.name;
  const { cleaned, compact, side } = normalizeBoneTokens(raw);
  const words = cleaned.split(/\s+/).filter(Boolean);
  const joined = words.join('');

  if (FINGER_OR_TOE_RE.test(raw)) {
    // Never mistake fingers/toes/twist helpers for primary limbs
    return null;
  }

  // Spine / Torso / Head
  if (/^(hips|pelvis|hip|rootmotion)$/.test(joined) || compact === 'mixamorighips') {
    return 'Hips';
  }
  if (/^(upperchest|chest|torso|ribcage|spine2|spine02|spine3|spine03|spinec|spineb)$/.test(joined) || /(upperchest|chest|spine2|spine02)/.test(compact)) {
    return 'Chest';
  }
  if (/^(spine|spine1|spine01|abdomen|waist|lowerback|spinea)$/.test(joined) || /(^spine1?$|^spine01$)/.test(compact)) {
    return 'Spine';
  }
  if (/^(neck|neck01|neck1)$/.test(joined) || /neck/.test(compact)) {
    return 'Neck';
  }
  if (/^(head|skull)$/.test(joined) || /^head(01)?$/.test(compact)) {
    return 'Head';
  }

  // Sided limbs
  const isLeft = side === 'left';
  const isRight = side === 'right';
  if (!isLeft && !isRight) return null;

  if (/^(clavicle|shoulder|collar|clav)$/.test(joined) || /(clavicle|shoulder|collar)/.test(compact)) {
    return isLeft ? 'LeftShoulder' : 'RightShoulder';
  }
  if (/^(upperarm|uparm|arm|humerus|shldr)$/.test(joined) || /(upperarm|uparm|arm[lr]?$)/.test(compact)) {
    if (!/(fore|lower|lo)/.test(compact)) {
      return isLeft ? 'LeftUpperArm' : 'RightUpperArm';
    }
  }
  if (/^(forearm|lowerarm|loarm|elbow|ulna)$/.test(joined) || /(forearm|lowerarm|loarm)/.test(compact)) {
    return isLeft ? 'LeftForearm' : 'RightForearm';
  }
  if (/^(hand|wrist|palm)$/.test(joined) || /(hand|wrist)/.test(compact)) {
    return isLeft ? 'LeftHand' : 'RightHand';
  }
  if (/^(thigh|upleg|upperleg|femur|hip)$/.test(joined) || /(thigh|upleg|upperleg)/.test(compact)) {
    return isLeft ? 'LeftThigh' : 'RightThigh';
  }
  if (/^(shin|calf|lowerleg|loleg|leg|knee|tibia)$/.test(joined) || /(shin|calf|lowerleg|loleg)/.test(compact)) {
    return isLeft ? 'LeftShin' : 'RightShin';
  }
  if (/^(foot|ankle)$/.test(joined) || /(foot|ankle)/.test(compact)) {
    return isLeft ? 'LeftFoot' : 'RightFoot';
  }
  return null;
}

function isDescendantOf(node: THREE.Object3D, ancestor: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = node.parent;
  while (cur) {
    if (cur === ancestor) return true;
    cur = cur.parent;
  }
  return false;
}

function findPrimaryBoneChainChild(bone: THREE.Bone): THREE.Bone | null {
  let best: THREE.Bone | null = null;
  let bestDist = 0.008;
  const wp = new THREE.Vector3();
  const cp = new THREE.Vector3();
  bone.getWorldPosition(wp);
  for (let i = 0; i < bone.children.length; i++) {
    const ch = bone.children[i];
    if (!(ch as THREE.Bone).isBone) continue;
    ch.getWorldPosition(cp);
    const d = wp.distanceTo(cp);
    if (d > bestDist && !FINGER_OR_TOE_RE.test(ch.name)) {
      bestDist = d;
      best = ch as THREE.Bone;
    }
  }
  if (best) return best;
  for (let i = 0; i < bone.children.length; i++) {
    const ch = bone.children[i];
    if ((ch as THREE.Bone).isBone) return ch as THREE.Bone;
  }
  return null;
}

function findHandFingerDirectionWorld(
  hand: THREE.Bone,
  fallbackDir: THREE.Vector3,
): { dir: THREE.Vector3; avgDist: number } {
  const handPos = new THREE.Vector3();
  hand.getWorldPosition(handPos);
  const sumDir = new THREE.Vector3();
  const cp = new THREE.Vector3();
  let count = 0;
  let totalDist = 0;

  for (let i = 0; i < hand.children.length; i++) {
    const ch = hand.children[i];
    if (!(ch as THREE.Bone).isBone) continue;
    // Prefer middle/index/ring metacarpals/proximal or generic hand end over thumb for finger axis
    if (/thumb/i.test(ch.name)) continue;
    ch.getWorldPosition(cp);
    const diff = cp.sub(handPos);
    const d = diff.length();
    if (d > 0.005) {
      sumDir.addScaledVector(diff, 1 / d);
      totalDist += d;
      count++;
    }
  }
  if (count > 0 && sumDir.lengthSq() > 1e-4) {
    sumDir.normalize();
    return { dir: sumDir, avgDist: totalDist / count };
  }
  return { dir: fallbackDir.clone().normalize(), avgDist: 0.08 };
}

function makeBasisFromDownAndFront(
  downWorldDir: THREE.Vector3,
  frontHintWorldDir: THREE.Vector3,
): THREE.Quaternion {
  const y = downWorldDir.clone().normalize().negate();
  const z = frontHintWorldDir.clone();
  z.addScaledVector(y, -z.dot(y));
  if (z.lengthSq() < 1e-4) {
    z.set(0, 1, 0).addScaledVector(y, -y.y);
    if (z.lengthSq() < 1e-4) {
      z.set(1, 0, 0).addScaledVector(y, -y.x);
    }
  }
  z.normalize();
  const x = new THREE.Vector3().crossVectors(y, z).normalize();
  z.crossVectors(x, y).normalize();
  const m = new THREE.Matrix4().makeBasis(x, y, z);
  return new THREE.Quaternion().setFromRotationMatrix(m);
}

function scalarWorldScale(obj: THREE.Object3D): number {
  const s = new THREE.Vector3();
  obj.getWorldScale(s);
  const avg = (Math.abs(s.x) + Math.abs(s.y) + Math.abs(s.z)) / 3;
  return avg > 1e-4 ? avg : 1;
}

function classifyGlbClipState(name: string): PlayerAnimationState | null {
  const lower = name.toLowerCase().trim();
  if (/crouch.*walk|crouch.*move/.test(lower)) return 'CrouchWalk';
  if (/crouch/.test(lower)) return 'CrouchIdle';
  if (/prone.*move|crawl/.test(lower)) return 'ProneMove';
  if (/prone/.test(lower)) return 'ProneIdle';
  if (/sprint|run/.test(lower)) return 'Run';
  if (/walk/.test(lower)) return 'Walk';
  if (/jump/.test(lower)) return 'Jump';
  if (/fall/.test(lower)) return 'Fall';
  if (/land/.test(lower)) return 'Land';
  if (/reload/.test(lower)) return 'Reload';
  if (/shoot|fire/.test(lower)) return 'Shoot';
  if (/death|die/.test(lower)) return 'Death';
  if (/idle|stand|breath/.test(lower)) return 'Idle';
  return null;
}

export function buildGlbHumanoidRig(
  root: THREE.Group,
  originalAnimations: readonly THREE.AnimationClip[],
): GlbHumanoidRigData {
  // Ensure bind pose before measuring rest bone directions
  root.traverse((obj) => {
    const sm = obj as THREE.SkinnedMesh;
    if (sm.isSkinnedMesh && sm.skeleton) {
      sm.skeleton.pose();
    }
  });
  root.updateMatrixWorld(true);

  const allBones: THREE.Bone[] = [];
  root.traverse((obj) => {
    if ((obj as THREE.Bone).isBone) {
      allBones.push(obj as THREE.Bone);
    }
  });

  const bones: HumanoidBoneMap = {};
  const spineCandidates: THREE.Bone[] = [];
  for (let i = 0; i < allBones.length; i++) {
    const b = allBones[i];
    const slot = classifyBoneSlot(b);
    if (!slot) continue;
    if (slot === 'Spine') {
      spineCandidates.push(b);
      if (!bones.Spine) bones.Spine = b;
    } else if (!bones[slot]) {
      bones[slot] = b;
    }
  }

  // Handle Mixamo Spine / Spine1 / Spine2 hierarchy: highest spine child becomes Chest if Chest wasn't named Chest
  if (spineCandidates.length >= 2 && !bones.Chest) {
    bones.Spine = spineCandidates[0];
    bones.Chest = spineCandidates[spineCandidates.length - 1];
  } else if (spineCandidates.length >= 2 && bones.Chest) {
    bones.Spine = spineCandidates[0];
  }

  // Structural fallback: fill missing arm/leg chain bones via hierarchy walk
  if (bones.RightUpperArm && !bones.RightForearm) {
    bones.RightForearm = findPrimaryBoneChainChild(bones.RightUpperArm) ?? undefined;
  }
  if (bones.RightForearm && !bones.RightHand) {
    bones.RightHand = findPrimaryBoneChainChild(bones.RightForearm) ?? undefined;
  }
  if (bones.LeftUpperArm && !bones.LeftForearm) {
    bones.LeftForearm = findPrimaryBoneChainChild(bones.LeftUpperArm) ?? undefined;
  }
  if (bones.LeftForearm && !bones.LeftHand) {
    bones.LeftHand = findPrimaryBoneChainChild(bones.LeftForearm) ?? undefined;
  }
  if (bones.RightThigh && !bones.RightShin) {
    bones.RightShin = findPrimaryBoneChainChild(bones.RightThigh) ?? undefined;
  }
  if (bones.RightShin && !bones.RightFoot) {
    bones.RightFoot = findPrimaryBoneChainChild(bones.RightShin) ?? undefined;
  }
  if (bones.LeftThigh && !bones.LeftShin) {
    bones.LeftShin = findPrimaryBoneChainChild(bones.LeftThigh) ?? undefined;
  }
  if (bones.LeftShin && !bones.LeftFoot) {
    bones.LeftFoot = findPrimaryBoneChainChild(bones.LeftShin) ?? undefined;
  }

  // Fallback anatomical X detection if bones weren't named with side or had generic names
  if (!bones.RightHand && !bones.LeftHand && bones.Chest) {
    const chestPos = new THREE.Vector3();
    bones.Chest.getWorldPosition(chestPos);
    for (let i = 0; i < allBones.length; i++) {
      const b = allBones[i];
      if (!isDescendantOf(b, bones.Chest) || FINGER_OR_TOE_RE.test(b.name)) continue;
      if (!/hand|wrist/i.test(b.name)) continue;
      const wp = new THREE.Vector3();
      b.getWorldPosition(wp);
      if (wp.x < chestPos.x - 0.08 && !bones.RightHand) bones.RightHand = b;
      else if (wp.x > chestPos.x + 0.08 && !bones.LeftHand) bones.LeftHand = b;
    }
  }

  // Normalize GLB character facing direction so anatomical LEFT (+X) / RIGHT (-X) faces +Z like R6
  const leftRefBone = bones.LeftShoulder ?? bones.LeftUpperArm ?? bones.LeftHand ?? bones.LeftThigh;
  const rightRefBone = bones.RightShoulder ?? bones.RightUpperArm ?? bones.RightHand ?? bones.RightThigh;
  if (leftRefBone && rightRefBone) {
    const lp = new THREE.Vector3();
    const rp = new THREE.Vector3();
    leftRefBone.getWorldPosition(lp);
    rightRefBone.getWorldPosition(rp);
    const leftMinusRight = lp.sub(rp).setY(0);
    if (leftMinusRight.lengthSq() > 0.002) {
      const fwd = new THREE.Vector3().crossVectors(leftMinusRight.normalize(), new THREE.Vector3(0, 1, 0));
      const facingYaw = Math.atan2(fwd.x, fwd.z);
      if (Math.abs(facingYaw) > 0.35) {
        root.rotation.y -= facingYaw;
        root.updateMatrixWorld(true);
      }
    }
  }

  // Compute rest world orientations & R6 alignment offsets for every mapped bone
  const r6AlignWorldQuats: Partial<Record<R6BoneName, THREE.Quaternion>> = {};
  const restOffsets: Partial<Record<R6BoneName, THREE.Quaternion>> = {};
  const glbRestWorldQuats: Partial<Record<R6BoneName, THREE.Quaternion>> = {};

  const identityQ = new THREE.Quaternion();
  const frontZ = new THREE.Vector3(0, 0, 1);
  const wpA = new THREE.Vector3();
  const wpB = new THREE.Vector3();

  const recordBoneBasis = (slot: R6BoneName, r6AlignWorld: THREE.Quaternion): void => {
    const bone = bones[slot];
    if (!bone) return;
    const glbWorldQ = new THREE.Quaternion();
    bone.getWorldQuaternion(glbWorldQ);
    glbRestWorldQuats[slot] = glbWorldQ;
    r6AlignWorldQuats[slot] = r6AlignWorld.clone();
    restOffsets[slot] = r6AlignWorld.clone().invert().multiply(glbWorldQ);
  };

  // Torso / head: vertical alignment = Identity
  recordBoneBasis('Hips', identityQ);
  recordBoneBasis('Spine', identityQ);
  recordBoneBasis('Chest', identityQ);
  recordBoneBasis('Neck', identityQ);
  recordBoneBasis('Head', identityQ);
  recordBoneBasis('LeftShoulder', identityQ);
  recordBoneBasis('RightShoulder', identityQ);

  const measureLimbDown = (
    parentSlot: R6BoneName,
    childSlot: R6BoneName,
    fallbackDir: THREE.Vector3,
  ): THREE.Vector3 => {
    const parentBone = bones[parentSlot];
    const childBone = bones[childSlot];
    if (parentBone && childBone) {
      parentBone.getWorldPosition(wpA);
      childBone.getWorldPosition(wpB);
      const diff = wpB.sub(wpA);
      if (diff.lengthSq() > 1e-4) {
        return diff.normalize();
      }
    }
    return fallbackDir.clone().normalize();
  };

  // Right arm (-X side)
  const defaultArmDownR = new THREE.Vector3(-0.35, -0.94, 0).normalize();
  const rUpperDir = measureLimbDown('RightUpperArm', 'RightForearm', defaultArmDownR);
  const rForeDir = measureLimbDown('RightForearm', 'RightHand', rUpperDir);
  recordBoneBasis('RightUpperArm', makeBasisFromDownAndFront(rUpperDir, frontZ));
  recordBoneBasis('RightForearm', makeBasisFromDownAndFront(rForeDir, frontZ));

  let rightHandPalmScale = 1.0;
  if (bones.RightHand) {
    const handInfo = findHandFingerDirectionWorld(bones.RightHand, rForeDir);
    recordBoneBasis('RightHand', makeBasisFromDownAndFront(handInfo.dir, frontZ));
    rightHandPalmScale = THREE.MathUtils.clamp(handInfo.avgDist / 0.085, 0.72, 1.25);
  }

  // Left arm (+X side)
  const defaultArmDownL = new THREE.Vector3(0.35, -0.94, 0).normalize();
  const lUpperDir = measureLimbDown('LeftUpperArm', 'LeftForearm', defaultArmDownL);
  const lForeDir = measureLimbDown('LeftForearm', 'LeftHand', lUpperDir);
  recordBoneBasis('LeftUpperArm', makeBasisFromDownAndFront(lUpperDir, frontZ));
  recordBoneBasis('LeftForearm', makeBasisFromDownAndFront(lForeDir, frontZ));

  if (bones.LeftHand) {
    const handInfo = findHandFingerDirectionWorld(bones.LeftHand, lForeDir);
    recordBoneBasis('LeftHand', makeBasisFromDownAndFront(handInfo.dir, frontZ));
  }

  // Legs
  const defaultLegDown = new THREE.Vector3(0, -1, 0);
  const lThighDir = measureLimbDown('LeftThigh', 'LeftShin', defaultLegDown);
  const lShinDir = measureLimbDown('LeftShin', 'LeftFoot', lThighDir);
  recordBoneBasis('LeftThigh', makeBasisFromDownAndFront(lThighDir, frontZ));
  recordBoneBasis('LeftShin', makeBasisFromDownAndFront(lShinDir, frontZ));
  recordBoneBasis('LeftFoot', identityQ);

  const rThighDir = measureLimbDown('RightThigh', 'RightShin', defaultLegDown);
  const rShinDir = measureLimbDown('RightShin', 'RightFoot', rThighDir);
  recordBoneBasis('RightThigh', makeBasisFromDownAndFront(rThighDir, frontZ));
  recordBoneBasis('RightShin', makeBasisFromDownAndFront(rShinDir, frontZ));
  recordBoneBasis('RightFoot', identityQ);

  const rightHandWorldScale = bones.RightHand ? scalarWorldScale(bones.RightHand) : 1;
  const chestWorldScale = bones.Chest ? scalarWorldScale(bones.Chest) : 1;

  const rootPos = new THREE.Vector3();
  root.getWorldPosition(rootPos);
  let hipsRestWorldY = R6_HIPS_REST_Y;
  const hipsRestLocalPos = new THREE.Vector3(0, R6_HIPS_REST_Y, 0);
  if (bones.Hips) {
    bones.Hips.getWorldPosition(wpA);
    hipsRestWorldY = Math.max(0.35, wpA.y - rootPos.y);
    hipsRestLocalPos.copy(bones.Hips.position);
  }

  const rightHandSocketLocalQuat = restOffsets.RightHand
    ? restOffsets.RightHand.clone().invert()
    : new THREE.Quaternion();

  // Bind any matching native clips provided inside the GLB
  const nativeClips: Partial<Record<PlayerAnimationState, THREE.AnimationClip>> = {};
  for (let i = 0; i < originalAnimations.length; i++) {
    const clip = originalAnimations[i];
    const st = classifyGlbClipState(clip.name);
    if (st && !nativeClips[st]) {
      nativeClips[st] = clip;
    }
  }
  // If a GLB contains only a single unnamed/generic clip (e.g. "Animation" / "Take 001"), treat it as Idle
  if (originalAnimations.length === 1 && Object.keys(nativeClips).length === 0) {
    nativeClips.Idle = originalAnimations[0];
  }

  // Synthesize retargeted R6 clips for all missing states so Run/Walk/Crouch/Prone/Jump/Shoot/Reload/Death all work
  const retargetedClips: Partial<Record<PlayerAnimationState, THREE.AnimationClip>> = {};
  const r6Clips = getR6AnimationClips();
  const hipsParent = bones.Hips?.parent ?? root;
  const hipsParentWorldQuat = new THREE.Quaternion();
  hipsParent.getWorldQuaternion(hipsParentWorldQuat);
  const hipsParentWorldQuatInv = hipsParentWorldQuat.clone().invert();
  const hipsParentScale = scalarWorldScale(hipsParent);
  const hipsHeightScale = hipsRestWorldY / R6_HIPS_REST_Y;

  const qKey = new THREE.Quaternion();
  const qConverted = new THREE.Quaternion();
  const vDelta = new THREE.Vector3();

  for (const [stateKey, srcClip] of Object.entries(r6Clips) as Array<
    [PlayerAnimationState, THREE.AnimationClip]
  >) {
    if (nativeClips[stateKey]) continue;

    const newTracks: THREE.KeyframeTrack[] = [];
    for (let tIdx = 0; tIdx < srcClip.tracks.length; tIdx++) {
      const track = srcClip.tracks[tIdx];
      const dotIdx = track.name.indexOf('.');
      if (dotIdx === -1) continue;
      const r6BoneName = track.name.slice(0, dotIdx) as R6BoneName;
      const propName = track.name.slice(dotIdx + 1);
      const glbBone = bones[r6BoneName];
      if (!glbBone) continue;

      if (propName === 'quaternion' && track instanceof THREE.QuaternionKeyframeTrack) {
        const offsetChild = restOffsets[r6BoneName];
        if (!offsetChild) continue;

        const r6ParentSlot = R6_PARENT_MAP[r6BoneName];
        const r6ParentAlign = r6ParentSlot ? r6AlignWorldQuats[r6ParentSlot] ?? identityQ : identityQ;
        const actualParentWorld = new THREE.Quaternion();
        if (glbBone.parent) {
          glbBone.parent.getWorldQuaternion(actualParentWorld);
        }
        const effectiveParentOffsetInv = r6ParentAlign
          .clone()
          .invert()
          .multiply(actualParentWorld)
          .invert();

        const values = new Float32Array(track.values.length);
        for (let k = 0; k < track.values.length; k += 4) {
          qKey.set(track.values[k], track.values[k + 1], track.values[k + 2], track.values[k + 3]);
          qConverted
            .copy(effectiveParentOffsetInv)
            .multiply(qKey)
            .multiply(offsetChild);
          values[k] = qConverted.x;
          values[k + 1] = qConverted.y;
          values[k + 2] = qConverted.z;
          values[k + 3] = qConverted.w;
        }
        newTracks.push(
          new THREE.QuaternionKeyframeTrack(
            `${glbBone.uuid}.quaternion`,
            Array.from(track.times),
            Array.from(values),
          ),
        );
      } else if (propName === 'position' && r6BoneName === 'Hips' && track instanceof THREE.VectorKeyframeTrack) {
        const values = new Float32Array(track.values.length);
        for (let k = 0; k < track.values.length; k += 3) {
          vDelta.set(
            track.values[k] * hipsHeightScale,
            (track.values[k + 1] - R6_HIPS_REST_Y) * hipsHeightScale,
            track.values[k + 2] * hipsHeightScale,
          );
          vDelta.applyQuaternion(hipsParentWorldQuatInv).divideScalar(Math.max(0.001, hipsParentScale));
          values[k] = hipsRestLocalPos.x + vDelta.x;
          values[k + 1] = hipsRestLocalPos.y + vDelta.y;
          values[k + 2] = hipsRestLocalPos.z + vDelta.z;
        }
        newTracks.push(
          new THREE.VectorKeyframeTrack(
            `${glbBone.uuid}.position`,
            Array.from(track.times),
            Array.from(values),
          ),
        );
      }
    }

    if (newTracks.length > 0) {
      retargetedClips[stateKey] = new THREE.AnimationClip(stateKey, srcClip.duration, newTracks);
    }
  }

  const hasRightHandBone = Boolean(bones.RightHand);
  const hasFullArmIK = Boolean(
    bones.Chest &&
      bones.Spine &&
      bones.RightUpperArm &&
      bones.RightForearm &&
      bones.RightHand &&
      bones.LeftUpperArm &&
      bones.LeftForearm &&
      bones.LeftHand,
  );
  const hasFullLegIK = Boolean(
    bones.Hips &&
      bones.LeftThigh &&
      bones.LeftShin &&
      bones.LeftFoot &&
      bones.RightThigh &&
      bones.RightShin &&
      bones.RightFoot,
  );

  return {
    bones,
    restOffsets,
    r6AlignWorldQuats,
    rightHandWorldScale,
    rightHandPalmScale,
    chestWorldScale,
    hipsRestWorldY,
    hipsRestLocalPos,
    rightHandSocketLocalQuat,
    hasRightHandBone,
    hasFullArmIK,
    hasFullLegIK,
    retargetedClips,
    nativeClips,
  };
}
