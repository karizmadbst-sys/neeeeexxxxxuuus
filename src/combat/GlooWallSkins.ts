import * as THREE from 'three';

export const DEFAULT_GLOO_SKIN_ID = 'gloo-arctic-classic';

export type GlooWallRarity = 'common' | 'rare' | 'epic' | 'legendary' | 'mythic';

export type GlooWallSilhouetteStyle =
  | 'jagged_sigil'
  | 'cathedral_slabs'
  | 'prism_diamond'
  | 'winged_crest'
  | 'twin_spire_halo'
  | 'plasma_pylons'
  | 'crown_spires'
  | 'obsidian_blades'
  | 'sunburst_shards'
  | 'hex_honeycomb'
  | 'serrated_conduit'
  | 'reticle_plates'
  | 'royal_quartz'
  | 'monolith_spires'
  | 'lotus_prism'
  | 'prismatic_ribbons';

export type GlooWallTexturePattern =
  | 'electric_veins'
  | 'abyssal_facets'
  | 'cyan_refract'
  | 'amethyst_rift'
  | 'arcane_runes'
  | 'magenta_circuit'
  | 'ruby_crown'
  | 'obsidian_scarlet'
  | 'solar_flare'
  | 'gold_hex'
  | 'acid_conduit'
  | 'emerald_reticle'
  | 'alabaster_quartz'
  | 'obsidian_fracture'
  | 'rose_lotus'
  | 'rainbow_prism';

export type GlooWallAmbientFxStyle =
  | 'crystal_prism'
  | 'electric_arc'
  | 'ember_pulse'
  | 'holo_scan'
  | 'arcane_glow'
  | 'toxic_surge'
  | 'solar_gleam'
  | 'rainbow_prism';

export interface GlooPanelSpec {
  readonly px: number;
  readonly pz: number;
  readonly ang: number;
  readonly cosP: number;
  readonly sinP: number;
  readonly width: number;
  readonly height: number;
  readonly depth: number;
  readonly halfW: number;
  readonly halfH: number;
  readonly halfD: number;
}

export const GLOO_WALL_ARC_RADIUS = 2.5;
export const GLOO_WALL_ARC_HALF_ANGLE = (65 * Math.PI) / 180; // 130° semi-circular wrap-around

function makeArcPanelSpec(
  degAngle: number,
  width: number,
  height: number,
  depth: number,
): GlooPanelSpec {
  const ang = (degAngle * Math.PI) / 180;
  const sinP = Math.sin(ang);
  const cosP = Math.cos(ang);
  return {
    px: GLOO_WALL_ARC_RADIUS * sinP,
    pz: GLOO_WALL_ARC_RADIUS * (cosP - 1),
    ang,
    cosP,
    sinP,
    width,
    height,
    depth,
    halfW: width * 0.5,
    halfH: height * 0.5,
    halfD: depth * 0.5 + 0.01,
  };
}

/**
 * Shared semi-circular curved 5-panel Energy Crystal Barrier hitbox layout.
 * Radius = 2.50m centered near the deploying player, spanning ±65° (~4.8m wide, ~1.5m deep curve),
 * with ~2.06m arched height proportional to the ~1.72m character.
 * Identical across EVERY crystal skin so gameplay protection, height, width, and collision
 * remain 100% consistent regardless of equipped cosmetic.
 */
export const GLOO_WALL_PANEL_SPECS: readonly GlooPanelSpec[] = [
  makeArcPanelSpec(0, 1.18, 2.06, 0.32),
  makeArcPanelSpec(-26, 1.18, 2.02, 0.32),
  makeArcPanelSpec(26, 1.18, 2.02, 0.32),
  makeArcPanelSpec(-52, 1.18, 1.92, 0.32),
  makeArcPanelSpec(52, 1.18, 1.92, 0.32),
];

export interface GlooWallSkinDefinition {
  readonly id: string;
  readonly shopId: string;
  readonly colorName: string;
  readonly name: string;
  readonly subtitle: string;
  readonly description: string;
  readonly rarity: GlooWallRarity;
  readonly price: number;
  readonly defaultOwned?: boolean;
  readonly featured?: boolean;
  readonly badge?: string;
  readonly silhouette: GlooWallSilhouetteStyle;
  readonly pattern: GlooWallTexturePattern;
  readonly fxStyle: GlooWallAmbientFxStyle;
  readonly fxLabel: string;
  readonly primaryHex: string;
  readonly secondaryHex: string;
  readonly accentHex: string;
  readonly emissiveHex: string;
  readonly trimHex: string;
  readonly shardHex: string;
  readonly frostRingHex: string;
  readonly roughness: number;
  readonly metalness: number;
  readonly opacity: number;
  readonly baseEmissiveIntensity: number;
  readonly imageUrl?: string;
}

/**
 * Complete 16-Color Energy Crystal Barrier Collection.
 * Preserves existing default starter ID ('gloo-arctic-classic' / 'shop-gloo-arctic-classic')
 * and all 12 core shop IDs, prices, and rarities while introducing the 4 additional crystal colors
 * (Dark Blue, Violet, Orange, Rainbow / Multicolor) with zero ice/snow/frost assets.
 */
export const GLOO_WALL_SKINS: readonly GlooWallSkinDefinition[] = [
  // 1. Cyan (Default Free Starter — preserves 'shop-gloo-arctic-classic')
  {
    id: DEFAULT_GLOO_SKIN_ID,
    shopId: 'shop-gloo-arctic-classic',
    colorName: 'Cyan',
    name: 'Cyan Crystal Barrier',
    subtitle: 'Cyan Energy Crystal',
    description:
      'High-clarity cyan quartz barrier sculpted with sharp diamond facets, dual chevron core sigil, and radiant plasma refractions.',
    rarity: 'common',
    price: 0,
    defaultOwned: true,
    silhouette: 'prism_diamond',
    pattern: 'cyan_refract',
    fxStyle: 'crystal_prism',
    fxLabel: 'Cyan Prism Aura',
    primaryHex: '#22d3ee',
    secondaryHex: '#0e7490',
    accentHex: '#67e8f9',
    emissiveHex: '#06b6d4',
    trimHex: '#cffafe',
    shardHex: '#67e8f9',
    frostRingHex: '#22d3ee',
    roughness: 0.14,
    metalness: 0.22,
    opacity: 0.86,
    baseEmissiveIntensity: 0.42,
  },
  // 2. Black Crystal
  {
    id: 'gloo-obsidian-bastion',
    shopId: 'shop-gloo-obsidian-bastion',
    colorName: 'Black Crystal',
    name: 'Black Crystal Bastion',
    subtitle: 'Black Energy Crystal',
    description:
      'Razor-edged smoky obsidian tourmaline monoliths laced with incandescent silver-amber internal hairline fractures.',
    rarity: 'common',
    price: 350,
    silhouette: 'monolith_spires',
    pattern: 'obsidian_fracture',
    fxStyle: 'solar_gleam',
    fxLabel: 'Obsidian Fracture',
    primaryHex: '#1e293b',
    secondaryHex: '#090d16',
    accentHex: '#cbd5e1',
    emissiveHex: '#64748b',
    trimHex: '#f8fafc',
    shardHex: '#94a3b8',
    frostRingHex: '#94a3b8',
    roughness: 0.16,
    metalness: 0.48,
    opacity: 0.92,
    baseEmissiveIntensity: 0.36,
  },
  // 3. Dark Blue
  {
    id: 'gloo-crystal-darkblue',
    shopId: 'shop-gloo-crystal-darkblue',
    colorName: 'Dark Blue',
    name: 'Dark Blue Crystal Barrier',
    subtitle: 'Dark Blue Energy Crystal',
    description:
      'Deep abyssal sapphire cathedral slabs cut into stepped crystalline pillars around a glowing royal star-prism core.',
    rarity: 'rare',
    price: 450,
    silhouette: 'cathedral_slabs',
    pattern: 'abyssal_facets',
    fxStyle: 'arcane_glow',
    fxLabel: 'Sapphire Resonance',
    primaryHex: '#1d4ed8',
    secondaryHex: '#0f172a',
    accentHex: '#60a5fa',
    emissiveHex: '#1e40af',
    trimHex: '#93c5fd',
    shardHex: '#3b82f6',
    frostRingHex: '#2563eb',
    roughness: 0.15,
    metalness: 0.32,
    opacity: 0.88,
    baseEmissiveIntensity: 0.44,
  },
  // 4. Emerald Green
  {
    id: 'gloo-emerald-aegis',
    shopId: 'shop-gloo-emerald-aegis',
    colorName: 'Emerald Green',
    name: 'Emerald Green Aegis',
    subtitle: 'Emerald Green Energy Crystal',
    description:
      'Faceted emerald crystal plates anchored by flanking mineral spire clusters and a luminous concentric reticle rune.',
    rarity: 'rare',
    price: 550,
    silhouette: 'reticle_plates',
    pattern: 'emerald_reticle',
    fxStyle: 'holo_scan',
    fxLabel: 'Emerald Rune Core',
    primaryHex: '#10b981',
    secondaryHex: '#064e3b',
    accentHex: '#6ee7b7',
    emissiveHex: '#059669',
    trimHex: '#a7f3d0',
    shardHex: '#34d399',
    frostRingHex: '#10b981',
    roughness: 0.14,
    metalness: 0.26,
    opacity: 0.85,
    baseEmissiveIntensity: 0.46,
  },
  // 5. Dark Red
  {
    id: 'gloo-crimson-magma',
    shopId: 'shop-gloo-crimson-magma',
    colorName: 'Dark Red',
    name: 'Crimson Dark Red Crystal',
    subtitle: 'Dark Red Energy Crystal',
    description:
      'Sharp obsidian-crimson oblique crystal blades converging toward an incandescent dark-ruby crown emblem.',
    rarity: 'rare',
    price: 650,
    featured: true,
    badge: 'HOT',
    silhouette: 'obsidian_blades',
    pattern: 'obsidian_scarlet',
    fxStyle: 'ember_pulse',
    fxLabel: 'Dark Ruby Pulse',
    primaryHex: '#991b1b',
    secondaryHex: '#2a080d',
    accentHex: '#f43f5e',
    emissiveHex: '#be123c',
    trimHex: '#fda4af',
    shardHex: '#e11d48',
    frostRingHex: '#be123c',
    roughness: 0.16,
    metalness: 0.34,
    opacity: 0.89,
    baseEmissiveIntensity: 0.48,
  },
  // 6. Electric Blue
  {
    id: 'gloo-cobalt-mecha',
    shopId: 'shop-gloo-cobalt-mecha',
    colorName: 'Electric Blue',
    name: 'Electric Blue Crystal',
    subtitle: 'Electric Blue Energy Crystal',
    description:
      'Overlapping jagged azure crystal formations surcharged with high-voltage lightning veins and a radiant diamond sigil.',
    rarity: 'rare',
    price: 700,
    silhouette: 'jagged_sigil',
    pattern: 'electric_veins',
    fxStyle: 'electric_arc',
    fxLabel: 'Volt Surge Arc',
    primaryHex: '#2563eb',
    secondaryHex: '#1e3a8a',
    accentHex: '#38bdf8',
    emissiveHex: '#0284c7',
    trimHex: '#bae6fd',
    shardHex: '#38bdf8',
    frostRingHex: '#0ea5e9',
    roughness: 0.13,
    metalness: 0.28,
    opacity: 0.85,
    baseEmissiveIntensity: 0.5,
  },
  // 7. Orange
  {
    id: 'gloo-crystal-orange',
    shopId: 'gloo-crystal-orange',
    colorName: 'Orange',
    name: 'Orange Solar Crystal',
    subtitle: 'Orange Energy Crystal',
    description:
      'Interlocking sunset-amber crystal shards and stepped orange buttresses radiating around a blazing sunburst core.',
    rarity: 'epic',
    price: 750,
    silhouette: 'sunburst_shards',
    pattern: 'solar_flare',
    fxStyle: 'ember_pulse',
    fxLabel: 'Solar Flare Core',
    primaryHex: '#f97316',
    secondaryHex: '#7c2d12',
    accentHex: '#fdba74',
    emissiveHex: '#ea580c',
    trimHex: '#fed7aa',
    shardHex: '#fb923c',
    frostRingHex: '#f97316',
    roughness: 0.15,
    metalness: 0.26,
    opacity: 0.86,
    baseEmissiveIntensity: 0.48,
  },
  // 8. Pink
  {
    id: 'gloo-sakura-prism',
    shopId: 'gloo-sakura-prism',
    colorName: 'Pink',
    name: 'Sakura Pink Crystal',
    subtitle: 'Pink Energy Crystal',
    description:
      'Translucent rose-quartz crystal cluster sculpted with faceted lotus petals and luminous cherry-blossom shimmer.',
    rarity: 'epic',
    price: 850,
    featured: true,
    badge: 'POPULAR',
    silhouette: 'lotus_prism',
    pattern: 'rose_lotus',
    fxStyle: 'crystal_prism',
    fxLabel: 'Rose Quartz Gleam',
    primaryHex: '#f472b6',
    secondaryHex: '#9d174d',
    accentHex: '#fbcfe8',
    emissiveHex: '#ec4899',
    trimHex: '#fdf2f8',
    shardHex: '#f9a8d4',
    frostRingHex: '#f472b6',
    roughness: 0.13,
    metalness: 0.2,
    opacity: 0.84,
    baseEmissiveIntensity: 0.45,
  },
  // 9. Green
  {
    id: 'gloo-venom-acid',
    shopId: 'gloo-venom-acid',
    colorName: 'Green',
    name: 'Venom Green Crystal',
    subtitle: 'Green Energy Crystal',
    description:
      'Serrated kinetic lime-green crystal spikes fueled by triple vertical plasma conduit bars and sharp chevron facets.',
    rarity: 'epic',
    price: 900,
    silhouette: 'serrated_conduit',
    pattern: 'acid_conduit',
    fxStyle: 'toxic_surge',
    fxLabel: 'Kinetic Green Surge',
    primaryHex: '#4ade80',
    secondaryHex: '#14532d',
    accentHex: '#a3e635',
    emissiveHex: '#22c55e',
    trimHex: '#dcfce7',
    shardHex: '#84cc16',
    frostRingHex: '#22c55e',
    roughness: 0.16,
    metalness: 0.25,
    opacity: 0.87,
    baseEmissiveIntensity: 0.48,
  },
  // 10. Violet
  {
    id: 'gloo-crystal-violet',
    shopId: 'gloo-crystal-violet',
    colorName: 'Violet',
    name: 'Arcane Violet Crystal',
    subtitle: 'Violet Energy Crystal',
    description:
      'Twin-spire arcane violet crystal formation crowned with a rotating astral rune halo and shimmering faceted spurs.',
    rarity: 'epic',
    price: 950,
    silhouette: 'twin_spire_halo',
    pattern: 'arcane_runes',
    fxStyle: 'arcane_glow',
    fxLabel: 'Arcane Violet Halo',
    primaryHex: '#8b5cf6',
    secondaryHex: '#3b0764',
    accentHex: '#ddd6fe',
    emissiveHex: '#7c3aed',
    trimHex: '#ede9fe',
    shardHex: '#c4b5fd',
    frostRingHex: '#8b5cf6',
    roughness: 0.14,
    metalness: 0.3,
    opacity: 0.85,
    baseEmissiveIntensity: 0.48,
  },
  // 11. Golden Yellow
  {
    id: 'gloo-solar-pharaoh',
    shopId: 'gloo-solar-pharaoh',
    colorName: 'Golden Yellow',
    name: 'Golden Yellow Crystal',
    subtitle: 'Golden Yellow Energy Crystal',
    description:
      'Luminous golden-amber crystal slabs etched with an energized hexagonal honeycomb lattice and central solar hexagon core.',
    rarity: 'epic',
    price: 1050,
    silhouette: 'hex_honeycomb',
    pattern: 'gold_hex',
    fxStyle: 'solar_gleam',
    fxLabel: 'Golden Hex Lattice',
    primaryHex: '#facc15',
    secondaryHex: '#854d0e',
    accentHex: '#fef08a',
    emissiveHex: '#eab308',
    trimHex: '#fef9c3',
    shardHex: '#fde047',
    frostRingHex: '#eab308',
    roughness: 0.14,
    metalness: 0.38,
    opacity: 0.86,
    baseEmissiveIntensity: 0.48,
  },
  // 12. Magenta
  {
    id: 'gloo-cyber-neon',
    shopId: 'gloo-cyber-neon',
    colorName: 'Magenta',
    name: 'Cyber Magenta Crystal',
    subtitle: 'Magenta Energy Crystal',
    description:
      'Laser-cut neon magenta crystal pylons wired with geometric circuit lattice veins and dual hard-light plasma nodes.',
    rarity: 'legendary',
    price: 1100,
    featured: true,
    badge: 'CYBER',
    silhouette: 'plasma_pylons',
    pattern: 'magenta_circuit',
    fxStyle: 'holo_scan',
    fxLabel: 'Magenta Lattice Matrix',
    primaryHex: '#d946ef',
    secondaryHex: '#4a044e',
    accentHex: '#f5d0fe',
    emissiveHex: '#c026d3',
    trimHex: '#fae8ff',
    shardHex: '#e879f9',
    frostRingHex: '#d946ef',
    roughness: 0.12,
    metalness: 0.32,
    opacity: 0.84,
    baseEmissiveIntensity: 0.52,
  },
  // 13. Purple
  {
    id: 'gloo-void-nebula',
    shopId: 'gloo-void-nebula',
    colorName: 'Purple',
    name: 'Void Purple Crystal',
    subtitle: 'Purple Energy Crystal',
    description:
      'Armored royal-amethyst crystal wings framing a hovering magenta-purple diamond core and crescent energy spires.',
    rarity: 'legendary',
    price: 1350,
    silhouette: 'winged_crest',
    pattern: 'amethyst_rift',
    fxStyle: 'arcane_glow',
    fxLabel: 'Amethyst Wing Crest',
    primaryHex: '#7e22ce',
    secondaryHex: '#1e0b36',
    accentHex: '#e879f9',
    emissiveHex: '#9333ea',
    trimHex: '#f3e8ff',
    shardHex: '#a855f7',
    frostRingHex: '#9333ea',
    roughness: 0.14,
    metalness: 0.34,
    opacity: 0.86,
    baseEmissiveIntensity: 0.5,
  },
  // 14. White Crystal (preserves 'shop-gloo-frost-dragon' ID cleanly with zero ice/frost)
  {
    id: 'gloo-frost-dragon',
    shopId: 'shop-gloo-frost-dragon',
    colorName: 'White Crystal',
    name: 'Radiant White Crystal',
    subtitle: 'White Energy Crystal',
    description:
      'Pure alabaster-quartz royal crystal barrier cut with pearlescent edge facets and a gleaming winged diamond crest.',
    rarity: 'legendary',
    price: 1500,
    featured: true,
    badge: 'LEGENDARY',
    silhouette: 'royal_quartz',
    pattern: 'alabaster_quartz',
    fxStyle: 'crystal_prism',
    fxLabel: 'Pearlescent Quartz',
    primaryHex: '#f8fafc',
    secondaryHex: '#94a3b8',
    accentHex: '#ffffff',
    emissiveHex: '#e2e8f0',
    trimHex: '#ffffff',
    shardHex: '#f1f5f9',
    frostRingHex: '#e2e8f0',
    roughness: 0.11,
    metalness: 0.24,
    opacity: 0.88,
    baseEmissiveIntensity: 0.44,
  },
  // 15. Red
  {
    id: 'gloo-infernal-sovereign',
    shopId: 'shop-gloo-infernal-sovereign',
    colorName: 'Red',
    name: 'Sovereign Red Crystal',
    subtitle: 'Red Energy Crystal',
    description:
      'Blazing scarlet-ruby crystal barrier crowned with triple-peak sovereign spires and radiant crimson wing fins.',
    rarity: 'mythic',
    price: 1750,
    featured: true,
    badge: 'MYTHIC',
    silhouette: 'crown_spires',
    pattern: 'ruby_crown',
    fxStyle: 'ember_pulse',
    fxLabel: 'Ruby Sovereign Pulse',
    primaryHex: '#ef4444',
    secondaryHex: '#450a0a',
    accentHex: '#fca5a5',
    emissiveHex: '#dc2626',
    trimHex: '#fecaca',
    shardHex: '#f87171',
    frostRingHex: '#ef4444',
    roughness: 0.14,
    metalness: 0.32,
    opacity: 0.87,
    baseEmissiveIntensity: 0.54,
  },
  // 16. Rainbow / Multicolor
  {
    id: 'gloo-crystal-rainbow',
    shopId: 'shop-gloo-crystal-rainbow',
    colorName: 'Rainbow / Multicolor',
    name: 'Rainbow Prismatic Crystal',
    subtitle: 'Rainbow / Multicolor Crystal',
    description:
      'Iridescent spectrum crystal formation wrapped in swirling helical energy ribbons, prismatic refraction core, and multicolor shard bursts.',
    rarity: 'mythic',
    price: 1950,
    featured: true,
    badge: 'PRISMATIC',
    silhouette: 'prismatic_ribbons',
    pattern: 'rainbow_prism',
    fxStyle: 'rainbow_prism',
    fxLabel: 'Prismatic Spectrum',
    primaryHex: '#38bdf8',
    secondaryHex: '#4c1d95',
    accentHex: '#f472b6',
    emissiveHex: '#a855f7',
    trimHex: '#fef08a',
    shardHex: '#38bdf8',
    frostRingHex: '#e879f9',
    roughness: 0.11,
    metalness: 0.3,
    opacity: 0.86,
    baseEmissiveIntensity: 0.56,
  },
];

/**
 * Legacy ID migration maps ensuring any player who previously purchased or equipped
 * any old `gloo-snow-01..20` / `shop-gloo-snow-01..20` automatically retains ownership
 * of the corresponding Energy Crystal Barrier and never sees an old snow/ice wall.
 */
export const LEGACY_GLOO_SKIN_ID_MAP: Readonly<Record<string, string>> = {
  'gloo-snow-01': 'gloo-solar-pharaoh', // Golden Yellow
  'gloo-snow-02': 'gloo-sakura-prism', // Pink
  'gloo-snow-03': 'gloo-sakura-prism', // Pink
  'gloo-snow-04': 'gloo-infernal-sovereign', // Red
  'gloo-snow-05': 'gloo-crystal-darkblue', // Dark Blue
  'gloo-snow-06': 'gloo-frost-dragon', // White Crystal
  'gloo-snow-07': 'gloo-frost-dragon', // White Crystal
  'gloo-snow-08': 'gloo-crimson-magma', // Dark Red
  'gloo-snow-09': 'gloo-cobalt-mecha', // Electric Blue
  'gloo-snow-10': 'gloo-cyber-neon', // Magenta
  'gloo-snow-11': 'gloo-arctic-classic', // Cyan
  'gloo-snow-12': 'gloo-frost-dragon', // White Crystal
  'gloo-snow-13': 'gloo-crystal-orange', // Orange
  'gloo-snow-14': 'gloo-solar-pharaoh', // Golden Yellow
  'gloo-snow-15': 'gloo-obsidian-bastion', // Black Crystal
  'gloo-snow-16': 'gloo-crystal-violet', // Violet
  'gloo-snow-17': 'gloo-crimson-magma', // Dark Red
  'gloo-snow-18': 'gloo-emerald-aegis', // Emerald Green
  'gloo-snow-19': 'gloo-void-nebula', // Purple
  'gloo-snow-20': 'gloo-crystal-rainbow', // Rainbow / Multicolor
};

const SKIN_BY_ID = new Map<string, GlooWallSkinDefinition>();
const SKIN_BY_SHOP_ID = new Map<string, GlooWallSkinDefinition>();
for (const skin of GLOO_WALL_SKINS) {
  SKIN_BY_ID.set(skin.id, skin);
  SKIN_BY_SHOP_ID.set(skin.shopId, skin);
}

export const LEGACY_GLOO_SHOP_ID_MAP: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(LEGACY_GLOO_SKIN_ID_MAP).flatMap(([oldSkinId, newSkinId]) => {
    const targetShopId = SKIN_BY_ID.get(newSkinId)?.shopId ?? newSkinId;
    return [
      [`shop-${oldSkinId}`, targetShopId],
      [oldSkinId, targetShopId],
    ];
  }),
);

export function normalizeLegacyGlooSkinId(id?: string | null): string {
  if (!id || typeof id !== 'string') return DEFAULT_GLOO_SKIN_ID;
  const trimmed = id.trim();
  if (SKIN_BY_ID.has(trimmed)) return trimmed;
  const mapped = LEGACY_GLOO_SKIN_ID_MAP[trimmed];
  if (mapped && SKIN_BY_ID.has(mapped)) return mapped;
  return DEFAULT_GLOO_SKIN_ID;
}

export function normalizeLegacyGlooShopId(shopId?: string | null): string | null {
  if (!shopId || typeof shopId !== 'string') return null;
  const trimmed = shopId.trim();
  if (SKIN_BY_SHOP_ID.has(trimmed)) return trimmed;
  const mapped = LEGACY_GLOO_SHOP_ID_MAP[trimmed];
  if (mapped && SKIN_BY_SHOP_ID.has(mapped)) return mapped;
  return null;
}

export function isValidGlooSkinId(id: unknown): id is string {
  return typeof id === 'string' && SKIN_BY_ID.has(id);
}

export function getGlooWallSkinById(id?: string | null): GlooWallSkinDefinition {
  const resolved = normalizeLegacyGlooSkinId(id);
  return SKIN_BY_ID.get(resolved) ?? SKIN_BY_ID.get(DEFAULT_GLOO_SKIN_ID)!;
}

export function getGlooWallSkinByShopId(shopId?: string | null): GlooWallSkinDefinition | null {
  if (!shopId) return null;
  const resolved = normalizeLegacyGlooShopId(shopId) ?? shopId;
  return SKIN_BY_SHOP_ID.get(resolved) ?? null;
}

interface CachedSkinTextures {
  diffuse: THREE.CanvasTexture;
  emissive: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
  loaded: boolean;
}

const skinTextureCache = new Map<string, CachedSkinTextures>();
let sharedCrackTexture: THREE.CanvasTexture | null = null;
let sharedEnergyRingTexture: THREE.CanvasTexture | null = null;

function createCanvas(size: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D | null;
} {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return { canvas, ctx: canvas.getContext('2d') };
}

function seededRand(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function paintFacetShards(
  ctx: CanvasRenderingContext2D,
  size: number,
  lightAlpha: number,
  darkAlpha: number,
  accentHex: string,
  count = 54,
): void {
  for (let i = 0; i < count; i++) {
    const cx = seededRand(i * 3 + 1) * size;
    const cy = seededRand(i * 3 + 2) * size;
    const w = 24 + seededRand(i * 5 + 1) * 54;
    const h = 30 + seededRand(i * 5 + 2) * 68;
    const a = seededRand(i * 7 + 3) * Math.PI * 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a);
    ctx.beginPath();
    ctx.moveTo(0, -h * 0.55);
    ctx.lineTo(w * 0.48, -h * 0.08);
    ctx.lineTo(w * 0.22, h * 0.52);
    ctx.lineTo(-w * 0.44, h * 0.24);
    ctx.closePath();
    if (i % 5 === 0) {
      ctx.fillStyle = accentHex;
      ctx.globalAlpha = lightAlpha * 0.65;
    } else if (i % 2 === 0) {
      ctx.fillStyle = `rgba(255,255,255,${lightAlpha})`;
      ctx.globalAlpha = 1;
    } else {
      ctx.fillStyle = `rgba(4,8,18,${darkAlpha})`;
      ctx.globalAlpha = 1;
    }
    ctx.fill();
    ctx.strokeStyle = `rgba(255,255,255,${lightAlpha * 0.7})`;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

function paintLightningVeins(
  ctx: CanvasRenderingContext2D,
  size: number,
  color: string,
  branches = 14,
  lineWidth = 2.6,
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = 10;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'miter';
  for (let i = 0; i < branches; i++) {
    let x = seededRand(i * 11 + 2) * size;
    let y = (i % 2 === 0 ? 0 : size * 0.15) + seededRand(i * 13) * size * 0.35;
    ctx.lineWidth = lineWidth * (0.6 + seededRand(i + 9) * 0.7);
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let s = 0; s < 7; s++) {
      x += (seededRand(i * 31 + s * 7) - 0.48) * 52;
      y += 22 + seededRand(i * 19 + s * 5) * 30;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function buildCrystalTextures(skin: GlooWallSkinDefinition): CachedSkinTextures {
  const size = 256;
  const diff = createCanvas(size);
  const emis = createCanvas(size);
  const rough = createCanvas(128);

  if (diff.ctx && emis.ctx) {
    const dCtx = diff.ctx;
    const eCtx = emis.ctx;

    // Diffuse crystal base gradient
    if (skin.pattern === 'rainbow_prism') {
      const prismGrad = dCtx.createLinearGradient(0, 0, size, size);
      prismGrad.addColorStop(0.0, '#38bdf8');
      prismGrad.addColorStop(0.22, '#818cf8');
      prismGrad.addColorStop(0.45, '#e879f9');
      prismGrad.addColorStop(0.66, '#fb7185');
      prismGrad.addColorStop(0.84, '#facc15');
      prismGrad.addColorStop(1.0, '#2dd4bf');
      dCtx.fillStyle = prismGrad;
      dCtx.fillRect(0, 0, size, size);

      const eGrad = eCtx.createLinearGradient(0, size, size, 0);
      eGrad.addColorStop(0.0, '#0ea5e9');
      eGrad.addColorStop(0.32, '#c026d3');
      eGrad.addColorStop(0.65, '#f59e0b');
      eGrad.addColorStop(1.0, '#10b981');
      eCtx.fillStyle = eGrad;
      eCtx.fillRect(0, 0, size, size);
    } else {
      const grad = dCtx.createLinearGradient(0, 0, size * 0.25, size);
      grad.addColorStop(0, skin.accentHex);
      grad.addColorStop(0.35, skin.primaryHex);
      grad.addColorStop(1, skin.secondaryHex);
      dCtx.fillStyle = grad;
      dCtx.fillRect(0, 0, size, size);

      const eGrad = eCtx.createRadialGradient(
        size * 0.5,
        size * 0.45,
        8,
        size * 0.5,
        size * 0.45,
        size * 0.72,
      );
      eGrad.addColorStop(0, skin.trimHex);
      eGrad.addColorStop(0.45, skin.emissiveHex);
      eGrad.addColorStop(1, '#030712');
      eCtx.fillStyle = eGrad;
      eCtx.fillRect(0, 0, size, size);
    }

    // Common sharp crystalline angular facets on diffuse
    paintFacetShards(dCtx, size, 0.26, 0.24, skin.accentHex, 60);

    // Pattern-specific internal energy details painted onto BOTH diffuse & emissive map
    switch (skin.pattern) {
      case 'electric_veins':
      case 'cyan_refract': {
        paintLightningVeins(dCtx, size, skin.trimHex, 16, 2.4);
        paintLightningVeins(eCtx, size, '#ffffff', 16, 3.0);
        break;
      }

      case 'abyssal_facets': {
        dCtx.strokeStyle = skin.trimHex;
        dCtx.lineWidth = 2;
        for (let x = 16; x < size; x += 36) {
          dCtx.strokeRect(x, 12, 22, size - 24);
          eCtx.strokeStyle = skin.accentHex;
          eCtx.lineWidth = 2.2;
          eCtx.strokeRect(x, 12, 22, size - 24);
        }
        paintLightningVeins(eCtx, size, skin.trimHex, 10, 2.0);
        break;
      }

      case 'gold_hex':
      case 'emerald_reticle': {
        const r = 20;
        const dx = r * 1.5;
        const dy = r * Math.sqrt(3);
        const drawHex = (ctx: CanvasRenderingContext2D, stroke: string, lw: number, alpha: number) => {
          ctx.save();
          ctx.strokeStyle = stroke;
          ctx.lineWidth = lw;
          ctx.globalAlpha = alpha;
          for (let row = -1; row < 12; row++) {
            for (let col = -1; col < 12; col++) {
              const cx = col * dx;
              const cy = row * dy + (col % 2 === 0 ? 0 : dy * 0.5);
              ctx.beginPath();
              for (let k = 0; k < 6; k++) {
                const a = (k / 6) * Math.PI * 2;
                const px = cx + Math.cos(a) * r;
                const py = cy + Math.sin(a) * r;
                if (k === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
              }
              ctx.closePath();
              ctx.stroke();
            }
          }
          ctx.restore();
        };
        drawHex(dCtx, skin.trimHex, 2.4, 0.72);
        drawHex(eCtx, skin.trimHex, 2.6, 0.92);
        if (skin.pattern === 'emerald_reticle') {
          for (const ctx of [dCtx, eCtx]) {
            ctx.strokeStyle = skin.trimHex;
            ctx.lineWidth = 3.2;
            ctx.beginPath();
            ctx.arc(128, 128, 52, 0, Math.PI * 2);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(128, 128, 28, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
        break;
      }

      case 'obsidian_scarlet':
      case 'obsidian_fracture':
      case 'ruby_crown': {
        paintFacetShards(dCtx, size, 0.14, 0.56, skin.secondaryHex, 36);
        paintLightningVeins(dCtx, size, skin.accentHex, 14, 2.8);
        paintLightningVeins(eCtx, size, skin.trimHex, 14, 3.2);
        break;
      }

      case 'amethyst_rift':
      case 'arcane_runes': {
        for (const ctx of [dCtx, eCtx]) {
          ctx.save();
          ctx.strokeStyle = skin.trimHex;
          ctx.lineWidth = 2.6;
          for (let i = 0; i < 6; i++) {
            const cx = ((i * 79 + 40) % 196) + 30;
            const cy = ((i * 113 + 30) % 196) + 30;
            ctx.beginPath();
            ctx.moveTo(cx, cy - 26);
            ctx.lineTo(cx + 18, cy);
            ctx.lineTo(cx, cy + 26);
            ctx.lineTo(cx - 18, cy);
            ctx.closePath();
            ctx.stroke();
          }
          ctx.restore();
        }
        paintLightningVeins(eCtx, size, skin.accentHex, 12, 2.4);
        break;
      }

      case 'magenta_circuit':
      case 'acid_conduit': {
        for (const ctx of [dCtx, eCtx]) {
          ctx.save();
          ctx.strokeStyle = skin.trimHex;
          ctx.lineWidth = 2.6;
          for (let i = 20; i < size; i += 44) {
            ctx.beginPath();
            ctx.moveTo(i, 0);
            ctx.lineTo(i, 92);
            ctx.lineTo(i + 18, 118);
            ctx.lineTo(i + 18, size);
            ctx.stroke();
          }
          ctx.restore();
        }
        break;
      }

      case 'solar_flare':
      case 'rose_lotus':
      case 'alabaster_quartz': {
        for (const ctx of [dCtx, eCtx]) {
          ctx.save();
          ctx.strokeStyle = skin.trimHex;
          ctx.lineWidth = 2.0;
          ctx.globalAlpha = 0.72;
          for (let r = 0; r < 14; r++) {
            const a = (r / 14) * Math.PI * 2;
            ctx.beginPath();
            ctx.moveTo(128 + Math.cos(a) * 14, 128 + Math.sin(a) * 14);
            ctx.lineTo(128 + Math.cos(a) * 118, 128 + Math.sin(a) * 118);
            ctx.stroke();
          }
          ctx.restore();
        }
        paintLightningVeins(eCtx, size, '#ffffff', 10, 2.0);
        break;
      }

      case 'rainbow_prism': {
        paintFacetShards(eCtx, size, 0.32, 0.1, '#ffffff', 42);
        paintLightningVeins(dCtx, size, '#ffffff', 14, 2.4);
        paintLightningVeins(eCtx, size, '#ffffff', 14, 2.8);
        break;
      }
    }
  }

  if (rough.ctx) {
    const rCtx = rough.ctx;
    const base = Math.round(Math.max(18, Math.min(180, skin.roughness * 255)));
    rCtx.fillStyle = `rgb(${base},${base},${base})`;
    rCtx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 64; i++) {
      const delta = ((i * 29) % 72) - 36;
      const v = Math.max(12, Math.min(200, base + delta));
      rCtx.fillStyle = `rgb(${v},${v},${v})`;
      rCtx.beginPath();
      const x = (i * 41) % 128;
      const y = (i * 59) % 128;
      rCtx.moveTo(x, y);
      rCtx.lineTo(x + 20, y + 6);
      rCtx.lineTo(x + 8, y + 26);
      rCtx.closePath();
      rCtx.fill();
    }
  }

  const diffuse = new THREE.CanvasTexture(diff.canvas);
  diffuse.colorSpace = THREE.SRGBColorSpace;
  diffuse.wrapS = THREE.RepeatWrapping;
  diffuse.wrapT = THREE.RepeatWrapping;

  const emissive = new THREE.CanvasTexture(emis.canvas);
  emissive.colorSpace = THREE.SRGBColorSpace;
  emissive.wrapS = THREE.RepeatWrapping;
  emissive.wrapT = THREE.RepeatWrapping;

  const roughness = new THREE.CanvasTexture(rough.canvas);
  roughness.wrapS = THREE.RepeatWrapping;
  roughness.wrapT = THREE.RepeatWrapping;

  return {
    diffuse,
    emissive,
    roughness,
    loaded: true,
  };
}

export function getGlooSkinTextures(skin: GlooWallSkinDefinition): CachedSkinTextures {
  const existing = skinTextureCache.get(skin.id);
  if (existing) return existing;
  const created = buildCrystalTextures(skin);
  skinTextureCache.set(skin.id, created);
  return created;
}

export function isGlooSkinTextureReady(_skin: GlooWallSkinDefinition): boolean {
  return true;
}

export function ensureGlooSkinTextureLoaded(_skin: GlooWallSkinDefinition): Promise<void> {
  return Promise.resolve();
}

export function getSharedGlooCrackTexture(): THREE.CanvasTexture {
  if (sharedCrackTexture) return sharedCrackTexture;
  const { canvas, ctx } = createCanvas(256);
  if (ctx) {
    ctx.clearRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.96)';
    ctx.lineWidth = 2.8;
    const centers = [
      [70, 86],
      [180, 128],
      [124, 186],
    ];
    for (const [cx, cy] of centers) {
      for (let b = 0; b < 8; b++) {
        const ang = (b / 8) * Math.PI * 2 + 0.25;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        let px = cx;
        let py = cy;
        for (let step = 1; step <= 4; step++) {
          const len = 11 + ((b * 9 + step * 13) % 14);
          const jitter = (step % 2 === 0 ? 1 : -1) * 0.34;
          px += Math.cos(ang + jitter) * len;
          py += Math.sin(ang + jitter) * len;
          ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
    }
  }
  sharedCrackTexture = new THREE.CanvasTexture(canvas);
  return sharedCrackTexture;
}

export function getSharedGlooFrostRingTexture(): THREE.CanvasTexture {
  if (sharedEnergyRingTexture) return sharedEnergyRingTexture;
  const { canvas, ctx } = createCanvas(128);
  if (ctx) {
    const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
    g.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
    g.addColorStop(0.45, 'rgba(255, 255, 255, 0.42)');
    g.addColorStop(0.78, 'rgba(255, 255, 255, 0.16)');
    g.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);

    // Crisp geometric crystal ground halo ring
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const rx = 64 + Math.cos(a) * 52;
      const ry = 64 + Math.sin(a) * 52;
      if (i === 0) ctx.moveTo(rx, ry);
      else ctx.lineTo(rx, ry);
    }
    ctx.closePath();
    ctx.stroke();
  }
  sharedEnergyRingTexture = new THREE.CanvasTexture(canvas);
  return sharedEnergyRingTexture;
}

function arcPointAt(
  theta: number,
  radiusOffset = 0,
): { x: number; z: number } {
  const r = GLOO_WALL_ARC_RADIUS + radiusOffset;
  return {
    x: r * Math.sin(theta),
    z: r * Math.cos(theta) - GLOO_WALL_ARC_RADIUS,
  };
}

function getTopProfileHeight(silhouette: GlooWallSilhouetteStyle, theta: number): number {
  const u = theta / GLOO_WALL_ARC_HALF_ANGLE; // -1 .. +1
  const absU = Math.abs(u);
  const baseArch = 2.04 - 0.18 * absU * absU;
  switch (silhouette) {
    case 'jagged_sigil':
      return baseArch + 0.18 * Math.exp(-absU * absU * 14) + Math.abs(Math.sin(u * Math.PI * 3.5)) * 0.12;
    case 'cathedral_slabs':
      return absU < 0.24 ? 2.16 : absU < 0.62 ? 1.98 : 1.84;
    case 'prism_diamond':
      return baseArch + 0.16 * Math.max(0, 1 - absU * 2.2) + 0.08 * Math.cos(u * Math.PI * 3);
    case 'winged_crest':
      return 1.86 + 0.26 * Math.pow(absU, 1.3) + 0.22 * Math.exp(-absU * absU * 18);
    case 'twin_spire_halo':
      return 1.84 + 0.34 * Math.exp(-Math.pow(absU - 0.34, 2) * 26);
    case 'plasma_pylons':
      return 1.9 + (absU > 0.72 || absU < 0.18 ? 0.22 : 0.02);
    case 'crown_spires':
      return 1.92 + 0.28 * Math.exp(-absU * absU * 18) + 0.16 * Math.exp(-Math.pow(absU - 0.56, 2) * 28);
    case 'obsidian_blades':
      return 1.9 + 0.26 * Math.pow(absU, 0.9) - 0.08 * Math.sin(absU * Math.PI * 2);
    case 'sunburst_shards':
      return baseArch + Math.abs(Math.cos(u * Math.PI * 4)) * 0.14;
    case 'hex_honeycomb':
      return 2.02 - 0.1 * absU * absU + (absU > 0.78 ? 0.14 : 0);
    case 'serrated_conduit':
      return baseArch + ((Math.round((u + 1) * 6) % 2 === 0 ? 0.14 : -0.05));
    case 'reticle_plates':
      return 1.98 - 0.08 * Math.cos(absU * Math.PI) + (absU > 0.76 ? 0.12 : 0);
    case 'royal_quartz':
      return 1.94 + 0.28 * Math.exp(-absU * absU * 12) + 0.12 * Math.pow(absU, 2.2);
    case 'monolith_spires':
      return 1.92 + (absU > 0.74 ? 0.26 : absU < 0.22 ? 0.18 : 0);
    case 'lotus_prism':
      return 1.88 + 0.24 * Math.cos(absU * Math.PI * 0.5) + 0.1 * Math.cos(u * Math.PI * 3);
    case 'prismatic_ribbons':
      return baseArch + 0.14 * Math.cos(u * Math.PI * 2.5) + 0.12 * Math.exp(-absU * absU * 16);
  }
}

/**
 * Builds a faceted multi-row crystal curved wall BufferGeometry with crisp angular
 * gemstone planes (via vertex facet jitter + non-indexed triangles for flat crystal shading).
 * Strictly grounded at y = 0.
 */
function buildFacetedCrystalArcGeometry(
  silhouette: GlooWallSilhouetteStyle,
  thickness: number,
  heightScale = 1,
  facetRelief = 0.045,
): THREE.BufferGeometry {
  const segU = 18;
  const segV = 4;
  const halfAngle = GLOO_WALL_ARC_HALF_ANGLE;
  const halfThick = thickness * 0.5;

  const gridOut: THREE.Vector3[][] = [];
  const gridIn: THREE.Vector3[][] = [];
  const gridUv: THREE.Vector2[][] = [];

  for (let iv = 0; iv <= segV; iv++) {
    const vFrac = iv / segV;
    gridOut.push([]);
    gridIn.push([]);
    gridUv.push([]);
    for (let iu = 0; iu <= segU; iu++) {
      const uFrac = iu / segU;
      const theta = -halfAngle + uFrac * halfAngle * 2;
      const topY = getTopProfileHeight(silhouette, theta) * heightScale;
      const y = vFrac * topY;

      // Subtle crystal bevel & jagged facet relief on interior vertices (keep floor y=0 flush!)
      let reliefOut = 0;
      let reliefIn = 0;
      if (iv > 0 && iv < segV && iu > 0 && iu < segU) {
        const h1 = seededRand(iu * 17 + iv * 31 + silhouette.length) - 0.5;
        const h2 = seededRand(iu * 29 + iv * 13 + silhouette.length * 3) - 0.5;
        reliefOut = h1 * facetRelief;
        reliefIn = h2 * facetRelief;
      } else if (iv === segV) {
        // Taper top ridge slightly like cut crystal blades
        reliefOut = -thickness * 0.16;
        reliefIn = thickness * 0.16;
      }

      const pOut = arcPointAt(theta, halfThick + reliefOut);
      const pIn = arcPointAt(theta, -halfThick + reliefIn);

      gridOut[iv].push(new THREE.Vector3(pOut.x, y, pOut.z));
      gridIn[iv].push(new THREE.Vector3(pIn.x, y, pIn.z));
      gridUv[iv].push(new THREE.Vector2(uFrac * 2.5, vFrac));
    }
  }

  const positions: number[] = [];
  const uvs: number[] = [];
  const pushTri = (
    a: THREE.Vector3,
    b: THREE.Vector3,
    c: THREE.Vector3,
    uva: THREE.Vector2,
    uvb: THREE.Vector2,
    uvc: THREE.Vector2,
  ) => {
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    uvs.push(uva.x, uva.y, uvb.x, uvb.y, uvc.x, uvc.y);
  };

  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      // Front (+Z outward) crystal facets
      pushTri(
        gridOut[iv][iu],
        gridOut[iv][iu + 1],
        gridOut[iv + 1][iu + 1],
        gridUv[iv][iu],
        gridUv[iv][iu + 1],
        gridUv[iv + 1][iu + 1],
      );
      pushTri(
        gridOut[iv][iu],
        gridOut[iv + 1][iu + 1],
        gridOut[iv + 1][iu],
        gridUv[iv][iu],
        gridUv[iv + 1][iu + 1],
        gridUv[iv + 1][iu],
      );

      // Back (-Z player-facing) crystal facets
      pushTri(
        gridIn[iv][iu + 1],
        gridIn[iv][iu],
        gridIn[iv + 1][iu],
        gridUv[iv][iu + 1],
        gridUv[iv][iu],
        gridUv[iv + 1][iu],
      );
      pushTri(
        gridIn[iv][iu + 1],
        gridIn[iv + 1][iu],
        gridIn[iv + 1][iu + 1],
        gridUv[iv][iu + 1],
        gridUv[iv + 1][iu],
        gridUv[iv + 1][iu + 1],
      );
    }
  }

  // Top ridge bevel facets
  for (let iu = 0; iu < segU; iu++) {
    pushTri(
      gridOut[segV][iu],
      gridOut[segV][iu + 1],
      gridIn[segV][iu + 1],
      gridUv[segV][iu],
      gridUv[segV][iu + 1],
      gridUv[segV][iu + 1],
    );
    pushTri(
      gridOut[segV][iu],
      gridIn[segV][iu + 1],
      gridIn[segV][iu],
      gridUv[segV][iu],
      gridUv[segV][iu + 1],
      gridUv[segV][iu],
    );
  }

  // Left & right angular crystal end caps
  for (let iv = 0; iv < segV; iv++) {
    pushTri(
      gridIn[iv][0],
      gridOut[iv][0],
      gridOut[iv + 1][0],
      gridUv[iv][0],
      gridUv[iv][0],
      gridUv[iv + 1][0],
    );
    pushTri(
      gridIn[iv][0],
      gridOut[iv + 1][0],
      gridIn[iv + 1][0],
      gridUv[iv][0],
      gridUv[iv + 1][0],
      gridUv[iv + 1][0],
    );

    pushTri(
      gridOut[iv][segU],
      gridIn[iv][segU],
      gridIn[iv + 1][segU],
      gridUv[iv][segU],
      gridUv[iv][segU],
      gridUv[iv + 1][segU],
    );
    pushTri(
      gridOut[iv][segU],
      gridIn[iv + 1][segU],
      gridOut[iv + 1][segU],
      gridUv[iv][segU],
      gridUv[iv + 1][segU],
      gridUv[iv + 1][segU],
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function buildCurvedHelicalRibbonGeo(
  yStart: number,
  yEnd: number,
  turns: number,
  phase: number,
  tubeRadius: number,
): THREE.TubeGeometry {
  const pts: THREE.Vector3[] = [];
  const count = 42;
  const halfAngle = GLOO_WALL_ARC_HALF_ANGLE * 1.04;
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const theta = -halfAngle + t * halfAngle * 2;
    const radialOffset = 0.25 * Math.sin(t * Math.PI * turns + phase);
    const p = arcPointAt(theta, radialOffset);
    const y = THREE.MathUtils.lerp(yStart, yEnd, t) + 0.16 * Math.cos(t * Math.PI * turns + phase);
    pts.push(new THREE.Vector3(p.x, Math.max(0.12, y), p.z));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, 44, tubeRadius, 6, false);
}

interface CachedSilhouetteGeometries {
  outerShell: THREE.BufferGeometry;
  innerCore: THREE.BufferGeometry;
  crackShell: THREE.BufferGeometry;
}

interface SharedCrystalPrimitives {
  shard4: THREE.ConeGeometry;
  shard5: THREE.ConeGeometry;
  shard6: THREE.ConeGeometry;
  hexPillar: THREE.CylinderGeometry;
  diamondOcta: THREE.OctahedronGeometry;
  hexCoreRing: THREE.TorusGeometry;
  hexCoreDisk: THREE.CylinderGeometry;
  reticleOuter: THREE.TorusGeometry;
  reticleInner: THREE.TorusGeometry;
  reticleTick: THREE.BoxGeometry;
  crownSpike: THREE.ConeGeometry;
  wingBlade: THREE.BoxGeometry;
  conduitBar: THREE.BoxGeometry;
  sunRay: THREE.ConeGeometry;
  haloRing: THREE.TorusGeometry;
  ribbonUpper: THREE.TubeGeometry;
  ribbonLower: THREE.TubeGeometry;
  energyRingPlane: THREE.PlaneGeometry;
}

const silhouetteGeoCache = new Map<GlooWallSilhouetteStyle, CachedSilhouetteGeometries>();
let sharedPrimitives: SharedCrystalPrimitives | null = null;

function getSilhouetteGeometries(silhouette: GlooWallSilhouetteStyle): CachedSilhouetteGeometries {
  const existing = silhouetteGeoCache.get(silhouette);
  if (existing) return existing;
  const built: CachedSilhouetteGeometries = {
    outerShell: buildFacetedCrystalArcGeometry(silhouette, 0.34, 1.0, 0.055),
    innerCore: buildFacetedCrystalArcGeometry(silhouette, 0.19, 0.96, 0.02),
    crackShell: buildFacetedCrystalArcGeometry(silhouette, 0.365, 1.005, 0.015),
  };
  silhouetteGeoCache.set(silhouette, built);
  return built;
}

function getSharedCrystalPrimitives(): SharedCrystalPrimitives {
  if (sharedPrimitives) return sharedPrimitives;
  sharedPrimitives = {
    shard4: new THREE.ConeGeometry(0.16, 0.62, 4),
    shard5: new THREE.ConeGeometry(0.19, 0.78, 5),
    shard6: new THREE.ConeGeometry(0.15, 0.54, 6),
    hexPillar: new THREE.CylinderGeometry(0.08, 0.15, 0.92, 6),
    diamondOcta: new THREE.OctahedronGeometry(0.28, 0),
    hexCoreRing: new THREE.TorusGeometry(0.32, 0.045, 6, 6),
    hexCoreDisk: new THREE.CylinderGeometry(0.22, 0.22, 0.08, 6),
    reticleOuter: new THREE.TorusGeometry(0.38, 0.038, 8, 28),
    reticleInner: new THREE.TorusGeometry(0.22, 0.03, 8, 24),
    reticleTick: new THREE.BoxGeometry(0.14, 0.045, 0.06),
    crownSpike: new THREE.ConeGeometry(0.1, 0.38, 4),
    wingBlade: new THREE.BoxGeometry(0.68, 0.16, 0.1),
    conduitBar: new THREE.BoxGeometry(0.1, 1.15, 0.08),
    sunRay: new THREE.ConeGeometry(0.06, 0.26, 4),
    haloRing: new THREE.TorusGeometry(0.28, 0.028, 8, 24),
    ribbonUpper: buildCurvedHelicalRibbonGeo(0.35, 1.85, 2.2, 0, 0.042),
    ribbonLower: buildCurvedHelicalRibbonGeo(1.75, 0.42, 2.2, Math.PI, 0.036),
    energyRingPlane: new THREE.PlaneGeometry(5.9, 3.2),
  };
  return sharedPrimitives;
}

export interface GlooWallVisualRig {
  root: THREE.Group;
  wallRoot: THREE.Group;
  frostRing: THREE.Mesh;
  frostRingMat: THREE.MeshBasicMaterial;
  mainMat: THREE.MeshPhysicalMaterial;
  coreMat: THREE.MeshStandardMaterial;
  accentMat: THREE.MeshStandardMaterial;
  rimMat: THREE.MeshBasicMaterial;
  ribbonMat: THREE.MeshBasicMaterial | null;
  crackMat: THREE.MeshBasicMaterial | null;
  animatedDecor: THREE.Object3D[];
  dispose: () => void;
}

export interface BuildGlooWallRigOptions {
  includeCracks?: boolean;
  includeFrostRing?: boolean;
  forShopPreview?: boolean;
}

function addBaseCrystalClusters(
  wallRoot: THREE.Group,
  geos: SharedCrystalPrimitives,
  matOuter: THREE.Material,
  matGlow: THREE.Material,
  skin: GlooWallSkinDefinition,
): void {
  // Grounded irregular corner & base crystal clusters like natural mineral outcrops (y >= 0)
  const clusterSpecs: Array<[number, number, number, number, number, number, boolean]> = [
    [-58, 0.12, 1.25, 0.22, -0.34, 0.14, true],
    [-51, 0.14, 0.96, 0.18, -0.24, -0.08, false],
    [-40, 0.15, 0.78, 0.12, -0.18, 0.1, true],
    [-16, 0.14, 0.56, 0.1, -0.12, 0.08, false],
    [16, 0.14, 0.56, 0.1, 0.12, 0.08, false],
    [40, 0.15, 0.78, 0.12, 0.18, 0.1, true],
    [51, 0.14, 0.96, 0.18, 0.24, -0.08, false],
    [58, 0.12, 1.25, 0.22, 0.34, 0.14, true],
  ];

  for (let i = 0; i < clusterSpecs.length; i++) {
    const [deg, rOff, sc, rx, rz, _unused, useHex] = clusterSpecs[i];
    const theta = (deg * Math.PI) / 180;
    const p = arcPointAt(theta, rOff);
    const geo =
      i % 3 === 0 ? geos.shard5 : useHex ? geos.shard6 : geos.shard4;
    const mesh = new THREE.Mesh(
      geo,
      skin.silhouette === 'monolith_spires' && i % 2 === 0 ? matOuter : i % 2 === 0 ? matOuter : matGlow,
    );
    const height = (i % 3 === 0 ? 0.78 : useHex ? 0.54 : 0.62) * sc;
    mesh.scale.set(sc * 0.92, sc, sc * 0.92);
    mesh.position.set(p.x, height * 0.42, p.z);
    mesh.rotation.set(rx, theta, rz);
    wallRoot.add(mesh);
  }
}

function addTopCrystalCrown(
  wallRoot: THREE.Group,
  geos: SharedCrystalPrimitives,
  outerMat: THREE.Material,
  glowMat: THREE.Material,
  silhouette: GlooWallSilhouetteStyle,
  animatedDecor: THREE.Object3D[],
): void {
  const spireLayouts: Partial<Record<GlooWallSilhouetteStyle, Array<[number, number, number, boolean]>>> = {
    jagged_sigil: [
      [0, 1.15, 0, true],
      [-22, 0.92, 0.18, false],
      [22, 0.92, -0.18, false],
      [-46, 0.85, 0.28, true],
      [46, 0.85, -0.28, true],
    ],
    prism_diamond: [
      [0, 1.05, 0, true],
      [-28, 0.75, 0.15, false],
      [28, 0.75, -0.15, false],
    ],
    obsidian_blades: [
      [-52, 1.18, 0.32, true],
      [-32, 0.95, 0.22, false],
      [32, 0.95, -0.22, false],
      [52, 1.18, -0.32, true],
      [0, 0.78, 0, true],
    ],
    crown_spires: [
      [0, 1.24, 0, true],
      [-16, 0.88, 0.14, true],
      [16, 0.88, -0.14, true],
      [-48, 0.96, 0.28, false],
      [48, 0.96, -0.28, false],
    ],
    twin_spire_halo: [
      [-24, 1.26, 0.08, true],
      [24, 1.26, -0.08, true],
      [-52, 0.84, 0.24, false],
      [52, 0.84, -0.24, false],
    ],
    sunburst_shards: [
      [0, 1.02, 0, true],
      [-18, 0.86, 0.12, false],
      [18, 0.86, -0.12, false],
      [-38, 0.92, 0.22, true],
      [38, 0.92, -0.22, true],
    ],
    serrated_conduit: [
      [-48, 0.95, 0.2, true],
      [-24, 0.95, 0.14, true],
      [0, 1.1, 0, true],
      [24, 0.95, -0.14, true],
      [48, 0.95, -0.2, true],
    ],
    lotus_prism: [
      [0, 1.04, 0, true],
      [-18, 0.88, 0.24, false],
      [18, 0.88, -0.24, false],
      [-42, 0.78, 0.36, false],
      [42, 0.78, -0.36, false],
    ],
    royal_quartz: [
      [0, 1.18, 0, true],
      [-26, 0.94, 0.2, false],
      [26, 0.94, -0.2, false],
      [-54, 1.04, 0.34, true],
      [54, 1.04, -0.34, true],
    ],
    prismatic_ribbons: [
      [0, 1.06, 0, true],
      [-24, 0.84, 0.18, false],
      [24, 0.84, -0.18, false],
      [-48, 0.9, 0.28, true],
      [48, 0.9, -0.28, true],
    ],
  };

  const list = spireLayouts[silhouette];
  if (list) {
    for (let i = 0; i < list.length; i++) {
      const [deg, sc, rz, isCore] = list[i];
      const theta = (deg * Math.PI) / 180;
      const p = arcPointAt(theta);
      const topY = getTopProfileHeight(silhouette, theta);
      const geo = isCore ? geos.shard5 : geos.shard4;
      const spire = new THREE.Mesh(geo, i % 2 === 0 ? outerMat : glowMat);
      spire.scale.set(sc * 0.74, sc * 0.68, sc * 0.74);
      spire.position.set(p.x, topY + 0.08, p.z);
      spire.rotation.set(0.06, theta, rz);
      wallRoot.add(spire);
    }
  }

  // Stepped/pillar silhouettes
  if (silhouette === 'cathedral_slabs' || silhouette === 'monolith_spires' || silhouette === 'plasma_pylons') {
    for (const deg of [-56, -24, 24, 56]) {
      const theta = (deg * Math.PI) / 180;
      const p = arcPointAt(theta);
      const pillar = new THREE.Mesh(
        geos.hexPillar,
        silhouette === 'plasma_pylons' ? glowMat : outerMat,
      );
      pillar.scale.set(0.95, 2.05, 0.95);
      pillar.position.set(p.x, 0.96, p.z);
      pillar.rotation.y = theta;
      wallRoot.add(pillar);
    }
  }

  if (silhouette === 'twin_spire_halo') {
    const halo = new THREE.Mesh(geos.haloRing, glowMat);
    halo.position.set(0, 2.28, 0.02);
    halo.rotation.x = Math.PI / 2.2;
    wallRoot.add(halo);
    animatedDecor.push(halo);
  }
}

function addCentralEmblem(
  wallRoot: THREE.Group,
  geos: SharedCrystalPrimitives,
  rimMat: THREE.Material,
  coreMat: THREE.Material,
  silhouette: GlooWallSilhouetteStyle,
  animatedDecor: THREE.Object3D[],
): void {
  const emblemGroup = new THREE.Group();
  // Centered slightly proud on convex outer crystal surface + extends gently on both sides
  emblemGroup.position.set(0, 1.1, 0.02);

  const addFrontAndBack = (
    buildFn: (zOffset: number, facing: number) => THREE.Object3D,
  ) => {
    emblemGroup.add(buildFn(0.18, 1));
    emblemGroup.add(buildFn(-0.18, -1));
  };

  switch (silhouette) {
    case 'jagged_sigil':
    case 'prism_diamond':
    case 'prismatic_ribbons': {
      // Glowing double diamond energy sigil (ref top-left & bottom-right)
      addFrontAndBack((z) => {
        const g = new THREE.Group();
        g.position.z = z;
        const outerDia = new THREE.Mesh(geos.diamondOcta, rimMat);
        outerDia.scale.set(0.88, 1.38, 0.24);
        const innerDia = new THREE.Mesh(geos.diamondOcta, coreMat);
        innerDia.scale.set(0.46, 0.78, 0.34);
        const topLance = new THREE.Mesh(geos.crownSpike, rimMat);
        topLance.scale.set(0.42, 0.85, 0.42);
        topLance.position.y = 0.46;
        const botLance = new THREE.Mesh(geos.crownSpike, rimMat);
        botLance.scale.set(0.42, 0.85, 0.42);
        botLance.position.y = -0.46;
        botLance.rotation.z = Math.PI;
        g.add(outerDia, innerDia, topLance, botLance);
        return g;
      });
      animatedDecor.push(emblemGroup);
      break;
    }

    case 'winged_crest':
    case 'royal_quartz': {
      // Armored amethyst/quartz winged crest + hovering diamond core (ref top-middle)
      addFrontAndBack((z) => {
        const g = new THREE.Group();
        g.position.z = z;
        const gem = new THREE.Mesh(geos.diamondOcta, rimMat);
        gem.scale.set(0.85, 1.25, 0.3);
        g.add(gem);
        for (const sign of [-1, 1]) {
          const wing = new THREE.Mesh(geos.wingBlade, coreMat);
          wing.position.set(sign * 0.42, 0.14, 0);
          wing.rotation.z = sign * 0.34;
          g.add(wing);
        }
        return g;
      });
      animatedDecor.push(emblemGroup);
      break;
    }

    case 'hex_honeycomb': {
      // Glowing golden hexagonal core (ref top-right)
      addFrontAndBack((z) => {
        const g = new THREE.Group();
        g.position.z = z;
        const hexRing = new THREE.Mesh(geos.hexCoreRing, rimMat);
        hexRing.rotation.z = Math.PI / 6;
        const hexDisk = new THREE.Mesh(geos.hexCoreDisk, coreMat);
        hexDisk.rotation.x = Math.PI / 2;
        g.add(hexRing, hexDisk);
        return g;
      });
      animatedDecor.push(emblemGroup);
      break;
    }

    case 'obsidian_blades':
    case 'crown_spires': {
      // Triple-spike blazing ruby crown glyph (ref bottom-left)
      addFrontAndBack((z) => {
        const g = new THREE.Group();
        g.position.z = z;
        const midSpike = new THREE.Mesh(geos.crownSpike, rimMat);
        midSpike.scale.set(0.85, 1.25, 0.55);
        midSpike.position.y = 0.12;
        g.add(midSpike);
        for (const sign of [-1, 1]) {
          const side = new THREE.Mesh(geos.crownSpike, rimMat);
          side.scale.set(0.66, 0.92, 0.48);
          side.position.set(sign * 0.2, 0.04, 0);
          side.rotation.z = -sign * 0.38;
          g.add(side);
        }
        const baseGem = new THREE.Mesh(geos.diamondOcta, coreMat);
        baseGem.scale.set(0.48, 0.48, 0.22);
        baseGem.position.y = -0.18;
        g.add(baseGem);
        return g;
      });
      animatedDecor.push(emblemGroup);
      break;
    }

    case 'reticle_plates': {
      // Glowing concentric circular rune reticle (ref bottom-middle)
      addFrontAndBack((z) => {
        const g = new THREE.Group();
        g.position.z = z;
        const outer = new THREE.Mesh(geos.reticleOuter, rimMat);
        const inner = new THREE.Mesh(geos.reticleInner, coreMat);
        g.add(outer, inner);
        for (let k = 0; k < 4; k++) {
          const tick = new THREE.Mesh(geos.reticleTick, rimMat);
          const a = (k / 4) * Math.PI * 2;
          tick.position.set(Math.cos(a) * 0.39, Math.sin(a) * 0.39, 0);
          tick.rotation.z = a;
          g.add(tick);
        }
        return g;
      });
      animatedDecor.push(emblemGroup);
      break;
    }

    case 'sunburst_shards':
    case 'lotus_prism': {
      // Radial crystal sunburst / lotus star
      addFrontAndBack((z) => {
        const g = new THREE.Group();
        g.position.z = z;
        const core = new THREE.Mesh(geos.diamondOcta, rimMat);
        core.scale.set(0.75, 0.75, 0.28);
        g.add(core);
        const rayCount = silhouette === 'sunburst_shards' ? 8 : 6;
        for (let k = 0; k < rayCount; k++) {
          const ray = new THREE.Mesh(geos.sunRay, coreMat);
          const a = (k / rayCount) * Math.PI * 2;
          ray.position.set(Math.cos(a) * 0.3, Math.sin(a) * 0.3, 0);
          ray.rotation.z = a - Math.PI / 2;
          g.add(ray);
        }
        return g;
      });
      animatedDecor.push(emblemGroup);
      break;
    }

    case 'serrated_conduit':
    case 'plasma_pylons': {
      // Triple vertical power conduit bars
      addFrontAndBack((z) => {
        const g = new THREE.Group();
        g.position.z = z;
        for (const offset of [-0.22, 0, 0.22]) {
          const bar = new THREE.Mesh(geos.conduitBar, offset === 0 ? rimMat : coreMat);
          bar.scale.y = offset === 0 ? 1.15 : 0.78;
          bar.position.x = offset;
          g.add(bar);
        }
        return g;
      });
      animatedDecor.push(emblemGroup);
      break;
    }

    case 'cathedral_slabs':
    case 'monolith_spires':
    case 'twin_spire_halo': {
      // Tall 4-point star prism crest
      addFrontAndBack((z) => {
        const g = new THREE.Group();
        g.position.z = z;
        const dia = new THREE.Mesh(geos.diamondOcta, rimMat);
        dia.scale.set(0.84, 1.35, 0.28);
        const halo = new THREE.Mesh(geos.reticleInner, coreMat);
        g.add(dia, halo);
        return g;
      });
      animatedDecor.push(emblemGroup);
      break;
    }
  }

  wallRoot.add(emblemGroup);
}

/**
 * Builds an upright, bottom-grounded (y = 0) semi-circular 3D Energy Crystal Barrier rig
 * styled according to `skin`. Shared between live gameplay (`GlooWallManager`) and the 3D shop
 * preview studio (`ShopItemMeshBuilder`) so preview cards match in-game appearance 1:1.
 */
export function buildGlooWallVisualRig(
  skin: GlooWallSkinDefinition,
  options: BuildGlooWallRigOptions = {},
): GlooWallVisualRig {
  const includeCracks = options.includeCracks ?? !options.forShopPreview;
  const includeFrostRing = options.includeFrostRing ?? true;
  const geos = getSilhouetteGeometries(skin.silhouette);
  const prims = getSharedCrystalPrimitives();
  const textures = getGlooSkinTextures(skin);
  const isRainbow = skin.fxStyle === 'rainbow_prism';

  const root = new THREE.Group();
  const wallRoot = new THREE.Group();
  root.add(wallRoot);

  // Inner luminous crystal core mesh
  const coreMat = new THREE.MeshStandardMaterial({
    map: textures.emissive,
    emissiveMap: textures.emissive,
    color: new THREE.Color(skin.accentHex),
    emissive: new THREE.Color(isRainbow ? '#ffffff' : skin.emissiveHex),
    emissiveIntensity: options.forShopPreview ? 1.35 : 1.15,
    roughness: 0.25,
    metalness: 0.1,
    flatShading: true,
  });

  // Outer faceted translucent crystal armor shell
  const mainMat = new THREE.MeshPhysicalMaterial({
    map: textures.diffuse,
    roughnessMap: textures.roughness,
    emissiveMap: textures.emissive,
    color: new THREE.Color(isRainbow ? '#ffffff' : skin.primaryHex),
    emissive: new THREE.Color(isRainbow ? '#a855f7' : skin.emissiveHex),
    emissiveIntensity: skin.baseEmissiveIntensity,
    roughness: skin.roughness,
    metalness: skin.metalness,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    iridescence: isRainbow ? 1.0 : skin.silhouette === 'royal_quartz' || skin.silhouette === 'lotus_prism' ? 0.55 : 0.22,
    iridescenceIOR: 1.42,
    flatShading: true,
    transparent: true,
    opacity: skin.opacity,
  });

  // Secondary solid faceted mineral shard material for side clusters & pillars
  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(skin.secondaryHex).lerp(new THREE.Color(skin.primaryHex), 0.55),
    emissive: new THREE.Color(skin.emissiveHex),
    emissiveIntensity: 0.52,
    roughness: 0.18,
    metalness: Math.min(0.75, skin.metalness + 0.18),
    flatShading: true,
  });

  // High-contrast glowing crystal sigil & edge highlight material
  const rimMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(skin.trimHex),
    transparent: true,
    opacity: 0.94,
  });

  const crackMat = includeCracks
    ? new THREE.MeshBasicMaterial({
        map: getSharedGlooCrackTexture(),
        color: new THREE.Color(skin.trimHex),
        transparent: true,
        opacity: 0,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      })
    : null;

  const animatedDecor: THREE.Object3D[] = [];

  const coreMesh = new THREE.Mesh(geos.innerCore, coreMat);
  wallRoot.add(coreMesh);

  const mainMesh = new THREE.Mesh(geos.outerShell, mainMat);
  mainMesh.castShadow = !options.forShopPreview;
  mainMesh.receiveShadow = true;
  wallRoot.add(mainMesh);

  if (crackMat) {
    const crackMesh = new THREE.Mesh(geos.crackShell, crackMat);
    wallRoot.add(crackMesh);
  }

  // Grounded irregular crystal clusters & top spires tailored to the color variant
  addBaseCrystalClusters(wallRoot, prims, accentMat, coreMat, skin);
  addTopCrystalCrown(wallRoot, prims, accentMat, rimMat, skin.silhouette, animatedDecor);
  addCentralEmblem(wallRoot, prims, rimMat, coreMat, skin.silhouette, animatedDecor);

  // Swirling 3D helical energy ribbons (signature Rainbow Prismatic + Arcane/Cyber high-tier aura)
  let ribbonMat: THREE.MeshBasicMaterial | null = null;
  if (
    skin.silhouette === 'prismatic_ribbons' ||
    skin.silhouette === 'twin_spire_halo' ||
    skin.silhouette === 'plasma_pylons'
  ) {
    ribbonMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(isRainbow ? '#e879f9' : skin.trimHex),
      transparent: true,
      opacity: isRainbow ? 0.78 : 0.56,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const upperRibbon = new THREE.Mesh(prims.ribbonUpper, ribbonMat);
    const lowerRibbon = new THREE.Mesh(prims.ribbonLower, ribbonMat);
    wallRoot.add(upperRibbon, lowerRibbon);
    animatedDecor.push(upperRibbon, lowerRibbon);
  }

  const frostRingMat = new THREE.MeshBasicMaterial({
    map: getSharedGlooFrostRingTexture(),
    color: new THREE.Color(skin.frostRingHex),
    transparent: true,
    opacity: includeFrostRing ? 0.85 : 0,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const frostRing = new THREE.Mesh(prims.energyRingPlane, frostRingMat);
  frostRing.rotation.x = -Math.PI / 2;
  frostRing.position.set(0, 0.015, -0.58);
  frostRing.visible = includeFrostRing;
  root.add(frostRing);

  return {
    root,
    wallRoot,
    frostRing,
    frostRingMat,
    mainMat,
    coreMat,
    accentMat,
    rimMat,
    ribbonMat,
    crackMat,
    animatedDecor,
    dispose: () => {
      mainMat.dispose();
      coreMat.dispose();
      accentMat.dispose();
      rimMat.dispose();
      ribbonMat?.dispose();
      crackMat?.dispose();
      frostRingMat.dispose();
    },
  };
}
