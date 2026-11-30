import assert from 'node:assert/strict';
import test from 'node:test';
import { getDamageStageFromIntegrity } from '../src/characters/TacticalArmorBuilder';
import { getLootDefinition } from '../src/loot/LootData';
import {
  RANKED_ARMOR_SPECS,
  RANKED_CONSUMABLE_EFFECTS,
  RANKED_HELMET_SPECS,
} from '../src/ranked/RankedTypes';
import { DamageSystem, getWeaponArmorWearMultiplier } from '../src/weapons/DamageSystem';
import { FISTS_WEAPON_DEF } from '../src/weapons/MeleeSystem';
import { WEAPON_BY_ID } from '../src/weapons/WeaponData';

test('Headshots interact ONLY with equipped Helmet and body shots interact ONLY with equipped Body Armor', () => {
  const ar = WEAPON_BY_ID.scar;

  // Player wearing Lv.3 Vest (120 dur, 35% mit) + NO Helmet (0 dur, 0% mit) takes a headshot
  const headNoHelmet = DamageSystem.computeDamage({
    weapon: ar,
    distance: 10,
    isHeadshot: true,
    targetArmorReductionPct: 35,
    targetArmorDurability: 120,
    targetHelmetReductionPct: 0,
    targetHelmetDurability: 0,
    targetAbilityReductionPct: 0,
  });
  assert.equal(headNoHelmet.hitProtectedHelmet, false);
  assert.equal(headNoHelmet.hitProtectedArmor, false);
  assert.equal(headNoHelmet.helmetWear, 0);
  assert.equal(headNoHelmet.armorWear, 0, 'Headshot must NOT degrade body armor');
  assert.equal(headNoHelmet.armorMitigatedDamage, 0);

  // Player wearing NO Vest + Lv.3 Helmet (110 dur, 32% mit) takes a body shot
  const bodyNoVest = DamageSystem.computeDamage({
    weapon: ar,
    distance: 10,
    isHeadshot: false,
    targetArmorReductionPct: 0,
    targetArmorDurability: 0,
    targetHelmetReductionPct: 32,
    targetHelmetDurability: 110,
    targetAbilityReductionPct: 0,
  });
  assert.equal(bodyNoVest.hitProtectedArmor, false);
  assert.equal(bodyNoVest.hitProtectedHelmet, false);
  assert.equal(bodyNoVest.armorWear, 0);
  assert.equal(bodyNoVest.helmetWear, 0, 'Body shot must NOT degrade helmet');
  assert.equal(bodyNoVest.armorMitigatedDamage, 0);

  // Player wearing Lv.2 Vest (80 dur, 24% mit) + Lv.2 Helmet (75 dur, 22% mit)
  const bodyProtected = DamageSystem.computeDamage({
    weapon: ar,
    distance: 10,
    isHeadshot: false,
    targetArmorReductionPct: 24,
    targetArmorDurability: 80,
    targetHelmetReductionPct: 22,
    targetHelmetDurability: 75,
  });
  assert.equal(bodyProtected.hitProtectedArmor, true);
  assert.equal(bodyProtected.hitProtectedHelmet, false);
  assert.ok(bodyProtected.armorWear > 0);
  assert.equal(bodyProtected.helmetWear, 0);
  assert.ok(bodyProtected.armorMitigatedDamage > 0);

  const headProtected = DamageSystem.computeDamage({
    weapon: ar,
    distance: 10,
    isHeadshot: true,
    targetArmorReductionPct: 24,
    targetArmorDurability: 80,
    targetHelmetReductionPct: 22,
    targetHelmetDurability: 75,
  });
  assert.equal(headProtected.hitProtectedHelmet, true);
  assert.equal(headProtected.hitProtectedArmor, false);
  assert.ok(headProtected.helmetWear > 0);
  assert.equal(headProtected.armorWear, 0);
  assert.ok(headProtected.armorMitigatedDamage > 0);
});

test('Broken armor or helmet at 0 durability grants zero ballistic protection', () => {
  const ar = WEAPON_BY_ID.scar;

  const intactBody = DamageSystem.computeDamage({
    weapon: ar,
    distance: 12,
    isHeadshot: false,
    targetArmorReductionPct: 35,
    targetArmorDurability: 120,
  });

  const brokenBody = DamageSystem.computeDamage({
    weapon: ar,
    distance: 12,
    isHeadshot: false,
    targetArmorReductionPct: 35,
    targetArmorDurability: 0,
  });

  assert.equal(brokenBody.hitProtectedArmor, false);
  assert.equal(brokenBody.armorWear, 0);
  assert.equal(brokenBody.armorMitigatedDamage, 0);
  assert.ok(brokenBody.totalDamage > intactBody.totalDamage, 'Broken vest must take full unmitigated damage');

  const brokenHead = DamageSystem.computeDamage({
    weapon: ar,
    distance: 12,
    isHeadshot: true,
    targetHelmetReductionPct: 32,
    targetHelmetDurability: 0,
  });
  assert.equal(brokenHead.hitProtectedHelmet, false);
  assert.equal(brokenHead.helmetWear, 0);
  assert.equal(brokenHead.armorMitigatedDamage, 0);
});

test('Partial armor break scales protection when incoming wear exceeds remaining durability', () => {
  const awm = WEAPON_BY_ID.awm;

  const fullArmor = DamageSystem.computeDamage({
    weapon: awm,
    distance: 15,
    isHeadshot: false,
    targetArmorReductionPct: 35,
    targetArmorDurability: 120,
  });

  const lowArmor = DamageSystem.computeDamage({
    weapon: awm,
    distance: 15,
    isHeadshot: false,
    targetArmorReductionPct: 35,
    targetArmorDurability: 5,
  });

  const noArmor = DamageSystem.computeDamage({
    weapon: awm,
    distance: 15,
    isHeadshot: false,
    targetArmorReductionPct: 0,
    targetArmorDurability: 0,
  });

  assert.equal(lowArmor.hitProtectedArmor, true);
  assert.equal(lowArmor.armorBroken, true, 'Low remaining durability must shatter on sniper impact');
  assert.equal(lowArmor.armorWear, 5, 'Applied wear cannot exceed remaining durability');
  assert.ok(
    lowArmor.totalDamage > fullArmor.totalDamage && lowArmor.totalDamage < noArmor.totalDamage,
    'Shattering hit should offer partial mitigation between intact and unarmored damage',
  );
});

test('Caliber wear multipliers rank SNIPER > SHOTGUN > AR > SMG > MELEE', () => {
  const sniper = getWeaponArmorWearMultiplier('SNIPER');
  const shotgun = getWeaponArmorWearMultiplier('SHOTGUN');
  const ar = getWeaponArmorWearMultiplier('AR');
  const smg = getWeaponArmorWearMultiplier('SMG');
  const melee = getWeaponArmorWearMultiplier(FISTS_WEAPON_DEF.type);

  assert.ok(sniper > shotgun);
  assert.ok(shotgun > ar);
  assert.ok(ar > smg);
  assert.ok(smg > melee);
});

test('TacticalArmorBuilder damage stages map accurately to integrity percentages', () => {
  assert.equal(getDamageStageFromIntegrity(100), 0);
  assert.equal(getDamageStageFromIntegrity(76), 0);
  assert.equal(getDamageStageFromIntegrity(75), 1);
  assert.equal(getDamageStageFromIntegrity(41), 1);
  assert.equal(getDamageStageFromIntegrity(40), 2);
  assert.equal(getDamageStageFromIntegrity(1), 2);
  assert.equal(getDamageStageFromIntegrity(0), 3);
});

test('Ranked armor, helmet, and repair kit specs stay synchronized with LootData', () => {
  for (const tier of [1, 2, 3] as const) {
    const vestDef = getLootDefinition(`armor_lv${tier}`);
    assert.ok(vestDef, `Missing armor_lv${tier}`);
    assert.equal(vestDef.armorMaxDurability, RANKED_ARMOR_SPECS[tier].maxDurability);
    assert.equal(vestDef.armorReductionPct, RANKED_ARMOR_SPECS[tier].reductionPct);

    const helmDef = getLootDefinition(`helmet_lv${tier}`);
    assert.ok(helmDef, `Missing helmet_lv${tier}`);
    assert.equal(helmDef.helmetMaxDurability, RANKED_HELMET_SPECS[tier].maxDurability);
    assert.equal(helmDef.helmetReductionPct, RANKED_HELMET_SPECS[tier].reductionPct);
  }

  assert.equal(RANKED_CONSUMABLE_EFFECTS.utility_repair_kit.armorRepair, 50);
  assert.equal(RANKED_CONSUMABLE_EFFECTS.utility_kevlar_plate.armorRepair, 45);
  assert.equal(RANKED_CONSUMABLE_EFFECTS.utility_kevlar_plate.helmetRepair, 45);
});
