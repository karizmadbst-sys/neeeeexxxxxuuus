import type { AbilityModifiers } from '../characters/CharacterAbility';
import { clamp } from '../utils/MathUtils';
import type { WeaponCategory, WeaponDefinition } from './WeaponData';

export type RangeBand = 'CLOSE' | 'MEDIUM' | 'LONG';

export interface DamageCalculationInput {
  weapon: WeaponDefinition;
  distance: number;
  isHeadshot: boolean;
  attackerModifiers?: Readonly<Partial<AbilityModifiers>>;
  targetShield?: number;
  targetDamageReductionPct?: number;
  targetArmorReductionPct?: number;
  targetArmorDurability?: number;
  targetHelmetReductionPct?: number;
  targetHelmetDurability?: number;
  targetAbilityReductionPct?: number;
  pelletsHit?: number;
}

export interface DamageCalculationResult {
  totalDamage: number;
  shieldDamage: number;
  healthDamage: number;
  falloffMultiplier: number;
  rangeBand: RangeBand;
  isHeadshot: boolean;
  armorMitigatedDamage: number;
  armorWear: number;
  helmetWear: number;
  hitProtectedArmor: boolean;
  hitProtectedHelmet: boolean;
  armorBroken: boolean;
  helmetBroken: boolean;
}

export function getWeaponArmorWearMultiplier(category: WeaponCategory): number {
  switch (category) {
    case 'SNIPER':
      return 0.78;
    case 'SHOTGUN':
      return 0.68;
    case 'LMG':
      return 0.58;
    case 'AR':
      return 0.52;
    case 'SMG':
    case 'PISTOL':
      return 0.42;
    case 'MELEE':
      return 0.35;
    default:
      return 0.48;
  }
}

export class DamageSystem {
  static computeFalloff(
    weapon: WeaponDefinition,
    distance: number,
  ): { multiplier: number; band: RangeBand } {
    const { closeRange, mediumRange, mediumDamageRatio, longDamageRatio } = weapon.falloff;
    const maxRange = Math.max(mediumRange + 1, weapon.range);

    if (distance <= closeRange) {
      return { multiplier: 1.0, band: 'CLOSE' };
    }

    if (distance <= mediumRange) {
      const t = (distance - closeRange) / Math.max(0.001, mediumRange - closeRange);
      return {
        multiplier: 1.0 + (mediumDamageRatio - 1.0) * clamp(t, 0, 1),
        band: 'MEDIUM',
      };
    }

    if (distance <= maxRange) {
      const t = (distance - mediumRange) / Math.max(0.001, maxRange - mediumRange);
      return {
        multiplier: mediumDamageRatio + (longDamageRatio - mediumDamageRatio) * clamp(t, 0, 1),
        band: 'LONG',
      };
    }

    const overT = clamp((distance - maxRange) / Math.max(5, maxRange * 0.4), 0, 1);
    return {
      multiplier: longDamageRatio * (1 - overT * 0.5),
      band: 'LONG',
    };
  }

  static computeDamage(input: DamageCalculationInput): DamageCalculationResult {
    const { weapon, distance, isHeadshot, attackerModifiers } = input;
    const { multiplier, band } = DamageSystem.computeFalloff(weapon, distance);

    const base = isHeadshot
      ? Math.max(weapon.headshotDamage, Math.round(weapon.damage * weapon.criticalMultiplier))
      : weapon.damage;

    const pellets = Math.max(1, Math.round(input.pelletsHit ?? 1));
    const preArmorDamage = base * multiplier * pellets;
    let rawDamage = preArmorDamage;

    const hasSeparateArmorFields =
      input.targetArmorReductionPct !== undefined ||
      input.targetHelmetReductionPct !== undefined ||
      input.targetAbilityReductionPct !== undefined;

    let armorMitigatedDamage = 0;
    let armorWear = 0;
    let helmetWear = 0;
    let hitProtectedArmor = false;
    let hitProtectedHelmet = false;
    let armorBroken = false;
    let helmetBroken = false;

    if (hasSeparateArmorFields) {
      const armorDur = Math.max(0, input.targetArmorDurability ?? 0);
      const helmetDur = Math.max(0, input.targetHelmetDurability ?? 0);
      const activeGearPct = isHeadshot
        ? helmetDur > 0
          ? clamp(input.targetHelmetReductionPct ?? 0, 0, 55)
          : 0
        : armorDur > 0
          ? clamp(input.targetArmorReductionPct ?? 0, 0, 55)
          : 0;
      const activeDur = isHeadshot ? helmetDur : armorDur;

      let effectiveGearPct = activeGearPct;
      if (activeGearPct > 0 && activeDur > 0) {
        const wearMult = getWeaponArmorWearMultiplier(weapon.type);
        const rawWear = Math.max(1, Math.ceil(preArmorDamage * wearMult));
        const appliedWear = Math.min(activeDur, rawWear);
        const integrityFactor = rawWear > activeDur ? clamp(activeDur / rawWear, 0.2, 1) : 1;
        effectiveGearPct = activeGearPct * integrityFactor;

        if (isHeadshot) {
          hitProtectedHelmet = true;
          helmetWear = appliedWear;
          helmetBroken = activeDur - appliedWear <= 0;
        } else {
          hitProtectedArmor = true;
          armorWear = appliedWear;
          armorBroken = activeDur - appliedWear <= 0;
        }
      }

      const abilityPct = clamp(input.targetAbilityReductionPct ?? 0, 0, 50);
      const totalReductionPct = clamp(effectiveGearPct + abilityPct, 0, 75);
      armorMitigatedDamage = Math.max(0, Math.round(preArmorDamage * (effectiveGearPct / 100)));
      rawDamage *= 1 - totalReductionPct / 100;
    } else {
      const reductionPct = clamp(input.targetDamageReductionPct ?? 0, 0, 75);
      rawDamage *= 1 - reductionPct / 100;
    }

    const currentShield = Math.max(0, input.targetShield ?? 0);
    const shieldDmgMult = attackerModifiers?.shieldDamageMultiplier ?? 1.0;
    const shieldPenPct = clamp(attackerModifiers?.shieldPenetrationPct ?? 0, 0, 100);

    let shieldDamage = 0;
    let healthDamage = 0;

    if (currentShield > 0) {
      const penetratingHealth = rawDamage * (shieldPenPct / 100);
      const shieldPortion = (rawDamage - penetratingHealth) * shieldDmgMult;
      shieldDamage = Math.min(currentShield, shieldPortion);
      const overflow = Math.max(0, shieldPortion - currentShield) / Math.max(0.01, shieldDmgMult);
      healthDamage = penetratingHealth + overflow;
    } else {
      healthDamage = rawDamage;
    }

    const roundedShield = Math.max(0, Math.round(shieldDamage));
    const roundedHealth = Math.max(0, Math.round(healthDamage));

    return {
      totalDamage: Math.max(1, roundedShield + roundedHealth),
      shieldDamage: roundedShield,
      healthDamage: roundedHealth,
      falloffMultiplier: multiplier,
      rangeBand: band,
      isHeadshot,
      armorMitigatedDamage,
      armorWear,
      helmetWear,
      hitProtectedArmor,
      hitProtectedHelmet,
      armorBroken,
      helmetBroken,
    };
  }
}
