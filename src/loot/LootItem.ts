import * as THREE from 'three';
import { WEAPON_BY_ID } from '../weapons/WeaponData';
import { instantiateWeaponRig } from '../weapons/WeaponModelBuilder';
import {
  instantiateGroundLootModel,
  isRealisticGroundLootId,
} from './GroundLootModels';
import type { LootItemDefinition } from './ILootSystem';
import { RARITY_COLORS } from './LootData';

export interface LootItemMetadata {
  weaponAmmoInMag?: number;
  armorDurability?: number;
}

const WORLD_UP = new THREE.Vector3(0, 1, 0);

function deterministicGroundYaw(x: number, z: number): number {
  const hash = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  const frac = hash - Math.floor(hash);
  return frac * Math.PI * 2;
}

export class LootItem {
  readonly instanceId: string;
  readonly definition: LootItemDefinition;
  readonly quantity: number;
  readonly metadata: LootItemMetadata;
  readonly isGroundedProp: boolean;
  readonly root = new THREE.Group();

  collected = false;

  private static readonly sharedRingMaterials = new Map<string, THREE.MeshBasicMaterial>();
  private static readonly sharedGroundedRingMaterials = new Map<string, THREE.MeshBasicMaterial>();
  private static readonly sharedMainMaterials = new Map<string, THREE.MeshStandardMaterial>();
  private static readonly sharedGlowMaterials = new Map<string, THREE.MeshStandardMaterial>();
  private static sharedDarkMaterial: THREE.MeshStandardMaterial | null = null;
  private static readonly sharedGeometries = new Map<string, THREE.BufferGeometry>();
  private static readonly scratchBox = new THREE.Box3();
  private static readonly scratchCenter = new THREE.Vector3();
  private static readonly scratchNorm = new THREE.Vector3();

  private static getSharedGeo(
    key: string,
    factory: () => THREE.BufferGeometry,
  ): THREE.BufferGeometry {
    let geo = LootItem.sharedGeometries.get(key);
    if (!geo) {
      geo = factory();
      LootItem.sharedGeometries.set(key, geo);
    }
    return geo;
  }

  private static getRingMaterial(rarityHex: string, grounded = false): THREE.MeshBasicMaterial {
    const cache = grounded ? LootItem.sharedGroundedRingMaterials : LootItem.sharedRingMaterials;
    let mat = cache.get(rarityHex);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({
        color: rarityHex,
        transparent: true,
        opacity: grounded ? 0.36 : 0.72,
        side: THREE.DoubleSide,
        depthWrite: !grounded,
        polygonOffset: grounded,
        polygonOffsetFactor: grounded ? -2 : 0,
        polygonOffsetUnits: grounded ? -2 : 0,
      });
      cache.set(rarityHex, mat);
    }
    return mat;
  }

  private static getMainMaterial(accentHex: string): THREE.MeshStandardMaterial {
    let mat = LootItem.sharedMainMaterials.get(accentHex);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({
        color: accentHex,
        roughness: 0.38,
        metalness: 0.52,
      });
      LootItem.sharedMainMaterials.set(accentHex, mat);
    }
    return mat;
  }

  private static getGlowMaterial(rarityHex: string): THREE.MeshStandardMaterial {
    let mat = LootItem.sharedGlowMaterials.get(rarityHex);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({
        color: rarityHex,
        emissive: rarityHex,
        emissiveIntensity: 0.85,
        roughness: 0.25,
        metalness: 0.2,
      });
      LootItem.sharedGlowMaterials.set(rarityHex, mat);
    }
    return mat;
  }

  private static getDarkMaterial(): THREE.MeshStandardMaterial {
    if (!LootItem.sharedDarkMaterial) {
      LootItem.sharedDarkMaterial = new THREE.MeshStandardMaterial({
        color: '#1e293b',
        roughness: 0.5,
        metalness: 0.65,
      });
    }
    return LootItem.sharedDarkMaterial;
  }

  readonly surfaceGroup = new THREE.Group();
  readonly visualGroup = new THREE.Group();
  private readonly ringMesh: THREE.Mesh;
  private readonly phaseOffset: number;

  constructor(
    instanceId: string,
    definition: LootItemDefinition,
    x: number,
    groundY: number,
    z: number,
    quantity = 1,
    metadata: LootItemMetadata = {},
  ) {
    this.instanceId = instanceId;
    this.definition = definition;
    this.quantity = quantity;
    this.metadata = { ...metadata };
    this.isGroundedProp = isRealisticGroundLootId(definition.id);
    this.phaseOffset = (x * 0.73 + z * 0.41) % (Math.PI * 2);

    this.root.position.set(x, groundY, z);

    const rarityHex = RARITY_COLORS[definition.rarity];

    const ringGeo = LootItem.getSharedGeo(
      this.isGroundedProp ? 'ring_grounded' : 'ring',
      () => {
        const g = this.isGroundedProp
          ? new THREE.RingGeometry(0.34, 0.42, 20)
          : new THREE.RingGeometry(0.42, 0.56, 16);
        g.rotateX(-Math.PI / 2);
        return g;
      },
    );
    const ringMat = LootItem.getRingMaterial(rarityHex, this.isGroundedProp);
    this.ringMesh = new THREE.Mesh(ringGeo, ringMat);
    this.ringMesh.position.y = this.isGroundedProp ? 0.008 : 0.04;

    const mainMat = LootItem.getMainMaterial(definition.accentHex);
    const darkMat = LootItem.getDarkMaterial();
    const glowMat = LootItem.getGlowMaterial(rarityHex);

    this.buildCategoryMesh(mainMat, darkMat, glowMat);

    if (this.isGroundedProp) {
      this.visualGroup.position.y = 0;
      this.visualGroup.rotation.y = deterministicGroundYaw(x, z);
    } else {
      this.visualGroup.position.y = 0.42;
    }
    this.surfaceGroup.add(this.ringMesh, this.visualGroup);
    this.root.add(this.surfaceGroup);
  }

  setSurfaceAlignment(normal: THREE.Vector3, seatOffsetY = 0): void {
    const n = LootItem.scratchNorm.copy(normal);
    if (n.lengthSq() < 1e-6) {
      n.set(0, 1, 0);
    } else {
      n.normalize();
    }
    this.surfaceGroup.quaternion.setFromUnitVectors(WORLD_UP, n);
    this.surfaceGroup.position.y = seatOffsetY;
  }

  private buildCategoryMesh(
    mainMat: THREE.MeshStandardMaterial,
    darkMat: THREE.MeshStandardMaterial,
    glowMat: THREE.MeshStandardMaterial,
  ): void {
    if (isRealisticGroundLootId(this.definition.id)) {
      const model = instantiateGroundLootModel(this.definition.id);
      this.visualGroup.add(model);
      return;
    }

    switch (this.definition.category) {
      case 'weapon': {
        const weaponDef = this.definition.weaponId
          ? WEAPON_BY_ID[this.definition.weaponId]
          : undefined;
        if (weaponDef) {
          const rig = instantiateWeaponRig(weaponDef);
          rig.root.rotation.y = Math.PI / 2;
          rig.root.rotation.z = 0.08;
          const scale =
            weaponDef.type === 'PISTOL'
              ? 1.35
              : weaponDef.type === 'MELEE'
                ? 1.2
                : 0.96;
          rig.root.scale.setScalar(scale);
          rig.root.updateMatrixWorld(true);
          LootItem.scratchBox.setFromObject(rig.root);
          if (!LootItem.scratchBox.isEmpty()) {
            LootItem.scratchBox.getCenter(LootItem.scratchCenter);
            rig.root.position.sub(LootItem.scratchCenter);
          }
          this.visualGroup.add(rig.root);
          break;
        }
        const bodyGeo = LootItem.getSharedGeo('weapon_body', () => new THREE.BoxGeometry(0.14, 0.14, 0.58));
        const body = new THREE.Mesh(bodyGeo, darkMat);
        this.visualGroup.add(body);
        break;
      }
      case 'ammo': {
        const model = instantiateGroundLootModel('ammo_ar');
        this.visualGroup.add(model);
        break;
      }
      case 'armor': {
        const vestGeo = LootItem.getSharedGeo('armor_vest', () => new THREE.BoxGeometry(0.42, 0.44, 0.18));
        const plateGeo = LootItem.getSharedGeo('armor_plate', () => new THREE.BoxGeometry(0.34, 0.28, 0.21));
        const strapGeo = LootItem.getSharedGeo('armor_strap', () => new THREE.BoxGeometry(0.09, 0.12, 0.19));
        const coreGeo = LootItem.getSharedGeo('armor_core', () => new THREE.BoxGeometry(0.14, 0.08, 0.23));

        const vest = new THREE.Mesh(vestGeo, mainMat);
        const plate = new THREE.Mesh(plateGeo, darkMat);
        plate.position.y = -0.02;
        const leftStrap = new THREE.Mesh(strapGeo, darkMat);
        leftStrap.position.set(-0.14, 0.24, 0);
        const rightStrap = new THREE.Mesh(strapGeo, darkMat);
        rightStrap.position.set(0.14, 0.24, 0);
        const core = new THREE.Mesh(coreGeo, glowMat);
        core.position.y = 0.06;
        this.visualGroup.add(vest, plate, leftStrap, rightStrap, core);
        break;
      }
      case 'helmet': {
        const domeGeo = LootItem.getSharedGeo(
          'helmet_dome',
          () => new THREE.SphereGeometry(0.24, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58),
        );
        const rimGeo = LootItem.getSharedGeo(
          'helmet_rim',
          () => new THREE.CylinderGeometry(0.255, 0.26, 0.06, 14),
        );
        const visorGeo = LootItem.getSharedGeo(
          'helmet_visor',
          () => new THREE.CylinderGeometry(0.265, 0.265, 0.09, 14, 1, true, -0.78, 1.56),
        );
        const dome = new THREE.Mesh(domeGeo, mainMat);
        dome.position.y = -0.04;
        const rim = new THREE.Mesh(rimGeo, darkMat);
        rim.position.y = -0.04;
        const visor = new THREE.Mesh(visorGeo, glowMat);
        visor.position.y = -0.05;
        this.visualGroup.add(dome, rim, visor);
        break;
      }
      case 'backpack': {
        const packGeo = LootItem.getSharedGeo('pack_body', () => new THREE.BoxGeometry(0.36, 0.44, 0.22));
        const flapGeo = LootItem.getSharedGeo('pack_flap', () => new THREE.BoxGeometry(0.38, 0.11, 0.24));
        const pouchGeo = LootItem.getSharedGeo('pack_pouch', () => new THREE.BoxGeometry(0.24, 0.18, 0.08));
        const buckleGeo = LootItem.getSharedGeo('pack_buckle', () => new THREE.BoxGeometry(0.08, 0.07, 0.26));
        const pack = new THREE.Mesh(packGeo, mainMat);
        const flap = new THREE.Mesh(flapGeo, darkMat);
        flap.position.y = 0.18;
        const pouch = new THREE.Mesh(pouchGeo, darkMat);
        pouch.position.set(0, -0.09, 0.12);
        const buckle = new THREE.Mesh(buckleGeo, glowMat);
        buckle.position.set(0, 0.06, 0.02);
        this.visualGroup.add(pack, flap, pouch, buckle);
        break;
      }
      case 'scope': {
        const tubeGeo = LootItem.getSharedGeo('scope_tube', () => {
          const g = new THREE.CylinderGeometry(0.09, 0.1, 0.46, 12);
          g.rotateX(Math.PI / 2);
          return g;
        });
        const bellGeo = LootItem.getSharedGeo('scope_bell', () => {
          const g = new THREE.CylinderGeometry(0.135, 0.1, 0.14, 12);
          g.rotateX(Math.PI / 2);
          return g;
        });
        const lensGeo = LootItem.getSharedGeo('scope_lens', () => {
          const g = new THREE.CylinderGeometry(0.115, 0.115, 0.03, 12);
          g.rotateX(Math.PI / 2);
          return g;
        });
        const tube = new THREE.Mesh(tubeGeo, darkMat);
        const bell = new THREE.Mesh(bellGeo, mainMat);
        bell.position.z = 0.24;
        const lens = new THREE.Mesh(lensGeo, glowMat);
        lens.position.z = 0.31;
        this.visualGroup.add(tube, bell, lens);
        break;
      }
      case 'shield': {
        const cylGeo = LootItem.getSharedGeo('shield_cyl', () => new THREE.CylinderGeometry(0.14, 0.14, 0.38, 10));
        const capGeo = LootItem.getSharedGeo('shield_cap', () => new THREE.CylinderGeometry(0.16, 0.16, 0.07, 10));
        const cyl = new THREE.Mesh(cylGeo, glowMat);
        const topCap = new THREE.Mesh(capGeo, darkMat);
        topCap.position.y = 0.18;
        const botCap = new THREE.Mesh(capGeo, darkMat);
        botCap.position.y = -0.18;
        this.visualGroup.add(cyl, topCap, botCap);
        break;
      }
      case 'health': {
        const model = instantiateGroundLootModel('med_kit');
        this.visualGroup.add(model);
        break;
      }
      case 'special': {
        const gemGeo = LootItem.getSharedGeo('spec_gem', () => new THREE.OctahedronGeometry(0.22, 0));
        const haloGeo = LootItem.getSharedGeo('spec_halo', () => new THREE.TorusGeometry(0.26, 0.025, 6, 16));
        const gem = new THREE.Mesh(gemGeo, glowMat);
        const halo = new THREE.Mesh(haloGeo, mainMat);
        halo.rotation.x = Math.PI / 3;
        this.visualGroup.add(gem, halo);
        break;
      }
      case 'utility':
      default: {
        if (this.definition.id === 'gloo_wall') {
          const coreCrystalGeo = LootItem.getSharedGeo(
            'gloo_pickup_core',
            () => new THREE.OctahedronGeometry(0.2, 0),
          );
          const spireGeo = LootItem.getSharedGeo(
            'gloo_pickup_spire',
            () => new THREE.ConeGeometry(0.11, 0.38, 5),
          );
          const center = new THREE.Mesh(coreCrystalGeo, glowMat);
          center.scale.set(0.85, 1.35, 0.65);
          const leftWing = new THREE.Mesh(spireGeo, mainMat);
          leftWing.position.set(-0.19, -0.02, -0.04);
          leftWing.rotation.set(0.12, 0, 0.38);
          const rightWing = new THREE.Mesh(spireGeo, mainMat);
          rightWing.position.set(0.19, -0.02, -0.04);
          rightWing.rotation.set(0.12, 0, -0.38);
          this.visualGroup.add(center, leftWing, rightWing);
          break;
        }
        const crateGeo = LootItem.getSharedGeo('util_crate', () => new THREE.BoxGeometry(0.36, 0.3, 0.36));
        const lidGeo = LootItem.getSharedGeo('util_lid', () => new THREE.BoxGeometry(0.4, 0.07, 0.4));
        const crate = new THREE.Mesh(crateGeo, darkMat);
        const lid = new THREE.Mesh(lidGeo, glowMat);
        lid.position.y = 0.15;
        this.visualGroup.add(crate, lid);
        break;
      }
    }
  }

  distanceToSq(pos: THREE.Vector3): number {
    const dx = this.root.position.x - pos.x;
    const dz = this.root.position.z - pos.z;
    const dy = this.root.position.y - pos.y;
    return dx * dx + dz * dz + dy * dy * 0.35;
  }

  update(elapsedSeconds: number): void {
    if (this.collected || this.isGroundedProp) return;
    const t = elapsedSeconds + this.phaseOffset;
    this.visualGroup.rotation.y = t * 1.4;
    this.visualGroup.position.y = 0.42 + Math.sin(t * 2.6) * 0.07;
    this.ringMesh.rotation.z = -t * 0.7;
  }

  dispose(): void {
    // Geometries & materials are shared statically across all LootItem instances.
  }
}
