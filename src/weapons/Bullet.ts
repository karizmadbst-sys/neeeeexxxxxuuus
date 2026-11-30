import * as THREE from 'three';
import type { AbilityModifiers } from '../characters/CharacterAbility';
import type { QualityPreset, Subsystem } from '../core/Types';
import { DamageSystem, type DamageCalculationResult } from './DamageSystem';
import type { HitDetection, HitSegmentResult } from './HitDetection';
import type { ImpactSurfaceType, WeaponDefinition } from './WeaponData';

export interface BulletHitNotification {
  targetName: string;
  damageResult: DamageCalculationResult;
  distance: number;
  weaponName: string;
  targetId?: string;
  hx?: number;
  hy?: number;
  hz?: number;
}

export interface SurfaceImpactEvent {
  surface: ImpactSurfaceType;
  point: THREE.Vector3;
  normal: THREE.Vector3;
  distance: number;
  isHeadshot: boolean;
  hasTarget: boolean;
  isArmorBroken?: boolean;
}

export interface RemoteHitClaim {
  targetId: string;
  targetName: string;
  weaponId: string;
  weaponName: string;
  isHeadshot: boolean;
  ox: number;
  oy: number;
  oz: number;
  dx: number;
  dy: number;
  dz: number;
  hx: number;
  hy: number;
  hz: number;
  distance: number;
  previewDamage: DamageCalculationResult;
}

interface BulletSlot {
  active: boolean;
  origin: THREE.Vector3;
  position: THREE.Vector3;
  prevPosition: THREE.Vector3;
  velocity: THREE.Vector3;
  distanceTraveled: number;
  maxDistance: number;
  gravityMps2: number;
  dragCoeff: number;
  showTracer: boolean;
  tracerColorHex: number;
  tracerWidthScale: number;
  tracerLengthScale: number;
  weapon: WeaponDefinition | null;
  attackerModifiers?: Readonly<Partial<AbilityModifiers>>;
}

interface ShellSlot {
  active: boolean;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  rotation: THREE.Euler;
  spin: THREE.Vector3;
  age: number;
  maxAge: number;
}

interface SparkSlot {
  active: boolean;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  gravity: number;
  age: number;
  maxAge: number;
  colorHex: number;
  baseScale: number;
}

const MAX_BULLETS = 96;
const MAX_SHELLS = 64;
const MAX_SPARKS = 96;
const TRACER_MIN_DIST_M = 1.6;

export class BulletSystem implements Subsystem {
  readonly root = new THREE.Group();

  private readonly bullets: BulletSlot[] = [];
  private readonly shells: ShellSlot[] = [];
  private readonly sparks: SparkSlot[] = [];
  private readonly shotCounterByWeapon = new Map<string, number>();

  private readonly bulletMesh: THREE.InstancedMesh;
  private readonly shellMesh: THREE.InstancedMesh;
  private readonly sparkMesh: THREE.InstancedMesh;
  private readonly muzzleFlashMesh: THREE.Mesh;
  private readonly muzzleSmokeMesh: THREE.Mesh;
  private readonly muzzleSmokeMat: THREE.MeshBasicMaterial;

  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];

  private muzzleFlashTimer = 0;
  private muzzleSmokeTimer = 0;
  private muzzleSmokeMaxTimer = 0.22;
  private muzzleSmokeScale = 1;
  private enableShellCasings = true;
  private maxActiveShells = MAX_SHELLS;
  private maxActiveSparks = MAX_SPARKS;
  private enableMuzzleFlash = true;

  private readonly scratchMatrix = new THREE.Matrix4();
  private readonly scratchQuat = new THREE.Quaternion();
  private readonly scratchScale = new THREE.Vector3(1, 1, 1);
  private readonly scratchForward = new THREE.Vector3(0, 0, 1);
  private readonly scratchDir = new THREE.Vector3();
  private readonly scratchTangentA = new THREE.Vector3();
  private readonly scratchTangentB = new THREE.Vector3();
  private readonly scratchColor = new THREE.Color();
  private readonly hitOut: HitSegmentResult = {
    hit: false,
    point: new THREE.Vector3(),
    normal: new THREE.Vector3(),
    distance: 0,
    target: null,
    isHeadshot: false,
    surfaceType: 'concrete',
  };

  private onHitCallback?: (notification: BulletHitNotification) => void;
  private onRemoteHitClaimCallback?: (claim: RemoteHitClaim) => boolean;
  private onSurfaceImpactCallback?: (event: SurfaceImpactEvent) => void;

  constructor() {
    // 1. Pooled selective tapered bullet tracers
    const tracerGeo = new THREE.BoxGeometry(0.015, 0.015, 0.58);
    const tracerMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
    });
    this.bulletMesh = new THREE.InstancedMesh(tracerGeo, tracerMat, MAX_BULLETS);
    this.bulletMesh.frustumCulled = false;
    this.bulletMesh.count = 0;

    // 2. Pooled ejected brass shell casings
    const shellGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.044, 6);
    const shellMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      roughness: 0.25,
      metalness: 0.9,
    });
    this.shellMesh = new THREE.InstancedMesh(shellGeo, shellMat, MAX_SHELLS);
    this.shellMesh.frustumCulled = false;
    this.shellMesh.count = 0;

    // 3. Pooled surface impact sparks / shards / debris
    const sparkGeo = new THREE.OctahedronGeometry(0.085, 0);
    const sparkMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
    });
    this.sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, MAX_SPARKS);
    this.sparkMesh.frustumCulled = false;
    this.sparkMesh.count = 0;

    // 4. Muzzle flash star mesh + subtle barrel smoke puff
    const flashGeo = new THREE.OctahedronGeometry(0.15, 0);
    const flashMat = new THREE.MeshBasicMaterial({
      color: 0xfdba74,
    });
    this.muzzleFlashMesh = new THREE.Mesh(flashGeo, flashMat);
    this.muzzleFlashMesh.visible = false;

    const smokeGeo = new THREE.DodecahedronGeometry(0.11, 0);
    this.muzzleSmokeMat = new THREE.MeshBasicMaterial({
      color: 0xd1d5db,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    });
    this.muzzleSmokeMesh = new THREE.Mesh(smokeGeo, this.muzzleSmokeMat);
    this.muzzleSmokeMesh.visible = false;

    this.ownedGeometries.push(tracerGeo, shellGeo, sparkGeo, flashGeo, smokeGeo);
    this.ownedMaterials.push(tracerMat, shellMat, sparkMat, flashMat, this.muzzleSmokeMat);

    this.root.add(
      this.bulletMesh,
      this.shellMesh,
      this.sparkMesh,
      this.muzzleFlashMesh,
      this.muzzleSmokeMesh,
    );

    for (let i = 0; i < MAX_BULLETS; i++) {
      this.bullets.push({
        active: false,
        origin: new THREE.Vector3(),
        position: new THREE.Vector3(),
        prevPosition: new THREE.Vector3(),
        velocity: new THREE.Vector3(),
        distanceTraveled: 0,
        maxDistance: 100,
        gravityMps2: 9.81,
        dragCoeff: 0.16,
        showTracer: true,
        tracerColorHex: 0xfde047,
        tracerWidthScale: 1,
        tracerLengthScale: 1,
        weapon: null,
      });
    }

    for (let i = 0; i < MAX_SHELLS; i++) {
      this.shells.push({
        active: false,
        position: new THREE.Vector3(),
        velocity: new THREE.Vector3(),
        rotation: new THREE.Euler(),
        spin: new THREE.Vector3(),
        age: 0,
        maxAge: 0.85,
      });
    }

    for (let i = 0; i < MAX_SPARKS; i++) {
      this.sparks.push({
        active: false,
        position: new THREE.Vector3(),
        velocity: new THREE.Vector3(),
        gravity: 9.81,
        age: 0,
        maxAge: 0.16,
        colorHex: 0xfde047,
        baseScale: 1,
      });
    }
  }

  setOnHitCallback(cb: (notification: BulletHitNotification) => void): void {
    this.onHitCallback = cb;
  }

  setOnRemoteHitClaimCallback(cb?: (claim: RemoteHitClaim) => boolean): void {
    this.onRemoteHitClaimCallback = cb;
  }

  setOnSurfaceImpactCallback(cb?: (event: SurfaceImpactEvent) => void): void {
    this.onSurfaceImpactCallback = cb;
  }

  notifyHit(notification: BulletHitNotification): void {
    this.onHitCallback?.(notification);
  }

  dispatchRemoteHitClaim(claim: RemoteHitClaim): boolean {
    return this.onRemoteHitClaimCallback?.(claim) ?? false;
  }

  spawnImpactSparkPublic(
    point: THREE.Vector3,
    isCritical: boolean,
    surface: ImpactSurfaceType = 'player',
  ): void {
    this.scratchDir.set(0, 1, 0);
    this.spawnSurfaceImpact(point, this.scratchDir, surface, isCritical);
  }

  setQualityPreset(quality: QualityPreset): void {
    if (quality === 'low') {
      this.enableShellCasings = false;
      this.enableMuzzleFlash = false;
      this.maxActiveShells = 0;
      this.maxActiveSparks = 24;
      this.shellMesh.visible = false;
      this.shellMesh.count = 0;
      this.muzzleFlashMesh.visible = false;
      this.muzzleSmokeMesh.visible = false;
      for (let i = 0; i < MAX_SHELLS; i++) {
        this.shells[i].active = false;
      }
    } else if (quality === 'medium') {
      this.enableShellCasings = true;
      this.enableMuzzleFlash = true;
      this.maxActiveShells = 32;
      this.maxActiveSparks = 56;
      this.shellMesh.visible = true;
    } else {
      this.enableShellCasings = true;
      this.enableMuzzleFlash = true;
      this.maxActiveShells = MAX_SHELLS;
      this.maxActiveSparks = MAX_SPARKS;
      this.shellMesh.visible = true;
    }
  }

  spawnBullet(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    weapon: WeaponDefinition,
    attackerModifiers?: Readonly<Partial<AbilityModifiers>>,
  ): void {
    const ballistics = weapon.ballistics;
    const prevShots = this.shotCounterByWeapon.get(weapon.id) ?? 0;
    const shotNum = prevShots + 1;
    this.shotCounterByWeapon.set(weapon.id, shotNum);
    const tracerEveryN = Math.max(1, ballistics.tracerEveryN);
    const showTracer = (shotNum - 1) % tracerEveryN === 0;

    for (let i = 0; i < MAX_BULLETS; i++) {
      const slot = this.bullets[i];
      if (!slot.active) {
        slot.active = true;
        slot.origin.copy(origin);
        slot.position.copy(origin);
        slot.prevPosition.copy(origin);
        slot.velocity.copy(direction).normalize().multiplyScalar(weapon.bulletSpeed);
        slot.distanceTraveled = 0;
        slot.maxDistance = weapon.range * 1.15;
        slot.gravityMps2 = ballistics.gravityMps2;
        slot.dragCoeff = ballistics.dragCoeff;
        slot.showTracer = showTracer;
        slot.tracerColorHex = ballistics.tracerColorHex;
        slot.tracerWidthScale = ballistics.tracerWidthScale;
        slot.tracerLengthScale = ballistics.tracerLengthScale;
        slot.weapon = weapon;
        slot.attackerModifiers = attackerModifiers;
        return;
      }
    }
  }

  triggerMuzzleFlash(worldPos: THREE.Vector3, scale = 1.0): void {
    if (!this.enableMuzzleFlash) return;
    this.muzzleFlashMesh.position.copy(worldPos);
    this.muzzleFlashMesh.rotation.set(
      Math.random() * Math.PI,
      Math.random() * Math.PI,
      Math.random() * Math.PI,
    );
    this.muzzleFlashMesh.scale.set(scale, scale, scale * 1.5);
    this.muzzleFlashMesh.visible = true;
    this.muzzleFlashTimer = 0.045;

    this.muzzleSmokeMesh.position.copy(worldPos);
    this.muzzleSmokeScale = Math.max(0.45, scale * 0.82);
    this.muzzleSmokeMesh.scale.setScalar(this.muzzleSmokeScale);
    this.muzzleSmokeMesh.visible = true;
    this.muzzleSmokeMaxTimer = 0.22;
    this.muzzleSmokeTimer = this.muzzleSmokeMaxTimer;
    this.muzzleSmokeMat.opacity = 0.28;
  }

  spawnShellCasing(worldPos: THREE.Vector3, ejectDir: THREE.Vector3): void {
    if (!this.enableShellCasings || this.maxActiveShells <= 0) return;
    for (let i = 0; i < this.maxActiveShells; i++) {
      const s = this.shells[i];
      if (!s.active) {
        s.active = true;
        s.position.copy(worldPos);
        s.velocity
          .copy(ejectDir)
          .normalize()
          .multiplyScalar(2.4 + Math.random() * 1.1);
        s.velocity.y += 1.9 + Math.random() * 0.7;
        s.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
        s.spin.set(14 + Math.random() * 10, 12 + Math.random() * 10, 16);
        s.age = 0;
        s.maxAge = 0.85;
        return;
      }
    }
  }

  private allocSparkSlot(): SparkSlot | null {
    for (let i = 0; i < this.maxActiveSparks; i++) {
      const sp = this.sparks[i];
      if (!sp.active) return sp;
    }
    return null;
  }

  spawnSurfaceImpact(
    point: THREE.Vector3,
    normal: THREE.Vector3,
    surface: ImpactSurfaceType,
    isCritical = false,
    glooColors?: { primaryHex: number; accentHex: number } | null,
  ): void {
    // Build orthonormal basis around impact surface normal (zero allocations)
    this.scratchDir.copy(normal);
    if (this.scratchDir.lengthSq() < 1e-4) {
      this.scratchDir.set(0, 1, 0);
    } else {
      this.scratchDir.normalize();
    }
    if (Math.abs(this.scratchDir.y) < 0.9) {
      this.scratchTangentA.set(0, 1, 0).cross(this.scratchDir).normalize();
    } else {
      this.scratchTangentA.set(1, 0, 0).cross(this.scratchDir).normalize();
    }
    this.scratchTangentB.crossVectors(this.scratchDir, this.scratchTangentA).normalize();

    let count = 4;
    let speedMin = 2.2;
    let speedMax = 4.8;
    let gravity = 9.81;
    let maxAge = 0.2;
    let baseScale = 0.85;
    let colorA = 0xd6d3d1;
    let colorB = 0xa8a29e;

    switch (surface) {
      case 'metal':
        count = 6;
        speedMin = 4.2;
        speedMax = 8.4;
        gravity = 12.0;
        maxAge = 0.22;
        baseScale = 0.82;
        colorA = 0xfef08a;
        colorB = 0xfb923c;
        break;
      case 'wood':
        count = 5;
        speedMin = 2.0;
        speedMax = 4.5;
        gravity = 11.5;
        maxAge = 0.24;
        baseScale = 0.95;
        colorA = 0xb45309;
        colorB = 0xd97706;
        break;
      case 'glass':
        count = 7;
        speedMin = 3.0;
        speedMax = 6.2;
        gravity = 13.5;
        maxAge = 0.3;
        baseScale = 0.92;
        colorA = 0xe0f2fe;
        colorB = 0x7dd3fc;
        break;
      case 'gloo':
        count = 7;
        speedMin = 2.8;
        speedMax = 5.8;
        gravity = 11.2;
        maxAge = 0.26;
        baseScale = 0.98;
        colorA = glooColors?.primaryHex ?? 0x67e8f9;
        colorB = glooColors?.accentHex ?? 0x38bdf8;
        break;
      case 'dirt':
        count = 5;
        speedMin = 1.6;
        speedMax = 3.8;
        gravity = 10.5;
        maxAge = 0.26;
        baseScale = 1.05;
        colorA = 0xa16207;
        colorB = 0x78716c;
        break;
      case 'armor':
        count = isCritical ? 9 : 7;
        speedMin = 3.8;
        speedMax = 7.6;
        gravity = 11.5;
        maxAge = 0.24;
        baseScale = isCritical ? 1.15 : 0.92;
        colorA = 0xfef08a;
        colorB = isCritical ? 0xf97316 : 0xf59e0b;
        break;
      case 'helmet':
        count = isCritical ? 9 : 7;
        speedMin = 4.2;
        speedMax = 8.4;
        gravity = 12.0;
        maxAge = 0.24;
        baseScale = isCritical ? 1.18 : 0.95;
        colorA = 0xe0f2fe;
        colorB = isCritical ? 0xf43f5e : 0x38bdf8;
        break;
      case 'player':
        count = isCritical ? 6 : 4;
        speedMin = isCritical ? 2.8 : 1.8;
        speedMax = isCritical ? 5.6 : 3.8;
        gravity = 7.5;
        maxAge = isCritical ? 0.22 : 0.16;
        baseScale = isCritical ? 1.35 : 0.92;
        colorA = isCritical ? 0xf97316 : 0xef4444;
        colorB = isCritical ? 0xfde047 : 0xdc2626;
        break;
      case 'concrete':
      default:
        count = 5;
        speedMin = 2.4;
        speedMax = 5.0;
        gravity = 11.0;
        maxAge = 0.21;
        baseScale = 0.9;
        colorA = 0xe7e5e4;
        colorB = 0x9ca3af;
        break;
    }

    for (let i = 0; i < count; i++) {
      const sp = this.allocSparkSlot();
      if (!sp) break;
      sp.active = true;
      sp.position.copy(point).addScaledVector(this.scratchDir, 0.03);
      const ang = Math.random() * Math.PI * 2;
      const spread = 0.35 + Math.random() * 0.7;
      const spd = speedMin + Math.random() * (speedMax - speedMin);
      sp.velocity
        .copy(this.scratchDir)
        .multiplyScalar(spd)
        .addScaledVector(this.scratchTangentA, Math.cos(ang) * spread * spd)
        .addScaledVector(this.scratchTangentB, Math.sin(ang) * spread * spd);
      sp.gravity = gravity;
      sp.age = 0;
      sp.maxAge = maxAge * (0.75 + Math.random() * 0.45);
      sp.colorHex = i % 2 === 0 ? colorA : colorB;
      sp.baseScale = baseScale * (0.8 + Math.random() * 0.45);
    }
  }

  spawnShatterBurst(x: number, y: number, z: number): void {
    for (let i = 0; i < 6; i++) {
      const sp = this.allocSparkSlot();
      if (!sp) break;
      sp.active = true;
      sp.position.set(
        x + (Math.random() - 0.5) * 0.72,
        y + (Math.random() - 0.5) * 0.58,
        z + (Math.random() - 0.5) * 0.72,
      );
      sp.velocity.set(
        (Math.random() - 0.5) * 4.5,
        0.8 + Math.random() * 2.5,
        (Math.random() - 0.5) * 4.5,
      );
      sp.gravity = 13.5;
      sp.age = 0;
      sp.maxAge = 0.28 + Math.random() * 0.1;
      sp.colorHex = i % 2 === 0 ? 0xe0f2fe : 0x7dd3fc;
      sp.baseScale = 0.95;
    }
  }

  update(deltaSeconds: number, hitDetection: HitDetection): void {
    // Muzzle flash & smoke lifetime
    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= deltaSeconds;
      if (this.muzzleFlashTimer <= 0) {
        this.muzzleFlashMesh.visible = false;
      }
    }
    if (this.muzzleSmokeTimer > 0) {
      this.muzzleSmokeTimer -= deltaSeconds;
      if (this.muzzleSmokeTimer <= 0) {
        this.muzzleSmokeMesh.visible = false;
      } else {
        const progress = 1 - this.muzzleSmokeTimer / this.muzzleSmokeMaxTimer;
        this.muzzleSmokeMesh.position.y += 0.55 * deltaSeconds;
        this.muzzleSmokeMesh.scale.setScalar(this.muzzleSmokeScale * (1 + progress * 1.4));
        this.muzzleSmokeMat.opacity = 0.28 * (1 - progress);
      }
    }

    // 1. Advance active bullets with realistic gravity drop & air drag, check swept collisions
    let activeBulletCount = 0;
    for (let i = 0; i < MAX_BULLETS; i++) {
      const b = this.bullets[i];
      if (!b.active || !b.weapon) continue;

      b.prevPosition.copy(b.position);
      b.velocity.y -= b.gravityMps2 * deltaSeconds;
      if (b.dragCoeff > 0) {
        b.velocity.multiplyScalar(Math.exp(-b.dragCoeff * deltaSeconds));
      }
      b.position.addScaledVector(b.velocity, deltaSeconds);
      const stepDist = b.prevPosition.distanceTo(b.position);
      b.distanceTraveled += stepDist;

      const hit = hitDetection.raycastSegment(b.prevPosition, b.position, this.hitOut, {
        shatterWindows: true,
      });
      if (hit.hit) {
        b.active = false;
        const totalDist = b.origin.distanceTo(hit.point);
        const isGlooHit = Boolean(hit.target?.id.startsWith('gloo:'));
        const isLiveEnemyTarget = Boolean(hit.target && !hit.target.isAlly && !isGlooHit);

        const damageResult = isLiveEnemyTarget && hit.target
          ? DamageSystem.computeDamage({
              weapon: b.weapon,
              distance: totalDist,
              isHeadshot: hit.isHeadshot,
              attackerModifiers: b.attackerModifiers,
              targetShield: hit.target.shield,
              targetDamageReductionPct: hit.target.damageReductionPct,
              targetArmorReductionPct: hit.target.armorReductionPct,
              targetArmorDurability: hit.target.armorDurability,
              targetHelmetReductionPct: hit.target.helmetReductionPct,
              targetHelmetDurability: hit.target.helmetDurability,
              targetAbilityReductionPct: hit.target.abilityDamageReductionPct,
            })
          : null;

        const isArmorBroken = Boolean(
          damageResult && (hit.isHeadshot ? damageResult.helmetBroken : damageResult.armorBroken),
        );
        const surface: ImpactSurfaceType = hit.target
          ? isGlooHit
            ? 'gloo'
            : damageResult?.hitProtectedHelmet
              ? 'helmet'
              : damageResult?.hitProtectedArmor
                ? 'armor'
                : 'player'
          : (hit.surfaceType ?? 'concrete');

        const glooHooks = surface === 'gloo' ? hitDetection.getGlooWallHooks() : undefined;
        const glooColors =
          surface === 'gloo' && hit.target && glooHooks?.getWallImpactColors
            ? glooHooks.getWallImpactColors(hit.target.id)
            : null;
        this.spawnSurfaceImpact(
          hit.point,
          hit.normal,
          surface,
          surface === 'armor' || surface === 'helmet' ? isArmorBroken : hit.isHeadshot,
          glooColors,
        );
        if (surface === 'gloo' && hit.target) {
          glooHooks?.spawnImpactAt?.(hit.target.id, hit.point, hit.normal);
        }
        if (surface === 'glass') {
          this.spawnShatterBurst(hit.point.x, hit.point.y, hit.point.z);
        }
        this.onSurfaceImpactCallback?.({
          surface,
          point: hit.point,
          normal: hit.normal,
          distance: totalDist,
          isHeadshot: hit.isHeadshot,
          hasTarget: Boolean(hit.target),
          isArmorBroken,
        });

        if (hit.target && !hit.target.isAlly) {
          const finalDamageResult =
            damageResult ??
            DamageSystem.computeDamage({
              weapon: b.weapon,
              distance: totalDist,
              isHeadshot: hit.isHeadshot,
              attackerModifiers: b.attackerModifiers,
              targetShield: hit.target.shield,
              targetDamageReductionPct: hit.target.damageReductionPct,
            });
          this.scratchDir.copy(b.velocity).normalize();
          const intercepted =
            this.onRemoteHitClaimCallback?.({
              targetId: hit.target.id,
              targetName: hit.target.name,
              weaponId: b.weapon.id,
              weaponName: b.weapon.name,
              isHeadshot: hit.isHeadshot,
              ox: b.origin.x,
              oy: b.origin.y,
              oz: b.origin.z,
              dx: this.scratchDir.x,
              dy: this.scratchDir.y,
              dz: this.scratchDir.z,
              hx: hit.point.x,
              hy: hit.point.y,
              hz: hit.point.z,
              distance: totalDist,
              previewDamage: finalDamageResult,
            }) ?? false;

          if (!intercepted) {
            hit.target.applyHitDamage(finalDamageResult);
            this.onHitCallback?.({
              targetName: hit.target.name,
              damageResult: finalDamageResult,
              distance: totalDist,
              weaponName: b.weapon.name,
              targetId: hit.target.id,
              hx: hit.point.x,
              hy: hit.point.y,
              hz: hit.point.z,
            });
          }
        }
        continue;
      }

      if (b.distanceTraveled >= b.maxDistance || b.velocity.lengthSq() < 9) {
        b.active = false;
        continue;
      }

      if (b.showTracer && b.distanceTraveled >= TRACER_MIN_DIST_M) {
        this.scratchDir.copy(b.velocity).normalize();
        this.scratchQuat.setFromUnitVectors(this.scratchForward, this.scratchDir);
        this.scratchScale.set(b.tracerWidthScale, b.tracerWidthScale, b.tracerLengthScale);
        this.scratchMatrix.compose(b.position, this.scratchQuat, this.scratchScale);
        this.bulletMesh.setMatrixAt(activeBulletCount, this.scratchMatrix);
        this.scratchColor.setHex(b.tracerColorHex);
        this.bulletMesh.setColorAt(activeBulletCount, this.scratchColor);
        activeBulletCount++;
      }
    }
    this.bulletMesh.count = activeBulletCount;
    if (activeBulletCount > 0) {
      this.bulletMesh.instanceMatrix.needsUpdate = true;
      if (this.bulletMesh.instanceColor) {
        this.bulletMesh.instanceColor.needsUpdate = true;
      }
    }

    // 2. Advance ejected shell casings
    let activeShellCount = 0;
    for (let i = 0; i < MAX_SHELLS; i++) {
      const s = this.shells[i];
      if (!s.active) continue;
      s.age += deltaSeconds;
      if (s.age >= s.maxAge) {
        s.active = false;
        continue;
      }
      s.velocity.y -= 14 * deltaSeconds;
      s.position.addScaledVector(s.velocity, deltaSeconds);
      if (s.position.y < 0.05) {
        s.position.y = 0.05;
        s.velocity.y *= -0.35;
        s.velocity.x *= 0.6;
        s.velocity.z *= 0.6;
      }
      s.rotation.x += s.spin.x * deltaSeconds;
      s.rotation.y += s.spin.y * deltaSeconds;
      s.rotation.z += s.spin.z * deltaSeconds;
      this.scratchQuat.setFromEuler(s.rotation);
      this.scratchScale.set(1, 1, 1);
      this.scratchMatrix.compose(s.position, this.scratchQuat, this.scratchScale);
      this.shellMesh.setMatrixAt(activeShellCount, this.scratchMatrix);
      activeShellCount++;
    }
    this.shellMesh.count = activeShellCount;
    if (activeShellCount > 0) {
      this.shellMesh.instanceMatrix.needsUpdate = true;
    }

    // 3. Advance directional impact sparks / debris / shards
    let activeSparkCount = 0;
    for (let i = 0; i < MAX_SPARKS; i++) {
      const sp = this.sparks[i];
      if (!sp.active) continue;
      sp.age += deltaSeconds;
      if (sp.age >= sp.maxAge) {
        sp.active = false;
        continue;
      }
      sp.velocity.y -= sp.gravity * deltaSeconds;
      sp.position.addScaledVector(sp.velocity, deltaSeconds);
      const fade = 1 - sp.age / sp.maxAge;
      const scaleVal = sp.baseScale * fade;
      this.scratchQuat.identity();
      this.scratchScale.setScalar(scaleVal);
      this.scratchMatrix.compose(sp.position, this.scratchQuat, this.scratchScale);
      this.sparkMesh.setMatrixAt(activeSparkCount, this.scratchMatrix);
      this.scratchColor.setHex(sp.colorHex);
      this.sparkMesh.setColorAt(activeSparkCount, this.scratchColor);
      activeSparkCount++;
    }
    this.sparkMesh.count = activeSparkCount;
    if (activeSparkCount > 0) {
      this.sparkMesh.instanceMatrix.needsUpdate = true;
      if (this.sparkMesh.instanceColor) {
        this.sparkMesh.instanceColor.needsUpdate = true;
      }
    }
  }

  clearAll(): void {
    for (const b of this.bullets) b.active = false;
    for (const s of this.shells) s.active = false;
    for (const sp of this.sparks) sp.active = false;
    this.shotCounterByWeapon.clear();
    this.bulletMesh.count = 0;
    this.shellMesh.count = 0;
    this.sparkMesh.count = 0;
    this.muzzleFlashMesh.visible = false;
    this.muzzleFlashTimer = 0;
    this.muzzleSmokeMesh.visible = false;
    this.muzzleSmokeTimer = 0;
  }

  dispose(): void {
    for (const geo of this.ownedGeometries) geo.dispose();
    this.ownedGeometries.length = 0;
    for (const mat of this.ownedMaterials) mat.dispose();
    this.ownedMaterials.length = 0;
  }
}
