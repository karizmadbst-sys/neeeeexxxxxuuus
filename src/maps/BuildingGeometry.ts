import * as THREE from 'three';

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const BOX_POS = UNIT_BOX.attributes.position.array as Float32Array;
const BOX_NORM = UNIT_BOX.attributes.normal.array as Float32Array;
const BOX_INDEX = UNIT_BOX.index!.array;
const BOX_VERT_COUNT = 24;
const BOX_INDEX_COUNT = 36;

const UNIT_CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 10, 1);
const CYL_POS = UNIT_CYL.attributes.position.array as Float32Array;
const CYL_NORM = UNIT_CYL.attributes.normal.array as Float32Array;
const CYL_UV = UNIT_CYL.attributes.uv.array as Float32Array;
const CYL_INDEX = UNIT_CYL.index!.array;
const CYL_VERT_COUNT = UNIT_CYL.attributes.position.count;
const CYL_INDEX_COUNT = UNIT_CYL.index!.count;

function createUnitGablePrism(): THREE.BufferGeometry {
  // Centered unit prism: width=1 (-0.5..0.5 on X), height=1 (-0.5..0.5 on Y), depth=1 (-0.5..0.5 on Z)
  // Ridge runs along Z at x=0, y=0.5; base at y=-0.5
  const shape = new THREE.Shape();
  shape.moveTo(-0.5, -0.5);
  shape.lineTo(0.5, -0.5);
  shape.lineTo(0, 0.5);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 1,
    bevelEnabled: false,
    steps: 1,
  });
  geo.translate(0, 0, -0.5);
  geo.computeVertexNormals();
  return geo;
}

function createUnitWedge(): THREE.BufferGeometry {
  // Sloped wedge along +Z -> -Z: full height at -Z (z=-0.5), tapered to 0 at +Z (z=+0.5)
  const shape = new THREE.Shape();
  shape.moveTo(-0.5, -0.5);
  shape.lineTo(0.5, -0.5);
  shape.lineTo(-0.5, 0.5);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 1,
    bevelEnabled: false,
    steps: 1,
  });
  geo.translate(0, 0, -0.5);
  geo.rotateY(-Math.PI * 0.5);
  geo.computeVertexNormals();
  return geo;
}

const UNIT_PRISM = createUnitGablePrism();
const PRISM_POS = UNIT_PRISM.attributes.position.array as Float32Array;
const PRISM_NORM = UNIT_PRISM.attributes.normal.array as Float32Array;
const PRISM_VERT_COUNT = UNIT_PRISM.attributes.position.count;

const UNIT_WEDGE = createUnitWedge();
const WEDGE_POS = UNIT_WEDGE.attributes.position.array as Float32Array;
const WEDGE_NORM = UNIT_WEDGE.attributes.normal.array as Float32Array;
const WEDGE_VERT_COUNT = UNIT_WEDGE.attributes.position.count;

export interface AoShadeOptions {
  /** Multiplier on bottom vertices (sy < 0). Default 0.80 */
  bottomAo?: number;
  /** Multiplier on top vertices (sy > 0). Default 0.94 */
  topAo?: number;
  /** Multiplier on underside face normals (ny < -0.5). Default 0.70 */
  undersideAo?: number;
  /** World meters per texture tile repeat. Default 2.2 */
  uvTileMeters?: number;
}

export class ArchitecturalAccumulator {
  private vertCap: number;
  private idxCap: number;
  private vertCount = 0;
  private indexCount = 0;
  private positions: Float32Array;
  private normals: Float32Array;
  private uvs: Float32Array;
  private colors: Float32Array;
  private indices: Uint32Array;

  constructor(initialBoxes = 64) {
    this.vertCap = initialBoxes * BOX_VERT_COUNT;
    this.idxCap = initialBoxes * BOX_INDEX_COUNT;
    this.positions = new Float32Array(this.vertCap * 3);
    this.normals = new Float32Array(this.vertCap * 3);
    this.uvs = new Float32Array(this.vertCap * 2);
    this.colors = new Float32Array(this.vertCap * 3);
    this.indices = new Uint32Array(this.idxCap);
  }

  get hasGeometry(): boolean {
    return this.vertCount > 0;
  }

  private ensureCapacity(addVerts: number, addIndices: number): void {
    if (this.vertCount + addVerts > this.vertCap) {
      let nextVertCap = this.vertCap * 2;
      while (nextVertCap < this.vertCount + addVerts) nextVertCap *= 2;
      const nextPos = new Float32Array(nextVertCap * 3);
      nextPos.set(this.positions.subarray(0, this.vertCount * 3));
      this.positions = nextPos;

      const nextNorm = new Float32Array(nextVertCap * 3);
      nextNorm.set(this.normals.subarray(0, this.vertCount * 3));
      this.normals = nextNorm;

      const nextUv = new Float32Array(nextVertCap * 2);
      nextUv.set(this.uvs.subarray(0, this.vertCount * 2));
      this.uvs = nextUv;

      const nextCol = new Float32Array(nextVertCap * 3);
      nextCol.set(this.colors.subarray(0, this.vertCount * 3));
      this.colors = nextCol;

      this.vertCap = nextVertCap;
    }

    if (this.indexCount + addIndices > this.idxCap) {
      let nextIdxCap = this.idxCap * 2;
      while (nextIdxCap < this.indexCount + addIndices) nextIdxCap *= 2;
      const nextIdx = new Uint32Array(nextIdxCap);
      nextIdx.set(this.indices.subarray(0, this.indexCount));
      this.indices = nextIdx;
      this.idxCap = nextIdxCap;
    }
  }

  appendBox(
    wx: number,
    wy: number,
    wz: number,
    w: number,
    h: number,
    d: number,
    cosY: number,
    sinY: number,
    r: number,
    g: number,
    b: number,
    includeColor: boolean,
    ao: AoShadeOptions = {},
  ): void {
    this.ensureCapacity(BOX_VERT_COUNT, BOX_INDEX_COUNT);

    const uvScale = 1 / Math.max(0.4, ao.uvTileMeters ?? 2.2);
    const bottomAo = ao.bottomAo ?? 0.80;
    const topAo = ao.topAo ?? 0.94;
    const undersideAo = ao.undersideAo ?? 0.70;

    // World-aligned phase so bricks/tiles align across wall openings & seams
    const phaseAlong = (wx * cosY - wz * sinY) * uvScale;
    const phaseDepth = (wx * sinY + wz * cosY) * uvScale;
    const phaseY = wy * uvScale;

    const baseVert = this.vertCount;
    const pos = this.positions;
    const norm = this.normals;
    const uv = this.uvs;
    const col = this.colors;

    for (let i = 0; i < BOX_VERT_COUNT; i++) {
      const i3 = i * 3;
      const v3 = (baseVert + i) * 3;
      const v2 = (baseVert + i) * 2;

      const ux = BOX_POS[i3];
      const uy = BOX_POS[i3 + 1];
      const uz = BOX_POS[i3 + 2];

      const sx = ux * w;
      const sy = uy * h;
      const sz = uz * d;

      pos[v3] = wx + sx * cosY + sz * sinY;
      pos[v3 + 1] = wy + sy;
      pos[v3 + 2] = wz - sx * sinY + sz * cosY;

      const unx = BOX_NORM[i3];
      const uny = BOX_NORM[i3 + 1];
      const unz = BOX_NORM[i3 + 2];

      norm[v3] = unx * cosY + unz * sinY;
      norm[v3 + 1] = uny;
      norm[v3 + 2] = -unx * sinY + unz * cosY;

      // Triplanar box-projected world-scale UVs
      if (Math.abs(unx) > 0.5) {
        uv[v2] = phaseDepth + sz * uvScale;
        uv[v2 + 1] = phaseY + sy * uvScale;
      } else if (Math.abs(uny) > 0.5) {
        uv[v2] = phaseAlong + sx * uvScale;
        uv[v2 + 1] = phaseDepth + sz * uvScale;
      } else {
        uv[v2] = phaseAlong + sx * uvScale;
        uv[v2 + 1] = phaseY + sy * uvScale;
      }

      if (includeColor) {
        let aoMult = 1.0;
        if (uny > 0.5) {
          aoMult = 1.04;
        } else if (uny < -0.5) {
          aoMult = undersideAo;
        } else {
          aoMult = uy < 0 ? bottomAo : topAo;
        }
        col[v3] = Math.min(1, r * aoMult);
        col[v3 + 1] = Math.min(1, g * aoMult);
        col[v3 + 2] = Math.min(1, b * aoMult);
      }
    }

    const baseIdx = this.indexCount;
    const indices = this.indices;
    for (let i = 0; i < BOX_INDEX_COUNT; i++) {
      indices[baseIdx + i] = baseVert + BOX_INDEX[i];
    }

    this.vertCount += BOX_VERT_COUNT;
    this.indexCount += BOX_INDEX_COUNT;
  }

  appendCylinder(
    wx: number,
    wy: number,
    wz: number,
    diameter: number,
    height: number,
    cosY: number,
    sinY: number,
    r: number,
    g: number,
    b: number,
    includeColor: boolean,
    ao: AoShadeOptions = {},
  ): void {
    this.ensureCapacity(CYL_VERT_COUNT, CYL_INDEX_COUNT);
    const uvScale = 1 / Math.max(0.4, ao.uvTileMeters ?? 2.2);
    const bottomAo = ao.bottomAo ?? 0.80;
    const topAo = ao.topAo ?? 0.96;
    const undersideAo = ao.undersideAo ?? 0.72;

    const baseVert = this.vertCount;
    const pos = this.positions;
    const norm = this.normals;
    const uv = this.uvs;
    const col = this.colors;

    for (let i = 0; i < CYL_VERT_COUNT; i++) {
      const i3 = i * 3;
      const i2 = i * 2;
      const v3 = (baseVert + i) * 3;
      const v2 = (baseVert + i) * 2;

      const ux = CYL_POS[i3];
      const uy = CYL_POS[i3 + 1];
      const uz = CYL_POS[i3 + 2];

      const sx = ux * diameter;
      const sy = uy * height;
      const sz = uz * diameter;

      pos[v3] = wx + sx * cosY + sz * sinY;
      pos[v3 + 1] = wy + sy;
      pos[v3 + 2] = wz - sx * sinY + sz * cosY;

      const unx = CYL_NORM[i3];
      const uny = CYL_NORM[i3 + 1];
      const unz = CYL_NORM[i3 + 2];
      norm[v3] = unx * cosY + unz * sinY;
      norm[v3 + 1] = uny;
      norm[v3 + 2] = -unx * sinY + unz * cosY;

      uv[v2] = CYL_UV[i2] * Math.max(1, diameter * Math.PI * uvScale);
      uv[v2 + 1] = CYL_UV[i2 + 1] * Math.max(0.5, height * uvScale);

      if (includeColor) {
        let aoMult = 1.0;
        if (uny > 0.6) aoMult = 1.03;
        else if (uny < -0.6) aoMult = undersideAo;
        else aoMult = uy < 0 ? bottomAo : topAo;
        col[v3] = Math.min(1, r * aoMult);
        col[v3 + 1] = Math.min(1, g * aoMult);
        col[v3 + 2] = Math.min(1, b * aoMult);
      }
    }

    const baseIdx = this.indexCount;
    const indices = this.indices;
    for (let i = 0; i < CYL_INDEX_COUNT; i++) {
      indices[baseIdx + i] = baseVert + CYL_INDEX[i];
    }

    this.vertCount += CYL_VERT_COUNT;
    this.indexCount += CYL_INDEX_COUNT;
  }

  appendGablePrism(
    wx: number,
    wy: number,
    wz: number,
    w: number,
    h: number,
    d: number,
    cosY: number,
    sinY: number,
    r: number,
    g: number,
    b: number,
    includeColor: boolean,
    uvTileMeters = 2.0,
  ): void {
    this.appendNonIndexedShape(
      PRISM_POS,
      PRISM_NORM,
      PRISM_VERT_COUNT,
      wx,
      wy,
      wz,
      w,
      h,
      d,
      cosY,
      sinY,
      r,
      g,
      b,
      includeColor,
      uvTileMeters,
    );
  }

  appendWedge(
    wx: number,
    wy: number,
    wz: number,
    w: number,
    h: number,
    d: number,
    cosY: number,
    sinY: number,
    r: number,
    g: number,
    b: number,
    includeColor: boolean,
    uvTileMeters = 2.0,
  ): void {
    this.appendNonIndexedShape(
      WEDGE_POS,
      WEDGE_NORM,
      WEDGE_VERT_COUNT,
      wx,
      wy,
      wz,
      w,
      h,
      d,
      cosY,
      sinY,
      r,
      g,
      b,
      includeColor,
      uvTileMeters,
    );
  }

  private appendNonIndexedShape(
    srcPos: Float32Array,
    srcNorm: Float32Array,
    count: number,
    wx: number,
    wy: number,
    wz: number,
    w: number,
    h: number,
    d: number,
    cosY: number,
    sinY: number,
    r: number,
    g: number,
    b: number,
    includeColor: boolean,
    uvTileMeters: number,
  ): void {
    this.ensureCapacity(count, count);
    const uvScale = 1 / Math.max(0.4, uvTileMeters);
    const phaseAlong = (wx * cosY - wz * sinY) * uvScale;
    const phaseDepth = (wx * sinY + wz * cosY) * uvScale;
    const phaseY = wy * uvScale;

    const baseVert = this.vertCount;
    const pos = this.positions;
    const norm = this.normals;
    const uv = this.uvs;
    const col = this.colors;
    const indices = this.indices;
    const baseIdx = this.indexCount;

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const v3 = (baseVert + i) * 3;
      const v2 = (baseVert + i) * 2;

      const ux = srcPos[i3];
      const uy = srcPos[i3 + 1];
      const uz = srcPos[i3 + 2];

      const sx = ux * w;
      const sy = uy * h;
      const sz = uz * d;

      pos[v3] = wx + sx * cosY + sz * sinY;
      pos[v3 + 1] = wy + sy;
      pos[v3 + 2] = wz - sx * sinY + sz * cosY;

      const unx = srcNorm[i3];
      const uny = srcNorm[i3 + 1];
      const unz = srcNorm[i3 + 2];

      // Inverse transpose scale correction for sloped normals
      const nxScaled = unx / Math.max(0.05, w);
      const nyScaled = uny / Math.max(0.05, h);
      const nzScaled = unz / Math.max(0.05, d);
      const nLen = Math.hypot(nxScaled, nyScaled, nzScaled) || 1;
      const nnx = nxScaled / nLen;
      const nny = nyScaled / nLen;
      const nnz = nzScaled / nLen;

      norm[v3] = nnx * cosY + nnz * sinY;
      norm[v3 + 1] = nny;
      norm[v3 + 2] = -nnx * sinY + nnz * cosY;

      if (Math.abs(nnx) > 0.6) {
        uv[v2] = phaseDepth + sz * uvScale;
        uv[v2 + 1] = phaseY + sy * uvScale;
      } else if (Math.abs(nny) > 0.55) {
        uv[v2] = phaseAlong + sx * uvScale;
        uv[v2 + 1] = phaseDepth + sz * uvScale;
      } else {
        uv[v2] = phaseAlong + sx * uvScale;
        uv[v2 + 1] = phaseY + sy * uvScale;
      }

      if (includeColor) {
        const aoMult = nny < -0.45 ? 0.72 : nny > 0.45 ? 1.03 : uy < 0 ? 0.84 : 0.98;
        col[v3] = Math.min(1, r * aoMult);
        col[v3 + 1] = Math.min(1, g * aoMult);
        col[v3 + 2] = Math.min(1, b * aoMult);
      }

      indices[baseIdx + i] = baseVert + i;
    }

    this.vertCount += count;
    this.indexCount += count;
  }

  toBufferGeometry(includeColor: boolean): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute(
      'position',
      new THREE.BufferAttribute(this.positions.subarray(0, this.vertCount * 3).slice(), 3),
    );
    geo.setAttribute(
      'normal',
      new THREE.BufferAttribute(this.normals.subarray(0, this.vertCount * 3).slice(), 3),
    );
    geo.setAttribute(
      'uv',
      new THREE.BufferAttribute(this.uvs.subarray(0, this.vertCount * 2).slice(), 2),
    );
    if (includeColor) {
      geo.setAttribute(
        'color',
        new THREE.BufferAttribute(this.colors.subarray(0, this.vertCount * 3).slice(), 3),
      );
    }
    const idxSlice = this.indices.subarray(0, this.indexCount);
    const indexTyped =
      this.vertCount <= 65535 ? new Uint16Array(idxSlice) : idxSlice.slice();
    geo.setIndex(new THREE.BufferAttribute(indexTyped, 1));
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    return geo;
  }
}

export interface DoorSharedAssets {
  panelGeo: THREE.BoxGeometry;
  handleLeverGeo: THREE.BoxGeometry;
  handleNeckGeo: THREE.CylinderGeometry;
  doorWoodMat: THREE.MeshStandardMaterial;
  doorWoodTrimMat: THREE.MeshStandardMaterial;
  doorSteelMat: THREE.MeshStandardMaterial;
  doorSteelTrimMat: THREE.MeshStandardMaterial;
  doorHandleMat: THREE.MeshStandardMaterial;
  doorViewportGlassMat: THREE.MeshStandardMaterial;
}

export function populateArchitecturalDoorLeaf(
  pivotGroup: THREE.Group,
  doorW: number,
  doorH: number,
  isMetalDoor: boolean,
  disableDoorShadows: boolean,
  assets: DoorSharedAssets,
): THREE.Mesh {
  const leafThick = 0.085;
  const leafW = Math.max(0.6, doorW - 0.06);
  const leafH = Math.max(1.8, doorH - 0.04);
  const cx = doorW * 0.5;
  const cy = leafH * 0.5;

  const baseMat = isMetalDoor ? assets.doorSteelMat : assets.doorWoodMat;
  const trimMat = isMetalDoor ? assets.doorSteelTrimMat : assets.doorWoodTrimMat;

  // Main collidable door leaf slab
  const leafMesh = new THREE.Mesh(assets.panelGeo, baseMat);
  leafMesh.scale.set(leafW, leafH, leafThick);
  leafMesh.position.set(cx, cy, 0);
  leafMesh.castShadow = !disableDoorShadows;
  leafMesh.receiveShadow = true;
  leafMesh.userData.surfaceType = isMetalDoor ? 'metal' : 'wood';
  pivotGroup.add(leafMesh);

  // Raised stile & rail perimeter trim framing
  const stileW = 0.095;
  const trimD = leafThick + 0.022;
  const leftStile = new THREE.Mesh(assets.panelGeo, trimMat);
  leftStile.scale.set(stileW, leafH, trimD);
  leftStile.position.set(cx - leafW * 0.5 + stileW * 0.5, cy, 0);

  const rightStile = new THREE.Mesh(assets.panelGeo, trimMat);
  rightStile.scale.set(stileW, leafH, trimD);
  rightStile.position.set(cx + leafW * 0.5 - stileW * 0.5, cy, 0);

  const topRail = new THREE.Mesh(assets.panelGeo, trimMat);
  topRail.scale.set(leafW - stileW * 2, 0.12, trimD);
  topRail.position.set(cx, leafH - 0.06, 0);

  const midRail = new THREE.Mesh(assets.panelGeo, trimMat);
  midRail.scale.set(leafW - stileW * 2, 0.12, trimD);
  midRail.position.set(cx, leafH * 0.44, 0);

  const kickPlate = new THREE.Mesh(assets.panelGeo, assets.doorSteelTrimMat);
  kickPlate.scale.set(leafW - 0.04, 0.22, leafThick + 0.026);
  kickPlate.position.set(cx, 0.11, 0);

  pivotGroup.add(leftStile, rightStile, topRail, midRail, kickPlate);

  if (isMetalDoor) {
    // Armored reinforcement rib & tinted viewport window slit
    const viewW = Math.min(0.42, leafW * 0.32);
    const viewH = 0.46;
    const viewFrame = new THREE.Mesh(assets.panelGeo, assets.doorSteelTrimMat);
    viewFrame.scale.set(viewW + 0.07, viewH + 0.07, trimD + 0.01);
    viewFrame.position.set(cx, leafH * 0.72, 0);

    const viewGlass = new THREE.Mesh(assets.panelGeo, assets.doorViewportGlassMat);
    viewGlass.scale.set(viewW, viewH, leafThick + 0.04);
    viewGlass.position.set(cx, leafH * 0.72, 0);

    // Horizontal panic crash bar on interior & exterior faces
    const pushBar = new THREE.Mesh(assets.panelGeo, assets.doorHandleMat);
    pushBar.scale.set(leafW * 0.72, 0.055, leafThick + 0.09);
    pushBar.position.set(cx, 1.02, 0);

    pivotGroup.add(viewFrame, viewGlass, pushBar);
  } else {
    // Lower raised wood bevel panel + upper frosted transom glass inset
    const lowPanel = new THREE.Mesh(assets.panelGeo, trimMat);
    lowPanel.scale.set(leafW * 0.62, leafH * 0.24, leafThick + 0.026);
    lowPanel.position.set(cx, leafH * 0.26, 0);

    const transomW = Math.min(0.56, leafW * 0.54);
    const transomH = leafH * 0.26;
    const glassFrame = new THREE.Mesh(assets.panelGeo, trimMat);
    glassFrame.scale.set(transomW + 0.07, transomH + 0.07, trimD + 0.008);
    glassFrame.position.set(cx, leafH * 0.72, 0);

    const glassPane = new THREE.Mesh(assets.panelGeo, assets.doorViewportGlassMat);
    glassPane.scale.set(transomW, transomH, leafThick + 0.036);
    glassPane.position.set(cx, leafH * 0.72, 0);

    pivotGroup.add(lowPanel, glassFrame, glassPane);
  }

  // Dual-sided metallic lever handles + escutcheon backplates
  const handleX = doorW - 0.18;
  const handleY = 1.04;
  const escutcheon = new THREE.Mesh(assets.panelGeo, assets.doorHandleMat);
  escutcheon.scale.set(0.055, 0.2, leafThick + 0.03);
  escutcheon.position.set(handleX, handleY, 0);

  const neck = new THREE.Mesh(assets.handleNeckGeo, assets.doorHandleMat);
  neck.rotation.x = Math.PI * 0.5;
  neck.scale.set(1, leafThick + 0.12, 1);
  neck.position.set(handleX, handleY, 0);

  const leverFront = new THREE.Mesh(assets.handleLeverGeo, assets.doorHandleMat);
  leverFront.position.set(handleX - 0.06, handleY, leafThick * 0.5 + 0.06);

  const leverBack = new THREE.Mesh(assets.handleLeverGeo, assets.doorHandleMat);
  leverBack.position.set(handleX - 0.06, handleY, -(leafThick * 0.5 + 0.06));

  pivotGroup.add(escutcheon, neck, leverFront, leverBack);
  return leafMesh;
}
