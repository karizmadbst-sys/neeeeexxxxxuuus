import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  BuildingSystem,
  evaluateWalkableSurfaceY,
} from '../src/maps/BuildingSystem';
import type { BuildingSpec } from '../src/maps/MapData';
import type { BiomeType } from '../src/maps/IMapSystem';

const ALL_STYLES: BuildingSpec['style'][] = [
  'luxury_villa',
  'apartment_block',
  'huge_house',
  'military_base',
  'warehouse',
  'abandoned_building',
  'futuristic_lab',
  'residential_complex',
  'cyber_outpost',
  'village_home',
];

function makeSpec(style: BuildingSpec['style'], index: number): BuildingSpec {
  return {
    id: `test-${style}-${index}`,
    name: `Test ${style}`,
    areaName: 'Test District',
    x: index * 38,
    z: 0,
    width: 18,
    height: 8,
    depth: 16,
    rotationY: (index % 4) * (Math.PI * 0.25),
    style,
    wallColorHex: '#cbd5e1',
    roofColorHex: '#475569',
    accentColorHex: '#38bdf8',
    placeholderModelKey: style,
  };
}

test('BuildingSystem builds all 10 realistic architectural archetypes with world UVs, AO colors, LOD buckets, and valid colliders', () => {
  const bs = new BuildingSystem();
  const specs = ALL_STYLES.map((style, i) => makeSpec(style, i));
  const result = bs.buildBuildings('forest', specs, () => 0);

  assert.ok(result.structuralMeshes.length > 0, 'Must emit structural architectural meshes');
  assert.ok(result.decorativeMeshes.length > 0, 'Must emit decorative architectural meshes');
  assert.ok(
    result.sectorEntries.some((entry) => entry.isDetailOnly === true),
    'Must flag fine non-colliding architectural trim & props as isDetailOnly for LOD',
  );

  // Verify surfaceType tagging, world-scale UVs (> 1), baked vertex AO, and finite bounds
  let sawWorldScaledUv = false;
  let sawAoShading = false;

  for (const mesh of [...result.structuralMeshes, ...result.decorativeMeshes]) {
    assert.ok(mesh.userData.surfaceType, `Mesh ${mesh.name} must have userData.surfaceType`);
    const geo = mesh.geometry;
    geo.computeBoundingBox();
    const box = geo.boundingBox!;
    assert.ok(
      Number.isFinite(box.min.x) &&
        Number.isFinite(box.min.y) &&
        Number.isFinite(box.min.z) &&
        Number.isFinite(box.max.x) &&
        Number.isFinite(box.max.y) &&
        Number.isFinite(box.max.z),
      `Geometry bounds must be finite for ${mesh.name}`,
    );

    const uvAttr = geo.getAttribute('uv');
    assert.ok(uvAttr, `Mesh ${mesh.name} must contain UV coordinates`);
    for (let i = 0; i < uvAttr.count; i++) {
      if (Math.abs(uvAttr.getX(i)) > 1.2 || Math.abs(uvAttr.getY(i)) > 1.2) {
        sawWorldScaledUv = true;
        break;
      }
    }

    const colAttr = geo.getAttribute('color');
    if (colAttr && colAttr.count >= 4) {
      let minSum = Infinity;
      let maxSum = -Infinity;
      for (let i = 0; i < colAttr.count; i++) {
        const sum = colAttr.getX(i) + colAttr.getY(i) + colAttr.getZ(i);
        if (sum < minSum) minSum = sum;
        if (sum > maxSum) maxSum = sum;
      }
      if (maxSum - minSum > 0.05) {
        sawAoShading = true;
      }
    }
  }

  assert.equal(sawWorldScaledUv, true, 'Architectural geometry must use world-scale repeating UVs');
  assert.equal(sawAoShading, true, 'Architectural geometry must bake vertex AO brightness contrast');

  // Verify gameplay contracts: colliders, stairs, doors, vaultable windows, seats, loot
  assert.ok(result.volumeColliders.some((c) => c.surface === 'concrete'));
  assert.ok(result.volumeColliders.some((c) => c.surface === 'metal'));
  assert.ok(result.volumeColliders.some((c) => c.surface === 'wood'));

  const stairs = result.walkableSurfaces.filter((s) => s.kind === 'stair');
  assert.ok(stairs.length >= 10, 'Every multi-level/roof building must have walkable staircases');
  for (const stair of stairs) {
    const startH = evaluateWalkableSurfaceY(stair, -stair.halfD);
    const endH = evaluateWalkableSurfaceY(stair, stair.halfD);
    assert.ok(endH > startH, 'Staircase endY must rise above startY');
  }

  assert.ok(result.doors.length >= 10, 'Interactive doors must be created');
  for (const door of result.doors) {
    assert.ok(door.pivotGroup.children.length >= 4, 'Door leaf must have multi-part architectural trim & handle');
    assert.ok(door.leafMesh.userData.surfaceType === 'wood' || door.leafMesh.userData.surfaceType === 'metal');
  }

  const intactWindows = result.windows.filter((w) => !w.broken);
  assert.ok(intactWindows.length > 0, 'Must have intact breakable/vaultable windows');
  for (const win of intactWindows) {
    assert.ok(win.glassMesh instanceof THREE.Mesh);
    assert.equal(win.glassMesh?.userData.surfaceType, 'glass');
    assert.ok(win.lintelBottomY - win.sillTopY >= 1.0, 'Vaultable windows must preserve vertical clearance');
  }

  assert.ok(result.seats.length > 0, 'Furnished rooms must register sittable seats');
  assert.ok(result.lootPoints.length > 50, 'All interior/roof loot points must be preserved');

  result.dispose();
});

test('BuildingSystem builds cleanly across desert, forest, and snow biomes with compact options', () => {
  const bs = new BuildingSystem();
  const biomes: BiomeType[] = ['desert', 'forest', 'snow'];
  for (const biome of biomes) {
    const built = bs.buildBuildings(
      biome,
      [makeSpec('luxury_villa', 0), makeSpec('military_base', 1)],
      () => 1.5,
      false,
      { compactTextures: true, skipRoughnessMaps: true },
    );
    assert.ok(built.structuralMeshes.length > 0);
    assert.ok(built.walkableSurfaces.every((s) => s.startY >= 1.5));
    built.dispose();
  }
});
