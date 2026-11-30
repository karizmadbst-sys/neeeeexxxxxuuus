import * as THREE from 'three';
import type { AssetManager } from '../core/AssetManager';
import type { BiomeType } from './IMapSystem';

export type ArchitecturalTextureKind =
  | 'masonry'
  | 'concrete'
  | 'plaster'
  | 'wood'
  | 'metal'
  | 'roofTile'
  | 'floorTile'
  | 'fabric';

export interface ArchitecturalTextureSet {
  map: THREE.CanvasTexture | null;
  roughnessMap: THREE.CanvasTexture | null;
  bumpMap: THREE.CanvasTexture | null;
}

export interface BuildingPbrLibrary {
  textures: Record<ArchitecturalTextureKind, ArchitecturalTextureSet>;
  dispose: () => void;
}

function seededNoise(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s * 1664525 + 1013904223) | 0;
    return ((s >>> 0) % 100000) / 100000;
  };
}

function makeCanvas(size: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return c;
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.max(1, anisotropy);
  tex.needsUpdate = true;
  return tex;
}

function paintBrickMasonry(
  cCtx: CanvasRenderingContext2D,
  rCtx: CanvasRenderingContext2D | null,
  bCtx: CanvasRenderingContext2D | null,
  size: number,
  biome: BiomeType,
): void {
  const rand = seededNoise(104729);
  // Mortar bed
  cCtx.fillStyle = biome === 'desert' ? '#c8b8a4' : '#b8bec5';
  cCtx.fillRect(0, 0, size, size);
  if (rCtx) {
    rCtx.fillStyle = 'rgb(232,232,232)';
    rCtx.fillRect(0, 0, size, size);
  }
  if (bCtx) {
    bCtx.fillStyle = 'rgb(64,64,64)';
    bCtx.fillRect(0, 0, size, size);
  }

  const rows = 10;
  const cols = 5;
  const rowH = size / rows;
  const colW = size / cols;
  const gap = Math.max(2, Math.round(size / 140));

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * colW + offset;
      const y = r * rowH;
      const shade = 216 + Math.floor((rand() - 0.5) * 32);
      const warmShift = Math.floor((rand() - 0.5) * 12);
      cCtx.fillStyle = `rgb(${Math.min(255, shade + warmShift)},${shade},${Math.max(160, shade - warmShift)})`;
      cCtx.fillRect(x + gap, y + gap, colW - gap * 2, rowH - gap * 2);

      // Subtle top edge highlight & bottom edge lip for 3D course relief
      cCtx.fillStyle = 'rgba(255,255,255,0.12)';
      cCtx.fillRect(x + gap, y + gap, colW - gap * 2, Math.max(1, gap));
      cCtx.fillStyle = 'rgba(0,0,0,0.14)';
      cCtx.fillRect(x + gap, y + rowH - gap * 2, colW - gap * 2, Math.max(1, gap));

      if (rCtx) {
        const rv = 188 + Math.floor((rand() - 0.5) * 34);
        rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
        rCtx.fillRect(x + gap, y + gap, colW - gap * 2, rowH - gap * 2);
      }
      if (bCtx) {
        const bv = 178 + Math.floor((rand() - 0.5) * 28);
        bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
        bCtx.fillRect(x + gap, y + gap, colW - gap * 2, rowH - gap * 2);
      }
    }
  }

  // Fine mineral grain & weathering speckles
  const speckCount = size >= 512 ? 3200 : 1200;
  for (let i = 0; i < speckCount; i++) {
    const px = Math.floor(rand() * size);
    const py = Math.floor(rand() * size);
    const sz = rand() > 0.85 ? 2 : 1;
    cCtx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.07)';
    cCtx.fillRect(px, py, sz, sz);
    if (bCtx) {
      bCtx.fillStyle = rand() > 0.5 ? 'rgba(230,230,230,0.18)' : 'rgba(90,90,90,0.18)';
      bCtx.fillRect(px, py, sz, sz);
    }
  }

  // Subtle vertical rain/dust weathering streaks
  for (let s = 0; s < 14; s++) {
    const sx = Math.floor(rand() * size);
    const sy = Math.floor(rand() * size * 0.5);
    const sh = Math.floor((0.2 + rand() * 0.45) * size);
    const sw = 2 + Math.floor(rand() * 5);
    const grad = cCtx.createLinearGradient(sx, sy, sx, sy + sh);
    grad.addColorStop(0, 'rgba(20,18,16,0.08)');
    grad.addColorStop(1, 'rgba(20,18,16,0)');
    cCtx.fillStyle = grad;
    cCtx.fillRect(sx, sy, sw, sh);
  }
}

function paintConcrete(
  cCtx: CanvasRenderingContext2D,
  rCtx: CanvasRenderingContext2D | null,
  bCtx: CanvasRenderingContext2D | null,
  size: number,
): void {
  const rand = seededNoise(209715);
  cCtx.fillStyle = '#dcdcdc';
  cCtx.fillRect(0, 0, size, size);
  if (rCtx) {
    rCtx.fillStyle = 'rgb(208,208,208)';
    rCtx.fillRect(0, 0, size, size);
  }
  if (bCtx) {
    bCtx.fillStyle = 'rgb(138,138,138)';
    bCtx.fillRect(0, 0, size, size);
  }

  // Architectural formwork panel seams (2x2 cast panels)
  const panels = 2;
  const pSize = size / panels;
  for (let py = 0; py < panels; py++) {
    for (let px = 0; px < panels; px++) {
      const v = 218 + Math.floor((rand() - 0.5) * 14);
      cCtx.fillStyle = `rgb(${v},${v},${v})`;
      cCtx.fillRect(px * pSize + 2, py * pSize + 2, pSize - 4, pSize - 4);
      cCtx.strokeStyle = 'rgba(0,0,0,0.18)';
      cCtx.lineWidth = Math.max(1.5, size / 220);
      cCtx.strokeRect(px * pSize + 1, py * pSize + 1, pSize - 2, pSize - 2);

      if (bCtx) {
        bCtx.strokeStyle = 'rgb(75,75,75)';
        bCtx.lineWidth = Math.max(2, size / 180);
        bCtx.strokeRect(px * pSize + 1, py * pSize + 1, pSize - 2, pSize - 2);
      }

      // Formwork tie-rod holes in each corner
      const inset = pSize * 0.14;
      const holes = [
        [px * pSize + inset, py * pSize + inset],
        [(px + 1) * pSize - inset, py * pSize + inset],
        [px * pSize + inset, (py + 1) * pSize - inset],
        [(px + 1) * pSize - inset, (py + 1) * pSize - inset],
      ];
      for (const [hx, hy] of holes) {
        const rad = Math.max(2, size * 0.011);
        cCtx.fillStyle = 'rgba(40,40,40,0.34)';
        cCtx.beginPath();
        cCtx.arc(hx, hy, rad, 0, Math.PI * 2);
        cCtx.fill();
        if (bCtx) {
          bCtx.fillStyle = 'rgb(52,52,52)';
          bCtx.beginPath();
          bCtx.arc(hx, hy, rad, 0, Math.PI * 2);
          bCtx.fill();
        }
      }
    }
  }

  // Mottled concrete aggregate & subtle pitting
  const blotches = size >= 512 ? 360 : 160;
  for (let i = 0; i < blotches; i++) {
    const bx = rand() * size;
    const by = rand() * size;
    const br = 4 + rand() * (size * 0.045);
    cCtx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.045)';
    cCtx.beginPath();
    cCtx.arc(bx, by, br, 0, Math.PI * 2);
    cCtx.fill();
    if (rCtx) {
      const rv = 175 + Math.floor(rand() * 60);
      rCtx.fillStyle = `rgba(${rv},${rv},${rv},0.22)`;
      rCtx.beginPath();
      rCtx.arc(bx, by, br, 0, Math.PI * 2);
      rCtx.fill();
    }
  }

  const grit = size >= 512 ? 2400 : 900;
  for (let i = 0; i < grit; i++) {
    const gx = Math.floor(rand() * size);
    const gy = Math.floor(rand() * size);
    cCtx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
    cCtx.fillRect(gx, gy, 1.5, 1.5);
    if (bCtx) {
      bCtx.fillStyle = rand() > 0.5 ? 'rgb(168,168,168)' : 'rgb(108,108,108)';
      bCtx.fillRect(gx, gy, 1.5, 1.5);
    }
  }
}

function paintPlaster(
  cCtx: CanvasRenderingContext2D,
  rCtx: CanvasRenderingContext2D | null,
  bCtx: CanvasRenderingContext2D | null,
  size: number,
): void {
  const rand = seededNoise(31337);
  cCtx.fillStyle = '#f2f2f2';
  cCtx.fillRect(0, 0, size, size);
  if (rCtx) {
    rCtx.fillStyle = 'rgb(228,228,228)';
    rCtx.fillRect(0, 0, size, size);
  }
  if (bCtx) {
    bCtx.fillStyle = 'rgb(132,132,132)';
    bCtx.fillRect(0, 0, size, size);
  }

  // Delicate architectural plaster trowel swirls & subtle drywall grain
  const strokes = size >= 512 ? 320 : 140;
  for (let i = 0; i < strokes; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const rad = 6 + rand() * (size * 0.05);
    cCtx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.03)';
    cCtx.beginPath();
    cCtx.arc(px, py, rad, 0, Math.PI * 2);
    cCtx.fill();
    if (bCtx) {
      bCtx.fillStyle = rand() > 0.5 ? 'rgba(155,155,155,0.16)' : 'rgba(112,112,112,0.16)';
      bCtx.beginPath();
      bCtx.arc(px, py, rad * 0.7, 0, Math.PI * 2);
      bCtx.fill();
    }
  }
}

function paintWoodPlanks(
  cCtx: CanvasRenderingContext2D,
  rCtx: CanvasRenderingContext2D | null,
  bCtx: CanvasRenderingContext2D | null,
  size: number,
): void {
  const rand = seededNoise(448811);
  cCtx.fillStyle = '#e4e0da';
  cCtx.fillRect(0, 0, size, size);
  if (rCtx) {
    rCtx.fillStyle = 'rgb(172,172,172)';
    rCtx.fillRect(0, 0, size, size);
  }
  if (bCtx) {
    bCtx.fillStyle = 'rgb(142,142,142)';
    bCtx.fillRect(0, 0, size, size);
  }

  const planks = 8;
  const pH = size / planks;
  for (let p = 0; p < planks; p++) {
    const y0 = p * pH;
    const base = 216 + Math.floor((rand() - 0.5) * 26);
    cCtx.fillStyle = `rgb(${base},${base - 2},${base - 5})`;
    cCtx.fillRect(0, y0 + 1, size, pH - 2);

    // Plank longitudinal groove
    cCtx.fillStyle = 'rgba(0,0,0,0.22)';
    cCtx.fillRect(0, y0, size, 2);
    if (rCtx) {
      const rv = 152 + Math.floor((rand() - 0.5) * 28);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(0, y0 + 2, size, pH - 3);
      rCtx.fillStyle = 'rgb(235,235,235)';
      rCtx.fillRect(0, y0, size, 2);
    }
    if (bCtx) {
      bCtx.fillStyle = 'rgb(60,60,60)';
      bCtx.fillRect(0, y0, size, 2);
    }

    // Staggered plank end joint
    const jointX = Math.floor(((p * 0.37 + 0.19) % 1) * size);
    cCtx.fillStyle = 'rgba(0,0,0,0.2)';
    cCtx.fillRect(jointX, y0, 2, pH);
    if (bCtx) {
      bCtx.fillStyle = 'rgb(65,65,65)';
      bCtx.fillRect(jointX, y0, 2, pH);
    }

    // Wood grain fibers
    const fibers = 14;
    for (let g = 0; g < fibers; g++) {
      const gy = y0 + 3 + rand() * (pH - 6);
      cCtx.fillStyle = g % 2 === 0 ? 'rgba(0,0,0,0.065)' : 'rgba(255,255,255,0.05)';
      cCtx.fillRect(0, gy, size, 1.2);
      if (bCtx) {
        bCtx.fillStyle = g % 2 === 0 ? 'rgba(110,110,110,0.25)' : 'rgba(170,170,170,0.2)';
        bCtx.fillRect(0, gy, size, 1.2);
      }
    }
  }
}

function paintArchitecturalMetal(
  cCtx: CanvasRenderingContext2D,
  rCtx: CanvasRenderingContext2D | null,
  bCtx: CanvasRenderingContext2D | null,
  size: number,
): void {
  const rand = seededNoise(99103);
  cCtx.fillStyle = '#e5e8ec';
  cCtx.fillRect(0, 0, size, size);
  if (rCtx) {
    rCtx.fillStyle = 'rgb(84,84,84)';
    rCtx.fillRect(0, 0, size, size);
  }
  if (bCtx) {
    bCtx.fillStyle = 'rgb(135,135,135)';
    bCtx.fillRect(0, 0, size, size);
  }

  // Brushed horizontal micro-grain
  for (let y = 0; y < size; y += 2) {
    const alpha = 0.03 + rand() * 0.035;
    cCtx.fillStyle = rand() > 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`;
    cCtx.fillRect(0, y, size, 1);
  }

  // Architectural cladding seam panels & rivets
  const step = size / 4;
  for (let py = 0; py < 4; py++) {
    for (let px = 0; px < 4; px++) {
      const x = px * step;
      const y = py * step;
      cCtx.strokeStyle = 'rgba(0,0,0,0.24)';
      cCtx.lineWidth = Math.max(1.5, size / 240);
      cCtx.strokeRect(x + 1, y + 1, step - 2, step - 2);
      if (rCtx) {
        const rv = 76 + Math.floor(rand() * 28);
        rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
        rCtx.fillRect(x + 2, y + 2, step - 4, step - 4);
      }
      if (bCtx) {
        bCtx.strokeStyle = 'rgb(70,70,70)';
        bCtx.lineWidth = Math.max(2, size / 220);
        bCtx.strokeRect(x + 1, y + 1, step - 2, step - 2);
      }
      // Corner rivets
      const rOff = step * 0.1;
      for (const [rx, ry] of [
        [x + rOff, y + rOff],
        [x + step - rOff, y + rOff],
        [x + rOff, y + step - rOff],
        [x + step - rOff, y + step - rOff],
      ]) {
        cCtx.fillStyle = 'rgba(255,255,255,0.28)';
        cCtx.beginPath();
        cCtx.arc(rx, ry, Math.max(1.5, size * 0.007), 0, Math.PI * 2);
        cCtx.fill();
        if (bCtx) {
          bCtx.fillStyle = 'rgb(210,210,210)';
          bCtx.beginPath();
          bCtx.arc(rx, ry, Math.max(1.5, size * 0.007), 0, Math.PI * 2);
          bCtx.fill();
        }
      }
    }
  }
}

function paintRoofTile(
  cCtx: CanvasRenderingContext2D,
  rCtx: CanvasRenderingContext2D | null,
  bCtx: CanvasRenderingContext2D | null,
  size: number,
): void {
  const rand = seededNoise(77512);
  cCtx.fillStyle = '#cfcfcf';
  cCtx.fillRect(0, 0, size, size);
  if (rCtx) {
    rCtx.fillStyle = 'rgb(190,190,190)';
    rCtx.fillRect(0, 0, size, size);
  }
  if (bCtx) {
    bCtx.fillStyle = 'rgb(120,120,120)';
    bCtx.fillRect(0, 0, size, size);
  }

  const rows = 8;
  const cols = 6;
  const rowH = size / rows;
  const colW = size / cols;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * colW + off;
      const y = r * rowH;
      const v = 205 + Math.floor((rand() - 0.5) * 32);
      cCtx.fillStyle = `rgb(${v},${v},${v})`;
      cCtx.fillRect(x + 1, y + 1, colW - 2, rowH - 3);
      // Shingle overlap shadow at bottom of each course
      cCtx.fillStyle = 'rgba(0,0,0,0.28)';
      cCtx.fillRect(x, y + rowH - 3, colW, 3);
      cCtx.fillStyle = 'rgba(255,255,255,0.14)';
      cCtx.fillRect(x + 1, y + 1, colW - 2, 2);

      if (bCtx) {
        const g = bCtx.createLinearGradient(x, y, x, y + rowH);
        g.addColorStop(0, 'rgb(105,105,105)');
        g.addColorStop(0.85, 'rgb(195,195,195)');
        g.addColorStop(1, 'rgb(55,55,55)');
        bCtx.fillStyle = g;
        bCtx.fillRect(x + 1, y, colW - 2, rowH);
      }
      if (rCtx) {
        const rv = 175 + Math.floor((rand() - 0.5) * 35);
        rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
        rCtx.fillRect(x + 1, y + 1, colW - 2, rowH - 2);
      }
    }
  }
}

function paintFloorTile(
  cCtx: CanvasRenderingContext2D,
  rCtx: CanvasRenderingContext2D | null,
  bCtx: CanvasRenderingContext2D | null,
  size: number,
): void {
  const rand = seededNoise(66194);
  // Grout background
  cCtx.fillStyle = '#a8a8a8';
  cCtx.fillRect(0, 0, size, size);
  if (rCtx) {
    rCtx.fillStyle = 'rgb(225,225,225)';
    rCtx.fillRect(0, 0, size, size);
  }
  if (bCtx) {
    bCtx.fillStyle = 'rgb(70,70,70)';
    bCtx.fillRect(0, 0, size, size);
  }

  const grid = 4;
  const cell = size / grid;
  const grout = Math.max(2, Math.round(size / 130));
  for (let y = 0; y < grid; y++) {
    for (let x = 0; x < grid; x++) {
      const shade = 228 + Math.floor((rand() - 0.5) * 18);
      cCtx.fillStyle = `rgb(${shade},${shade},${shade})`;
      cCtx.fillRect(x * cell + grout, y * cell + grout, cell - grout * 2, cell - grout * 2);

      // Subtle marble/ceramic vein mottling inside tile
      for (let m = 0; m < 6; m++) {
        const mx = x * cell + grout + rand() * (cell - grout * 2);
        const my = y * cell + grout + rand() * (cell - grout * 2);
        cCtx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.05)';
        cCtx.beginPath();
        cCtx.arc(mx, my, cell * 0.14, 0, Math.PI * 2);
        cCtx.fill();
      }

      if (rCtx) {
        // Glossy ceramic/stone surface vs matte grout (makes indoor tiles reflect naturally!)
        const rv = 72 + Math.floor(rand() * 24);
        rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
        rCtx.fillRect(x * cell + grout, y * cell + grout, cell - grout * 2, cell - grout * 2);
      }
      if (bCtx) {
        bCtx.fillStyle = 'rgb(168,168,168)';
        bCtx.fillRect(x * cell + grout, y * cell + grout, cell - grout * 2, cell - grout * 2);
      }
    }
  }
}

function paintFabric(
  cCtx: CanvasRenderingContext2D,
  rCtx: CanvasRenderingContext2D | null,
  bCtx: CanvasRenderingContext2D | null,
  size: number,
): void {
  cCtx.fillStyle = '#ececec';
  cCtx.fillRect(0, 0, size, size);
  if (rCtx) {
    rCtx.fillStyle = 'rgb(236,236,236)';
    rCtx.fillRect(0, 0, size, size);
  }
  if (bCtx) {
    bCtx.fillStyle = 'rgb(128,128,128)';
    bCtx.fillRect(0, 0, size, size);
  }
  const step = Math.max(3, Math.round(size / 64));
  for (let y = 0; y < size; y += step) {
    cCtx.fillStyle = (y / step) % 2 === 0 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.04)';
    cCtx.fillRect(0, y, size, 1);
    if (bCtx) {
      bCtx.fillStyle = (y / step) % 2 === 0 ? 'rgb(112,112,112)' : 'rgb(148,148,148)';
      bCtx.fillRect(0, y, size, 1);
    }
  }
  for (let x = 0; x < size; x += step) {
    cCtx.fillStyle = (x / step) % 2 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.04)';
    cCtx.fillRect(x, 0, 1, size);
  }
}

export function createBuildingPbrLibrary(
  biome: BiomeType,
  assetManager?: AssetManager,
  compactTextures = false,
  skipDetailMaps = false,
): BuildingPbrLibrary {
  const size = compactTextures ? 256 : 512;
  const anisotropy = assetManager ? Math.min(8, Math.max(1, assetManager.getMaxAnisotropy())) : 4;
  const owned: THREE.CanvasTexture[] = [];

  const buildKind = (kind: ArchitecturalTextureKind): ArchitecturalTextureSet => {
    const cCanvas = makeCanvas(size);
    if (!cCanvas) {
      return { map: null, roughnessMap: null, bumpMap: null };
    }
    const rCanvas = skipDetailMaps ? null : makeCanvas(size);
    const bCanvas = skipDetailMaps ? null : makeCanvas(size);

    const cCtx = cCanvas.getContext('2d')!;
    const rCtx = rCanvas ? rCanvas.getContext('2d')! : null;
    const bCtx = bCanvas ? bCanvas.getContext('2d')! : null;

    switch (kind) {
      case 'masonry':
        paintBrickMasonry(cCtx, rCtx, bCtx, size, biome);
        break;
      case 'concrete':
        paintConcrete(cCtx, rCtx, bCtx, size);
        break;
      case 'plaster':
        paintPlaster(cCtx, rCtx, bCtx, size);
        break;
      case 'wood':
        paintWoodPlanks(cCtx, rCtx, bCtx, size);
        break;
      case 'metal':
        paintArchitecturalMetal(cCtx, rCtx, bCtx, size);
        break;
      case 'roofTile':
        paintRoofTile(cCtx, rCtx, bCtx, size);
        break;
      case 'floorTile':
        paintFloorTile(cCtx, rCtx, bCtx, size);
        break;
      case 'fabric':
        paintFabric(cCtx, rCtx, bCtx, size);
        break;
    }

    const map = finalizeTexture(cCanvas, true, anisotropy);
    owned.push(map);
    const roughnessMap = rCanvas ? finalizeTexture(rCanvas, false, anisotropy) : null;
    if (roughnessMap) owned.push(roughnessMap);
    const bumpMap = bCanvas ? finalizeTexture(bCanvas, false, anisotropy) : null;
    if (bumpMap) owned.push(bumpMap);

    return { map, roughnessMap, bumpMap };
  };

  const textures: Record<ArchitecturalTextureKind, ArchitecturalTextureSet> = {
    masonry: buildKind('masonry'),
    concrete: buildKind('concrete'),
    plaster: buildKind('plaster'),
    wood: buildKind('wood'),
    metal: buildKind('metal'),
    roofTile: buildKind('roofTile'),
    floorTile: buildKind('floorTile'),
    fabric: buildKind('fabric'),
  };

  return {
    textures,
    dispose: () => {
      for (const tex of owned) tex.dispose();
      owned.length = 0;
    },
  };
}
