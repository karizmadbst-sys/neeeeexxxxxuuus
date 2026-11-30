import * as THREE from 'three';
import { getArmorIdFromTier, getArmorOption } from '../player/R6CustomizationData';

export type ArmorTier = 1 | 2 | 3;
export type ArmorDamageStage = 0 | 1 | 2 | 3; // 0: intact (>75%), 1: scuffed (40-75%), 2: cracked (1-40%), 3: shattered (0%)

export interface TorsoFitProfile {
  width: number;
  height: number;
  depth: number;
  centerX: number;
  centerY: number;
  centerZ: number;
  shoulderSpanX: number;
}

export interface ArmFitProfile {
  width: number;
  height: number;
  depth: number;
  centerX: number;
  centerY: number;
  centerZ: number;
  sideSign: 1 | -1; // +1 for LeftUpperArm (+X in R6), -1 for RightUpperArm (-X in R6)
}

export interface BuiltArmorResult {
  group: THREE.Group;
  shadowMeshes: THREE.Mesh[];
  detailMeshes: THREE.Object3D[];
  impactMaterials: THREE.MeshStandardMaterial[];
}

export interface BuiltPauldronResult {
  group: THREE.Group;
  shadowMeshes: THREE.Mesh[];
  detailMeshes: THREE.Object3D[];
  impactMaterials: THREE.MeshStandardMaterial[];
}

const CANONICAL_TORSO: TorsoFitProfile = {
  width: 0.62,
  height: 0.64,
  depth: 0.33,
  centerX: 0,
  centerY: 0,
  centerZ: 0,
  shoulderSpanX: 0.31,
};

const _tmpBox = new THREE.Box3();
const _tmpMat = new THREE.Matrix4();
const _tmpInvMat = new THREE.Matrix4();

export function getDamageStageFromIntegrity(integrityPct: number): ArmorDamageStage {
  if (!Number.isFinite(integrityPct)) return 0;
  if (integrityPct <= 0.5) return 3;
  if (integrityPct <= 40) return 2;
  if (integrityPct <= 75) return 1;
  return 0;
}

function isOverlayOrAccessoryObject(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (
      cur.userData?.isArmorPart ||
      cur.userData?.isHelmetPart ||
      cur.name.includes('FittedHelmet') ||
      cur.name.includes('FittedVest') ||
      cur.name.includes('Armor') ||
      cur.name.includes('Weapon') ||
      cur.name.includes('BackHolster') ||
      cur.name.includes('BackAccessory')
    ) {
      return true;
    }
    cur = cur.parent;
  }
  return false;
}

/**
 * Measures torso dimensions in Chest-bone local space so armor overlays
 * conform to both procedural R6 rigs and imported custom GLB characters.
 */
export function measureTorsoFitProfile(
  chestBone: THREE.Object3D | null,
  bodyRoot?: THREE.Object3D | null,
): TorsoFitProfile {
  if (!chestBone) {
    return { ...CANONICAL_TORSO };
  }

  chestBone.updateMatrixWorld(true);
  _tmpInvMat.copy(chestBone.matrixWorld).invert();

  const bounds = new THREE.Box3();
  let hasMeshes = false;

  const inspectSubtree = (root: THREE.Object3D, yMinFilter: number, yMaxFilter: number) => {
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || !obj.geometry || !obj.visible) return;
      if (isOverlayOrAccessoryObject(obj)) return;
      const geo = obj.geometry;
      if (!geo.boundingBox) geo.computeBoundingBox();
      if (!geo.boundingBox || geo.boundingBox.isEmpty()) return;

      _tmpMat.multiplyMatrices(_tmpInvMat, obj.matrixWorld);
      _tmpBox.copy(geo.boundingBox).applyMatrix4(_tmpMat);
      if (_tmpBox.isEmpty()) return;

      const sizeX = _tmpBox.max.x - _tmpBox.min.x;
      const sizeY = _tmpBox.max.y - _tmpBox.min.y;
      const sizeZ = _tmpBox.max.z - _tmpBox.min.z;
      const cy = (_tmpBox.min.y + _tmpBox.max.y) * 0.5;
      if (sizeY > 1.25 || sizeX > 1.15 || sizeZ > 0.95) return;
      if (cy < yMinFilter || cy > yMaxFilter) return;

      bounds.union(_tmpBox);
      hasMeshes = true;
    });
  };

  inspectSubtree(chestBone, -0.45, 0.55);

  if (!hasMeshes && bodyRoot) {
    bodyRoot.updateMatrixWorld(true);
    const pt = new THREE.Vector3();
    bodyRoot.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || !obj.geometry || !obj.visible) return;
      if (isOverlayOrAccessoryObject(obj)) return;
      const pos = obj.geometry.getAttribute('position');
      if (!pos || pos.count === 0) return;

      _tmpMat.multiplyMatrices(_tmpInvMat, obj.matrixWorld);
      const step = Math.max(1, Math.floor(pos.count / 260));
      for (let i = 0; i < pos.count; i += step) {
        pt.fromBufferAttribute(pos, i).applyMatrix4(_tmpMat);
        if (pt.y >= -0.34 && pt.y <= 0.34 && Math.abs(pt.x) <= 0.36 && Math.abs(pt.z) <= 0.32) {
          bounds.expandByPoint(pt);
          hasMeshes = true;
        }
      }
    });
  }

  if (!hasMeshes || bounds.isEmpty()) {
    return { ...CANONICAL_TORSO };
  }

  const rawW = bounds.max.x - bounds.min.x;
  const rawH = bounds.max.y - bounds.min.y;
  const rawD = bounds.max.z - bounds.min.z;

  const width = THREE.MathUtils.clamp(rawW, 0.44, 0.82);
  const height = THREE.MathUtils.clamp(rawH, 0.44, 0.80);
  const depth = THREE.MathUtils.clamp(rawD, 0.24, 0.48);
  const centerX = THREE.MathUtils.clamp((bounds.min.x + bounds.max.x) * 0.5, -0.08, 0.08);
  const centerY = THREE.MathUtils.clamp((bounds.min.y + bounds.max.y) * 0.5, -0.14, 0.14);
  const centerZ = THREE.MathUtils.clamp((bounds.min.z + bounds.max.z) * 0.5, -0.08, 0.08);

  return {
    width,
    height,
    depth,
    centerX,
    centerY,
    centerZ,
    shoulderSpanX: width * 0.5,
  };
}

/**
 * Measures upper-arm dimensions in UpperArm-bone local space for shoulder pauldrons.
 */
export function measureArmFitProfile(
  armBone: THREE.Object3D | null,
  sideSign: 1 | -1,
): ArmFitProfile {
  const fallback: ArmFitProfile = {
    width: 0.24,
    height: 0.30,
    depth: 0.24,
    centerX: 0,
    centerY: -0.04,
    centerZ: 0,
    sideSign,
  };
  if (!armBone) return fallback;

  armBone.updateMatrixWorld(true);
  _tmpInvMat.copy(armBone.matrixWorld).invert();
  const bounds = new THREE.Box3();
  let found = false;

  armBone.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.geometry || !obj.visible) return;
    if (isOverlayOrAccessoryObject(obj)) return;
    const geo = obj.geometry;
    if (!geo.boundingBox) geo.computeBoundingBox();
    if (!geo.boundingBox || geo.boundingBox.isEmpty()) return;
    _tmpMat.multiplyMatrices(_tmpInvMat, obj.matrixWorld);
    _tmpBox.copy(geo.boundingBox).applyMatrix4(_tmpMat);
    if (_tmpBox.max.y - _tmpBox.min.y > 0.75) return;
    bounds.union(_tmpBox);
    found = true;
  });

  if (!found || bounds.isEmpty()) return fallback;

  return {
    width: THREE.MathUtils.clamp(bounds.max.x - bounds.min.x, 0.16, 0.36),
    height: THREE.MathUtils.clamp(bounds.max.y - bounds.min.y, 0.20, 0.45),
    depth: THREE.MathUtils.clamp(bounds.max.z - bounds.min.z, 0.16, 0.36),
    centerX: THREE.MathUtils.clamp((bounds.min.x + bounds.max.x) * 0.5, -0.1, 0.1),
    centerY: THREE.MathUtils.clamp((bounds.min.y + bounds.max.y) * 0.5, -0.25, 0.1),
    centerZ: THREE.MathUtils.clamp((bounds.min.z + bounds.max.z) * 0.5, -0.08, 0.08),
    sideSign,
  };
}

// ---------------------------------------------------------------------------
// Original Clean Armor Materials & Geometries
// ---------------------------------------------------------------------------

interface ArmorMaterialBundle {
  plateMat: THREE.MeshStandardMaterial;
  emblemMat: THREE.MeshStandardMaterial;
}

const ARMOR_MAT_CACHE = new Map<ArmorTier, ArmorMaterialBundle>();

export function getSharedTacticalArmorMaterials(
  tier: ArmorTier,
  _stage: ArmorDamageStage = 0,
): ArmorMaterialBundle {
  const cached = ARMOR_MAT_CACHE.get(tier);
  if (cached) return cached;

  const spec = getArmorOption(getArmorIdFromTier(tier));
  const bundle: ArmorMaterialBundle = {
    plateMat: new THREE.MeshStandardMaterial({
      color: spec.metalHex,
      roughness: 0.45,
      metalness: 0.55,
    }),
    emblemMat: new THREE.MeshStandardMaterial({
      color: tier >= 2 ? spec.glowHex : spec.trimHex,
      emissive: tier >= 2 ? spec.glowHex : '#000000',
      emissiveIntensity: tier >= 2 ? 0.85 : 0,
      roughness: 0.26,
      metalness: 0.5,
    }),
  };

  ARMOR_MAT_CACHE.set(tier, bundle);
  return bundle;
}

interface SharedArmorGeos {
  plateGeo: THREE.BoxGeometry;
  emblemGeo: THREE.BoxGeometry;
  pauldronGeo: THREE.SphereGeometry;
}

let SHARED_ARMOR_GEOS: SharedArmorGeos | null = null;

function getSharedArmorGeos(): SharedArmorGeos {
  if (!SHARED_ARMOR_GEOS) {
    SHARED_ARMOR_GEOS = {
      plateGeo: new THREE.BoxGeometry(0.46, 0.36, 0.048),
      emblemGeo: new THREE.BoxGeometry(0.13, 0.075, 0.028),
      pauldronGeo: new THREE.SphereGeometry(0.115, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.52),
    };
  }
  return SHARED_ARMOR_GEOS;
}

/**
 * Builds the original clean front/back armored vest plates and chest emblem,
 * proportioned to any character's TorsoFitProfile.
 */
export function buildFittedTacticalVest(
  profile: TorsoFitProfile,
  tier: ArmorTier,
  damageStage: ArmorDamageStage = 0,
  castShadow = true,
  microDetailVisible = true,
): BuiltArmorResult {
  const geos = getSharedArmorGeos();
  const mats = getSharedTacticalArmorMaterials(tier, damageStage);

  const root = new THREE.Group();
  root.name = `FittedVest_T${tier}_D${damageStage}`;
  root.position.set(profile.centerX, profile.centerY, profile.centerZ);

  const sx = profile.width / CANONICAL_TORSO.width;
  const sy = profile.height / CANONICAL_TORSO.height;
  const sz = profile.depth / CANONICAL_TORSO.depth;

  const frontPlate = new THREE.Mesh(geos.plateGeo, mats.plateMat);
  frontPlate.position.set(0, 0.06 * sy, 0.185 * sz);
  frontPlate.scale.set(sx, sy, sz);
  frontPlate.castShadow = castShadow;
  frontPlate.receiveShadow = true;
  frontPlate.userData.isArmorPart = true;

  const backPlate = new THREE.Mesh(geos.plateGeo, mats.plateMat);
  backPlate.position.set(0, 0.06 * sy, -0.185 * sz);
  backPlate.scale.set(sx, sy, sz);
  backPlate.castShadow = castShadow;
  backPlate.receiveShadow = true;
  backPlate.userData.isArmorPart = true;

  const emblem = new THREE.Mesh(geos.emblemGeo, mats.emblemMat);
  emblem.position.set(0, 0.12 * sy, 0.214 * sz);
  emblem.scale.set(sx, sy, sz);
  emblem.visible = microDetailVisible;
  emblem.userData.isArmorPart = true;

  root.add(frontPlate, backPlate, emblem);

  const shadowMeshes: THREE.Mesh[] = castShadow ? [frontPlate, backPlate] : [];
  const detailMeshes: THREE.Object3D[] = [emblem];
  const impactMaterials: THREE.MeshStandardMaterial[] = [mats.plateMat, mats.emblemMat];

  return {
    group: root,
    shadowMeshes,
    detailMeshes,
    impactMaterials,
  };
}

/**
 * Builds the original dome shoulder pauldron for Lv.2 / Lv.3 armor rigs.
 */
export function buildFittedShoulderPauldron(
  armProfile: ArmFitProfile,
  tier: ArmorTier,
  damageStage: ArmorDamageStage = 0,
  castShadow = true,
  _microDetailVisible = true,
): BuiltPauldronResult {
  const geos = getSharedArmorGeos();
  const mats = getSharedTacticalArmorMaterials(tier, damageStage);

  const root = new THREE.Group();
  root.name = `FittedPauldron_T${tier}`;

  const s = armProfile.sideSign; // +1 left (+X), -1 right (-X)
  const sx = armProfile.width / 0.24;
  const sy = armProfile.height / 0.30;
  const sz = armProfile.depth / 0.24;

  const pauldron = new THREE.Mesh(geos.pauldronGeo, mats.plateMat);
  pauldron.position.set(0.032 * s * sx, 0.018 * sy, 0);
  pauldron.scale.set(sx, sy, sz);
  pauldron.rotation.z = -0.32 * s;
  pauldron.castShadow = castShadow;
  pauldron.receiveShadow = true;
  pauldron.userData.isArmorPart = true;
  root.add(pauldron);

  return {
    group: root,
    shadowMeshes: castShadow ? [pauldron] : [],
    detailMeshes: [],
    impactMaterials: [mats.plateMat],
  };
}

/**
 * Builds a standalone original armor showcase mesh.
 */
export function buildStandaloneArmorShowcaseMesh(tier: ArmorTier): THREE.Group {
  const built = buildFittedTacticalVest(CANONICAL_TORSO, tier, 0, true, true);
  if (tier >= 2) {
    const leftP = buildFittedShoulderPauldron(
      { width: 0.24, height: 0.30, depth: 0.24, centerX: 0, centerY: -0.04, centerZ: 0, sideSign: 1 },
      tier,
      0,
      false,
      true,
    );
    leftP.group.position.set(0.30, 0.14, 0);
    const rightP = buildFittedShoulderPauldron(
      { width: 0.24, height: 0.30, depth: 0.24, centerX: 0, centerY: -0.04, centerZ: 0, sideSign: -1 },
      tier,
      0,
      false,
      true,
    );
    rightP.group.position.set(-0.30, 0.14, 0);
    built.group.add(leftP.group, rightP.group);
  }
  return built.group;
}
