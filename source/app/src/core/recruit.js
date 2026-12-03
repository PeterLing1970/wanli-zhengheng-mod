// 霸王 mod · 玩法第二批：抽卡式军功点将台（含三道频控、3/6 保底、3 个月拜师学词条与纸娃娃配方预留）
import {
  data, rng, monthNo, citiesOf, officerCity, roads, cultureOf, localCultureOf, traitOf,
  setRecruitHooks, recruitData, SERVING, RONIN, DEAD, NONE,
} from './game.js';

export const RECRUIT_GOLD = 150;
export const RECRUIT_COOLDOWN = 6;
export const RECRUIT_TRAIN_MONTHS = 3;
export const RECRUIT_MERIT_BASE = 250;
export const RECRUIT_MERIT_STEP = 50;
export const RECRUIT_MERIT_MAX = 400;
export const RECRUIT_REFUND_RATIO = 0.6;

export const TIER_META = {
  common: { rank: 0, label: '凡品 · 什长', short: '凡品', css: 'tier-common' },
  good:   { rank: 1, label: '良品 · 校尉', short: '良品', css: 'tier-good' },
  rare:   { rank: 2, label: '珍品 · 裨将', short: '珍品', css: 'tier-rare' },
  legend: { rank: 3, label: '绝品 · 无双奇才', short: '绝品', css: 'tier-legend' },
};

const DIR_LABEL = { war: '武勇', int: '智谋', virtue: '德望', balanced: '全才' };
const ARMIES = ['平', '山', '水'];
const RECRUIT_PORTRAITS = {
  han: { military: ["hcw01","hcw02","hcw03","hcw04","hcw05","hcw06"], civil: ["hcc01","hcc02","hcc03","hcc04","hcc05"] },
  persia: { military: ["recruit-persia-w01","recruit-persia-w02","recruit-persia-w03"], civil: ["recruit-persia-c01","recruit-persia-c02","recruit-persia-c03"] },
  east: { military: ["recruit-east-w01","recruit-east-w02","recruit-east-w03"], civil: ["recruit-east-c01","recruit-east-c02"] },
  nomad: { military: ["recruit-nomad-w01","recruit-nomad-w02","recruit-nomad-w03"], civil: ["recruit-nomad-c01","recruit-nomad-c02"] },
  rome: { military: ["recruit-rome-w01","recruit-rome-w02","recruit-rome-w03"], civil: ["recruit-rome-c01","recruit-rome-c02"] },
  kushan: { military: ["recruit-kushan-w01","recruit-kushan-w02"], civil: ["recruit-kushan-c01","recruit-kushan-c02"] },
  south: { military: ["recruit-south-w01","recruit-south-w02"], civil: ["recruit-south-c01","recruit-south-c02"] },
};

const recruitPortraitKeys = new Set(Object.values(RECRUIT_PORTRAITS).flatMap(({ military, civil }) => [...military, ...civil]));
export const isRecruitPortrait = (key) => recruitPortraitKeys.has(key);

function chooseRecruitPortrait(culture, stats, seed, used, shown) {
  const role = stats.int > stats.war ? 'civil' : 'military';
  const unshown = RECRUIT_PORTRAITS[culture]?.[role].filter(key => !shown.has(key)) ?? [];
  const unused = unshown.filter(key => !used.has(key));
  const available = unused.length ? unused : unshown;
  if (!available.length) return undefined;
  const key = available[seed % available.length];
  shown.add(key);
  return key;
}

export function ensureRecruitState(g) {
  if (!g) return null;
  if (g.merit == null) g.merit = 0;
  if (!Array.isArray(g.recruits)) g.recruits = [];
  if (!g.recruitState || typeof g.recruitState !== 'object') {
    g.recruitState = { recruited: 0, draws: 0, pityRare: 0, pityLegend: 0, lastMonth: null, training: null, pendingDraw: null, lastResolvedDrawId: null };
  }
  const st = g.recruitState;
  st.recruited ??= g.recruits.length;
  st.draws ??= 0;
  st.pityRare ??= 0;
  st.pityLegend ??= 0;
  if (st.lastMonth === undefined) st.lastMonth = null;
  if (st.training === undefined) st.training = null;
  if (st.pendingDraw === undefined) st.pendingDraw = null;
  if (st.lastResolvedDrawId === undefined) st.lastResolvedDrawId = null;
  return st;
}

export function activePendingDraw(g) {
  const pd = ensureRecruitState(g)?.pendingDraw;
  return pd && !pd.resolved ? pd : null;
}

const CULTURE_ORDER = ['han', 'nomad', 'east', 'south', 'kushan', 'persia', 'rome'];

export function cityCulture(cid) {
  const D = data(), RD = recruitData();
  if ((D?.cities?.length ?? 0) > 30) {
    const lc = localCultureOf(cid);
    if (lc && lc !== 'neutral' && RD?.cultures?.[lc]) return lc;
  }
  const c = D?.cities?.[cid];
  const map = RD?.styleToCulture;
  return (map && c?.style ? map[c.style] : map?.['']) || 'han';
}

export function factionRecruitPool(g, f = g?.player) {
  const D = data(), RD = recruitData();
  const owned = f != null ? citiesOf(g, f) : [];
  const isWorld = (D?.cities?.length ?? 0) > 30;
  const byCulture = new Map();
  for (const c of owned) {
    const lc = isWorld ? localCultureOf(c.id) : 'han';
    if (!lc || lc === 'neutral' || !RD?.cultures?.[lc]) continue;
    if (!byCulture.has(lc)) byCulture.set(lc, []);
    byCulture.get(lc).push(c.id);
  }
  if (byCulture.size === 0) {
    const fb = cultureOf(f)?.key;
    const fallbackCult = (fb && RD?.cultures?.[fb]) ? fb : 'han';
    byCulture.set(fallbackCult, owned.map((c) => c.id));
  }
  const cultures = CULTURE_ORDER.filter((k) => byCulture.has(k));
  for (const k of byCulture.keys()) if (!cultures.includes(k)) cultures.push(k);
  const cultureLabels = cultures.map((k) => RD?.cultures?.[k]?.label || k);
  return { cultures, cultureLabels, byCulture };
}

export const recruitCap = (g, f) => Math.min(12, Math.max(2, Math.floor(citiesOf(g, f).length / 3) + 1));

export function recruitCount(g, f) {
  const st = ensureRecruitState(g);
  const ownedCities = new Set(citiesOf(g, f).map((c) => c.id));
  let n = 0;
  for (const rec of g.recruits || []) {
    const o = g.officers[rec.id];
    if (!o || o.status === DEAD) continue;
    if (o.status === SERVING) {
      const oc = officerCity(g, rec.id);
      if (oc && ownedCities.has(oc.id)) n++;
    }
  }
  if (st?.training && st.training.faction === f) n++;
  return n;
}

export function recruitCostMerit(g) {
  const st = ensureRecruitState(g);
  return Math.min(RECRUIT_MERIT_MAX, RECRUIT_MERIT_BASE + (st?.recruited ?? 0) * RECRUIT_MERIT_STEP);
}

export function recruitStatus(g, cid) {
  const RD = recruitData();
  const st = ensureRecruitState(g);
  const c = g.cities[cid];
  const f = g.player;
  const count = recruitCount(g, f);
  const cap = recruitCap(g, f);
  const costMerit = recruitCostMerit(g);
  const merit = g.merit ?? 0;
  const nowM = monthNo(g);
  const cooldownLeft = st.lastMonth == null ? 0 : Math.max(0, st.lastMonth + RECRUIT_COOLDOWN - nowM);

  const pendingDraw = activePendingDraw(g);
  let why = null;
  if (!RD) why = '点将台配置未加载';
  else if (!c || c.faction !== f) why = '非我方城池';
  else if (pendingDraw) why = '尚有未结算的招贤帖待处理';
  else if (st.training) why = `「${st.training.cand.name}」正在拜师修业中（还需 ${Math.max(1, st.training.doneMonth - nowM)} 个月）`;
  else if (cooldownLeft > 0) why = `点将台整备冷却中（还需 ${cooldownLeft} 个月）`;
  else if (count >= cap) why = `在册拔擢武将已达当前上限（${count}/${cap}）`;
  else if (g.books <= 0) why = '命令书已用完';
  else if (c.gold < RECRUIT_GOLD) why = `城中金不足 ${RECRUIT_GOLD}`;
  else if (merit < costMerit) why = `军功不足（需 ${costMerit}，现有 ${merit}）`;

  const pool = factionRecruitPool(g, f);
  return {
    ok: !why,
    why,
    merit,
    costMerit,
    costGold: RECRUIT_GOLD,
    count,
    cap,
    cooldownLeft,
    training: st.training,
    pendingDraw,
    draws: st.draws,
    pityRare: st.pityRare,
    pityLegend: st.pityLegend,
    nextRareIn: Math.max(1, 3 - st.pityRare),
    nextLegendIn: Math.max(1, 6 - st.pityLegend),
    culture: cityCulture(cid),
    cultures: pool.cultures,
    cultureLabels: pool.cultureLabels,
  };
}

export function awardMerit(g, amount) {
  ensureRecruitState(g);
  const add = Math.max(0, Math.round(amount || 0));
  g.merit = Math.min(99999, (g.merit ?? 0) + add);
  return add;
}

export function calcWarMerit(g, war, res, humanSide, startSoldiers = {}) {
  const wonSide = res.loser === 'att' ? 'def' : 'att';
  if (wonSide !== humanSide) return 0;
  let score = 35;
  if (humanSide === 'att') score += 20; // 攻城战胜利
  const D = data();
  const cDef = D.cities[war.city];
  const isSilk = D?.cities?.[war.city] && (g.cities[war.city]?.pop >= 2500 || (cDef?.tier ?? 0) >= 2);
  if (isSilk) score += 15;
  const myTroops = (war[humanSide]?.ids || []).reduce((a, id) => a + (startSoldiers[id] ?? g.officers[id]?.soldiers ?? 0), 0);
  const foeSide = humanSide === 'att' ? 'def' : 'att';
  const foeTroops = (war[foeSide]?.ids || []).reduce((a, id) => a + (startSoldiers[id] ?? g.officers[id]?.soldiers ?? 0), 0);
  if (myTroops > 0 && foeTroops >= myTroops * 1.2) score += 20; // 以少胜多
  return Math.max(30, Math.min(80, score));
}

function pickWeighted(r, weights) {
  const entries = Object.entries(weights).filter(([, w]) => w > 0);
  const sum = entries.reduce((a, [, w]) => a + w, 0);
  let x = r(sum);
  for (const [k, w] of entries) {
    if (x < w) return k;
    x -= w;
  }
  return entries[0]?.[0] ?? '平';
}

function pickName(RD, culture, subStyle, gender, usedNames, r) {
  const pool = RD.cultures[culture] || RD.cultures.han;
  const sub = subStyle && pool.subStyle?.[subStyle] ? pool.subStyle[subStyle] : pool;
  const surnames = sub.surnames || pool.surnames;
  const givens = gender === 'f' ? (sub.femaleGiven || pool.femaleGiven) : (sub.maleGiven || pool.maleGiven);
  for (let i = 0; i < 60; i++) {
    const nm = surnames[r(surnames.length)] + givens[r(givens.length)];
    if (!usedNames.has(nm)) {
      usedNames.add(nm);
      return nm;
    }
  }
  const base = surnames[r(surnames.length)] + givens[r(givens.length)];
  let k = 2;
  while (usedNames.has(`${base}${k}`)) k++;
  const nm = `${base}${k}`;
  usedNames.add(nm);
  return nm;
}

function rollStats(tier, r) {
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  if (tier === 'legend') {
    const mode = r(3); // 0 武, 1 智, 2 德
    const main = 88 + r(7); // 88..94
    const s1 = 74 + r(12); // 74..85
    const s2 = 72 + r(13); // 72..84
    const war = mode === 0 ? main : s1;
    const intel = mode === 1 ? main : (mode === 0 ? s2 : s1);
    const virtue = mode === 2 ? main : s2;
    return { war, int: intel, virtue, hp: 88 + r(15) };
  }
  const ranges = {
    common: [54, 68, 74, 66, 80],
    good: [64, 78, 82, 74, 88],
    rare: [72, 85, 88, 82, 95],
  };
  const [lo, hi, cap, hpLo, hpHi] = ranges[tier] || ranges.common;
  const span = hi - lo + 1;
  const bias = r(3);
  const raw = [0, 1, 2].map((i) => clamp(lo + r(span) + (i === bias ? 4 : 0), lo - 6, cap));
  return { war: raw[0], int: raw[1], virtue: raw[2], hp: hpLo + r(hpHi - hpLo + 1) };
}

function rollTrait(RD, tier, r) {
  const pools = RD.traitPools || {};
  if (tier === 'common') {
    if (r(100) >= 30) return null;
    const p = pools.common || [];
    return p.length ? p[r(p.length)] : null;
  }
  const p = pools[tier] || pools.good || [];
  return p.length ? p[r(p.length)] : null;
}

function rollSingleTier(r) {
  const x = r(100);
  if (x < 3) return 'legend';
  if (x < 15) return 'rare';
  if (x < 45) return 'good';
  return 'common';
}

export function openRecruit(g, cid) {
  const existing = activePendingDraw(g);
  if (existing) return { ok: true, resumed: true, ...existing };
  const sts = recruitStatus(g, cid);
  if (!sts.ok) return { ok: false, why: sts.why };
  const D = data(), RD = recruitData(), r = rng(g);
  const st = ensureRecruitState(g);
  const c = g.cities[cid];

  c.gold -= RECRUIT_GOLD;
  g.merit -= sts.costMerit;
  g.books -= 1;
  st.draws += 1;
  st.lastMonth = monthNo(g);

  const needLegend = st.pityLegend >= 5;
  const needRare = !needLegend && st.pityRare >= 2;

  const tiers = [rollSingleTier(r), rollSingleTier(r), rollSingleTier(r)];
  if (needLegend && !tiers.includes('legend')) tiers[r(3)] = 'legend';
  else if (needRare && !tiers.some((t) => t === 'rare' || t === 'legend')) tiers[r(3)] = 'rare';

  if (tiers.includes('legend')) { st.pityLegend = 0; st.pityRare = 0; }
  else if (tiers.includes('rare')) { st.pityRare = 0; st.pityLegend += 1; }
  else { st.pityRare += 1; st.pityLegend += 1; }

  const pool = factionRecruitPool(g, g.player);
  const usedNames = new Set([
    ...D.officers.filter(Boolean).map((o) => o.name),
    ...(g.recruits || []).map((x) => x.name),
  ]);

  const usedPortraits = new Set((g.recruits || []).map(rec => rec.portraitKey));
  if (st.training?.cand?.portraitKey) usedPortraits.add(st.training.cand.portraitKey);
  const shownPortraits = new Set();
  const cards = tiers.map((tier, idx) => {
    const cult = pool.cultures[r(pool.cultures.length)] || 'han';
    const cultCids = pool.byCulture.get(cult) || [cid];
    const refCid = cultCids[r(cultCids.length)] ?? cid;
    const subStyle = D.cities[refCid]?.style || null;
    const cpool = RD.cultures[cult] || RD.cultures.han;
    const fem = r(100) < Math.round((cpool.femaleRate ?? 0.12) * 100);
    const gender = fem ? 'f' : 'm';
    const artPool = (fem ? cpool.artPoolF : cpool.artPoolM) || cpool.artPoolM;
    const art = artPool[r(artPool.length)] ?? 0;
    const name = pickName(RD, cult, subStyle, gender, usedNames, r);
    const stats = rollStats(tier, r);
    const army = pickWeighted(r, cpool.armyWeights || { '平': 5, '山': 3, '水': 2 });
    const tk = rollTrait(RD, tier, r);
    const portraitKey = gender === 'm'
      ? chooseRecruitPortrait(cult, stats, (art + st.draws + idx) >>> 0, usedPortraits, shownPortraits)
      : undefined;
    return {
      idx,
      tier,
      tierLabel: TIER_META[tier].label,
      name,
      gender,
      culture: cult,
      subStyle,
      art,
      ...(portraitKey ? { portraitKey } : {}),
      look: fem ? 'f-sword' : null,
      army,
      war: stats.war,
      int: stats.int,
      virtue: stats.virtue,
      hp: stats.hp,
      soldiers: tier === 'legend' ? 700 : tier === 'rare' ? 600 : 500,
      level: tier === 'legend' ? 3 : tier === 'rare' ? 2 : 1,
      trait: tk,
      parts: {
        culture: cult,
        subStyle,
        gender,
        body: r(6),
        face: r(8),
        head: r(8),
        acc: r(6),
      },
    };
  });

  const pd = {
    drawId: `${monthNo(g)}-${st.draws}-${g.seed}`,
    cid,
    faction: g.player,
    goldSpent: RECRUIT_GOLD,
    meritSpent: sts.costMerit,
    cards,
    revealed: [false, false, false],
    resolved: false,
  };
  st.pendingDraw = pd;
  return { ok: true, resumed: false, ...pd };
}

export function revealRecruitCard(g, indexOrAll) {
  const pd = activePendingDraw(g);
  if (!pd) return [false, false, false];
  pd.revealed ??= [false, false, false];
  if (indexOrAll === 'all') {
    pd.revealed = [true, true, true];
  } else if (Number.isInteger(indexOrAll) && indexOrAll >= 0 && indexOrAll < pd.revealed.length) {
    pd.revealed[indexOrAll] = true;
  }
  return [...pd.revealed];
}

function resolveRefundCity(g, pd) {
  const orig = g.cities[pd.cid];
  if (orig && orig.faction === pd.faction) return pd.cid;
  const seat = g.factions[pd.faction]?.city;
  if (seat != null && g.cities[seat]?.faction === pd.faction) return seat;
  const anyOwn = citiesOf(g, pd.faction)[0];
  return anyOwn ? anyOwn.id : null;
}

export function abandonPreview(g) {
  const st = ensureRecruitState(g);
  const pd = activePendingDraw(g);
  if (!pd) return { ok: false, why: '当前无待结算招贤帖' };
  const refundGold = Math.floor((pd.goldSpent ?? RECRUIT_GOLD) * RECRUIT_REFUND_RATIO);
  const refundMerit = Math.floor((pd.meritSpent ?? RECRUIT_MERIT_BASE) * RECRUIT_REFUND_RATIO);
  const refundCity = resolveRefundCity(g, pd);
  const cooldownLeft = st.lastMonth == null ? 0 : Math.max(0, st.lastMonth + RECRUIT_COOLDOWN - monthNo(g));
  const unrevealedCount = (pd.revealed || [false, false, false]).filter((x) => !x).length;
  return {
    ok: true,
    drawId: pd.drawId,
    refundGold,
    refundMerit,
    refundCity,
    cooldownLeft,
    nextCostMerit: recruitCostMerit(g),
    unrevealedCount,
  };
}

export function abandonRecruit(g, drawId = null) {
  const st = ensureRecruitState(g);
  if (drawId && st.lastResolvedDrawId === drawId) return { ok: false, why: '该轮招贤帖已结算' };
  const pd = activePendingDraw(g);
  if (!pd) return { ok: false, why: '当前无待结算招贤帖' };
  if (drawId && pd.drawId !== drawId) return { ok: false, why: '招贤帖编号不匹配' };

  const prev = abandonPreview(g);
  st.lastResolvedDrawId = pd.drawId;
  pd.resolved = true;
  st.pendingDraw = null;

  if (prev.refundCity != null && g.cities[prev.refundCity]) {
    g.cities[prev.refundCity].gold = Math.min(9999, g.cities[prev.refundCity].gold + prev.refundGold);
  }
  g.merit = Math.min(99999, (g.merit ?? 0) + prev.refundMerit);
  return prev;
}

function mentorDirection(o) {
  if (o.war >= o.int + 8 && o.war >= o.virtue + 8) return 'war';
  if (o.int >= o.war + 8 && o.int >= o.virtue + 8) return 'int';
  if (o.virtue >= o.war + 8 && o.virtue >= o.int + 8) return 'virtue';
  return 'balanced';
}

export function mentorPreview(g, mentorId, cand) {
  const m = g.officers[mentorId];
  if (!m) return null;
  const dir = mentorDirection(m);
  const mTrait = traitOf(g, mentorId);
  const mc = officerCity(g, mentorId);
  const sameCult = mc ? cityCulture(mc.id) === cand.culture : false;
  let learnChance = 0;
  if (mTrait && mTrait.key !== cand.trait) {
    learnChance = (m.int >= 85 || m.virtue >= 85 || sameCult) ? 80 : 60;
  }
  return {
    mentorId,
    mentorName: data().officers[mentorId]?.name ?? '',
    dir,
    dirLabel: DIR_LABEL[dir],
    mentorTrait: mTrait,
    sameCult,
    learnChance,
  };
}

function injectOfficerDef(rec) {
  const D = data();
  if (!D) return;
  const base = D.officers[0];
  const ref = D.officers[rec.art];
  D.officers[rec.id] = {
    ...base,
    id: rec.id,
    name: rec.name,
    jp: rec.name,
    hp: rec.hp,
    war: rec.war,
    int: rec.int,
    loyalty: 90,
    virtue: rec.virtue,
    exp: 0,
    soldiers: rec.soldiers,
    weapon: rec.weapon ?? 1,
    armor: rec.armor ?? 0,
    level: rec.level ?? 1,
    army: rec.army ?? '平',
    year: rec.year,
    death: rec.year + 55,
    art: ref?.art ?? rec.art,
    ...(ref?.pic != null ? { pic: ref.pic } : {}),
    ...(isRecruitPortrait(rec.portraitKey) ? { portraitKey: rec.portraitKey } : {}),
    look: rec.look ?? ref?.look ?? null,
    recruit: true,
    culture: rec.culture,
    tier: rec.tier,
    parts: rec.parts,
  };
}

function placeRecruitOfficer(g, preferCid, f, id) {
  const pref = g.cities[preferCid];
  if (pref && pref.faction === f && pref.officers.length < 10) {
    pref.officers.push(id);
    return preferCid;
  }
  const near = roads(preferCid).find((n) => g.cities[n]?.faction === f && g.cities[n].officers.length < 10);
  if (near != null) {
    g.cities[near].officers.push(id);
    return near;
  }
  const anyOwn = citiesOf(g, f).find((c) => c.officers.length < 10);
  if (anyOwn) {
    anyOwn.officers.push(id);
    return anyOwn.id;
  }
  const o = g.officers[id];
  o.status = RONIN;
  o.loc = pref ? preferCid : (g.factions[f]?.city ?? 0);
  return null;
}

function finalizeJoin(g, cid, f, card, traitOverride = null) {
  const id = g.officers.length;
  const tk = traitOverride !== undefined ? traitOverride : card.trait;
  const rec = {
    id,
    name: card.name,
    gender: card.gender,
    culture: card.culture,
    subStyle: card.subStyle ?? null,
    tier: card.tier,
    art: card.art,
    ...(isRecruitPortrait(card.portraitKey) ? { portraitKey: card.portraitKey } : {}),
    look: card.look ?? null,
    parts: card.parts,
    war: card.war,
    int: card.int,
    virtue: card.virtue,
    hp: card.hp,
    soldiers: card.soldiers,
    weapon: 1,
    armor: 0,
    level: card.level ?? 1,
    army: card.army ?? '平',
    trait: tk ?? null,
    year: g.year,
  };
  g.officers.push({
    id,
    hp: rec.hp,
    war: rec.war,
    int: rec.int,
    loyalty: 90,
    virtue: rec.virtue,
    exp: 0,
    soldiers: rec.soldiers,
    weapon: rec.weapon,
    armor: rec.armor,
    level: rec.level,
    army: rec.army,
    status: SERVING,
    loc: null,
    ...(rec.trait ? { trait: rec.trait } : {}),
  });
  (g.recruits ??= []).push(rec);
  injectOfficerDef(rec);
  const placedCid = placeRecruitOfficer(g, cid, f, id);
  return { id, city: placedCid, rec };
}

export function commitRecruit(g, cid, cand, { customName = '', mentorId = null, drawId = null } = {}) {
  const st = ensureRecruitState(g);
  if (drawId && st.lastResolvedDrawId === drawId) return { ok: false, why: '该轮招贤帖已结算' };
  const pd = activePendingDraw(g);
  if (pd) {
    if (drawId && pd.drawId !== drawId) return { ok: false, why: '招贤帖编号不匹配' };
    st.lastResolvedDrawId = pd.drawId;
    pd.resolved = true;
    st.pendingDraw = null;
  }
  const useCid = pd ? pd.cid : cid;
  const f = pd ? pd.faction : g.player;
  const cleanName = customName.trim().slice(0, 8);
  const card = { ...cand, name: cleanName || cand.name };
  st.recruited = (st.recruited ?? 0) + 1;

  if (mentorId == null) {
    const joined = finalizeJoin(g, useCid, f, card, card.trait);
    return { ok: true, mode: 'direct', ...joined };
  }

  const prev = mentorPreview(g, mentorId, card);
  const training = {
    faction: f,
    cid: useCid,
    mentorId,
    mentorName: prev?.mentorName || data().officers[mentorId]?.name || '',
    startMonth: monthNo(g),
    doneMonth: monthNo(g) + RECRUIT_TRAIN_MONTHS,
    cand: card,
  };
  st.training = training;
  return { ok: true, mode: 'train', training };
}

export function tickTraining(g, f) {
  const st = ensureRecruitState(g);
  const tr = st?.training;
  if (!tr || tr.faction !== f || f !== g.player) return null;
  if (monthNo(g) < tr.doneMonth) return null;

  const r = rng(g);
  const m = g.officers[tr.mentorId];
  const card = { ...tr.cand };
  const dir = m ? mentorDirection(m) : 'balanced';

  // 属性克制微调：总提升严格控制为 +1 .. +3 点
  const delta = { war: 0, int: 0, virtue: 0 };
  const totalGain = 1 + r(3); // 1, 2, or 3
  if (dir === 'balanced') {
    const keys = ['war', 'int', 'virtue'];
    for (let i = 0; i < totalGain; i++) {
      const k = keys[(i + r(3)) % 3];
      if (card[k] + delta[k] < 100) delta[k] += 1;
    }
  } else {
    const primaryGain = Math.min(100 - card[dir], Math.min(totalGain, 1 + r(totalGain)));
    delta[dir] += primaryGain;
    let rem = totalGain - primaryGain;
    const others = ['war', 'int', 'virtue'].filter((k) => k !== dir);
    while (rem > 0) {
      const k = others[r(others.length)];
      if (card[k] + delta[k] < 100) delta[k] += 1;
      rem--;
    }
  }
  card.war = Math.min(100, card.war + delta.war);
  card.int = Math.min(100, card.int + delta.int);
  card.virtue = Math.min(100, card.virtue + delta.virtue);

  const prev = m ? mentorPreview(g, tr.mentorId, card) : null;
  const mTrait = prev?.mentorTrait ?? null;
  const hitTrait = !!(mTrait && prev.learnChance > 0 && r(100) < prev.learnChance);

  let finalTrait = card.trait ?? null;
  let learnedTrait = null;
  let traitChoice = null;
  if (hitTrait) {
    if (!card.trait) {
      finalTrait = mTrait.key;
      learnedTrait = mTrait;
    } else if (card.trait !== mTrait.key) {
      // 自带旧词条：保留旧词条入列，并返回二选一供弹窗决定是否改为师父词条
      traitChoice = { oldTrait: traitOf(card.trait), mentorTrait: mTrait };
    }
  }

  const joined = finalizeJoin(g, tr.cid, f, card, finalTrait);
  st.training = null;
  return {
    id: joined.id,
    name: card.name,
    city: joined.city,
    tier: card.tier,
    mentorId: tr.mentorId,
    mentorName: tr.mentorName,
    delta,
    learnedTrait,
    traitChoice,
  };
}

export function chooseRecruitTrait(g, officerId, traitKey) {
  const o = g.officers[officerId];
  if (!o) return false;
  if (traitKey) o.trait = traitKey;
  else delete o.trait;
  const rec = (g.recruits || []).find((x) => x.id === officerId);
  if (rec) rec.trait = traitKey ?? null;
  return true;
}

export function registerRecruits(g) {
  ensureRecruitState(g);
  for (const rec of g.recruits || []) injectOfficerDef(rec);
  return g;
}

setRecruitHooks({ registerRecruits, tickTraining });
