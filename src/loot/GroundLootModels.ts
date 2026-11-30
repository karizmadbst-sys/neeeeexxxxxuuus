import * as THREE from 'three';

export type GroundLootModelId =
  | 'ammo_ar'
  | 'ammo_smg'
  | 'ammo_shotgun'
  | 'ammo_sniper'
  | 'ammo_pistol'
  | 'med_bandage'
  | 'med_kit'
  | 'special_adrenaline'
  | 'utility_ammo_pouch';

const GROUND_LOOT_MODEL_IDS = new Set<string>([
  'ammo_ar',
  'ammo_smg',
  'ammo_shotgun',
  'ammo_sniper',
  'ammo_pistol',
  'med_bandage',
  'med_kit',
  'special_adrenaline',
  'utility_ammo_pouch',
]);

export function isRealisticGroundLootId(itemId: string): itemId is GroundLootModelId {
  return GROUND_LOOT_MODEL_IDS.has(itemId);
}

interface GroundLootPbrPalette {
  oliveCanMat: THREE.MeshStandardMaterial;
  arLabelMat: THREE.MeshStandardMaterial;
  smgBoxMat: THREE.MeshStandardMaterial;
  shotgunBoxMat: THREE.MeshStandardMaterial;
  sniperCaseMat: THREE.MeshStandardMaterial;
  pistolBoxMat: THREE.MeshStandardMaterial;
  gunmetalMat: THREE.MeshStandardMaterial;
  darkPolymerMat: THREE.MeshStandardMaterial;
  foamMat: THREE.MeshStandardMaterial;
  brassMat: THREE.MeshStandardMaterial;
  copperMat: THREE.MeshStandardMaterial;
  crimsonHullMat: THREE.MeshStandardMaterial;
  nickelMat: THREE.MeshStandardMaterial;
  gauzeMat: THREE.MeshStandardMaterial;
  gauzePouchMat: THREE.MeshStandardMaterial;
  cardboardCoreMat: THREE.MeshStandardMaterial;
  medkitBagMat: THREE.MeshStandardMaterial;
  medkitTrimMat: THREE.MeshStandardMaterial;
  medCrossWhiteMat: THREE.MeshStandardMaterial;
  medCrossEmeraldMat: THREE.MeshStandardMaterial;
  medCrossRedMat: THREE.MeshStandardMaterial;
  strapNylonMat: THREE.MeshStandardMaterial;
  syringeSerumMat: THREE.MeshStandardMaterial;
  supplyPouchMat: THREE.MeshStandardMaterial;
  contactShadowMat: THREE.MeshBasicMaterial | null;
}

let cachedPalette: GroundLootPbrPalette | null = null;
const cachedGeometries = new Map<string, THREE.BufferGeometry>();
const cachedPrototypes = new Map<string, THREE.Group>();

function getGeo(key: string, factory: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = cachedGeometries.get(key);
  if (!g) {
    g = factory();
    cachedGeometries.set(key, g);
  }
  return g;
}

function hash2(x: number, y: number): number {
  const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return n - Math.floor(n);
}

function makeDataTexture(
  size: number,
  srgb: boolean,
  fill: (u: number, v: number, x: number, y: number) => [number, number, number, number],
): THREE.DataTexture {
  const buf = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = 1 - y / Math.max(1, size - 1);
    for (let x = 0; x < size; x++) {
      const u = x / Math.max(1, size - 1);
      const [r, g, b, a] = fill(u, v, x, y);
      const idx = (y * size + x) * 4;
      buf[idx] = r;
      buf[idx + 1] = g;
      buf[idx + 2] = b;
      buf[idx + 3] = a;
    }
  }
  const tex = new THREE.DataTexture(buf, size, size, THREE.RGBAFormat);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function makeCanvasTexture(
  width: number,
  height: number,
  srgb: boolean,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  fallbackFill: (u: number, v: number, x: number, y: number) => [number, number, number, number],
): THREE.Texture {
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      draw(ctx, width, height);
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.anisotropy = 4;
      tex.needsUpdate = true;
      return tex;
    }
  }
  return makeDataTexture(64, srgb, fallbackFill);
}

function makeContactShadowTexture(): THREE.Texture | null {
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(64, 64, 10, 64, 64, 60);
      grad.addColorStop(0, 'rgba(0, 0, 0, 0.56)');
      grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.24)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 128, 128);
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      return tex;
    }
  }
  return null;
}

function getPalette(): GroundLootPbrPalette {
  if (cachedPalette) return cachedPalette;

  const metalRoughMap = makeDataTexture(128, false, (_u, v, x, y) => {
    const val = Math.round(108 + Math.sin(v * 80) * 14 + (hash2(x, y) - 0.5) * 32);
    const clamped = Math.max(48, Math.min(205, val));
    return [clamped, clamped, clamped, 255];
  });

  const fabricBumpMap = makeDataTexture(128, false, (_u, _v, x, y) => {
    const warp = (x % 4 < 2 ? 18 : -14) + (y % 4 < 2 ? 14 : -12);
    const fine = (hash2(x, y) - 0.5) * 18;
    const val = Math.max(64, Math.min(210, Math.round(128 + warp + fine)));
    return [val, val, val, 255];
  });

  const oliveSteelTex = makeCanvasTexture(
    256,
    256,
    true,
    (ctx, w, h) => {
      ctx.fillStyle = '#3d4a2c';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 600; i++) {
        const px = hash2(i, 1) * w;
        const py = hash2(i, 2) * h;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.06)';
        ctx.fillRect(px, py, 3, 2);
      }
      ctx.strokeStyle = 'rgba(20, 24, 15, 0.45)';
      ctx.lineWidth = 4;
      ctx.strokeRect(8, 8, w - 16, h - 16);
      // Subtle chipped paint highlights along seams
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
      ctx.lineWidth = 2;
      ctx.strokeRect(10, 10, w - 20, h - 20);
    },
    () => [61, 74, 44, 255],
  );

  const arStencilTex = makeCanvasTexture(
    256,
    128,
    true,
    (ctx, w, h) => {
      ctx.fillStyle = '#3b472a';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
      ctx.lineWidth = 3;
      ctx.strokeRect(10, 10, w - 20, h - 20);
      ctx.fillStyle = '#facc15';
      ctx.font = 'bold 28px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('5.56 MM NATO', w * 0.5, 56);
      ctx.font = 'bold 18px monospace';
      ctx.fillStyle = '#fde68a';
      ctx.fillText('30 RDS  M855 FMJ', w * 0.5, 90);
    },
    () => [60, 72, 42, 255],
  );

  const smgLabelTex = makeCanvasTexture(
    256,
    128,
    true,
    (ctx, w, h) => {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#0284c7';
      ctx.fillRect(0, 16, w, 18);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(0, 96, w, 10);
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 28px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('9x19MM LUGER', w * 0.5, 68);
      ctx.font = 'bold 15px monospace';
      ctx.fillStyle = '#bae6fd';
      ctx.fillText('SMG TACTICAL 36 RDS', w * 0.5, 90);
    },
    () => [30, 41, 59, 255],
  );

  const shotgunBoxTex = makeCanvasTexture(
    256,
    128,
    true,
    (ctx, w, h) => {
      ctx.fillStyle = '#292524';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(0, 10, w, 28);
      ctx.fillStyle = '#f97316';
      ctx.fillRect(0, 96, w, 14);
      ctx.fillStyle = '#fef2f2';
      ctx.font = 'bold 27px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('12 GAUGE 00', w * 0.5, 68);
      ctx.font = 'bold 15px monospace';
      ctx.fillStyle = '#fed7aa';
      ctx.fillText('BUCKSHOT SHELLS x10', w * 0.5, 90);
    },
    () => [41, 37, 36, 255],
  );

  const sniperCaseTex = makeCanvasTexture(
    256,
    128,
    true,
    (ctx, w, h) => {
      ctx.fillStyle = '#273026';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(132, 204, 22, 0.72)';
      ctx.lineWidth = 3;
      ctx.strokeRect(12, 12, w - 24, h - 24);
      ctx.fillStyle = '#a3e635';
      ctx.font = 'bold 26px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('.338 LAPUA MAG', w * 0.5, 58);
      ctx.font = 'bold 15px monospace';
      ctx.fillStyle = '#d9f99d';
      ctx.fillText('MATCH ARMOR-PIERCING', w * 0.5, 88);
    },
    () => [39, 48, 38, 255],
  );

  const pistolBoxTex = makeCanvasTexture(
    256,
    128,
    true,
    (ctx, w, h) => {
      ctx.fillStyle = '#334155';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(10, 12, w - 20, 22);
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 16px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('HANDGUN AMMO', w * 0.5, 28);
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 26px monospace';
      ctx.fillText('.45 / 9MM FMJ', w * 0.5, 74);
      ctx.font = 'bold 14px monospace';
      ctx.fillStyle = '#fbbf24';
      ctx.fillText('24 CARTRIDGES', w * 0.5, 102);
    },
    () => [51, 65, 85, 255],
  );

  const gauzeTex = makeCanvasTexture(
    128,
    128,
    true,
    (ctx, w, h) => {
      ctx.fillStyle = '#f1f5f9';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
      ctx.lineWidth = 1;
      for (let i = 0; i < w; i += 6) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, h);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, i);
        ctx.lineTo(w, i);
        ctx.stroke();
      }
    },
    () => [241, 245, 249, 255],
  );

  const gauzePouchTex = makeCanvasTexture(
    256,
    192,
    true,
    (ctx, w, h) => {
      ctx.fillStyle = '#334e3e';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 6;
      ctx.strokeRect(5, 5, w - 10, h - 10);
      // White patch with green trauma cross
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(w * 0.34, 26, w * 0.32, 68);
      ctx.fillStyle = '#16a34a';
      ctx.fillRect(w * 0.46, 36, w * 0.08, 48);
      ctx.fillRect(w * 0.39, 52, w * 0.22, 16);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = 'bold 20px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('STERILE GAUZE', w * 0.5, 134);
      ctx.font = 'bold 14px monospace';
      ctx.fillStyle = '#86efac';
      ctx.fillText('FIELD DRESSING', w * 0.5, 158);
    },
    () => [51, 78, 62, 255],
  );

  const medkitBagTex = makeCanvasTexture(
    256,
    256,
    true,
    (ctx, w, h) => {
      ctx.fillStyle = '#991b1b';
      ctx.fillRect(0, 0, w, h);
      // Cordura ripstop grid + stitched border
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.18)';
      ctx.lineWidth = 1;
      for (let i = 0; i < w; i += 8) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, h);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, i);
        ctx.lineTo(w, i);
        ctx.stroke();
      }
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 12;
      ctx.strokeRect(6, 6, w - 12, h - 12);
      ctx.strokeStyle = '#e2e8f0';
      ctx.setLineDash([6, 5]);
      ctx.lineWidth = 2;
      ctx.strokeRect(18, 18, w - 36, h - 36);
    },
    () => [153, 27, 27, 255],
  );

  const shadowTex = makeContactShadowTexture();

  cachedPalette = {
    oliveCanMat: new THREE.MeshStandardMaterial({
      map: oliveSteelTex,
      roughnessMap: metalRoughMap,
      bumpMap: metalRoughMap,
      bumpScale: 0.004,
      roughness: 0.44,
      metalness: 0.72,
    }),
    arLabelMat: new THREE.MeshStandardMaterial({
      map: arStencilTex,
      roughnessMap: metalRoughMap,
      roughness: 0.48,
      metalness: 0.58,
    }),
    smgBoxMat: new THREE.MeshStandardMaterial({
      map: smgLabelTex,
      bumpMap: fabricBumpMap,
      bumpScale: 0.003,
      roughness: 0.68,
      metalness: 0.14,
    }),
    shotgunBoxMat: new THREE.MeshStandardMaterial({
      map: shotgunBoxTex,
      bumpMap: fabricBumpMap,
      bumpScale: 0.003,
      roughness: 0.66,
      metalness: 0.1,
    }),
    sniperCaseMat: new THREE.MeshStandardMaterial({
      map: sniperCaseTex,
      bumpMap: metalRoughMap,
      bumpScale: 0.004,
      roughness: 0.52,
      metalness: 0.22,
    }),
    pistolBoxMat: new THREE.MeshStandardMaterial({
      map: pistolBoxTex,
      roughness: 0.62,
      metalness: 0.14,
    }),
    gunmetalMat: new THREE.MeshStandardMaterial({
      color: '#2d3748',
      roughnessMap: metalRoughMap,
      roughness: 0.34,
      metalness: 0.86,
    }),
    darkPolymerMat: new THREE.MeshStandardMaterial({
      color: '#171e29',
      roughnessMap: fabricBumpMap,
      roughness: 0.72,
      metalness: 0.14,
    }),
    foamMat: new THREE.MeshStandardMaterial({
      color: '#111827',
      bumpMap: fabricBumpMap,
      bumpScale: 0.005,
      roughness: 0.92,
      metalness: 0.02,
    }),
    brassMat: new THREE.MeshStandardMaterial({
      color: '#e5b842',
      roughnessMap: metalRoughMap,
      roughness: 0.22,
      metalness: 0.92,
    }),
    copperMat: new THREE.MeshStandardMaterial({
      color: '#c8753d',
      roughness: 0.25,
      metalness: 0.9,
    }),
    crimsonHullMat: new THREE.MeshStandardMaterial({
      color: '#b91c1c',
      roughnessMap: metalRoughMap,
      roughness: 0.38,
      metalness: 0.12,
    }),
    nickelMat: new THREE.MeshStandardMaterial({
      color: '#cbd5e1',
      roughnessMap: metalRoughMap,
      roughness: 0.24,
      metalness: 0.92,
    }),
    gauzeMat: new THREE.MeshStandardMaterial({
      map: gauzeTex,
      bumpMap: fabricBumpMap,
      bumpScale: 0.006,
      roughness: 0.92,
      metalness: 0.02,
    }),
    gauzePouchMat: new THREE.MeshStandardMaterial({
      map: gauzePouchTex,
      bumpMap: fabricBumpMap,
      bumpScale: 0.005,
      roughness: 0.62,
      metalness: 0.18,
    }),
    cardboardCoreMat: new THREE.MeshStandardMaterial({
      color: '#9ca3af',
      roughness: 0.88,
      metalness: 0.04,
    }),
    medkitBagMat: new THREE.MeshStandardMaterial({
      map: medkitBagTex,
      bumpMap: fabricBumpMap,
      bumpScale: 0.007,
      roughness: 0.84,
      metalness: 0.05,
    }),
    medkitTrimMat: new THREE.MeshStandardMaterial({
      color: '#1e293b',
      bumpMap: fabricBumpMap,
      bumpScale: 0.005,
      roughness: 0.78,
      metalness: 0.12,
    }),
    medCrossWhiteMat: new THREE.MeshStandardMaterial({
      color: '#f8fafc',
      roughness: 0.42,
      metalness: 0.05,
    }),
    medCrossEmeraldMat: new THREE.MeshStandardMaterial({
      color: '#10b981',
      roughness: 0.38,
      metalness: 0.08,
    }),
    medCrossRedMat: new THREE.MeshStandardMaterial({
      color: '#dc2626',
      roughness: 0.36,
      metalness: 0.08,
    }),
    strapNylonMat: new THREE.MeshStandardMaterial({
      color: '#0f172a',
      bumpMap: fabricBumpMap,
      bumpScale: 0.005,
      roughness: 0.88,
      metalness: 0.04,
    }),
    syringeSerumMat: new THREE.MeshStandardMaterial({
      color: '#a855f7',
      emissive: '#7e22ce',
      emissiveIntensity: 0.25,
      roughness: 0.16,
      metalness: 0.12,
    }),
    supplyPouchMat: new THREE.MeshStandardMaterial({
      color: '#4b5531',
      bumpMap: fabricBumpMap,
      bumpScale: 0.007,
      roughness: 0.86,
      metalness: 0.06,
    }),
    contactShadowMat: shadowTex
      ? new THREE.MeshBasicMaterial({
          map: shadowTex,
          transparent: true,
          opacity: 0.72,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        })
      : null,
  };

  return cachedPalette;
}

function addShadows(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
}

function addContactShadow(group: THREE.Group, width: number, depth: number, pal: GroundLootPbrPalette): void {
  if (!pal.contactShadowMat) return;
  const geo = getGeo('loot_contact_shadow', () => {
    const g = new THREE.PlaneGeometry(1, 1);
    g.rotateX(-Math.PI / 2);
    return g;
  });
  const m = new THREE.Mesh(geo, pal.contactShadowMat);
  m.scale.set(width, 1, depth);
  m.position.y = 0.002;
  m.castShadow = false;
  m.receiveShadow = false;
  group.add(m);
}

/**
 * Helper to create a realistic bottleneck rifle cartridge lying horizontally along +Z.
 * Bottom of the casing rests at y = 0.
 */
function buildRifleCartridge(
  pal: GroundLootPbrPalette,
  caseRadius: number,
  caseLen: number,
  tipLen: number,
): THREE.Group {
  const g = new THREE.Group();
  const keyPrefix = `rc_${caseRadius.toFixed(4)}_${caseLen.toFixed(4)}_${tipLen.toFixed(4)}`;

  const caseGeo = getGeo(`${keyPrefix}_case`, () => {
    const c = new THREE.CylinderGeometry(caseRadius * 0.92, caseRadius, caseLen, 10);
    c.rotateX(Math.PI / 2);
    return c;
  });
  const neckGeo = getGeo(`${keyPrefix}_neck`, () => {
    const c = new THREE.CylinderGeometry(caseRadius * 0.62, caseRadius * 0.92, caseLen * 0.22, 10);
    c.rotateX(Math.PI / 2);
    return c;
  });
  const tipGeo = getGeo(`${keyPrefix}_tip`, () => {
    const c = new THREE.ConeGeometry(caseRadius * 0.6, tipLen, 10);
    c.rotateX(Math.PI / 2);
    return c;
  });

  const casing = new THREE.Mesh(caseGeo, pal.brassMat);
  casing.position.set(0, caseRadius, -tipLen * 0.25);

  const neck = new THREE.Mesh(neckGeo, pal.brassMat);
  neck.position.set(0, caseRadius, caseLen * 0.5 + caseLen * 0.11 - tipLen * 0.25);

  const bullet = new THREE.Mesh(tipGeo, pal.copperMat);
  bullet.position.set(0, caseRadius, caseLen * 0.5 + caseLen * 0.22 + tipLen * 0.5 - tipLen * 0.25);

  g.add(casing, neck, bullet);
  return g;
}

/**
 * Helper to create a 9mm/.45 pistol cartridge resting horizontally along +Z with bottom at y = 0.
 */
function buildPistolCartridge(pal: GroundLootPbrPalette, radius = 0.0085, len = 0.026): THREE.Group {
  const g = new THREE.Group();
  const k = `pc_${radius.toFixed(4)}_${len.toFixed(4)}`;
  const caseGeo = getGeo(`${k}_case`, () => {
    const c = new THREE.CylinderGeometry(radius, radius, len, 10);
    c.rotateX(Math.PI / 2);
    return c;
  });
  const tipGeo = getGeo(`${k}_tip`, () => {
    const c = new THREE.SphereGeometry(radius * 0.92, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55);
    c.rotateX(Math.PI / 2);
    return c;
  });
  const casing = new THREE.Mesh(caseGeo, pal.brassMat);
  casing.position.set(0, radius, 0);
  const bullet = new THREE.Mesh(tipGeo, pal.copperMat);
  bullet.position.set(0, radius, len * 0.5);
  g.add(casing, bullet);
  return g;
}

/**
 * Helper to create a 12-gauge shotgun shell lying horizontally along +Z with bottom at y = 0.
 */
function buildShotgunShellHorizontal(pal: GroundLootPbrPalette, radius = 0.0155, len = 0.072): THREE.Group {
  const g = new THREE.Group();
  const k = `sg_h_${radius.toFixed(4)}_${len.toFixed(4)}`;
  const hullGeo = getGeo(`${k}_hull`, () => {
    const c = new THREE.CylinderGeometry(radius, radius, len * 0.72, 12);
    c.rotateX(Math.PI / 2);
    return c;
  });
  const brassGeo = getGeo(`${k}_brass`, () => {
    const c = new THREE.CylinderGeometry(radius * 1.03, radius * 1.03, len * 0.28, 12);
    c.rotateX(Math.PI / 2);
    return c;
  });
  const rimGeo = getGeo(`${k}_rim`, () => {
    const c = new THREE.CylinderGeometry(radius * 1.14, radius * 1.14, 0.004, 12);
    c.rotateX(Math.PI / 2);
    return c;
  });
  const primerGeo = getGeo(`${k}_primer`, () => {
    const c = new THREE.CylinderGeometry(radius * 0.34, radius * 0.34, 0.005, 8);
    c.rotateX(Math.PI / 2);
    return c;
  });

  const hull = new THREE.Mesh(hullGeo, pal.crimsonHullMat);
  hull.position.set(0, radius * 1.14, len * 0.14);

  const brass = new THREE.Mesh(brassGeo, pal.brassMat);
  brass.position.set(0, radius * 1.14, -len * 0.36);

  const rim = new THREE.Mesh(rimGeo, pal.brassMat);
  rim.position.set(0, radius * 1.14, -len * 0.5);

  const primer = new THREE.Mesh(primerGeo, pal.copperMat);
  primer.position.set(0, radius * 1.14, -len * 0.502);

  g.add(hull, brass, rim, primer);
  return g;
}

function buildAmmoArModel(pal: GroundLootPbrPalette): THREE.Group {
  const root = new THREE.Group();
  addContactShadow(root, 0.56, 0.44, pal);

  // Stamped military steel 5.56mm ammo can resting flat on ground (bottom at y = 0)
  const canBody = new THREE.Mesh(
    getGeo('ar_can_body', () => new THREE.BoxGeometry(0.31, 0.165, 0.155)),
    pal.arLabelMat,
  );
  canBody.position.set(-0.04, 0.0825, -0.02);

  // Lid with overhanging lip & stiffening ribs
  const canLid = new THREE.Mesh(
    getGeo('ar_can_lid', () => new THREE.BoxGeometry(0.326, 0.026, 0.172)),
    pal.oliveCanMat,
  );
  canLid.position.set(-0.04, 0.172, -0.02);

  const lidRibGeo = getGeo('ar_lid_rib', () => new THREE.BoxGeometry(0.24, 0.009, 0.022));
  for (const rz of [-0.045, 0.005]) {
    const rib = new THREE.Mesh(lidRibGeo, pal.oliveCanMat);
    rib.position.set(-0.04, 0.189, rz);
    root.add(rib);
  }

  // Front draw-latch & hinge knuckles
  const latchPlate = new THREE.Mesh(
    getGeo('ar_latch_plate', () => new THREE.BoxGeometry(0.052, 0.072, 0.016)),
    pal.gunmetalMat,
  );
  latchPlate.position.set(-0.04, 0.135, 0.064);

  const latchBail = new THREE.Mesh(
    getGeo('ar_latch_bail', () => new THREE.BoxGeometry(0.06, 0.016, 0.022)),
    pal.nickelMat,
  );
  latchBail.position.set(-0.04, 0.165, 0.068);

  // Wire carry handle folded neatly atop lid
  const carryHandle = new THREE.Mesh(
    getGeo('ar_handle', () => new THREE.TorusGeometry(0.042, 0.0055, 6, 14, Math.PI)),
    pal.gunmetalMat,
  );
  carryHandle.rotation.x = Math.PI * 0.42;
  carryHandle.position.set(-0.04, 0.194, 0.015);

  // Curved 30-rd rifle magazine lying flat on its side beside the ammo can (bottom at y = 0)
  const magGroup = new THREE.Group();
  magGroup.position.set(0.155, 0, 0.02);
  magGroup.rotation.y = -0.34;

  const magUpper = new THREE.Mesh(
    getGeo('ar_mag_upper', () => new THREE.BoxGeometry(0.068, 0.026, 0.095)),
    pal.gunmetalMat,
  );
  magUpper.position.set(0, 0.013, -0.03);

  const magLower = new THREE.Mesh(
    getGeo('ar_mag_lower', () => new THREE.BoxGeometry(0.068, 0.026, 0.092)),
    pal.gunmetalMat,
  );
  magLower.rotation.y = 0.18;
  magLower.position.set(0.009, 0.013, 0.056);

  const magBaseplate = new THREE.Mesh(
    getGeo('ar_mag_base', () => new THREE.BoxGeometry(0.076, 0.03, 0.016)),
    pal.darkPolymerMat,
  );
  magBaseplate.rotation.y = 0.18;
  magBaseplate.position.set(0.018, 0.015, 0.104);

  // Top round visible in magazine feed lips
  const feedRound = buildRifleCartridge(pal, 0.0065, 0.036, 0.02);
  feedRound.position.set(0, 0.016, -0.065);
  feedRound.rotation.y = Math.PI * 0.5;
  magGroup.add(magUpper, magLower, magBaseplate, feedRound);

  // 3 loose 5.56mm brass cartridges resting on the ground in front
  const roundOffsets: Array<[number, number, number]> = [
    [-0.14, 0.115, 0.25],
    [-0.095, 0.132, 0.58],
    [-0.04, 0.122, -0.22],
  ];
  for (const [rx, rz, ryRot] of roundOffsets) {
    const r = buildRifleCartridge(pal, 0.007, 0.04, 0.022);
    r.position.set(rx, 0, rz);
    r.rotation.y = ryRot;
    root.add(r);
  }

  root.add(canBody, canLid, latchPlate, latchBail, carryHandle, magGroup);
  addShadows(root);
  return root;
}

function buildAmmoSmgModel(pal: GroundLootPbrPalette): THREE.Group {
  const root = new THREE.Group();
  addContactShadow(root, 0.5, 0.42, pal);

  // Tactical 9mm ammunition box with open flip-top lid
  const boxGroup = new THREE.Group();
  boxGroup.position.set(-0.045, 0, -0.025);

  const lowerBox = new THREE.Mesh(
    getGeo('smg_box_base', () => new THREE.BoxGeometry(0.24, 0.088, 0.165)),
    pal.smgBoxMat,
  );
  lowerBox.position.set(0, 0.044, 0);

  // Internal polymer cartridge tray visible inside open box
  const tray = new THREE.Mesh(
    getGeo('smg_tray', () => new THREE.BoxGeometry(0.224, 0.014, 0.15)),
    pal.foamMat,
  );
  tray.position.set(0, 0.086, 0);

  // Grid of upright 9mm brass/copper cartridge noses inside open box
  const uprightCaseGeo = getGeo('smg_up_case', () => new THREE.CylinderGeometry(0.008, 0.008, 0.018, 8));
  const uprightTipGeo = getGeo('smg_up_tip', () => new THREE.SphereGeometry(0.0075, 8, 6));
  for (let ix = -2; ix <= 2; ix++) {
    for (let iz = -1; iz <= 1; iz++) {
      const c = new THREE.Mesh(uprightCaseGeo, pal.brassMat);
      c.position.set(ix * 0.036, 0.095, iz * 0.038);
      const t = new THREE.Mesh(uprightTipGeo, pal.copperMat);
      t.position.set(ix * 0.036, 0.104, iz * 0.038);
      boxGroup.add(c, t);
    }
  }

  // Hinged flip-top lid swung open behind box (bottom edge stays well above y = 0)
  const openLid = new THREE.Mesh(
    getGeo('smg_open_lid', () => new THREE.BoxGeometry(0.242, 0.014, 0.166)),
    pal.smgBoxMat,
  );
  openLid.position.set(0, 0.168, -0.102);
  openLid.rotation.x = -1.25;

  boxGroup.add(lowerBox, tray, openLid);

  // Two slim 9mm stick magazines resting on the ground beside the box (bottom at y = 0)
  const magPositions: Array<[number, number, number]> = [
    [0.145, 0.02, -0.25],
    [0.09, 0.125, 1.12],
  ];
  for (const [mx, mz, myRot] of magPositions) {
    const mg = new THREE.Group();
    mg.position.set(mx, 0, mz);
    mg.rotation.y = myRot;

    const magBody = new THREE.Mesh(
      getGeo('smg_mag_body', () => new THREE.BoxGeometry(0.032, 0.022, 0.185)),
      pal.gunmetalMat,
    );
    magBody.position.set(0, 0.011, 0);

    const basepad = new THREE.Mesh(
      getGeo('smg_mag_pad', () => new THREE.BoxGeometry(0.038, 0.026, 0.018)),
      pal.darkPolymerMat,
    );
    basepad.position.set(0, 0.013, 0.095);

    const witnessStripe = new THREE.Mesh(
      getGeo('smg_mag_witness', () => new THREE.BoxGeometry(0.008, 0.024, 0.11)),
      pal.brassMat,
    );
    witnessStripe.position.set(0, 0.012, -0.01);

    const topRound = buildPistolCartridge(pal, 0.007, 0.022);
    topRound.position.set(0, 0.014, -0.088);
    topRound.rotation.y = Math.PI * 0.5;

    mg.add(magBody, basepad, witnessStripe, topRound);
    root.add(mg);
  }

  // Two loose 9mm rounds
  for (const [rx, rz, rot] of [
    [-0.12, 0.115, 0.4],
    [-0.08, 0.132, -0.5],
  ] as Array<[number, number, number]>) {
    const r = buildPistolCartridge(pal, 0.008, 0.024);
    r.position.set(rx, 0, rz);
    r.rotation.y = rot;
    root.add(r);
  }

  root.add(boxGroup);
  addShadows(root);
  return root;
}

function buildAmmoShotgunModel(pal: GroundLootPbrPalette): THREE.Group {
  const root = new THREE.Group();
  addContactShadow(root, 0.52, 0.42, pal);

  // Heavy waxed 12G shell carton resting on ground (bottom = 0)
  const box = new THREE.Mesh(
    getGeo('sg_box', () => new THREE.BoxGeometry(0.25, 0.088, 0.165)),
    pal.shotgunBoxMat,
  );
  box.position.set(-0.045, 0.044, -0.02);

  // Partially open lid flap on top
  const lidFlap = new THREE.Mesh(
    getGeo('sg_lid_flap', () => new THREE.BoxGeometry(0.252, 0.012, 0.12)),
    pal.shotgunBoxMat,
  );
  lidFlap.position.set(-0.045, 0.13, -0.098);
  lidFlap.rotation.x = -0.95;

  // Standing 12G shell brass heads packed visible inside open top
  const standingHullGeo = getGeo('sg_up_hull', () => new THREE.CylinderGeometry(0.015, 0.015, 0.024, 10));
  const standingBrassGeo = getGeo('sg_up_brass', () => new THREE.CylinderGeometry(0.0155, 0.0155, 0.012, 10));
  for (let ix = -2; ix <= 2; ix++) {
    const hull = new THREE.Mesh(standingHullGeo, pal.crimsonHullMat);
    hull.position.set(-0.045 + ix * 0.042, 0.084, -0.02);
    const brass = new THREE.Mesh(standingBrassGeo, pal.brassMat);
    brass.position.set(-0.045 + ix * 0.042, 0.095, -0.02);
    root.add(hull, brass);
  }

  // 4 loose 12G shotgun shells resting horizontally on the ground beside/in front of box (bottom at y = 0)
  const flatShells: Array<[number, number, number]> = [
    [0.13, -0.02, 0.35],
    [0.155, 0.045, -0.22],
    [0.085, 0.115, 1.24],
    [-0.08, 0.122, 0.92],
  ];
  for (const [sx, sz, sRot] of flatShells) {
    const sh = buildShotgunShellHorizontal(pal, 0.0155, 0.072);
    sh.position.set(sx, 0, sz);
    sh.rotation.y = sRot;
    root.add(sh);
  }

  // 2 upright shells standing cleanly on their brass bases beside the cluster (bottom at y = 0)
  const upBodyGeo = getGeo('sg_stand_hull', () => new THREE.CylinderGeometry(0.015, 0.015, 0.052, 12));
  const upBaseGeo = getGeo('sg_stand_brass', () => new THREE.CylinderGeometry(0.016, 0.0165, 0.02, 12));
  for (const [ux, uz] of [
    [-0.145, 0.095],
    [0.125, -0.095],
  ] as Array<[number, number]>) {
    const b = new THREE.Mesh(upBaseGeo, pal.brassMat);
    b.position.set(ux, 0.01, uz);
    const h = new THREE.Mesh(upBodyGeo, pal.crimsonHullMat);
    h.position.set(ux, 0.046, uz);
    root.add(b, h);
  }

  root.add(box, lidFlap);
  addShadows(root);
  return root;
}

function buildAmmoSniperModel(pal: GroundLootPbrPalette): THREE.Group {
  const root = new THREE.Group();
  addContactShadow(root, 0.56, 0.44, pal);

  // Protective Pelican-style polymer sniper case base (bottom at y = 0)
  const base = new THREE.Mesh(
    getGeo('snp_case_base', () => new THREE.BoxGeometry(0.34, 0.064, 0.21)),
    pal.sniperCaseMat,
  );
  base.position.set(0, 0.032, 0);

  // Charcoal high-density foam insert inside case base
  const foam = new THREE.Mesh(
    getGeo('snp_foam', () => new THREE.BoxGeometry(0.31, 0.012, 0.18)),
    pal.foamMat,
  );
  foam.position.set(0, 0.062, 0);

  // Structural side ribs & front compression latches
  const latchGeo = getGeo('snp_latch', () => new THREE.BoxGeometry(0.044, 0.042, 0.016));
  for (const lx of [-0.095, 0.095]) {
    const latch = new THREE.Mesh(latchGeo, pal.gunmetalMat);
    latch.position.set(lx, 0.042, 0.108);
    root.add(latch);
  }

  // Molded front carry handle
  const handle = new THREE.Mesh(
    getGeo('snp_handle', () => new THREE.BoxGeometry(0.11, 0.022, 0.026)),
    pal.darkPolymerMat,
  );
  handle.position.set(0, 0.03, 0.116);

  // Open hinged upper lid tilted back cleanly (stays well above y = 0)
  const lidGroup = new THREE.Group();
  lidGroup.position.set(0, 0.064, -0.105);
  lidGroup.rotation.x = -0.92;

  const lidShell = new THREE.Mesh(
    getGeo('snp_lid_shell', () => new THREE.BoxGeometry(0.344, 0.032, 0.214)),
    pal.sniperCaseMat,
  );
  lidShell.position.set(0, 0.016, 0.107);

  const lidFoam = new THREE.Mesh(
    getGeo('snp_lid_foam', () => new THREE.BoxGeometry(0.305, 0.01, 0.175)),
    pal.foamMat,
  );
  lidFoam.position.set(0, 0.004, 0.107);

  lidGroup.add(lidShell, lidFoam);

  // 4 large precision .338 Lapua Magnum cartridges nestled neatly in the foam tray
  for (let i = -1.5; i <= 1.5; i += 1) {
    const round = buildRifleCartridge(pal, 0.0105, 0.066, 0.034);
    round.position.set(i * 0.056, 0.064, -0.01);
    root.add(round);
  }

  // 2 loose .338 rounds resting on the ground beside the case (bottom at y = 0)
  for (const [rx, rz, rot] of [
    [0.14, 0.145, 0.9],
    [-0.12, 0.15, 1.35],
  ] as Array<[number, number, number]>) {
    const loose = buildRifleCartridge(pal, 0.0105, 0.066, 0.034);
    loose.position.set(rx, 0, rz);
    loose.rotation.y = rot;
    root.add(loose);
  }

  root.add(base, foam, handle, lidGroup);
  addShadows(root);
  return root;
}

function buildAmmoPistolModel(pal: GroundLootPbrPalette): THREE.Group {
  const root = new THREE.Group();
  addContactShadow(root, 0.46, 0.38, pal);

  // Outer cardboard sleeve box (bottom = 0)
  const sleeve = new THREE.Mesh(
    getGeo('pst_sleeve', () => new THREE.BoxGeometry(0.21, 0.064, 0.145)),
    pal.pistolBoxMat,
  );
  sleeve.position.set(-0.045, 0.032, -0.015);

  // Partially slid-out inner black cartridge tray extending right (+X)
  const innerTray = new THREE.Mesh(
    getGeo('pst_tray', () => new THREE.BoxGeometry(0.14, 0.044, 0.132)),
    pal.foamMat,
  );
  innerTray.position.set(0.085, 0.022, -0.015);

  // Exposed neat brass/copper handgun rounds sitting in the slid-out tray
  const pstUpCase = getGeo('pst_up_case', () => new THREE.CylinderGeometry(0.0085, 0.0085, 0.014, 8));
  const pstUpTip = getGeo('pst_up_tip', () => new THREE.SphereGeometry(0.008, 8, 6));
  for (let ix = 0; ix < 3; ix++) {
    for (let iz = -1; iz <= 1; iz++) {
      const x = 0.065 + ix * 0.032;
      const z = -0.015 + iz * 0.035;
      const c = new THREE.Mesh(pstUpCase, pal.brassMat);
      c.position.set(x, 0.046, z);
      const t = new THREE.Mesh(pstUpTip, pal.copperMat);
      t.position.set(x, 0.053, z);
      root.add(c, t);
    }
  }

  // Double-stack steel pistol magazine resting flat beside box (bottom = 0)
  const magGroup = new THREE.Group();
  magGroup.position.set(-0.02, 0, 0.115);
  magGroup.rotation.y = 0.42;

  const magBody = new THREE.Mesh(
    getGeo('pst_mag_body', () => new THREE.BoxGeometry(0.032, 0.022, 0.125)),
    pal.gunmetalMat,
  );
  magBody.position.set(0, 0.011, 0);

  const magPad = new THREE.Mesh(
    getGeo('pst_mag_pad', () => new THREE.BoxGeometry(0.038, 0.026, 0.022)),
    pal.darkPolymerMat,
  );
  magPad.position.set(0, 0.013, 0.066);

  const topRound = buildPistolCartridge(pal, 0.0075, 0.022);
  topRound.position.set(0, 0.013, -0.058);
  topRound.rotation.y = Math.PI * 0.5;
  magGroup.add(magBody, magPad, topRound);

  // Two loose brass pistol rounds resting on ground
  for (const [rx, rz, rot] of [
    [0.12, 0.095, -0.45],
    [0.09, 0.125, 0.25],
  ] as Array<[number, number, number]>) {
    const r = buildPistolCartridge(pal, 0.0085, 0.025);
    r.position.set(rx, 0, rz);
    r.rotation.y = rot;
    root.add(r);
  }

  root.add(sleeve, innerTray, magGroup);
  addShadows(root);
  return root;
}

function buildMedBandageModel(pal: GroundLootPbrPalette): THREE.Group {
  const root = new THREE.Group();
  addContactShadow(root, 0.44, 0.36, pal);

  // Sterile vacuum-sealed field dressing pouch lying flat on ground (bottom = 0)
  const pouch = new THREE.Mesh(
    getGeo('bnd_pouch', () => new THREE.BoxGeometry(0.22, 0.024, 0.165)),
    pal.gauzePouchMat,
  );
  pouch.position.set(-0.045, 0.012, -0.015);
  pouch.rotation.y = -0.18;

  // Crimped heat-seal border lip
  const crimp = new THREE.Mesh(
    getGeo('bnd_crimp', () => new THREE.BoxGeometry(0.236, 0.008, 0.18)),
    pal.gauzePouchMat,
  );
  crimp.position.set(-0.045, 0.005, -0.015);
  crimp.rotation.y = -0.18;

  // Main sterile rolled cotton gauze bandage resting on top/edge of pouch (bottom touches pouch/ground)
  const rollGeo = getGeo('bnd_roll_main', () => {
    const g = new THREE.CylinderGeometry(0.052, 0.052, 0.145, 16);
    g.rotateZ(Math.PI / 2);
    return g;
  });
  const coreGeo = getGeo('bnd_roll_core', () => {
    const g = new THREE.CylinderGeometry(0.018, 0.018, 0.148, 12);
    g.rotateZ(Math.PI / 2);
    return g;
  });
  const clipBandGeo = getGeo('bnd_clip_band', () => {
    const g = new THREE.CylinderGeometry(0.0535, 0.0535, 0.032, 16);
    g.rotateZ(Math.PI / 2);
    return g;
  });

  const roll1 = new THREE.Group();
  roll1.position.set(0.09, 0.052, 0.045);
  roll1.rotation.y = 0.55;
  roll1.add(
    new THREE.Mesh(rollGeo, pal.gauzeMat),
    new THREE.Mesh(coreGeo, pal.cardboardCoreMat),
    new THREE.Mesh(clipBandGeo, pal.medCrossEmeraldMat),
  );

  // Unrolled gauze tail resting flush on ground from roll1
  const gauzeTail = new THREE.Mesh(
    getGeo('bnd_tail', () => new THREE.BoxGeometry(0.11, 0.004, 0.09)),
    pal.gauzeMat,
  );
  gauzeTail.position.set(0.135, 0.002, 0.105);
  gauzeTail.rotation.y = 0.55;

  // Second compact gauze bandage roll angled beside pouch (bottom at y = 0)
  const roll2Geo = getGeo('bnd_roll_sub', () => {
    const g = new THREE.CylinderGeometry(0.04, 0.04, 0.115, 16);
    g.rotateZ(Math.PI / 2);
    return g;
  });
  const core2Geo = getGeo('bnd_core_sub', () => {
    const g = new THREE.CylinderGeometry(0.014, 0.014, 0.118, 12);
    g.rotateZ(Math.PI / 2);
    return g;
  });
  const roll2 = new THREE.Group();
  roll2.position.set(-0.085, 0.04, 0.095);
  roll2.rotation.y = -0.45;
  roll2.add(
    new THREE.Mesh(roll2Geo, pal.gauzeMat),
    new THREE.Mesh(core2Geo, pal.cardboardCoreMat),
  );

  root.add(pouch, crimp, roll1, gauzeTail, roll2);
  addShadows(root);
  return root;
}

function buildMedKitModel(pal: GroundLootPbrPalette): THREE.Group {
  const root = new THREE.Group();
  addContactShadow(root, 0.54, 0.42, pal);

  // Realistic Tactical First-Aid Trauma Bag / Medical Supply Case (bottom at y = 0)
  const lowerBody = new THREE.Mesh(
    getGeo('mk_lower', () => new THREE.BoxGeometry(0.37, 0.115, 0.25)),
    pal.medkitBagMat,
  );
  lowerBody.position.set(0, 0.0575, 0);

  // Contoured upper clam lid
  const upperBody = new THREE.Mesh(
    getGeo('mk_upper', () => new THREE.BoxGeometry(0.35, 0.055, 0.232)),
    pal.medkitBagMat,
  );
  upperBody.position.set(0, 0.142, 0);

  // Reinforced zippered center seam welt
  const zipperSeam = new THREE.Mesh(
    getGeo('mk_seam', () => new THREE.BoxGeometry(0.378, 0.02, 0.258)),
    pal.medkitTrimMat,
  );
  zipperSeam.position.set(0, 0.115, 0);

  // Protective corner bumper pads at base
  const footGeo = getGeo('mk_foot', () => new THREE.BoxGeometry(0.045, 0.016, 0.045));
  for (const fx of [-0.155, 0.155]) {
    for (const fz of [-0.098, 0.098]) {
      const foot = new THREE.Mesh(footGeo, pal.strapNylonMat);
      foot.position.set(fx, 0.008, fz);
      root.add(foot);
    }
  }

  // Front zippered trauma pocket
  const frontPocket = new THREE.Mesh(
    getGeo('mk_pocket', () => new THREE.BoxGeometry(0.25, 0.088, 0.036)),
    pal.medkitTrimMat,
  );
  frontPocket.position.set(0, 0.054, 0.132);

  // Top Velcro Medical Cross Patch (white square backing + crisp red/emerald cross)
  const topPatch = new THREE.Mesh(
    getGeo('mk_top_patch', () => new THREE.BoxGeometry(0.125, 0.008, 0.125)),
    pal.medCrossWhiteMat,
  );
  topPatch.position.set(0, 0.172, 0);

  const crossBarA = new THREE.Mesh(
    getGeo('mk_cross_a', () => new THREE.BoxGeometry(0.086, 0.012, 0.026)),
    pal.medCrossRedMat,
  );
  crossBarA.position.set(0, 0.174, 0);

  const crossBarB = new THREE.Mesh(
    getGeo('mk_cross_b', () => new THREE.BoxGeometry(0.026, 0.012, 0.086)),
    pal.medCrossRedMat,
  );
  crossBarB.position.set(0, 0.174, 0);

  // Front pocket medical emblem
  const frontCrossH = new THREE.Mesh(
    getGeo('mk_fcross_h', () => new THREE.BoxGeometry(0.068, 0.02, 0.008)),
    pal.medCrossWhiteMat,
  );
  frontCrossH.position.set(0, 0.058, 0.152);
  const frontCrossV = new THREE.Mesh(
    getGeo('mk_fcross_v', () => new THREE.BoxGeometry(0.02, 0.068, 0.008)),
    pal.medCrossWhiteMat,
  );
  frontCrossV.position.set(0, 0.058, 0.152);

  // Twin arched nylon webbing carry handles on top
  const handleGeo = getGeo('mk_handle', () => new THREE.TorusGeometry(0.062, 0.011, 8, 16, Math.PI));
  for (const hz of [-0.072, 0.072]) {
    const h = new THREE.Mesh(handleGeo, pal.strapNylonMat);
    h.position.set(0, 0.168, hz);
    root.add(h);
  }

  // Side compression straps & buckles + tucked trauma gauze roll on right flank
  const strapGeo = getGeo('mk_side_strap', () => new THREE.BoxGeometry(0.024, 0.12, 0.256));
  for (const sx of [-0.12, 0.12]) {
    const strap = new THREE.Mesh(strapGeo, pal.strapNylonMat);
    strap.position.set(sx, 0.076, 0);
    root.add(strap);
  }

  const sideGauze = new THREE.Mesh(
    getGeo('mk_side_gauze', () => {
      const g = new THREE.CylinderGeometry(0.028, 0.028, 0.12, 12);
      g.rotateX(Math.PI / 2);
      return g;
    }),
    pal.gauzeMat,
  );
  sideGauze.position.set(0.2, 0.055, 0);

  const sideLoop = new THREE.Mesh(
    getGeo('mk_side_loop', () => new THREE.BoxGeometry(0.062, 0.026, 0.036)),
    pal.strapNylonMat,
  );
  sideLoop.position.set(0.195, 0.055, 0);

  root.add(
    lowerBody,
    upperBody,
    zipperSeam,
    frontPocket,
    topPatch,
    crossBarA,
    crossBarB,
    frontCrossH,
    frontCrossV,
    sideGauze,
    sideLoop,
  );
  addShadows(root);
  return root;
}

function buildSpecialAdrenalineModel(pal: GroundLootPbrPalette): THREE.Group {
  const root = new THREE.Group();
  addContactShadow(root, 0.42, 0.28, pal);

  // Open medical hard shell injector tray resting on ground (bottom = 0)
  const caseBase = new THREE.Mesh(
    getGeo('adr_case', () => new THREE.BoxGeometry(0.28, 0.038, 0.135)),
    pal.darkPolymerMat,
  );
  caseBase.position.set(0, 0.019, 0);

  const foamInsert = new THREE.Mesh(
    getGeo('adr_foam', () => new THREE.BoxGeometry(0.256, 0.01, 0.114)),
    pal.foamMat,
  );
  foamInsert.position.set(0, 0.037, 0);

  // Auto-injector syringe resting inside the cradle
  const barrel = new THREE.Mesh(
    getGeo('adr_barrel', () => {
      const g = new THREE.CylinderGeometry(0.018, 0.018, 0.13, 12);
      g.rotateZ(Math.PI / 2);
      return g;
    }),
    pal.syringeSerumMat,
  );
  barrel.position.set(0.01, 0.052, 0);

  const collar = new THREE.Mesh(
    getGeo('adr_collar', () => {
      const g = new THREE.CylinderGeometry(0.022, 0.022, 0.026, 12);
      g.rotateZ(Math.PI / 2);
      return g;
    }),
    pal.gunmetalMat,
  );
  collar.position.set(-0.055, 0.052, 0);

  const plunger = new THREE.Mesh(
    getGeo('adr_plunger', () => {
      const g = new THREE.CylinderGeometry(0.008, 0.008, 0.048, 10);
      g.rotateZ(Math.PI / 2);
      return g;
    }),
    pal.nickelMat,
  );
  plunger.position.set(-0.09, 0.052, 0);

  const needleGuard = new THREE.Mesh(
    getGeo('adr_guard', () => {
      const g = new THREE.CylinderGeometry(0.007, 0.014, 0.035, 10);
      g.rotateZ(-Math.PI / 2);
      return g;
    }),
    pal.nickelMat,
  );
  needleGuard.position.set(0.088, 0.052, 0);

  const medCrossH = new THREE.Mesh(
    getGeo('adr_cross_h', () => new THREE.BoxGeometry(0.038, 0.008, 0.012)),
    pal.medCrossEmeraldMat,
  );
  medCrossH.position.set(0.08, 0.04, 0.042);
  const medCrossV = new THREE.Mesh(
    getGeo('adr_cross_v', () => new THREE.BoxGeometry(0.012, 0.008, 0.038)),
    pal.medCrossEmeraldMat,
  );
  medCrossV.position.set(0.08, 0.04, 0.042);

  root.add(caseBase, foamInsert, barrel, collar, plunger, needleGuard, medCrossH, medCrossV);
  addShadows(root);
  return root;
}

function buildSupplyPouchModel(pal: GroundLootPbrPalette): THREE.Group {
  const root = new THREE.Group();
  addContactShadow(root, 0.48, 0.38, pal);

  // Rugged tactical Cordura ammo & utility supply pack resting on ground (bottom = 0)
  const mainPack = new THREE.Mesh(
    getGeo('sup_pack', () => new THREE.BoxGeometry(0.3, 0.145, 0.19)),
    pal.supplyPouchMat,
  );
  mainPack.position.set(0, 0.0725, 0);

  const topFlap = new THREE.Mesh(
    getGeo('sup_flap', () => new THREE.BoxGeometry(0.31, 0.032, 0.2)),
    pal.medkitTrimMat,
  );
  topFlap.position.set(0, 0.148, 0);

  const buckleGeo = getGeo('sup_buckle', () => new THREE.BoxGeometry(0.038, 0.065, 0.022));
  for (const bx of [-0.08, 0.08]) {
    const b = new THREE.Mesh(buckleGeo, pal.strapNylonMat);
    b.position.set(bx, 0.115, 0.1);
    root.add(b);
  }

  // Elastic shell/cartridge band across front with 5 brass rifle rounds
  const band = new THREE.Mesh(
    getGeo('sup_band', () => new THREE.BoxGeometry(0.24, 0.026, 0.016)),
    pal.strapNylonMat,
  );
  band.position.set(0, 0.062, 0.102);

  const upRoundCase = getGeo('sup_rcase', () => new THREE.CylinderGeometry(0.0075, 0.008, 0.048, 8));
  const upRoundTip = getGeo('sup_rtip', () => new THREE.ConeGeometry(0.007, 0.022, 8));
  for (let i = -2; i <= 2; i++) {
    const c = new THREE.Mesh(upRoundCase, pal.brassMat);
    c.position.set(i * 0.042, 0.064, 0.112);
    const t = new THREE.Mesh(upRoundTip, pal.copperMat);
    t.position.set(i * 0.042, 0.098, 0.112);
    root.add(c, t);
  }

  root.add(mainPack, topFlap, band);
  addShadows(root);
  return root;
}

function buildFreshModelForId(id: GroundLootModelId): THREE.Group {
  const pal = getPalette();
  switch (id) {
    case 'ammo_ar':
      return buildAmmoArModel(pal);
    case 'ammo_smg':
      return buildAmmoSmgModel(pal);
    case 'ammo_shotgun':
      return buildAmmoShotgunModel(pal);
    case 'ammo_sniper':
      return buildAmmoSniperModel(pal);
    case 'ammo_pistol':
      return buildAmmoPistolModel(pal);
    case 'med_bandage':
      return buildMedBandageModel(pal);
    case 'med_kit':
      return buildMedKitModel(pal);
    case 'special_adrenaline':
      return buildSpecialAdrenalineModel(pal);
    case 'utility_ammo_pouch':
      return buildSupplyPouchModel(pal);
  }
}

/**
 * Instantiates a realistic, multi-part PBR ground loot 3D assembly whose bottom
 * rests flush at local y = 0. Shared geometries/materials/textures are cached statically.
 */
export function instantiateGroundLootModel(itemId: GroundLootModelId): THREE.Group {
  let proto = cachedPrototypes.get(itemId);
  if (!proto) {
    proto = buildFreshModelForId(itemId);
    // Guarantee flush ground resting baseline (min.y === 0) across all meshes
    proto.updateMatrixWorld(true);
    const bounds = new THREE.Box3();
    proto.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      // Ignore the soft contact shadow plane at y = 0.002 when checking physical hull base
      if (mesh.geometry === cachedGeometries.get('loot_contact_shadow')) return;
      mesh.updateWorldMatrix(true, false);
      bounds.expandByObject(mesh);
    });
    if (!bounds.isEmpty() && Math.abs(bounds.min.y) > 0.0005) {
      const shiftY = -bounds.min.y;
      for (const child of proto.children) {
        const mesh = child as THREE.Mesh;
        if (mesh.isMesh && mesh.geometry === cachedGeometries.get('loot_contact_shadow')) {
          continue;
        }
        child.position.y += shiftY;
      }
    }
    cachedPrototypes.set(itemId, proto);
  }
  return proto.clone();
}
