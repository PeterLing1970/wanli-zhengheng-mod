// 霸王 mod · 0.7.8 第一轮：全图四档城市维护费与百金运转保护底线
import { data, monthNo, traitsBind, traitsEnabled, setUpkeepHooks, NONE } from './game.js';

export const UPKEEP_RATES = { capital: 10, major: 7, county: 4, pass: 2 };
export const UPKEEP_FLOOR = 100;
export const UPKEEP_START_MONTH = 189 * 12 + 4; // 189年5月（首轮四月税金结算后次月起扣）
export const TIER_LABEL = { capital: '首都', major: '大城', county: '普通城', pass: '关隘' };

export function upkeepOf(cid) {
  const D = data();
  const cfg = traitsBind()?.upkeep;
  const tier = D?.cities?.[cid]?.tier || 'county';
  const rates = cfg?.rates || UPKEEP_RATES;
  const floor = cfg?.floor ?? UPKEEP_FLOOR;
  const rate = rates[tier] ?? rates.county ?? 4;
  return {
    tier,
    tierLabel: TIER_LABEL[tier] || '普通城',
    rate,
    floor,
  };
}

export function settleUpkeep(g, snap = null) {
  const D = data();
  if (!traitsEnabled(g) || !D || (D.cities?.length ?? 0) <= 30) return null;
  const cfg = traitsBind()?.upkeep;
  const startM = cfg?.startMonthNo ?? UPKEEP_START_MONTH;
  const mNo = monthNo(g);
  if (mNo < startM) return null;
  if (Number.isInteger(g.upkeepMonth) && g.upkeepMonth >= mNo) return null;

  const byFaction = {};
  const details = [];
  for (const c of g.cities) {
    if (!c) continue;
    const owner = snap?.byCity?.get(c.id)?.faction ?? c.faction;
    if (owner === NONE || owner == null) continue;
    const { tier, rate, floor } = upkeepOf(c.id);
    const due = rate;
    const paid = Math.min(due, Math.max(c.gold - floor, 0));
    const waived = due - paid;
    if (paid > 0) c.gold -= paid;
    const fb = (byFaction[owner] ??= { faction: owner, cities: 0, due: 0, paid: 0, waived: 0 });
    fb.cities += 1;
    fb.due += due;
    fb.paid += paid;
    fb.waived += waived;
    details.push({ cid: c.id, faction: owner, tier, due, paid, waived, goldAfter: c.gold });
  }
  g.upkeepMonth = mNo;
  return { monthNo: mNo, byFaction, details };
}

setUpkeepHooks({ upkeepOf, settleUpkeep });
