import * as THREE from 'three';
import type { Subsystem } from '../core/Types';
import { clamp, damp } from '../utils/MathUtils';
import type { WeaponDefinition } from '../weapons/WeaponData';
import {
  applyWeaponSkinToGroup,
  instantiateWeaponRig,
  type WeaponRigNodes,
  type WeaponSkinStyleInput,
} from '../weapons/WeaponModelBuilder';
import type { PlayerCollisionWorld, PlayerStateSnapshot } from './IPlayerController';
import { getSkinOption, getTopOption, type R6Customization } from './R6CustomizationData';

export interface FirstPersonViewmodelUpdateParams {
  delta: number;
  elapsed: number;
  camera: THREE.PerspectiveCamera;
  fpsBlend: number;
  scopeBlend: number;
  isScopedOpticOverlay: boolean;
  isAiming: boolean;
  isSprinting: boolean;
  isCrouching: boolean;
  isProne: boolean;
  isGrounded: boolean;
  isAlive: boolean;
  isEmoting: boolean;
  isHealing: boolean;
  isZiplining: boolean;
  isVaulting: boolean;
  isSitting: boolean;
  isOrbitCamera: boolean;
  isAirborne: boolean;
  isReloading: boolean;
  reloadProgress: number;
  isSwitchingWeapon: boolean;
  snapshot: PlayerStateSnapshot;
  weaponDef: WeaponDefinition | null;
  weaponSkin: WeaponSkinStyleInput | null;
  world: PlayerCollisionWorld;
}

export class FirstPersonViewmodel implements Subsystem {
  readonly root = new THREE.Group();

  private readonly swayPivot = new THREE.Group();
  private readonly weaponHolder = new THREE.Group();
  private readonly armsPivot = new THREE.Group();
  private readonly rightArmGroup = new THREE.Group();
  private readonly leftArmGroup = new THREE.Group();
  private readonly rightForearmGroup = new THREE.Group();
  private readonly leftForearmGroup = new THREE.Group();
  private readonly rightHandGroup = new THREE.Group();
  private readonly leftHandGroup = new THREE.Group();

  private readonly skinMat = new THREE.MeshStandardMaterial({
    color: '#d9a17a',
    roughness: 0.68,
    metalness: 0.04,
  });
  private readonly sleeveMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    roughness: 0.72,
    metalness: 0.1,
  });
  private readonly cuffMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    roughness: 0.56,
    metalness: 0.24,
  });
  private readonly gloveAccentMat = new THREE.MeshStandardMaterial({
    color: '#38bdf8',
    roughness: 0.42,
    metalness: 0.35,
  });

  private activeWeaponId: string | null = null;
  private activeSkinId: string | null = null;
  private activeWeaponRig: WeaponRigNodes | null = null;
  private activeWeaponCategory: string | null = null;

  private adsBlend = 0;
  private sprintBlend = 0;
  private reloadBlend = 0;
  private switchDropBlend = 0;
  private wallTuckBlend = 0;

  private recoilZ = 0;
  private recoilPitch = 0;
  private recoilYaw = 0;
  private recoilRoll = 0;
  private recoilAlternator = 1;
  private slideBlowback = 0;

  private meleeSwingTimer = 0;
  private meleeSwingDuration = 0.28;
  private punchTimer = 0;
  private punchDuration = 0.24;
  private punchSide: 'left' | 'right' = 'right';
  private lastActionSeq = -1;
  private wasShootAction = false;
  private bobPhase = 0;
  private lookSwayX = 0;
  private lookSwayY = 0;
  private lastCamForwardX = 0;
  private lastCamForwardY = 0;
  private lastCamForwardZ = -1;
  private hasLastCamForward = false;

  private wallProbeAccum = 0;
  private cachedWallPullback = 0;

  private readonly raycaster = new THREE.Raycaster();
  private readonly tempOrigin = new THREE.Vector3();
  private readonly tempForward = new THREE.Vector3();

  private lastAppearenceKey = '';
  private disposedGeos: THREE.BufferGeometry[] = [];

  constructor() {
    this.root.name = 'FirstPersonViewmodelRoot';
    this.root.visible = false;
    this.root.add(this.swayPivot);

    // Weapon rig points +Z forward in WeaponModelBuilder; rotating PI around Y aligns barrel along camera -Z
    this.weaponHolder.rotation.y = Math.PI;
    this.swayPivot.add(this.weaponHolder);
    this.swayPivot.add(this.armsPivot);

    this.buildArticulatedArms();
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.disposedGeos.push(geo);
    return geo;
  }

  private buildArticulatedArms(): void {
    const forearmGeo = this.trackGeo(new THREE.BoxGeometry(0.088, 0.088, 0.34));
    const cuffGeo = this.trackGeo(new THREE.BoxGeometry(0.094, 0.094, 0.055));
    const wristGeo = this.trackGeo(new THREE.BoxGeometry(0.072, 0.072, 0.065));
    const palmGeo = this.trackGeo(new THREE.BoxGeometry(0.078, 0.068, 0.092));
    const thumbGeo = this.trackGeo(new THREE.BoxGeometry(0.026, 0.032, 0.058));
    const knucklePlateGeo = this.trackGeo(new THREE.BoxGeometry(0.074, 0.02, 0.044));

    const buildSingleArm = (
      armGroup: THREE.Group,
      forearmGroup: THREE.Group,
      handGroup: THREE.Group,
      sideSign: number, // +1 right arm, -1 left arm
    ): void => {
      const sleeveMesh = new THREE.Mesh(forearmGeo, this.sleeveMat);
      sleeveMesh.position.set(0, 0, 0.16);
      forearmGroup.add(sleeveMesh);

      const cuffMesh = new THREE.Mesh(cuffGeo, this.cuffMat);
      cuffMesh.position.set(0, 0, -0.01);
      forearmGroup.add(cuffMesh);

      const wristMesh = new THREE.Mesh(wristGeo, this.skinMat);
      wristMesh.position.set(0, -0.002, -0.048);
      forearmGroup.add(wristMesh);

      const palmMesh = new THREE.Mesh(palmGeo, this.skinMat);
      palmMesh.position.set(0, 0, -0.035);
      handGroup.add(palmMesh);

      const knucklePlate = new THREE.Mesh(knucklePlateGeo, this.gloveAccentMat);
      knucklePlate.position.set(0, 0.032, -0.042);
      handGroup.add(knucklePlate);

      const thumbMesh = new THREE.Mesh(thumbGeo, this.skinMat);
      thumbMesh.position.set(-sideSign * 0.04, 0.024, -0.028);
      thumbMesh.rotation.z = sideSign * 0.35;
      handGroup.add(thumbMesh);

      handGroup.position.set(0, 0, -0.065);
      forearmGroup.add(handGroup);
      armGroup.add(forearmGroup);
      this.armsPivot.add(armGroup);
    };

    buildSingleArm(this.rightArmGroup, this.rightForearmGroup, this.rightHandGroup, 1);
    buildSingleArm(this.leftArmGroup, this.leftForearmGroup, this.leftHandGroup, -1);

    this.root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        mesh.frustumCulled = false;
      }
    });
  }

  syncAppearance(customization: R6Customization, primaryAccentHex: string): void {
    const key = `${customization.skinId}:${customization.topId}:${primaryAccentHex}`;
    if (key === this.lastAppearenceKey) return;
    this.lastAppearenceKey = key;

    const skinOpt = getSkinOption(customization.skinId);
    const topOpt = getTopOption(customization.topId);
    this.skinMat.color.set(skinOpt.skinBaseHex);
    this.sleeveMat.color.set(topOpt.primaryHex || '#1e293b');
    this.cuffMat.color.set(topOpt.secondaryHex || '#0f172a');
    this.gloveAccentMat.color.set(primaryAccentHex || '#38bdf8');
  }

  private syncWeaponModel(
    weaponDef: WeaponDefinition | null,
    weaponSkin: WeaponSkinStyleInput | null,
  ): void {
    const targetId = weaponDef ? weaponDef.id : null;
    const targetSkinId = weaponSkin ? weaponSkin.id : null;

    if (targetId !== this.activeWeaponId) {
      if (this.activeWeaponRig) {
        this.weaponHolder.remove(this.activeWeaponRig.root);
        this.disposeWeaponRig(this.activeWeaponRig.root);
        this.activeWeaponRig = null;
      }
      this.activeWeaponId = targetId;
      this.activeSkinId = null;
      this.activeWeaponCategory = weaponDef ? weaponDef.type.toUpperCase() : null;

      if (weaponDef) {
        const rig = instantiateWeaponRig(weaponDef);
        rig.root.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (mesh.isMesh) {
            mesh.castShadow = false;
            mesh.receiveShadow = false;
            mesh.frustumCulled = false;
          }
        });
        this.weaponHolder.add(rig.root);
        this.activeWeaponRig = rig;
      }
    }

    if (this.activeWeaponRig && targetSkinId !== this.activeSkinId) {
      this.activeSkinId = targetSkinId;
      applyWeaponSkinToGroup(this.activeWeaponRig.root, weaponSkin);
    }
  }

  private disposeWeaponRig(group: THREE.Object3D): void {
    group.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const skinMat = mesh.userData.__skinMaterial as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(skinMat)) {
        for (const m of skinMat) m.dispose();
      } else if (skinMat) {
        skinMat.dispose();
      }
    });
  }

  syncRootToCamera(camera: THREE.Camera): void {
    this.root.position.copy(camera.position);
    this.root.quaternion.copy(camera.quaternion);
    this.root.updateMatrixWorld(true);
  }

  isActiveAndVisible(): boolean {
    return this.root.visible && this.activeWeaponRig !== null;
  }

  getSightWorldPosition(out: THREE.Vector3, camera?: THREE.Camera): boolean {
    if (!this.activeWeaponRig) return false;
    if (camera) {
      this.syncRootToCamera(camera);
    } else {
      this.root.updateMatrixWorld(true);
    }
    this.activeWeaponRig.sightAnchor.getWorldPosition(out);
    return true;
  }

  getMuzzleWorldPosition(out: THREE.Vector3, camera?: THREE.Camera): boolean {
    if (!this.activeWeaponRig) return false;
    if (camera) {
      this.syncRootToCamera(camera);
    } else {
      this.root.updateMatrixWorld(true);
    }
    this.activeWeaponRig.muzzleAnchor.getWorldPosition(out);
    return true;
  }

  getEjectionWorldPosition(out: THREE.Vector3, camera?: THREE.Camera): boolean {
    if (!this.activeWeaponRig) return false;
    if (camera) {
      this.syncRootToCamera(camera);
    } else {
      this.root.updateMatrixWorld(true);
    }
    this.activeWeaponRig.ejectionAnchor.getWorldPosition(out);
    return true;
  }

  update(params: FirstPersonViewmodelUpdateParams): void {
    const {
      delta,
      elapsed,
      camera,
      fpsBlend,
      scopeBlend,
      isAiming,
      isSprinting,
      isCrouching,
      isProne,
      isAlive,
      isEmoting,
      isHealing,
      isZiplining,
      isVaulting,
      isSitting,
      isOrbitCamera,
      isAirborne,
      isReloading,
      reloadProgress,
      isSwitchingWeapon,
      snapshot,
      weaponDef,
      weaponSkin,
      world,
    } = params;

    this.syncWeaponModel(weaponDef, weaponSkin);

    // Keep weapon and hands visible in FPS at all times (including ADS/scope),
    // and also bring up the first-person aiming viewmodel when aiming/scoping from TPS.
    const isScopedInEyeView =
      scopeBlend > 0.25 && weaponDef !== null && this.activeWeaponCategory !== 'MELEE';
    const shouldShow =
      (fpsBlend > 0.55 || isScopedInEyeView) &&
      isAlive &&
      !isOrbitCamera &&
      !isAirborne &&
      !isEmoting &&
      !isZiplining &&
      !isVaulting &&
      !isSitting;

    const wasVisible = this.root.visible;
    this.root.visible = shouldShow;
    if (!shouldShow) {
      this.hasLastCamForward = false;
      if (!isAiming) {
        this.adsBlend = 0;
      }
      return;
    }

    if (!wasVisible && isScopedInEyeView && fpsBlend <= 0.55) {
      this.adsBlend = clamp(scopeBlend, 0.45, 1);
    }

    // Smooth camera angular sway lag (heavily damped in ADS so 3D sight stays centered on reticle)
    camera.getWorldDirection(this.tempForward);
    if (this.hasLastCamForward && delta > 0.0001) {
      const dfx = this.tempForward.x - this.lastCamForwardX;
      const dfy = this.tempForward.y - this.lastCamForwardY;
      const dfz = this.tempForward.z - this.lastCamForwardZ;
      // Project delta onto camera right/up approximately via camera quaternion inverse
      const rightX = Math.cos(Math.atan2(-this.tempForward.x, -this.tempForward.z));
      const rightZ = -Math.sin(Math.atan2(-this.tempForward.x, -this.tempForward.z));
      const yawVel = clamp((dfx * rightX + dfz * rightZ) / delta, -8, 8);
      const pitchVel = clamp(dfy / delta, -8, 8);
      const swayScale = 1 - this.adsBlend * 0.94;
      this.lookSwayX = damp(this.lookSwayX, clamp(-yawVel * 0.0045, -0.025, 0.025) * swayScale, 14, delta);
      this.lookSwayY = damp(this.lookSwayY, clamp(-pitchVel * 0.004, -0.02, 0.02) * swayScale, 14, delta);
    } else {
      this.hasLastCamForward = true;
    }
    this.lastCamForwardX = this.tempForward.x;
    this.lastCamForwardY = this.tempForward.y;
    this.lastCamForwardZ = this.tempForward.z;

    // Track shots, melee swings, and punches cleanly via snapshot actionSeq
    const overlay = snapshot.activeAction ?? (
      snapshot.animationState === 'Shoot' ||
      snapshot.animationState === 'Reload' ||
      snapshot.animationState === 'PunchLeft' ||
      snapshot.animationState === 'PunchRight'
        ? snapshot.animationState
        : null
    );
    const isShooting = overlay === 'Shoot';
    let triggeredThisFrame = false;
    if (isShooting || overlay === 'PunchLeft' || overlay === 'PunchRight') {
      if (snapshot.actionSeq !== undefined && snapshot.actionSeq !== this.lastActionSeq) {
        this.lastActionSeq = snapshot.actionSeq;
        triggeredThisFrame = true;
      } else if (snapshot.actionSeq === undefined && isShooting && !this.wasShootAction) {
        triggeredThisFrame = true;
      }
    }
    this.wasShootAction = isShooting;

    if (triggeredThisFrame && !isReloading && !isHealing) {
      if (overlay === 'PunchLeft' || overlay === 'PunchRight') {
        this.punchSide = overlay === 'PunchLeft' ? 'left' : 'right';
        this.punchTimer = this.punchDuration;
      } else if (this.activeWeaponCategory === 'MELEE') {
        this.meleeSwingTimer = this.meleeSwingDuration;
      } else if (weaponDef) {
        this.recoilAlternator = -this.recoilAlternator;
        const cat = weaponDef.type.toUpperCase();
        const kickZ =
          cat === 'SHOTGUN' || cat === 'SNIPER' || cat === 'DMR'
            ? 0.075
            : cat === 'PISTOL'
              ? 0.052
              : cat === 'SMG'
                ? 0.036
                : 0.048;
        const kickP =
          cat === 'SHOTGUN' || cat === 'SNIPER' || cat === 'DMR'
            ? 0.13
            : cat === 'PISTOL'
              ? 0.11
              : 0.065;
        this.recoilZ = clamp(this.recoilZ + kickZ * (1 - this.adsBlend * 0.42), 0, 0.11);
        this.recoilPitch = clamp(this.recoilPitch + kickP * (1 - this.adsBlend * 0.68), 0, 0.18);
        this.recoilYaw = clamp(
          this.recoilYaw + this.recoilAlternator * 0.014 * (1 - this.adsBlend * 0.78),
          -0.03,
          0.03,
        );
        this.recoilRoll = clamp(
          this.recoilRoll + this.recoilAlternator * 0.032 * (1 - this.adsBlend * 0.72),
          -0.06,
          0.06,
        );
        this.slideBlowback = 1;
      }
    }

    if (this.meleeSwingTimer > 0) this.meleeSwingTimer = Math.max(0, this.meleeSwingTimer - delta);
    if (this.punchTimer > 0) this.punchTimer = Math.max(0, this.punchTimer - delta);

    this.recoilZ = damp(this.recoilZ, 0, 22, delta);
    this.recoilPitch = damp(this.recoilPitch, 0, 20, delta);
    this.recoilYaw = damp(this.recoilYaw, 0, 18, delta);
    this.recoilRoll = damp(this.recoilRoll, 0, 18, delta);
    this.slideBlowback = damp(this.slideBlowback, 0, 28, delta);

    const canAimWeapon = isAiming && weaponDef !== null && this.activeWeaponCategory !== 'MELEE' && !isReloading;
    this.adsBlend = damp(this.adsBlend, canAimWeapon ? 1 : 0, 16, delta);
    this.sprintBlend = damp(this.sprintBlend, isSprinting && !canAimWeapon && !isReloading ? 1 : 0, 12, delta);
    this.reloadBlend = damp(this.reloadBlend, isReloading ? 1 : 0, 15, delta);
    this.switchDropBlend = damp(this.switchDropBlend, isSwitchingWeapon || isHealing ? 1 : 0, 18, delta);

    // Wall proximity raycast to pull viewmodel back cleanly when pressed against walls
    this.wallProbeAccum += delta;
    if (this.wallProbeAccum >= 0.05) {
      this.wallProbeAccum = 0;
      const meshes = world.getCameraCollisionMeshes() as THREE.Object3D[];
      if (meshes.length > 0 && weaponDef) {
        this.tempOrigin.copy(camera.position);
        this.raycaster.near = 0.05;
        this.raycaster.far = 0.88;
        this.raycaster.set(this.tempOrigin, this.tempForward);
        const hits = this.raycaster.intersectObjects(meshes, false);
        if (hits.length > 0 && hits[0].distance < 0.78) {
          this.cachedWallPullback = clamp((0.78 - hits[0].distance) / 0.45, 0, 1);
        } else {
          this.cachedWallPullback = 0;
        }
      } else {
        this.cachedWallPullback = 0;
      }
    }
    this.wallTuckBlend = damp(this.wallTuckBlend, this.cachedWallPullback, 16, delta);

    // Walk/run bob & idle breathing
    const horizSpeed = Math.hypot(snapshot.velocity.x, snapshot.velocity.z);
    const speedNorm = clamp(horizSpeed / 6.2, 0, 1.2);
    const stepFreq = isSprinting ? 11.4 : isCrouching ? 5.6 : 7.8;
    this.bobPhase += delta * (speedNorm > 0.06 ? stepFreq : 1.9);
    const bobWeight =
      (1 - this.adsBlend * 0.94) *
      (isProne ? 0.35 : isCrouching ? 0.6 : 1.0);
    const bobX =
      speedNorm > 0.06
        ? Math.cos(this.bobPhase) * (isSprinting ? 0.022 : 0.011) * speedNorm * bobWeight
        : Math.sin(this.bobPhase * 0.8) * 0.0022 * bobWeight;
    const bobY =
      speedNorm > 0.06
        ? Math.abs(Math.sin(this.bobPhase)) * (isSprinting ? 0.022 : 0.01) * speedNorm * bobWeight
        : Math.cos(this.bobPhase * 0.8) * 0.0028 * bobWeight;

    // Pose weaponHolder inside swayPivot
    if (weaponDef && this.activeWeaponRig) {
      this.weaponHolder.visible = true;
      const rig = this.activeWeaponRig;
      const cat = weaponDef.type.toUpperCase();
      const hipX = cat === 'PISTOL' ? 0.19 : 0.22;
      const hipY = cat === 'PISTOL' ? -0.19 : -0.21;
      const hipZ = cat === 'PISTOL' ? -0.42 : cat === 'SNIPER' || cat === 'DMR' ? -0.48 : -0.44;

      // True Combat Arena optical / iron-sight alignment: bring activeWeaponRig.sightAnchor directly to camera center (0, 0)
      const adsX = rig.sightRestPos.x;
      const adsY = -rig.sightRestPos.y;
      const adsZ = rig.sightRestPos.z - rig.adsEyeRelief;

      let posX = hipX + (adsX - hipX) * this.adsBlend;
      let posY = hipY + (adsY - hipY) * this.adsBlend;
      let posZ = hipZ + (adsZ - hipZ) * this.adsBlend;

      let pitchX = 0;
      let yawY = Math.PI;
      let rollZ = 0;

      if (cat === 'MELEE') {
        posX = 0.24;
        posY = -0.22;
        posZ = -0.44;
        pitchX = 0.25;
        yawY = Math.PI - 0.18;
        rollZ = -0.22;
        if (this.meleeSwingTimer > 0) {
          const t = 1 - this.meleeSwingTimer / this.meleeSwingDuration;
          const arc = Math.sin(t * Math.PI);
          posX -= arc * 0.34;
          posY += arc * 0.08;
          posZ -= arc * 0.14;
          pitchX -= arc * 0.85;
          yawY += arc * 0.95;
          rollZ += arc * 0.72;
        }
      }

      // Sprint cant (weapon tilted across chest)
      if (this.sprintBlend > 0.01 && cat !== 'MELEE') {
        posX -= 0.065 * this.sprintBlend;
        posY -= 0.038 * this.sprintBlend;
        posZ += 0.02 * this.sprintBlend;
        yawY += 0.56 * this.sprintBlend;
        pitchX -= 0.18 * this.sprintBlend;
        rollZ += 0.28 * this.sprintBlend;
      }

      // Reload tilt & magazine cycle
      if (this.reloadBlend > 0.01) {
        const rp = clamp(reloadProgress, 0, 1);
        const magPhase = Math.sin(rp * Math.PI);
        posX -= 0.04 * this.reloadBlend;
        posY -= (0.085 + magPhase * 0.045) * this.reloadBlend;
        pitchX -= 0.36 * this.reloadBlend;
        yawY += 0.28 * this.reloadBlend;
        rollZ -= 0.42 * this.reloadBlend;
        if (this.activeWeaponRig.magazineNode) {
          this.activeWeaponRig.magazineNode.position.y =
            this.activeWeaponRig.magazineRestPos.y - magPhase * 0.14 * this.reloadBlend;
        }
      } else if (this.activeWeaponRig.magazineNode) {
        this.activeWeaponRig.magazineNode.position.y = this.activeWeaponRig.magazineRestPos.y;
      }

      // Slide / bolt blowback on fire
      if (this.activeWeaponRig.slideNode) {
        this.activeWeaponRig.slideNode.position.z =
          this.activeWeaponRig.slideRestZ - this.slideBlowback * 0.045;
      }
      if (this.activeWeaponRig.boltHandleNode) {
        this.activeWeaponRig.boltHandleNode.position.z =
          this.activeWeaponRig.boltRestPos.z - this.slideBlowback * 0.05;
      }

      // Switch / heal dip
      posY -= this.switchDropBlend * 0.28;
      pitchX -= this.switchDropBlend * 0.48;

      // Wall tuck pullback (reduced rotational swing in ADS so peeking cover stays on target)
      posZ += this.wallTuckBlend * 0.24 * (1 - this.adsBlend * 0.7);
      posY -= this.wallTuckBlend * 0.05 * (1 - this.adsBlend * 0.85);
      yawY += this.wallTuckBlend * 0.42 * (1 - this.adsBlend * 0.9);

      // Firing kickback
      posZ += this.recoilZ;
      pitchX += this.recoilPitch;
      yawY += this.recoilYaw;
      rollZ += this.recoilRoll;

      this.weaponHolder.position.set(posX, posY, posZ);
      this.weaponHolder.rotation.set(-pitchX, yawY, -rollZ, 'YXZ');

      // Anchor FPS right & left hands onto the weapon grip & foregrip dynamically without obstructing optics
      const armPitch = pitchX;
      const armYaw = yawY - Math.PI;
      const armRoll = rollZ;
      const rOffX = 0.012 - 0.004 * this.adsBlend;
      const rOffY = -0.088 - 0.008 * this.adsBlend;
      const rOffZ = 0.095 - 0.015 * this.adsBlend;
      this.rightArmGroup.visible = true;
      this.rightArmGroup.position.set(posX + rOffX, posY + rOffY, posZ + rOffZ);
      this.rightArmGroup.rotation.set(armPitch - 0.14, armYaw - 0.14, armRoll - 0.08, 'YXZ');
      this.rightForearmGroup.position.set(0, 0, 0);
      this.rightForearmGroup.rotation.set(0, 0, 0);

      const showLeftHand =
        cat !== 'PISTOL' && cat !== 'MELEE' && this.reloadBlend < 0.35;
      if (cat === 'PISTOL') {
        // Support palm cups under pistol grip smoothly
        this.leftArmGroup.visible = true;
        this.leftArmGroup.position.set(posX - 0.032, posY - 0.104 - 0.006 * this.adsBlend, posZ + 0.085);
        this.leftArmGroup.rotation.set(armPitch - 0.12, armYaw + 0.34, armRoll + 0.18, 'YXZ');
      } else if (cat === 'MELEE') {
        this.leftArmGroup.visible = false;
      } else {
        this.leftArmGroup.visible = true;
        const reloadDrop = showLeftHand ? 0 : 0.14 * this.reloadBlend;
        this.leftArmGroup.position.set(
          posX - 0.036 - 0.006 * this.adsBlend,
          posY - 0.058 - 0.01 * this.adsBlend - reloadDrop,
          posZ - 0.2,
        );
        this.leftArmGroup.rotation.set(armPitch - 0.08, armYaw + 0.44, armRoll + 0.2, 'YXZ');
      }
    } else {
      // Unarmed FPS tactical guard fists
      this.weaponHolder.visible = false;
      this.rightArmGroup.visible = true;
      this.leftArmGroup.visible = true;

      let rPunchZ = 0;
      let lPunchZ = 0;
      let rPunchX = 0;
      let lPunchX = 0;
      if (this.punchTimer > 0) {
        const t = 1 - this.punchTimer / this.punchDuration;
        const jab = Math.sin(t * Math.PI);
        if (this.punchSide === 'right') {
          rPunchZ = -jab * 0.28;
          rPunchX = -jab * 0.1;
        } else {
          lPunchZ = -jab * 0.28;
          lPunchX = jab * 0.1;
        }
      }

      const sprintDip = this.sprintBlend * 0.08;
      this.rightArmGroup.position.set(0.24 + rPunchX, -0.24 - sprintDip, -0.34 + rPunchZ);
      this.rightArmGroup.rotation.set(-0.22, -0.18, -0.12, 'YXZ');

      this.leftArmGroup.position.set(-0.24 + lPunchX, -0.24 - sprintDip, -0.36 + lPunchZ);
      this.leftArmGroup.rotation.set(-0.22, 0.18, 0.12, 'YXZ');
    }

    this.swayPivot.position.set(bobX + this.lookSwayX, -bobY + this.lookSwayY, 0);
    this.syncRootToCamera(camera);
    void elapsed;
  }

  dispose(): void {
    if (this.activeWeaponRig) {
      this.weaponHolder.remove(this.activeWeaponRig.root);
      this.disposeWeaponRig(this.activeWeaponRig.root);
      this.activeWeaponRig = null;
    }
    for (const g of this.disposedGeos) {
      g.dispose();
    }
    this.disposedGeos.length = 0;
    this.skinMat.dispose();
    this.sleeveMat.dispose();
    this.cuffMat.dispose();
    this.gloveAccentMat.dispose();
  }
}
