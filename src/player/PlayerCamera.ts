import * as THREE from 'three';
import type {
  CameraPerspective,
  Subsystem,
  TpsShoulderSide,
  ViewportMetrics,
} from '../core/Types';
import { clamp, damp, SCRATCH_VEC3_A, SCRATCH_VEC3_B } from '../utils/MathUtils';
import type { PlayerCollisionWorld } from './IPlayerController';

export interface TpsCameraConfig {
  distance: number;
  heightOffset: number;
  shoulderSide: TpsShoulderSide;
}

export class PlayerCamera implements Subsystem {
  readonly camera: THREE.PerspectiveCamera;

  private yaw = 0.0;
  private pitch = 0.19;
  private desiredDistance = 3.65;
  private currentDistance = 3.65;

  private targetYaw = 0.0;
  private targetPitch = 0.19;
  private targetDistance = 3.65;

  private perspectiveMode: CameraPerspective = 'tps';
  private fpsBlend = 0;
  private tpsBaseDistance = 3.65;
  private tpsHeightOffset = 0;
  private tpsShoulderSide: TpsShoulderSide = 'right';
  private currentShoulderSign = 1;

  private sensitivity = 1.0;
  private adsSensitivity = 1.0;
  private aimStability = 0.5;
  private invertY = false;
  private prevDeltaYaw = 0;
  private prevDeltaPitch = 0;

  private readonly pivotPos = new THREE.Vector3(0, 1.46, 0);
  private readonly aimPivotPos = new THREE.Vector3(0, 1.46, 0);
  private readonly desiredPos = new THREE.Vector3(0, 2.2, 3.65);
  private readonly currentPos = new THREE.Vector3(0, 2.2, 3.65);
  private readonly prevPlayerPos = new THREE.Vector3();
  private hasPrevPlayerPos = false;
  private smoothedMoveSpeed = 0;
  private fpsBobPhase = 0;

  private readonly raycaster = new THREE.Raycaster();
  private currentShoulderOffset = 0.48;
  private baseShoulderOffset = 0.48;

  private readonly baseFov = 58;
  private responsiveBaseFov = 58;
  private currentFov = 58;
  private currentNear = 0.08;

  private scopeBlend = 0;
  private targetScopeZoom = 2.0;
  private waitingPitchClamped = false;

  private recoilYaw = 0;
  private recoilPitch = 0;
  private recoilHoldTimer = 0;
  private aimAssistLockActive = false;

  private swayYawOffset = 0;
  private swayPitchOffset = 0;

  private readonly lookTargetPos = new THREE.Vector3();
  private readonly probeOrigin = new THREE.Vector3();
  private readonly probeForward = new THREE.Vector3();
  private readonly probeRight = new THREE.Vector3();
  private readonly probeSideDir = new THREE.Vector3();
  private readonly probeUp = new THREE.Vector3();
  private readonly wallProbeDir = new THREE.Vector3();
  private readonly worldUp = new THREE.Vector3(0, 1, 0);

  constructor(metrics: ViewportMetrics) {
    this.responsiveBaseFov = this.computeResponsiveFov(metrics);
    this.baseShoulderOffset = this.computeShoulderOffset(metrics);
    this.currentShoulderOffset = this.baseShoulderOffset;
    this.currentFov = this.responsiveBaseFov;
    this.camera = new THREE.PerspectiveCamera(
      this.responsiveBaseFov,
      metrics.aspectRatio,
      this.currentNear,
      2000,
    );
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.pivotPos);
  }

  getYaw(): number {
    return this.yaw;
  }

  getPitch(): number {
    return this.pitch;
  }

  getTargetYaw(): number {
    return this.targetYaw;
  }

  getTargetPitch(): number {
    return this.targetPitch;
  }

  setPerspective(mode: CameraPerspective, immediate = false): void {
    this.perspectiveMode = mode;
    if (immediate) {
      this.fpsBlend = mode === 'fps' ? 1 : 0;
      const targetNear = this.fpsBlend > 0.35 || this.scopeBlend > 0.35 ? 0.035 : 0.08;
      if (Math.abs(this.camera.near - targetNear) > 0.002) {
        this.currentNear = targetNear;
        this.camera.near = targetNear;
        this.camera.updateProjectionMatrix();
      }
    }
  }

  getPerspective(): CameraPerspective {
    return this.perspectiveMode;
  }

  togglePerspective(): CameraPerspective {
    const next: CameraPerspective = this.perspectiveMode === 'fps' ? 'tps' : 'fps';
    this.setPerspective(next, false);
    return next;
  }

  getFpsBlend(): number {
    return this.fpsBlend;
  }

  isFirstPersonCamera(): boolean {
    return this.perspectiveMode === 'fps' || this.fpsBlend > 0.55;
  }

  isFirstPersonViewActive(): boolean {
    return this.fpsBlend > 0.45 || this.scopeBlend > 0.45;
  }

  setTpsCameraConfig(config: Partial<TpsCameraConfig>, immediate = false): void {
    if (typeof config.distance === 'number' && Number.isFinite(config.distance)) {
      this.tpsBaseDistance = clamp(config.distance, 2.4, 6.0);
      this.targetDistance = this.tpsBaseDistance;
      if (immediate) {
        this.desiredDistance = this.tpsBaseDistance;
        this.currentDistance = this.tpsBaseDistance;
      }
    }
    if (typeof config.heightOffset === 'number' && Number.isFinite(config.heightOffset)) {
      this.tpsHeightOffset = clamp(config.heightOffset, -0.25, 0.45);
    }
    if (config.shoulderSide === 'left' || config.shoulderSide === 'right') {
      this.tpsShoulderSide = config.shoulderSide;
      if (immediate) {
        this.currentShoulderSign = config.shoulderSide === 'left' ? -1 : 1;
      }
    }
  }

  swapTpsShoulder(): TpsShoulderSide {
    this.tpsShoulderSide = this.tpsShoulderSide === 'right' ? 'left' : 'right';
    return this.tpsShoulderSide;
  }

  getTpsCameraConfig(): TpsCameraConfig {
    return {
      distance: this.tpsBaseDistance,
      heightOffset: this.tpsHeightOffset,
      shoulderSide: this.tpsShoulderSide,
    };
  }

  setScopeTargetZoom(zoom: number): void {
    this.targetScopeZoom = clamp(zoom, 1.25, 10.0);
  }

  setFarClip(far: number): void {
    const nextFar = clamp(far, 500, 2200);
    if (Math.abs(this.camera.far - nextFar) > 1) {
      this.camera.far = nextFar;
      this.camera.updateProjectionMatrix();
    }
  }

  getScopeBlend(): number {
    return this.scopeBlend;
  }

  shouldHidePlayerMesh(): boolean {
    const thirdPersonWeight = (1 - this.scopeBlend) * (1 - this.fpsBlend);
    return (
      this.fpsBlend > 0.55 ||
      this.scopeBlend > 0.25 ||
      this.currentDistance * thirdPersonWeight < 0.58
    );
  }

  isFirstPersonScoped(): boolean {
    return this.scopeBlend > 0.25;
  }

  /**
   * Scales look sensitivity proportionally to current optical magnification (FOV tangent ratio)
   * and blends in the user's independent ADS Sensitivity setting when aiming or scoped.
   */
  getAimSensitivityScale(isAiming = false): number {
    const baseTan = Math.tan(THREE.MathUtils.degToRad(this.responsiveBaseFov * 0.5));
    const currTan = Math.tan(THREE.MathUtils.degToRad(this.currentFov * 0.5));
    const ratio = clamp(currTan / Math.max(0.01, baseTan), 0.08, 1.0);
    const opticalScale = clamp(Math.pow(ratio, 0.84), 0.14, 1.0);
    const adsBlend = isAiming ? Math.max(0.7, this.scopeBlend) : this.scopeBlend;
    const userAdsScale = 1.0 + (this.adsSensitivity - 1.0) * adsBlend;
    return opticalScale * userAdsScale;
  }

  getCurrentZoomFactor(): number {
    const baseTan = Math.tan(THREE.MathUtils.degToRad(this.responsiveBaseFov * 0.5));
    const currTan = Math.tan(THREE.MathUtils.degToRad(this.currentFov * 0.5));
    return clamp(baseTan / Math.max(0.005, currTan), 1.0, 12.0);
  }

  private static readonly MIN_PITCH = -1.46;
  private static readonly MAX_PITCH = 1.46;

  private getMinPitch(): number {
    return PlayerCamera.MIN_PITCH;
  }

  private getMaxPitch(): number {
    return PlayerCamera.MAX_PITCH;
  }

  setAimAssistLockActive(active: boolean): void {
    this.aimAssistLockActive = active;
  }

  setWeaponSway(
    _swayMult: number,
    _isMoving: boolean,
    _isCrouching = false,
    _isProne = false,
  ): void {
    // Scope aim stays rock-steady without artificial sway oscillation.
  }

  resetRecoil(): void {
    this.recoilYaw = 0;
    this.recoilPitch = 0;
    this.recoilHoldTimer = 0;
    this.swayYawOffset = 0;
    this.swayPitchOffset = 0;
  }

  setWaitingPitchClamp(enabled: boolean): void {
    this.waitingPitchClamped = enabled;
    if (enabled) {
      this.scopeBlend = 0;
      this.resetRecoil();
      const minPitch = this.getMinPitch();
      const maxPitch = this.getMaxPitch();
      this.targetPitch = clamp(this.targetPitch, minPitch, maxPitch);
      this.pitch = clamp(this.pitch, minPitch, maxPitch);
    }
  }

  resetScope(): void {
    this.scopeBlend = 0;
    this.swayYawOffset = 0;
    this.swayPitchOffset = 0;
    const minPitch = this.getMinPitch();
    const maxPitch = this.getMaxPitch();
    this.targetPitch = clamp(this.targetPitch, minPitch, maxPitch);
    this.pitch = clamp(this.pitch, minPitch, maxPitch);
    this.currentFov = this.responsiveBaseFov + (this.perspectiveMode === 'fps' ? 4 : 0);
    if (Math.abs(this.camera.fov - this.currentFov) > 0.01) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }
  }

  setAirborneAngles(yaw: number, pitch = 0.45): void {
    this.resetRecoil();
    this.yaw = yaw;
    this.targetYaw = yaw;
    this.pitch = clamp(pitch, this.getMinPitch(), this.getMaxPitch());
    this.targetPitch = this.pitch;
    this.scopeBlend = 0;
  }

  setOptions(
    sensitivity: number,
    invertY: boolean,
    adsSensitivity = 1.0,
    aimStability = 0.5,
  ): void {
    this.sensitivity = clamp(sensitivity, 0.2, 3.0);
    this.adsSensitivity = clamp(adsSensitivity, 0.2, 3.0);
    this.aimStability = clamp(aimStability, 0, 1);
    this.invertY = invertY;
  }

  addLookDelta(deltaYaw: number, deltaPitch: number, isAiming = false): void {
    let effYaw = deltaYaw;
    let effPitch = deltaPitch;

    if (this.aimStability > 0.01) {
      const stab = this.aimStability;
      const threshold = isAiming || this.scopeBlend > 0.2 ? 0.0045 : 0.0025;
      // Attenuate tiny high-frequency opposite-direction micro-tremors while keeping deliberate turns 1:1
      if (
        this.prevDeltaYaw !== 0 &&
        Math.sign(effYaw) !== Math.sign(this.prevDeltaYaw) &&
        Math.abs(effYaw) < threshold
      ) {
        effYaw *= 1 - 0.38 * stab;
      }
      if (
        this.prevDeltaPitch !== 0 &&
        Math.sign(effPitch) !== Math.sign(this.prevDeltaPitch) &&
        Math.abs(effPitch) < threshold
      ) {
        effPitch *= 1 - 0.42 * stab;
      }
    }

    this.prevDeltaYaw = deltaYaw;
    this.prevDeltaPitch = deltaPitch;

    this.targetYaw -= effYaw * this.sensitivity;
    const pitchSign = this.invertY ? -1 : 1;
    let remainingPitchDelta = effPitch * this.sensitivity * pitchSign;
    if (remainingPitchDelta > 0 && this.recoilPitch < 0) {
      const absorb = Math.min(-this.recoilPitch, remainingPitchDelta);
      this.recoilPitch += absorb;
      remainingPitchDelta -= absorb;
    }
    this.targetPitch = clamp(
      this.targetPitch + remainingPitchDelta,
      this.getMinPitch(),
      this.getMaxPitch(),
    );
  }

  addRecoilKick(deltaYaw: number, deltaPitch: number): void {
    const zoom = this.getCurrentZoomFactor();
    const zoomScale = clamp(1 / Math.sqrt(zoom), 0.32, 1.0);
    const lockScale = this.aimAssistLockActive ? 0.14 : 0.48;
    const kickScale = lockScale * zoomScale;

    const maxPitchUpRad = (this.aimAssistLockActive ? 0.0085 : 0.052) * zoomScale;
    const maxYawRad = (this.aimAssistLockActive ? 0.005 : 0.024) * zoomScale;

    this.recoilYaw = clamp(this.recoilYaw + deltaYaw * kickScale, -maxYawRad, maxYawRad);
    this.recoilPitch = clamp(
      this.recoilPitch + deltaPitch * kickScale,
      -maxPitchUpRad,
      0.015,
    );
    this.recoilHoldTimer = this.aimAssistLockActive ? 0.04 : 0.095;
  }

  applyAimAssistDelta(deltaYaw: number, deltaPitch: number): void {
    this.targetYaw += deltaYaw;
    this.targetPitch = clamp(
      this.targetPitch + deltaPitch,
      this.getMinPitch(),
      this.getMaxPitch(),
    );
  }

  getAimRay(outOrigin: THREE.Vector3, outDirection: THREE.Vector3): void {
    outOrigin.copy(this.camera.position);
    this.camera.getWorldDirection(outDirection);
  }

  addZoomDelta(deltaDistance: number): void {
    if (this.perspectiveMode === 'fps') return;
    this.targetDistance = clamp(this.targetDistance + deltaDistance, 2.4, 7.2);
  }

  snapToPlayer(playerPos: THREE.Vector3): void {
    this.scopeBlend = 0;
    this.fpsBlend = this.perspectiveMode === 'fps' ? 1 : 0;
    this.currentShoulderSign = this.tpsShoulderSide === 'left' ? -1 : 1;
    this.smoothedMoveSpeed = 0;
    this.fpsBobPhase = 0;
    this.prevPlayerPos.copy(playerPos);
    this.hasPrevPlayerPos = true;
    this.resetRecoil();

    const thirdPersonWeight = 1 - this.fpsBlend;
    this.pivotPos.set(
      playerPos.x,
      playerPos.y + 1.46 + this.tpsHeightOffset * thirdPersonWeight,
      playerPos.z,
    );
    this.yaw = this.targetYaw;
    this.pitch = clamp(this.targetPitch, this.getMinPitch(), this.getMaxPitch());
    this.targetPitch = this.pitch;
    this.desiredDistance = this.targetDistance;
    this.currentDistance = this.targetDistance;
    this.currentShoulderOffset =
      this.baseShoulderOffset * this.currentShoulderSign * thirdPersonWeight;

    const targetNear = this.fpsBlend > 0.35 ? 0.035 : 0.08;
    const targetFov = this.responsiveBaseFov + 4 * this.fpsBlend;
    let projDirty = false;
    if (Math.abs(this.camera.near - targetNear) > 0.002) {
      this.currentNear = targetNear;
      this.camera.near = targetNear;
      projDirty = true;
    }
    if (Math.abs(this.camera.fov - targetFov) > 0.01) {
      this.currentFov = targetFov;
      this.camera.fov = targetFov;
      projDirty = true;
    }
    if (projDirty) {
      this.camera.updateProjectionMatrix();
    }

    this.probeRight.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    this.aimPivotPos.copy(this.pivotPos).addScaledVector(this.probeRight, this.currentShoulderOffset);

    const effectiveDistance = this.currentDistance * thirdPersonWeight + 0.02 * (1 - thirdPersonWeight);
    const horiz = Math.cos(this.pitch) * effectiveDistance;
    const vert = Math.sin(this.pitch) * effectiveDistance;
    this.currentPos.set(
      this.aimPivotPos.x + Math.sin(this.yaw) * horiz,
      this.aimPivotPos.y + vert,
      this.aimPivotPos.z + Math.cos(this.yaw) * horiz,
    );
    this.camera.position.copy(this.currentPos);
    this.lookTargetPos.set(
      this.aimPivotPos.x - Math.sin(this.yaw) * Math.cos(this.pitch) * 24,
      this.aimPivotPos.y - Math.sin(this.pitch) * 24,
      this.aimPivotPos.z - Math.cos(this.yaw) * Math.cos(this.pitch) * 24,
    );
    this.camera.lookAt(this.lookTargetPos);
  }

  updateViewport(metrics: ViewportMetrics): void {
    this.camera.aspect = metrics.aspectRatio;
    this.responsiveBaseFov = this.computeResponsiveFov(metrics);
    this.baseShoulderOffset = this.computeShoulderOffset(metrics);
    if (this.scopeBlend < 0.05) {
      this.currentFov = this.responsiveBaseFov + 4 * this.fpsBlend;
      this.camera.fov = this.currentFov;
    }
    this.camera.updateProjectionMatrix();
  }

  updateAirborne(
    delta: number,
    elapsed: number,
    targetPos: THREE.Vector3,
    phase: 'airplane' | 'freefall' | 'parachute',
    totalSpeedMps: number,
    world: PlayerCollisionWorld,
  ): void {
    this.scopeBlend = 0;
    this.fpsBlend = damp(this.fpsBlend, 0, 12, delta);
    if (this.fpsBlend < 0.002) this.fpsBlend = 0;

    let projDirty = false;
    if (Math.abs(this.camera.near - 0.08) > 0.002) {
      this.currentNear = 0.08;
      this.camera.near = 0.08;
      projDirty = true;
    }

    const rotLambda = 12;
    this.yaw = damp(this.yaw, this.targetYaw, rotLambda, delta);
    this.pitch = damp(this.pitch, this.targetPitch, rotLambda, delta);

    const targetDist =
      phase === 'airplane'
        ? 22.0
        : phase === 'freefall'
          ? 7.8 + clamp((totalSpeedMps - 24) * 0.06, 0, 2.2)
          : 9.2;
    this.currentDistance = damp(this.currentDistance, targetDist, 5.5, delta);

    const targetFovBoost =
      phase === 'airplane'
        ? 7
        : phase === 'freefall'
          ? clamp((totalSpeedMps - 18) * 0.48, 4, 19)
          : 4;
    const desiredFov = this.responsiveBaseFov + targetFovBoost;
    this.currentFov = damp(this.currentFov, desiredFov, 5.5, delta);
    if (Math.abs(this.camera.fov - this.currentFov) > 0.04) {
      this.camera.fov = this.currentFov;
      projDirty = true;
    }
    if (projDirty) {
      this.camera.updateProjectionMatrix();
    }

    const pivotOffsetY = phase === 'airplane' ? 1.8 : 1.1;
    const followRate = phase === 'airplane' ? 10 : 16;
    this.pivotPos.x = damp(this.pivotPos.x, targetPos.x, followRate, delta);
    this.pivotPos.y = damp(this.pivotPos.y, targetPos.y + pivotOffsetY, followRate, delta);
    this.pivotPos.z = damp(this.pivotPos.z, targetPos.z, followRate, delta);

    const cosPitch = Math.cos(this.pitch);
    const forwardX = -Math.sin(this.yaw) * cosPitch;
    const forwardY = -Math.sin(this.pitch);
    const forwardZ = -Math.cos(this.yaw) * cosPitch;

    let camDist = this.currentDistance;
    let finalX = this.pivotPos.x - forwardX * camDist;
    let finalZ = this.pivotPos.z - forwardZ * camDist;
    let finalY = this.pivotPos.y - forwardY * camDist;
    const minGround = world.getGroundHeightAt(finalX, finalZ, targetPos.y + 0.5) + 0.55;
    if (finalY < minGround && forwardY > 0.02) {
      const tRay = clamp((this.pivotPos.y - minGround) / forwardY, 0.45, camDist);
      camDist = tRay;
      finalX = this.pivotPos.x - forwardX * camDist;
      finalZ = this.pivotPos.z - forwardZ * camDist;
      finalY = this.pivotPos.y - forwardY * camDist;
    }
    const minGroundClamped = world.getGroundHeightAt(finalX, finalZ, targetPos.y + 0.5) + 0.55;
    finalY = Math.max(minGroundClamped, finalY);

    // Subtle high-speed wind buffet shake during nose-dive
    if (phase === 'freefall' && totalSpeedMps > 32) {
      const buffet = clamp((totalSpeedMps - 32) / 26, 0, 1) * 0.085;
      finalY += Math.sin(elapsed * 37) * buffet;
    }

    this.currentPos.set(finalX, finalY, finalZ);
    this.camera.position.copy(this.currentPos);
    this.lookTargetPos.set(
      this.pivotPos.x + forwardX * 24,
      this.pivotPos.y + forwardY * 24,
      this.pivotPos.z + forwardZ * 24,
    );
    this.camera.lookAt(this.lookTargetPos);
  }

  update(
    delta: number,
    playerPos: THREE.Vector3,
    isSprinting: boolean,
    world: PlayerCollisionWorld,
    isCrouching = false,
    isAiming = false,
    isSitting = false,
    isProne = false,
  ): void {
    const effectiveAiming = isAiming && !this.waitingPitchClamped;
    const minPitch = this.getMinPitch();
    const maxPitch = this.getMaxPitch();
    this.targetPitch = clamp(this.targetPitch, minPitch, maxPitch);

    const targetFpsBlend = this.perspectiveMode === 'fps' ? 1 : 0;
    this.fpsBlend = damp(this.fpsBlend, targetFpsBlend, 14, delta);
    if (targetFpsBlend === 0 && this.fpsBlend < 0.002) {
      this.fpsBlend = 0;
    } else if (targetFpsBlend === 1 && this.fpsBlend > 0.998) {
      this.fpsBlend = 1;
    }

    const targetShoulderSign = this.tpsShoulderSide === 'left' ? -1 : 1;
    this.currentShoulderSign = damp(this.currentShoulderSign, targetShoulderSign, 12, delta);
    if (Math.abs(this.currentShoulderSign - targetShoulderSign) < 0.002) {
      this.currentShoulderSign = targetShoulderSign;
    }

    const scopeRate = effectiveAiming ? 12 : 15;
    this.scopeBlend = damp(this.scopeBlend, effectiveAiming ? 1 : 0, scopeRate, delta);
    if (!effectiveAiming && this.scopeBlend < 0.002) {
      this.scopeBlend = 0;
    } else if (effectiveAiming && this.scopeBlend > 0.998) {
      this.scopeBlend = 1;
    }

    // Track horizontal speed smoothly for natural FPS step/breath head bob
    if (this.hasPrevPlayerPos && delta > 0.0001) {
      const instSpeed = Math.hypot(
        playerPos.x - this.prevPlayerPos.x,
        playerPos.z - this.prevPlayerPos.z,
      ) / delta;
      this.smoothedMoveSpeed = damp(this.smoothedMoveSpeed, clamp(instSpeed, 0, 12), 14, delta);
    } else {
      this.hasPrevPlayerPos = true;
    }
    this.prevPlayerPos.copy(playerPos);

    const isEyeCamActive = this.fpsBlend > 0.45 || effectiveAiming;
    const followLambda = isEyeCamActive ? 36 - this.aimStability * 6 : 16;
    const rotLambda = effectiveAiming
      ? 38 - this.aimStability * 23 // 0% -> 38 (raw), 50% -> 26.5, 100% -> 15 (steady)
      : this.fpsBlend > 0.5
        ? 34 - this.aimStability * 14
        : 30 - this.aimStability * 17; // 0% -> 30 (raw), 50% -> 21.5, 100% -> 13 (steady)

    if (this.recoilHoldTimer > 0) {
      this.recoilHoldTimer = Math.max(0, this.recoilHoldTimer - delta);
    }
    const recoilRecoverLambda = this.aimAssistLockActive
      ? 18
      : this.recoilHoldTimer > 0
        ? 5.5
        : 14;
    this.recoilYaw = damp(this.recoilYaw, 0, recoilRecoverLambda, delta);
    this.recoilPitch = damp(this.recoilPitch, 0, recoilRecoverLambda, delta);
    if (Math.abs(this.recoilYaw) < 0.00005) this.recoilYaw = 0;
    if (Math.abs(this.recoilPitch) < 0.00005) this.recoilPitch = 0;

    // Keep scope/ADS reticle rock-steady without artificial camera oscillation or drift
    this.swayYawOffset = 0;
    this.swayPitchOffset = 0;

    const desiredYaw = this.targetYaw + this.recoilYaw + this.swayYawOffset;
    const desiredPitch = clamp(
      this.targetPitch + this.recoilPitch + this.swayPitchOffset,
      minPitch,
      maxPitch,
    );
    this.yaw = damp(this.yaw, desiredYaw, rotLambda, delta);
    this.pitch = damp(this.pitch, desiredPitch, rotLambda, delta);

    const sprintOffset = !effectiveAiming && isSprinting ? 0.35 : 0;
    this.desiredDistance = damp(
      this.desiredDistance,
      clamp(this.targetDistance + sprintOffset, 2.4, 7.6),
      10,
      delta,
    );

    // Optical focal-length FOV: tan(fov/2) = tan(baseFov/2) / zoomFactor
    const baseHalfRad = THREE.MathUtils.degToRad(this.responsiveBaseFov * 0.5);
    const scopedFovDeg = THREE.MathUtils.radToDeg(
      2 * Math.atan(Math.tan(baseHalfRad) / this.targetScopeZoom),
    );
    const unscopeFov =
      this.responsiveBaseFov +
      4.0 * this.fpsBlend +
      (isSprinting ? 3.2 + 1.3 * this.fpsBlend : 0);
    const desiredFov = unscopeFov * (1 - this.scopeBlend) + scopedFovDeg * this.scopeBlend;

    let projDirty = false;
    this.currentFov = damp(this.currentFov, desiredFov, effectiveAiming ? 12 : 14, delta);
    if (Math.abs(this.camera.fov - this.currentFov) > 0.008) {
      this.camera.fov = this.currentFov;
      projDirty = true;
    }

    const targetNear = this.fpsBlend > 0.35 || this.scopeBlend > 0.35 ? 0.035 : 0.08;
    if (Math.abs(this.currentNear - targetNear) > 0.002) {
      this.currentNear = targetNear;
      this.camera.near = targetNear;
      projDirty = true;
    }
    if (projDirty) {
      this.camera.updateProjectionMatrix();
    }

    // Smoothly follow player eye/head pivot (lowered when prone, crouching, or seated)
    const eyeHeight = isProne
      ? 0.52
      : isSitting
        ? 1.2
        : isCrouching
          ? effectiveAiming
            ? 1.04
            : 1.09
          : effectiveAiming
            ? 1.44
            : 1.46;
    const thirdPersonWeight = (1 - this.scopeBlend) * (1 - this.fpsBlend);
    const effectivePivotHeight = eyeHeight + this.tpsHeightOffset * thirdPersonWeight;

    // In pure FPS/scoped eye mode, lock X/Z crisply while damping Y smoothly for stairs/crouch transitions
    if (this.fpsBlend > 0.92) {
      this.pivotPos.x = playerPos.x;
      this.pivotPos.z = playerPos.z;
      this.pivotPos.y = damp(this.pivotPos.y, playerPos.y + effectivePivotHeight, 26, delta);
    } else {
      this.pivotPos.x = damp(this.pivotPos.x, playerPos.x, followLambda, delta);
      this.pivotPos.y = damp(this.pivotPos.y, playerPos.y + effectivePivotHeight, followLambda, delta);
      this.pivotPos.z = damp(this.pivotPos.z, playerPos.z, followLambda, delta);
    }

    // Subtle natural FPS head-bob (attenuated during ADS, crouching, or prone)
    let bobVertical = 0;
    let bobHorizontal = 0;
    if (this.fpsBlend > 0.04 && !isSitting) {
      const speedNorm = clamp(this.smoothedMoveSpeed / 6.2, 0, 1.2);
      const stepFreq = isSprinting ? 11.4 : isCrouching ? 5.6 : 7.8;
      this.fpsBobPhase += delta * (speedNorm > 0.06 ? stepFreq : 1.9);
      const bobAtten =
        this.fpsBlend *
        (1 - this.scopeBlend) *
        (isProne ? 0.25 : isCrouching ? 0.55 : 1.0);
      if (speedNorm > 0.06) {
        bobVertical =
          Math.abs(Math.sin(this.fpsBobPhase)) * (isSprinting ? 0.028 : 0.015) * speedNorm * bobAtten;
        bobHorizontal =
          Math.cos(this.fpsBobPhase) * (isSprinting ? 0.012 : 0.005) * speedNorm * bobAtten;
      } else {
        bobVertical = Math.sin(this.fpsBobPhase) * 0.003 * bobAtten;
      }
    }

    // Over-the-shoulder offset (left or right) in TPS, smoothly converging to 0 when entering FPS or ADS scope.
    this.probeRight.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    this.probeForward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));

    const desiredShoulder =
      this.baseShoulderOffset * this.currentShoulderSign * thirdPersonWeight;
    const absDesiredShoulder = Math.abs(desiredShoulder);
    const shoulderSignDir = desiredShoulder >= 0 ? 1 : -1;
    let safeShoulderMag = absDesiredShoulder;
    if (absDesiredShoulder > 0.01) {
      this.probeSideDir.copy(this.probeRight).multiplyScalar(shoulderSignDir);
      const shoulderProbeDist = absDesiredShoulder + 0.28;
      let safeSideDist = shoulderProbeDist;
      if (world.getSafeCameraDistance) {
        safeSideDist = world.getSafeCameraDistance(
          this.pivotPos,
          this.probeSideDir,
          shoulderProbeDist,
          this.probeForward,
          this.worldUp,
          1,
        );
      } else {
        const meshes = world.getCameraCollisionMeshes() as THREE.Object3D[];
        this.raycaster.near = 0.05;
        this.raycaster.far = shoulderProbeDist;
        this.raycaster.set(this.pivotPos, this.probeSideDir);
        const hits = this.raycaster.intersectObjects(meshes, false);
        if (hits.length > 0) {
          safeSideDist = clamp(hits[0].distance - 0.28, 0.18, shoulderProbeDist);
        }
      }
      if (safeSideDist < shoulderProbeDist - 0.02) {
        safeShoulderMag =
          safeSideDist <= 0.22 ? 0 : clamp(safeSideDist - 0.12, 0, absDesiredShoulder);
      }
    }
    const safeShoulder = safeShoulderMag * shoulderSignDir;
    if (Math.abs(safeShoulder) < Math.abs(this.currentShoulderOffset)) {
      this.currentShoulderOffset = damp(this.currentShoulderOffset, safeShoulder, 28, delta);
    } else {
      this.currentShoulderOffset = damp(this.currentShoulderOffset, safeShoulder, 12, delta);
    }

    this.aimPivotPos
      .copy(this.pivotPos)
      .addScaledVector(this.probeRight, this.currentShoulderOffset + bobHorizontal);
    this.aimPivotPos.y += bobVertical;

    // Anti-wall-clipping clearance around the eye camera when in FPS/scoped view near walls
    if (thirdPersonWeight < 0.45) {
      const minClear = 0.24;
      const dirsX = [this.probeForward.x, -this.probeForward.x, this.probeRight.x, -this.probeRight.x];
      const dirsZ = [this.probeForward.z, -this.probeForward.z, this.probeRight.z, -this.probeRight.z];
      if (world.getSafeCameraDistance) {
        const probeMax = 0.30;
        for (let d = 0; d < 4; d++) {
          this.wallProbeDir.set(dirsX[d], 0, dirsZ[d]);
          const safeD = world.getSafeCameraDistance(
            this.aimPivotPos,
            this.wallProbeDir,
            probeMax,
            this.probeRight,
            this.worldUp,
            1,
          );
          if (safeD < minClear) {
            const pushBack = Math.min(0.22, minClear - safeD);
            this.aimPivotPos.addScaledVector(this.wallProbeDir, -pushBack);
          }
        }
      } else {
        const meshes = world.getCameraCollisionMeshes() as THREE.Object3D[];
        if (meshes.length > 0) {
          this.raycaster.near = 0.01;
          this.raycaster.far = minClear;
          for (let d = 0; d < 4; d++) {
            this.wallProbeDir.set(dirsX[d], 0, dirsZ[d]);
            this.raycaster.set(this.aimPivotPos, this.wallProbeDir);
            const hits = this.raycaster.intersectObjects(meshes, false);
            if (hits.length > 0 && hits[0].distance < minClear) {
              const pushBack = minClear - hits[0].distance;
              this.aimPivotPos.addScaledVector(this.wallProbeDir, -pushBack);
            }
          }
        }
      }
    }

    const horiz = Math.cos(this.pitch) * this.desiredDistance;
    const vert = Math.sin(this.pitch) * this.desiredDistance;

    this.desiredPos.set(
      this.aimPivotPos.x + Math.sin(this.yaw) * horiz,
      this.aimPivotPos.y + vert,
      this.aimPivotPos.z + Math.cos(this.yaw) * horiz,
    );

    // Multi-probe camera raycast from shoulder aim pivot to desired camera position to prevent wall/ceiling clipping
    SCRATCH_VEC3_A.copy(this.desiredPos).sub(this.aimPivotPos);
    const desiredLen = SCRATCH_VEC3_A.length();
    let safeDistance = this.desiredDistance;

    if (desiredLen > 0.001 && thirdPersonWeight > 0.02) {
      SCRATCH_VEC3_B.copy(SCRATCH_VEC3_A).divideScalar(desiredLen);
      this.probeUp.crossVectors(this.probeRight, SCRATCH_VEC3_B).normalize();

      if (world.getSafeCameraDistance) {
        safeDistance = world.getSafeCameraDistance(
          this.aimPivotPos,
          SCRATCH_VEC3_B,
          desiredLen,
          this.probeRight,
          this.probeUp,
        );
      } else {
        const meshes = world.getCameraCollisionMeshes() as THREE.Object3D[];
        this.raycaster.near = 0.08;
        this.raycaster.far = desiredLen;

        const offsets = [
          [0, 0],
          [0.18, 0],
          [-0.18, 0],
          [0, 0.16],
          [0, -0.14],
        ];

        for (let p = 0; p < offsets.length; p++) {
          const [ox, oy] = offsets[p];
          this.probeOrigin
            .copy(this.aimPivotPos)
            .addScaledVector(this.probeRight, ox)
            .addScaledVector(this.probeUp, oy);
          this.raycaster.set(this.probeOrigin, SCRATCH_VEC3_B);
          const hits = this.raycaster.intersectObjects(meshes, false);
          if (hits.length > 0) {
            const hitSafe = clamp(hits[0].distance - 0.28, 0.18, this.desiredDistance);
            if (hitSafe < safeDistance) {
              safeDistance = hitSafe;
            }
          }
        }
      }
    }

    // Snap inward immediately when blocked by a wall or ceiling; ease outward smoothly when clear
    if (safeDistance < this.currentDistance) {
      this.currentDistance = safeDistance;
    } else {
      this.currentDistance = damp(this.currentDistance, safeDistance, 8, delta);
    }

    // Blend camera distance cleanly between TPS orbit and FPS / ADS eye anchor
    const effectiveDistance =
      this.currentDistance * thirdPersonWeight + 0.02 * (1 - thirdPersonWeight);

    const forwardX = -Math.sin(this.yaw) * Math.cos(this.pitch);
    const forwardY = -Math.sin(this.pitch);
    const forwardZ = -Math.cos(this.yaw) * Math.cos(this.pitch);

    let clampedDistance = effectiveDistance;
    let finalX = this.aimPivotPos.x - forwardX * clampedDistance;
    let finalZ = this.aimPivotPos.z - forwardZ * clampedDistance;
    let finalY = this.aimPivotPos.y - forwardY * clampedDistance;

    if (clampedDistance > 0.25) {
      const minTerrainY = world.getGroundHeightAt(finalX, finalZ, playerPos.y + 0.4) + 0.28;
      if (finalY < minTerrainY && forwardY > 0.02) {
        clampedDistance = clamp(
          (this.aimPivotPos.y - minTerrainY) / forwardY,
          0.22,
          clampedDistance,
        );
        finalX = this.aimPivotPos.x - forwardX * clampedDistance;
        finalZ = this.aimPivotPos.z - forwardZ * clampedDistance;
        finalY = this.aimPivotPos.y - forwardY * clampedDistance;
      }
      const safeMinTerrainY = world.getGroundHeightAt(finalX, finalZ, playerPos.y + 0.4) + 0.28;
      finalY = Math.max(safeMinTerrainY, finalY);

      if (world.getCeilingHeightAt) {
        const ceilingY = world.getCeilingHeightAt(finalX, finalZ, playerPos.y);
        if (ceilingY < Number.POSITIVE_INFINITY && playerPos.y < ceilingY) {
          const maxCeilingY = ceilingY - 0.24;
          if (finalY > maxCeilingY && forwardY < -0.02) {
            clampedDistance = clamp(
              (this.aimPivotPos.y - maxCeilingY) / forwardY,
              0.22,
              clampedDistance,
            );
            finalX = this.aimPivotPos.x - forwardX * clampedDistance;
            finalZ = this.aimPivotPos.z - forwardZ * clampedDistance;
            finalY = this.aimPivotPos.y - forwardY * clampedDistance;
          }
          finalY = Math.min(finalY, maxCeilingY);
        }
      }
    } else {
      const safeMinTerrainY = world.getGroundHeightAt(finalX, finalZ, playerPos.y + 0.4) + 0.28;
      finalY = Math.max(safeMinTerrainY, finalY);
      if (world.getCeilingHeightAt) {
        const ceilingY = world.getCeilingHeightAt(finalX, finalZ, playerPos.y);
        if (ceilingY < Number.POSITIVE_INFINITY && playerPos.y < ceilingY) {
          finalY = Math.min(finalY, ceilingY - 0.2);
        }
      }
    }

    this.currentPos.set(finalX, finalY, finalZ);
    this.camera.position.copy(this.currentPos);

    // Singularity-free look target forward from shoulder aim pivot (exact match for 3rd-person & 1st-person)
    this.lookTargetPos.set(
      this.aimPivotPos.x + forwardX * 24,
      this.aimPivotPos.y + forwardY * 24,
      this.aimPivotPos.z + forwardZ * 24,
    );
    this.camera.lookAt(this.lookTargetPos);
  }

  private computeShoulderOffset(metrics: ViewportMetrics): number {
    if (metrics.orientation === 'portrait') {
      return 0.36;
    }
    return clamp(0.46 + (metrics.aspectRatio - 1.78) * 0.08, 0.42, 0.56);
  }

  private computeResponsiveFov(metrics: ViewportMetrics): number {
    if (metrics.orientation === 'portrait') {
      return clamp(this.baseFov + (1 - metrics.aspectRatio) * 24, 58, 76);
    }
    if (metrics.aspectRatio < 1.65) {
      return clamp(this.baseFov + (1.65 - metrics.aspectRatio) * 14, 58, 66);
    }
    if (metrics.aspectRatio > 1.9) {
      return clamp(this.baseFov - (metrics.aspectRatio - 1.9) * 3.8, 52.5, 58);
    }
    return this.baseFov;
  }

  dispose(): void {
    // No DOM listeners directly attached
  }
}

