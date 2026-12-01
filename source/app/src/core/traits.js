// 霸王 mod · 玩法第一批（文化圈被动 + 29 种名将词条）
// 仅从 ./game.js 导入基础查询，向 game.js 注册内政/经济/外交钩子以避免循环依赖。
import {
  data, monthNo, SERVING, traitsEnabled, cultureOf, traitOf, isCivilizer, localCultureOf, localCultureLabel,
  setTraitHooks, maxHp, citiesOf, officerCity, NONE,
} from './game.js';

export const TERR = { 林: 0, 沙: 1, 平: 2, 河: 3, 山: 4, 城: 5 };
const FIRE_STRATS = new Set([0, 5, 6, 7, 14]); // 火计, 火箭, 伪击转杀, 共杀, 劫火

const cityHasTrait = (g, cid, traitKey) => {
  const c = g.cities?.[cid];
  return !!c && c.officers.some((id) => traitOf(g, id)?.key === traitKey);
};

// ---------- 内政、经济与外交钩子（注册到 game.js） ----------
export function devCostMod(g, _cid, executor, cost) {
  if (!traitsEnabled(g)) return cost;
  if (traitOf(g, executor)?.key === 'nengli') return Math.max(1, Math.floor(cost * 0.8));
  return cost;
}

export function devGainMod(g, cid, executor, field, gain) {
  if (!traitsEnabled(g) || gain <= 0) return gain;
  let k = 1;
  const cul = cultureOf(g.cities?.[cid]?.faction)?.key;
  if (cul === 'han' && (field === 'land' || field === 'industry')) k *= 1.10;
  if (cul === 'nomad' && field === 'land') k *= 0.85;
  if (traitOf(g, executor)?.key === 'wangzuo') k *= 1.22;
  return Math.max(1, Math.round(gain * k));
}

export function preventGainMod(g, cid, executor, gain) {
  if (!traitsEnabled(g) || gain <= 0) return gain;
  let k = 1;
  if (cultureOf(g.cities?.[cid]?.faction)?.key === 'rome') k *= 1.20;
  if (traitOf(g, executor)?.key === 'wangzuo') k *= 1.22;
  return Math.max(1, Math.round(gain * k));
}

export function charityGainMod(g, cid, gain) {
  if (!traitsEnabled(g) || gain <= 0) return gain;
  let k = 1;
  if (cultureOf(g.cities?.[cid]?.faction)?.key === 'kushan') k *= 1.25;
  if (cityHasTrait(g, cid, 'renzheng')) k *= 1.25;
  return Math.max(1, Math.round(gain * k));
}

export function studyMod(g, cid, _id, cost, inc) {
  if (!traitsEnabled(g)) return { cost, inc };
  let outCost = cost, outInc = inc;
  if (cultureOf(g.cities?.[cid]?.faction)?.key === 'han') outInc += 1;
  if (cityHasTrait(g, cid, 'mingshi')) {
    outInc += 1;
    outCost = Math.floor(outCost / 2);
  }
  return { cost: outCost, inc: outInc };
}

export function healCostMod(g, cid, cost) {
  if (!traitsEnabled(g)) return cost;
  return cityHasTrait(g, cid, 'yishu') ? 0 : cost;
}

export function applyMonthlyHeal(g, f) {
  if (!traitsEnabled(g) || f == null || f === NONE) return;
  for (const c of citiesOf(g, f)) {
    if (!c.officers.some((id) => traitOf(g, id)?.key === 'yishu')) continue;
    for (const id of c.officers) {
      const o = g.officers[id];
      if (!o) continue;
      const mx = maxHp(o, id);
      if (o.hp < mx) o.hp = Math.min(mx, o.hp + 10);
    }
  }
}

export function cityGoldIncomeMod(g, c, inc) {
  if (!traitsEnabled(g) || inc <= 0) return inc;
  if (c.officers.some((id) => traitOf(g, id)?.key === 'fuhao')) return Math.round(inc * 1.20);
  return inc;
}

export function sellTreasureMod(g, cid, gold) {
  if (!traitsEnabled(g)) return gold;
  let k = 1;
  if (cultureOf(g.cities?.[cid]?.faction)?.key === 'persia') k *= 1.20;
  if (cityHasTrait(g, cid, 'fuhao')) k *= 1.15;
  return Math.round(gold * k);
}

export function riceTradeMod(g, cid, amount) {
  if (!traitsEnabled(g)) return amount;
  return cityHasTrait(g, cid, 'fuhao') ? Math.round(amount * 1.15) : amount;
}

export function equipPriceMod(g, cid, price) {
  if (!traitsEnabled(g) || price <= 0) return price;
  return cityHasTrait(g, cid, 'qiaojiang') ? Math.floor(price * 0.85) : price;
}

export function delegateCutRatio(g, _c, id) {
  if (!traitsEnabled(g)) return 70;
  return traitOf(g, id)?.key === 'nengli' ? 85 : 70;
}

export function searchBonus(g, cid, executor) {
  if (!traitsEnabled(g)) return 0;
  let b = 0;
  if (cultureOf(g.cities?.[cid]?.faction)?.key === 'han') b += 10;
  if (traitOf(g, executor)?.key === 'renzheng') b += 15;
  return b;
}

export function diplomacyBonus(g, actor, kind) {
  if (!traitsEnabled(g)) return 0;
  const k = traitOf(g, actor)?.key;
  if (!k) return 0;
  if (kind === 'alliance') return k === 'renzheng' ? 15 : k === 'lunke' ? 22 : 0;
  if (kind === 'lure') return k === 'renzheng' ? 15 : k === 'qingguo' ? 20 : 0;
  if (kind === 'sow') return k === 'qingguo' ? 20 : 0;
  return 0;
}

// ---------- 0.7.8 第二轮：异文化占领抵抗与驻城教化 ----------
const MONTH_SNAP = new WeakMap();
const isWorldMap = () => (data()?.cities?.length ?? 0) > 30;

export function cityCivilizers(g, c, officerIds = c?.officers || []) {
  if (!c || !traitsEnabled(g) || !isWorldMap()) return [];
  return officerIds.filter((id) => g.officers?.[id]?.status === SERVING && isCivilizer(g, id));
}

export function calcResistPenalty(progress, hasCiv) {
  const p = Math.max(0, Math.min(119, progress || 0));
  const basePenalty = Math.max(0, 10 - Math.floor(p / 12));
  return { basePenalty, penalty: hasCiv ? basePenalty / 2 : basePenalty };
}

export function resistOf(g, cid) {
  if (!g || !traitsEnabled(g) || !isWorldMap()) return null;
  const c = g.cities?.[cid];
  if (!c || !c.resist) return null;
  const localCulture = localCultureOf(cid);
  const localLabel = localCultureLabel(localCulture);
  const active = c.faction !== NONE && !!c.resist.active && c.resist.progress < 120;
  const civs = active ? cityCivilizers(g, c) : [];
  const hasCiv = civs.length > 0;
  const { basePenalty, penalty } = active ? calcResistPenalty(c.resist.progress, hasCiv) : { basePenalty: 0, penalty: 0 };
  const step = hasCiv ? 2 : 1;
  return {
    culture: c.resist.culture,
    cultureLabel: localCultureLabel(c.resist.culture),
    localCulture,
    localLabel,
    progress: c.resist.progress,
    maxProgress: 120,
    active,
    paused: !active,
    hasCivilizer: hasCiv,
    civilizers: civs,
    basePenalty,
    penalty,
    effectiveGov: Math.max(0, c.gov - penalty),
    step,
    monthsLeft: Math.ceil(Math.max(0, 120 - c.resist.progress) / step),
  };
}

export function effectiveGov(g, c) {
  if (!c) return 0;
  if (!g || !traitsEnabled(g) || !isWorldMap()) return c.gov;
  const snap = MONTH_SNAP.get(g);
  if (snap?.byCity?.has(c.id)) {
    return Math.max(0, c.gov - snap.byCity.get(c.id).penalty);
  }
  if (c.faction === NONE || !c.resist?.active || c.resist.progress >= 120) return c.gov;
  const hasCiv = cityCivilizers(g, c).length > 0;
  const { penalty } = calcResistPenalty(c.resist.progress, hasCiv);
  return Math.max(0, c.gov - penalty);
}

function applyOwnershipTransition(g, c, oldFaction, newFaction, isWarOrAnnex) {
  if (!c || !traitsEnabled(g) || !isWorldMap()) {
    if (c) c.lastOwner = c.faction;
    return;
  }
  const localKey = localCultureOf(c.id);
  if (localKey === 'neutral') {
    c.resist = null;
    c.lastOwner = newFaction;
    return;
  }
  if (newFaction === NONE || newFaction == null) {
    if (c.resist) c.resist.active = false;
    c.lastOwner = NONE;
    return;
  }
  const newCult = cultureOf(newFaction)?.key ?? null;
  if (!newCult || newCult === localKey) {
    c.resist = null;
    c.lastOwner = newFaction;
    return;
  }
  if ((oldFaction === NONE || oldFaction == null) && !isWarOrAnnex) {
    if (!c.resist) {
      c.resist = null;
    } else if (c.resist.culture === newCult) {
      c.resist.active = true;
    } else {
      c.resist = { culture: newCult, progress: 0, active: true };
    }
    c.lastOwner = newFaction;
    return;
  }
  const oldCult = oldFaction != null && oldFaction !== NONE ? (cultureOf(oldFaction)?.key ?? null) : null;
  if (c.resist && c.resist.culture === newCult) {
    c.resist.active = true;
  } else if (!c.resist && oldCult === newCult) {
    c.resist = null;
  } else {
    c.resist = { culture: newCult, progress: 0, active: true };
  }
  c.lastOwner = newFaction;
}

export function onWarCapture(g, cid, oldFaction, newFaction) {
  const c = g?.cities?.[cid];
  if (!c) return;
  applyOwnershipTransition(g, c, oldFaction, newFaction, true);
}

export function onPeaceAnnex(g, cid, oldFaction, newFaction) {
  const c = g?.cities?.[cid];
  if (!c) return;
  applyOwnershipTransition(g, c, oldFaction, newFaction, true);
}

export function syncCityResist(g) {
  if (!g?.cities) return;
  const enabled = traitsEnabled(g) && isWorldMap();
  for (const c of g.cities) {
    if (!c) continue;
    if (c.resist === undefined) c.resist = null;
    if (c.lastOwner === undefined) {
      c.lastOwner = c.faction;
      continue;
    }
    if (c.faction !== c.lastOwner) {
      if (enabled) applyOwnershipTransition(g, c, c.lastOwner, c.faction, false);
      else c.lastOwner = c.faction;
    }
  }
}

export function snapshotMonth(g) {
  syncCityResist(g);
  if (!g || !traitsEnabled(g) || !isWorldMap()) return null;
  const byCity = new Map();
  for (const c of g.cities) {
    if (!c) continue;
    const active = c.faction !== NONE && !!c.resist?.active && c.resist.progress < 120;
    const civIds = active ? cityCivilizers(g, c) : [];
    const hasCiv = civIds.length > 0;
    const { basePenalty, penalty } = active ? calcResistPenalty(c.resist.progress, hasCiv) : { basePenalty: 0, penalty: 0 };
    byCity.set(c.id, {
      cid: c.id,
      faction: c.faction,
      officers: [...c.officers],
      active,
      hasCiv,
      civIds,
      basePenalty,
      penalty,
      progressBefore: active ? c.resist.progress : null,
    });
  }
  const snap = { monthNo: monthNo(g), byCity };
  MONTH_SNAP.set(g, snap);
  return snap;
}

export function clearMonthSnapshot(g) {
  if (g) MONTH_SNAP.delete(g);
}

export function tickCityResist(g, snap = null) {
  if (!g || !traitsEnabled(g) || !isWorldMap()) return null;
  const mNo = monthNo(g);
  if (Number.isInteger(g.resistMonth) && g.resistMonth >= mNo) return null;

  const pacified = [];
  const activeList = [];
  for (const c of g.cities) {
    if (!c) continue;
    const s = snap?.byCity?.get(c.id);
    const owner = s ? s.faction : c.faction;
    const isActive = s ? s.active : (owner !== NONE && !!c.resist?.active && c.resist.progress < 120);
    if (!isActive || !c.resist) continue;
    const hasCiv = s ? s.hasCiv : (cityCivilizers(g, c).length > 0);
    const step = hasCiv ? 2 : 1;
    c.resist.progress += step;
    if (c.resist.progress >= 120) {
      c.resist = null;
      pacified.push({ cid: c.id, faction: c.faction, hadCiv: hasCiv });
    } else {
      const { penalty } = calcResistPenalty(c.resist.progress, cityCivilizers(g, c).length > 0);
      activeList.push({ cid: c.id, faction: c.faction, progress: c.resist.progress, step, penalty });
    }
  }
  g.resistMonth = mNo;
  return (pacified.length || activeList.length) ? { monthNo: mNo, pacified, activeList } : null;
}

setTraitHooks({
  devCostMod, devGainMod, preventGainMod, charityGainMod, studyMod,
  healCostMod, applyMonthlyHeal, cityGoldIncomeMod, sellTreasureMod,
  riceTradeMod, equipPriceMod, delegateCutRatio, searchBonus, diplomacyBonus,
  resistOf, effectiveGov, onWarCapture, onPeaceAnnex, syncCityResist,
  snapshotMonth, clearMonthSnapshot, tickCityResist,
});

// ---------- 战斗、移动、计略与单挑钩子 ----------
// ctx: { kind, ranged, round, terrain, siege, castle, foeKind, fire, faction, hasBawangAura }
export function traitDealt(g, id, dmg, ctx = {}) {
  if (!traitsEnabled(g) || dmg <= 0) return dmg;
  let k = 1;
  const cul = cultureOf(ctx.faction ?? officerCity(g, id)?.faction)?.key;
  if (cul === 'east') {
    if (ctx.kind === 'arc' || ctx.ranged) k *= 1.10;
    if (ctx.terrain === TERR.河) k *= 1.12;
  }
  if (cul === 'south' && (ctx.terrain === TERR.山 || ctx.terrain === TERR.林)) k *= 1.06;
  if (cul === 'kushan' && ctx.siege) k *= 1.15;

  const tk = traitOf(g, id)?.key;
  if (tk === 'feijiang') k *= 1.18;
  else if (tk === 'shenjiang') k *= 1.15;
  else if (tk === 'doushen') k *= 1.15;
  else if (tk === 'bawang') k *= 1.12;
  else if (tk === 'mengzhe') k *= 1.12;
  else if (tk === 'qishen' && ctx.kind === 'cav') k *= 1.16;
  else if (tk === 'jichi' && ctx.round === 1) k *= 1.12;
  else if (tk === 'gongshen' && (ctx.kind === 'arc' || ctx.ranged)) k *= 1.22;
  else if (tk === 'shuishen' && ctx.terrain === TERR.河) k *= 1.18;
  else if (tk === 'gongcheng' && ctx.siege) k *= 1.22;
  else if (tk === 'xiangzhen' && (ctx.siege || ctx.foeKind === 'cav')) k *= 1.18;
  else if (tk === 'dunzhou' && (ctx.terrain === TERR.山 || ctx.terrain === TERR.林)) k *= 1.14;
  else if (tk === 'qiaojiang' && ctx.siege) k *= 1.12;

  if (ctx.hasBawangAura && tk !== 'bawang') k *= 1.08;
  return Math.floor(dmg * k);
}

// ctx: { terrain, castle, fire, faction, hasBawangAura, hasJuntuanAura, weifengDebuff }
export function traitTaken(g, id, dmg, ctx = {}) {
  if (!traitsEnabled(g) || dmg <= 0) return dmg;
  let k = 1;
  const cul = cultureOf(ctx.faction ?? officerCity(g, id)?.faction)?.key;
  if (cul === 'south' && (ctx.terrain === TERR.山 || ctx.terrain === TERR.林)) k *= 0.88;
  if (cul === 'rome' && (ctx.terrain !== TERR.河 || ctx.castle)) k *= 0.90;

  const tk = traitOf(g, id)?.key;
  if (tk === 'shenjiang') k *= 0.92;
  else if (tk === 'shuishen' && ctx.terrain === TERR.河) k *= 0.82;
  else if (tk === 'dunzhou' && (ctx.terrain === TERR.山 || ctx.terrain === TERR.林)) k *= 0.86;
  else if (tk === 'tiebi' && ctx.castle) k *= 0.78;
  else if (tk === 'juntuan') k *= 0.88;
  else if (tk === 'tengjia') k *= ctx.fire ? 1.35 : 0.75;
  else if (tk === 'xiangzhen' && ctx.fire) k *= 1.15;
  else if (tk === 'huoshen' && ctx.fire) k *= 0.50;

  if (ctx.hasJuntuanAura && tk !== 'juntuan') k *= 0.90;
  if (ctx.hasBawangAura && tk !== 'bawang') k *= 0.92;
  if (ctx.weifengDebuff) k *= 1.10;
  return Math.floor(dmg * k);
}

export function traitMove(g, id, faction, terrain, cost) {
  if (!traitsEnabled(g) || cost <= 1) return cost;
  let d = 0;
  const cul = cultureOf(faction)?.key;
  if (cul === 'south' && (terrain === TERR.山 || terrain === TERR.林)) d -= 1;
  if (cul === 'persia' && (terrain === TERR.平 || terrain === TERR.沙)) d -= 1;
  if (cul === 'nomad' && (g.month >= 9 || g.month <= 1) && terrain !== TERR.河) d -= 1;

  const tk = traitOf(g, id)?.key;
  if (tk === 'feijiang' && terrain !== TERR.城) d -= 1;
  else if (tk === 'qishen' && (terrain === TERR.平 || terrain === TERR.沙)) d -= 1;
  else if (tk === 'shuishen' && terrain === TERR.河) d -= 1;
  else if (tk === 'dunzhou' && (terrain === TERR.山 || terrain === TERR.林)) d -= 1;

  return Math.max(1, cost + d);
}

export function traitRecoverBonus(g, sideIds) {
  if (!traitsEnabled(g)) return 0;
  return sideIds.some((id) => traitOf(g, id)?.key === 'jichi') ? 4 : 0;
}

export function traitStratCost(g, id, stratId, cost) {
  if (!traitsEnabled(g)) return cost;
  const tk = traitOf(g, id)?.key;
  if (tk === 'baichu') return Math.max(1, Math.floor(cost * 0.75));
  if (tk === 'guimen' && stratId >= 12) return Math.max(1, Math.floor(cost * 0.80));
  return cost;
}

export function traitStratHit(g, id, stratId, chance) {
  if (!traitsEnabled(g)) return chance;
  const tk = traitOf(g, id)?.key;
  let d = 0;
  if (tk === 'huoshen' && FIRE_STRATS.has(stratId)) d += 12;
  else if (tk === 'shensuan') d += 15;
  else if (tk === 'qingguo') d += 12;
  return Math.min(95, chance + d);
}

export function traitStratDmg(g, casterId, targetId, stratId, dmg) {
  if (!traitsEnabled(g) || dmg <= 0) return dmg;
  let k = 1;
  const isFire = FIRE_STRATS.has(stratId);
  const atk = traitOf(g, casterId)?.key;
  if (atk === 'huoshen' && isFire) k *= 1.25;
  else if (atk === 'shensuan') k *= 1.15;
  else if (atk === 'guimen' && stratId >= 12) k *= 1.22;

  const def = traitOf(g, targetId)?.key;
  if (isFire) {
    if (def === 'tengjia') k *= 1.35;
    else if (def === 'xiangzhen') k *= 1.15;
    else if (def === 'huoshen') k *= 0.50;
  }
  return Math.floor(dmg * k);
}

export function traitDuelDealt(g, id, dmg) {
  if (!traitsEnabled(g) || dmg <= 0) return dmg;
  const tk = traitOf(g, id)?.key;
  if (tk === 'feijiang') return Math.floor(dmg * 1.15);
  if (tk === 'doushen') return Math.floor(dmg * 1.18);
  return dmg;
}

export function traitDuelTaken(g, id, dmg) {
  if (!traitsEnabled(g) || dmg <= 0) return dmg;
  const tk = traitOf(g, id)?.key;
  if (tk === 'mengzhe') return Math.floor(dmg * 0.85);
  return dmg;
}

export function traitPower(g, id, faction) {
  if (!traitsEnabled(g)) return 1;
  let k = 1;
  const cul = cultureOf(faction)?.key;
  if (cul === 'east') k *= 1.05;
  else if (cul === 'rome') k *= 1.05;
  else if (cul === 'kushan') k *= 1.04;

  const tk = traitOf(g, id)?.key;
  if (tk === 'feijiang' || tk === 'shenjiang' || tk === 'doushen' || tk === 'bawang') k *= 1.12;
  else if (tk === 'weifeng' || tk === 'qishen' || tk === 'gongshen' || tk === 'gongcheng' || tk === 'huoshen' || tk === 'shensuan' || tk === 'guimen') k *= 1.08;
  else if (tk === 'mengzhe' || tk === 'jichi' || tk === 'shuishen' || tk === 'xiangzhen' || tk === 'tiebi' || tk === 'juntuan' || tk === 'baichu' || tk === 'dunzhou') k *= 1.06;
  return k;
}

export function siegePlunderRice(g, winnerFaction, city) {
  if (!traitsEnabled(g)) return 0;
  if (cultureOf(winnerFaction)?.key !== 'nomad') return 0;
  const add = Math.min(9999 - city.rice, 300);
  if (add > 0) city.rice += add;
  return add;
}
