import * as THREE from 'three';
import type { AssetManager } from '../core/AssetManager';
import type { ImpactSurfaceType } from '../weapons/IWeaponSystem';
import {
  ArchitecturalAccumulator,
  populateArchitecturalDoorLeaf,
  type AoShadeOptions,
  type DoorSharedAssets,
} from './BuildingGeometry';
import { createBuildingPbrLibrary, type BuildingPbrLibrary } from './BuildingTextures';
import type { BiomeType, LootPoint, LootTier } from './IMapSystem';
import type { BuildingSpec } from './MapData';

export type BuildingMaterialBucket =
  | 'masonry'
  | 'concrete'
  | 'plaster'
  | 'roofTile'
  | 'floorTile'
  | 'wood'
  | 'metal'
  | 'fabric'
  | 'glowCyan'
  | 'glowAmber'
  | 'warmLight'
  | 'glass'
  | 'detailMasonry'
  | 'detailConcrete'
  | 'detailWood'
  | 'detailMetal'
  | 'detailFabric'
  | 'detailWarmLight';

function bucketToImpactSurface(bucket: BuildingMaterialBucket): ImpactSurfaceType {
  if (bucket === 'metal' || bucket === 'detailMetal') return 'metal';
  if (
    bucket === 'wood' ||
    bucket === 'detailWood' ||
    bucket === 'fabric' ||
    bucket === 'detailFabric'
  ) {
    return 'wood';
  }
  if (bucket === 'glass') return 'glass';
  return 'concrete';
}

export interface OrientedVolumeCollider {
  cx: number;
  cz: number;
  halfW: number;
  halfD: number;
  cosY: number;
  sinY: number;
  minY: number;
  maxY: number;
  steppable: boolean;
  surface?: ImpactSurfaceType;
}

export interface WalkableSurface {
  kind: 'slab' | 'stair';
  cx: number;
  cz: number;
  halfW: number;
  halfD: number;
  cosY: number;
  sinY: number;
  /** Slab surface Y (for 'slab'), or start Y at local -halfD (for 'stair'). */
  startY: number;
  /** Slab surface Y (for 'slab'), or end Y at local +halfD (for 'stair'). */
  endY: number;
  /** Min Y of the slab underside (used for indoor ceiling head-clearance). */
  undersideY: number;
  /** Optional discrete step count for staircases so physics matches exact step tread tops. */
  stairSteps?: number;
  surface?: ImpactSurfaceType;
}

export function evaluateWalkableSurfaceY(s: WalkableSurface, localZ: number): number {
  if (s.kind !== 'stair') return s.startY;
  const span = Math.max(0.01, s.halfD * 2);
  const t = Math.max(0, Math.min(1, (localZ + s.halfD) / span));
  if (s.stairSteps && s.stairSteps > 0) {
    const stepIdx = Math.min(s.stairSteps - 1, Math.floor(t * s.stairSteps));
    return s.startY + ((stepIdx + 1) / s.stairSteps) * (s.endY - s.startY);
  }
  return s.startY + t * (s.endY - s.startY);
}

export interface InteractiveDoor {
  id: string;
  label: string;
  pivotGroup: THREE.Group;
  leafMesh: THREE.Mesh;
  centerX: number;
  centerZ: number;
  halfW: number;
  halfD: number;
  cosY: number;
  sinY: number;
  minY: number;
  maxY: number;
  baseYaw: number;
  swingSign: number;
  isOpen: boolean;
  currentAngle: number;
  surface?: ImpactSurfaceType;
}

export interface BuildingSectorEntry {
  mesh: THREE.Object3D;
  isDecorative: boolean;
  isDetailOnly?: boolean;
  centerX: number;
  centerY: number;
  centerZ: number;
  radius: number;
}

export interface AccessibleWindow {
  id: string;
  cx: number;
  cz: number;
  floorY: number;
  sillTopY: number;
  lintelBottomY: number;
  halfSpan: number;
  halfThick: number;
  tangentX: number;
  tangentZ: number;
  normalX: number;
  normalZ: number;
  broken: boolean;
  glassMesh?: THREE.Mesh;
}

export interface SittableSeat {
  id: string;
  label: string;
  seatX: number;
  seatY: number;
  seatZ: number;
  facingYaw: number;
  standX: number;
  standZ: number;
}

export interface BuildingOccluder {
  cx: number;
  cz: number;
  radius: number;
  topY: number;
}

export interface BuildingBuildOptions {
  compactTextures?: boolean;
  skipRoughnessMaps?: boolean;
}

export interface BuildingBuildResult {
  root: THREE.Group;
  structuralMeshes: THREE.Mesh[];
  decorativeMeshes: THREE.Mesh[];
  sectorEntries: BuildingSectorEntry[];
  buildingOccluders: BuildingOccluder[];
  doorLeafMeshes: THREE.Mesh[];
  volumeColliders: OrientedVolumeCollider[];
  walkableSurfaces: WalkableSurface[];
  doors: InteractiveDoor[];
  windows: AccessibleWindow[];
  seats: SittableSeat[];
  lootPoints: LootPoint[];
  dispose: () => void;
}

interface Palette {
  wallOuter: string;
  wallInner: string;
  concreteBase: string;
  floor: string;
  upperFloor: string;
  roof: string;
  roofShingle: string;
  trim: string;
  wood: string;
  woodDark: string;
  metal: string;
  metalBright: string;
  fabricA: string;
  fabricB: string;
  fabricC: string;
}

const FLOOR_HEIGHT = 3.9;
const SLAB_THICK = 0.22;
const WALL_THICK = 0.24;
const PART_THICK = 0.18;

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const SCRATCH_COLOR = new THREE.Color();
const COLOR_RGB_CACHE = new Map<string, [number, number, number]>();

function getCachedRgb(hex: string): [number, number, number] {
  let rgb = COLOR_RGB_CACHE.get(hex);
  if (!rgb) {
    SCRATCH_COLOR.set(hex);
    rgb = [SCRATCH_COLOR.r, SCRATCH_COLOR.g, SCRATCH_COLOR.b];
    COLOR_RGB_CACHE.set(hex, rgb);
  }
  return rgb;
}

const ALL_BUCKETS: BuildingMaterialBucket[] = [
  'masonry',
  'concrete',
  'plaster',
  'roofTile',
  'floorTile',
  'wood',
  'metal',
  'fabric',
  'glowCyan',
  'glowAmber',
  'warmLight',
  'glass',
  'detailMasonry',
  'detailConcrete',
  'detailWood',
  'detailMetal',
  'detailFabric',
  'detailWarmLight',
];

const STRUCTURAL_BUCKETS = new Set<BuildingMaterialBucket>([
  'masonry',
  'concrete',
  'plaster',
  'roofTile',
  'floorTile',
  'wood',
  'metal',
]);

const DETAIL_ONLY_BUCKETS = new Set<BuildingMaterialBucket>([
  'detailMasonry',
  'detailConcrete',
  'detailWood',
  'detailMetal',
  'detailFabric',
  'detailWarmLight',
]);

const VERTEX_COLOR_BUCKETS = new Set<BuildingMaterialBucket>([
  'masonry',
  'concrete',
  'plaster',
  'roofTile',
  'floorTile',
  'wood',
  'metal',
  'fabric',
  'detailMasonry',
  'detailConcrete',
  'detailWood',
  'detailMetal',
  'detailFabric',
]);

const UV_TILE_BY_BUCKET: Record<BuildingMaterialBucket, number> = {
  masonry: 2.35,
  concrete: 2.8,
  plaster: 2.6,
  roofTile: 1.85,
  floorTile: 1.8,
  wood: 1.9,
  metal: 2.2,
  fabric: 1.1,
  glowCyan: 1.5,
  glowAmber: 1.5,
  warmLight: 1.2,
  glass: 2.0,
  detailMasonry: 2.1,
  detailConcrete: 2.2,
  detailWood: 1.6,
  detailMetal: 1.8,
  detailFabric: 1.1,
  detailWarmLight: 1.2,
};

const SECTOR_SIZE = 110;

interface BuildingBuildContext {
  biome: BiomeType;
  getBaseTerrainY: (x: number, z: number) => number;
  disableDoorShadows: boolean;
  compactTextures: boolean;
  skipRoughnessMaps: boolean;
  root: THREE.Group;
  pbrLib: BuildingPbrLibrary;
  sectorBuckets: Map<string, Record<BuildingMaterialBucket, ArchitecturalAccumulator>>;
  sectorGlassGroups: Map<string, { group: THREE.Group; bounds: THREE.Box3 }>;
  volumeColliders: OrientedVolumeCollider[];
  walkableSurfaces: WalkableSurface[];
  doors: InteractiveDoor[];
  windows: AccessibleWindow[];
  seats: SittableSeat[];
  lootPoints: LootPoint[];
  buildingOccluders: BuildingOccluder[];
  doorLeafMeshes: THREE.Mesh[];
  ownedGeometries: THREE.BufferGeometry[];
  ownedMaterials: THREE.Material[];
  doorAssets: DoorSharedAssets;
  breakableGlassMat: THREE.MeshStandardMaterial;
  bucketMaterials: Record<BuildingMaterialBucket, THREE.MeshStandardMaterial>;
  lootCounter: number;
  doorCounter: number;
  windowCounter: number;
  seatCounter: number;
}

export class BuildingSystem {
  constructor(private readonly assetManager?: AssetManager) {}

  buildBuildings(
    biome: BiomeType,
    buildings: readonly BuildingSpec[],
    getBaseTerrainY: (x: number, z: number) => number,
    disableDoorShadows = false,
    options?: BuildingBuildOptions,
  ): BuildingBuildResult {
    const ctx = this.createBuildContext(biome, getBaseTerrainY, disableDoorShadows, options);
    for (let i = 0; i < buildings.length; i++) {
      this.appendBuilding(ctx, buildings[i]);
    }
    return this.finalizeBuildings(ctx);
  }

  async buildBuildingsProgressive(
    biome: BiomeType,
    buildings: readonly BuildingSpec[],
    getBaseTerrainY: (x: number, z: number) => number,
    disableDoorShadows = false,
    options?: BuildingBuildOptions,
  ): Promise<BuildingBuildResult> {
    const ctx = this.createBuildContext(biome, getBaseTerrainY, disableDoorShadows, options);
    const batchSize = 6;
    for (let i = 0; i < buildings.length; i++) {
      this.appendBuilding(ctx, buildings[i]);
      if ((i + 1) % batchSize === 0 && i + 1 < buildings.length) {
        await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
      }
    }
    return this.finalizeBuildings(ctx);
  }

  private createBuildContext(
    biome: BiomeType,
    getBaseTerrainY: (x: number, z: number) => number,
    disableDoorShadows: boolean,
    options?: BuildingBuildOptions,
  ): BuildingBuildContext {
    const compactTextures = Boolean(options?.compactTextures);
    const skipRoughnessMaps = Boolean(options?.skipRoughnessMaps);
    const root = new THREE.Group();
    const sectorBuckets = new Map<
      string,
      Record<BuildingMaterialBucket, ArchitecturalAccumulator>
    >();
    const ownedGeometries: THREE.BufferGeometry[] = [];
    const ownedMaterials: THREE.Material[] = [];

    const pbrLib = createBuildingPbrLibrary(
      biome,
      this.assetManager,
      compactTextures,
      skipRoughnessMaps,
    );
    const tex = pbrLib.textures;

    const doorPanelGeo = new THREE.BoxGeometry(1, 1, 1);
    const doorHandleLeverGeo = new THREE.BoxGeometry(0.14, 0.028, 0.032);
    const doorHandleNeckGeo = new THREE.CylinderGeometry(0.016, 0.016, 1, 8);

    const doorWoodMat = new THREE.MeshStandardMaterial({
      color: biome === 'desert' ? '#9a5828' : biome === 'snow' ? '#584436' : '#7c4724',
      map: tex.wood.map,
      roughnessMap: tex.wood.roughnessMap,
      bumpMap: tex.wood.bumpMap,
      bumpScale: 0.015,
      roughness: 0.62,
      metalness: 0.08,
    });
    const doorWoodTrimMat = new THREE.MeshStandardMaterial({
      color: biome === 'desert' ? '#6b3b1a' : '#4a2b16',
      map: tex.wood.map,
      roughnessMap: tex.wood.roughnessMap,
      bumpMap: tex.wood.bumpMap,
      bumpScale: 0.018,
      roughness: 0.68,
      metalness: 0.06,
    });
    const doorSteelMat = new THREE.MeshStandardMaterial({
      color: '#475569',
      map: tex.metal.map,
      roughnessMap: tex.metal.roughnessMap,
      bumpMap: tex.metal.bumpMap,
      bumpScale: 0.014,
      roughness: 0.36,
      metalness: 0.78,
      envMapIntensity: 1.15,
    });
    const doorSteelTrimMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      map: tex.metal.map,
      roughnessMap: tex.metal.roughnessMap,
      roughness: 0.42,
      metalness: 0.82,
      envMapIntensity: 1.1,
    });
    const doorHandleMat = new THREE.MeshStandardMaterial({
      color: '#e2c074',
      roughness: 0.24,
      metalness: 0.9,
      envMapIntensity: 1.35,
    });
    const doorViewportGlassMat = compactTextures
      ? new THREE.MeshStandardMaterial({
          color: '#cbd5e1',
          roughness: 0.14,
          metalness: 0.22,
          transparent: true,
          opacity: 0.56,
        })
      : new THREE.MeshPhysicalMaterial({
          color: '#cbd5e1',
          roughness: 0.12,
          metalness: 0.15,
          clearcoat: 0.95,
          clearcoatRoughness: 0.08,
          envMapIntensity: 1.4,
          transparent: true,
          opacity: 0.56,
        });

    const breakableGlassMat = compactTextures
      ? new THREE.MeshStandardMaterial({
          color: '#bae6fd',
          roughness: 0.1,
          metalness: 0.22,
          transparent: true,
          opacity: 0.42,
        })
      : new THREE.MeshPhysicalMaterial({
          color: '#cce7f5',
          roughness: 0.07,
          metalness: 0.12,
          clearcoat: 1.0,
          clearcoatRoughness: 0.05,
          envMapIntensity: 1.75,
          transparent: true,
          opacity: 0.42,
        });

    const makeStandardMat = (
      kind: keyof typeof tex,
      roughness: number,
      metalness: number,
      bumpScale: number,
      envMapIntensity = 0.85,
    ) =>
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        map: tex[kind].map,
        roughnessMap: tex[kind].roughnessMap,
        bumpMap: tex[kind].bumpMap,
        bumpScale,
        roughness,
        metalness,
        envMapIntensity,
      });

    const bucketMaterials: Record<BuildingMaterialBucket, THREE.MeshStandardMaterial> = {
      masonry: makeStandardMat('masonry', 0.88, 0.04, 0.032, 0.65),
      concrete: makeStandardMat('concrete', 0.84, 0.06, 0.025, 0.72),
      plaster: makeStandardMat('plaster', 0.86, 0.02, 0.012, 0.68),
      roofTile: makeStandardMat('roofTile', 0.76, 0.08, 0.038, 0.8),
      floorTile: makeStandardMat('floorTile', 0.38, 0.12, 0.016, 1.18),
      wood: makeStandardMat('wood', 0.72, 0.05, 0.022, 0.78),
      metal: makeStandardMat('metal', 0.32, 0.84, 0.018, 1.25),
      fabric: makeStandardMat('fabric', 0.94, 0.01, 0.014, 0.55),
      glowCyan: new THREE.MeshStandardMaterial({
        color: '#38bdf8',
        emissive: '#0284c7',
        emissiveIntensity: 1.25,
        roughness: 0.22,
        metalness: 0.15,
      }),
      glowAmber: new THREE.MeshStandardMaterial({
        color: '#fbbf24',
        emissive: '#d97706',
        emissiveIntensity: 1.2,
        roughness: 0.22,
        metalness: 0.15,
      }),
      warmLight: new THREE.MeshStandardMaterial({
        color: '#fff7ed',
        emissive: '#fdba74',
        emissiveIntensity: 1.35,
        roughness: 0.25,
        metalness: 0.05,
      }),
      glass: compactTextures
        ? new THREE.MeshStandardMaterial({
            color: '#bae6fd',
            roughness: 0.1,
            metalness: 0.22,
            transparent: true,
            opacity: 0.44,
          })
        : new THREE.MeshPhysicalMaterial({
            color: '#bae6fd',
            roughness: 0.08,
            metalness: 0.14,
            clearcoat: 1.0,
            clearcoatRoughness: 0.06,
            envMapIntensity: 1.7,
            transparent: true,
            opacity: 0.44,
          }),
      detailMasonry: makeStandardMat('masonry', 0.86, 0.05, 0.028, 0.68),
      detailConcrete: makeStandardMat('concrete', 0.82, 0.06, 0.024, 0.75),
      detailWood: makeStandardMat('wood', 0.7, 0.05, 0.02, 0.8),
      detailMetal: makeStandardMat('metal', 0.3, 0.84, 0.016, 1.25),
      detailFabric: makeStandardMat('fabric', 0.92, 0.01, 0.014, 0.58),
      detailWarmLight: new THREE.MeshStandardMaterial({
        color: '#ffedd5',
        emissive: '#fbbf24',
        emissiveIntensity: 1.25,
        roughness: 0.25,
        metalness: 0.05,
      }),
    };

    const doorAssets: DoorSharedAssets = {
      panelGeo: doorPanelGeo,
      handleLeverGeo: doorHandleLeverGeo,
      handleNeckGeo: doorHandleNeckGeo,
      doorWoodMat,
      doorWoodTrimMat,
      doorSteelMat,
      doorSteelTrimMat,
      doorHandleMat,
      doorViewportGlassMat,
    };

    ownedGeometries.push(doorPanelGeo, doorHandleLeverGeo, doorHandleNeckGeo);
    ownedMaterials.push(
      doorWoodMat,
      doorWoodTrimMat,
      doorSteelMat,
      doorSteelTrimMat,
      doorHandleMat,
      doorViewportGlassMat,
      breakableGlassMat,
      ...Object.values(bucketMaterials),
    );

    return {
      biome,
      getBaseTerrainY,
      disableDoorShadows,
      compactTextures,
      skipRoughnessMaps,
      root,
      pbrLib,
      sectorBuckets,
      sectorGlassGroups: new Map(),
      volumeColliders: [],
      walkableSurfaces: [],
      doors: [],
      windows: [],
      seats: [],
      lootPoints: [],
      buildingOccluders: [],
      doorLeafMeshes: [],
      ownedGeometries,
      ownedMaterials,
      doorAssets,
      breakableGlassMat,
      bucketMaterials,
      lootCounter: 1,
      doorCounter: 1,
      windowCounter: 1,
      seatCounter: 1,
    };
  }

  private getOrCreateSectorBuckets(
    sectorBuckets: Map<string, Record<BuildingMaterialBucket, ArchitecturalAccumulator>>,
    cx: number,
    cz: number,
  ): Record<BuildingMaterialBucket, ArchitecturalAccumulator> {
    const sx = Math.floor(cx / SECTOR_SIZE);
    const sz = Math.floor(cz / SECTOR_SIZE);
    const key = `${sx},${sz}`;
    let rec = sectorBuckets.get(key);
    if (!rec) {
      rec = {
        masonry: new ArchitecturalAccumulator(192),
        concrete: new ArchitecturalAccumulator(160),
        plaster: new ArchitecturalAccumulator(128),
        roofTile: new ArchitecturalAccumulator(48),
        floorTile: new ArchitecturalAccumulator(64),
        wood: new ArchitecturalAccumulator(96),
        metal: new ArchitecturalAccumulator(64),
        fabric: new ArchitecturalAccumulator(48),
        glowCyan: new ArchitecturalAccumulator(16),
        glowAmber: new ArchitecturalAccumulator(16),
        warmLight: new ArchitecturalAccumulator(16),
        glass: new ArchitecturalAccumulator(24),
        detailMasonry: new ArchitecturalAccumulator(48),
        detailConcrete: new ArchitecturalAccumulator(64),
        detailWood: new ArchitecturalAccumulator(96),
        detailMetal: new ArchitecturalAccumulator(96),
        detailFabric: new ArchitecturalAccumulator(48),
        detailWarmLight: new ArchitecturalAccumulator(32),
      };
      sectorBuckets.set(key, rec);
    }
    return rec;
  }

  private appendBuilding(ctx: BuildingBuildContext, b: BuildingSpec): void {
    const {
      biome,
      getBaseTerrainY,
      disableDoorShadows,
      root,
      volumeColliders,
      walkableSurfaces,
      doors,
      windows,
      seats,
      lootPoints,
      doorLeafMeshes,
      doorAssets,
      breakableGlassMat,
    } = ctx;

    const sectorKey = `${Math.floor(b.x / SECTOR_SIZE)},${Math.floor(b.z / SECTOR_SIZE)}`;
    const bucketGeos = this.getOrCreateSectorBuckets(ctx.sectorBuckets, b.x, b.z);
    const getOrCreateGlassGroup = () => {
      let entry = ctx.sectorGlassGroups.get(sectorKey);
      if (!entry) {
        entry = { group: new THREE.Group(), bounds: new THREE.Box3() };
        ctx.sectorGlassGroups.set(sectorKey, entry);
      }
      return entry;
    };
    const baseY = getBaseTerrainY(b.x, b.z);
    const approxFloors = Math.max(
      1,
      b.floors ?? (b.style === 'apartment_block' || b.style === 'residential_complex' ? 3 : b.style === 'luxury_villa' || b.style === 'huge_house' || b.style === 'military_base' || b.style === 'warehouse' || b.style === 'abandoned_building' || b.style === 'futuristic_lab' ? 2 : 1),
    );
    ctx.buildingOccluders.push({
      cx: b.x,
      cz: b.z,
      radius: Math.min(b.width, b.depth) * 0.45,
      topY: baseY + approxFloors * FLOOR_HEIGHT,
    });
    const cosB = Math.cos(b.rotationY);
    const sinB = Math.sin(b.rotationY);
    const palette = this.makePalette(biome, b);

    const toWorldXZ = (lx: number, lz: number): [number, number] => [
      b.x + lx * cosB + lz * sinB,
      b.z - lx * sinB + lz * cosB,
    ];

    const addBox = (
      bucket: BuildingMaterialBucket,
      lx: number,
      ly: number,
      lz: number,
      w: number,
      h: number,
      d: number,
      colorHex: string,
      opts: {
        collide?: boolean;
        steppable?: boolean;
        localRotY?: number;
        ao?: AoShadeOptions;
      } = {},
    ): void => {
      if (w <= 0.01 || h <= 0.01 || d <= 0.01) return;
      const [wx, wz] = toWorldXZ(lx, lz);
      const totalYaw = b.rotationY + (opts.localRotY ?? 0);
      const cosYaw = Math.cos(totalYaw);
      const sinYaw = Math.sin(totalYaw);
      const useColor = VERTEX_COLOR_BUCKETS.has(bucket);
      const rgb = useColor ? getCachedRgb(colorHex) : null;
      const ao: AoShadeOptions = {
        uvTileMeters: UV_TILE_BY_BUCKET[bucket],
        ...opts.ao,
      };

      bucketGeos[bucket].appendBox(
        wx,
        baseY + ly,
        wz,
        w,
        h,
        d,
        cosYaw,
        sinYaw,
        rgb ? rgb[0] : 1,
        rgb ? rgb[1] : 1,
        rgb ? rgb[2] : 1,
        useColor,
        ao,
      );

      if (opts.collide) {
        volumeColliders.push({
          cx: wx,
          cz: wz,
          halfW: w * 0.5,
          halfD: d * 0.5,
          cosY: cosYaw,
          sinY: sinYaw,
          minY: baseY + ly - h * 0.5,
          maxY: baseY + ly + h * 0.5,
          steppable: opts.steppable ?? false,
          surface: bucketToImpactSurface(bucket),
        });
      }
    };

    const addCylinder = (
      bucket: BuildingMaterialBucket,
      lx: number,
      ly: number,
      lz: number,
      diameter: number,
      height: number,
      colorHex: string,
      opts: {
        collide?: boolean;
        steppable?: boolean;
        localRotY?: number;
        ao?: AoShadeOptions;
      } = {},
    ): void => {
      if (diameter <= 0.01 || height <= 0.01) return;
      const [wx, wz] = toWorldXZ(lx, lz);
      const totalYaw = b.rotationY + (opts.localRotY ?? 0);
      const cosYaw = Math.cos(totalYaw);
      const sinYaw = Math.sin(totalYaw);
      const useColor = VERTEX_COLOR_BUCKETS.has(bucket);
      const rgb = useColor ? getCachedRgb(colorHex) : null;
      const ao: AoShadeOptions = {
        uvTileMeters: UV_TILE_BY_BUCKET[bucket],
        ...opts.ao,
      };

      bucketGeos[bucket].appendCylinder(
        wx,
        baseY + ly,
        wz,
        diameter,
        height,
        cosYaw,
        sinYaw,
        rgb ? rgb[0] : 1,
        rgb ? rgb[1] : 1,
        rgb ? rgb[2] : 1,
        useColor,
        ao,
      );

      if (opts.collide) {
        volumeColliders.push({
          cx: wx,
          cz: wz,
          halfW: diameter * 0.5,
          halfD: diameter * 0.5,
          cosY: cosYaw,
          sinY: sinYaw,
          minY: baseY + ly - height * 0.5,
          maxY: baseY + ly + height * 0.5,
          steppable: opts.steppable ?? false,
          surface: bucketToImpactSurface(bucket),
        });
      }
    };

    const addGablePrism = (
      bucket: BuildingMaterialBucket,
      lx: number,
      ly: number,
      lz: number,
      w: number,
      h: number,
      d: number,
      colorHex: string,
      localRotY = 0,
    ): void => {
      if (w <= 0.02 || h <= 0.02 || d <= 0.02) return;
      const [wx, wz] = toWorldXZ(lx, lz);
      const totalYaw = b.rotationY + localRotY;
      const useColor = VERTEX_COLOR_BUCKETS.has(bucket);
      const rgb = useColor ? getCachedRgb(colorHex) : null;
      bucketGeos[bucket].appendGablePrism(
        wx,
        baseY + ly,
        wz,
        w,
        h,
        d,
        Math.cos(totalYaw),
        Math.sin(totalYaw),
        rgb ? rgb[0] : 1,
        rgb ? rgb[1] : 1,
        rgb ? rgb[2] : 1,
        useColor,
        UV_TILE_BY_BUCKET[bucket],
      );
    };

    const addWedge = (
      bucket: BuildingMaterialBucket,
      lx: number,
      ly: number,
      lz: number,
      w: number,
      h: number,
      d: number,
      colorHex: string,
      localRotY = 0,
    ): void => {
      if (w <= 0.02 || h <= 0.02 || d <= 0.02) return;
      const [wx, wz] = toWorldXZ(lx, lz);
      const totalYaw = b.rotationY + localRotY;
      const useColor = VERTEX_COLOR_BUCKETS.has(bucket);
      const rgb = useColor ? getCachedRgb(colorHex) : null;
      bucketGeos[bucket].appendWedge(
        wx,
        baseY + ly,
        wz,
        w,
        h,
        d,
        Math.cos(totalYaw),
        Math.sin(totalYaw),
        rgb ? rgb[0] : 1,
        rgb ? rgb[1] : 1,
        rgb ? rgb[2] : 1,
        useColor,
        UV_TILE_BY_BUCKET[bucket],
      );
    };

    const addWalkableRect = (
      minX: number,
      maxX: number,
      minZ: number,
      maxZ: number,
      topLocalY: number,
      thick: number,
      colorHex: string,
      bucket: BuildingMaterialBucket = 'floorTile',
    ): void => {
      const w = maxX - minX;
      const d = maxZ - minZ;
      if (w <= 0.05 || d <= 0.05) return;
      const cxLocal = (minX + maxX) * 0.5;
      const czLocal = (minZ + maxZ) * 0.5;
      addBox(bucket, cxLocal, topLocalY - thick * 0.5, czLocal, w, thick, d, colorHex, {
        collide: false,
        ao: { bottomAo: 0.72, topAo: 1.0, undersideAo: 0.64 },
      });
      const [wx, wz] = toWorldXZ(cxLocal, czLocal);
      walkableSurfaces.push({
        kind: 'slab',
        cx: wx,
        cz: wz,
        halfW: w * 0.5,
        halfD: d * 0.5,
        cosY: cosB,
        sinY: sinB,
        startY: baseY + topLocalY,
        endY: baseY + topLocalY,
        undersideY: baseY + topLocalY - thick,
        surface: bucketToImpactSurface(bucket),
      });
    };

    const addFloorSlabWithCutout = (
      minX: number,
      maxX: number,
      minZ: number,
      maxZ: number,
      topLocalY: number,
      thick: number,
      colorHex: string,
      cutout?: {
        minX: number;
        maxX: number;
        minZ: number;
        maxZ: number;
        openSide?: 'north' | 'south';
        hugWall?: 'west' | 'east';
      },
      bucket: BuildingMaterialBucket = 'floorTile',
    ): void => {
      if (!cutout) {
        addWalkableRect(minX, maxX, minZ, maxZ, topLocalY, thick, colorHex, bucket);
        return;
      }
      const cMinX = Math.max(minX, cutout.minX);
      const cMaxX = Math.min(maxX, cutout.maxX);
      const cMinZ = Math.max(minZ, cutout.minZ);
      const cMaxZ = Math.min(maxZ, cutout.maxZ);
      if (cMinX >= cMaxX || cMinZ >= cMaxZ) {
        addWalkableRect(minX, maxX, minZ, maxZ, topLocalY, thick, colorHex, bucket);
        return;
      }
      if (cMinX > minX) addWalkableRect(minX, cMinX, minZ, maxZ, topLocalY, thick, colorHex, bucket);
      if (cMaxX < maxX) addWalkableRect(cMaxX, maxX, minZ, maxZ, topLocalY, thick, colorHex, bucket);
      if (cMinZ > minZ) addWalkableRect(cMinX, cMaxX, minZ, cMinZ, topLocalY, thick, colorHex, bucket);
      if (cMaxZ < maxZ) addWalkableRect(cMinX, cMaxX, cMaxZ, maxZ, topLocalY, thick, colorHex, bucket);

      // Protective stairwell balustrade + glass/post guardrail on non-arrival edges
      if (cutout.openSide && cutout.hugWall) {
        const railH = 0.98;
        const railThick = 0.1;
        const overhangZ = cutout.openSide === 'north' ? cMaxZ + 0.06 : cMinZ - 0.06;
        addBox(
          'metal',
          (cMinX + cMaxX) * 0.5,
          topLocalY + railH - 0.04,
          overhangZ,
          cMaxX - cMinX + railThick,
          0.07,
          railThick,
          palette.metal,
          { collide: false },
        );
        // Full-height stairwell guardrail collider for safety
        addBox(
          'metal',
          (cMinX + cMaxX) * 0.5,
          topLocalY + railH * 0.5,
          overhangZ,
          cMaxX - cMinX + railThick,
          railH,
          0.03,
          palette.metal,
          { collide: true },
        );
        addBox(
          'glass',
          (cMinX + cMaxX) * 0.5,
          topLocalY + railH * 0.48,
          overhangZ,
          Math.max(0.2, cMaxX - cMinX - 0.12),
          railH - 0.22,
          0.03,
          '#bae6fd',
        );
        const innerX = cutout.hugWall === 'west' ? cMaxX + 0.06 : cMinX - 0.06;
        addBox(
          'metal',
          innerX,
          topLocalY + railH - 0.04,
          (cMinZ + cMaxZ) * 0.5,
          railThick,
          0.07,
          cMaxZ - cMinZ,
          palette.metal,
          { collide: false },
        );
        addBox(
          'metal',
          innerX,
          topLocalY + railH * 0.5,
          (cMinZ + cMaxZ) * 0.5,
          0.03,
          railH,
          cMaxZ - cMinZ,
          palette.metal,
          { collide: true },
        );
        addBox(
          'glass',
          innerX,
          topLocalY + railH * 0.48,
          (cMinZ + cMaxZ) * 0.5,
          0.03,
          railH - 0.22,
          Math.max(0.2, cMaxZ - cMinZ - 0.12),
          '#bae6fd',
        );
        // Corner newel posts
        for (const px of [cMinX, cMaxX]) {
          addCylinder('detailMetal', px, topLocalY + railH * 0.52, overhangZ, 0.09, railH + 0.06, palette.metalBright);
        }
        addCylinder(
          'detailMetal',
          innerX,
          topLocalY + railH * 0.52,
          cutout.openSide === 'north' ? cMinZ : cMaxZ,
          0.09,
          railH + 0.06,
          palette.metalBright,
        );
      }
    };

    const addStaircase = (
      cxLocal: number,
      czLocal: number,
      width: number,
      length: number,
      startLocalY: number,
      endLocalY: number,
      direction: 'north' | 'south' | 'east' | 'west',
      colorHex: string,
      bucket: BuildingMaterialBucket = 'wood',
    ): void => {
      let stairRotY = 0;
      if (direction === 'north') stairRotY = Math.PI;
      else if (direction === 'east') stairRotY = Math.PI * 0.5;
      else if (direction === 'west') stairRotY = -Math.PI * 0.5;

      const steps = 16;
      const stepRun = length / steps;
      const totalRise = endLocalY - startLocalY;
      const stepHeight = totalRise / steps;
      const cosS = Math.cos(stairRotY);
      const sinS = Math.sin(stairRotY);

      const isMetalStair = bucket === 'metal';
      const riserColor = isMetalStair ? '#334155' : palette.wallInner;
      const riserBucket: BuildingMaterialBucket = isMetalStair ? 'metal' : 'plaster';
      const detailBucket: BuildingMaterialBucket = isMetalStair ? 'detailMetal' : 'detailWood';

      for (let i = 0; i < steps; i++) {
        const localZAlong = -length * 0.5 + (i + 0.5) * stepRun;
        const stepTop = startLocalY + (i + 1) * stepHeight;
        const sx = cxLocal + localZAlong * sinS;
        const sz = czLocal + localZAlong * cosS;

        // Bullnose tread slab
        addBox(
          bucket,
          sx,
          stepTop - 0.04,
          sz,
          width - 0.14,
          0.08,
          stepRun + 0.06,
          colorHex,
          { collide: false, localRotY: stairRotY, ao: { bottomAo: 0.72, topAo: 1.0 } },
        );

        // Vertical riser plate & enclosed under-stair soffit
        addBox(
          riserBucket,
          sx - (stepRun * 0.45) * sinS,
          stepTop - stepHeight * 0.54,
          sz - (stepRun * 0.45) * cosS,
          width - 0.2,
          stepHeight,
          0.05,
          riserColor,
          { collide: false, localRotY: stairRotY },
        );

        if (i >= 2) {
          const riserH = stepTop - 0.18 - startLocalY;
          if (riserH > 0.12) {
            addBox(
              riserBucket,
              sx,
              startLocalY + riserH * 0.5,
              sz,
              width - 0.26,
              riserH,
              stepRun,
              riserColor,
              { collide: false, localRotY: stairRotY },
            );
            const colTop = stepTop - 0.82;
            if (i >= 4 && colTop > startLocalY + 0.25) {
              const [colWx, colWz] = toWorldXZ(sx, sz);
              const colYaw = b.rotationY + stairRotY;
              volumeColliders.push({
                cx: colWx,
                cz: colWz,
                halfW: (width - 0.24) * 0.5,
                halfD: stepRun * 0.5,
                cosY: Math.cos(colYaw),
                sinY: Math.sin(colYaw),
                minY: baseY + startLocalY,
                maxY: baseY + colTop,
                steppable: false,
                surface: bucketToImpactSurface(bucket),
              });
            }
          }
        }
      }

      // Outer stringer beams, vertical balusters & continuous stepped handrail colliders
      const railSegments = 6;
      const segLen = length / railSegments;
      for (const side of [-1, 1]) {
        const sideX = side * (width * 0.5 - 0.06);
        for (let seg = 0; seg < railSegments; seg++) {
          const t = (seg + 0.5) / railSegments;
          const zAlong = -length * 0.5 + t * length;
          const segFloorY = startLocalY + t * totalRise;
          const rx = cxLocal + sideX * cosS + zAlong * sinS;
          const rz = czLocal - sideX * sinS + zAlong * cosS;

          // Stringer skirt
          addBox(
            detailBucket,
            rx,
            segFloorY + 0.06,
            rz,
            0.07,
            0.28,
            segLen + 0.06,
            isMetalStair ? palette.metal : palette.woodDark,
            { collide: false, localRotY: stairRotY },
          );
          // Balusters (2 per segment, detail LOD)
          for (const sub of [-0.25, 0.25]) {
            const zBal = zAlong + sub * segLen;
            const bY = startLocalY + ((zBal + length * 0.5) / length) * totalRise;
            const bx = cxLocal + sideX * cosS + zBal * sinS;
            const bz = czLocal - sideX * sinS + zBal * cosS;
            addCylinder(detailBucket, bx, bY + 0.5, bz, 0.045, 0.94, palette.metalBright, {
              localRotY: stairRotY,
            });
          }
          // Handrail collider + top cap
          addBox(
            'metal',
            rx,
            segFloorY + 0.52,
            rz,
            0.08,
            1.04,
            segLen + 0.04,
            palette.metal,
            { collide: true, localRotY: stairRotY },
          );
          addBox(
            detailBucket,
            rx,
            segFloorY + 1.0,
            rz,
            0.09,
            0.07,
            segLen + 0.06,
            isMetalStair ? palette.metalBright : palette.woodDark,
            { collide: false, localRotY: stairRotY },
          );
        }
      }

      const [wx, wz] = toWorldXZ(cxLocal, czLocal);
      const totalYaw = b.rotationY + stairRotY;
      walkableSurfaces.push({
        kind: 'stair',
        cx: wx,
        cz: wz,
        halfW: width * 0.5,
        halfD: length * 0.5,
        cosY: Math.cos(totalYaw),
        sinY: Math.sin(totalYaw),
        startY: baseY + startLocalY,
        endY: baseY + endLocalY,
        undersideY: baseY + startLocalY - 0.35,
        stairSteps: steps,
        surface: bucketToImpactSurface(bucket),
      });
    };

    const addDoor = (
      lx: number,
      yFloor: number,
      lz: number,
      doorW: number,
      doorH: number,
      facingZWall: boolean,
      isMetalDoor = false,
      initialOpen = false,
      label = 'DOOR',
    ): void => {
      const doorLocalYaw = facingZWall ? 0 : Math.PI * 0.5;
      const baseYaw = b.rotationY + doorLocalYaw;
      const [centerWx, centerWz] = toWorldXZ(lx, lz);

      const cosDoor = Math.cos(baseYaw);
      const sinDoor = Math.sin(baseYaw);
      const hingeX = centerWx - doorW * 0.5 * cosDoor;
      const hingeZ = centerWz + doorW * 0.5 * sinDoor;

      const pivotGroup = new THREE.Group();
      pivotGroup.position.set(hingeX, baseY + yFloor, hingeZ);
      const swingSign = 1;
      const openAngle = initialOpen ? Math.PI * 0.52 : 0;
      pivotGroup.rotation.y = baseYaw + openAngle * swingSign;

      const leafMesh = populateArchitecturalDoorLeaf(
        pivotGroup,
        doorW,
        doorH,
        isMetalDoor,
        disableDoorShadows,
        doorAssets,
      );

      root.add(pivotGroup);
      doorLeafMeshes.push(leafMesh);

      doors.push({
        id: `${b.id}-door-${ctx.doorCounter++}`,
        label,
        pivotGroup,
        leafMesh,
        centerX: centerWx,
        centerZ: centerWz,
        halfW: doorW * 0.5,
        halfD: 0.14,
        cosY: cosDoor,
        sinY: sinDoor,
        minY: baseY + yFloor,
        maxY: baseY + yFloor + doorH,
        baseYaw,
        swingSign,
        isOpen: initialOpen,
        currentAngle: openAngle,
        surface: isMetalDoor ? 'metal' : 'wood',
      });
    };

    const addWallX = (
      x0: number,
      x1: number,
      lz: number,
      y0: number,
      y1: number,
      thick: number,
      color: string,
      openings: Array<
        | {
            kind: 'door';
            cx: number;
            w: number;
            h: number;
            addInteractiveDoor?: boolean;
            open?: boolean;
            steel?: boolean;
            label?: string;
            sconce?: boolean;
          }
        | { kind: 'window'; cx: number; w: number; sillH: number; winH: number; broken?: boolean; shutters?: boolean }
      >,
      wallBucket: BuildingMaterialBucket = 'masonry',
    ): void => {
      const sorted = [...openings].sort((a, c) => a.cx - c.cx);
      let cursor = x0;
      const h = y1 - y0;
      const isInteriorWall = thick <= 0.2;
      const mainBucket: BuildingMaterialBucket = isInteriorWall ? (wallBucket === 'masonry' ? 'plaster' : wallBucket) : wallBucket;

      for (const op of sorted) {
        const opStart = Math.max(x0, op.cx - op.w * 0.5);
        const opEnd = Math.min(x1, op.cx + op.w * 0.5);
        const spanW = opStart - cursor;
        if (spanW > 0.04) {
          addBox(mainBucket, (cursor + opStart) * 0.5, y0 + h * 0.5, lz, spanW, h, thick, color, {
            collide: true,
            ao: { bottomAo: 0.74, topAo: 0.96 },
          });
          // Baseboard skirting on solid wall span (detail LOD, non-colliding)
          addBox(
            'detailWood',
            (cursor + opStart) * 0.5,
            y0 + 0.06,
            lz,
            spanW,
            0.12,
            thick + 0.03,
            palette.woodDark,
          );
        }

        if (op.kind === 'door') {
          const lintelH = y1 - (y0 + op.h);
          if (lintelH > 0.04) {
            addBox(
              mainBucket,
              op.cx,
              y0 + op.h + lintelH * 0.5,
              lz,
              opEnd - opStart,
              lintelH,
              thick,
              color,
              { collide: true },
            );
          }
          const frameBucket: BuildingMaterialBucket = op.steel ? 'metal' : 'wood';
          const frameColor = op.steel ? palette.metal : palette.trim;
          // Raised door casing jambs + lintel header + threshold sill
          addBox(frameBucket, opStart + 0.04, y0 + op.h * 0.5, lz, 0.09, op.h, thick + 0.06, frameColor);
          addBox(frameBucket, opEnd - 0.04, y0 + op.h * 0.5, lz, 0.09, op.h, thick + 0.06, frameColor);
          addBox(frameBucket, op.cx, y0 + op.h + 0.045, lz, op.w + 0.12, 0.1, thick + 0.07, frameColor);
          addBox('detailConcrete', op.cx, y0 + 0.015, lz, op.w, 0.03, thick + 0.12, palette.concreteBase);

          if (op.sconce && !isInteriorWall) {
            const signZ = lz >= 0 ? 1 : -1;
            const sconceZ = lz + signZ * (thick * 0.5 + 0.09);
            addBox('detailMetal', op.cx - op.w * 0.5 - 0.24, y0 + op.h - 0.25, sconceZ, 0.14, 0.24, 0.14, palette.metal);
            addBox('detailWarmLight', op.cx - op.w * 0.5 - 0.24, y0 + op.h - 0.28, sconceZ + signZ * 0.03, 0.1, 0.16, 0.08, '#ffedd5');
            addBox('detailMetal', op.cx + op.w * 0.5 + 0.24, y0 + op.h - 0.25, sconceZ, 0.14, 0.24, 0.14, palette.metal);
            addBox('detailWarmLight', op.cx + op.w * 0.5 + 0.24, y0 + op.h - 0.28, sconceZ + signZ * 0.03, 0.1, 0.16, 0.08, '#ffedd5');
          }

          if (op.addInteractiveDoor !== false) {
            addDoor(
              op.cx,
              y0,
              lz,
              op.w - 0.08,
              op.h - 0.04,
              true,
              op.steel,
              op.open ?? false,
              op.label,
            );
          }
        } else {
          addBox(mainBucket, op.cx, y0 + op.sillH * 0.5, lz, opEnd - opStart, op.sillH, thick, color, {
            collide: true,
            ao: { bottomAo: 0.74, topAo: 0.96 },
          });
          const topY = y0 + op.sillH + op.winH;
          const lintelH = y1 - topY;
          if (lintelH > 0.04) {
            addBox(
              mainBucket,
              op.cx,
              topY + lintelH * 0.5,
              lz,
              opEnd - opStart,
              lintelH,
              thick,
              color,
              { collide: true },
            );
          }
          // Architectural sill ledge & header stone lintel
          addBox('concrete', op.cx, y0 + op.sillH + 0.035, lz, op.w + 0.18, 0.08, thick + 0.16, palette.concreteBase);
          addBox('concrete', op.cx, topY - 0.025, lz, op.w + 0.16, 0.09, thick + 0.12, palette.concreteBase);

          // Fine window sash & mullions (detail LOD, non-colliding so vaulting stays smooth)
          const sashColor = palette.metal;
          addBox('detailMetal', opStart + 0.04, y0 + op.sillH + op.winH * 0.5, lz, 0.07, op.winH, thick + 0.05, sashColor);
          addBox('detailMetal', opEnd - 0.04, y0 + op.sillH + op.winH * 0.5, lz, 0.07, op.winH, thick + 0.05, sashColor);
          if (op.w >= 1.5) {
            addBox('detailMetal', op.cx, y0 + op.sillH + op.winH * 0.5, lz, 0.055, op.winH - 0.08, 0.07, sashColor);
          }
          if (op.winH >= 1.35) {
            addBox('detailMetal', op.cx, y0 + op.sillH + op.winH * 0.72, lz, op.w - 0.08, 0.05, 0.07, sashColor);
          }
          if (op.shutters && !op.broken && !isInteriorWall) {
            const signZ = lz >= 0 ? 1 : -1;
            const shutZ = lz + signZ * (thick * 0.5 + 0.04);
            addBox('detailWood', opStart - 0.22, y0 + op.sillH + op.winH * 0.5, shutZ, 0.36, op.winH, 0.05, palette.woodDark);
            addBox('detailWood', opEnd + 0.22, y0 + op.sillH + op.winH * 0.5, shutZ, 0.36, op.winH, 0.05, palette.woodDark);
          }

          const isVaultable = op.sillH <= 1.35 && op.winH >= 1.0 && op.w >= 1.2;
          const [wcx, wcz] = toWorldXZ(op.cx, lz);
          let glassMesh: THREE.Mesh | undefined;
          if (!op.broken) {
            if (isVaultable) {
              glassMesh = new THREE.Mesh(UNIT_BOX, breakableGlassMat);
              const wcy = baseY + y0 + op.sillH + op.winH * 0.5;
              glassMesh.position.set(wcx, wcy, wcz);
              glassMesh.scale.set(Math.max(0.2, op.w - 0.1), Math.max(0.2, op.winH - 0.1), 0.04);
              glassMesh.rotation.y = b.rotationY;
              glassMesh.userData.surfaceType = 'glass';
              const glassEntry = getOrCreateGlassGroup();
              glassEntry.group.add(glassMesh);
              const pad = op.w * 0.5 + 0.5;
              glassEntry.bounds.expandByPoint(new THREE.Vector3(wcx - pad, wcy - op.winH * 0.5, wcz - pad));
              glassEntry.bounds.expandByPoint(new THREE.Vector3(wcx + pad, wcy + op.winH * 0.5, wcz + pad));
            } else {
              addBox('glass', op.cx, y0 + op.sillH + op.winH * 0.5, lz, op.w - 0.1, op.winH - 0.1, 0.04, '#bae6fd');
            }
          } else {
            addBox('detailWood', op.cx - 0.12, y0 + op.sillH + op.winH * 0.35, lz, op.w * 0.74, 0.16, 0.05, palette.woodDark, {
              localRotY: 0.06,
            });
            addBox('detailWood', op.cx + 0.14, y0 + op.sillH + op.winH * 0.62, lz, op.w * 0.68, 0.14, 0.05, palette.woodDark, {
              localRotY: -0.05,
            });
          }
          if (isVaultable) {
            windows.push({
              id: `${b.id}-win-${ctx.windowCounter++}`,
              cx: wcx,
              cz: wcz,
              floorY: baseY + y0,
              sillTopY: baseY + y0 + op.sillH,
              lintelBottomY: baseY + topY,
              halfSpan: op.w * 0.5,
              halfThick: thick * 0.5,
              tangentX: cosB,
              tangentZ: -sinB,
              normalX: sinB,
              normalZ: cosB,
              broken: Boolean(op.broken),
              glassMesh,
            });
          }
        }
        cursor = Math.max(cursor, opEnd);
      }

      if (x1 > cursor + 0.04) {
        const spanW = x1 - cursor;
        addBox(mainBucket, (cursor + x1) * 0.5, y0 + h * 0.5, lz, spanW, h, thick, color, {
          collide: true,
          ao: { bottomAo: 0.74, topAo: 0.96 },
        });
        addBox(
          'detailWood',
          (cursor + x1) * 0.5,
          y0 + 0.06,
          lz,
          spanW,
          0.12,
          thick + 0.03,
          palette.woodDark,
        );
      }
    };

    const addWallZ = (
      lx: number,
      z0: number,
      z1: number,
      y0: number,
      y1: number,
      thick: number,
      color: string,
      openings: Array<
        | {
            kind: 'door';
            cz: number;
            w: number;
            h: number;
            addInteractiveDoor?: boolean;
            open?: boolean;
            steel?: boolean;
            label?: string;
            sconce?: boolean;
          }
        | { kind: 'window'; cz: number; w: number; sillH: number; winH: number; broken?: boolean; shutters?: boolean }
      >,
      wallBucket: BuildingMaterialBucket = 'masonry',
    ): void => {
      const sorted = [...openings].sort((a, c) => a.cz - c.cz);
      let cursor = z0;
      const h = y1 - y0;
      const isInteriorWall = thick <= 0.2;
      const mainBucket: BuildingMaterialBucket = isInteriorWall ? (wallBucket === 'masonry' ? 'plaster' : wallBucket) : wallBucket;

      for (const op of sorted) {
        const opStart = Math.max(z0, op.cz - op.w * 0.5);
        const opEnd = Math.min(z1, op.cz + op.w * 0.5);
        const spanD = opStart - cursor;
        if (spanD > 0.04) {
          addBox(mainBucket, lx, y0 + h * 0.5, (cursor + opStart) * 0.5, thick, h, spanD, color, {
            collide: true,
            ao: { bottomAo: 0.74, topAo: 0.96 },
          });
          addBox(
            'detailWood',
            lx,
            y0 + 0.06,
            (cursor + opStart) * 0.5,
            thick + 0.03,
            0.12,
            spanD,
            palette.woodDark,
          );
        }

        if (op.kind === 'door') {
          const lintelH = y1 - (y0 + op.h);
          if (lintelH > 0.04) {
            addBox(
              mainBucket,
              lx,
              y0 + op.h + lintelH * 0.5,
              op.cz,
              thick,
              lintelH,
              opEnd - opStart,
              color,
              { collide: true },
            );
          }
          const frameBucket: BuildingMaterialBucket = op.steel ? 'metal' : 'wood';
          const frameColor = op.steel ? palette.metal : palette.trim;
          addBox(frameBucket, lx, y0 + op.h * 0.5, opStart + 0.04, thick + 0.06, op.h, 0.09, frameColor);
          addBox(frameBucket, lx, y0 + op.h * 0.5, opEnd - 0.04, thick + 0.06, op.h, 0.09, frameColor);
          addBox(frameBucket, lx, y0 + op.h + 0.045, op.cz, thick + 0.07, 0.1, op.w + 0.12, frameColor);
          addBox('detailConcrete', lx, y0 + 0.015, op.cz, thick + 0.12, 0.03, op.w, palette.concreteBase);

          if (op.sconce && !isInteriorWall) {
            const signX = lx >= 0 ? 1 : -1;
            const sconceX = lx + signX * (thick * 0.5 + 0.09);
            addBox('detailMetal', sconceX, y0 + op.h - 0.25, op.cz - op.w * 0.5 - 0.24, 0.14, 0.24, 0.14, palette.metal);
            addBox('detailWarmLight', sconceX + signX * 0.03, y0 + op.h - 0.28, op.cz - op.w * 0.5 - 0.24, 0.08, 0.16, 0.1, '#ffedd5');
            addBox('detailMetal', sconceX, y0 + op.h - 0.25, op.cz + op.w * 0.5 + 0.24, 0.14, 0.24, 0.14, palette.metal);
            addBox('detailWarmLight', sconceX + signX * 0.03, y0 + op.h - 0.28, op.cz + op.w * 0.5 + 0.24, 0.08, 0.16, 0.1, '#ffedd5');
          }

          if (op.addInteractiveDoor !== false) {
            addDoor(
              lx,
              y0,
              op.cz,
              op.w - 0.08,
              op.h - 0.04,
              false,
              op.steel,
              op.open ?? false,
              op.label,
            );
          }
        } else {
          addBox(mainBucket, lx, y0 + op.sillH * 0.5, op.cz, thick, op.sillH, opEnd - opStart, color, {
            collide: true,
            ao: { bottomAo: 0.74, topAo: 0.96 },
          });
          const topY = y0 + op.sillH + op.winH;
          const lintelH = y1 - topY;
          if (lintelH > 0.04) {
            addBox(
              mainBucket,
              lx,
              topY + lintelH * 0.5,
              op.cz,
              thick,
              lintelH,
              opEnd - opStart,
              color,
              { collide: true },
            );
          }
          addBox('concrete', lx, y0 + op.sillH + 0.035, op.cz, thick + 0.16, 0.08, op.w + 0.18, palette.concreteBase);
          addBox('concrete', lx, topY - 0.025, op.cz, thick + 0.12, 0.09, op.w + 0.16, palette.concreteBase);

          const sashColor = palette.metal;
          addBox('detailMetal', lx, y0 + op.sillH + op.winH * 0.5, opStart + 0.04, thick + 0.05, op.winH, 0.07, sashColor);
          addBox('detailMetal', lx, y0 + op.sillH + op.winH * 0.5, opEnd - 0.04, thick + 0.05, op.winH, 0.07, sashColor);
          if (op.w >= 1.5) {
            addBox('detailMetal', lx, y0 + op.sillH + op.winH * 0.5, op.cz, 0.07, op.winH - 0.08, 0.055, sashColor);
          }
          if (op.winH >= 1.35) {
            addBox('detailMetal', lx, y0 + op.sillH + op.winH * 0.72, op.cz, 0.07, 0.05, op.w - 0.08, sashColor);
          }
          if (op.shutters && !op.broken && !isInteriorWall) {
            const signX = lx >= 0 ? 1 : -1;
            const shutX = lx + signX * (thick * 0.5 + 0.04);
            addBox('detailWood', shutX, y0 + op.sillH + op.winH * 0.5, opStart - 0.22, 0.05, op.winH, 0.36, palette.woodDark);
            addBox('detailWood', shutX, y0 + op.sillH + op.winH * 0.5, opEnd + 0.22, 0.05, op.winH, 0.36, palette.woodDark);
          }

          const isVaultable = op.sillH <= 1.35 && op.winH >= 1.0 && op.w >= 1.2;
          const [wcx, wcz] = toWorldXZ(lx, op.cz);
          let glassMesh: THREE.Mesh | undefined;
          if (!op.broken) {
            if (isVaultable) {
              glassMesh = new THREE.Mesh(UNIT_BOX, breakableGlassMat);
              const wcy = baseY + y0 + op.sillH + op.winH * 0.5;
              glassMesh.position.set(wcx, wcy, wcz);
              glassMesh.scale.set(0.04, Math.max(0.2, op.winH - 0.1), Math.max(0.2, op.w - 0.1));
              glassMesh.rotation.y = b.rotationY;
              glassMesh.userData.surfaceType = 'glass';
              const glassEntry = getOrCreateGlassGroup();
              glassEntry.group.add(glassMesh);
              const pad = op.w * 0.5 + 0.5;
              glassEntry.bounds.expandByPoint(new THREE.Vector3(wcx - pad, wcy - op.winH * 0.5, wcz - pad));
              glassEntry.bounds.expandByPoint(new THREE.Vector3(wcx + pad, wcy + op.winH * 0.5, wcz + pad));
            } else {
              addBox('glass', lx, y0 + op.sillH + op.winH * 0.5, op.cz, 0.04, op.winH - 0.1, op.w - 0.1, '#bae6fd');
            }
          } else {
            addBox('detailWood', lx, y0 + op.sillH + op.winH * 0.35, op.cz + 0.1, 0.05, 0.16, op.w * 0.74, palette.woodDark);
            addBox('detailWood', lx, y0 + op.sillH + op.winH * 0.62, op.cz - 0.08, 0.05, 0.14, op.w * 0.68, palette.woodDark);
          }
          if (isVaultable) {
            windows.push({
              id: `${b.id}-win-${ctx.windowCounter++}`,
              cx: wcx,
              cz: wcz,
              floorY: baseY + y0,
              sillTopY: baseY + y0 + op.sillH,
              lintelBottomY: baseY + topY,
              halfSpan: op.w * 0.5,
              halfThick: thick * 0.5,
              tangentX: sinB,
              tangentZ: cosB,
              normalX: cosB,
              normalZ: -sinB,
              broken: Boolean(op.broken),
              glassMesh,
            });
          }
        }
        cursor = Math.max(cursor, opEnd);
      }

      if (z1 > cursor + 0.04) {
        const spanD = z1 - cursor;
        addBox(mainBucket, lx, y0 + h * 0.5, (cursor + z1) * 0.5, thick, h, spanD, color, {
          collide: true,
          ao: { bottomAo: 0.74, topAo: 0.96 },
        });
        addBox(
          'detailWood',
          lx,
          y0 + 0.06,
          (cursor + z1) * 0.5,
          thick + 0.03,
          0.12,
          spanD,
          palette.woodDark,
        );
      }
    };

    const addArchitecturalEnvelope = (
      hw: number,
      hd: number,
      f0: number,
      floors: number,
      opts: {
        plinthColor?: string;
        trimColor?: string;
        porticoCx?: number;
        porticoW?: number;
        porticoBucket?: BuildingMaterialBucket;
        pilasters?: boolean;
        eaveOverhang?: boolean;
        industrial?: boolean;
      } = {},
    ): void => {
      const topWallY = f0 + floors * FLOOR_HEIGHT;
      const plinthCol = opts.plinthColor ?? palette.concreteBase;
      const trimCol = opts.trimColor ?? palette.trim;

      // Stepped architectural foundation plinth & water-table cap
      addBox('concrete', 0, -0.22, 0, b.width + 0.72, 0.44, b.depth + 0.72, plinthCol, {
        ao: { bottomAo: 0.65, topAo: 0.92 },
      });
      addBox('detailConcrete', 0, f0 - 0.06, 0, b.width + 0.44, 0.1, b.depth + 0.44, trimCol);

      // Corner & mid-span vertical pilasters for crisp silhouette depth
      if (opts.pilasters !== false) {
        const pilH = topWallY - f0;
        const pilY = f0 + pilH * 0.5;
        for (const sx of [-hw, hw]) {
          for (const sz of [-hd, hd]) {
            addBox('concrete', sx, pilY, sz, 0.42, pilH, 0.42, trimCol, {
              ao: { bottomAo: 0.74, topAo: 0.96 },
            });
          }
        }
      }

      // Inter-floor belt courses & projecting roof cornice molding
      for (let f = 1; f < floors; f++) {
        const by = f0 + f * FLOOR_HEIGHT - SLAB_THICK * 0.5;
        addBox('detailConcrete', 0, by, hd + 0.05, b.width + 0.32, 0.16, 0.16, trimCol);
        addBox('detailConcrete', 0, by, -hd - 0.05, b.width + 0.32, 0.16, 0.16, trimCol);
        addBox('detailConcrete', -hw - 0.05, by, 0, 0.16, 0.16, b.depth + 0.32, trimCol);
        addBox('detailConcrete', hw + 0.05, by, 0, 0.16, 0.16, b.depth + 0.32, trimCol);
      }
      const corniceY = topWallY - 0.06;
      addBox('concrete', 0, corniceY, hd + 0.08, b.width + 0.48, 0.18, 0.24, trimCol);
      addBox('concrete', 0, corniceY, -hd - 0.08, b.width + 0.48, 0.18, 0.24, trimCol);
      addBox('concrete', -hw - 0.08, corniceY, 0, 0.24, 0.18, b.depth + 0.48, trimCol);
      addBox('concrete', hw + 0.08, corniceY, 0, 0.24, 0.18, b.depth + 0.48, trimCol);

      // Terracotta / Slate pitched roof eave skirts (perimeter overhang keeping rooftop deck clear)
      if (opts.eaveOverhang) {
        const eaveH = 0.72;
        const eaveD = 1.05;
        const eaveY = topWallY + eaveH * 0.35;
        addWedge('roofTile', 0, eaveY, hd + 0.22, b.width + 1.1, eaveH, eaveD, palette.roofShingle, 0);
        addWedge('roofTile', 0, eaveY, -hd - 0.22, b.width + 1.1, eaveH, eaveD, palette.roofShingle, Math.PI);
        addWedge('roofTile', hw + 0.22, eaveY, 0, b.depth + 1.1, eaveH, eaveD, palette.roofShingle, Math.PI * 0.5);
        addWedge('roofTile', -hw - 0.22, eaveY, 0, b.depth + 1.1, eaveH, eaveD, palette.roofShingle, -Math.PI * 0.5);
      }

      // Covered front entry portico awning & columns + stone welcome stoop
      if (opts.porticoW && opts.porticoW > 1.0) {
        const pcx = opts.porticoCx ?? 0;
        const pw = opts.porticoW;
        const pd = 1.55;
        const pz = hd + pd * 0.5 + 0.06;
        const canopyY = f0 + 2.86;
        const pBucket = opts.porticoBucket ?? (opts.industrial ? 'metal' : 'concrete');
        const pColor = opts.industrial ? palette.metal : trimCol;

        addBox(pBucket, pcx, canopyY, pz, pw, 0.18, pd, pColor, {
          ao: { undersideAo: 0.62, topAo: 1.0 },
        });
        if (!opts.industrial) {
          addGablePrism('roofTile', pcx, canopyY + 0.34, pz, pw + 0.24, 0.5, pd + 0.2, palette.roofShingle);
        } else {
          addBox('detailMetal', pcx, canopyY + 0.12, pz + pd * 0.45, pw + 0.12, 0.08, 0.1, palette.metalBright);
        }
        // Cylindrical entry columns tucked tightly at edges (clear of doorway walk path)
        for (const side of [-1, 1]) {
          const colX = pcx + side * (pw * 0.5 - 0.16);
          const colZ = hd + pd - 0.16;
          addCylinder(
            opts.industrial ? 'detailMetal' : 'detailConcrete',
            colX,
            f0 + (canopyY - f0) * 0.5,
            colZ,
            0.22,
            canopyY - f0,
            opts.industrial ? palette.metal : palette.wallInner,
            { collide: true },
          );
          addBox('detailConcrete', colX, f0 + 0.12, colZ, 0.36, 0.24, 0.36, plinthCol);
        }
        // Flush stone welcome stoop pad
        addBox('detailConcrete', pcx, f0 - 0.04, hd + 0.68, pw - 0.1, 0.12, 1.35, plinthCol);
        // Warm overhead portico downlight
        addBox('detailWarmLight', pcx, canopyY - 0.1, pz, 0.45, 0.05, 0.28, '#fff7ed');
      }
    };

    const pushSeatSpot = (
      lx: number,
      yFloor: number,
      lz: number,
      rotY: number,
      seatHeight: number,
      standLocalX: number,
      standLocalZ: number,
      label: string,
    ): void => {
      const [sx, sz] = toWorldXZ(lx, lz);
      const [stx, stz] = toWorldXZ(standLocalX, standLocalZ);
      seats.push({
        id: `${b.id}-seat-${ctx.seatCounter++}`,
        label,
        seatX: sx,
        seatY: baseY + yFloor + seatHeight,
        seatZ: sz,
        facingYaw: b.rotationY + rotY,
        standX: stx,
        standZ: stz,
      });
    };

    const addCeilingLight = (lx: number, yFloor: number, lz: number, wide = false): void => {
      const ceilY = yFloor + FLOOR_HEIGHT - SLAB_THICK - 0.03;
      const w = wide ? 1.15 : 0.48;
      const d = wide ? 0.36 : 0.48;
      addBox('detailMetal', lx, ceilY + 0.015, lz, w + 0.08, 0.03, d + 0.08, palette.metalBright);
      addBox('detailWarmLight', lx, ceilY - 0.008, lz, w, 0.03, d, '#fff7ed');
    };

    const addAreaRug = (
      lx: number,
      yFloor: number,
      lz: number,
      w: number,
      d: number,
      colorHex: string,
      rotY = 0,
    ): void => {
      addBox('detailFabric', lx, yFloor + 0.015, lz, w, 0.024, d, colorHex, { localRotY: rotY });
      addBox('detailFabric', lx, yFloor + 0.018, lz, Math.max(0.2, w - 0.24), 0.024, Math.max(0.2, d - 0.24), palette.wallInner, {
        localRotY: rotY,
      });
    };

    const addWallArt = (
      lx: number,
      yFloor: number,
      lz: number,
      rotY: number,
      accentHex = palette.fabricA,
    ): void => {
      const cy = yFloor + 1.85;
      addBox('detailWood', lx, cy, lz, 1.15, 0.78, 0.05, palette.woodDark, { localRotY: rotY });
      addBox('detailFabric', lx + 0.015 * Math.sin(rotY), cy, lz + 0.015 * Math.cos(rotY), 0.98, 0.62, 0.06, accentHex, {
        localRotY: rotY,
      });
    };

    const addIndoorPlant = (lx: number, yFloor: number, lz: number): void => {
      addCylinder('detailConcrete', lx, yFloor + 0.22, lz, 0.42, 0.44, palette.concreteBase);
      addCylinder('detailWood', lx, yFloor + 0.45, lz, 0.36, 0.04, '#3f2e21');
      addCylinder('detailFabric', lx, yFloor + 0.72, lz, 0.56, 0.5, '#15803d');
      addCylinder('detailFabric', lx + 0.1, yFloor + 0.98, lz - 0.06, 0.36, 0.36, '#166534');
    };

    const addBookshelf = (lx: number, yFloor: number, lz: number, rotY = 0): void => {
      const cosR = Math.cos(rotY);
      const sinR = Math.sin(rotY);
      const tx = (x: number, z: number): [number, number] => [lx + x * cosR + z * sinR, lz - x * sinR + z * cosR];
      addBox('wood', lx, yFloor + 1.05, lz, 1.35, 2.1, 0.42, palette.woodDark, { collide: true, localRotY: rotY });
      const bookCols = [palette.fabricA, palette.fabricB, palette.fabricC, '#f1f5f9'];
      for (let shelf = 0; shelf < 3; shelf++) {
        const sy = yFloor + 0.45 + shelf * 0.55;
        const [bx, bz] = tx(0, 0.06);
        addBox('detailFabric', bx, sy, bz, 1.12, 0.28, 0.32, bookCols[shelf % bookCols.length], { localRotY: rotY });
      }
    };

    const addRooftopHvac = (lx: number, roofY: number, lz: number): void => {
      addBox('metal', lx, roofY + 0.55, lz, 2.2, 1.1, 1.45, '#475569', { collide: true });
      addBox('detailMetal', lx - 0.55, roofY + 1.12, lz, 0.85, 0.08, 0.85, '#1e293b');
      addCylinder('detailMetal', lx - 0.55, roofY + 1.14, lz, 0.72, 0.1, '#94a3b8');
      addBox('detailMetal', lx + 0.55, roofY + 1.12, lz, 0.85, 0.08, 0.85, '#1e293b');
      addCylinder('detailMetal', lx + 0.55, roofY + 1.14, lz, 0.72, 0.1, '#94a3b8');
      addBox('detailMetal', lx + 1.25, roofY + 0.35, lz, 0.35, 0.7, 0.45, palette.metal);
    };

    const addWaterTank = (lx: number, roofY: number, lz: number): void => {
      addBox('metal', lx, roofY + 0.28, lz, 1.55, 0.56, 1.55, '#334155', { collide: true });
      addCylinder('metal', lx, roofY + 1.32, lz, 1.45, 1.55, '#64748b', { collide: true });
      addCylinder('detailMetal', lx, roofY + 2.15, lz, 1.52, 0.12, '#475569');
    };

    const addSofa = (lx: number, yFloor: number, lz: number, rotY: number, color = palette.fabricA): void => {
      const cosR = Math.cos(rotY);
      const sinR = Math.sin(rotY);
      const tx = (x: number, z: number): [number, number] => [lx + x * cosR + z * sinR, lz - x * sinR + z * cosR];
      // Hardwood plinth base + dual seat cushions + angled backrest + armrests + throw pillows
      addBox('wood', lx, yFloor + 0.08, lz, 2.12, 0.16, 0.9, palette.woodDark, { collide: false, localRotY: rotY });
      addBox('fabric', lx, yFloor + 0.3, lz, 2.08, 0.28, 0.88, color, { collide: true, steppable: true, localRotY: rotY });
      const [bx, bz] = tx(0, -0.34);
      addBox('fabric', bx, yFloor + 0.64, bz, 2.1, 0.56, 0.2, color, { collide: true, localRotY: rotY });
      for (const s of [-0.94, 0.94]) {
        const [ax, az] = tx(s, 0);
        addBox('wood', ax, yFloor + 0.44, az, 0.2, 0.52, 0.88, palette.woodDark, { collide: false, localRotY: rotY });
      }
      for (const px of [-0.62, 0.62]) {
        const [plx, plz] = tx(px, -0.14);
        addBox('detailFabric', plx, yFloor + 0.52, plz, 0.36, 0.3, 0.14, '#f8fafc', { localRotY: rotY + (px < 0 ? 0.12 : -0.12) });
      }
      for (const sx of [-0.46, 0.46]) {
        const [seatLx, seatLz] = tx(sx, 0.14);
        const [standLx, standLz] = tx(sx, 0.88);
        pushSeatSpot(seatLx, yFloor, seatLz, rotY, 0.45, standLx, standLz, 'SOFA');
      }
    };

    const addChair = (
      lx: number,
      yFloor: number,
      lz: number,
      rotY = 0,
      seatColor = palette.fabricB,
      label = 'CHAIR',
      standSideLocal: [number, number] = [0, 0.66],
    ): void => {
      const cosR = Math.cos(rotY);
      const sinR = Math.sin(rotY);
      const tx = (x: number, z: number): [number, number] => [lx + x * cosR + z * sinR, lz - x * sinR + z * cosR];
      for (const fx of [-0.21, 0.21]) {
        for (const fz of [-0.21, 0.21]) {
          const [legX, legZ] = tx(fx, fz);
          addBox('detailWood', legX, yFloor + 0.2, legZ, 0.06, 0.4, 0.06, palette.woodDark, { localRotY: rotY });
        }
      }
      addBox('fabric', lx, yFloor + 0.43, lz, 0.54, 0.08, 0.54, seatColor, { collide: true, localRotY: rotY });
      const [bx, bz] = tx(0, -0.23);
      addBox('fabric', bx, yFloor + 0.71, bz, 0.54, 0.52, 0.09, seatColor, { collide: true, localRotY: rotY });
      const [seatLx, seatLz] = tx(0, 0.05);
      const [standLx, standLz] = tx(standSideLocal[0], standSideLocal[1]);
      pushSeatSpot(seatLx, yFloor, seatLz, rotY, 0.47, standLx, standLz, label);
    };

    const addBench = (
      lx: number,
      yFloor: number,
      lz: number,
      rotY = 0,
      w = 1.85,
      label = 'BENCH',
    ): void => {
      const cosR = Math.cos(rotY);
      const sinR = Math.sin(rotY);
      const tx = (x: number, z: number): [number, number] => [lx + x * cosR + z * sinR, lz - x * sinR + z * cosR];
      addBox('wood', lx, yFloor + 0.42, lz, w, 0.08, 0.58, palette.wood, { collide: true, steppable: true, localRotY: rotY });
      const [bx, bz] = tx(0, -0.24);
      addBox('wood', bx, yFloor + 0.68, bz, w, 0.46, 0.09, palette.woodDark, { collide: true, localRotY: rotY });
      for (const s of [-w * 0.42, w * 0.42]) {
        const [px, pz] = tx(s, 0);
        addBox('metal', px, yFloor + 0.2, pz, 0.1, 0.4, 0.5, palette.metal, { collide: false, localRotY: rotY });
      }
      for (const sx of [-0.42, 0.42]) {
        const [seatLx, seatLz] = tx(sx, 0.08);
        const [standLx, standLz] = tx(sx, 0.72);
        pushSeatSpot(seatLx, yFloor, seatLz, rotY, 0.46, standLx, standLz, label);
      }
    };

    const addTable = (lx: number, yFloor: number, lz: number, w = 1.6, d = 1.0, rotY = 0): void => {
      const cosR = Math.cos(rotY);
      const sinR = Math.sin(rotY);
      const tx = (x: number, z: number): [number, number] => [lx + x * cosR + z * sinR, lz - x * sinR + z * cosR];
      addBox('wood', lx, yFloor + 0.73, lz, w, 0.07, d, palette.wood, { collide: true, localRotY: rotY });
      addBox('detailWood', lx, yFloor + 0.67, lz, w - 0.1, 0.06, d - 0.1, palette.woodDark, { localRotY: rotY });
      for (const sx of [-w * 0.42, w * 0.42]) {
        for (const sz of [-d * 0.4, d * 0.4]) {
          const [px, pz] = tx(sx, sz);
          addBox('metal', px, yFloor + 0.34, pz, 0.07, 0.68, 0.07, palette.trim, { collide: false, localRotY: rotY });
        }
      }
      // Collidable pedestal core for bullet cover
      addBox('metal', lx, yFloor + 0.34, lz, w * 0.72, 0.66, d * 0.62, palette.trim, { collide: true, localRotY: rotY });
    };

    const addBed = (lx: number, yFloor: number, lz: number, rotY = 0, blanketHex = palette.fabricB): void => {
      const cosR = Math.cos(rotY);
      const sinR = Math.sin(rotY);
      const tx = (x: number, z: number): [number, number] => [lx + x * cosR + z * sinR, lz - x * sinR + z * cosR];
      addBox('wood', lx, yFloor + 0.18, lz, 1.42, 0.32, 2.08, palette.woodDark, { collide: true, steppable: true, localRotY: rotY });
      addBox('fabric', lx, yFloor + 0.4, lz, 1.32, 0.18, 1.96, '#f8fafc', { collide: false, localRotY: rotY });
      addBox('fabric', lx, yFloor + 0.45, lz + 0.16 * cosR, 1.34, 0.18, 1.5, blanketHex, { collide: false, localRotY: rotY });
      for (const pxOff of [-0.32, 0.32]) {
        const [px, pz] = tx(pxOff, -0.72);
        addBox('detailFabric', px, yFloor + 0.54, pz, 0.48, 0.12, 0.34, '#ffffff', { localRotY: rotY });
      }
      const [hx, hz] = tx(0, -0.98);
      addBox('wood', hx, yFloor + 0.68, hz, 1.44, 0.84, 0.12, palette.woodDark, { collide: true, localRotY: rotY });
      // Matching nightstand + warm bedside lamp
      const [nx, nz] = tx(1.02, -0.78);
      addBox('detailWood', nx, yFloor + 0.28, nz, 0.46, 0.56, 0.44, palette.woodDark, { localRotY: rotY });
      addCylinder('detailWarmLight', nx, yFloor + 0.68, nz, 0.24, 0.22, '#ffedd5', { localRotY: rotY });
    };

    const addWardrobe = (lx: number, yFloor: number, lz: number, rotY = 0): void => {
      const cosR = Math.cos(rotY);
      const sinR = Math.sin(rotY);
      const tx = (x: number, z: number): [number, number] => [lx + x * cosR + z * sinR, lz - x * sinR + z * cosR];
      addBox('wood', lx, yFloor + 1.05, lz, 1.5, 2.1, 0.62, palette.woodDark, { collide: true, localRotY: rotY });
      const [f1x, f1z] = tx(-0.36, 0.31);
      const [f2x, f2z] = tx(0.36, 0.31);
      addBox('detailWood', f1x, yFloor + 1.05, f1z, 0.66, 1.88, 0.04, palette.wood, { localRotY: rotY });
      addBox('detailWood', f2x, yFloor + 1.05, f2z, 0.66, 1.88, 0.04, palette.wood, { localRotY: rotY });
      const [hx, hz] = tx(0, 0.34);
      addBox('detailMetal', hx, yFloor + 1.05, hz, 0.14, 0.36, 0.04, '#cbd5e1', { localRotY: rotY });
    };

    const addKitchenCounter = (lx: number, yFloor: number, lz: number, w = 2.6, d = 0.72, rotY = 0): void => {
      const cosR = Math.cos(rotY);
      const sinR = Math.sin(rotY);
      const tx = (x: number, z: number): [number, number] => [lx + x * cosR + z * sinR, lz - x * sinR + z * cosR];
      addBox('wood', lx, yFloor + 0.45, lz, w, 0.9, d, palette.woodDark, { collide: true, localRotY: rotY });
      addBox('concrete', lx, yFloor + 0.94, lz, w + 0.08, 0.08, d + 0.08, '#e2e8f0', { collide: false, localRotY: rotY });
      // Stainless sink basin + faucet + wall-mounted upper cabinetry
      const [sx, sz] = tx(-w * 0.22, 0);
      addBox('detailMetal', sx, yFloor + 0.99, sz, 0.62, 0.03, 0.44, '#94a3b8', { localRotY: rotY });
      addBox('detailMetal', sx, yFloor + 1.12, sz - 0.18 * cosR, 0.05, 0.22, 0.05, '#cbd5e1', { localRotY: rotY });
      const [cx2, cz2] = tx(w * 0.18, 0.08);
      addBox('detailWood', cx2, yFloor + 2.45, cz2, w * 0.55, 0.72, 0.42, palette.woodDark, { localRotY: rotY });
    };

    const addDeskSetup = (lx: number, yFloor: number, lz: number, rotY = 0, glowMonitor = true): void => {
      const cosR = Math.cos(rotY);
      const sinR = Math.sin(rotY);
      const tx = (x: number, z: number): [number, number] => [lx + x * cosR + z * sinR, lz - x * sinR + z * cosR];
      addBox('wood', lx, yFloor + 0.74, lz, 1.6, 0.07, 0.76, palette.wood, { collide: true, localRotY: rotY });
      addBox('metal', lx - 0.66 * cosR, yFloor + 0.36, lz + 0.66 * sinR, 0.08, 0.72, 0.66, palette.metal, { collide: true, localRotY: rotY });
      addBox('metal', lx + 0.66 * cosR, yFloor + 0.36, lz - 0.66 * sinR, 0.08, 0.72, 0.66, palette.metal, { collide: true, localRotY: rotY });
      const [mx, mz] = tx(0, -0.18);
      addBox('detailMetal', mx, yFloor + 0.86, mz, 0.12, 0.22, 0.08, '#1e293b', { localRotY: rotY });
      addBox('detailMetal', mx, yFloor + 1.08, mz, 0.84, 0.46, 0.05, '#0f172a', { localRotY: rotY });
      if (glowMonitor) {
        addBox('glowCyan', mx + 0.02 * sinR, yFloor + 1.08, mz + 0.02 * cosR, 0.74, 0.38, 0.06, '#38bdf8', {
          localRotY: rotY,
        });
      }
      // Desktop tower PC & keyboard pad
      const [pcx, pcz] = tx(0.58, -0.08);
      addBox('detailMetal', pcx, yFloor + 0.98, pcz, 0.22, 0.42, 0.44, '#0f172a', { localRotY: rotY });
      addBox('detailFabric', lx, yFloor + 0.785, lz + 0.16 * cosR, 0.68, 0.02, 0.26, '#1e293b', { localRotY: rotY });

      addChair(
        lx + 0.76 * sinR,
        yFloor,
        lz + 0.76 * cosR,
        rotY + Math.PI,
        palette.fabricC,
        'DESK CHAIR',
        [-0.68, -0.1],
      );
    };

    const addCrateStack = (lx: number, yFloor: number, lz: number, tall = false): void => {
      addBox('wood', lx, yFloor + 0.48, lz, 1.05, 0.96, 1.05, palette.wood, { collide: true });
      addBox('detailWood', lx, yFloor + 0.48, lz, 1.1, 0.12, 1.1, palette.woodDark);
      addBox('metal', lx + 1.15, yFloor + 0.42, lz + 0.12, 0.92, 0.84, 0.92, '#475569', { collide: true });
      addBox('detailMetal', lx + 1.15, yFloor + 0.42, lz + 0.12, 0.96, 0.1, 0.96, palette.metalBright);
      if (tall) {
        addBox('wood', lx + 0.45, yFloor + 1.38, lz + 0.06, 0.88, 0.84, 0.88, palette.woodDark, { collide: true });
      }
    };

    const addServerRack = (lx: number, yFloor: number, lz: number, rotY = 0): void => {
      addBox('metal', lx, yFloor + 1.1, lz, 0.9, 2.2, 0.78, '#1e293b', { collide: true, localRotY: rotY });
      addBox('detailMetal', lx, yFloor + 1.1, lz, 0.94, 2.12, 0.68, '#0f172a', { localRotY: rotY });
      addBox('glowCyan', lx, yFloor + 1.55, lz, 0.76, 0.07, 0.82, '#38bdf8', { localRotY: rotY });
      addBox('glowAmber', lx, yFloor + 1.25, lz, 0.76, 0.07, 0.82, '#f59e0b', { localRotY: rotY });
      addBox('glowCyan', lx, yFloor + 0.9, lz, 0.76, 0.07, 0.82, '#38bdf8', { localRotY: rotY });
    };

    const addRoofParapet = (
      minX: number,
      maxX: number,
      minZ: number,
      maxZ: number,
      roofY: number,
      parapetH = 1.02,
      gapFront = false,
      bucket: BuildingMaterialBucket = 'concrete',
      copingColor = palette.metal,
    ): void => {
      const halfP = 0.12;
      if (gapFront) {
        const segW = (maxX - minX) * 0.38;
        const leftCx = (minX + maxX) * 0.5 - (maxX - minX) * 0.3;
        const rightCx = (minX + maxX) * 0.5 + (maxX - minX) * 0.3;
        addBox(bucket, leftCx, roofY + parapetH * 0.5, maxZ - halfP, segW, parapetH, WALL_THICK, palette.roof, {
          collide: true,
        });
        addBox(bucket, rightCx, roofY + parapetH * 0.5, maxZ - halfP, segW, parapetH, WALL_THICK, palette.roof, {
          collide: true,
        });
        addBox('detailMetal', leftCx, roofY + parapetH + 0.03, maxZ - halfP, segW + 0.06, 0.06, WALL_THICK + 0.08, copingColor);
        addBox('detailMetal', rightCx, roofY + parapetH + 0.03, maxZ - halfP, segW + 0.06, 0.06, WALL_THICK + 0.08, copingColor);
      } else {
        addBox(bucket, (minX + maxX) * 0.5, roofY + parapetH * 0.5, maxZ - halfP, maxX - minX, parapetH, WALL_THICK, palette.roof, {
          collide: true,
        });
        addBox('detailMetal', (minX + maxX) * 0.5, roofY + parapetH + 0.03, maxZ - halfP, maxX - minX + 0.08, 0.06, WALL_THICK + 0.08, copingColor);
      }
      addBox(bucket, (minX + maxX) * 0.5, roofY + parapetH * 0.5, minZ + halfP, maxX - minX, parapetH, WALL_THICK, palette.roof, {
        collide: true,
      });
      addBox('detailMetal', (minX + maxX) * 0.5, roofY + parapetH + 0.03, minZ + halfP, maxX - minX + 0.08, 0.06, WALL_THICK + 0.08, copingColor);
      addBox(bucket, minX + halfP, roofY + parapetH * 0.5, (minZ + maxZ) * 0.5, WALL_THICK, parapetH, maxZ - minZ, palette.roof, {
        collide: true,
      });
      addBox('detailMetal', minX + halfP, roofY + parapetH + 0.03, (minZ + maxZ) * 0.5, WALL_THICK + 0.08, 0.06, maxZ - minZ + 0.08, copingColor);
      addBox(bucket, maxX - halfP, roofY + parapetH * 0.5, (minZ + maxZ) * 0.5, WALL_THICK, parapetH, maxZ - minZ, palette.roof, {
        collide: true,
      });
      addBox('detailMetal', maxX - halfP, roofY + parapetH + 0.03, (minZ + maxZ) * 0.5, WALL_THICK + 0.08, 0.06, maxZ - minZ + 0.08, copingColor);
    };

    const addBalcony = (
      cxLocal: number,
      zEdge: number,
      dirZ: 1 | -1,
      width: number,
      depth: number,
      yFloor: number,
      railHex: string,
    ): void => {
      const czLocal = zEdge + dirZ * (depth * 0.5);
      addWalkableRect(
        cxLocal - width * 0.5,
        cxLocal + width * 0.5,
        czLocal - depth * 0.5,
        czLocal + depth * 0.5,
        yFloor,
        0.18,
        palette.concreteBase,
        'concrete',
      );
      // Underside cantilevered concrete corbel brackets
      const corbelCount = Math.max(2, Math.floor(width / 3.4));
      for (let i = 0; i < corbelCount; i++) {
        const bx = cxLocal - width * 0.4 + (corbelCount > 1 ? (i / (corbelCount - 1)) * width * 0.8 : width * 0.4);
        addWedge(
          'detailConcrete',
          bx,
          yFloor - 0.36,
          zEdge + dirZ * (depth * 0.35),
          0.26,
          0.38,
          depth * 0.68,
          palette.concreteBase,
          dirZ > 0 ? 0 : Math.PI,
        );
      }

      const outerZ = zEdge + dirZ * (depth - 0.08);
      const railH = 1.04;
      // Sleek top handrail + base shoe + glass balustrade panels + perimeter collision
      addBox('metal', cxLocal, yFloor + railH - 0.04, outerZ, width, 0.08, 0.12, railHex, { collide: false });
      addBox('metal', cxLocal, yFloor + railH * 0.5, outerZ, width, railH, 0.03, railHex, { collide: true });
      addBox('glass', cxLocal, yFloor + 0.48, outerZ, Math.max(0.4, width - 0.28), 0.78, 0.03, '#bae6fd');

      for (const sideX of [cxLocal - width * 0.5 + 0.07, cxLocal + width * 0.5 - 0.07]) {
        addBox('metal', sideX, yFloor + railH - 0.04, czLocal, 0.12, 0.08, depth, railHex, { collide: false });
        addBox('metal', sideX, yFloor + railH * 0.5, czLocal, 0.03, railH, depth, railHex, { collide: true });
        addBox('glass', sideX, yFloor + 0.48, czLocal, 0.03, 0.78, Math.max(0.3, depth - 0.2), '#bae6fd');
      }
      // Corner & intermediate vertical stanchion posts
      const postCount = Math.max(3, Math.floor(width / 2.2) + 1);
      for (let i = 0; i < postCount; i++) {
        const px = cxLocal - width * 0.5 + 0.07 + (i / (postCount - 1)) * (width - 0.14);
        addCylinder('detailMetal', px, yFloor + railH * 0.5, outerZ, 0.08, railH, palette.metalBright);
      }
    };

    const addInteriorLoot = (
      lx: number,
      yFloor: number,
      lz: number,
      tier: LootTier,
      preferredWeaponId?: string,
    ): void => {
      const [wx, wz] = toWorldXZ(lx, lz);
      lootPoints.push({
        id: `${b.id}-iloot-${ctx.lootCounter++}`,
        x: wx,
        y: baseY + yFloor,
        z: wz,
        yHint: baseY + yFloor,
        tier,
        areaName: b.name,
        preferredWeaponId,
        groupId: b.id,
        buildingStyle: b.style,
      });
    };

    // ============================================================
    // SPACIOUS MULTI-ROOM ARCHETYPE BUILDERS (100% ENTERABLE)
    // ============================================================
    const hw = b.width * 0.5;
    const hd = b.depth * 0.5;
    const f0 = 0.1;

    if (b.style === 'luxury_villa') {
      // 2-Floor Grand Estate: Marble-tiled 1F, Hardwood 2F, Portico, Pitched Eaves & Pergola Roof Deck
      const f1 = f0 + FLOOR_HEIGHT;
      const roofY = f0 + FLOOR_HEIGHT * 2;
      const stairW = 2.4;
      const stairLen = 4.6;
      const s1X = -hw + 1.55;
      const s1Z = 0;
      const s2X = hw - 1.55;
      const s2Z = 0;
      const hallW = Math.max(2.65, Math.min(3.45, hw * 0.27));
      const westWingMinX = s1X + stairW * 0.58;
      const eastWingMaxX = s2X - stairW * 0.58;
      const westRoomCx = (westWingMinX - hallW) * 0.5;
      const eastRoomCx = (hallW + hw) * 0.5;

      addArchitecturalEnvelope(hw, hd, f0, 2, {
        porticoCx: 0,
        porticoW: 4.2,
        eaveOverhang: true,
      });
      addFloorSlabWithCutout(-hw, hw, -hd, hd, f0, 0.2, palette.floor, undefined, 'floorTile');
      addFloorSlabWithCutout(
        -hw,
        hw,
        -hd,
        hd,
        f1,
        SLAB_THICK,
        palette.upperFloor,
        {
          minX: s1X - stairW * 0.56,
          maxX: s1X + stairW * 0.56,
          minZ: s1Z - stairLen * 0.5 + 0.04,
          maxZ: s1Z + stairLen * 0.5 + 0.25,
          openSide: 'north',
          hugWall: 'west',
        },
        'wood',
      );
      addFloorSlabWithCutout(
        -hw,
        hw,
        -hd,
        hd,
        roofY,
        SLAB_THICK,
        palette.roof,
        {
          minX: s2X - stairW * 0.56,
          maxX: s2X + stairW * 0.56,
          minZ: s2Z - stairLen * 0.5 - 0.25,
          maxZ: s2Z + stairLen * 0.5 - 0.04,
          openSide: 'south',
          hugWall: 'east',
        },
        'floorTile',
      );

      // 1F Exterior Perimeter
      addWallX(-hw, hw, hd, f0, f1 - SLAB_THICK, WALL_THICK, palette.wallOuter, [
        { kind: 'window', cx: -hw * 0.58, w: 2.8, sillH: 0.9, winH: 1.75, shutters: true },
        { kind: 'door', cx: 0, w: 3.0, h: 2.75, label: 'VILLA GRAND ENTRY', sconce: true },
        { kind: 'window', cx: hw * 0.58, w: 2.8, sillH: 0.9, winH: 1.75, shutters: true },
      ]);
      addWallX(-hw, hw, -hd, f0, f1 - SLAB_THICK, WALL_THICK, palette.wallOuter, [
        { kind: 'window', cx: -hw * 0.56, w: 2.6, sillH: 0.9, winH: 1.7 },
        { kind: 'door', cx: 0, w: 2.8, h: 2.65, open: true, label: 'PATIO TERRACE DOOR' },
        { kind: 'window', cx: hw * 0.56, w: 2.6, sillH: 0.9, winH: 1.7 },
      ]);
      addWallZ(-hw, -hd, hd, f0, f1 - SLAB_THICK, WALL_THICK, palette.wallOuter, [
        { kind: 'window', cz: -hd * 0.45, w: 2.6, sillH: 0.9, winH: 1.65 },
        { kind: 'window', cz: hd * 0.45, w: 2.6, sillH: 0.9, winH: 1.65 },
      ]);
      addWallZ(hw, -hd, hd, f0, f1 - SLAB_THICK, WALL_THICK, palette.wallOuter, [
        { kind: 'window', cz: -hd * 0.48, w: 2.4, sillH: 0.9, winH: 1.65 },
        { kind: 'door', cz: 0, w: 2.35, h: 2.6, label: 'PORTICO SIDE DOOR', sconce: true },
        { kind: 'window', cz: hd * 0.48, w: 2.4, sillH: 0.9, winH: 1.65 },
      ]);

      // 1F Grand Hallway + Wings (Plaster interior walls)
      addWallZ(-hallW, -hd + 0.2, hd - 2.9, f0, f1 - SLAB_THICK, PART_THICK, palette.wallInner, [
        { kind: 'door', cz: -hd * 0.52, w: 2.25, h: 2.55, addInteractiveDoor: false },
        { kind: 'door', cz: hd * 0.34, w: 2.35, h: 2.55, addInteractiveDoor: false },
      ], 'plaster');
      addWallZ(hallW, -hd + 0.2, hd - 2.9, f0, f1 - SLAB_THICK, PART_THICK, palette.wallInner, [
        { kind: 'door', cz: -hd * 0.52, w: 2.2, h: 2.55, label: 'STUDY DOOR' },
        { kind: 'door', cz: hd * 0.34, w: 2.35, h: 2.55, addInteractiveDoor: false },
      ], 'plaster');
      addWallX(hallW + 0.2, hw - 0.2, -1.6, f0, f1 - SLAB_THICK, PART_THICK, palette.wallInner, [
        { kind: 'door', cx: eastRoomCx, w: 2.2, h: 2.55, addInteractiveDoor: false },
      ], 'plaster');

      // 2F Exterior Perimeter + Balconies
      addWallX(-hw, hw, hd, f1, roofY - SLAB_THICK, WALL_THICK, palette.wallOuter, [
        { kind: 'window', cx: -hw * 0.58, w: 2.6, sillH: 0.9, winH: 1.7, shutters: true },
        { kind: 'door', cx: 0, w: 2.55, h: 2.6, label: 'BALCONY DOOR' },
        { kind: 'window', cx: hw * 0.58, w: 2.6, sillH: 0.9, winH: 1.7, shutters: true },
      ]);
      addWallX(-hw, hw, -hd, f1, roofY - SLAB_THICK, WALL_THICK, palette.wallOuter, [
        { kind: 'window', cx: -hw * 0.52, w: 2.6, sillH: 0.9, winH: 1.65 },
        { kind: 'door', cx: 0, w: 2.35, h: 2.6, label: 'REAR BALCONY' },
        { kind: 'window', cx: hw * 0.52, w: 2.6, sillH: 0.9, winH: 1.65 },
      ]);
      addWallZ(-hw, -hd, hd, f1, roofY - SLAB_THICK, WALL_THICK, palette.wallOuter, [
        { kind: 'window', cz: -hd * 0.42, w: 2.4, sillH: 0.9, winH: 1.65 },
        { kind: 'window', cz: hd * 0.42, w: 2.4, sillH: 0.9, winH: 1.65 },
      ]);
      addWallZ(hw, -hd, hd, f1, roofY - SLAB_THICK, WALL_THICK, palette.wallOuter, [
        { kind: 'window', cz: -hd * 0.42, w: 2.4, sillH: 0.9, winH: 1.65 },
        { kind: 'window', cz: hd * 0.42, w: 2.4, sillH: 0.9, winH: 1.65 },
      ]);

      addWallZ(-hallW, -hd + 0.2, hd - 2.7, f1, roofY - SLAB_THICK, PART_THICK, palette.wallInner, [
        { kind: 'door', cz: -hd * 0.52, w: 2.2, h: 2.55, label: 'MASTER SUITE' },
        { kind: 'door', cz: hd * 0.36, w: 2.25, h: 2.55, addInteractiveDoor: false },
      ], 'plaster');
      addWallZ(hallW, -hd + 0.2, hd - 2.7, f1, roofY - SLAB_THICK, PART_THICK, palette.wallInner, [
        { kind: 'door', cz: -hd * 0.52, w: 2.2, h: 2.55, label: 'GUEST SUITE' },
        { kind: 'door', cz: hd * 0.36, w: 2.25, h: 2.55, addInteractiveDoor: false },
      ], 'plaster');
      addWallX(westWingMinX + 0.08, -hallW - 0.15, -1.2, f1, roofY - SLAB_THICK, PART_THICK, palette.wallInner, [
        { kind: 'door', cx: westRoomCx, w: 2.15, h: 2.5, addInteractiveDoor: false },
      ], 'plaster');

      addBalcony(0, hd, 1, Math.min(13.5, b.width * 0.62), 2.5, f1, palette.metal);
      addBalcony(0, -hd, -1, Math.min(10.8, b.width * 0.48), 2.1, f1, palette.metal);
      addRoofParapet(-hw, hw, -hd, hd, roofY, 1.08);
      // Timber Pergola with slotted roof rafters + stone chimney + rooftop HVAC
      for (let slat = -2.2; slat <= 2.2; slat += 0.72) {
        addBox('detailWood', -2.0, roofY + 2.52, -1.6 + slat, 6.2, 0.14, 0.16, palette.woodDark);
      }
      addBox('wood', -4.9, roofY + 2.46, -1.6, 0.2, 0.22, 4.9, palette.woodDark);
      addBox('wood', 0.9, roofY + 2.46, -1.6, 0.2, 0.22, 4.9, palette.woodDark);
      addBox('metal', -4.9, roofY + 1.25, -3.8, 0.18, 2.5, 0.18, palette.metal, { collide: true });
      addBox('metal', 0.9, roofY + 1.25, -3.8, 0.18, 2.5, 0.18, palette.metal, { collide: true });
      addBox('metal', -4.9, roofY + 1.25, 0.6, 0.18, 2.5, 0.18, palette.metal, { collide: true });
      addBox('metal', 0.9, roofY + 1.25, 0.6, 0.18, 2.5, 0.18, palette.metal, { collide: true });
      addBox('masonry', -hw + 2.6, roofY + 1.15, -hd + 1.1, 1.35, 2.3, 1.05, palette.wallOuter, { collide: true });
      addCylinder('detailConcrete', -hw + 2.35, roofY + 2.42, -hd + 1.1, 0.34, 0.35, palette.concreteBase);
      addCylinder('detailConcrete', -hw + 2.85, roofY + 2.42, -hd + 1.1, 0.34, 0.35, palette.concreteBase);
      addBox('glowCyan', 0, roofY + 0.6, hd - 0.16, b.width * 0.48, 0.1, 0.08, '#38bdf8');

      addStaircase(s1X, s1Z, stairW, stairLen, f0, f1, 'north', palette.wood);
      addStaircase(s2X, s2Z, stairW, stairLen, f1, roofY, 'south', palette.wood);

      // Rich Warm Villa Interiors
      addAreaRug(0, f0, 0, 3.0, b.depth * 0.68, palette.fabricC);
      addAreaRug(westRoomCx, f0, hd * 0.52 + 0.5, 3.2, 2.6, palette.fabricB);
      addSofa(westRoomCx, f0, hd * 0.52, 0, palette.fabricA);
      addTable(westRoomCx, f0, hd * 0.52 + 1.4, 1.6, 0.85, 0);
      addKitchenCounter(hw - 2.3, f0, hd - 1.05, 2.8, 0.75, 0);
      addTable(eastRoomCx, f0, 1.5, 2.1, 1.1, 0);
      addChair(eastRoomCx, f0, 2.4, Math.PI, palette.fabricB, 'DINING CHAIR', [-0.66, 0]);
      addChair(eastRoomCx, f0, 0.6, 0, palette.fabricB, 'DINING CHAIR', [0.66, 0]);
      addDeskSetup(hw - 2.0, f0, -hd + 1.25, 0, true);
      addBookshelf(-hallW - 0.32, f0, -1.6, Math.PI * 0.5);
      addWardrobe(westRoomCx, f0, -hd + 0.85, 0);
      addIndoorPlant(-hallW + 0.55, f0, hd - 1.15);
      addIndoorPlant(hallW - 0.55, f0, hd - 1.15);
      addWallArt(-hallW - 0.12, f0, 0.2, Math.PI * 0.5, palette.fabricA);
      addCeilingLight(0, f0, -1.5, true);
      addCeilingLight(0, f0, 2.5, true);
      addCeilingLight(westRoomCx, f0, hd * 0.45);
      addCeilingLight(eastRoomCx, f0, hd * 0.45);

      addAreaRug(westRoomCx, f1, -hd + 2.2, 3.0, 2.4, palette.fabricC);
      addBed(westRoomCx, f1, -hd + 1.75, 0, palette.fabricB);
      addWardrobe(westRoomCx, f1, hd - 0.95, Math.PI);
      addBed((hallW + eastWingMaxX) * 0.5, f1, -hd + 1.75, 0, palette.fabricA);
      addDeskSetup((hallW + eastWingMaxX) * 0.5, f1, hd - 1.25, Math.PI, true);
      addIndoorPlant(hallW - 0.5, f1, hd - 1.35);
      addCeilingLight(0, f1, 0, true);
      addCeilingLight(westRoomCx, f1, -hd * 0.4);
      addCeilingLight((hallW + eastWingMaxX) * 0.5, f1, 0);
      addBench(2.6, f1, hd + 0.65, 0, 1.8, 'BALCONY BENCH');
      addSofa(-2.0, roofY, -1.6, 0, palette.fabricB);
      addTable(-2.0, roofY, -0.1, 1.6, 0.85, 0);

      addInteriorLoot(0, f0, 1.4, 'medium', 'scar');
      addInteriorLoot(westRoomCx, f0, -hd * 0.45, 'medium');
      addInteriorLoot(westRoomCx, f0, hd * 0.28, 'standard');
      addInteriorLoot(eastRoomCx, f0, hd * 0.48, 'medium');
      addInteriorLoot(eastRoomCx, f0, -hd * 0.52, 'high', 'parafal');
      addInteriorLoot(0, f1, 0, 'medium');
      addInteriorLoot(westRoomCx, f1, -hd * 0.34, 'high', 'ak24');
      addInteriorLoot((hallW + eastWingMaxX) * 0.5, f1, -hd * 0.34, 'high');
      addInteriorLoot(0, f1, hd + 1.25, 'medium');
      addInteriorLoot(0, f1, -hd - 1.05, 'medium');
      addInteriorLoot(-2.0, roofY, 2.0, 'high', 'awm');
      addInteriorLoot(2.8, roofY, -2.6, 'high');
    } else if (b.style === 'apartment_block') {
      // 3-Floor Spacious Apartment Block: Articulated Concrete/Brick Facade, AC Units, HVAC & Water Tank Roof
      const floors = Math.max(3, b.floors ?? 3);
      const f1 = f0 + FLOOR_HEIGHT;
      const f2 = f0 + FLOOR_HEIGHT * 2;
      const roofY = f0 + FLOOR_HEIGHT * floors;
      const stairW = 2.3;
      const stairLen = 4.6;
      const bayW = -hw + 1.55;
      const bayE = hw - 1.55;
      const bayZ = 0;
      const hallW = Math.max(2.55, Math.min(3.25, hw * 0.26));
      const westCrossStart = bayW + stairW * 0.6;
      const eastCrossEnd = bayE - stairW * 0.6;
      const westRoomCx = (westCrossStart - hallW) * 0.5;
      const eastRoomCx = (hallW + eastCrossEnd) * 0.5;

      addArchitecturalEnvelope(hw, hd, f0, floors, {
        porticoCx: 0,
        porticoW: 4.0,
      });
      addFloorSlabWithCutout(-hw, hw, -hd, hd, f0, 0.2, palette.floor, undefined, 'floorTile');
      addFloorSlabWithCutout(
        -hw,
        hw,
        -hd,
        hd,
        f1,
        SLAB_THICK,
        palette.upperFloor,
        {
          minX: bayW - stairW * 0.56,
          maxX: bayW + stairW * 0.56,
          minZ: bayZ - stairLen * 0.5 + 0.04,
          maxZ: bayZ + stairLen * 0.5 + 0.25,
          openSide: 'north',
          hugWall: 'west',
        },
        'floorTile',
      );
      addFloorSlabWithCutout(
        -hw,
        hw,
        -hd,
        hd,
        f2,
        SLAB_THICK,
        palette.upperFloor,
        {
          minX: bayE - stairW * 0.56,
          maxX: bayE + stairW * 0.56,
          minZ: bayZ - stairLen * 0.5 + 0.04,
          maxZ: bayZ + stairLen * 0.5 + 0.25,
          openSide: 'north',
          hugWall: 'east',
        },
        'floorTile',
      );
      addFloorSlabWithCutout(
        -hw,
        hw,
        -hd,
        hd,
        roofY,
        SLAB_THICK,
        palette.roof,
        {
          minX: bayW - stairW * 0.56,
          maxX: bayW + stairW * 0.56,
          minZ: bayZ - stairLen * 0.5 - 0.25,
          maxZ: bayZ + stairLen * 0.5 - 0.04,
          openSide: 'south',
          hugWall: 'west',
        },
        'concrete',
      );

      for (let f = 0; f < floors; f++) {
        const fy = f0 + f * FLOOR_HEIGHT;
        const topWallY = fy + FLOOR_HEIGHT - SLAB_THICK;
        const isGround = f === 0;
        const extBucket: BuildingMaterialBucket = isGround ? 'concrete' : 'masonry';

        addWallX(
          -hw,
          hw,
          hd,
          fy,
          topWallY,
          WALL_THICK,
          palette.wallOuter,
          [
            { kind: 'window', cx: -hw * 0.54, w: 2.5, sillH: 0.95, winH: 1.55 },
            isGround
              ? { kind: 'door', cx: 0, w: 3.0, h: 2.7, label: 'APARTMENT LOBBY', sconce: true }
              : { kind: 'door', cx: 0, w: 2.45, h: 2.6, label: `FLOOR ${f + 1} BALCONY` },
            { kind: 'window', cx: hw * 0.54, w: 2.5, sillH: 0.95, winH: 1.55 },
          ],
          extBucket,
        );

        addWallX(
          -hw,
          hw,
          -hd,
          fy,
          topWallY,
          WALL_THICK,
          palette.wallOuter,
          [
            { kind: 'window', cx: -hw * 0.54, w: 2.5, sillH: 0.95, winH: 1.55 },
            isGround
              ? { kind: 'door', cx: 0, w: 2.6, h: 2.6, open: true, label: 'COURTYARD EXIT' }
              : { kind: 'window', cx: 0, w: 2.5, sillH: 0.95, winH: 1.55 },
            { kind: 'window', cx: hw * 0.54, w: 2.5, sillH: 0.95, winH: 1.55 },
          ],
          extBucket,
        );

        addWallZ(
          -hw,
          -hd,
          hd,
          fy,
          topWallY,
          WALL_THICK,
          palette.wallOuter,
          [
            { kind: 'window', cz: -hd * 0.45, w: 2.3, sillH: 0.95, winH: 1.55 },
            { kind: 'window', cz: hd * 0.45, w: 2.3, sillH: 0.95, winH: 1.55 },
          ],
          extBucket,
        );
        addWallZ(
          hw,
          -hd,
          hd,
          fy,
          topWallY,
          WALL_THICK,
          palette.wallOuter,
          [
            { kind: 'window', cz: -hd * 0.45, w: 2.3, sillH: 0.95, winH: 1.55 },
            isGround
              ? { kind: 'door', cz: 0, w: 2.25, h: 2.55, label: 'SERVICE ENTRY', sconce: true }
              : { kind: 'window', cz: 0, w: 2.3, sillH: 0.95, winH: 1.55 },
            { kind: 'window', cz: hd * 0.45, w: 2.3, sillH: 0.95, winH: 1.55 },
          ],
          extBucket,
        );

        // Exterior facade AC condenser units under upper-floor windows (detail LOD)
        if (f > 0) {
          addBox('detailMetal', -hw * 0.54, fy + 0.55, -hd - 0.28, 0.72, 0.52, 0.36, palette.metal);
          addBox('detailMetal', hw * 0.54, fy + 0.55, -hd - 0.28, 0.72, 0.52, 0.36, palette.metal);
        }

        addWallZ(
          -hallW,
          -hd + 0.2,
          hd - 2.7,
          fy,
          topWallY,
          PART_THICK,
          palette.wallInner,
          [
            { kind: 'door', cz: -hd * 0.48, w: 2.15, h: 2.5, addInteractiveDoor: !isGround, label: `UNIT ${f + 1}A` },
            { kind: 'door', cz: hd * 0.34, w: 2.25, h: 2.5, addInteractiveDoor: false },
          ],
          'plaster',
        );
        addWallZ(
          hallW,
          -hd + 0.2,
          hd - 2.7,
          fy,
          topWallY,
          PART_THICK,
          palette.wallInner,
          [
            { kind: 'door', cz: -hd * 0.48, w: 2.15, h: 2.5, addInteractiveDoor: !isGround, label: `UNIT ${f + 1}B` },
            { kind: 'door', cz: hd * 0.34, w: 2.25, h: 2.5, addInteractiveDoor: false },
          ],
          'plaster',
        );

        if (-hallW - westCrossStart > 2.0) {
          addWallX(
            westCrossStart,
            -hallW - 0.15,
            -0.5,
            fy,
            topWallY,
            PART_THICK,
            palette.wallInner,
            [{ kind: 'door', cx: westRoomCx, w: 2.1, h: 2.5, addInteractiveDoor: false }],
            'plaster',
          );
        }
        if (eastCrossEnd - hallW > 2.0) {
          addWallX(
            hallW + 0.15,
            eastCrossEnd,
            -0.5,
            fy,
            topWallY,
            PART_THICK,
            palette.wallInner,
            [{ kind: 'door', cx: eastRoomCx, w: 2.1, h: 2.5, addInteractiveDoor: false }],
            'plaster',
          );
        }

        if (f > 0) {
          addBalcony(0, hd, 1, Math.min(10.2, b.width * 0.48), 2.2, fy, palette.metal);
        }

        addCeilingLight(0, fy, 0, true);
        addCeilingLight(westRoomCx, fy, -hd * 0.42);
        addCeilingLight(eastRoomCx, fy, hd * 0.42);

        if (f === 0) {
          addAreaRug(0, fy, 0, 2.5, 4.8, palette.fabricC);
          addSofa(eastRoomCx, fy, 2.2, 0, palette.fabricA);
          addBench(-hallW + 0.55, fy, 2.2, Math.PI * 0.5, 1.75, 'LOBBY BENCH');
          addKitchenCounter(westRoomCx, fy, hd - 1.0, 2.4, 0.72, 0);
          addDeskSetup(eastRoomCx, fy, -hd + 1.15, 0, true);
          addIndoorPlant(-hallW + 0.55, fy, hd - 1.2);
          addInteriorLoot(0, fy, -2.0, 'standard', 'mp5');
          addInteriorLoot(westRoomCx, fy, -hd * 0.52, 'medium');
          addInteriorLoot(eastRoomCx, fy, hd * 0.58, 'medium');
        } else {
          addBed(westRoomCx, fy, -hd + 1.7, 0, f === 1 ? palette.fabricA : palette.fabricB);
          addBed(eastRoomCx, fy, -hd + 1.7, 0, f === 1 ? palette.fabricB : palette.fabricA);
          addTable(eastRoomCx, fy, 2.5, 1.45, 0.8, 0);
          addChair(eastRoomCx, fy, 3.3, Math.PI, palette.fabricC, 'CHAIR', [-0.66, 0]);
          addKitchenCounter(westRoomCx, fy, hd - 1.0, 2.2, 0.7, 0);
          addWallArt(hallW + 0.12, fy, 2.2, -Math.PI * 0.5, palette.fabricA);
          addInteriorLoot(0, fy, 0.4, f === 2 ? 'high' : 'medium', f === 2 ? 'scar' : 'ump');
          addInteriorLoot(westRoomCx, fy, hd * 0.42, 'medium');
          addInteriorLoot(eastRoomCx, fy, -hd * 0.42, f === 2 ? 'high' : 'medium');
          addInteriorLoot(0, fy, hd + 1.1, 'medium');
        }
      }

      addStaircase(bayW, bayZ, stairW, stairLen, f0, f1, 'north', palette.wood);
      addStaircase(bayE, bayZ, stairW, stairLen, f1, f2, 'north', palette.wood);
      addStaircase(bayW, bayZ, stairW, stairLen, f2, roofY, 'south', palette.wood);

      addRoofParapet(-hw, hw, -hd, hd, roofY, 1.08);
      addWaterTank(2.8, roofY, -2.2);
      addRooftopHvac(2.8, roofY, 2.2);
      addCylinder('metal', -0.4, roofY + 2.1, -hd + 1.0, 0.18, 4.2, palette.metal, { collide: true });
      addBox('glowAmber', -0.4, roofY + 4.2, -hd + 1.0, 0.24, 0.24, 0.24, '#f59e0b');
      addInteriorLoot(0.2, roofY, 0.2, 'high', 'parafal');
      addInteriorLoot(-2.8, roofY, -3.2, 'high');
      addInteriorLoot(0.2, roofY, 3.8, 'medium');
    } else if (b.style === 'huge_house') {
      // 2-Floor Large Multi-Room Suburban Home: Portico, Shutters, Chimney, Pitched Roof Eaves
      const f1 = f0 + FLOOR_HEIGHT;
      const roofY = f0 + FLOOR_HEIGHT * 2;
      const stairW = 2.25;
      const stairLen = 4.6;
      const s1X = -hw + 1.55;
      const s1Z = 0;
      const s2X = hw - 1.55;
      const s2Z = 0;
      const hallW = Math.max(2.35, Math.min(3.05, hw * 0.26));
      const westWingMinX = s1X + stairW * 0.58;
      const eastWingMaxX = s2X - stairW * 0.58;
      const westRoomCx = (westWingMinX - hallW) * 0.5;
      const eastRoomCx = (hallW + hw) * 0.5;

      addArchitecturalEnvelope(hw, hd, f0, 2, {
        porticoCx: 0,
        porticoW: 3.6,
        eaveOverhang: true,
      });
      addFloorSlabWithCutout(-hw, hw, -hd, hd, f0, 0.2, palette.floor, undefined, 'floorTile');
      addFloorSlabWithCutout(
        -hw,
        hw,
        -hd,
        hd,
        f1,
        SLAB_THICK,
        palette.upperFloor,
        {
          minX: s1X - stairW * 0.56,
          maxX: s1X + stairW * 0.56,
          minZ: s1Z - stairLen * 0.5 + 0.04,
          maxZ: s1Z + stairLen * 0.5 + 0.25,
          openSide: 'north',
          hugWall: 'west',
        },
        'wood',
      );
      addFloorSlabWithCutout(
        -hw,
        hw,
        -hd,
        hd,
        roofY,
        SLAB_THICK,
        palette.roof,
        {
          minX: s2X - stairW * 0.56,
          maxX: s2X + stairW * 0.56,
          minZ: s2Z - stairLen * 0.5 - 0.25,
          maxZ: s2Z + stairLen * 0.5 - 0.04,
          openSide: 'south',
          hugWall: 'east',
        },
        'concrete',
      );

      addWallX(-hw, hw, hd, f0, f1 - SLAB_THICK, WALL_THICK, palette.wallOuter, [
        { kind: 'window', cx: -hw * 0.55, w: 2.5, sillH: 0.9, winH: 1.55, shutters: true },
        { kind: 'door', cx: 0, w: 2.7, h: 2.65, label: 'FRONT DOOR', sconce: true },
        { kind: 'window', cx: hw * 0.55, w: 2.5, sillH: 0.9, winH: 1.55, shutters: true },
      ]);
      addWallX(-hw, hw, -hd, f0, f1 - SLAB_THICK, WALL_THICK, palette.wallOuter, [
        { kind: 'window', cx: -hw * 0.52, w: 2.3, sillH: 0.9, winH: 1.55 },
        { kind: 'door', cx: 0, w: 2.5, h: 2.6, open: true, label: 'BACK PATIO DOOR' },
        { kind: 'window', cx: hw * 0.52, w: 2.3, sillH: 0.9, winH: 1.55 },
      ]);
      addWallZ(-hw, -hd, hd, f0, f1 - SLAB_THICK, WALL_THICK, palette.wallOuter, [
        { kind: 'window', cz: -hd * 0.42, w: 2.3, sillH: 0.9, winH: 1.55 },
        { kind: 'window', cz: hd * 0.42, w: 2.3, sillH: 0.9, winH: 1.55 },
      ]);
      addWallZ(hw, -hd, hd, f0, f1 - SLAB_THICK, WALL_THICK, palette.wallOuter, [
        { kind: 'window', cz: -hd * 0.45, w: 2.2, sillH: 0.9, winH: 1.55 },
        { kind: 'door', cz: 0, w: 2.25, h: 2.55, label: 'SIDE ENTRY', sconce: true },
        { kind: 'window', cz: hd * 0.45, w: 2.2, sillH: 0.9, winH: 1.55 },
      ]);

      addWallZ(-hallW, -hd + 0.2, hd - 2.7, f0, f1 - SLAB_THICK, PART_THICK, palette.wallInner, [
        { kind: 'door', cz: -hd * 0.5, w: 2.15, h: 2.55, addInteractiveDoor: false },
        { kind: 'door', cz: hd * 0.34, w: 2.25, h: 2.55, addInteractiveDoor: false },
      ], 'plaster');
      addWallZ(hallW, -hd + 0.2, hd - 2.7, f0, f1 - SLAB_THICK, PART_THICK, palette.wallInner, [
        { kind: 'door', cz: -hd * 0.5, w: 2.15, h: 2.55, label: 'STUDY DOOR' },
        { kind: 'door', cz: hd * 0.34, w: 2.25, h: 2.55, addInteractiveDoor: false },
      ], 'plaster');
      addWallX(hallW + 0.15, hw - 0.2, -1.75, f0, f1 - SLAB_THICK, PART_THICK, palette.wallInner, [
        { kind: 'door', cx: eastRoomCx, w: 2.15, h: 2.5, addInteractiveDoor: false },
      ], 'plaster');

      addWallX(-hw, hw, hd, f1, roofY - SLAB_THICK, WALL_THICK, palette.wallOuter, [
        { kind: 'window', cx: -hw * 0.54, w: 2.4, sillH: 0.9, winH: 1.55, shutters: true },
        { kind: 'door', cx: 0, w: 2.45, h: 2.6, label: 'BALCONY DOOR' },
        { kind: 'window', cx: hw * 0.54, w: 2.4, sillH: 0.9, winH: 1.55, shutters: true },
      ]);
      addWallX(-hw, hw, -hd, f1, roofY - SLAB_THICK, WALL_THICK, palette.wallOuter, [
        { kind: 'window', cx: -hw * 0.48, w: 2.4, sillH: 0.9, winH: 1.55 },
        { kind: 'window', cx: hw * 0.48, w: 2.4, sillH: 0.9, winH: 1.55 },
      ]);
      addWallZ(-hw, -hd, hd, f1, roofY - SLAB_THICK, WALL_THICK, palette.wallOuter, [
        { kind: 'window', cz: -hd * 0.42, w: 2.3, sillH: 0.9, winH: 1.55 },
        { kind: 'window', cz: hd * 0.42, w: 2.3, sillH: 0.9, winH: 1.55 },
      ]);
      addWallZ(hw, -hd, hd, f1, roofY - SLAB_THICK, WALL_THICK, palette.wallOuter, [
        { kind: 'window', cz: -hd * 0.42, w: 2.3, sillH: 0.9, winH: 1.55 },
        { kind: 'window', cz: hd * 0.42, w: 2.3, sillH: 0.9, winH: 1.55 },
      ]);

      addWallZ(-hallW, -hd + 0.2, hd - 2.7, f1, roofY - SLAB_THICK, PART_THICK, palette.wallInner, [
        { kind: 'door', cz: -hd * 0.5, w: 2.15, h: 2.55, label: 'MASTER BEDROOM' },
        { kind: 'door', cz: hd * 0.34, w: 2.2, h: 2.55, addInteractiveDoor: false },
      ], 'plaster');
      addWallZ(hallW, -hd + 0.2, hd - 2.7, f1, roofY - SLAB_THICK, PART_THICK, palette.wallInner, [
        { kind: 'door', cz: -hd * 0.5, w: 2.15, h: 2.55, label: 'GUEST BEDROOM' },
        { kind: 'door', cz: hd * 0.34, w: 2.2, h: 2.55, addInteractiveDoor: false },
      ], 'plaster');

      addBalcony(0, hd, 1, Math.min(10.5, b.width * 0.54), 2.2, f1, palette.woodDark);
      addRoofParapet(-hw, hw, -hd, hd, roofY, 1.02);
      addBox('masonry', -2.0, roofY + 1.0, -hd + 1.1, 1.35, 2.0, 1.1, palette.trim, { collide: true });
      addCylinder('detailConcrete', -2.0, roofY + 2.15, -hd + 1.1, 0.4, 0.32, palette.concreteBase);

      addStaircase(s1X, s1Z, stairW, stairLen, f0, f1, 'north', palette.wood);
      addStaircase(s2X, s2Z, stairW, stairLen, f1, roofY, 'south', palette.wood);

      addAreaRug(westRoomCx, f0, hd * 0.44 + 0.6, 2.8, 2.2, palette.fabricC);
      addSofa(westRoomCx, f0, hd * 0.44, 0, palette.fabricA);
      addTable(westRoomCx, f0, hd * 0.44 + 1.35, 1.45, 0.78, 0);
      addKitchenCounter(hw - 2.0, f0, hd - 1.0, 2.5, 0.74, 0);
      addDeskSetup(hw - 1.9, f0, -hd + 1.15, 0, true);
      addIndoorPlant(-hallW + 0.5, f0, hd - 1.1);
      addCeilingLight(0, f0, 0, true);
      addCeilingLight(westRoomCx, f0, hd * 0.4);
      addCeilingLight(eastRoomCx, f0, -hd * 0.4);

      addBed(westRoomCx, f1, -hd + 1.7, 0, palette.fabricB);
      addWardrobe(westRoomCx, f1, hd - 0.95, Math.PI);
      addBed((hallW + eastWingMaxX) * 0.5, f1, -hd + 1.7, 0, palette.fabricA);
      addDeskSetup((hallW + eastWingMaxX) * 0.5, f1, hd - 1.2, Math.PI, true);
      addBookshelf(-hallW - 0.3, f1, 0, Math.PI * 0.5);
      addCeilingLight(0, f1, 0, true);
      addCeilingLight(westRoomCx, f1, -hd * 0.35);

      addInteriorLoot(0, f0, 0.4, 'standard', 'mp40');
      addInteriorLoot(westRoomCx, f0, -hd * 0.48, 'medium');
      addInteriorLoot(eastRoomCx, f0, hd * 0.42, 'medium');
      addInteriorLoot(eastRoomCx, f0, -hd * 0.48, 'medium');
      addInteriorLoot(0, f1, -0.4, 'medium', 'ak24');
      addInteriorLoot(westRoomCx, f1, hd * 0.36, 'medium');
      addInteriorLoot((hallW + eastWingMaxX) * 0.5, f1, -hd * 0.42, 'high');
      addInteriorLoot(0, f1, hd + 1.1, 'medium');
      addInteriorLoot(-0.6, roofY, -2.2, 'high', 'scar');
      addInteriorLoot(0.4, roofY, 2.6, 'high');
    } else if (b.style === 'military_base') {
      // 2-Floor Reinforced Military Command Bunker: Cast Concrete, Corner Buttresses, Radar Dish Roof
      const f1 = f0 + FLOOR_HEIGHT;
      const roofY = f0 + FLOOR_HEIGHT * 2;
      const stairW = 2.4;
      const stairLen = 4.6;
      const s1X = -hw + 1.6;
      const s1Z = 0;
      const s2X = hw - 1.6;
      const s2Z = 0;
      const hallW = Math.max(2.45, Math.min(3.15, hw * 0.26));
      const westWingMinX = s1X + stairW * 0.58;
      const eastWingMaxX = s2X - stairW * 0.58;
      const westRoomCx = (westWingMinX - hallW) * 0.5;
      const eastRoomCx = (hallW + hw) * 0.5;

      addArchitecturalEnvelope(hw, hd, f0, 2, {
        plinthColor: '#334155',
        trimColor: '#1e293b',
        porticoCx: 0,
        porticoW: 4.0,
        industrial: true,
      });
      // Concrete corner fortification buttresses
      for (const sx of [-hw + 0.15, hw - 0.15]) {
        addWedge('detailConcrete', sx, f0 + 1.6, hd + 0.45, 0.55, 3.2, 0.9, '#334155', 0);
        addWedge('detailConcrete', sx, f0 + 1.6, -hd - 0.45, 0.55, 3.2, 0.9, '#334155', Math.PI);
      }

      addFloorSlabWithCutout(-hw, hw, -hd, hd, f0, 0.22, '#475569', undefined, 'concrete');
      addFloorSlabWithCutout(
        -hw,
        hw,
        -hd,
        hd,
        f1,
        SLAB_THICK,
        '#334155',
        {
          minX: s1X - stairW * 0.56,
          maxX: s1X + stairW * 0.56,
          minZ: s1Z - stairLen * 0.5 + 0.04,
          maxZ: s1Z + stairLen * 0.5 + 0.25,
          openSide: 'north',
          hugWall: 'west',
        },
        'concrete',
      );
      addFloorSlabWithCutout(
        -hw,
        hw,
        -hd,
        hd,
        roofY,
        SLAB_THICK,
        '#334155',
        {
          minX: s2X - stairW * 0.56,
          maxX: s2X + stairW * 0.56,
          minZ: s2Z - stairLen * 0.5 - 0.25,
          maxZ: s2Z + stairLen * 0.5 - 0.04,
          openSide: 'south',
          hugWall: 'east',
        },
        'concrete',
      );

      addWallX(
        -hw,
        hw,
        hd,
        f0,
        f1 - SLAB_THICK,
        0.3,
        palette.wallOuter,
        [
          { kind: 'window', cx: -hw * 0.55, w: 2.6, sillH: 1.15, winH: 1.1 },
          { kind: 'door', cx: 0, w: 3.0, h: 2.7, steel: true, label: 'BLAST GATE', sconce: true },
          { kind: 'window', cx: hw * 0.55, w: 2.6, sillH: 1.15, winH: 1.1 },
        ],
        'concrete',
      );
      addWallX(
        -hw,
        hw,
        -hd,
        f0,
        f1 - SLAB_THICK,
        0.3,
        palette.wallOuter,
        [
          { kind: 'window', cx: -hw * 0.52, w: 2.5, sillH: 1.15, winH: 1.1 },
          { kind: 'door', cx: 0, w: 2.85, h: 2.65, steel: true, open: true, label: 'MOTOR BAY DOOR' },
          { kind: 'window', cx: hw * 0.52, w: 2.5, sillH: 1.15, winH: 1.1 },
        ],
        'concrete',
      );
      addWallZ(
        -hw,
        -hd,
        hd,
        f0,
        f1 - SLAB_THICK,
        0.3,
        palette.wallOuter,
        [
          { kind: 'window', cz: -hd * 0.45, w: 2.4, sillH: 1.15, winH: 1.1 },
          { kind: 'window', cz: hd * 0.45, w: 2.4, sillH: 1.15, winH: 1.1 },
        ],
        'concrete',
      );
      addWallZ(
        hw,
        -hd,
        hd,
        f0,
        f1 - SLAB_THICK,
        0.3,
        palette.wallOuter,
        [
          { kind: 'window', cz: -hd * 0.48, w: 2.3, sillH: 1.15, winH: 1.1 },
          { kind: 'door', cz: 0, w: 2.3, h: 2.6, steel: true, label: 'AIRLOCK DOOR', sconce: true },
          { kind: 'window', cz: hd * 0.48, w: 2.3, sillH: 1.15, winH: 1.1 },
        ],
        'concrete',
      );

      addWallZ(
        -hallW,
        -hd + 0.2,
        hd - 2.8,
        f0,
        f1 - SLAB_THICK,
        0.2,
        '#475569',
        [
          { kind: 'door', cz: -hd * 0.45, w: 2.2, h: 2.55, steel: true, addInteractiveDoor: false },
          { kind: 'door', cz: hd * 0.35, w: 2.25, h: 2.55, steel: true, addInteractiveDoor: false },
        ],
        'concrete',
      );
      addWallZ(
        hallW,
        -hd + 0.2,
        hd - 2.8,
        f0,
        f1 - SLAB_THICK,
        0.2,
        '#475569',
        [
          { kind: 'door', cz: -hd * 0.5, w: 2.2, h: 2.55, steel: true, label: 'COMMS DOOR' },
          { kind: 'door', cz: hd * 0.35, w: 2.25, h: 2.55, steel: true, label: 'ARMORY DOOR' },
        ],
        'concrete',
      );
      addWallX(
        hallW + 0.15,
        hw - 0.2,
        -1.75,
        f0,
        f1 - SLAB_THICK,
        0.2,
        '#475569',
        [{ kind: 'door', cx: eastRoomCx, w: 2.15, h: 2.5, steel: true, addInteractiveDoor: false }],
        'concrete',
      );

      addWallX(
        -hw,
        hw,
        hd,
        f1,
        roofY - SLAB_THICK,
        0.28,
        palette.wallOuter,
        [
          { kind: 'window', cx: -hw * 0.52, w: 2.7, sillH: 1.05, winH: 1.25 },
          { kind: 'door', cx: 0, w: 2.55, h: 2.55, steel: true, label: 'WATCH DECK' },
          { kind: 'window', cx: hw * 0.52, w: 2.7, sillH: 1.05, winH: 1.25 },
        ],
        'concrete',
      );
      addWallX(
        -hw,
        hw,
        -hd,
        f1,
        roofY - SLAB_THICK,
        0.28,
        palette.wallOuter,
        [
          { kind: 'window', cx: -hw * 0.45, w: 2.6, sillH: 1.05, winH: 1.25 },
          { kind: 'window', cx: hw * 0.45, w: 2.6, sillH: 1.05, winH: 1.25 },
        ],
        'concrete',
      );
      addWallZ(
        -hw,
        -hd,
        hd,
        f1,
        roofY - SLAB_THICK,
        0.28,
        palette.wallOuter,
        [
          { kind: 'window', cz: -hd * 0.4, w: 2.6, sillH: 1.05, winH: 1.25 },
          { kind: 'window', cz: hd * 0.4, w: 2.6, sillH: 1.05, winH: 1.25 },
        ],
        'concrete',
      );
      addWallZ(
        hw,
        -hd,
        hd,
        f1,
        roofY - SLAB_THICK,
        0.28,
        palette.wallOuter,
        [
          { kind: 'window', cz: -hd * 0.4, w: 2.6, sillH: 1.05, winH: 1.25 },
          { kind: 'window', cz: hd * 0.4, w: 2.6, sillH: 1.05, winH: 1.25 },
        ],
        'concrete',
      );

      addWallZ(
        -hallW,
        -hd + 0.2,
        hd - 2.7,
        f1,
        roofY - SLAB_THICK,
        0.2,
        '#475569',
        [
          { kind: 'door', cz: -hd * 0.45, w: 2.2, h: 2.5, steel: true, label: 'BARRACKS DOOR' },
          { kind: 'door', cz: hd * 0.35, w: 2.25, h: 2.5, addInteractiveDoor: false },
        ],
        'concrete',
      );
      addWallZ(
        hallW,
        -hd + 0.2,
        hd - 2.7,
        f1,
        roofY - SLAB_THICK,
        0.2,
        '#475569',
        [{ kind: 'door', cz: -hd * 0.45, w: 2.2, h: 2.5, steel: true, addInteractiveDoor: false }],
        'concrete',
      );

      addBalcony(0, hd, 1, Math.min(12.2, b.width * 0.56), 2.3, f1, '#334155');
      addRoofParapet(-hw, hw, -hd, hd, roofY, 1.15, true, 'concrete', '#475569');

      // Helipad H marking + radar mast + HVAC bunker vents
      addBox('glowAmber', 0, roofY + 0.03, 0, 4.2, 0.05, 0.38, '#f59e0b');
      addBox('glowAmber', -1.9, roofY + 0.03, 0, 0.38, 0.05, 3.8, '#f59e0b');
      addBox('glowAmber', 1.9, roofY + 0.03, 0, 0.38, 0.05, 3.8, '#f59e0b');
      addCylinder('metal', -3.2, roofY + 2.2, -hd + 1.2, 0.24, 4.4, '#1e293b', { collide: true });
      addCylinder('detailMetal', -3.2, roofY + 3.9, -hd + 1.0, 1.35, 0.3, '#64748b');
      addBox('glowCyan', -3.2, roofY + 4.35, -hd + 1.2, 1.4, 0.2, 0.35, '#38bdf8');
      addRooftopHvac(3.0, roofY, -hd + 2.2);

      addStaircase(s1X, s1Z, stairW, stairLen, f0, f1, 'north', '#475569', 'metal');
      addStaircase(s2X, s2Z, stairW, stairLen, f1, roofY, 'south', '#475569', 'metal');

      addTable(westRoomCx, f0, hd * 0.36, 2.2, 1.25, 0);
      addBox('glowCyan', westRoomCx, f0 + 0.82, hd * 0.36, 1.45, 0.08, 0.82, '#38bdf8');
      addServerRack(hw - 1.35, f0, -hd + 1.35, 0);
      addServerRack(hw - 1.35, f0, -hd + 2.75, 0);
      addCrateStack(eastRoomCx - 0.6, f0, hd - 2.3, true);
      addCeilingLight(0, f0, 0, true);
      addCeilingLight(westRoomCx, f0, 0, true);
      addCeilingLight(eastRoomCx, f0, 0, true);

      addBed(westRoomCx, f1, -hd + 1.75, 0, '#3f6212');
      addDeskSetup((hallW + eastWingMaxX) * 0.5, f1, 2.0, Math.PI, true);
      addCeilingLight(0, f1, 0, true);
      addCrateStack(-2.0, roofY, 1.8, false);

      addInteriorLoot(eastRoomCx, f0, -hd * 0.52, 'high', 'scar');
      addInteriorLoot(eastRoomCx, f0, 2.2, 'high', 'm1887');
      addInteriorLoot(westRoomCx, f0, -hd * 0.52, 'medium');
      addInteriorLoot(0, f0, 1.6, 'medium');
      addInteriorLoot(0, f1, 0, 'high', 'parafal');
      addInteriorLoot(westRoomCx, f1, hd * 0.42, 'high');
      addInteriorLoot((hallW + eastWingMaxX) * 0.5, f1, -hd * 0.48, 'high');
      addInteriorLoot(0, f1, hd + 1.1, 'medium');
      addInteriorLoot(0, roofY, 0, 'high', 'ak24');
      addInteriorLoot(3.0, roofY, -3.2, 'high', 'awm');
    } else if (b.style === 'warehouse') {
      // High-Ceiling Industrial Warehouse: Corrugated Steel Walls, Exposed Steel Roof Trusses, Skylight Monitors, Mezzanine
      const wallH = FLOOR_HEIGHT * 2;
      const mezzY = f0 + FLOOR_HEIGHT;
      const roofY = f0 + wallH;
      const stairW = 2.3;
      const stairLen = 4.6;
      const s1X = -hw + 1.55;
      const s1Z = 1.2;
      const s2X = hw - 1.55;
      const s2Z = 0;
      const mezzW = Math.min(3.6, Math.max(3.2, hw * 0.3));

      addArchitecturalEnvelope(hw, hd, f0, 2, {
        plinthColor: '#334155',
        trimColor: '#1e293b',
        industrial: true,
      });
      // Safety bollards flanking Cargo Bay doors
      for (const bx of [-2.35, 2.35]) {
        addCylinder('detailMetal', bx, f0 + 0.48, hd + 0.55, 0.2, 0.96, '#f59e0b');
        addCylinder('detailMetal', bx, f0 + 0.48, -hd - 0.55, 0.2, 0.96, '#f59e0b');
      }
      // Interior exposed steel overhead ceiling girders
      for (let gz = -hd + 3.0; gz <= hd - 3.0; gz += 4.2) {
        addBox('detailMetal', 0, roofY - SLAB_THICK - 0.16, gz, b.width - 0.6, 0.28, 0.22, '#334155');
      }

      addFloorSlabWithCutout(-hw, hw, -hd, hd, f0, 0.2, '#475569', undefined, 'concrete');

      const westLandingEndZ = s1Z - stairLen * 0.5;
      addWalkableRect(-hw, hw, -hd, -hd + mezzW, mezzY, 0.2, '#334155', 'metal');
      addWalkableRect(-hw, -hw + mezzW, -hd + mezzW, westLandingEndZ, mezzY, 0.2, '#334155', 'metal');
      addWalkableRect(hw - mezzW, hw, -hd + mezzW, hd, mezzY, 0.2, '#334155', 'metal');
      addBox('metal', 0, mezzY + 0.52, -hd + mezzW - 0.06, b.width - mezzW * 2, 1.04, 0.12, '#f59e0b', { collide: true });
      const westRailLen = westLandingEndZ - (-hd + mezzW);
      if (westRailLen > 0.2) {
        addBox(
          'metal',
          -hw + mezzW - 0.06,
          mezzY + 0.52,
          (-hd + mezzW + westLandingEndZ) * 0.5,
          0.12,
          1.04,
          westRailLen,
          '#f59e0b',
          { collide: true },
        );
      }
      addBox('metal', hw - mezzW + 0.06, mezzY + 0.52, mezzW * 0.5, 0.12, 1.04, b.depth - mezzW, '#f59e0b', {
        collide: true,
      });

      addFloorSlabWithCutout(
        -hw,
        hw,
        -hd,
        hd,
        roofY,
        SLAB_THICK,
        palette.roof,
        {
          minX: s2X - stairW * 0.56,
          maxX: s2X + stairW * 0.56,
          minZ: s2Z - stairLen * 0.5 - 0.25,
          maxZ: s2Z + stairLen * 0.5 - 0.04,
          openSide: 'south',
          hugWall: 'east',
        },
        'metal',
      );

      addWallX(
        -hw,
        hw,
        hd,
        f0,
        mezzY,
        WALL_THICK,
        palette.wallOuter,
        [{ kind: 'door', cx: 0, w: 3.8, h: 3.35, steel: true, open: true, label: 'CARGO BAY DOOR', sconce: true }],
        'metal',
      );
      addWallX(
        -hw,
        hw,
        hd,
        mezzY,
        roofY - SLAB_THICK,
        WALL_THICK,
        palette.wallOuter,
        [
          { kind: 'window', cx: -hw * 0.45, w: 3.0, sillH: 0.9, winH: 1.5 },
          { kind: 'window', cx: hw * 0.45, w: 3.0, sillH: 0.9, winH: 1.5 },
        ],
        'metal',
      );

      addWallX(
        -hw,
        hw,
        -hd,
        f0,
        mezzY,
        WALL_THICK,
        palette.wallOuter,
        [{ kind: 'door', cx: 0, w: 3.6, h: 3.25, steel: true, label: 'LOADING DOOR', sconce: true }],
        'metal',
      );
      addWallX(
        -hw,
        hw,
        -hd,
        mezzY,
        roofY - SLAB_THICK,
        WALL_THICK,
        palette.wallOuter,
        [{ kind: 'window', cx: 0, w: 4.4, sillH: 0.9, winH: 1.5 }],
        'metal',
      );

      addWallZ(
        -hw,
        -hd,
        hd,
        f0,
        roofY - SLAB_THICK,
        WALL_THICK,
        palette.wallOuter,
        [
          { kind: 'door', cz: hd * 0.65, w: 2.25, h: 2.6, steel: true, label: 'PERSONNEL DOOR', sconce: true },
          { kind: 'window', cz: 0, w: 3.6, sillH: 4.8, winH: 1.5 },
        ],
        'metal',
      );
      addWallZ(
        hw,
        -hd,
        hd,
        f0,
        roofY - SLAB_THICK,
        WALL_THICK,
        palette.wallOuter,
        [{ kind: 'window', cz: 0, w: 3.6, sillH: 4.8, winH: 1.5 }],
        'metal',
      );

      // 1F Enclosed Foreman Office & Tool Lockup
      const offW = 5.4;
      const offD = 4.8;
      addWallX(
        hw - offW,
        hw - 0.2,
        hd - offD,
        f0,
        mezzY - 0.2,
        PART_THICK,
        palette.wallInner,
        [{ kind: 'door', cx: hw - offW * 0.5, w: 2.15, h: 2.55, label: 'OFFICE DOOR' }],
        'plaster',
      );
      addWallZ(
        hw - offW,
        hd - offD,
        hd - 0.2,
        f0,
        mezzY - 0.2,
        PART_THICK,
        palette.wallInner,
        [{ kind: 'window', cz: hd - offD * 0.5, w: 2.2, sillH: 0.95, winH: 1.3 }],
        'plaster',
      );
      addWallX(
        hw - offW,
        hw - 0.2,
        -hd + offD - 0.2,
        f0,
        mezzY - 0.2,
        PART_THICK,
        palette.wallInner,
        [{ kind: 'door', cx: hw - offW * 0.5, w: 2.15, h: 2.55, steel: true, label: 'TOOL LOCKUP' }],
        'concrete',
      );
      addWallZ(
        hw - offW,
        -hd + 0.2,
        -hd + offD - 0.2,
        f0,
        mezzY - 0.2,
        PART_THICK,
        palette.wallInner,
        [{ kind: 'window', cz: -hd + offD * 0.5, w: 2.1, sillH: 0.95, winH: 1.3 }],
        'concrete',
      );
      addDeskSetup(hw - 2.3, f0, hd - 1.85, Math.PI, true);
      addCrateStack(hw - 3.0, f0, -hd + 1.65, false);

      // 2F North Dispatch Room on Mezzanine
      addWallX(
        -3.2,
        3.2,
        -hd + mezzW - 0.15,
        mezzY,
        roofY - SLAB_THICK,
        PART_THICK,
        palette.wallInner,
        [{ kind: 'window', cx: 0, w: 3.2, sillH: 0.95, winH: 1.35 }],
        'plaster',
      );
      addWallZ(
        -3.2,
        -hd + 0.2,
        -hd + mezzW - 0.15,
        mezzY,
        roofY - SLAB_THICK,
        PART_THICK,
        palette.wallInner,
        [{ kind: 'door', cz: -hd + mezzW * 0.5, w: 2.1, h: 2.5, addInteractiveDoor: false }],
        'plaster',
      );
      addWallZ(
        3.2,
        -hd + 0.2,
        -hd + mezzW - 0.15,
        mezzY,
        roofY - SLAB_THICK,
        PART_THICK,
        palette.wallInner,
        [{ kind: 'door', cz: -hd + mezzW * 0.5, w: 2.1, h: 2.5, addInteractiveDoor: false }],
        'plaster',
      );
      addDeskSetup(-1.55, mezzY, -hd + 1.05, 0, true);

      addStaircase(s1X, s1Z, stairW, stairLen, f0, mezzY, 'north', '#64748b', 'metal');
      addStaircase(s2X, s2Z, stairW, stairLen, mezzY, roofY, 'south', '#64748b', 'metal');

      addCrateStack(-2.2, f0, -0.4, true);
      addCrateStack(0.8, f0, 1.6, false);
      addBox('metal', -0.5, f0 + 1.4, -3.6, 3.6, 2.8, 1.0, '#334155', { collide: true });
      addCeilingLight(-1.2, mezzY, 1.0, true);
      addCeilingLight(hw - 2.6, f0, hd - 2.4, true);
      addRoofParapet(-hw, hw, -hd, hd, roofY, 0.98, false, 'metal', '#475569');
      addRooftopHvac(-2.8, roofY, 0);
      addCylinder('detailMetal', 3.4, roofY + 0.8, -hd + 1.4, 0.55, 1.6, '#64748b');

      addInteriorLoot(-0.4, f0, -5.6, 'medium');
      addInteriorLoot(-3.4, f0, 1.8, 'medium', 'm1887');
      addInteriorLoot(-3.2, f0, 4.8, 'standard');
      addInteriorLoot(hw - 2.7, f0, hd - 3.3, 'high', 'ump');
      addInteriorLoot(hw - 3.2, f0, -hd + 3.1, 'high', 'ak24');
      addInteriorLoot(-4.8, mezzY, -hd + mezzW * 0.5, 'medium');
      addInteriorLoot(1.4, mezzY, -hd + mezzW * 0.55, 'high', 'scar');
      addInteriorLoot(4.8, mezzY, -hd + mezzW * 0.5, 'high');
      addInteriorLoot(-hw + mezzW * 0.5, mezzY, -3.2, 'medium');
      addInteriorLoot(-1.8, roofY, -3.0, 'high');
      addInteriorLoot(1.8, roofY, 2.4, 'high', 'scar');
    } else if (b.style === 'abandoned_building') {
      // 2-Floor Ruined Structure: Exposed Weathering Brick & Concrete, Rusted Water Tank, Breached Wall Edges
      const f1 = f0 + FLOOR_HEIGHT;
      const roofY = f0 + FLOOR_HEIGHT * 2;
      const stairW = 2.25;
      const stairLen = 4.6;
      const s1X = -hw + 1.5;
      const s1Z = 0;
      const s2X = hw - 1.5;
      const s2Z = 0;
      const hallW = Math.max(2.15, Math.min(2.75, hw * 0.25));
      const westWingMinX = s1X + stairW * 0.58;
      const eastWingMaxX = s2X - stairW * 0.58;
      const westRoomCx = (westWingMinX - hallW) * 0.5;
      const eastRoomCx = (hallW + hw) * 0.5;

      addArchitecturalEnvelope(hw, hd, f0, 2, {
        plinthColor: '#44403c',
        trimColor: '#292524',
      });
      addFloorSlabWithCutout(-hw, hw, -hd, hd, f0, 0.2, '#57534e', undefined, 'concrete');
      addFloorSlabWithCutout(
        -hw,
        hw,
        -hd,
        hd,
        f1,
        SLAB_THICK,
        '#57534e',
        {
          minX: s1X - stairW * 0.56,
          maxX: s1X + stairW * 0.56,
          minZ: s1Z - stairLen * 0.5 + 0.04,
          maxZ: s1Z + stairLen * 0.5 + 0.25,
          openSide: 'north',
          hugWall: 'west',
        },
        'concrete',
      );
      addFloorSlabWithCutout(
        -hw,
        hw,
        -hd,
        hd,
        roofY,
        SLAB_THICK,
        '#44403c',
        {
          minX: s2X - stairW * 0.56,
          maxX: s2X + stairW * 0.56,
          minZ: s2Z - stairLen * 0.5 - 0.25,
          maxZ: s2Z + stairLen * 0.5 - 0.04,
          openSide: 'south',
          hugWall: 'east',
        },
        'concrete',
      );

      addWallX(-hw, hw, hd, f0, f1 - SLAB_THICK, WALL_THICK, palette.wallOuter, [
        { kind: 'window', cx: -hw * 0.54, w: 2.4, sillH: 0.9, winH: 1.5, broken: true },
        { kind: 'door', cx: 0, w: 2.55, h: 2.6, open: true, label: 'CREAKING DOOR' },
        { kind: 'window', cx: hw * 0.54, w: 2.4, sillH: 0.9, winH: 1.5, broken: true },
      ]);
      addWallX(-hw, hw, -hd, f0, f1 - SLAB_THICK, WALL_THICK, palette.wallOuter, [
        { kind: 'window', cx: -hw * 0.52, w: 2.3, sillH: 0.9, winH: 1.5, broken: true },
        { kind: 'door', cx: 0, w: 2.8, h: 2.75, addInteractiveDoor: false },
        { kind: 'window', cx: hw * 0.52, w: 2.3, sillH: 0.9, winH: 1.5, broken: true },
      ]);
      addWallZ(-hw, -hd, hd, f0, f1 - SLAB_THICK, WALL_THICK, palette.wallOuter, [
        { kind: 'window', cz: -hd * 0.42, w: 2.3, sillH: 0.9, winH: 1.5, broken: true },
        { kind: 'window', cz: hd * 0.42, w: 2.3, sillH: 0.9, winH: 1.5, broken: true },
      ]);
      addWallZ(hw, -hd, hd, f0, f1 - SLAB_THICK, WALL_THICK, palette.wallOuter, [
        { kind: 'window', cz: -hd * 0.46, w: 2.2, sillH: 0.9, winH: 1.5, broken: true },
        { kind: 'door', cz: 0, w: 2.35, h: 2.6, addInteractiveDoor: false },
        { kind: 'window', cz: hd * 0.46, w: 2.2, sillH: 0.9, winH: 1.5, broken: true },
      ]);

      addWallZ(-hallW, -hd + 0.2, hd - 2.6, f0, f1 - SLAB_THICK, PART_THICK, palette.wallInner, [
        { kind: 'door', cz: -hd * 0.48, w: 2.15, h: 2.55, addInteractiveDoor: false },
        { kind: 'door', cz: hd * 0.35, w: 2.2, h: 2.55, addInteractiveDoor: false },
      ], 'concrete');
      addWallZ(hallW, -hd + 0.2, hd - 2.6, f0, f1 - SLAB_THICK, PART_THICK, palette.wallInner, [
        { kind: 'door', cz: -hd * 0.48, w: 2.15, h: 2.55, open: true, label: 'BROKEN DOOR' },
        { kind: 'door', cz: hd * 0.35, w: 2.2, h: 2.55, addInteractiveDoor: false },
      ], 'concrete');
      addWallX(hallW + 0.15, hw - 0.2, -1.7, f0, f1 - SLAB_THICK, PART_THICK, palette.wallInner, [
        { kind: 'door', cx: eastRoomCx, w: 2.15, h: 2.5, addInteractiveDoor: false },
      ], 'concrete');

      addWallX(-hw, hw, hd, f1, roofY - SLAB_THICK, WALL_THICK, palette.wallOuter, [
        { kind: 'window', cx: -hw * 0.5, w: 2.4, sillH: 0.9, winH: 1.5, broken: true },
        { kind: 'window', cx: hw * 0.5, w: 2.4, sillH: 0.9, winH: 1.5, broken: true },
      ]);
      addWallX(-hw, hw, -hd, f1, roofY - SLAB_THICK, WALL_THICK, palette.wallOuter, [
        { kind: 'window', cx: -hw * 0.42, w: 2.5, sillH: 0.9, winH: 1.5, broken: true },
        { kind: 'window', cx: hw * 0.42, w: 2.5, sillH: 0.9, winH: 1.5, broken: true },
      ]);
      addWallZ(-hw, -hd, hd, f1, roofY - SLAB_THICK, WALL_THICK, palette.wallOuter, [
        { kind: 'window', cz: 0, w: 2.5, sillH: 0.9, winH: 1.5, broken: true },
      ]);
      addWallZ(hw, -hd, hd, f1, roofY - SLAB_THICK, WALL_THICK, palette.wallOuter, [
        { kind: 'window', cz: 0, w: 2.5, sillH: 0.9, winH: 1.5, broken: true },
      ]);

      addWallZ(-hallW, -hd + 0.2, hd - 2.6, f1, roofY - SLAB_THICK, PART_THICK, palette.wallInner, [
        { kind: 'door', cz: -hd * 0.45, w: 2.15, h: 2.5, addInteractiveDoor: false },
        { kind: 'door', cz: hd * 0.35, w: 2.2, h: 2.5, addInteractiveDoor: false },
      ], 'concrete');
      addWallZ(hallW, -hd + 0.2, hd - 2.6, f1, roofY - SLAB_THICK, PART_THICK, palette.wallInner, [
        { kind: 'door', cz: -hd * 0.45, w: 2.15, h: 2.5, addInteractiveDoor: false },
      ], 'concrete');

      addRoofParapet(-hw, hw, -hd, hd, roofY, 0.95, true, 'concrete', '#57534e');
      addWaterTank(-2.6, roofY, -hd + 1.8);
      addStaircase(s1X, s1Z, stairW, stairLen, f0, f1, 'north', palette.woodDark);
      addStaircase(s2X, s2Z, stairW, stairLen, f1, roofY, 'south', palette.woodDark);

      addTable(eastRoomCx, f0, hd * 0.42, 1.55, 0.88, 0);
      addChair(eastRoomCx, f0, hd * 0.42 + 0.85, Math.PI, palette.fabricC, 'CHAIR', [-0.66, 0]);
      addBox('masonry', -hallW + 0.85, f0 + 0.3, -2.0, 0.95, 0.6, 0.88, '#78716c', { collide: true, steppable: true });
      addCrateStack((hallW + eastWingMaxX) * 0.5 - 0.5, f1, -hd + 1.65, false);
      addBed(westRoomCx, f1, hd - 1.65, 0, '#57534e');
      addCrateStack(-0.8, roofY, 0.8, false);

      addInteriorLoot(0, f0, 2.4, 'medium', 'mp5');
      addInteriorLoot(westRoomCx, f0, -hd * 0.48, 'standard');
      addInteriorLoot(eastRoomCx, f0, -hd * 0.48, 'medium');
      addInteriorLoot(0, f1, -0.4, 'high', 'ak24');
      addInteriorLoot((hallW + eastWingMaxX) * 0.5, f1, hd * 0.42, 'medium');
      addInteriorLoot(westRoomCx, f1, -hd * 0.44, 'high');
      addInteriorLoot(0.8, roofY, 3.0, 'high', 'parafal');
      addInteriorLoot(0, roofY, -2.6, 'high');
    } else if (b.style === 'futuristic_lab') {
      // 2-Floor Research Facility: Brushed Composite Panels, Panoramic Windows, Tilted Solar Array, Clean Floor Tiles
      const f1 = f0 + FLOOR_HEIGHT;
      const roofY = f0 + FLOOR_HEIGHT * 2;
      const stairW = 2.35;
      const stairLen = 4.6;
      const s1X = -hw + 1.55;
      const s1Z = 0;
      const s2X = hw - 1.55;
      const s2Z = 0;
      const hallW = Math.max(2.4, Math.min(3.1, hw * 0.26));
      const westWingMinX = s1X + stairW * 0.58;
      const eastWingMaxX = s2X - stairW * 0.58;
      const westRoomCx = (westWingMinX - hallW) * 0.5;
      const eastRoomCx = (hallW + hw) * 0.5;

      addArchitecturalEnvelope(hw, hd, f0, 2, {
        plinthColor: '#0f172a',
        trimColor: '#1e293b',
        porticoCx: 0,
        porticoW: 4.0,
        industrial: true,
      });

      addFloorSlabWithCutout(-hw, hw, -hd, hd, f0, 0.22, '#cbd5e1', undefined, 'floorTile');
      addFloorSlabWithCutout(
        -hw,
        hw,
        -hd,
        hd,
        f1,
        SLAB_THICK,
        '#94a3b8',
        {
          minX: s1X - stairW * 0.56,
          maxX: s1X + stairW * 0.56,
          minZ: s1Z - stairLen * 0.5 + 0.04,
          maxZ: s1Z + stairLen * 0.5 + 0.25,
          openSide: 'north',
          hugWall: 'west',
        },
        'floorTile',
      );
      addFloorSlabWithCutout(
        -hw,
        hw,
        -hd,
        hd,
        roofY,
        SLAB_THICK,
        '#334155',
        {
          minX: s2X - stairW * 0.56,
          maxX: s2X + stairW * 0.56,
          minZ: s2Z - stairLen * 0.5 - 0.25,
          maxZ: s2Z + stairLen * 0.5 - 0.04,
          openSide: 'south',
          hugWall: 'east',
        },
        'metal',
      );

      addWallX(
        -hw,
        hw,
        hd,
        f0,
        f1 - SLAB_THICK,
        WALL_THICK,
        palette.wallOuter,
        [
          { kind: 'window', cx: -hw * 0.56, w: 2.8, sillH: 0.88, winH: 1.72 },
          { kind: 'door', cx: 0, w: 2.9, h: 2.7, steel: true, label: 'LAB ATRIUM GATE', sconce: true },
          { kind: 'window', cx: hw * 0.56, w: 2.8, sillH: 0.88, winH: 1.72 },
        ],
        'metal',
      );
      addWallX(
        -hw,
        hw,
        -hd,
        f0,
        f1 - SLAB_THICK,
        WALL_THICK,
        palette.wallOuter,
        [
          { kind: 'window', cx: -hw * 0.52, w: 2.6, sillH: 0.88, winH: 1.68 },
          { kind: 'door', cx: 0, w: 2.65, h: 2.65, steel: true, open: true, label: 'REAR BIO-AIRLOCK' },
          { kind: 'window', cx: hw * 0.52, w: 2.6, sillH: 0.88, winH: 1.68 },
        ],
        'metal',
      );
      addWallZ(
        -hw,
        -hd,
        hd,
        f0,
        f1 - SLAB_THICK,
        WALL_THICK,
        palette.wallOuter,
        [
          { kind: 'window', cz: -hd * 0.45, w: 2.5, sillH: 0.88, winH: 1.65 },
          { kind: 'window', cz: hd * 0.45, w: 2.5, sillH: 0.88, winH: 1.65 },
        ],
        'metal',
      );
      addWallZ(
        hw,
        -hd,
        hd,
        f0,
        f1 - SLAB_THICK,
        WALL_THICK,
        palette.wallOuter,
        [
          { kind: 'window', cz: -hd * 0.46, w: 2.4, sillH: 0.88, winH: 1.65 },
          { kind: 'door', cz: 0, w: 2.35, h: 2.6, steel: true, label: 'CARGO AIRLOCK', sconce: true },
          { kind: 'window', cz: hd * 0.46, w: 2.4, sillH: 0.88, winH: 1.65 },
        ],
        'metal',
      );

      addWallZ(
        -hallW,
        -hd + 0.2,
        hd - 2.7,
        f0,
        f1 - SLAB_THICK,
        PART_THICK,
        '#334155',
        [
          { kind: 'door', cz: -hd * 0.48, w: 2.2, h: 2.55, steel: true, addInteractiveDoor: false },
          { kind: 'door', cz: hd * 0.35, w: 2.25, h: 2.55, steel: true, addInteractiveDoor: false },
        ],
        'metal',
      );
      addWallZ(
        hallW,
        -hd + 0.2,
        hd - 2.7,
        f0,
        f1 - SLAB_THICK,
        PART_THICK,
        '#334155',
        [
          { kind: 'door', cz: -hd * 0.48, w: 2.2, h: 2.55, steel: true, label: 'SERVER VAULT' },
          { kind: 'door', cz: hd * 0.35, w: 2.25, h: 2.55, steel: true, addInteractiveDoor: false },
        ],
        'metal',
      );
      addWallX(
        hallW + 0.15,
        hw - 0.2,
        -1.65,
        f0,
        f1 - SLAB_THICK,
        PART_THICK,
        '#334155',
        [{ kind: 'door', cx: eastRoomCx, w: 2.15, h: 2.5, addInteractiveDoor: false }],
        'metal',
      );

      addWallX(
        -hw,
        hw,
        hd,
        f1,
        roofY - SLAB_THICK,
        WALL_THICK,
        palette.wallOuter,
        [
          { kind: 'window', cx: -hw * 0.54, w: 2.6, sillH: 0.88, winH: 1.7 },
          { kind: 'door', cx: 0, w: 2.55, h: 2.6, steel: true, label: 'OBS DECK DOOR' },
          { kind: 'window', cx: hw * 0.54, w: 2.6, sillH: 0.88, winH: 1.7 },
        ],
        'metal',
      );
      addWallX(
        -hw,
        hw,
        -hd,
        f1,
        roofY - SLAB_THICK,
        WALL_THICK,
        palette.wallOuter,
        [
          { kind: 'window', cx: -hw * 0.48, w: 2.5, sillH: 0.88, winH: 1.65 },
          { kind: 'window', cx: hw * 0.48, w: 2.5, sillH: 0.88, winH: 1.65 },
        ],
        'metal',
      );
      addWallZ(
        -hw,
        -hd,
        hd,
        f1,
        roofY - SLAB_THICK,
        WALL_THICK,
        palette.wallOuter,
        [
          { kind: 'window', cz: -hd * 0.42, w: 2.4, sillH: 0.88, winH: 1.65 },
          { kind: 'window', cz: hd * 0.42, w: 2.4, sillH: 0.88, winH: 1.65 },
        ],
        'metal',
      );
      addWallZ(
        hw,
        -hd,
        hd,
        f1,
        roofY - SLAB_THICK,
        WALL_THICK,
        palette.wallOuter,
        [
          { kind: 'window', cz: -hd * 0.42, w: 2.4, sillH: 0.88, winH: 1.65 },
          { kind: 'window', cz: hd * 0.42, w: 2.4, sillH: 0.88, winH: 1.65 },
        ],
        'metal',
      );
      addWallZ(
        -hallW,
        -hd + 0.2,
        hd - 2.7,
        f1,
        roofY - SLAB_THICK,
        PART_THICK,
        '#334155',
        [
          { kind: 'door', cz: -hd * 0.48, w: 2.15, h: 2.55, steel: true, label: 'CRYOLAB DOOR' },
          { kind: 'door', cz: hd * 0.35, w: 2.2, h: 2.55, addInteractiveDoor: false },
        ],
        'metal',
      );
      addWallZ(
        hallW,
        -hd + 0.2,
        hd - 2.7,
        f1,
        roofY - SLAB_THICK,
        PART_THICK,
        '#334155',
        [{ kind: 'door', cz: -hd * 0.48, w: 2.15, h: 2.55, steel: true, addInteractiveDoor: false }],
        'metal',
      );

      addBalcony(0, hd, 1, Math.min(12.2, b.width * 0.56), 2.4, f1, '#0284c7');
      addRoofParapet(-hw, hw, -hd, hd, roofY, 1.06, true, 'metal', '#0284c7');

      addBox('glowCyan', 0, f1 - 0.14, hd + 0.14, b.width * 0.72, 0.1, 0.08, b.accentColorHex);
      addBox('glowCyan', 0, roofY - 0.14, hd + 0.14, b.width * 0.72, 0.1, 0.08, b.accentColorHex);
      addBox('metal', -2.8, roofY + 0.55, -hd + 2.4, 3.8, 0.14, 2.3, '#0f172a', { collide: true, localRotY: 0.08 });
      addBox('glowCyan', -2.8, roofY + 0.64, -hd + 2.4, 3.5, 0.04, 2.0, '#38bdf8');
      addCylinder('metal', 3.0, roofY + 2.1, -hd + 1.4, 0.24, 4.2, '#334155', { collide: true });
      addBox('glowCyan', 3.0, roofY + 4.1, -hd + 1.4, 0.9, 0.24, 0.24, '#38bdf8');
      addRooftopHvac(3.0, roofY, 2.2);

      addStaircase(s1X, s1Z, stairW, stairLen, f0, f1, 'north', '#475569', 'metal');
      addStaircase(s2X, s2Z, stairW, stairLen, f1, roofY, 'south', '#475569', 'metal');

      addServerRack(hw - 1.35, f0, -hd + 1.35, 0);
      addServerRack(hw - 1.35, f0, -hd + 2.75, 0);
      addDeskSetup(westRoomCx, f0, hd * 0.44, 0, true);
      addTable(eastRoomCx, f0, hd * 0.44, 2.1, 1.05, 0);
      addBox('glowCyan', eastRoomCx, f0 + 0.82, hd * 0.44, 1.35, 0.1, 0.7, '#38bdf8');
      addCeilingLight(0, f0, 0, true);
      addCeilingLight(westRoomCx, f0, 0, true);
      addCeilingLight(eastRoomCx, f0, 0, true);

      addServerRack(-hallW - 1.35, f1, -hd + 1.45, 0);
      addDeskSetup((hallW + eastWingMaxX) * 0.5, f1, -hd + 1.3, 0, true);
      addCeilingLight(0, f1, 0, true);
      addBench(0, f1, hd + 1.15, 0, 2.0, 'TECH BENCH');

      addInteriorLoot(0, f0, 0.6, 'medium', 'm4a1');
      addInteriorLoot(eastRoomCx, f0, -hd * 0.5, 'high', 'parafal');
      addInteriorLoot(westRoomCx, f0, -hd * 0.48, 'high');
      addInteriorLoot(eastRoomCx, f0, hd * 0.6, 'medium');
      addInteriorLoot(0, f1, 0, 'high', 'scar');
      addInteriorLoot(westRoomCx, f1, hd * 0.42, 'high');
      addInteriorLoot((hallW + eastWingMaxX) * 0.5, f1, -hd * 0.46, 'high');
      addInteriorLoot(0, f1, hd + 1.2, 'medium');
      addInteriorLoot(0.2, roofY, 0.8, 'high', 'awm');
      addInteriorLoot(-2.8, roofY, 2.0, 'high');
    } else if (b.style === 'residential_complex') {
      // 3-Floor Modern Architectural Housing Block: Facade Fins, Glass Balconies, Furnished Flats, Skyline Roof
      const floors = Math.max(3, b.floors ?? 3);
      const f1 = f0 + FLOOR_HEIGHT;
      const f2 = f0 + FLOOR_HEIGHT * 2;
      const roofY = f0 + FLOOR_HEIGHT * floors;
      const stairW = 2.3;
      const stairLen = 4.6;
      const bayW = -hw + 1.55;
      const bayE = hw - 1.55;
      const hallW = Math.max(2.5, Math.min(3.2, hw * 0.26));
      const westWingMinX = bayW + stairW * 0.6;
      const eastWingMaxX = bayE - stairW * 0.6;
      const westRoomCx = (westWingMinX - hallW) * 0.5;
      const eastRoomCx = (hallW + eastWingMaxX) * 0.5;

      addArchitecturalEnvelope(hw, hd, f0, floors, {
        plinthColor: '#1e293b',
        trimColor: '#334155',
        porticoCx: 0,
        porticoW: 4.0,
      });

      addFloorSlabWithCutout(-hw, hw, -hd, hd, f0, 0.2, palette.floor, undefined, 'floorTile');
      addFloorSlabWithCutout(
        -hw,
        hw,
        -hd,
        hd,
        f1,
        SLAB_THICK,
        palette.upperFloor,
        {
          minX: bayW - stairW * 0.56,
          maxX: bayW + stairW * 0.56,
          minZ: -stairLen * 0.5 + 0.04,
          maxZ: stairLen * 0.5 + 0.25,
          openSide: 'north',
          hugWall: 'west',
        },
        'wood',
      );
      addFloorSlabWithCutout(
        -hw,
        hw,
        -hd,
        hd,
        f2,
        SLAB_THICK,
        palette.upperFloor,
        {
          minX: bayE - stairW * 0.56,
          maxX: bayE + stairW * 0.56,
          minZ: -stairLen * 0.5 + 0.04,
          maxZ: stairLen * 0.5 + 0.25,
          openSide: 'north',
          hugWall: 'east',
        },
        'wood',
      );
      addFloorSlabWithCutout(
        -hw,
        hw,
        -hd,
        hd,
        roofY,
        SLAB_THICK,
        palette.roof,
        {
          minX: bayW - stairW * 0.56,
          maxX: bayW + stairW * 0.56,
          minZ: -stairLen * 0.5 - 0.25,
          maxZ: stairLen * 0.5 - 0.04,
          openSide: 'south',
          hugWall: 'west',
        },
        'floorTile',
      );

      for (let f = 0; f < floors; f++) {
        const fy = f0 + f * FLOOR_HEIGHT;
        const topWallY = fy + FLOOR_HEIGHT - SLAB_THICK;
        const isGround = f === 0;
        const extBucket: BuildingMaterialBucket = isGround ? 'concrete' : 'masonry';

        addWallX(
          -hw,
          hw,
          hd,
          fy,
          topWallY,
          WALL_THICK,
          palette.wallOuter,
          [
            { kind: 'window', cx: -hw * 0.54, w: 2.5, sillH: 0.9, winH: 1.6 },
            isGround
              ? { kind: 'door', cx: 0, w: 3.0, h: 2.7, label: 'COMPLEX LOBBY', sconce: true }
              : { kind: 'door', cx: 0, w: 2.45, h: 2.6, label: `SUITE ${f + 1} TERRACE` },
            { kind: 'window', cx: hw * 0.54, w: 2.5, sillH: 0.9, winH: 1.6 },
          ],
          extBucket,
        );
        addWallX(
          -hw,
          hw,
          -hd,
          fy,
          topWallY,
          WALL_THICK,
          palette.wallOuter,
          [
            { kind: 'window', cx: -hw * 0.54, w: 2.4, sillH: 0.9, winH: 1.6 },
            isGround
              ? { kind: 'door', cx: 0, w: 2.6, h: 2.6, open: true, label: 'PLAZA EXIT' }
              : { kind: 'window', cx: 0, w: 2.4, sillH: 0.9, winH: 1.6 },
            { kind: 'window', cx: hw * 0.54, w: 2.4, sillH: 0.9, winH: 1.6 },
          ],
          extBucket,
        );
        addWallZ(
          -hw,
          -hd,
          hd,
          fy,
          topWallY,
          WALL_THICK,
          palette.wallOuter,
          [
            { kind: 'window', cz: -hd * 0.45, w: 2.3, sillH: 0.9, winH: 1.6 },
            { kind: 'window', cz: hd * 0.45, w: 2.3, sillH: 0.9, winH: 1.6 },
          ],
          extBucket,
        );
        addWallZ(
          hw,
          -hd,
          hd,
          fy,
          topWallY,
          WALL_THICK,
          palette.wallOuter,
          [
            { kind: 'window', cz: -hd * 0.45, w: 2.3, sillH: 0.9, winH: 1.6 },
            isGround
              ? { kind: 'door', cz: 0, w: 2.25, h: 2.55, label: 'EAST ACCESS', sconce: true }
              : { kind: 'window', cz: 0, w: 2.3, sillH: 0.9, winH: 1.6 },
            { kind: 'window', cz: hd * 0.45, w: 2.3, sillH: 0.9, winH: 1.6 },
          ],
          extBucket,
        );

        addWallZ(
          -hallW,
          -hd + 0.2,
          hd - 2.7,
          fy,
          topWallY,
          PART_THICK,
          palette.wallInner,
          [
            { kind: 'door', cz: -hd * 0.48, w: 2.15, h: 2.55, addInteractiveDoor: !isGround, label: `RESIDENCE ${f + 1}A` },
            { kind: 'door', cz: hd * 0.35, w: 2.25, h: 2.55, addInteractiveDoor: false },
          ],
          'plaster',
        );
        addWallZ(
          hallW,
          -hd + 0.2,
          hd - 2.7,
          fy,
          topWallY,
          PART_THICK,
          palette.wallInner,
          [
            { kind: 'door', cz: -hd * 0.48, w: 2.15, h: 2.55, addInteractiveDoor: !isGround, label: `RESIDENCE ${f + 1}B` },
            { kind: 'door', cz: hd * 0.35, w: 2.25, h: 2.55, addInteractiveDoor: false },
          ],
          'plaster',
        );

        if (f > 0) {
          addBalcony(0, hd, 1, Math.min(10.6, b.width * 0.48), 2.3, fy, '#38bdf8');
        }

        addCeilingLight(0, fy, 0, true);
        addCeilingLight(westRoomCx, fy, -hd * 0.4);
        addCeilingLight(eastRoomCx, fy, hd * 0.4);

        if (f === 0) {
          addAreaRug(0, fy, 0, 2.5, 4.6, palette.fabricB);
          addSofa(eastRoomCx, fy, 2.0, 0, palette.fabricA);
          addKitchenCounter(westRoomCx, fy, hd - 1.0, 2.4, 0.72, 0);
          addDeskSetup(eastRoomCx, fy, -hd + 1.2, 0, true);
          addIndoorPlant(-hallW + 0.5, fy, hd - 1.2);
          addInteriorLoot(0, fy, -1.8, 'standard', 'ump');
          addInteriorLoot(westRoomCx, fy, -hd * 0.5, 'medium');
        } else {
          addBed(westRoomCx, fy, -hd + 1.7, 0, f === 1 ? palette.fabricB : palette.fabricA);
          addBed(eastRoomCx, fy, -hd + 1.7, 0, f === 1 ? palette.fabricA : palette.fabricB);
          addSofa(eastRoomCx, fy, hd * 0.45, 0, palette.fabricC);
          addWallArt(-hallW - 0.12, fy, 2.0, Math.PI * 0.5, palette.fabricB);
          addInteriorLoot(0, fy, 0.5, f === 2 ? 'high' : 'medium', f === 2 ? 'ak24' : 'mp5');
          addInteriorLoot(westRoomCx, fy, hd * 0.42, 'medium');
          addInteriorLoot(eastRoomCx, fy, -hd * 0.44, f === 2 ? 'high' : 'medium');
          addInteriorLoot(0, fy, hd + 1.15, 'medium');
        }
      }

      const balcW = Math.min(10.6, b.width * 0.48);
      addBox('glowCyan', 0, f1 + 0.1, hd + 2.35, balcW * 0.82, 0.08, 0.08, b.accentColorHex);
      addBox('glowAmber', 0, f2 + 0.1, hd + 2.35, balcW * 0.82, 0.08, 0.08, '#f59e0b');
      addStaircase(bayW, 0, stairW, stairLen, f0, f1, 'north', palette.wood);
      addStaircase(bayE, 0, stairW, stairLen, f1, f2, 'north', palette.wood);
      addStaircase(bayW, 0, stairW, stairLen, f2, roofY, 'south', palette.wood);
      addRoofParapet(-hw, hw, -hd, hd, roofY, 1.08);
      addRooftopHvac(2.6, roofY, -2.0);
      addBench(-1.2, roofY, -1.8, 0, 2.0, 'SKYLINE BENCH');
      addInteriorLoot(0.4, roofY, 0.4, 'high', 'scar');
      addInteriorLoot(-2.8, roofY, -3.0, 'high');
    } else if (b.style === 'cyber_outpost') {
      // 1-Floor Tactical Armored Relay Outpost + Sniper Roof Deck
      const roofY = f0 + FLOOR_HEIGHT;
      const stairW = 2.15;
      const stairLen = 4.2;
      const sX = -hw + 1.45;
      const sZ = 0;
      const partX = Math.max(1.0, hw * 0.15);
      const westWingMinX = sX + stairW * 0.58;
      const westRoomCx = (westWingMinX + partX) * 0.5;
      const eastRoomCx = (partX + hw) * 0.5;

      addArchitecturalEnvelope(hw, hd, f0, 1, {
        plinthColor: '#1e293b',
        trimColor: '#334155',
        porticoCx: 0,
        porticoW: 3.4,
        industrial: true,
      });

      addFloorSlabWithCutout(-hw, hw, -hd, hd, f0, 0.2, '#334155', undefined, 'concrete');
      addFloorSlabWithCutout(
        -hw,
        hw,
        -hd,
        hd,
        roofY,
        SLAB_THICK,
        '#1e293b',
        {
          minX: sX - stairW * 0.56,
          maxX: sX + stairW * 0.56,
          minZ: sZ - stairLen * 0.5 + 0.04,
          maxZ: sZ + stairLen * 0.5 + 0.25,
          openSide: 'north',
          hugWall: 'west',
        },
        'metal',
      );

      addWallX(
        -hw,
        hw,
        hd,
        f0,
        roofY - SLAB_THICK,
        WALL_THICK,
        palette.wallOuter,
        [
          { kind: 'window', cx: -hw * 0.54, w: 2.3, sillH: 0.9, winH: 1.45 },
          { kind: 'door', cx: 0, w: 2.55, h: 2.6, steel: true, label: 'OUTPOST GATE', sconce: true },
          { kind: 'window', cx: hw * 0.54, w: 2.3, sillH: 0.9, winH: 1.45 },
        ],
        'metal',
      );
      addWallX(
        -hw,
        hw,
        -hd,
        f0,
        roofY - SLAB_THICK,
        WALL_THICK,
        palette.wallOuter,
        [
          { kind: 'window', cx: -hw * 0.54, w: 2.2, sillH: 0.9, winH: 1.45 },
          { kind: 'door', cx: 0, w: 2.4, h: 2.55, steel: true, open: true, label: 'REAR BREACH' },
          { kind: 'window', cx: hw * 0.54, w: 2.2, sillH: 0.9, winH: 1.45 },
        ],
        'metal',
      );
      addWallZ(
        -hw,
        -hd,
        hd,
        f0,
        roofY - SLAB_THICK,
        WALL_THICK,
        palette.wallOuter,
        [
          { kind: 'window', cz: -hd * 0.42, w: 2.2, sillH: 0.9, winH: 1.45 },
          { kind: 'window', cz: hd * 0.42, w: 2.2, sillH: 0.9, winH: 1.45 },
        ],
        'metal',
      );
      addWallZ(
        hw,
        -hd,
        hd,
        f0,
        roofY - SLAB_THICK,
        WALL_THICK,
        palette.wallOuter,
        [
          { kind: 'window', cz: -hd * 0.42, w: 2.2, sillH: 0.9, winH: 1.45 },
          { kind: 'window', cz: hd * 0.42, w: 2.2, sillH: 0.9, winH: 1.45 },
        ],
        'metal',
      );

      addWallZ(
        partX,
        -hd + 0.2,
        hd - 2.4,
        f0,
        roofY - SLAB_THICK,
        PART_THICK,
        '#475569',
        [{ kind: 'door', cz: 0, w: 2.2, h: 2.5, steel: true, addInteractiveDoor: false }],
        'metal',
      );

      addStaircase(sX, sZ, stairW, stairLen, f0, roofY, 'north', '#475569', 'metal');
      addRoofParapet(-hw, hw, -hd, hd, roofY, 1.05, true, 'metal', '#0284c7');
      addBox('glowCyan', 0, roofY - 0.12, hd + 0.12, b.width * 0.7, 0.08, 0.06, b.accentColorHex);
      addCylinder('metal', hw - 1.3, roofY + 1.9, -hd + 1.1, 0.2, 3.8, '#334155', { collide: true });
      addCylinder('detailMetal', hw - 1.3, roofY + 3.4, -hd + 0.95, 1.05, 0.24, '#64748b');
      addBox('glowAmber', hw - 1.3, roofY + 3.82, -hd + 1.1, 0.28, 0.28, 0.28, '#f59e0b');

      addServerRack(hw - 1.15, f0, -hd + 1.25, 0);
      addDeskSetup(eastRoomCx, f0, hd - 1.25, Math.PI, true);
      addCrateStack(westRoomCx - 0.5, f0, -hd + 1.5, false);
      addCeilingLight(westRoomCx, f0, 0, true);
      addCeilingLight(eastRoomCx, f0, 0, true);
      addCrateStack(0.6, roofY, 0.8, false);

      addInteriorLoot(westRoomCx, f0, 0.6, 'medium', 'mp5');
      addInteriorLoot(eastRoomCx, f0, -hd * 0.45, 'high', 'm4a1');
      addInteriorLoot(0.2, roofY, -1.8, 'high', 'kar98k');
      addInteriorLoot(-0.6, roofY, 2.2, 'medium');
    } else {
      // 'village_home': Spacious Multi-Room House with Pitched Eaves, Shutters, Chimney, Tile Floor & Warm Furnishings
      const roofY = f0 + FLOOR_HEIGHT;
      const stairW = 2.15;
      const stairLen = 4.2;
      const sX = -hw + 1.45;
      const sZ = 0;
      const partX = Math.max(1.15, hw * 0.15);
      const westWingMinX = sX + stairW * 0.58;
      const westRoomCx = (westWingMinX + partX) * 0.5;
      const eastRoomCx = (partX + hw) * 0.5;

      addArchitecturalEnvelope(hw, hd, f0, 1, {
        porticoCx: -0.45,
        porticoW: 3.3,
        eaveOverhang: true,
      });

      addFloorSlabWithCutout(-hw, hw, -hd, hd, f0, 0.2, palette.floor, undefined, 'floorTile');
      addFloorSlabWithCutout(
        -hw,
        hw,
        -hd,
        hd,
        roofY,
        SLAB_THICK,
        palette.roof,
        {
          minX: sX - stairW * 0.56,
          maxX: sX + stairW * 0.56,
          minZ: sZ - stairLen * 0.5 + 0.04,
          maxZ: sZ + stairLen * 0.5 + 0.25,
          openSide: 'north',
          hugWall: 'west',
        },
        'concrete',
      );

      addWallX(-hw, hw, hd, f0, roofY - SLAB_THICK, WALL_THICK, palette.wallOuter, [
        { kind: 'window', cx: -hw * 0.52, w: 2.2, sillH: 0.9, winH: 1.45, shutters: true },
        { kind: 'door', cx: -0.45, w: 2.45, h: 2.55, label: 'HOME DOOR', sconce: true },
        { kind: 'window', cx: hw * 0.55, w: 2.3, sillH: 0.9, winH: 1.45, shutters: true },
      ]);
      addWallX(-hw, hw, -hd, f0, roofY - SLAB_THICK, WALL_THICK, palette.wallOuter, [
        { kind: 'window', cx: -hw * 0.52, w: 2.2, sillH: 0.9, winH: 1.45 },
        { kind: 'door', cx: -0.45, w: 2.3, h: 2.5, open: true, label: 'BACK PATIO DOOR' },
        { kind: 'window', cx: hw * 0.55, w: 2.3, sillH: 0.9, winH: 1.45 },
      ]);
      addWallZ(-hw, -hd, hd, f0, roofY - SLAB_THICK, WALL_THICK, palette.wallOuter, [
        { kind: 'window', cz: -hd * 0.42, w: 2.1, sillH: 0.9, winH: 1.45 },
        { kind: 'window', cz: hd * 0.42, w: 2.1, sillH: 0.9, winH: 1.45 },
      ]);
      addWallZ(hw, -hd, hd, f0, roofY - SLAB_THICK, WALL_THICK, palette.wallOuter, [
        { kind: 'window', cz: -hd * 0.42, w: 2.2, sillH: 0.9, winH: 1.45 },
        { kind: 'window', cz: hd * 0.42, w: 2.2, sillH: 0.9, winH: 1.45 },
      ]);

      addWallZ(partX, -hd + 0.2, hd - 2.5, f0, roofY - SLAB_THICK, PART_THICK, palette.wallInner, [
        { kind: 'door', cz: -hd * 0.45, w: 2.15, h: 2.5, label: 'BEDROOM DOOR' },
        { kind: 'door', cz: hd * 0.35, w: 2.2, h: 2.5, addInteractiveDoor: false },
      ], 'plaster');
      addWallX(partX + 0.15, hw - 0.2, -0.45, f0, roofY - SLAB_THICK, PART_THICK, palette.wallInner, [
        { kind: 'door', cx: eastRoomCx, w: 2.1, h: 2.5, addInteractiveDoor: false },
      ], 'plaster');

      addStaircase(sX, sZ, stairW, stairLen, f0, roofY, 'north', palette.wood);
      addRoofParapet(-hw, hw, -hd, hd, roofY, 0.98);
      // Brick chimney stack
      addBox('masonry', hw - 1.8, roofY + 0.95, -hd + 1.0, 1.05, 1.9, 0.95, palette.wallOuter, { collide: true });
      addCylinder('detailConcrete', hw - 1.8, roofY + 2.02, -hd + 1.0, 0.34, 0.3, palette.concreteBase);

      addAreaRug(westRoomCx, f0, hd * 0.38 + 0.4, 2.5, 2.0, palette.fabricC);
      addSofa(westRoomCx, f0, hd * 0.38, 0, palette.fabricA);
      addBed(hw - 1.75, f0, -hd + 1.7, 0, palette.fabricB);
      addWardrobe(partX + 1.4, f0, -hd + 0.85, 0);
      addKitchenCounter(hw - 1.9, f0, hd - 0.95, 2.3, 0.72, 0);
      addTable(eastRoomCx, f0, 2.1, 1.45, 0.85, 0);
      addChair(eastRoomCx, f0, 2.9, Math.PI, palette.fabricB, 'CHAIR', [-0.66, 0]);
      addChair(eastRoomCx, f0, 1.3, 0, palette.fabricB, 'CHAIR', [0.66, 0]);
      addIndoorPlant(partX - 0.55, f0, hd - 1.15);
      addWallArt(partX - 0.12, f0, 0.2, -Math.PI * 0.5, palette.fabricA);
      addCeilingLight(westRoomCx, f0, 0, true);
      addCeilingLight(eastRoomCx, f0, hd * 0.35);
      addCeilingLight(eastRoomCx, f0, -hd * 0.45);
      addBench(-1.2, roofY, -2.0, 0, 1.85, 'ROOF BENCH');
      addCrateStack(0.8, roofY, 0.9, false);

      addInteriorLoot(westRoomCx, f0, -hd * 0.35, 'standard', 'ump');
      addInteriorLoot(westRoomCx, f0, hd * 0.56, 'standard');
      addInteriorLoot(eastRoomCx, f0, -hd * 0.44, 'medium');
      addInteriorLoot(eastRoomCx, f0, hd * 0.52, 'standard');
      addInteriorLoot(-0.2, roofY, 2.4, 'medium');
      addInteriorLoot(0.8, roofY, -2.0, 'medium', 'scar');
      addInteriorLoot(hw - 2.2, roofY, 2.1, 'medium');
    }
  }

  private finalizeBuildings(ctx: BuildingBuildContext): BuildingBuildResult {
    const {
      root,
      pbrLib,
      sectorBuckets,
      bucketMaterials,
      ownedGeometries,
      ownedMaterials,
      buildingOccluders,
      doorLeafMeshes,
      volumeColliders,
      walkableSurfaces,
      doors,
      windows,
      seats,
      lootPoints,
    } = ctx;

    const structuralMeshes: THREE.Mesh[] = [];
    const decorativeMeshes: THREE.Mesh[] = [];
    const sectorEntries: BuildingSectorEntry[] = [];

    sectorBuckets.forEach((bucketAccs, sectorKey) => {
      ALL_BUCKETS.forEach((bucket) => {
        const acc = bucketAccs[bucket];
        if (!acc || !acc.hasGeometry) return;
        const merged = acc.toBufferGeometry(VERTEX_COLOR_BUCKETS.has(bucket));
        ownedGeometries.push(merged);

        const mesh = new THREE.Mesh(merged, bucketMaterials[bucket]);
        mesh.name = `buildings-${sectorKey}-${bucket}`;
        mesh.userData.surfaceType = bucketToImpactSurface(bucket);
        const isStructural = STRUCTURAL_BUCKETS.has(bucket);
        const isDetailOnly = DETAIL_ONLY_BUCKETS.has(bucket);
        if (isStructural) {
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          structuralMeshes.push(mesh);
        } else {
          mesh.castShadow = false;
          mesh.receiveShadow = bucket === 'fabric' || bucket === 'detailFabric';
          decorativeMeshes.push(mesh);
        }
        const bs = merged.boundingSphere;
        sectorEntries.push({
          mesh,
          isDecorative: !isStructural,
          isDetailOnly,
          centerX: bs ? bs.center.x : 0,
          centerY: bs ? bs.center.y : 0,
          centerZ: bs ? bs.center.z : 0,
          radius: bs ? bs.radius : 80,
        });
        root.add(mesh);
      });
    });

    const glassSphere = new THREE.Sphere();
    ctx.sectorGlassGroups.forEach((glassEntry, sectorKey) => {
      if (glassEntry.group.children.length === 0) return;
      glassEntry.group.name = `buildings-${sectorKey}-windowGlass`;
      root.add(glassEntry.group);
      glassEntry.bounds.getBoundingSphere(glassSphere);
      sectorEntries.push({
        mesh: glassEntry.group,
        isDecorative: true,
        centerX: glassSphere.center.x,
        centerY: glassSphere.center.y,
        centerZ: glassSphere.center.z,
        radius: Math.max(12, glassSphere.radius),
      });
    });

    return {
      root,
      structuralMeshes,
      decorativeMeshes,
      sectorEntries,
      buildingOccluders,
      doorLeafMeshes,
      volumeColliders,
      walkableSurfaces,
      doors,
      windows,
      seats,
      lootPoints,
      dispose: () => {
        for (const g of ownedGeometries) g.dispose();
        ownedGeometries.length = 0;
        for (const m of ownedMaterials) m.dispose();
        ownedMaterials.length = 0;
        pbrLib.dispose();
      },
    };
  }

  private makePalette(biome: BiomeType, b: BuildingSpec): Palette {
    if (biome === 'desert') {
      return {
        wallOuter: b.wallColorHex,
        wallInner: '#efe3d2',
        concreteBase: '#9b8d7c',
        floor: '#d6c3a9',
        upperFloor: '#b6895b',
        roof: b.roofColorHex,
        roofShingle: '#9a4a2c',
        trim: '#6c5240',
        wood: '#b47b48',
        woodDark: '#6b3e26',
        metal: '#64748b',
        metalBright: '#94a3b8',
        fabricA: '#c2410c',
        fabricB: '#0f766e',
        fabricC: '#d97706',
      };
    }
    if (biome === 'snow') {
      return {
        wallOuter: b.wallColorHex,
        wallInner: '#e8eef5',
        concreteBase: '#64748b',
        floor: '#94a3b8',
        upperFloor: '#7c5c43',
        roof: b.roofColorHex,
        roofShingle: '#334155',
        trim: '#334155',
        wood: '#9a6b44',
        woodDark: '#5b3a24',
        metal: '#94a3b8',
        metalBright: '#cbd5e1',
        fabricA: '#0284c7',
        fabricB: '#b91c1c',
        fabricC: '#475569',
      };
    }
    return {
      wallOuter: b.wallColorHex,
      wallInner: '#f4f6f9',
      concreteBase: '#78716c',
      floor: '#cbd5e1',
      upperFloor: '#a67b51',
      roof: b.roofColorHex,
      roofShingle: '#7f3b2d',
      trim: '#334155',
      wood: '#a16227',
      woodDark: '#5c3a1a',
      metal: '#475569',
      metalBright: '#94a3b8',
      fabricA: '#2563eb',
      fabricB: '#15803d',
      fabricC: '#b45309',
    };
  }
}
