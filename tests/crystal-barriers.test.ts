import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_GLOO_SKIN_ID,
  GLOO_WALL_PANEL_SPECS,
  GLOO_WALL_SKINS,
  getGlooWallSkinById,
  isGlooSkinTextureReady,
  normalizeLegacyGlooShopId,
  normalizeLegacyGlooSkinId,
} from '../src/combat/GlooWallSkins';
import { NEXUS_SHOP_CATALOG } from '../src/shop/IShopSystem';

const REQUIRED_16_COLORS = [
  'Electric Blue',
  'Dark Blue',
  'Cyan',
  'Purple',
  'Violet',
  'Magenta',
  'Red',
  'Dark Red',
  'Orange',
  'Golden Yellow',
  'Green',
  'Emerald Green',
  'White Crystal',
  'Black Crystal',
  'Pink',
  'Rainbow / Multicolor',
] as const;

test('Energy Crystal Barrier collection contains all 16 distinct colors and silhouettes', () => {
  assert.equal(GLOO_WALL_SKINS.length, 16);

  const colorNames = new Set(GLOO_WALL_SKINS.map((skin) => skin.colorName));
  for (const requiredColor of REQUIRED_16_COLORS) {
    assert.ok(colorNames.has(requiredColor), `Missing color: ${requiredColor}`);
  }

  const ids = new Set(GLOO_WALL_SKINS.map((skin) => skin.id));
  const shopIds = new Set(GLOO_WALL_SKINS.map((skin) => skin.shopId));
  const silhouettes = new Set(GLOO_WALL_SKINS.map((skin) => skin.silhouette));
  const patterns = new Set(GLOO_WALL_SKINS.map((skin) => skin.pattern));

  assert.equal(ids.size, 16, 'Crystal skin IDs must be unique');
  assert.equal(shopIds.size, 16, 'Crystal shop IDs must be unique');
  assert.equal(silhouettes.size, 16, 'Each color must have a distinct 3D silhouette profile');
  assert.equal(patterns.size, 16, 'Each color must have a distinct internal energy pattern');

  for (const skin of GLOO_WALL_SKINS) {
    assert.ok(!skin.id.includes('snow'), `Legacy snow ID found: ${skin.id}`);
    assert.ok(!skin.shopId.includes('snow'), `Legacy snow shop ID found: ${skin.shopId}`);
    assert.ok(!skin.imageUrl, `Unexpected external photo asset on crystal skin ${skin.id}`);
    const copy = `${skin.name} ${skin.subtitle} ${skin.description}`.toLowerCase();
    assert.ok(
      !/\b(ice|snow|frost|cryo)\b/.test(copy),
      `Old ice/snow copy found on ${skin.id}: ${copy}`,
    );
    assert.equal(isGlooSkinTextureReady(skin.id), true);
  }
});

test('Shop catalog integrates exactly 16 crystal barriers with zero duplicates and preserved starter ownership', () => {
  const glooShopItems = NEXUS_SHOP_CATALOG.filter((item) => item.category === 'gloo-walls');
  assert.equal(glooShopItems.length, 16);

  const shopIdSet = new Set(glooShopItems.map((item) => item.id));
  assert.equal(shopIdSet.size, 16, 'Shop gloo-walls category must not contain duplicate items');

  const starter = glooShopItems.find((item) => item.id === 'shop-gloo-arctic-classic');
  assert.ok(starter, 'Starter shop-gloo-arctic-classic entry must be preserved');
  assert.equal(starter.glooSkinId, DEFAULT_GLOO_SKIN_ID);
  assert.equal(starter.priceCredits, 0);
  assert.equal(starter.defaultOwned, true);
});

test('Legacy snow-01..20 skin and shop IDs migrate seamlessly to valid crystal barriers', () => {
  const validSkinIds = new Set(GLOO_WALL_SKINS.map((s) => s.id));
  const validShopIds = new Set(GLOO_WALL_SKINS.map((s) => s.shopId));

  for (let i = 1; i <= 20; i++) {
    const suffix = String(i).padStart(2, '0');
    const oldSkinId = `gloo-snow-${suffix}`;
    const oldShopId = `shop-gloo-snow-${suffix}`;

    const migratedSkinId = normalizeLegacyGlooSkinId(oldSkinId);
    const migratedShopId = normalizeLegacyGlooShopId(oldShopId);

    assert.ok(validSkinIds.has(migratedSkinId), `${oldSkinId} mapped to invalid ${migratedSkinId}`);
    assert.ok(validShopIds.has(migratedShopId), `${oldShopId} mapped to invalid ${migratedShopId}`);
    assert.equal(getGlooWallSkinById(oldSkinId).id, migratedSkinId);
  }

  assert.equal(normalizeLegacyGlooSkinId(undefined), DEFAULT_GLOO_SKIN_ID);
  assert.equal(normalizeLegacyGlooShopId(undefined), null);
  assert.equal(normalizeLegacyGlooShopId('gloo-snow-01'), 'gloo-solar-pharaoh');
  assert.equal(normalizeLegacyGlooShopId('shop-gloo-obsidian-bastion'), 'shop-gloo-obsidian-bastion');
});

test('Crystal barrier panel collision dimensions and semi-circular layout remain preserved', () => {
  assert.equal(GLOO_WALL_PANEL_SPECS.length, 5);
  assert.equal(GLOO_WALL_PANEL_SPECS[0].width, 1.18);
  assert.equal(GLOO_WALL_PANEL_SPECS[0].height, 2.06);
  assert.equal(GLOO_WALL_PANEL_SPECS[0].depth, 0.32);
});
