import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { AssetManager } from '../src/core/AssetManager';
import { LoadingManager } from '../src/core/LoadingManager';
import { SceneManager } from '../src/core/SceneManager';
import type { DeviceProfile } from '../src/core/Types';
import {
  instantiateGroundLootModel,
  isRealisticGroundLootId,
  type GroundLootModelId,
} from '../src/loot/GroundLootModels';
import { getLootDefinition } from '../src/loot/LootData';
import { LootItem } from '../src/loot/LootItem';
import { LootManager } from '../src/loot/LootManager';
import { PickupSystem } from '../src/loot/PickupSystem';
import { MapManager } from '../src/maps/MapManager';
import type { PlayerCollisionWorld } from '../src/player/IPlayerController';

const ALL_GROUND_LOOT_IDS: GroundLootModelId[] = [
  'ammo_ar',
  'ammo_smg',
  'ammo_shotgun',
  'ammo_sniper',
  'ammo_pistol',
  'med_bandage',
  'med_kit',
  'special_adrenaline',
  'utility_ammo_pouch',
];

function computeSolidBounds(obj: THREE.Object3D): THREE.Box3 {
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3();
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    // Exclude thin transparent contact shadow quad
    if (mesh.material && !Array.isArray(mesh.material) && (mesh.material as THREE.MeshBasicMaterial).transparent) {
      return;
    }
    mesh.updateWorldMatrix(true, false);
    box.expandByObject(mesh);
  });
  return box;
}

test('All ammunition and medical supplies build distinct multi-part PBR 3D models resting flush at y = 0', () => {
  const heights: Record<string, number> = {};
  const meshCounts: Record<string, number> = {};

  for (const id of ALL_GROUND_LOOT_IDS) {
    assert.equal(isRealisticGroundLootId(id), true);
    const def = getLootDefinition(id);
    assert.ok(def, `Missing LootData definition for ${id}`);

    const model = instantiateGroundLootModel(id);
    const bounds = computeSolidBounds(model);
    assert.ok(!bounds.isEmpty(), `${id} bounds should not be empty`);
    assert.ok(
      Math.abs(bounds.min.y) <= 0.005,
      `${id} bottom should rest flush at y=0, got min.y=${bounds.min.y.toFixed(4)}`,
    );
    assert.ok(bounds.max.y > 0.04, `${id} should have positive 3D height`);

    let solidMeshCount = 0;
    let shadowCasterCount = 0;
    model.traverse((child) => {
      const m = child as THREE.Mesh;
      if (!m.isMesh) return;
      if ((m.material as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
        solidMeshCount++;
        if (m.castShadow && m.receiveShadow) {
          shadowCasterCount++;
        }
      }
    });

    assert.ok(
      solidMeshCount >= 5,
      `${id} should have at least 5 detailed PBR parts, got ${solidMeshCount}`,
    );
    assert.equal(
      shadowCasterCount,
      solidMeshCount,
      `${id} solid PBR parts should cast and receive shadows`,
    );

    heights[id] = Number(bounds.max.y.toFixed(4));
    meshCounts[id] = solidMeshCount;
  }

  // Distinct dimensions/part counts across ammo types & medical supplies (not identical boxes)
  const uniqueSignatures = new Set(
    ALL_GROUND_LOOT_IDS.map((id) => `${heights[id]}:${meshCounts[id]}`),
  );
  assert.ok(
    uniqueSignatures.size >= 7,
    `Expected distinct 3D models across ammo/medical items, got ${uniqueSignatures.size} unique signatures`,
  );
});

test('LootItem grounds ammo and medical supplies without floating or spinning bob animation', () => {
  for (const id of ALL_GROUND_LOOT_IDS) {
    const def = getLootDefinition(id)!;
    const item = new LootItem(`test_${id}`, def, 12.5, 2.4, -7.25, 1);

    assert.equal(item.isGroundedProp, true);
    assert.equal(item.root.position.y, 2.4);
    assert.equal(item.visualGroup.position.y, 0, `${id} visualGroup must sit at y=0, not float`);

    const initialYaw = item.visualGroup.rotation.y;
    item.update(1.5);
    item.update(4.75);
    assert.equal(item.visualGroup.position.y, 0, `${id} must never bob upward into the air`);
    assert.equal(item.visualGroup.rotation.y, initialYaw, `${id} must stay naturally stationary on ground`);

    const worldBounds = computeSolidBounds(item.visualGroup);
    assert.ok(
      Math.abs(worldBounds.min.y - 2.4) <= 0.01,
      `${id} world bottom should rest directly on groundY=2.4, got ${worldBounds.min.y}`,
    );
  }

  // Unrelated categories (e.g. helmets) remain unaffected
  const helmDef = getLootDefinition('helmet_lv2')!;
  const helm = new LootItem('test_helm', helmDef, 0, 0, 0, 1);
  assert.equal(helm.isGroundedProp, false);
  assert.equal(helm.visualGroup.position.y, 0.42);
});

test('LootManager aligns grounded ammo and medkits to uneven terrain slopes while guarding cliff/bench edges', () => {
  // Sloped hillside world: y = 3.0 + 0.28 * x - 0.14 * z
  const slopedWorld: PlayerCollisionWorld = {
    getGroundHeightAt(x: number, z: number): number {
      return 3.0 + 0.28 * x - 0.14 * z;
    },
    resolveHorizontalCollision(): void {},
    getCameraCollisionMeshes() {
      return [];
    },
  };

  const lootManager = new LootManager(slopedWorld);
  const ammoItem = lootManager.spawnDroppedItem('ammo_ar', 5, -4, 1);
  const medItem = lootManager.spawnDroppedItem('med_kit', 8, 2, 1);
  assert.ok(ammoItem && medItem);

  const expectedNormal = new THREE.Vector3(-0.28, 1, 0.14).normalize();
  const actualUp = new THREE.Vector3(0, 1, 0).applyQuaternion(ammoItem.surfaceGroup.quaternion);
  assert.ok(
    actualUp.dot(expectedNormal) > 0.995,
    `Expected sloped surface normal alignment >0.995, got ${actualUp.dot(expectedNormal)}`,
  );

  // Edge discontinuity guard: flat raised table (y=0.78 for |x|<=1, dropping to 0.0 outside)
  const benchWorld: PlayerCollisionWorld = {
    getGroundHeightAt(x: number, _z: number): number {
      return Math.abs(x) <= 0.65 ? 0.78 : 0.0;
    },
    resolveHorizontalCollision(): void {},
    getCameraCollisionMeshes() {
      return [];
    },
  };
  const benchManager = new LootManager(benchWorld);
  // Placed at x=0.55 where +X neighbor (0.77) drops off the edge to 0.0, while -X (0.33) is on bench 0.78
  const benchAmmo = benchManager.spawnDroppedItem('ammo_shotgun', 0.55, 0, 1, {}, 0.78);
  assert.ok(benchAmmo);
  const benchUp = new THREE.Vector3(0, 1, 0).applyQuaternion(benchAmmo.surfaceGroup.quaternion);
  assert.ok(
    benchUp.y > 0.999,
    `Item near bench edge must remain flat (up.y ~ 1), got ${benchUp.y}`,
  );
  assert.equal(benchAmmo.root.position.y, 0.78);
});

function installHeadlessCanvasDocument(): () => void {
  const prevDoc = (globalThis as { document?: unknown }).document;
  const noop = () => {};
  const gradStub = { addColorStop: noop };
  const ctxProxy = new Proxy(
    {
      createRadialGradient: () => gradStub,
      createLinearGradient: () => gradStub,
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
      getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
    },
    {
      get(target, prop) {
        if (prop in target) return (target as Record<PropertyKey, unknown>)[prop];
        return noop;
      },
      set() {
        return true;
      },
    },
  );
  (globalThis as { document?: unknown }).document = {
    createElement: (tag: string) => {
      if (tag === 'canvas') {
        return {
          width: 128,
          height: 128,
          getContext: () => ctxProxy,
        };
      }
      return {};
    },
  };
  return () => {
    if (prevDoc === undefined) {
      delete (globalThis as { document?: unknown }).document;
    } else {
      (globalThis as { document?: unknown }).document = prevDoc;
    }
  };
}

test('MapManager resolves building floor & terrain ground loot without floating and preserves PickupSystem', () => {
  const restoreDoc = installHeadlessCanvasDocument();
  const loadingManager = new LoadingManager();
  const assetManager = new AssetManager(loadingManager);
  const sceneManager = new SceneManager();
  const deviceProfile: DeviceProfile = {
    isMobile: false,
    isAndroid: false,
    isTablet: false,
    isCapacitor: false,
    hasTouch: false,
    devicePixelRatio: 1,
    performanceTier: 'high',
    recommendedQuality: 'medium',
  };
  const mapManager = new MapManager(assetManager, sceneManager, deviceProfile, 'desert');
  try {
    const lootManager = new LootManager(mapManager);
    const spawn = mapManager.spawnPointManager.getPrimarySpawn();
    lootManager.spawnForMapPoints(mapManager.getCombinedLootPoints(), spawn, 424242);

    const nearby: LootItem[] = [];
    lootManager.getLootItemsInRadius(0, 0, 1000, nearby);
    const grounded = nearby.filter((i) => i.isGroundedProp);
    assert.ok(grounded.length > 10, 'Map should spawn grounded ammo & medical supplies');

    const normal = new THREE.Vector3();
    for (let i = 0; i < Math.min(25, grounded.length); i++) {
      const item = grounded[i];
      const groundY = mapManager.sampleGroundSurface(
        item.root.position.x,
        item.root.position.z,
        item.root.position.y,
        normal,
      );
      assert.ok(
        Math.abs(item.root.position.y - groundY) <= 0.05,
        `Grounded item ${item.definition.id} should rest on surface (${groundY.toFixed(3)}), got y=${item.root.position.y.toFixed(3)}`,
      );
      assert.ok(
        item.surfaceGroup.position.y <= 0.015 && item.surfaceGroup.position.y >= -0.03,
        `Surface seat offset should stay bounded, got ${item.surfaceGroup.position.y}`,
      );
    }

    // Verify PickupSystem still detects and builds prompts for grounded items
    const sampleMed = lootManager.spawnDroppedItem('med_bandage', spawn.x + 1.0, spawn.z, 2, {}, spawn.y);
    assert.ok(sampleMed);
    const pickup = new PickupSystem(3.15);
    const nearest = pickup.findNearest(
      new THREE.Vector3(sampleMed.root.position.x + 0.5, sampleMed.root.position.y, sampleMed.root.position.z),
      [sampleMed],
    );
    assert.equal(nearest?.instanceId, sampleMed.instanceId);
    const prompt = pickup.buildPrompt(nearest, 'KeyF');
    assert.ok(prompt && prompt.itemName.length > 0);
  } finally {
    mapManager.dispose();
    restoreDoc();
  }
});
