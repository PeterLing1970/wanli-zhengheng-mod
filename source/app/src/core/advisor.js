// F05 择主锦囊：基于真实开局数据、文化圈被动、君主特技与丝路商埠的可解释选君推荐与随机模块

export const ADVISOR_QUESTIONS = [
  {
    key: 'region',
    title: '一、你想从哪里重生？',
    options: [
      { id: 'han', label: '汉室诸侯', desc: '中原与九州群雄，重文教搜索与城池经营' },
      { id: 'frontier', label: '边疆与东海', desc: '草原、东夷、南疆势力，各具地形与兵种专长' },
      { id: 'west', label: '西方诸国', desc: '贵霜、安息与大秦，丝路商埠与重装军团林立' },
      { id: 'any', label: '皆可', desc: '不限起始地域，从全部 26 位君主中统筹挑选' },
    ],
  },
  {
    key: 'style',
    title: '二、你的战略思路？',
    options: [
      { id: 'steady', label: '稳守经营', desc: '注重农田产业、治安与文治底蕴，步步为营' },
      { id: 'expand', label: '主动扩张', desc: '依托名将武勇、强兵与机动优势，开局抢占要冲' },
      { id: 'trade', label: '外交通商', desc: '扼守丝路商埠与海陆津要，以富国与盟交制胜' },
    ],
  },
  {
    key: 'bootstrap',
    title: '三、你希望白手起家吗？',
    options: [
      { id: 'yes', label: '是，从一城少将起步', desc: '偏好城少将寡、钱粮有限的破局挑战' },
      { id: 'no', label: '否，希望有现成基业', desc: '偏好城池较多、武将充沛、起步顺畅的势力' },
      { id: 'any', label: '都可以', desc: '不以起家规模排序，纯按地域与战略思路推荐' },
    ],
  },
];

// 与方案书三问对应的文化区域映射
const REGION_BY_CULTURE = {
  han: 'han',
  nomad: 'frontier',
  east: 'frontier',
  south: 'frontier',
  kushan: 'west',
  persia: 'west',
  rome: 'west',
};

// 少量人工复核标签：用于体现开局地缘安全与历史流派差异，无法替代真实数值
const STYLE_AFFINITY = {
  steady: { 8: 26, 5: 19, 9: 15, 13: 14, 20: 18, 19: 14, 18: 16, 24: 18, 26: 12, 4: 8, 1: 10 },
  expand: { 2: 18, 3: 18, 0: 14, 1: 12, 11: 18, 10: 12, 15: 18, 16: 16, 14: 16, 22: 18, 21: 14, 17: 16, 26: 14, 23: 12 },
  trade: { 25: 26, 23: 22, 26: 16, 13: 18, 12: 16, 3: 14, 0: 10, 20: 14, 19: 12, 8: 12 },
};

const STEADY_TRAITS = new Set(['仁政', '王佐', '鬼门']);
const EXPAND_TRAITS = new Set(['霸王', '飞将', '骑神', '象阵', '弓神', '威风']);
const TRADE_TRAITS = new Set(['富豪', '王佐', '仁政']);

export function regionOfFaction(fid, cultureOf) {
  const key = cultureOf?.(fid)?.key;
  return REGION_BY_CULTURE[key] || 'han';
}

export function factionProfile(D, fid, { cultureOf, traitOf, silkHubIds = new Set() } = {}) {
  const fac = D?.factions?.[fid];
  const rulerId = fac?.ruler;
  const r = rulerId != null ? D.officers[rulerId] : null;
  const cities = (D?.cities || []).filter((c) => c.faction === fid);
  const offIds = cities.flatMap((c) => c.officers || []);
  const offs = offIds.map((oid) => D.officers[oid]).filter(Boolean);

  const cityCount = cities.length;
  const offCount = offs.length;
  const gold = cities.reduce((s, c) => s + (c.gold || 0), 0);
  const rice = cities.reduce((s, c) => s + (c.rice || 0), 0);
  const land = cities.reduce((s, c) => s + (c.land || 0), 0);
  const industry = cities.reduce((s, c) => s + (c.industry || 0), 0);
  const troops = cities.reduce((s, c) => s + (c.reserve || 0), 0)
    + offs.reduce((s, o) => s + (o.soldiers || 0), 0);

  const extSet = new Set();
  let nearHub = false;
  const hubs = [];
  for (const c of cities) {
    if (silkHubIds.has(c.id)) hubs.push(c.name);
    for (const nb of c.roads || []) {
      if (silkHubIds.has(nb)) nearHub = true;
      if (D.cities[nb] && D.cities[nb].faction !== fid) extSet.add(nb);
    }
  }

  const maxWar = offs.length ? Math.max(...offs.map((o) => o.war || 0)) : (r?.war || 0);
  const maxInt = offs.length ? Math.max(...offs.map((o) => o.int || 0)) : (r?.int || 0);
  const cap = (fac?.city != null && D.cities[fac.city]) || cities[0] || null;
  const culture = cultureOf?.(fid) || null;
  const trait = rulerId != null ? (traitOf?.(rulerId) || null) : null;
  const scaleScore = cityCount * 14 + offCount * 3.5 + (gold + rice) / 140;

  return {
    fid,
    rulerId,
    rulerName: r?.name || fac?.name || `#${fid}`,
    capName: cap?.name || '',
    cities: cities.map((c) => c.name),
    cityCount,
    offCount,
    gold,
    rice,
    land,
    industry,
    troops,
    extRoads: extSet.size,
    hubs,
    nearHub,
    maxWar,
    maxInt,
    rulerStats: { war: r?.war || 0, int: r?.int || 0, virtue: r?.virtue || 0 },
    culture,
    trait,
    region: regionOfFaction(fid, cultureOf),
    scaleScore,
  };
}

function scoreStyle(p, style) {
  const cKey = p.culture?.key || '';
  const tName = p.trait?.name || '';
  const aff = STYLE_AFFINITY[style]?.[p.fid] ?? 0;

  if (style === 'expand') {
    let s = aff;
    if (cKey === 'nomad') s += 16;
    else if (cKey === 'kushan' || cKey === 'rome') s += 11;
    else if (cKey === 'south' || cKey === 'east') s += 8;
    if (EXPAND_TRAITS.has(tName)) s += 14;
    s += Math.max(0, p.maxWar - 75) * 0.65;
    s += Math.min(18, p.troops / 700);
    s += Math.min(14, p.extRoads * 1.6);
    return s;
  }

  if (style === 'trade') {
    let s = aff;
    if ((p.culture?.silkMult ?? 1) > 1) s += 26;
    if (p.hubs.length >= 2) s += 24;
    else if (p.hubs.length === 1) s += 16;
    else if (p.nearHub) s += 9;
    if (TRADE_TRAITS.has(tName)) s += 12;
    s += Math.min(14, p.gold / 105);
    s += Math.min(12, p.industry / 14);
    s += Math.max(0, p.rulerStats.virtue - 65) * 0.4;
    return s;
  }

  // 默认 steady（稳守经营）
  let s = aff;
  if (cKey === 'han') s += 12;
  else if (cKey === 'rome' || cKey === 'kushan') s += 10;
  else if (cKey === 'east' || cKey === 'south') s += 7;
  else if (cKey === 'nomad') s -= 6;
  if (STEADY_TRAITS.has(tName)) s += 14;
  s += Math.min(16, (p.land + p.industry) / 18);
  s += Math.max(0, p.maxInt - 70) * 0.55;
  s += Math.max(0, p.rulerStats.virtue - 60) * 0.35;
  s -= Math.max(0, p.extRoads - 6) * 2.2;
  return s;
}

function scoreBootstrap(p, bootstrap, minScale, maxScale) {
  if (bootstrap === 'any') return 0;
  const span = Math.max(1, maxScale - minScale);
  const norm = (p.scaleScore - minScale) / span; // 0 为池中最弱，1 为池中最强
  if (bootstrap === 'yes') {
    let s = (1 - norm) * 46;
    if (p.cityCount === 1) s += 20;
    else if (p.cityCount === 2 && p.offCount <= 7) s += 9;
    if (p.offCount <= 4) s += 14;
    else if (p.offCount <= 7) s += 7;
    if (p.fid === 4) s += 6; // 刘备：一城三将高上限、低初始资源的最典型白手开局
    return s;
  }
  // bootstrap === 'no'：偏爱现成基业
  let s = norm * 34;
  if (p.cityCount >= 3) s += 10;
  if (p.offCount >= 10) s += 10;
  return s;
}

function buildReason(p, answers) {
  const base = `${p.rulerName}开局${p.cityCount}城${p.offCount}将`;
  const culText = p.culture ? `，属${p.culture.name}「${p.culture.label}」` : '';
  const trText = p.trait ? `且自带「${p.trait.name}」` : '';
  const hubText = p.hubs.length
    ? `，扼守${p.hubs.join('、')}商埠`
    : (p.nearHub ? '，毗邻丝路枢纽' : '');

  if (answers.bootstrap === 'yes' && (p.cityCount === 1 || p.offCount <= 7)) {
    return `${base}${trText}，城少将精、起步轻简，适合白手起家破局。`;
  }
  if (answers.style === 'trade') {
    const tradeTail = (p.culture?.silkMult ?? 1) > 1
      ? '，享丝路双倍分红，最利外交商贸'
      : hubText
        ? `${hubText}，利于借商路积累财货`
        : '，内政商产基础扎实，宜外交通商';
    return `${base}${culText}${trText}${tradeTail}。`;
  }
  if (answers.style === 'expand') {
    const warTail = p.maxWar >= 90
      ? `，阵中最高武力 ${p.maxWar}，开局即可主动扩张`
      : '，军政底盘成型，适合主动向外拓土';
    return `${base}${culText}${trText}${warTail}。`;
  }
  if (answers.bootstrap === 'no' && p.cityCount >= 2 && p.offCount >= 9) {
    return `${base}${culText}${trText}，班底与基业齐备，适合先稳住内政再图天下。`;
  }
  return `${base}${culText}${trText}${hubText}，适合稳守内政后徐图进取。`;
}

export function recommendRulers(D, houses, answers = {}, helpers = {}) {
  const clean = {
    region: answers.region || 'any',
    style: answers.style || 'steady',
    bootstrap: answers.bootstrap || 'any',
  };
  const orderIndex = new Map(houses.map((fid, idx) => [fid, idx]));
  const profiles = houses.map((fid) => factionProfile(D, fid, helpers));
  const pool = clean.region === 'any'
    ? profiles
    : profiles.filter((p) => p.region === clean.region);
  const activePool = pool.length ? pool : profiles;

  const scales = activePool.map((p) => p.scaleScore);
  const minScale = Math.min(...scales);
  const maxScale = Math.max(...scales);

  const ranked = activePool.map((p) => {
    const sStyle = scoreStyle(p, clean.style);
    const sBoot = scoreBootstrap(p, clean.bootstrap, minScale, maxScale);
    const total = sStyle + sBoot;
    return {
      fid: p.fid,
      rulerId: p.rulerId,
      rulerName: p.rulerName,
      capName: p.capName,
      score: Math.round(total * 100) / 100,
      styleScore: Math.round(sStyle * 100) / 100,
      bootstrapScore: Math.round(sBoot * 100) / 100,
      profile: p,
      reason: buildReason(p, clean),
    };
  }).sort((a, b) => (b.score - a.score) || ((orderIndex.get(a.fid) ?? 0) - (orderIndex.get(b.fid) ?? 0)));

  return {
    answers: clean,
    candidatesCount: activePool.length,
    items: ranked.slice(0, 3),
  };
}

export function pickRandomRuler(houses, rand = Math.random) {
  if (!houses?.length) return null;
  const idx = Math.floor(rand() * houses.length);
  return houses[Math.min(houses.length - 1, Math.max(0, idx))];
}
