// Mestre da Digitação — aplicativo (SPA em JS puro).
// Fala com a API em /api/*. Progresso de convidado fica no localStorage
// e é transferido para a conta ao criar/entrar (rota /api/claim).
"use strict";

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));
const MOBILE_AVG_PPM = 38;

const MODES = [
  { id: "classico", name: "Clássico", diff: "Fácil", info: "1 frase", icon: "⌨️", stars: 1, group: "treino", goal: "Uma frase com calma.", desc: "Digite uma frase completa com calma. Ideal para começar e medir sua precisão." },
  { id: "tempo", name: "Contra o Tempo", diff: "Médio", info: "60 s · várias frases", icon: "⏱️", stars: 2, group: "rapido", goal: "O máximo de frases em 60 s.", desc: "60 segundos para digitar o máximo de frases que conseguir. Velocidade conta." },
  { id: "rapida", name: "Partida Rápida", diff: "Fácil", info: "30 s · aquecimento", icon: "⚡", stars: 1, group: "rapido", goal: "Aqueça os dedos em 30 s.", desc: "30 segundos de aquecimento, direto da tela inicial com o botão Partida Rápida." },
  { id: "caindo", name: "Palavras que Caem", diff: "Difícil", info: "90 s · 3 vidas", icon: "🌧️", stars: 3, group: "rapido", goal: "Digite antes que a palavra caia.", desc: "As palavras caem na tela: digite cada uma antes que chegue ao chão. Você tem 3 vidas." },
  { id: "diario", name: "Desafio Diário", diff: "Médio", info: "1 frase · 1× por dia", icon: "⭐", stars: 2, group: "aventura", goal: "Um texto por dia, valendo XP da conta.", desc: "Um texto por dia, valendo de 30 a 60 XP da conta, mais um bônus que cresce com sua sequência de dias seguidos. Só pode ser feito uma vez por dia." },
  { id: "rpg", name: "Aventura RPG", diff: "Difícil", info: "3 mundos · 12 monstros", icon: "⚔️", stars: 3, group: "aventura", goal: "Cada letra é um ataque.", desc: "Três mundos no mapa da aventura: cada letra certa ataca, cada erro sofre contra-ataque." },
  { id: "ondas", name: "Ondas Infinitas", diff: "Difícil", info: "Sem fim · cada onda mais forte", icon: "🌊", stars: 3, group: "aventura", goal: "Ondas sem fim, cada vez mais fortes.", desc: "Monstros sem fim, um atrás do outro, cada onda mais forte. Quanto tempo você aguenta?", hiddenFromHome: true },
  { id: "teclas", name: "Treino de Teclas", diff: "Fácil", info: "Até 6 teclas", icon: "🎯", stars: 1, group: "treino", goal: "Pratique as letras que mais erra.", desc: "Pratique as letras que você mais erra. Até 6 teclas pré-selecionadas do seu perfil de erros." },
  { id: "numeros", name: "Números e Pontuação", diff: "Médio", info: "3 frases", icon: "🔢", stars: 2, group: "treino", goal: "Códigos, valores e datas.", desc: "Códigos, valores, datas e frases formais — para digitar números e sinais com segurança." },
];

const DIFFICULTIES = [
  { id: "facil", name: "Fácil", desc: "frases curtas e simples" },
  { id: "medio", name: "Médio", desc: "frases do dia a dia" },
  { id: "dificil", name: "Difícil", desc: "frases longas e palavras menos comuns" },
];
// Banco de frases conforme a dificuldade escolhida (salva nas
// configurações): Fácil usa PHRASES_FACIL, Difícil usa PHRASES_DIFICIL e
// Médio usa o banco principal PHRASES. Vale para os modos que sorteiam
// frases (Clássico, Contra o Tempo, Partida Rápida, RPG e Ondas); Diário,
// Números e Treino de Teclas têm banco próprio e não mudam.
function phrasesForDifficulty() {
  const d = state.settings.difficulty || "medio";
  if (d === "facil") return window.PHRASES_FACIL || window.PHRASES;
  if (d === "dificil") return window.PHRASES_DIFICIL || window.PHRASES;
  return window.PHRASES;
}
function setDifficulty(id) {
  if (!DIFFICULTIES.some((d) => d.id === id)) return;
  state.settings.difficulty = id;
  persistSettings();
}

const THEMES = [
  { id: "noite-laranja", name: "Noite Azul Bebê" },
  { id: "oceano", name: "Oceano" },
  { id: "floresta", name: "Floresta" },
  { id: "ametista", name: "Ametista" },
  { id: "claro", name: "Claro" },
  { id: "amoled-laranja", name: "AMOLED Azul Bebê" },
  { id: "amoled-azul", name: "AMOLED Azul" },
  { id: "amoled-verde", name: "AMOLED Verde" },
];

const SOUNDS = [
  { id: "classico", name: "Clássico" },
  { id: "mecanico", name: "Mecânico" },
  { id: "suave", name: "Suave" },
  { id: "bolhas", name: "Bolhas" },
  { id: "digital", name: "Digital" },
];

const ACH_ICONS = {
  "primeira-partida": "🎮", "ppm-30": "⚡", "ppm-50": "🚀", "sem-erro": "🎯",
  "semana-completa": "📅", madrugador: "🌅", aquecendo: "🔥", veterano: "🏅",
  "desafio-cumprido": "⭐", "heroi-aventura": "⚔️", "cacador-monstros": "👑",
  boss_slayer: "👑", flawless_world: "💎", wave_10: "🌊", epic_loot: "✨",
};

// ---------- fórmulas compartilhadas da Aventura RPG (iguais às do servidor) ----------
const SHOP_COSTS = { weapon: [50, 120, 250, 500], armor: [50, 120, 250, 500], potion: 30, bigPotion: 55 };
const RPG_KILL_HEAL = 10;   // vida recuperada ao derrotar um monstro
const POTION_HEAL = 30;     // vida recuperada por poção
const POTION_BIG_HEAL = 60; // vida recuperada por poção grande
const RPG_DAILY_GOLD_CAP = 960;
function heroLevelNeed(level) { return level * 100; }
// Nível da conta a partir do XP total (mesma fórmula do servidor).
function accountLevelForXp(xp) { return Math.floor(Math.sqrt(Math.max(0, xp) / 100)) + 1; }
function addHeroXp(hero, xp) {
  hero.heroXp = (hero.heroXp || 0) + xp;
  hero.heroLevel = Math.max(1, hero.heroLevel || 1);
  while (hero.heroXp >= heroLevelNeed(hero.heroLevel)) {
    hero.heroXp -= heroLevelNeed(hero.heroLevel);
    hero.heroLevel += 1;
  }
  return hero;
}

// ---------- RPG 2.0: mundos, destino, conduta, loot (espelho do servidor) ----------
// Regra do destino (idêntica à do servidor): caminho 'heroi' quando ao
// menos 70% das batalhas vencidas foram heroicas (vida nunca abaixo da
// metade) E a precisão média por batalha é >= 90%. Sem batalhas, o caminho
// começa 'sobrevivente'. O destino ANTES da luta contra o chefe final é o
// que define qual dragão aparece — por isso o chefe é resolvido quando a
// batalha do chefe começa, nunca depois dela.
const WORLD_ORDER = ["caverna", "floresta", "castelo"];
// Ícone do tema de cada mundo no cartão do mapa (só o cartão — os nós
// continuam usando o emoji de cada monstro).
const WORLD_ICONS = { caverna: "🕳️", floresta: "🌳", castelo: "🏰" };
function worldById(id) { return (window.RPG_WORLDS || []).find((w) => w.id === id); }
function getDestiny() {
  if (state.user && state.rpgDestiny) return state.rpgDestiny;
  const c = loadConduct();
  const acc = c.accCount > 0 ? c.accSum / c.accCount : 0;
  const path = c.totalBattles > 0 && c.heroicBattles / c.totalBattles >= 0.7 && acc >= 90 ? "heroi" : "sobrevivente";
  return { path, heroicBattles: c.heroicBattles, totalBattles: c.totalBattles, potionsUsed: c.potionsUsed, accuracy: acc };
}
// Chefe final do mundo 3 conforme o destino atual (antes da batalha).
// O destino é atualizado a cada abate (resposta de /api/rpg/reward ou
// conduta local), então o chefe mostrado aqui é sempre o que o servidor
// vai validar na hora da recompensa — nunca um retrato antigo do progresso.
function finalBossEnemy() {
  const d = getDestiny();
  const b = (window.RPG_FINAL_BOSSES || {})[d.path] || (window.RPG_FINAL_BOSSES || {}).sobrevivente;
  return Object.assign({}, b);
}
// Inimigos de um mundo; no castelo, o 4º é o chefe final do destino atual.
function worldEnemies(worldId) {
  const w = worldById(worldId);
  if (!w) return [];
  const list = w.enemies.slice();
  if (worldId === "castelo") list[3] = finalBossEnemy();
  return list;
}
// Recompensa por onda vencida (mesma tabela do servidor): 50 🪙 / 60 XP,
// igual a um abate comum da caverna — é o valor do crédito local do
// convidado e do fallback quando o servidor não confirma (ver
// onWaveDefeated). O servidor é a fonte da verdade com conta.
const WAVE_REWARD = { gold: 50, xp: 60 };
// Recompensa fixa por abate (mesma tabela do servidor): ouro e XP do herói.
function worldKillReward(worldId, killIndex) {
  const w = worldById(worldId);
  if (!w) return { gold: 40, xp: 45 };
  if (worldId === "castelo" && killIndex === 4) {
    const b = finalBossEnemy();
    return { gold: b.rewardGold, xp: b.rewardXp };
  }
  return { gold: w.rewardGold[killIndex - 1], xp: w.rewardXp[killIndex - 1] };
}
// Faixa de recompensa por monstro de um mundo, para exibição no cartão do
// mundo (mapa). O 4º lugar da tabela do castelo é 0 porque o chefe final é
// dinâmico (RPG_FINAL_BOSSES): o teto usa a MAIOR recompensa dos dois
// chefes finais (Dragão das Sombras, 180 🪙 / 260 XP) — nunca o 0 da
// tabela. Valores conferidos com o servidor (finalBossFor): Herói 180/260,
// Sobrevivente 100/150.
function worldRewardRange(worldId) {
  const w = worldById(worldId);
  if (!w) return { goldMin: 0, goldMax: 0, xpMin: 0, xpMax: 0 };
  const golds = (w.rewardGold || []).slice();
  const xps = (w.rewardXp || []).slice();
  if (worldId === "castelo") {
    const bosses = Object.values(window.RPG_FINAL_BOSSES || {});
    const bossGold = bosses.map((b) => b.rewardGold || 0);
    const bossXp = bosses.map((b) => b.rewardXp || 0);
    golds[3] = Math.max.apply(null, bossGold.concat([golds[3] || 0]));
    xps[3] = Math.max.apply(null, bossXp.concat([xps[3] || 0]));
  }
  return {
    goldMin: Math.min.apply(null, golds), goldMax: Math.max.apply(null, golds),
    xpMin: Math.min.apply(null, xps), xpMax: Math.max.apply(null, xps),
  };
}

// ---------- conduta do jogador (local; o servidor é a fonte da verdade) ----------
// Atualizada SÓ em abates (o servidor também só conta abates): cada abate
// soma 1 batalha vencida, conta como heroica se a vida nunca caiu abaixo da
// metade nessa batalha, e soma a precisão DESTA batalha à média. Poções
// contam a cada uso. Convidado: tudo fica no localStorage e é transferido
// na criação da conta (claim: conduct, worlds, items, bestWave).
function loadConduct() {
  const base = { heroicBattles: 0, totalBattles: 0, potionsUsed: 0, accSum: 0, accCount: 0 };
  try { return Object.assign(base, JSON.parse(localStorage.getItem("md_rpg_conduct") || "null") || {}); }
  catch { return base; }
}
function saveConduct(c) { localStorage.setItem("md_rpg_conduct", JSON.stringify(c)); }
function recordKillConduct(minLifeFrac, battleAccuracy) {
  const c = loadConduct();
  c.totalBattles += 1;
  if (minLifeFrac >= 0.5) c.heroicBattles += 1;
  c.accSum += battleAccuracy;
  c.accCount += 1;
  saveConduct(c);
  return c;
}
function recordPotionConduct() {
  const c = loadConduct();
  c.potionsUsed += 1;
  saveConduct(c);
  return c;
}

// ---------- progresso dos mundos no mapa (local; servidor manda em unlocked/completed) ----------
function loadGuestWorlds() {
  const base = {};
  for (const id of WORLD_ORDER) base[id] = { unlocked: id === "caverna", completed: false, progress: 0 };
  try {
    const saved = JSON.parse(localStorage.getItem("md_guest_rpg_worlds") || "null") || {};
    for (const id of WORLD_ORDER) if (saved[id]) base[id] = Object.assign(base[id], saved[id]);
    return base;
  } catch { return base; }
}
function saveGuestWorlds(w) { localStorage.setItem("md_guest_rpg_worlds", JSON.stringify(w)); }
function rpgWorldState(worldId) {
  const w = (state.rpgWorlds && state.rpgWorlds[worldId]) || { unlocked: worldId === "caverna", completed: false, progress: 0 };
  return w;
}
function setWorldProgress(worldId, progress) {
  if (!state.rpgWorlds) state.rpgWorlds = loadGuestWorlds();
  const w = state.rpgWorlds[worldId];
  if (!w) return;
  w.progress = Math.max(w.progress || 0, progress);
  if (!state.user) saveGuestWorlds(state.rpgWorlds);
}
function completeWorldLocal(worldId) {
  if (!state.rpgWorlds) state.rpgWorlds = loadGuestWorlds();
  const w = state.rpgWorlds[worldId];
  if (!w) return;
  w.completed = true;
  w.progress = 4;
  const next = WORLD_ORDER[WORLD_ORDER.indexOf(worldId) + 1];
  if (next && state.rpgWorlds[next]) state.rpgWorlds[next].unlocked = true;
  if (!state.user) saveGuestWorlds(state.rpgWorlds);
}

// ---------- inventário de loot (local; servidor via /api/hero/items) ----------
function loadGuestInventory() {
  try { return JSON.parse(localStorage.getItem("md_guest_inventory") || "[]"); }
  catch { return []; }
}
function saveGuestInventory(items) { localStorage.setItem("md_guest_inventory", JSON.stringify(items)); }
function getInventory() {
  if (state.user) return state.heroItems || [];
  return loadGuestInventory();
}
function getEquipped() {
  const items = getInventory();
  const eq = {};
  for (const it of items) if (it.equipped) eq[it.slot] = it;
  return eq;
}
// Sorteio local de loot (mesmas chances do servidor): chefe sempre dropa
// (Raro 70% / Épico 30%); monstro normal tem 12% (Comum 70% / Raro 25% /
// Épico 5%). O id local usa o prefixo "local-" para nunca colidir com os
// ids do servidor na hora do claim.
function rollLocalLoot(isBoss) {
  if (!isBoss && Math.random() >= 0.12) return null;
  const r = Math.random();
  const rarity = isBoss ? (r < 0.7 ? "Raro" : "Épico") : (r < 0.7 ? "Comum" : r < 0.95 ? "Raro" : "Épico");
  const slots = ["arma", "armadura", "amuleto"];
  const slot = slots[Math.floor(Math.random() * slots.length)];
  const names = (window.RPG_LOOT_NAMES || {})[slot][rarity] || ["Item misterioso"];
  const name = names[Math.floor(Math.random() * names.length)];
  return {
    id: "local-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8),
    name, rarity, slot, bonus: (window.RPG_LOOT_BONUS || {})[slot][rarity] || 0, equipped: false,
  };
}
function lootBonusText(it) {
  if (!it) return "";
  if (it.slot === "arma") return `+${it.bonus} de dano por letra`;
  if (it.slot === "armadura") return `−${it.bonus}% do dano do contra-ataque`;
  return `+${it.bonus} de vida máxima`;
}
// Bônus dos itens equipados (um por slot, com os tetos do servidor:
// arma +6 de dano, armadura 40% de redução, amuleto +20 de vida máxima).
function equippedBonuses() {
  if (state.user && state.heroBonuses) return state.heroBonuses;
  const eq = getEquipped();
  let weaponDamage = 0, armorReductionPct = 0, maxLifeBonus = 0;
  if (eq.arma) weaponDamage += Number(eq.arma.bonus) || 0;
  if (eq.armadura) armorReductionPct += Number(eq.armadura.bonus) || 0;
  if (eq.amuleto) maxLifeBonus += Number(eq.amuleto.bonus) || 0;
  return {
    weaponDamage: Math.min(6, weaponDamage),
    armorReductionPct: Math.min(40, armorReductionPct),
    maxLifeBonus: Math.min(20, maxLifeBonus),
  };
}
function addLootToInventory(loot) {
  if (!loot) return;
  if (state.user) {
    state.heroItems = (state.heroItems || []).concat([Object.assign({ equipped: false }, loot)]);
    return;
  }
  const items = loadGuestInventory();
  items.unshift(Object.assign({ equipped: false }, loot));
  saveGuestInventory(items);
}

// ---------- XP da conta do convidado (local; transferido via resultados no claim) ----------
function loadGuestAccount() {
  const base = { xp: 0, level: 1 };
  try {
    const saved = JSON.parse(localStorage.getItem("md_guest_account") || "null") || {};
    base.xp = Math.max(0, Math.round(Number(saved.xp) || 0));
    base.level = accountLevelForXp(base.xp);
    return base;
  } catch { return base; }
}
function saveGuestAccount(a) { localStorage.setItem("md_guest_account", JSON.stringify({ xp: a.xp })); }
function addGuestAccountXp(n) {
  const a = loadGuestAccount();
  a.xp += Math.max(0, Math.round(n || 0));
  a.level = accountLevelForXp(a.xp);
  saveGuestAccount(a);
  return a;
}

// ---------- sequência diária do convidado (mesma regra do servidor) ----------
// Dias seguidos com ao menos uma partida, guardados neste aparelho. O dia
// de hoje só conta uma vez; ontem soma +1; um intervalo maior recomeça em 1.
// A sequência só vale enquanto o último dia jogado for hoje ou ontem —
// depois disso ela está quebrada e volta a 0 na exibição (o servidor zera
// no próximo jogo; aqui o valor guardado fica, mas não é mostrado).
function loadGuestStreak() {
  try {
    const s = JSON.parse(localStorage.getItem("md_guest_streak") || "null") || {};
    return {
      streakDays: Math.max(0, Math.round(Number(s.streakDays) || 0)),
      lastPlayDate: typeof s.lastPlayDate === "string" ? s.lastPlayDate : null,
    };
  } catch { return { streakDays: 0, lastPlayDate: null }; }
}
function saveGuestStreak(s) { localStorage.setItem("md_guest_streak", JSON.stringify(s)); }
function noteGuestPlayDay() {
  const s = loadGuestStreak();
  const today = todayStr();
  if (s.lastPlayDate === today) return s.streakDays;
  if (s.lastPlayDate) {
    const diff = Math.round((new Date(today + "T00:00:00Z").getTime() - new Date(s.lastPlayDate + "T00:00:00Z").getTime()) / 86400000);
    s.streakDays = diff === 1 ? s.streakDays + 1 : 1;
  } else {
    s.streakDays = 1;
  }
  s.lastPlayDate = today;
  saveGuestStreak(s);
  return s.streakDays;
}
function lastPlayDateStr() {
  if (state.user) return (state.progress && state.progress.lastPlayDate) || null;
  return loadGuestStreak().lastPlayDate;
}
// Sequência VIVA (0 se quebrada): o valor guardado só vale se o último dia
// jogado foi hoje ou ontem. Sem isso, uma sequência antiga apareceria como
// se ainda estivesse de pé.
function currentStreakDays() {
  const s = state.user ? ((state.progress && state.progress.streakDays) || 0) : loadGuestStreak().streakDays;
  const last = lastPlayDateStr();
  if (!last) return 0;
  const today = todayStr();
  const diff = Math.round((new Date(today + "T00:00:00Z").getTime() - new Date(last + "T00:00:00Z").getTime()) / 86400000);
  if (diff > 1) return 0;
  return s;
}
// Sequência que o jogador terá ao completar uma partida hoje: a de hoje
// (se já jogou), +1 (se jogou ontem) ou 1 (se a sequência estava quebrada).
function streakAfterToday() {
  const today = todayStr();
  const last = lastPlayDateStr();
  const s = currentStreakDays();
  if (last === today) return Math.max(s, 1);
  if (last) {
    const diff = Math.round((new Date(today + "T00:00:00Z").getTime() - new Date(last + "T00:00:00Z").getTime()) / 86400000);
    if (diff === 1) return s + 1;
  }
  return 1;
}

// ---------- prêmio progressivo do Desafio Diário (mesma fórmula do servidor) ----------
// Base: 30 + (dia do mês % 31) XP com 2+ estrelas (30–60 XP), 10 XP de
// participação. Bônus da sequência: +5 XP e +5 🪙 por dia além do primeiro,
// até +20 XP e +25 🪙.
function dailyRewardFor(streakDays, stars) {
  const day = new Date().getDate();
  const base = stars >= 2 ? 30 + (day % 31) : 10;
  const extra = stars >= 2 ? Math.max(0, (streakDays || 1) - 1) : 0;
  return { xp: base + Math.min(20, extra * 5), gold: Math.min(25, extra * 5) };
}

// ---------- meta diária (partidas jogadas hoje, neste aparelho) ----------
// Contador local: cada partida concluída soma 1 no dia. Com conta, o
// servidor conta as partidas de todos os aparelhos (/api/progress) e vale
// o maior dos dois — nunca a soma, para não contar duas vezes.
const DAILY_GOAL_TARGET = 3;
function loadDailyGoal() {
  try {
    const g = JSON.parse(localStorage.getItem("md_daily_goal") || "null") || {};
    if (g.date === todayStr()) return { date: g.date, count: Math.max(0, Math.round(Number(g.count) || 0)) };
  } catch { /* recomeça */ }
  return { date: todayStr(), count: 0 };
}
function noteMatchPlayedToday() {
  const g = loadDailyGoal();
  g.count += 1;
  localStorage.setItem("md_daily_goal", JSON.stringify(g));
  return g.count;
}
function matchesTodayCount() {
  const local = loadDailyGoal().count;
  if (state.user && state.progress && typeof state.progress.matchesToday === "number") {
    return Math.max(state.progress.matchesToday, local);
  }
  return local;
}

// ---------- conquistas do convidado (mesmas regras do servidor) ----------
// Guardadas neste aparelho (md_guest_achievements) e transferidas para a
// conta no /api/claim — o servidor só aceita ids conhecidos. As regras
// espelham applyResult (partidas), /api/rpg/reward (chefes/loot) e
// /api/rpg/wave (onda 10), avaliadas sobre o progresso local.
const ACHIEVEMENT_NAMES = {
  "primeira-partida": "Primeira Partida", "ppm-30": "30 PPM", "ppm-50": "50 PPM",
  "sem-erro": "Sem Nenhum Erro", "semana-completa": "Semana Completa",
  madrugador: "Madrugador", aquecendo: "Aquecendo", veterano: "Veterano",
  "desafio-cumprido": "Desafio Cumprido", "heroi-aventura": "Herói da Aventura",
  "cacador-monstros": "Caçador de Monstros", boss_slayer: "Matador de Chefes",
  flawless_world: "Mundo Impecável", wave_10: "Onda 10", epic_loot: "Tesouro Épico",
};
function loadGuestAchievements() {
  try {
    const a = JSON.parse(localStorage.getItem("md_guest_achievements") || "[]");
    return Array.isArray(a) ? a.filter((id) => typeof id === "string" && ACHIEVEMENT_NAMES[id]) : [];
  } catch { return []; }
}
function saveGuestAchievements(ids) { localStorage.setItem("md_guest_achievements", JSON.stringify(ids)); }
// Desbloqueia as conquistas do convidado e devolve só as NOVAS (para mostrar na tela).
function unlockGuestAchievements(ids) {
  const have = loadGuestAchievements();
  const set = new Set(have);
  const news = [];
  for (const id of ids) {
    if (ACHIEVEMENT_NAMES[id] && !set.has(id)) {
      set.add(id);
      have.push(id);
      news.push({ id, name: ACHIEVEMENT_NAMES[id] });
    }
  }
  if (news.length) saveGuestAchievements(have);
  return news;
}
function allGuestAchievements() {
  const have = new Set(loadGuestAchievements());
  return Object.entries(ACHIEVEMENT_NAMES).map(([id, name]) => ({ id, name, unlocked: have.has(id) }));
}
function checkGuestMatchAchievements(payload, ctx) {
  const ids = ["primeira-partida"];
  if (payload.ppm >= 30) ids.push("ppm-30");
  if (payload.ppm >= 50) ids.push("ppm-50");
  if (payload.accuracy >= 100 && (payload.correct || 0) > 0) ids.push("sem-erro");
  if ((ctx.streakDays || 0) >= 7) ids.push("semana-completa");
  if (typeof ctx.hour === "number" && ctx.hour < 7) ids.push("madrugador");
  if ((ctx.matches || 0) >= 10) ids.push("aquecendo");
  if ((ctx.matches || 0) >= 25) ids.push("veterano");
  if (payload.mode === "diario") ids.push("desafio-cumprido");
  const kills = payload.rpg ? (payload.rpg.monstersDefeated || 0) : 0;
  if (kills >= 1) ids.push("heroi-aventura");
  if (payload.rpg && payload.rpg.won) ids.push("cacador-monstros");
  return unlockGuestAchievements(ids);
}
function checkGuestRpgAchievements({ isBoss, flawless, loot }) {
  const ids = [];
  if (isBoss) ids.push("boss_slayer");
  if (isBoss && flawless) ids.push("flawless_world");
  if (loot && loot.rarity === "Épico") ids.push("epic_loot");
  return unlockGuestAchievements(ids);
}
function checkGuestWaveAchievements(bestWave) {
  return bestWave >= 10 ? unlockGuestAchievements(["wave_10"]) : [];
}
// Nomes exibidos (ex.: nome de exibição do ranking) nunca vão crus para o HTML.
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function loadGuestBestWave() {
  return Math.max(0, Math.round(Number(localStorage.getItem("md_guest_best_wave") || 0)));
}
function saveGuestBestWave(n) {
  localStorage.setItem("md_guest_best_wave", String(Math.max(loadGuestBestWave(), Math.round(n || 0))));
}
function getBestWave() {
  if (state.user) return state.bestWave || 0;
  return loadGuestBestWave();
}

// ---------- batalhas de RPG/ondas no progresso (convidado) ----------
// Cada monstro/onda derrotado conta na hora — mesmo que a aventura seja
// abandonada depois — e as teclas com erro dessa batalha entram no perfil
// de erros. Os contadores ficam separados (RPG × ondas) para o Progresso
// somar e a Início mostrar cada um.
function loadGuestRpgBattles() {
  return Math.max(0, Math.round(Number(localStorage.getItem("md_guest_rpg_battles") || 0)));
}
function loadGuestWaveBattles() {
  return Math.max(0, Math.round(Number(localStorage.getItem("md_guest_wave_battles") || 0)));
}
function loadGuestBattles() {
  return loadGuestRpgBattles() + loadGuestWaveBattles();
}
// M3 — "Partidas" do convidado: sessões concluídas, com a mesma definição
// do servidor — partidas clássicas (resultados, sem rpg/ondas) + cada
// batalha de RPG e cada onda vencida. Uma corrida abandonada com vitórias
// conta as vitórias; o fim da corrida não soma de novo (o resultado
// rpg/ondas não entra aqui).
function guestMatchesCount() {
  const guest = JSON.parse(localStorage.getItem("md_guest_results") || "[]");
  const classic = guest.filter((r) => r.mode !== "rpg" && r.mode !== "ondas").length;
  return classic + loadGuestBattles();
}
function addGuestBattle(kind) {
  const key = kind === "ondas" ? "md_guest_wave_battles" : "md_guest_rpg_battles";
  const load = kind === "ondas" ? loadGuestWaveBattles : loadGuestRpgBattles;
  localStorage.setItem(key, String(load() + 1));
}
function mergeGuestErrorKeys(delta) {
  if (!delta || !Object.keys(delta).length) return;
  const keys = JSON.parse(localStorage.getItem("md_guest_keys") || "{}");
  for (const [k, v] of Object.entries(delta)) keys[k] = (keys[k] || 0) + v;
  localStorage.setItem("md_guest_keys", JSON.stringify(keys));
}
// Registra UMA batalha vencida no progresso do convidado (monstro do RPG
// ou onda): soma o contador e funde as teclas com erro da batalha.
function recordGuestBattle(kind, delta) {
  mergeGuestErrorKeys(delta);
  addGuestBattle(kind);
}

// ---------- teclas com erro ainda não registradas no progresso ----------
// game.errorKeys zera a cada monstro (startGame) e acumula nas ondas — por
// isso o marcador (game.mergedErrorKeys) diz o que já foi registrado, e só
// o resto (delta) segue para o progresso. Assim cada batalha conta uma só
// vez, mesmo que a aventura termine depois (endGame) ou seja abandonada.
function computeUnmergedErrorKeys() {
  const delta = {};
  for (const [k, v] of Object.entries(game.errorKeys)) {
    const m = game.mergedErrorKeys[k] || 0;
    if (v > m) delta[k] = v - m;
  }
  return delta;
}
function markErrorKeysMerged(delta) {
  for (const [k, v] of Object.entries(delta || {})) {
    game.mergedErrorKeys[k] = (game.mergedErrorKeys[k] || 0) + v;
  }
}
function takeUnmergedErrorKeys() {
  const delta = computeUnmergedErrorKeys();
  markErrorKeysMerged(delta);
  return delta;
}
// Teclas com erro de batalhas sem resultado (aventura abandonada, ondas no
// meio): já estão em md_guest_keys, mas não em nenhum resultado — o claim
// as envia à parte para não se perderem nem contarem duas vezes.
function guestUnclaimedErrorKeys() {
  const keys = JSON.parse(localStorage.getItem("md_guest_keys") || "{}");
  const guest = JSON.parse(localStorage.getItem("md_guest_results") || "[]");
  const inResults = {};
  for (const r of guest) for (const [k, v] of Object.entries(r.errorKeys || {})) inResults[k] = (inResults[k] || 0) + v;
  const rem = {};
  for (const [k, v] of Object.entries(keys)) {
    const d = Math.round(v) - (inResults[k] || 0);
    if (d > 0) rem[k] = d;
  }
  return rem;
}

// ---------- estrelas: os mesmos critérios do servidor (starsFor) ----------
// 3★: precisão ≥ 95% e PPM ≥ 50 · 2★: precisão ≥ 85% e PPM ≥ 30 · 1★: abaixo.
// Na derrota da Aventura RPG não há estrelas (0), mesmo com boa precisão.
function starCriteriaText() {
  return "3★: ≥ 95% e ≥ 50 PPM · 2★: ≥ 85% e ≥ 30 PPM · 1★: abaixo disso";
}
function starsExplanation(stars, acc, ppm, won) {
  if (won === false) return "Derrota: nenhuma estrela — vença os 4 monstros do mundo para ganhar estrelas.";
  if (stars >= 3) return "3 estrelas — acima dos mínimos!";
  if (stars === 2) {
    const falta = [];
    // O que falta é a DIFERENÇA (mínimo − valor atual), não o valor atual:
    // com 16 PPM, faltam 34 PPM para os 50 — não "16 PPM".
    if (acc < 95) falta.push(`${95 - acc} p.p. de precisão (precisa de ≥ 95%)`);
    if (ppm < 50) falta.push(`${50 - ppm} PPM (precisa de ≥ 50)`);
    return `2 estrelas — para 3★ faltam: ${falta.join(" e ")}.`;
  }
  const falta = [];
  if (acc < 85) falta.push(`${85 - acc} p.p. de precisão (precisa de ≥ 85%)`);
  if (ppm < 30) falta.push(`${30 - ppm} PPM (precisa de ≥ 30)`);
  return `1 estrela — para 2★ faltam: ${falta.join(" e ")}.`;
}
// Critério das estrelas numa ÚNICA linha curta: o critério + o que
// faltou (ou o parabéns), sem o parágrafo explicativo de antes.
function renderStarCriteria(el, stars, acc, ppm, won) {
  if (!el) return;
  el.innerHTML = `<p class="small muted" style="margin-top:10px">⭐ ${starCriteriaText()} — ${starsExplanation(stars, acc, ppm, won)}</p>`;
}
function newAdventureId() {
  try { if (window.crypto && crypto.randomUUID) return crypto.randomUUID(); } catch { /* fallback abaixo */ }
  return "adv-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
}

// ---------- estado ----------
const state = {
  user: null, // { username }
  progress: null,
  meLoaded: false, // /api/me já respondeu (logado ou não) — antes disso a Início não sabe de onde vêm os dados
  settings: loadLocalSettings(),
  hero: null,
  heroItems: null, // itens de loot (servidor ou convidado)
  heroBonuses: null, // bônus dos equipados { weaponDamage, armorReductionPct, maxLifeBonus }
  daily: null,
  rpgWorlds: loadGuestWorlds(), // { caverna: { unlocked, completed, progress }, ... }
  rpgDestiny: null, // { path, heroicBattles, totalBattles, potionsUsed, accuracy }
  rpgFinalBoss: null, // { id, name, hp, gold, xp, ending }
  bestWave: loadGuestBestWave(),
  mapWorld: "caverna", // mundo selecionado no mapa
  mapSelectedMonster: null, // monstro tocado no mapa: só ele mostra os detalhes (vida, contra-ataque, recompensa)
  rpgRun: null, // jornada em andamento num mundo: { worldId, monsterIdx, adventureId, heroHp, defeated, ... }
};

function loadLocalSettings() {
  try {
    return Object.assign(
      { theme: "noite-laranja", sound: "classico", volume: "normal", vibration: true, fontSize: "medio", soundOn: true, hardcore: false, hardcoreStreak: 0, difficulty: "medio", focusMode: true },
      JSON.parse(localStorage.getItem("md_settings") || "{}"),
    );
  } catch { return { theme: "noite-laranja", sound: "classico", volume: "normal", vibration: true, fontSize: "medio", soundOn: true, hardcore: false, hardcoreStreak: 0, difficulty: "medio", focusMode: true }; }
}

function saveLocalSettings() {
  localStorage.setItem("md_settings", JSON.stringify(state.settings));
}
// Data LOCAL do jogador ("YYYY-MM-DD"): toISOString() é UTC, então às
// 23h54 em São Paulo ele já devolvia o dia seguinte — o gráfico, o
// diário e a sequência usavam a data errada.
function todayStr() {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}
function loadGuestHero() {
  const base = { gold: 0, heroXp: 0, heroLevel: 1, potions: 0, bigPotions: 0, weaponLevel: 0, armorLevel: 0 };
  try { return Object.assign(base, JSON.parse(localStorage.getItem("md_guest_hero") || "null") || {}); }
  catch { return base; }
}
function saveGuestHero(h) { localStorage.setItem("md_guest_hero", JSON.stringify(h)); }
function isDailyDone() {
  if (state.user) return !!(state.daily && state.daily.played);
  return localStorage.getItem("md_daily_done") === todayStr();
}
// Toast (item 11)
let toastTimer = null;
function showToast(msg) {
  const t = $("#toast");
  if (!t) return;
  t.textContent = msg;
  t.style.display = "block";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.style.display = "none"; }, 3000);
}
function updateHomeGuestNote() {
  const note = $("#home-guest-note");
  if (!note) return;
  note.textContent = state.user
    ? `Logado como ${state.user.displayName || state.user.username} — progresso salvo na conta.`
    : "Seu progresso fica salvo neste aparelho.";
}

function applySettings() {
  const s = state.settings;
  document.documentElement.dataset.theme = s.theme;
  document.body.className = "font-" + (s.fontSize || "medio");
  $("#btn-toggle-sound").textContent = s.soundOn ? "🔊 Som: ligado" : "🔇 Som: desligado";
  $("#btn-toggle-vib").textContent = s.vibration ? "📳 Vibração: ligada" : "📳 Vibração: desligada";
  const fb = $("#btn-toggle-focus");
  if (fb) fb.textContent = s.focusMode !== false ? "🎯 Modo foco: ligado" : "🎯 Modo foco: desligado";
  updateFocusChip();
  const hs = $("#hardcore-status");
  if (hs) hs.textContent = s.hardcore ? `Ativo — sequência perfeita: ${s.hardcoreStreak}/3` : "Desativado";
  const hb = $("#btn-hardcore");
  if (hb) hb.textContent = s.hardcore ? "Desativar modo Hardcore" : "Ativar modo Hardcore";
}

async function persistSettings() {
  saveLocalSettings();
  applySettings();
  if (state.user) {
    try { await api("/api/settings", "POST", state.settings); } catch { /* offline: fica local */ }
  }
}

// ---------- API ----------
async function api(path, method = "GET", body) {
  // GETs de diário/progresso levam o dia LOCAL do jogador (?today=): o
  // servidor está em UTC e não sabe o fuso do aparelho — sem isso, a
  // meta do dia, o "já jogou hoje" e a sequência viram no horário errado.
  if (method === "GET" && (path === "/api/daily" || path === "/api/progress")) {
    path += "?today=" + encodeURIComponent(todayStr());
  }
  const res = await fetch(path, {
    method,
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const err = new Error(data.error || `Erro ${res.status}`); err.status = res.status; throw err; }
  return data;
}

// ---------- som (WebAudio, com compressor e ganho alto) ----------
let audioCtx = null;
function ensureAudio() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const comp = audioCtx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 8;
    comp.connect(audioCtx.destination);
    audioCtx._comp = comp;
  }
  if (audioCtx.state === "suspended") void audioCtx.resume();
  return audioCtx;
}
function volumeGain() {
  return { baixo: 0.9, normal: 1.8, alto: 3.6 }[state.settings.volume || "normal"] || 1.8;
}
function playKeySound(ok = true) {
  if (!state.settings.soundOn) return;
  try {
    const ctx = ensureAudio();
    const g = ctx.createGain();
    g.gain.value = volumeGain() * (ok ? 1 : 0.7);
    g.connect(ctx._comp);
    const t = ctx.currentTime;
    const kind = state.settings.sound || "classico";
    const osc = ctx.createOscillator();
    if (kind === "classico") { osc.type = "square"; osc.frequency.value = ok ? 880 : 220; g.gain.setValueAtTime(volumeGain(), t); g.gain.exponentialRampToValueAtTime(0.01, t + 0.06); osc.connect(g); osc.start(t); osc.stop(t + 0.07); }
    else if (kind === "mecanico") { osc.type = "sawtooth"; osc.frequency.value = ok ? 320 : 140; g.gain.exponentialRampToValueAtTime(0.01, t + 0.05); osc.connect(g); osc.start(t); osc.stop(t + 0.06); }
    else if (kind === "suave") { osc.type = "sine"; osc.frequency.value = ok ? 660 : 330; g.gain.exponentialRampToValueAtTime(0.01, t + 0.12); osc.connect(g); osc.start(t); osc.stop(t + 0.13); }
    else if (kind === "bolhas") { osc.type = "sine"; osc.frequency.setValueAtTime(ok ? 500 : 300, t); osc.frequency.exponentialRampToValueAtTime(ok ? 950 : 180, t + 0.09); g.gain.exponentialRampToValueAtTime(0.01, t + 0.1); osc.connect(g); osc.start(t); osc.stop(t + 0.11); }
    else { osc.type = "square"; osc.frequency.value = ok ? 1200 : 400; g.gain.exponentialRampToValueAtTime(0.01, t + 0.05); osc.connect(g); osc.start(t); osc.stop(t + 0.05);
      const o2 = ctx.createOscillator(); o2.type = "square"; o2.frequency.value = ok ? 1600 : 300; const g2 = ctx.createGain(); g2.gain.value = volumeGain() * 0.6; g2.connect(ctx._comp); o2.connect(g2); o2.start(t + 0.05); o2.stop(t + 0.1); }
  } catch { /* áudio indisponível */ }
}
function playBattleSound(kind) {
  if (!state.settings.soundOn) return;
  try {
    const ctx = ensureAudio();
    const t0 = ctx.currentTime;
    const tone = (freq, dur, type = "square", vol = 1, when = 0) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type; o.frequency.value = freq;
      g.gain.setValueAtTime(volumeGain() * vol, t0 + when);
      g.gain.exponentialRampToValueAtTime(0.01, t0 + when + dur);
      o.connect(g); g.connect(ctx._comp);
      o.start(t0 + when); o.stop(t0 + when + dur + 0.02);
    };
    if (kind === "attack") tone(220, 0.12, "square", 0.9);
    else if (kind === "crit") { tone(440, 0.1, "square", 1); tone(880, 0.16, "square", 0.9, 0.06); }
    else if (kind === "hurt") tone(110, 0.25, "sawtooth", 1);
    else if (kind === "victory") [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.16, "triangle", 0.9, i * 0.09));
    else if (kind === "levelup") [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.2, "triangle", 1, i * 0.08));
    else if (kind === "defeat") [400, 300, 200, 120].forEach((f, i) => tone(f, 0.22, "sawtooth", 0.9, i * 0.12));
  } catch { /* áudio indisponível */ }
}
function vibrate(ms = 15) {
  if (state.settings.vibration && navigator.vibrate) navigator.vibrate(ms);
}

// ---------- navegação ----------
let rankingId = null;
function showView(id) {
  $$(".view").forEach((v) => v.classList.toggle("active", v.id === "view-" + id));
  $$("#main-nav button[data-view], #tabbar button[data-view]").forEach((b) => b.classList.toggle("active", b.dataset.view === id));
  window.scrollTo(0, 0);
  if (rankingId) { clearInterval(rankingId); rankingId = null; }
  if (id === "progress") renderProgress();
  // Ao abrir o ranking, avisa presença na hora: sem isso, quem voltou à
  // aba depois de mais de 3 min parado aparecia off-line (ponto cinza) até
  // o próximo batimento de 60 s, mesmo estando on-line agora.
  if (id === "ranking") { if (state.user) heartbeat(); renderRanking(); rankingId = setInterval(renderRanking, 15000); }
  if (id === "settings") renderSettings();
  if (id === "home") renderHome();
  if (id === "account") renderAccountArea();
  if (id === "rpg-map") renderRpgMap();
}
$$("[data-view]").forEach((b) => b.addEventListener("click", () => { $("#more-sheet").classList.remove("show"); showView(b.dataset.view); }));
$("#tab-more").addEventListener("click", () => $("#more-sheet").classList.add("show"));
$("#more-close").addEventListener("click", () => $("#more-sheet").classList.remove("show"));
$("#more-sheet").addEventListener("click", (e) => { if (e.target === $("#more-sheet")) $("#more-sheet").classList.remove("show"); });

// ---------- início ----------
// Menu dinâmico da Início: um modo em destaque (Partida Rápida, o
// recomendado para começar) num cartão-herói grande no topo, e os demais
// modos agrupados por categoria (Rápido, Treino, Aventura) em trilhos com
// rolagem por encaixe no celular e grade rica no desktop. Modos com
// hiddenFromHome (Ondas Infinitas) não aparecem aqui: as ondas vivem só
// no mapa da Aventura RPG. Os rótulos continuam "Modo 1"–"Modo 8" (o
// número é a posição do modo entre os visíveis) e o comportamento de
// início de cada modo não muda: o botão inicia o modo, e tocar no cartão
// (fora do botão) faz o mesmo.
const FEATURED_MODE_ID = "rapida";
const MODE_GROUPS = [
  { id: "rapido", icon: "⚡", title: "Rápido", sub: "Partidas curtas para aquecer e acelerar" },
  { id: "treino", icon: "🎯", title: "Treino", sub: "Pratique com calma e melhore sua precisão" },
  { id: "aventura", icon: "🗺️", title: "Aventura", sub: "Desafios diários e batalhas da jornada" },
];
function startMode(m) {
  if (m.id === "diario" && isDailyDone()) return;
  if (m.id === "rpg") showView("rpg-map"); else startGame(m.id);
}
function modeTileHtml(m, n) {
  return `<div class="mode-top"><span class="mode-icon" aria-hidden="true">${m.icon}</span><span class="mode-level">Modo ${n}</span><span class="diff ${m.diff === "Difícil" ? "dificil" : ""}">${m.diff}</span></div><h3>${m.name}</h3><p class="mode-goal">${m.goal || m.desc}</p><div class="chips"><span class="chip">${m.info}</span><span class="chip chip-stars" aria-label="Dificuldade ${m.stars} de 3">${"★".repeat(m.stars)}${"☆".repeat(3 - m.stars)}</span></div>`;
}
function renderModeGrid() {
  const grid = $("#mode-grid");
  grid.innerHTML = "";
  // Dificuldade das frases (controle segmentado compacto no topo do menu
  // de modos): muda o banco sorteado em todos os modos de frase e fica
  // salva nas configurações — o mesmo controle existe em Configurações.
  const diffBar = document.createElement("div");
  diffBar.className = "difficulty-bar";
  diffBar.innerHTML = `<span class="difficulty-label">🎚️ Dificuldade</span><div class="seg" role="group" aria-label="Dificuldade das frases"></div>`;
  const diffRow = diffBar.querySelector(".seg");
  for (const d of DIFFICULTIES) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "seg-btn" + (state.settings.difficulty === d.id ? " active" : "");
    b.textContent = d.name;
    b.setAttribute("aria-pressed", String(state.settings.difficulty === d.id));
    b.addEventListener("click", () => { setDifficulty(d.id); renderModeGrid(); });
    diffRow.appendChild(b);
  }
  grid.appendChild(diffBar);
  const visible = MODES.filter((m) => !m.hiddenFromHome);
  const numOf = (m) => visible.indexOf(m) + 1;
  // Cartão-herói do modo recomendado: grande e diferente dos demais.
  const featured = visible.find((m) => m.id === FEATURED_MODE_ID);
  if (featured) {
    const hero = document.createElement("div");
    hero.className = "card mode-hero";
    hero.style.setProperty("--d", "0ms");
    hero.innerHTML = `<span class="mode-hero-eyebrow">✨ Recomendado para começar</span><div class="mode-hero-body"><span class="mode-hero-icon" aria-hidden="true">${featured.icon}</span><div class="mode-hero-text"><span class="mode-level">Modo ${numOf(featured)}</span><h3>${featured.name}</h3><p class="mode-goal">${featured.goal || featured.desc}</p><div class="chips"><span class="chip">${featured.info}</span><span class="chip chip-stars" aria-label="Dificuldade ${featured.stars} de 3">${"★".repeat(featured.stars)}${"☆".repeat(3 - featured.stars)}</span></div></div></div>`;
    const btn = document.createElement("button");
    btn.className = "btn";
    btn.textContent = "▶ Jogar agora";
    btn.addEventListener("click", () => startMode(featured));
    hero.appendChild(btn);
    hero.addEventListener("click", (e) => { if (!e.target.closest("button")) startMode(featured); });
    grid.appendChild(hero);
  }
  // Grupos por categoria, cada um com seu trilho de cartões. O modo em
  // destaque não se repete no trilho: são 8 cartões ao todo (1 herói + 7).
  let delay = 80;
  for (const g of MODE_GROUPS) {
    const modes = visible.filter((m) => m.group === g.id && m.id !== FEATURED_MODE_ID);
    if (!modes.length) continue;
    const section = document.createElement("section");
    section.className = "mode-group";
    section.innerHTML = `<div class="mode-group-head"><span class="mode-group-icon" aria-hidden="true">${g.icon}</span><h3>${g.title}</h3><span class="rail-hint" aria-hidden="true">deslize →</span></div>`;
    const rail = document.createElement("div");
    rail.className = "mode-rail";
    for (const m of modes) {
      const div = document.createElement("div");
      div.className = "card mode-card mode-tile";
      div.style.setProperty("--d", delay + "ms");
      delay += 70;
      div.innerHTML = modeTileHtml(m, numOf(m));
      const btn = document.createElement("button");
      btn.className = "btn small";
      btn.textContent = "▶ Jogar";
      if (m.id === "diario" && isDailyDone()) { btn.disabled = true; btn.textContent = "Concluído hoje"; }
      btn.addEventListener("click", () => startMode(m));
      div.appendChild(btn);
      div.addEventListener("click", (e) => { if (!e.target.closest("button")) startMode(m); });
      rail.appendChild(div);
    }
    section.appendChild(rail);
    grid.appendChild(section);
  }
}

function computeGuestRecords() {
  const guest = JSON.parse(localStorage.getItem("md_guest_results") || "[]");
  const rec = {};
  for (const r of guest) if (r.mode) rec[r.mode] = Math.max(rec[r.mode] || 0, r.ppm);
  return rec;
}
function recordRowsHtml(records) {
  const modeNames = Object.fromEntries(MODES.map((m) => [m.id, m.name]));
  const entries = Object.entries(records || {});
  if (!entries.length) return "<p class='muted'>Nenhum recorde ainda — jogue uma partida!</p>";
  const sorted = entries.slice().sort((a, b) => b[1] - a[1]);
  const best = sorted[0];
  const rows = sorted.map(([m, v]) => `<div class="row" style="justify-content:space-between; padding:6px 0; border-bottom:1px solid var(--border)"><span>${m === best[0] ? "🥇 " : ""}${modeNames[m] || m}</span><b>${v} PPM</b></div>`).join("");
  return rows + `<p class="small" style="margin-top:8px">Recorde geral: <b>${best[1]} PPM</b> — ${modeNames[best[0]] || best[0]}</p>`;
}
// Faixa-resumo da Início: um item por fato — melhor PPM — nada de
// lista de recordes por modo (isso vive no Progresso). A melhor onda NÃO
// aparece aqui: as ondas vivem dentro da Aventura RPG, e a melhor onda
// fica no Progresso e no mapa da Aventura.
function renderHomeRecords() {
  const el = $("#summary-records");
  if (!el) return;
  // Conta ainda sem resposta (ou progresso a caminho): "Sem recordes
  // ainda" seria um zero mentiroso — mostra que está carregando; o
  // renderHome repinta quando os dados chegarem.
  if (!state.meLoaded || (state.user && !state.progress)) {
    el.textContent = "🏆 Carregando recordes…";
    return;
  }
  const records = state.user ? ((state.progress && state.progress.records) || {}) : computeGuestRecords();
  const entries = Object.entries(records || {});
  if (entries.length) {
    const best = entries.slice().sort((a, b) => b[1] - a[1])[0];
    const modeNames = Object.fromEntries(MODES.map((m) => [m.id, m.name]));
    el.textContent = `🏆 ${best[1]} PPM — ${modeNames[best[0]] || best[0]}`;
  } else {
    el.textContent = "🏆 Sem recordes ainda";
  }
}

function dailyText() {
  return window.DAILY[new Date().getDate() - 1];
}

async function renderHome() {
  renderModeGrid();
  $("#daily-preview").textContent = "“" + dailyText() + "”";
  // Data do desafio no título: "Desafio de 5 de dezembro".
  const dt = $("#daily-title");
  if (dt) dt.textContent = "Desafio de " + new Date().toLocaleDateString("pt-BR", { day: "numeric", month: "long" });
  // Pinta primeiro com o que já existe (dados locais ou em cache): antes,
  // recordes, meta e sequência só apareciam DEPOIS do /api/daily e do
  // /api/progress — enquanto a rede não respondia, a Início mostrava os
  // zeros do HTML estático. O fresco vem logo abaixo e repinta.
  updateHomeGuestNote();
  renderHomeRecords();
  renderHomeDaily();
  renderHomeShop();
  if (state.user) {
    try {
      state.daily = await api("/api/daily");
      $("#btn-daily").disabled = state.daily.played;
    } catch { state.daily = null; }
  } else {
    $("#btn-daily").disabled = localStorage.getItem("md_daily_done") === todayStr();
  }
  renderModeGrid(); // re-render: daily state may have changed (disables diario card)
  if (state.user) {
    // Progresso fresco na Início: uma aventura ou corrida abandonada no
    // meio já contou as batalhas no servidor, e os recordes mostram isso.
    try { state.progress = await api("/api/progress"); } catch { /* mantém o cache */ }
    renderHomeRecords();
    renderHomeDaily();
  }
}

// Sequência diária, prêmio progressivo do Desafio Diário e meta do dia na Início.
// O prêmio de hoje usa a sequência que o jogador terá ao completar o desafio
// hoje; o de amanhã, a sequência de amanhã mantendo o ritmo.
function renderHomeDaily() {
  // Conta ainda sem resposta (ou progresso a caminho): "Meta 0/3" e
  // "Comece hoje" seriam zeros mentirosos — mostra que está carregando;
  // o renderHome repinta quando os dados chegarem.
  if (!state.meLoaded || (state.user && !state.progress)) {
    const status = $("#daily-status");
    if (status) status.textContent = "Carregando…";
    const homeStreak = $("#summary-streak");
    if (homeStreak) homeStreak.innerHTML = `<span class="streak-flame" aria-hidden="true">🔥</span> Carregando…`;
    const goalBar = $("#daily-goal-bar");
    if (goalBar) goalBar.style.transform = "scaleX(0)";
    const goalLine = $("#summary-goal");
    if (goalLine) goalLine.textContent = "🎯 Carregando…";
    return;
  }
  const streak = currentStreakDays();
  const played = isDailyDone();
  const status = $("#daily-status");
  const todayReward = dailyRewardFor(streakAfterToday(), 2);
  if (status) {
    if (played) {
      const best = state.user && state.daily && state.daily.best;
      status.textContent = best
        ? `Concluído hoje — melhor: ${best.ppm} PPM, ${best.xp} XP da conta. Volte amanhã!`
        : "Concluído hoje como convidado. Volte amanhã!";
    } else {
      status.textContent = `Prêmio de hoje (2★ ou mais): ${todayReward.xp} XP da conta${todayReward.gold ? ` + ${todayReward.gold} 🪙 de ouro do herói` : ""}.`;
    }
  }
  const homeStreak = $("#summary-streak");
  if (homeStreak) {
    // A chama é um span próprio para pulsar (só transform + opacidade).
    homeStreak.innerHTML = streak > 0
      ? `<span class="streak-flame" aria-hidden="true">🔥</span> ${streak} ${streak === 1 ? "dia seguido" : "dias seguidos"}`
      : `<span class="streak-flame" aria-hidden="true">🔥</span> Comece hoje`;
  }
  const goalCount = matchesTodayCount();
  const goalBar = $("#daily-goal-bar");
  if (goalBar) goalBar.style.transform = `scaleX(${Math.min(1, goalCount / DAILY_GOAL_TARGET)})`;
  const goalLine = $("#summary-goal");
  if (goalLine) {
    // A meta mostra o contador (x/3) e o que falta fazer — "Meta cumprida"
    // sozinha, sem o contador, não dizia quantas partidas valem a meta.
    goalLine.textContent = goalCount >= DAILY_GOAL_TARGET
      ? `🎉 Meta cumprida · ${goalCount}/${DAILY_GOAL_TARGET}`
      : `🎯 Meta ${goalCount}/${DAILY_GOAL_TARGET} · jogue 3 partidas`;
  }
}
$("#btn-daily").addEventListener("click", () => startGame("diario"));
$("#btn-start-now").addEventListener("click", () => startGame("rapida"));
$("#btn-rpg-again").addEventListener("click", () => showView("rpg-map"));
$("#btn-map-home").addEventListener("click", () => showView("home"));
$("#btn-waves-start-top").addEventListener("click", () => startGame("ondas"));
$("#btn-rpg-ranking").addEventListener("click", () => showView("ranking"));
$("#btn-rpg-home").addEventListener("click", () => showView("home"));

// ---------- Mapa da Aventura RPG ----------
// O mapa mostra a jornada: três mundos, o caminho de nós de cada mundo
// (um nó por monstro/chefe), o herói avançando, nós concluídos, o atual
// destacado e os bloqueados trancados. Tocar num nó abre os detalhes dele;
// tocar de novo no nó atual (ou no botão "Lutar" do detalhe) começa a batalha.
async function ensureHeroItems() {
  if (!state.user) return;
  if (state.heroItems !== null) return;
  try {
    const res = await api("/api/hero/items");
    state.heroItems = res.items || [];
    if (res.bonuses) state.heroBonuses = res.bonuses;
  } catch { state.heroItems = []; }
}
// ---------- sem spoilers: o chefe final do castelo na tela ----------
// O chefe final do castelo tem duas variantes conforme o destino (o nome e
// a vida mudam), mas a tela NUNCA mostra isso: em todo lugar visível ele
// aparece só como "Chefe Final", sem nome de variante e sem vida — nem no
// cartão do mundo, nem nos nós do mapa, nem na arena, nem na tela de
// recompensa. O objeto real (nome, vida, recompensa, final) continua
// intacto no código e no que vai para o servidor.
function isFinalBossMonster(worldId, m) { return worldId === "castelo" && !!m && !!m.boss; }
// Nome neutro dos chefes na tela: o nome real (m.name) é o contrato com
// o servidor (/api/rpg/reward valida o nome enviado) e nunca muda — só a
// exibição usa o título neutro. Nenhum chefe revela quem é: todo chefe
// de mundo aparece só como "Chefe" e o chefe final só como "Chefe Final"
// — sem nome nem título que os distinga, antes (nem durante) a luta.
function displayMonsterName(worldId, m) {
  if (isFinalBossMonster(worldId, m)) return "Chefe Final";
  if (m && m.boss) return "Chefe";
  return m.name;
}
function worldCardEnemyHtml(worldId, e) {
  if (isFinalBossMonster(worldId, e)) return `<li class="boss-li"><span>👑 Chefe Final</span><span class="muted">o último guardião</span></li>`;
  return `<li class="${e.boss ? "boss-li" : ""}"><span>${e.boss ? "👑 " : ""}${displayMonsterName(worldId, e)}</span><span class="muted">${e.hp} de vida</span></li>`;
}
// Nome do monstro no nó do mapa — SÓ o nome. Vida, contra-ataque e
// recompensa não aparecem mais no caminho: só no detalhe expansível do
// nó tocado (ver renderRpgMap), para o mapa não despejar tudo de uma vez.
function mapNodeEnemyDisplay(worldId, e) {
  if (isFinalBossMonster(worldId, e)) return { name: "👑 Chefe Final" };
  return { name: (e.boss ? "👑 " : "") + displayMonsterName(worldId, e) };
}
function renderRpgMap() {
  // Sem cartão de destino: o jogador nunca vê "seu caminho", batalhas
  // heroicas, precisão média, poções usadas nem como o final é decidido.
  // O destino continua sendo calculado (getDestiny/finalBossEnemy) e a
  // ramificação continua funcionando — só nunca aparece na tela.
  // Mundo selecionado: o primeiro desbloqueado e não concluído (ou o último).
  const worlds = WORLD_ORDER.map((id) => ({ id, w: worldById(id), st: rpgWorldState(id) }));
  if (!worlds.find((x) => x.id === state.mapWorld && x.st.unlocked)) {
    const firstOpen = worlds.find((x) => x.st.unlocked && !x.st.completed) || worlds[worlds.length - 1];
    state.mapWorld = firstOpen.id;
    state.mapSelectedMonster = null;
  }
  const cards = $("#world-cards");
  if (cards) {
    cards.innerHTML = "";
    for (const { id, w, st } of worlds) {
      const div = document.createElement("div");
      div.className = "card world-card" + (st.completed ? " completed" : "") + (st.unlocked ? "" : " locked");
      div.style.setProperty("--world-color", w.colorDeep);
      const prev = WORLD_ORDER[WORLD_ORDER.indexOf(id) - 1];
      const prevName = prev ? worldById(prev).name : "";
      // Cartão limpo: ícone do tema, nome, selo, UMA linha curta e o
      // progresso. A lista de monstros com vida e a faixa de recompensa
      // saíram daqui — os monstros aparecem no caminho abaixo, e os
      // detalhes de cada um só no nó tocado.
      div.innerHTML = `
        <div class="row" style="justify-content:space-between"><h3 style="margin:0">${WORLD_ICONS[id] || "🗺️"} ${w.name}</h3><span class="badge">${st.completed ? "✓ Concluído" : st.unlocked ? "Desbloqueado" : "🔒 Bloqueado"}</span></div>
        <p class="world-story">${w.tagline || w.story}</p>
        <p class="small muted" style="margin:0 0 10px">${st.completed ? "✓ 4/4 monstros derrotados" : `${st.progress}/4 monstros derrotados`}</p>
        ${st.unlocked ? "" : `<p class="small muted">🔒 Conclua <b>${prevName}</b> para desbloquear este mundo.</p>`}
        <button class="btn small" style="width:100%; margin-top:8px" ${st.unlocked ? "" : "disabled"}>${state.mapWorld === id ? "📍 Mundo atual" : "Ver mapa"}</button>`;
      const btn = div.querySelector("button");
      btn.addEventListener("click", () => { state.mapWorld = id; state.mapSelectedMonster = null; renderRpgMap(); document.getElementById("map-world-title").scrollIntoView({ behavior: "smooth", block: "start" }); });
      cards.appendChild(div);
    }
  }
  const sel = worldById(state.mapWorld);
  const selSt = rpgWorldState(state.mapWorld);
  const title = $("#map-world-title");
  if (title) title.textContent = sel ? sel.name : "";
  const story = $("#map-world-story");
  if (story) story.textContent = selSt.completed ? `${selSt.progress} de 4 monstros derrotados — mundo concluído!` : `${selSt.progress} de 4 monstros derrotados. Toque num monstro para ver os detalhes.`;
  const path = $("#rpg-map-path");
  if (path) {
    path.innerHTML = "";
    const enemies = worldEnemies(state.mapWorld);
    enemies.forEach((e, i) => {
      const done = i < selSt.progress;
      const current = selSt.unlocked && i === selSt.progress && !selSt.completed;
      const locked = !selSt.unlocked || i > selSt.progress;
      const shown = mapNodeEnemyDisplay(state.mapWorld, e);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "map-node" + (done ? " done" : "") + (current ? " current" : "") + (locked ? " locked" : "");
      btn.disabled = locked;
      btn.setAttribute("aria-expanded", String(state.mapSelectedMonster === i));
      btn.innerHTML = `
        ${current ? `<span class="hero-token" title="Você está aqui" aria-label="Você está aqui">🧑 Você está aqui</span>` : ""}
        <span class="node-ico" aria-hidden="true">${done ? "💀" : e.emoji}</span>
        <span class="node-info"><span class="node-name">${shown.name}</span></span>
        <span class="node-tag">${done ? "✓ Derrotado" : current ? "⚔️ Lutar" : locked ? "🔒" : ""}</span>`;
      // Tocar no nó abre os detalhes dele (vida, contra-ataque,
      // recompensa); tocar DE NOVO no nó atual — ou no botão "Lutar" do
      // detalhe — começa a batalha. Nós bloqueados não abrem nada.
      btn.addEventListener("click", () => {
        if (current && state.mapSelectedMonster === i) { startGame("rpg", { worldId: state.mapWorld, monsterIdx: i }); return; }
        state.mapSelectedMonster = state.mapSelectedMonster === i ? null : i;
        renderRpgMap();
      });
      path.appendChild(btn);
    });
    // Detalhe expansível: só o nó tocado mostra vida, contra-ataque e
    // recompensa — os outros nós ficam só com o nome.
    const selIdx = state.mapSelectedMonster;
    if (typeof selIdx === "number" && selIdx >= 0 && selIdx < enemies.length) {
      const e = enemies[selIdx];
      const done = selIdx < selSt.progress;
      const current = selSt.unlocked && selIdx === selSt.progress && !selSt.completed;
      const rw = worldKillReward(state.mapWorld, selIdx + 1);
      const detail = document.createElement("div");
      detail.className = "card map-node-detail";
      detail.innerHTML = `
        <div class="row" style="justify-content:space-between; align-items:center"><b>${e.emoji} ${displayMonsterName(state.mapWorld, e)}</b><span class="badge">${done ? "✓ Derrotado" : current ? "Próximo" : "🔒 Bloqueado"}</span></div>
        <p class="small muted" style="margin:8px 0 0">Vida ${e.hp} · contra-ataque ${counterattackText(e.damage)}</p>
        <p class="small muted" style="margin:4px 0 0">Recompensa: +${rw.gold} 🪙 · +${rw.xp} XP do herói</p>
        ${current ? `<button class="btn small" id="map-detail-fight" style="margin-top:10px; width:100%">⚔️ Lutar</button>` : ""}`;
      path.appendChild(detail);
      const fightBtn = detail.querySelector("#map-detail-fight");
      if (fightBtn) fightBtn.addEventListener("click", () => startGame("rpg", { worldId: state.mapWorld, monsterIdx: selIdx }));
    }
    if (selSt.completed) {
      const done = document.createElement("p");
      done.className = "small muted";
      done.style.textAlign = "center";
      done.textContent = `✓ Mundo ${sel.name} concluído! Quer tentar de novo?`;
      path.appendChild(done);
      const replay = document.createElement("button");
      replay.type = "button";
      replay.className = "btn ghost";
      replay.style.width = "100%";
      replay.textContent = "↻ Rejogar este mundo";
      replay.addEventListener("click", async () => {
        const worldId = state.mapWorld;
        // Rejogar zera o mundo INTEIRO: o botão antigo só zerava
        // `progress`, mas deixava `completed = true` — e o mapa só mostra
        // um nó como atual quando `!completed`, então todos os monstros
        // continuavam desativados e o mundo seguia "✓ Concluído". Com
        // conta, a conclusão também precisa ser apagada no servidor
        // (tabela rpg_worlds), senão o próximo /api/progress a traria
        // de volta; sem conta, basta apagar no estado local do convidado.
        if (replay.disabled) return;
        replay.disabled = true;
        try {
          if (state.user) await api("/api/rpg/replay-world", "POST", { worldId });
        } catch (e) {
          replay.disabled = false;
          alert(e.message || "Não foi possível rejogar este mundo agora. Tente novamente.");
          return;
        }
        state.rpgRun = null;
        if (!state.rpgWorlds) state.rpgWorlds = loadGuestWorlds();
        if (!state.rpgWorlds[worldId]) state.rpgWorlds[worldId] = { unlocked: true, completed: false, progress: 0 };
        state.rpgWorlds[worldId].completed = false;
        state.rpgWorlds[worldId].progress = 0;
        if (state.progress && state.progress.rpgWorlds && state.progress.rpgWorlds[worldId]) {
          state.progress.rpgWorlds[worldId].completed = false;
        }
        if (!state.user) saveGuestWorlds(state.rpgWorlds);
        // Começa a primeira batalha do mundo (com a tela de Iniciar e a
        // contagem, como ao tocar no nó do monstro).
        startGame("rpg", { worldId, monsterIdx: 0 });
      });
      path.appendChild(replay);
    }
  }
  const wbt = $("#waves-best-top");
  const bw = getBestWave();
  if (wbt) wbt.textContent = bw > 0 ? `Melhor onda: ${bw} 🌊` : "Nenhuma onda registrada ainda.";
}

// ---------- usuário / conta ----------
let heartbeatId = null;
function doLogout() {
  return api("/api/logout", "POST").catch(() => {}).finally(() => {
    if (heartbeatId) { clearInterval(heartbeatId); heartbeatId = null; }
    state.user = null; state.progress = null; state.hero = null; state.daily = null;
    renderUserbox();
    renderAccountArea();
    updateHomeGuestNote();
    showView("home");
  });
}
async function refreshMe() {
  try {
    state.user = await api("/api/me");
  } catch { state.user = null; }
  const box = $("#userbox");
  if (state.user) {
    box.innerHTML = "";
    const span = document.createElement("span");
    span.textContent = "Olá, " + (state.user.displayName || state.user.username);
    const btn = document.createElement("button");
    btn.className = "btn ghost small";
    btn.textContent = "Sair";
    btn.addEventListener("click", () => doLogout());
    box.append(span, btn);
    try {
      const p = await api("/api/progress");
      state.progress = p;
      // RPG 2.0: mundos, destino, chefe final e melhor onda vêm do servidor;
      // o progresso DENTRO de um mundo (qual monstro é o atual) é local.
      if (p.rpgWorlds) {
        const local = loadGuestWorlds();
        state.rpgWorlds = {};
        for (const id of WORLD_ORDER) {
          state.rpgWorlds[id] = {
            unlocked: !!(p.rpgWorlds[id] && p.rpgWorlds[id].unlocked),
            completed: !!(p.rpgWorlds[id] && p.rpgWorlds[id].completed),
            progress: (local[id] && local[id].progress) || 0,
          };
          if (state.rpgWorlds[id].completed) state.rpgWorlds[id].progress = 4;
        }
      }
      if (p.rpgDestiny) state.rpgDestiny = p.rpgDestiny;
      if (p.rpgFinalBoss) state.rpgFinalBoss = p.rpgFinalBoss;
      if (typeof p.rpgBestWave === "number") state.bestWave = p.rpgBestWave;
      if (p.settings) Object.assign(state.settings, { theme: p.settings.theme, sound: p.settings.sound, volume: p.settings.volume, vibration: p.settings.vibration, fontSize: p.settings.fontSize, soundOn: p.settings.soundOn, hardcore: p.settings.hardcore, hardcoreStreak: p.settings.hardcoreStreak, ...(p.settings.focusMode === undefined ? {} : { focusMode: p.settings.focusMode }) });
      applySettings();
    } catch { /* segue sem progresso */ }
    heartbeat();
    if (heartbeatId) clearInterval(heartbeatId);
    heartbeatId = setInterval(heartbeat, 60000);
  } else {
    renderUserbox();
  }
  // A conta já respondeu (logado ou não): a Início já pode mostrar os
  // dados de verdade em vez do "Carregando…" da primeira pintura.
  state.meLoaded = true;
  renderAccountArea();
}
function renderUserbox() {
  const box = $("#userbox");
  box.innerHTML = "";
  const btn = document.createElement("button");
  btn.className = "btn small";
  btn.textContent = "Entrar / Criar conta";
  btn.addEventListener("click", () => openAuth("login"));
  box.appendChild(btn);
}
async function heartbeat() {
  if (!state.user) return;
  try { await api("/api/heartbeat", "POST"); } catch { /* ignora */ }
}

let authMode = "login";
function openAuth(mode) {
  authMode = mode;
  $("#auth-title").textContent = mode === "login" ? "Entrar" : "Criar conta";
  $("#auth-submit").textContent = mode === "login" ? "Entrar" : "Criar minha conta";
  $("#auth-switch").textContent = mode === "login" ? "Criar conta" : "Já tenho conta";
  $("#auth-error").textContent = "";
  $("#auth-display-wrap").style.display = mode === "register" ? "block" : "none";
  $("#auth-rules").style.display = mode === "register" ? "block" : "none";
  $("#auth-modal").classList.add("show");
  $("#auth-user").focus();
}
$("#auth-close").addEventListener("click", () => $("#auth-modal").classList.remove("show"));
$("#auth-switch").addEventListener("click", () => openAuth(authMode === "login" ? "register" : "login"));
$("#auth-submit").addEventListener("click", async () => {
  const username = $("#auth-user").value.trim();
  const password = $("#auth-pass").value;
  const err = $("#auth-error");
  err.textContent = "";
  if (authMode === "register") {
    // Regras mostradas antes do envio; valida localmente para não esperar o servidor.
    if (username.length < 3 || username.length > 20) { err.textContent = "O nome de usuário precisa ter de 3 a 20 caracteres."; return; }
    if (!/^[A-Za-z0-9_.-]+$/.test(username)) { err.textContent = "Use apenas letras, números, ponto, traço e sublinhado."; return; }
    if (password.length < 6) { err.textContent = "A senha precisa ter ao menos 6 caracteres."; return; }
  }
  try {
    if (authMode === "register") {
      const displayName = $("#auth-display").value.trim();
      await api("/api/register", "POST", displayName ? { username, password, displayName } : { username, password });
    }
    await api("/api/login", "POST", { username, password });
    // Reivindica o progresso de convidado (results + settings + daily + hero
    // + RPG 2.0: mundos concluídos, melhor onda, itens de loot e conduta).
    const guest = JSON.parse(localStorage.getItem("md_guest_results") || "[]");
    const dailyDone = localStorage.getItem("md_daily_done") === todayStr() ? todayStr() : null;
    let guestHero = null;
    try { guestHero = JSON.parse(localStorage.getItem("md_guest_hero") || "null"); } catch { guestHero = null; }
    const guestWorlds = loadGuestWorlds();
    const completedWorlds = WORLD_ORDER.filter((w) => guestWorlds[w] && guestWorlds[w].completed);
    const guestItems = loadGuestInventory().map((it) => Object.assign({}, it, { equipped: !!(getEquipped()[it.slot] && getEquipped()[it.slot].id === it.id) }));
    const guestConduct = loadConduct();
    const guestBestWave = loadGuestBestWave();
    // Batalhas sem resultado e teclas com erro delas (aventura abandonada,
    // ondas no meio): viajam à parte para não se perderem na conta.
    const guestRpgBattles = loadGuestRpgBattles();
    const guestWaveBattles = loadGuestWaveBattles();
    const guestRemainderKeys = guestUnclaimedErrorKeys();
    // Conquistas e sequência do convidado: viajam para a conta no claim.
    const guestAchievements = loadGuestAchievements();
    const guestStreak = loadGuestStreak();
    const hasGuestStreak = guestStreak.streakDays > 0 && !!guestStreak.lastPlayDate;
    if (guest.length || dailyDone || guestHero || completedWorlds.length || guestItems.length || guestConduct.totalBattles > 0 || guestBestWave > 0 || guestRpgBattles > 0 || guestWaveBattles > 0 || Object.keys(guestRemainderKeys).length || guestAchievements.length || hasGuestStreak) {
      // today: o dia LOCAL do jogador — o servidor data por ele o diário
      // e a sequência reivindicados (ele está em UTC e não sabe o fuso).
      const claimBody = { results: guest, settings: state.settings, today: todayStr() };
      if (dailyDone) claimBody.dailyDone = dailyDone;
      if (guestHero) claimBody.hero = guestHero;
      if (completedWorlds.length) claimBody.worlds = completedWorlds;
      if (guestBestWave > 0) claimBody.bestWave = guestBestWave;
      if (guestItems.length) claimBody.items = guestItems;
      if (guestConduct.totalBattles > 0 || guestConduct.potionsUsed > 0) claimBody.conduct = guestConduct;
      if (guestRpgBattles > 0) claimBody.rpgBattles = guestRpgBattles;
      if (guestWaveBattles > 0) claimBody.rpgWaveBattles = guestWaveBattles;
      if (Object.keys(guestRemainderKeys).length) claimBody.errorKeys = guestRemainderKeys;
      if (guestAchievements.length) claimBody.achievements = guestAchievements;
      if (hasGuestStreak) claimBody.streak = guestStreak;
      const r = await api("/api/claim", "POST", claimBody);
      localStorage.removeItem("md_guest_results");
      localStorage.removeItem("md_guest_hero");
      localStorage.removeItem("md_guest_inventory");
      localStorage.removeItem("md_guest_rpg_worlds");
      localStorage.removeItem("md_rpg_conduct");
      localStorage.removeItem("md_guest_best_wave");
      localStorage.removeItem("md_guest_account");
      localStorage.removeItem("md_guest_keys");
      localStorage.removeItem("md_guest_rpg_battles");
      localStorage.removeItem("md_guest_wave_battles");
      localStorage.removeItem("md_guest_achievements");
      localStorage.removeItem("md_guest_streak");
      err.textContent = "";
      if (r && r.claimed) alert(`Bem-vindo(a)! ${r.claimed} partida(s) de convidado foram transferidas para sua conta.`);
    }
    $("#auth-modal").classList.remove("show");
    await refreshMe();
    // Atualiza a tela de Conta na hora, sem esperar outra navegação — e
    // espera o resumo terminar de carregar, para a Conta nunca abrir com
    // o texto de convidado logo depois de entrar ou criar a conta.
    await renderAccountArea();
    renderHome();
    updateHomeGuestNote();
    showView("home");
  } catch (e) { err.textContent = e.message; }
});

async function renderAccountArea() {
  const el = $("#account-area");
  if (!el) return;
  const summaryEl = $("#account-summary");
  const pwCard = $("#account-password-card");
  const delCard = $("#account-delete-card");
  // Reseta o formulário de exclusão a cada render (o botão de confirmação volta ao estado inicial).
  deleteArmed = false;
  const delBtn = $("#btn-delete");
  if (delBtn) delBtn.textContent = "Excluir minha conta";
  const delWarn = $("#del-warn");
  if (delWarn) delWarn.textContent = "";
  const delErr = $("#del-error");
  if (delErr) delErr.textContent = "";
  const delPw = $("#del-password");
  if (delPw) delPw.value = "";
  const pwErr = $("#pw-error");
  if (pwErr) pwErr.textContent = "";
  const pwOk = $("#pw-ok");
  if (pwOk) pwOk.textContent = "";

  if (!state.user) {
    el.innerHTML = `<p>Olá! Você joga como <b>convidado</b> — seu progresso está salvo neste aparelho.</p><div class="row" style="margin-top:10px"><button class="btn small" id="btn-open-auth">Entrar / Criar conta</button></div>`;
    const b = $("#btn-open-auth");
    if (b) b.addEventListener("click", () => openAuth("login"));
    const guest = JSON.parse(localStorage.getItem("md_guest_results") || "[]");
    const best = guest.reduce((m, r) => Math.max(m, r.ppm), 0);
    const ga = loadGuestAccount();
    if (summaryEl) summaryEl.innerHTML = `<div class="stats">
      <div class="stat"><b>${ga.level}</b><span>Nível da conta</span></div>
      <div class="stat"><b>${ga.xp}</b><span>XP da conta</span></div>
      <div class="stat"><b>${best}</b><span>Melhor PPM</span></div>
      <div class="stat"><b>${guestMatchesCount()}</b><span>Partidas</span></div></div>`;
    if (pwCard) pwCard.hidden = true;
    if (delCard) delCard.hidden = true;
    return;
  }

  el.innerHTML = `<p>Olá, <b>${escapeHtml(state.user.displayName || state.user.username)}</b>!</p>
    <div class="row" style="margin-top:10px"><button class="btn ghost small" id="btn-edit-name">Editar nome</button><button class="btn ghost small" id="btn-account-logout">Sair</button></div>
    <div id="edit-name-area" hidden style="margin-top:12px">
      <label class="field" for="input-display-name">Seu nome de jogador</label>
      <input class="text" id="input-display-name" autocomplete="nickname" maxlength="30">
      <p class="small muted">É o nome que aparece no ranking.</p>
      <div class="error" id="edit-name-error"></div>
      <div class="row" style="margin-top:10px"><button class="btn small" id="btn-save-name">Salvar nome</button><button class="btn ghost small" id="btn-cancel-name">Cancelar</button></div>
    </div>`;
  const out = $("#btn-account-logout");
  if (out) out.addEventListener("click", () => doLogout());
  // Editar o nome: o mesmo campo do cadastro, agora sempre alcançável.
  const editBtn = $("#btn-edit-name");
  const editArea = $("#edit-name-area");
  const nameInput = $("#input-display-name");
  const nameErr = $("#edit-name-error");
  if (editBtn && editArea && nameInput) {
    editBtn.addEventListener("click", () => {
      nameInput.value = state.user.displayName || state.user.username;
      if (nameErr) nameErr.textContent = "";
      editArea.hidden = false;
      nameInput.focus();
    });
    const cancelBtn = $("#btn-cancel-name");
    if (cancelBtn) cancelBtn.addEventListener("click", () => { editArea.hidden = true; });
    const saveBtn = $("#btn-save-name");
    if (saveBtn) saveBtn.addEventListener("click", async () => {
      const name = nameInput.value.trim();
      if (!name) { if (nameErr) nameErr.textContent = "Informe o novo nome."; return; }
      if (nameErr) nameErr.textContent = "";
      try {
        const r = await api("/api/account/display-name", "POST", { displayName: name });
        state.user.displayName = r.displayName;
        editArea.hidden = true;
        showToast("Nome atualizado!");
        await refreshMe();
        renderHome();
      } catch (e) { if (nameErr) nameErr.textContent = e.message; }
    });
  }

  let p = state.progress;
  if (!p) { try { p = state.progress = await api("/api/progress"); } catch { p = null; } }
  if (summaryEl) {
    // Resumo curto: o detalhe completo (herói, ouro, partidas) fica no Progresso.
    summaryEl.innerHTML = p ? `<div class="stats">
      <div class="stat"><b>${p.level}</b><span>Nível da conta</span></div>
      <div class="stat"><b>${p.xp}</b><span>XP da conta</span></div>
      <div class="stat"><b>${p.bestPpm}</b><span>Melhor PPM</span></div>
      <div class="stat"><b>${p.streakDays} 🔥</b><span>${p.streakDays === 1 ? "Dia seguido" : "Dias seguidos"}</span></div></div>`
      : "<p class='muted'>Não foi possível carregar seu progresso agora.</p>";
  }
  if (pwCard) pwCard.hidden = false;
  if (delCard) delCard.hidden = false;
}

// ---------- trocar senha / excluir conta ----------
let deleteArmed = false;
$("#form-password").addEventListener("submit", async (e) => {
  e.preventDefault();
  const current = $("#pw-current").value;
  const next = $("#pw-new").value;
  const confirm = $("#pw-confirm").value;
  const err = $("#pw-error");
  const ok = $("#pw-ok");
  err.textContent = ""; ok.textContent = "";
  if (next.length < 6) { err.textContent = "A nova senha precisa ter ao menos 6 caracteres."; return; }
  if (next !== confirm) { err.textContent = "A confirmação não é igual à nova senha."; return; }
  try {
    await api("/api/account/password", "POST", { currentPassword: current, newPassword: next });
    ok.textContent = "Senha alterada com sucesso! Suas outras sessões foram encerradas.";
    e.target.reset();
  } catch (ex) { err.textContent = ex.message; }
});
$("#form-delete").addEventListener("submit", async (e) => {
  e.preventDefault();
  const pw = $("#del-password").value;
  const err = $("#del-error");
  const warn = $("#del-warn");
  err.textContent = "";
  if (!pw) { err.textContent = "Informe a sua senha para confirmar a exclusão."; return; }
  const btn = $("#btn-delete");
  if (!deleteArmed) {
    deleteArmed = true;
    btn.textContent = "Confirmar exclusão definitiva";
    warn.textContent = "Esta ação apaga sua conta e todo o progresso para sempre. Toque novamente para confirmar.";
    return;
  }
  try {
    await api("/api/account", "DELETE", { password: pw });
    deleteArmed = false;
    if (heartbeatId) { clearInterval(heartbeatId); heartbeatId = null; }
    state.user = null; state.progress = null; state.hero = null; state.daily = null;
    renderUserbox();
    renderAccountArea();
    updateHomeGuestNote();
    showToast("Conta excluída.");
    showView("home");
  } catch (ex) {
    err.textContent = ex.message;
    deleteArmed = false;
    btn.textContent = "Excluir minha conta";
    warn.textContent = "";
  }
});

// ---------- motor do jogo ----------
const game = {
  mode: "classico", running: false, paused: false,
  phrase: "", idx: 0, prevValue: "",
  correct: 0, errors: 0, errorKeys: {},
  mergedErrorKeys: {}, // teclas com erro já registradas no progresso (não contam de novo)
  startTime: 0, elapsed: 0,
  firstKeyAt: 0, lastKeyAt: 0, idleMs: 0, // PPM ativo: instantes da 1ª/última tecla e pausas longas somadas
  timerId: null, rafId: null,
  phrasesDone: 0, phraseHadError: false,
  inputLocked: false, // trava de entrada: true antes da contagem, no portão entre ondas e na recompensa — nenhuma tecla vale até a próxima batalha estar ativa
  phraseGen: 0, // geração da frase atual: composições da frase anterior não valem
  composeGen: -1, // geração da frase em que a composição atual começou
  rpg: null, falling: null, duration: 0,
  composing: false, // composição de acento em andamento (tecla morta)
  hasTyped: false, // já digitou algo nesta partida (some a dica "toque aqui")
  wrongHintShown: false, // dica "letra errada" já mostrada nesta partida (só na 1ª vez)
};

const input = $("#type-input");
const phraseEl = $("#phrase");
const warnEl = $("#warn");

// ---------- frase colada na arena (batalhas RPG/ondas) ----------
// Na batalha, a ordem na tela é ESTRITA: cartão do inimigo → frase (o
// campo de digitação) imediatamente abaixo → cartão do herói, habilidades
// e selos. Para isso a arena é DOIS painéis irmãos: #rpg-panel (só o
// inimigo) e #rpg-hero-panel (herói/habilidades), e a frase é movida para
// ser a irmã imediatamente seguinte do painel do inimigo — o painel do
// herói fica logo depois dela. A frase nunca entra DENTRO de um painel:
// a tela de recompensa reescreve #rpg-panel e a frase sumiria junto com
// ele. Nos outros modos a frase volta ao lugar original e os dois
// painéis ficam vazios.
function movePhraseBelowArena() {
  const panel = $("#rpg-panel");
  const heroPanel = $("#rpg-hero-panel");
  if (!panel || !phraseEl) return;
  if (phraseEl.previousElementSibling !== panel) panel.after(phraseEl);
  // O bloco do herói é o próximo irmão depois da frase — nunca entre o
  // inimigo e ela.
  if (heroPanel && heroPanel.previousElementSibling !== phraseEl) phraseEl.after(heroPanel);
}
function restorePhrasePosition() {
  // Lugar original: logo antes do bloco de pré-partida (#prematch), que
  // fica entre a frase e o campo invisível de captura (#type-input).
  const anchor = $("#prematch") || input;
  if (!anchor || !phraseEl) return;
  if (phraseEl.nextElementSibling !== anchor) anchor.before(phraseEl);
  // O bloco do herói volta para logo depois do painel do inimigo (o
  // lugar dele no HTML); em modos sem batalha os dois painéis ficam vazios.
  const panel = $("#rpg-panel");
  const heroPanel = $("#rpg-hero-panel");
  if (panel && heroPanel && heroPanel.previousElementSibling !== panel) panel.after(heroPanel);
}

// ---------- modo foco ao digitar ----------
// Enquanto o jogador digita, o resto da interface esmaece (opacidade baixa)
// e só a área de digitação — e, na batalha, o cartão do inimigo — ficam
// nítidos (ver o CSS de body.focus-typing). A classe sai sozinha ~1,5 s
// depois da última tecla e sempre que a partida pausa, termina, mostra a
// recompensa ou é abandonada. Com movimento reduzido não há esmaecimento.
let focusDimTimer = null;
// Chip "🎯 Foco" durante a partida: mostra que o Modo foco está ativo
// (o resto da tela esmaece enquanto o jogador digita). Some quando a
// partida não está rolando ou o modo está desligado.
function updateFocusChip() {
  const chip = $("#focus-chip");
  if (!chip) return;
  chip.hidden = !(state.settings.focusMode !== false && game.running && !game.paused);
}
function noteTypingActivity() {
  if (!game.running || game.paused) return;
  // Tecla aceita: a frase pode mudar de altura ao remarcar as letras
  // (a linha atual cresce alguns px) — mantém ela visível acima do
  // teclado durante toda a sessão de digitação, sem esperar o próximo
  // evento do teclado. É um microajuste coalescido por quadro, sem
  // efeito quando nada se moveu.
  scheduleTypingAdjust(false);
  if (state.settings.focusMode === false) return;
  document.body.classList.add("focus-typing");
  if (focusDimTimer) clearTimeout(focusDimTimer);
  focusDimTimer = setTimeout(clearFocusDim, 1500);
}
function clearFocusDim() {
  if (focusDimTimer) { clearTimeout(focusDimTimer); focusDimTimer = null; }
  document.body.classList.remove("focus-typing");
}

function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function shuffle(a) { const x = a.slice(); for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; }

function renderPhrase() {
  phraseEl.innerHTML = "";
  for (let i = 0; i < game.phrase.length; i++) {
    const s = document.createElement("span");
    s.className = "ch" + (i === game.idx ? " current" : "");
    s.textContent = game.phrase[i];
    s.dataset.i = String(i);
    phraseEl.appendChild(s);
  }
}
function markChar(i, ok) {
  const s = phraseEl.querySelector(`[data-i="${i}"]`);
  if (!s) return;
  if (ok) {
    // Acerto: sai a marca vermelha (a letra pode ter sido errada antes)
    // e o cursor avança para a próxima letra.
    s.classList.remove("current", "err", "space-err");
    s.classList.add("ok");
  } else {
    // C1: erro NÃO avança o cursor — a letra fica vermelha E continua
    // sendo a letra atual, para o jogador ver onde parou e digitar a
    // certa. (O CSS deixa a cor vermelha vencer sobre a da letra atual.)
    s.classList.add("err", "current");
    if (game.phrase[i] === " ") s.classList.add("space-err");
  }
  // Feedback da letra (só transform/opacidade): pulo sutil no acerto,
  // tremor curto no erro. Espaços não animam — um espaço sozinho dentro
  // de inline-block colapsaria e faria a frase tremer.
  if (game.phrase[i] !== " ") {
    s.classList.add(ok ? "pop-ok" : "pop-err");
    setTimeout(() => s.classList.remove("pop-ok", "pop-err"), 220);
  }
  if (ok) {
    const next = phraseEl.querySelector(`[data-i="${i + 1}"]`);
    if (next) next.classList.add("current");
  }
}
function showWarn(msg) {
  warnEl.textContent = msg;
  warnEl.classList.add("show");
  setTimeout(() => warnEl.classList.remove("show"), 3500);
}

// O relógio da partida: UM contador por partida, que só zera quando uma
// NOVA partida começa (resetTimer, chamado por startGame). Pausar
// (freezeTimer) congela o valor acumulado sem zerá-lo, e retomar
// (resumeTimer) só marca um novo início — nunca mexe no acumulado. Antes,
// startTimer() zerava game.elapsed a cada chamada: qualquer tecla digitada
// com o relógio parado (transição de onda, tela de recompensa) reiniciava
// o tempo da partida do zero. Agora startTimer() só retoma.
function startTimer() { resumeTimer(); }
function resetTimer() { game.startTime = Date.now(); game.elapsed = 0; }
function resumeTimer() {
  if (game.startTime) return; // já correndo: não mexe em nada
  game.startTime = Date.now();
}
function freezeTimer() {
  if (!game.startTime) return;
  game.elapsed += Date.now() - game.startTime;
  game.startTime = 0;
}
function nowElapsed() {
  if (!game.startTime) return game.elapsed;
  return game.elapsed + (Date.now() - game.startTime);
}

function updateHud() {
  const mode = MODES.find((m) => m.id === game.mode);
  let timeHtml = "";
  if (!game.running) {
    // Contagem regressiva 3-2-1 em andamento: o tempo ainda não começou
    // (o número grande da contagem é o que vale neste momento).
    timeHtml = `<span class="hud-item hud-time">⏱ <b>Preparar…</b></span>`;
  } else if (game.duration) {
    const left = Math.max(0, game.duration - Math.floor(nowElapsed() / 1000));
    timeHtml = `<span class="hud-item hud-time">⏱ <b>${left}s</b></span>`;
  } else {
    // Sem duração (Ondas Infinitas e demais): UM contador da partida
    // inteira, que nunca zera entre ondas nem nas pausas — o valor congela
    // na transição/recompensa e retoma do mesmo ponto. O formato é o mesmo
    // do resto do jogo (⏱ + segundos inteiros, ver m11): sem "Tempo total:"
    // e sem decimal — a precisão de décimos fica só na tela de resultado.
    timeHtml = `<span class="hud-item hud-time">⏱ <b>${Math.floor(nowElapsed() / 1000)}s</b></span>`;
  }
  const ppm = currentPpm();
  const waveHtml = game.mode === "ondas" && game.rpg ? `<span class="hud-item hud-wave">🌊 Onda <b>${game.rpg.wave}</b></span>` : "";
  const livesHtml = game.mode === "caindo" && game.falling ? `<span class="hud-item">❤️ Vidas: <b>${game.falling.lives}</b></span>` : "";
  $("#hud").innerHTML = `${timeHtml}${waveHtml}${livesHtml}<span class="hud-item">PPM: <b>${ppm}</b></span><span class="hud-item">Acertos: <b>${game.correct}</b></span><span class="hud-item">Erros: <b>${game.errors}</b></span><span class="hud-item">Precisão: <b>${accuracy()}%</b></span>`;
  updateFocusChip();
  const seal = $("#hardcore-seal");
  if (state.settings.hardcore) {
    seal.innerHTML = `<span class="seal">🔥 HARDCORE — frases perfeitas seguidas: ${state.settings.hardcoreStreak}/3</span>`;
    document.body.classList.add("hardcore-playing");
  } else {
    seal.innerHTML = "";
    document.body.classList.remove("hardcore-playing");
  }
}
function accuracy() {
  const total = game.correct + game.errors;
  return total ? Math.round((game.correct / total) * 100) : 100;
}
// PPM sobre o tempo ATIVO de digitação: pausas longas (mais de 3 s sem
// teclar) não entram na conta — antes, ficar parado lendo a frase ou
// distraído derrubava o PPM final e parecia punição. O tempo ativo vai da
// primeira à última tecla, menos as pausas longas; o HUD e o resultado
// usam a mesma definição. Os limites de estrelas não mudam.
const IDLE_GAP_MS = 3000;
function noteKeystroke() {
  const now = Date.now();
  if (!game.firstKeyAt) { game.firstKeyAt = now; game.lastKeyAt = now; return; }
  const gap = now - game.lastKeyAt;
  if (gap > IDLE_GAP_MS) game.idleMs += gap;
  game.lastKeyAt = now;
}
function activeTypingMs() {
  if (!game.firstKeyAt) return 0;
  return Math.max(0, game.lastKeyAt - game.firstKeyAt - game.idleMs);
}
function currentPpm() {
  // Com uma só tecla o tempo ativo é 0: piso de 1 s para não dividir por
  // zero. Sem tecla nenhuma, PPM 0.
  const min = Math.max(activeTypingMs(), game.firstKeyAt ? 1000 : 0) / 60000;
  if (min <= 0) return 0;
  return Math.round(game.correct / 5 / min);
}

function nextPhraseForMode() {
  if (game.mode === "numeros") return pick(window.NUMBERS);
  if (game.mode === "teclas") return buildKeyPhrase();
  if (game.mode === "diario") return dailyText();
  if (game.mode === "tempo" || game.mode === "rapida") {
    const bank = phrasesForDifficulty();
    const pool = bank.filter((p) => !game.usedPhrases.has(p));
    const phrase = pick(pool.length ? pool : bank);
    game.usedPhrases.add(phrase);
    return phrase;
  }
  return pick(phrasesForDifficulty());
}
function buildKeyPhrase() {
  const keys = selectedKeys();
  const pool = window.WORDS.filter((w) => keys.some((k) => w.toLowerCase().includes(k)));
  const words = shuffle(pool.length >= 8 ? pool : window.WORDS).slice(0, 9);
  return words.join(" ");
}
function selectedKeys() {
  const ek = (state.progress && state.progress.errorKeys) || JSON.parse(localStorage.getItem("md_guest_keys") || "{}");
  const sorted = Object.entries(ek).sort((a, b) => b[1] - a[1]).map(([k]) => k.toLowerCase()).filter((k) => /[a-zà-ú]/.test(k));
  return sorted.slice(0, 6);
}

function setPhrase(text) {
  game.phrase = text;
  game.idx = 0;
  game.phraseGen++; // nova frase, nova geração: composições da frase anterior não valem
  clearCapture();
  game.phraseHadError = false;
  // O dano por letra é por frase: nova frase, novo registro.
  if (game.rpg) { game.rpg.charDamage = []; game.rpg.charCrit = []; }
  renderPhrase();
}

// Limpa por completo o campo invisível de captura: nenhum caractere pode
// sobrar de uma frase para a outra (nem aparecer numa tela de recompensa).
function clearCapture() {
  input.value = "";
  game.prevValue = "";
  // O campo foi zerado: nenhuma composição pode sobreviver a isto. Sem
  // esta limpeza, uma composição abortada (ver compositioncancel)
  // deixava game.composing preso em true e a digitação morria: todo
  // `input` seguinte era ignorado e nenhuma letra registrava na frase.
  game.composing = false;
}

// ---------- trava de entrada com janela de drenagem ----------
// Usada no começo da partida e na recompensa da campanha: a liberação NÃO
// é por tempo fixo — a trava só solta depois de um período SEM nenhuma
// entrada (300 ms de silêncio), e cada entrada drenada reinicia esse
// período, até um teto de 1 s. As ONDAS não usam mais este mecanismo: a
// 3ª tentativa (drenagem) falhou ao vivo três vezes, de forma intermitente
// — por isso as ondas usam agora o PORTÃO (showWaveGate/startNextWave),
// que só avança com um toque explícito do jogador e solta a trava direto
// no fim da contagem, sem janela de tempo. O `token` invalida
// temporizadores de transições antigas; a geração da frase invalida
// composições (acentos) que começaram na frase anterior.
const DRAIN_QUIET_MS = 300; // silêncio sem entrada antes de soltar a trava (rajadas do IME chegam com intervalos de poucos ms; 300 ms dá margem folgada)
const DRAIN_MAX_MS = 1000; // teto: depois daqui a trava solta de qualquer forma
let inputUnlockTimer = null;
let inputUnlockToken = 0;
let inputUnlockDeadline = 0;
function armInputUnlock(fresh) {
  if (inputUnlockTimer) clearTimeout(inputUnlockTimer);
  if (fresh) inputUnlockDeadline = Date.now() + DRAIN_MAX_MS;
  const tok = ++inputUnlockToken;
  inputUnlockTimer = setTimeout(() => {
    inputUnlockTimer = null;
    if (tok !== inputUnlockToken) return; // um rearmamento mais recente assumiu
    // Pausado ou com recompensa na tela, a trava fica: quem retomar
    // (pauseGame) ou avançar (fim da contagem) rearma a liberação.
    if (!game.running || game.paused || (game.rpg && game.rpg.waitingReward)) return;
    clearCapture();
    game.inputLocked = false;
  }, DRAIN_QUIET_MS);
}
function noteStaleInput() {
  // Entrada que chegou com a trava ligada (tecla, `input` ou composição
  // do IME): drena o campo e adia a liberação — a rajada do IME só
  // termina quando há silêncio. Depois do teto, não adia mais. Com a
  // recompensa/portão na tela (waitingReward), NUNCA adia: a liberação
  // ali não é por drenagem, e um temporizador rearmado aqui poderia
  // disparar no meio da pré-partida seguinte e soltar a trava antes da
  // contagem — ver cancelPendingInputUnlock.
  if (!game.inputLocked) return;
  clearCapture();
  if (Date.now() < inputUnlockDeadline && !(game.rpg && game.rpg.waitingReward)) armInputUnlock(false);
}
// Cancela qualquer liberação por drenagem pendente e invalida seu token:
// usado ao erguer o portão da onda e ao avançar para a próxima onda, para
// nenhum temporizador antigo soltar a trava no meio do portão ou da
// pré-partida seguinte. A trava só solta depois, direto, no fim da
// contagem da próxima onda (showPrematch com unlockDirect).
function cancelPendingInputUnlock() {
  if (inputUnlockTimer) { clearTimeout(inputUnlockTimer); inputUnlockTimer = null; }
  inputUnlockToken++;
}

// Dica "toque na frase e comece a digitar": aparece no início da partida
// (exceto em Palavras que Caem, onde a frase fica escondida) e some na
// primeira tecla digitada.
function showTypeHint() {
  const h = $("#type-hint");
  if (h) h.hidden = game.mode === "caindo";
}
function hideTypeHint() {
  const h = $("#type-hint");
  if (h) h.hidden = true;
}

// Mostrador do que está sendo digitado no modo Palavras que Caem (a frase
// fica escondida nesse modo, então o texto digitado aparece na área de queda).
function updateFallBuffer() {
  const box = $("#fall-buffer");
  const txt = $("#fall-buffer-text");
  if (!box || !txt) return;
  txt.textContent = input.value;
  box.hidden = game.mode !== "caindo";
}

async function startGame(mode, opts) {
  if (mode === "diario" && state.user) {
    try {
      const d = await api("/api/daily");
      if (d.played) { alert("Você já concluiu o Desafio Diário de hoje. Volte amanhã!"); return; }
    } catch { /* segue */ }
  }
  if (mode === "diario" && !state.user) {
    if (localStorage.getItem("md_daily_done") === todayStr()) { alert("Você já concluiu o Desafio Diário de hoje. Volte amanhã!"); return; }
  }
  if (mode === "rpg" || mode === "ondas") {
    if (state.user) {
      try {
        const h = await api("/api/hero");
        state.hero = h;
        if (h.bonuses) state.heroBonuses = h.bonuses;
      } catch { state.hero = { gold: 0, potions: 0, bigPotions: 0, weaponLevel: 0, armorLevel: 0, heroLevel: 1, heroXp: 0 }; }
    } else {
      const gh = loadGuestHero();
      state.hero = { gold: gh.gold, potions: gh.potions, bigPotions: gh.bigPotions || 0, weaponLevel: gh.weaponLevel, armorLevel: gh.armorLevel, heroLevel: gh.heroLevel, heroXp: gh.heroXp };
    }
  }
  stopGame(); // limpa partida anterior e qualquer contagem em andamento
  Object.assign(game, {
    mode, running: false, paused: false, correct: 0, errors: 0, errorKeys: {}, mergedErrorKeys: {},
    startTime: 0, elapsed: 0, firstKeyAt: 0, lastKeyAt: 0, idleMs: 0, phrasesDone: 0, rpg: null, falling: null,
    duration: mode === "tempo" ? 60 : mode === "rapida" ? 30 : mode === "caindo" ? 90 : 0,
    usedPhrases: new Set(), composing: false, hasTyped: false, wrongHintShown: false, inputLocked: true, // começa travada: só solta depois da contagem (ver showPrematch), para texto guardado no IME da partida anterior não vazar
  });
  $("#play-title").textContent = MODES.find((m) => m.id === mode).name;
  $("#fall-area").style.display = mode === "caindo" ? "block" : "none";
  phraseEl.style.display = mode === "caindo" ? "none" : "block";
  input.style.display = "block";
  $("#rpg-panel").innerHTML = "";
  $("#rpg-hero-panel").innerHTML = "";
  delete $("#rpg-panel").dataset.battleKey;
  $("#play-hint").textContent =
    mode === "caindo" ? "Digite a palavra que está caindo e aperte Espaço para derrubá-la antes que ela chegue ao chão."
    : mode === "rpg" ? `Mundo: ${(worldById((opts && opts.worldId) || "caverna") || {}).name || ""} — cada letra certa ataca o monstro. Cada erro deixa o monstro contra-atacar. Vença os 4 monstros do mundo!`
    : mode === "ondas" ? "Ondas sem fim: cada letra certa ataca, cada erro sofre contra-ataque. A cada onda, o monstro fica mais forte. Quanto tempo você aguenta?"
    : mode === "teclas" ? "Frases montadas com as letras que você mais erra: " + (selectedKeys().join(", ") || "jogue algumas partidas para descobrir") + "."
    : state.settings.hardcore ? "Modo Hardcore ativo: não é possível apagar. 3 frases perfeitas seguidas desativam o modo."
    : "Toque na frase e digite o texto — uma letra por vez. O teclado do celular funciona de verdade.";
  $("#btn-pause").style.display = "inline-block"; // pause disponível em todos os modos
  $("#btn-pause").textContent = "⏸ Pausar";
  showView("play");
  // Batalha RPG/ondas: a frase fica colada abaixo da arena (cartão do
  // inimigo); nos outros modos ela volta ao lugar original.
  if (mode === "rpg" || mode === "ondas") movePhraseBelowArena();
  else restorePhrasePosition();
  setPhrase(nextPhraseForMode());
  updateFallBuffer();
  if (mode === "rpg") initRpg((opts && opts.worldId) || "caverna", (opts && typeof opts.monsterIdx === "number" ? opts.monsterIdx : 0));
  if (mode === "ondas") initWaves();
  updateHud();
  // Pré-partida: nada começa sozinho. A tela já mostra o nome do modo, a
  // frase (prévia, para ler com calma) e — na batalha — a arena com o
  // inimigo; o jogador toca em "Iniciar" e só então vem a contagem
  // "3, 2, 1" e, depois do "vai", o relógio e o PPM começam (resetTimer
  // só no callback da contagem — nunca durante a leitura nem durante a
  // contagem). Vale para todos os modos e para cada batalha do RPG.
  document.body.classList.toggle("rpg-battle", mode === "rpg" || mode === "ondas");
  showPrematch(mode);
}
function showPrematch(mode, opts) {
  const box = $("#prematch");
  const btn = $("#btn-start-match");
  if (!box || !btn) return;
  box.hidden = false;
  btn.disabled = false;
  // Pré-partida: a frase já aparece como prévia para leitura — posiciona
  // ela na área visível agora (sem teclado aberto, a rolagem é mínima e
  // só acontece se ela estiver fora da tela), para não começar a partida
  // com o campo escondido embaixo da dobra.
  scrollTypingIntoView();
  $("#btn-pause").disabled = true; // sem partida em andamento, não há o que pausar
  btn.onclick = () => {
    if (btn.disabled) return; // segundo toque não reinicia a contagem
    btn.disabled = true;
    box.hidden = true;
    // A caixa da pré-partida some e o layout muda: reposiciona o campo
    // antes da contagem, para ele já estar no lugar certo quando a
    // digitação começar (o foco depois da contagem e o rastreamento do
    // teclado cuidam do resto).
    scrollTypingIntoView();
    runCountdown(MODES.find((m) => m.id === mode).name, () => {
      game.running = true;
      // Partida nova: o contador começa do zero aqui — e só aqui. Na
      // continuação de uma onda (opts.keepTimer) o tempo total NÃO zera:
      // só retoma do ponto congelado no portão da onda.
      if (opts && opts.keepTimer) resumeTimer(); else resetTimer();
      if (mode === "caindo") initFalling();
      // O intervalo antigo pode ainda estar vivo (o portão entre ondas não
      // para a partida): limpa antes de criar o novo, para não acumular um
      // tick por onda.
      clearInterval(game.timerId);
      game.timerId = setInterval(tick, 200);
      showTypeHint(); // a dica "toque na frase" só vale com a partida rolando
      setTimeout(() => input.focus(), 50);
      // A trava começa ligada em startGame: só solta depois de um período
      // sem entrada — ver armInputUnlock. Na continuação de uma onda
      // (opts.unlockDirect) ela solta AQUI, direto, sem drenagem: o
      // portão da onda já segurou a entrada por segundos (toque em
      // Continuar + toque em Iniciar + contagem), então não há mais texto
      // guardado no IME para vazar — ver showWaveGate/startNextWave.
      if (game.inputLocked) {
        if (opts && opts.unlockDirect) { clearCapture(); game.inputLocked = false; }
        else armInputUnlock(true);
      }
    });
  };
}
function hidePrematch() {
  const box = $("#prematch");
  if (box) box.hidden = true;
}

// Contagem regressiva antes da partida. O `token` cancela contagens antigas
// (sair no meio da contagem, começar outra partida).
let countdownToken = 0;
function runCountdown(modeName, done) {
  const token = ++countdownToken;
  const overlay = $("#countdown");
  $("#countdown-mode").textContent = modeName;
  overlay.hidden = false;
  $("#btn-pause").disabled = true;
  const steps = ["3", "2", "1"];
  let i = 0;
  const show = () => {
    if (token !== countdownToken) return;
    if (i >= steps.length) {
      overlay.hidden = true;
      $("#btn-pause").disabled = false;
      done();
      return;
    }
    const num = $("#countdown-num");
    num.textContent = steps[i];
    num.classList.remove("pop"); void num.offsetWidth; num.classList.add("pop");
    i++;
    setTimeout(show, 700);
  };
  show();
}

function tick() {
  if (!game.running || game.paused) return;
  if ((game.mode === "rpg" || game.mode === "ondas") && game.rpg && game.rpg.waitingReward) return;
  if (game.duration && nowElapsed() / 1000 >= game.duration) return endGame();
  updateHud();
  // As recargas das habilidades contam em segundos: atualiza os botões.
  if ((game.mode === "rpg" || game.mode === "ondas") && game.rpg) updateRpgPanel();
}

function pauseGame() {
  if (!game.running) return;
  if (game.rpg && game.rpg.waitingReward) return;
  game.paused = !game.paused;
  clearFocusDim(); // pausado (ou retomado), a interface volta inteira
  if (game.paused) { freezeTimer(); $("#btn-pause").textContent = "▶ Continuar"; }
  else { resumeTimer(); $("#btn-pause").textContent = "⏸ Pausar"; input.focus(); if (game.inputLocked) armInputUnlock(true); }
  updateHud();
}
$("#btn-pause").addEventListener("click", pauseGame);
$("#btn-quit").addEventListener("click", () => {
  // Sair no meio de uma corrida de ondas descarta o progresso da corrida:
  // confirma antes, para um toque acidental não apagar as ondas vencidas.
  if (game.mode === "ondas" && game.running && !confirm("Sair da corrida? Seu progresso será perdido.")) return;
  stopGame(); showView("home");
});
function stopGame() {
  game.running = false;
  countdownToken++; // cancela qualquer contagem regressiva em andamento
  const overlay = $("#countdown");
  if (overlay) overlay.hidden = true;
  const pauseBtn = $("#btn-pause");
  if (pauseBtn) { pauseBtn.disabled = false; pauseBtn.textContent = "⏸ Pausar"; }
  clearInterval(game.timerId);
  cancelAnimationFrame(game.rafId || 0);
  document.body.classList.remove("hardcore-playing");
  // Fim (ou abandono) da partida: pré-partida some, foco volta, a classe
  // de batalha sai e a frase volta ao lugar original.
  hidePrematch();
  clearFocusDim();
  document.body.classList.remove("rpg-battle");
  restorePhrasePosition();
  // Os dois painéis da arena são limpos juntos ao sair: sem isso a arena
  // da batalha abandonada ficava escondida atrás da tela seguinte (e o
  // battleKey velho faria o próximo renderRpgPanel só atualizar números
  // num painel morto, em vez de recriar a arena).
  const rp = $("#rpg-panel");
  if (rp) { rp.innerHTML = ""; delete rp.dataset.battleKey; }
  const rh = $("#rpg-hero-panel");
  if (rh) rh.innerHTML = "";
  // Nada da partida pode ficar no campo de captura nem na tela.
  clearCapture();
  if (inputUnlockTimer) { clearTimeout(inputUnlockTimer); inputUnlockTimer = null; }
  game.inputLocked = false; // trava solta ao abandonar: nunca pode travar a próxima partida
  clearTypingSpacer(); // o espaço extra do teclado some com a partida
  hideTypeHint();
  const fb = $("#fall-buffer");
  if (fb) fb.hidden = true;
}

// A frase É o campo de digitação: tocar nela (ou na área de queda) abre o
// teclado do celular e foca a captura invisível. O anel de foco aparece na
// frase enquanto se digita. A rolagem é chamada aqui também — e não só no
// `focus` da captura — porque, com a captura já focada, tocar na frase não
// dispara um novo `focus` e a frase ficaria sem rolar.
phraseEl.addEventListener("click", () => { input.focus(); scrollTypingIntoView(); });
phraseEl.addEventListener("focus", () => input.focus());
$("#fall-area").addEventListener("click", () => { input.focus(); scrollTypingIntoView(); });
input.addEventListener("focus", () => {
  phraseEl.classList.add("typing-focus");
  $("#fall-area").classList.add("typing-focus");
  // Teclado abrindo: rola a frase para cima dele (ver scrollTypingIntoView).
  scrollTypingIntoView();
});
input.addEventListener("blur", () => {
  phraseEl.classList.remove("typing-focus");
  $("#fall-area").classList.remove("typing-focus");
  // Teclado dispensado no meio de uma composição (ex.: botão voltar no
  // meio de um acento): o compositionend pode não chegar — descarta a
  // composição abortada para a digitação não morrer (ver
  // compositioncancel). Quando a composição terminou normalmente, a
  // trava já está em false e isto não faz nada.
  if (game.composing) { game.composing = false; input.value = game.prevValue; }
  stopTypingTracking(); // sem teclado aberto não há o que acompanhar
  updateTypingSpacer(); // teclado fechado: o espaço extra some (se ele
  // ainda estiver aberto, o espaço fica — a página ainda precisa dele)
  // Se o teclado já fechou, volta à posição pré-teclado (ver
  // restoreTypingScroll). Sem isso, o `blur` que chega antes do
  // `resize` do teclado fechar deixaria a rolagem presa — e o `resize`
  // final é tratado em onTypingViewportChange, sem depender do foco.
  if (typingKeyboardHeight() <= 0) restoreTypingScroll();
});

// ---------- rolagem automática ao focar o campo de digitação ----------
// No celular, abrir o teclado cobre a parte de baixo da tela — sem
// rolagem, a frase ficaria escondida atrás dele e o jogador teria de
// rolar com a mão. O rastreamento abaixo mantém a área visível de
// digitação (a frase, ou a área de queda no modo Palavras que Caem) logo
// acima do teclado durante TODA a sessão de digitação, rolando só o
// necessário — nunca mais que o alvo, nunca além dele.
//
// Como funciona:
// 1. `typingScrollDelta` mede, com o retângulo ATUAL do alvo, o
//    deslocamento exato para deixá-lo inteiro dentro da área visível
//    (entre o cabeçalho fixo e o topo do teclado). 0 = já está todo
//    visível — e aí não se rola NADA. A versão anterior usava
//    scrollIntoView com block:"center", que centralizava a frase e
//    empurrava a página para cima mesmo quando ela já cabia na tela:
//    era essa a rolagem excessiva que Eduardo relatou.
// 2. O teclado abre DEPOIS do foco e encolhe o visualViewport aos
//    poucos: cada `resize`/`scroll` dele (e cada `resize` da janela)
//    dispara um laço curto de requestAnimationFrame que mede o alvo de
//    novo a cada quadro e aplica só o microajuste daquele instante.
//    Como o delta é recalculado a cada quadro a partir do retângulo
//    atual, a rolagem acompanha o teclado pixel a pixel, sem ultrapassar
//    o alvo e sem o vai-e-volta de duas animações suaves enfileiradas.
//    O laço para sozinho após 3 quadros sem nada a ajustar (ou 900 ms).
// 3. Android Chrome/Gboard encolhem o visualViewport (`resize`); o iOS
//    Safari move/encolhe o visualViewport de outro jeito (`resize` +
//    `scroll`) e ainda rola a página sozinho para revelar o campo —
//    nesse caso o delta já mede 0 e nada é rolado, sem brigar com o
//    navegador. Sem visualViewport (navegador antigo), a janela encolhe
//    junto com o teclado e vale window.innerHeight.
// Vale para todos os modos — inclusive batalhas RPG e ondas, onde a
// frase fica colada abaixo do cartão do inimigo — e para a pré-partida
// e a contagem (ver showPrematch): o campo já está posicionado quando
// a digitação começa.
const TYPING_BOTTOM_GAP = 12; // folga acima do teclado
const TYPING_TOP_GAP = 8;     // folga abaixo do cabeçalho fixo
function typingScrollTarget() {
  return game.mode === "caindo" ? $("#fall-area") : phraseEl;
}
// Limites da área visível em que a frase pode ficar. O topo leva em
// conta a altura real do cabeçalho fixo, medida a cada chamada.
function typingVisibleBounds() {
  const vv = window.visualViewport;
  const height = vv ? vv.height : window.innerHeight;
  const header = document.querySelector("header");
  const top = (header ? header.getBoundingClientRect().height : 0) + TYPING_TOP_GAP;
  return { top, bottom: height - TYPING_BOTTOM_GAP };
}
// Deslocamento EXATO (px) para deixar o alvo inteiro dentro da área
// visível: positivo rola para baixo (a base do alvo está atrás do
// teclado), negativo rola para cima (o topo está atrás do cabeçalho).
// A base tem prioridade: se o alvo for mais alto que a área visível,
// ele fica com a base logo acima do teclado, que é onde se digita.
// Em batalha RPG (e ondas), o alvo da rolagem não é só a frase: a vida do
// herói e o combo ficam ABAIXO dela, e o jogador precisa ver os três com
// o teclado aberto. O retângulo efetivo vai do topo da frase até a base
// do combo — a vida do herói fica entre os dois, então entra junto. Fora
// da batalha, vale só a frase (ou a área de queda), como antes.
function typingScrollExtent(target) {
  const r = target.getBoundingClientRect();
  if (game.mode !== "rpg" && game.mode !== "ondas") return r;
  const combo = document.querySelector("#rpg-hero-panel .combo-bar-wrap");
  if (!combo || !combo.getClientRects().length) return r;
  const c = combo.getBoundingClientRect();
  return { top: Math.min(r.top, c.top), bottom: Math.max(r.bottom, c.bottom) };
}
function typingScrollDelta(target) {
  const b = typingVisibleBounds();
  const r = typingScrollExtent(target);
  if (r.bottom > b.bottom) {
    let delta = r.bottom - b.bottom;
    // Trava do inimigo: rolar `delta` para baixo empurra o cartão do
    // inimigo para cima na mesma medida — nunca além da base do cabeçalho
    // fixo. Se os dois não couberem juntos, o inimigo fica inteiro e o
    // combo usa a folga que a compactação abriu (ver o CSS de
    // body.focus-typing.rpg-battle).
    if (delta > 0) {
      const enemy = document.querySelector("#rpg-panel .rpg-enemy-card") || document.querySelector("#rpg-panel");
      if (enemy && enemy.getClientRects().length) {
        const limit = enemy.getBoundingClientRect().top - b.top;
        if (delta > limit) delta = limit;
      }
    }
    return delta;
  }
  if (r.top < b.top) return r.top - b.top;
  // Recolhimento: tudo cabe, mas o inimigo subiu demais. A rolagem do
  // teclado acontece ANTES da primeira tecla — sem a compactação do
  // modo foco, que só liga ao digitar — então a página rola o bastante
  // para o combo DESCOMPACTADO e fica rolada demais quando a compactação
  // encolhe a pilha (~80 px) e o cabeçalho some da tela. Na primeira
  // tecla (noteTypingActivity chama o ajuste a cada tecla), volta a
  // página até o topo do inimigo encostar na base do cabeçalho — sem
  // nunca empurrar o combo para trás do teclado: o recuo é o menor entre
  // a distância do inimigo até a base do cabeçalho e a folga do combo.
  if (game.mode === "rpg" || game.mode === "ondas") {
    const enemy = document.querySelector("#rpg-panel .rpg-enemy-card") || document.querySelector("#rpg-panel");
    if (enemy && enemy.getClientRects().length) {
      const up = b.top - enemy.getBoundingClientRect().top;
      if (up > 0) {
        const shift = Math.min(up, b.bottom - r.bottom);
        if (shift > 0) return -shift;
      }
    }
  }
  return 0;
}
// A captura está focada na tela de jogo e há algo para acompanhar.
function typingScrollActive() {
  const target = typingScrollTarget();
  const view = $("#view-play");
  return Boolean(target && target.style.display !== "none"
    && view && view.classList.contains("active")
    && document.activeElement === input);
}
// Estado do rastreamento do teclado.
let typingAdjustRaf = 0;    // rAF pendente do ajuste coalescido
let typingTrackRaf = 0;     // rAF do laço de rastreamento
let typingTrackUntil = 0;   // até quando o laço continua verificando
let typingIdleFrames = 0;   // quadros seguidos sem nada a ajustar
let typingSmoothUntil = 0;  // rolagem suave em andamento: não brigar com ela
let typingSmoothCheck = 0;  // timeout da verificação pós-rolagem suave
let typingAnchorY = null;   // scrollY de antes do teclado abrir (null = sem sessão de teclado)
let typingKbOpen = false;   // o teclado estava aberto no último evento de viewport
let typingPrevKb = 0;       // altura do teclado no último evento de viewport
// Espaço extra no fim da página enquanto o teclado está aberto. Sem
// ele, a rolagem não conseguiria levantar a frase: em modos curtos
// (ex.: Partida Rápida) o documento tem a altura exata da tela
// (scrollHeight == innerHeight) e o máximo de rolagem é 0 — o scrollBy
// seria limitado a zero e a frase ficaria atrás do teclado. O espaço
// tem a altura do teclado (+24px de folga) e some quando ele fecha;
// como ele encolhe junto com o teclado, a rolagem volta aos poucos,
// sem salto. No iOS, quando a janela encolhe junto com o teclado, a
// diferença é ~0 e o espaço nem aparece — a rolagem já cabe sozinha.
// Altura do teclado (px): quanto o visualViewport encolheu em relação à
// janela. 0 = teclado fechado (ou sem visualViewport).
function typingKeyboardHeight() {
  const vv = window.visualViewport;
  if (!vv) return 0;
  return Math.max(0, Math.round(window.innerHeight - vv.height));
}
function updateTypingSpacer() {
  const kb = typingKeyboardHeight();
  document.body.style.paddingBottom = kb > 0 ? (kb + 24) + "px" : "";
}
function clearTypingSpacer() {
  document.body.style.paddingBottom = "";
  // Fim da sessão de teclado: a âncora pré-teclado perde o sentido
  // (a partida acabou ou a tela mudou) e não pode restaurar depois.
  typingAnchorY = null;
  typingKbOpen = false;
}
// Posição exata de rolagem medida DESDE a âncora pré-teclado: o scrollY
// que deixa o alvo logo acima do teclado (ou abaixo do cabeçalho), como
// typingScrollDelta, mas em coordenadas absolutas do documento. Serve
// para desfazer qualquer rolagem externa (ex.: o navegador rolando
// sozinho ao abrir o teclado) sem acumular ajustes: chamadas repetidas
// com a mesma medição devolvem o mesmo alvo.
function typingAnchorTargetY() {
  if (typingAnchorY == null) return null;
  const target = typingScrollTarget();
  if (!target || target.style.display === "none") return null;
  const b = typingVisibleBounds();
  const r = typingScrollExtent(target);
  const docTop = r.top + window.scrollY;
  const docBottom = r.bottom + window.scrollY;
  let want;
  if (docBottom - typingAnchorY > b.bottom) want = docBottom - b.bottom;
  else if (docTop - typingAnchorY < b.top) want = docTop - b.top;
  else want = typingAnchorY;
  // Trava do inimigo (igual à de typingScrollDelta): ao rolar para baixo,
  // nunca empurrar o cartão do inimigo para cima do cabeçalho.
  if (want > typingAnchorY && (game.mode === "rpg" || game.mode === "ondas")) {
    const enemy = document.querySelector("#rpg-panel .rpg-enemy-card") || document.querySelector("#rpg-panel");
    if (enemy && enemy.getClientRects().length) {
      const cap = enemy.getBoundingClientRect().top + window.scrollY - b.top;
      if (cap > typingAnchorY) want = Math.min(want, cap);
    }
  }
  return Math.max(0, Math.round(want));
}
// Volta a página à posição de antes do teclado abrir e limpa o espaço
// extra. Só age quando há uma sessão de teclado com âncora registrada;
// sem âncora, não há nada a restaurar (e nada é rolado).
function restoreTypingScroll() {
  if (typingAnchorY == null) return;
  const y = typingAnchorY;
  typingAnchorY = null;
  stopTypingTracking();
  // Cancela uma rolagem suave em andamento: ela mirava a posição
  // com o teclado aberto e brigaria com o retorno.
  typingSmoothUntil = 0;
  if (typingSmoothCheck) { clearTimeout(typingSmoothCheck); typingSmoothCheck = 0; }
  try { window.scrollTo({ top: y, behavior: "auto" }); }
  catch { window.scrollTo(0, y); }
}
// Um passo do ajuste: mede o deslocamento exato com o retângulo ATUAL e
// rola só ele. Retorna true quando ainda havia algo a ajustar (ou uma
// rolagem suave em andamento). Deslocamento grande (campo fora da tela,
// ex.: batalha com arena alta ao tocar em "Iniciar") usa uma rolagem
// suave até a posição exata; o resto — teclado abrindo/fechando — usa
// microajustes instantâneos por quadro, que na prática parecem suaves
// porque acompanham o teclado.
function typingAdjustStep(smooth) {
  const target = typingScrollTarget();
  if (!target || target.style.display === "none") return false;
  // Rolagem suave em andamento: espera ela assentar (a verificação
  // pós-suave corrige o restante) em vez de emitir outro ajuste.
  if (performance.now() < typingSmoothUntil) return true;
  const delta = typingScrollDelta(target);
  if (Math.abs(delta) < 1) {
    // Frase visível, mas a página pode ter sido empurrada para longe da
    // posição pré-teclado enquanto o teclado abria (o navegador rola
    // sozinho para revelar o campo focado; uma rolagem do jogador também
    // conta). Só corrige durante a janela de rastreamento do teclado —
    // fora dela, a posição é do jogador e não se mexe. O alvo é absoluto
    // (medido desde a âncora), então eventos repetidos não acumulam.
    if (typingAnchorY != null && typingKeyboardHeight() > 0
      && performance.now() < typingTrackUntil) {
      const want = typingAnchorTargetY();
      if (want != null && Math.abs(window.scrollY - want) >= 1) {
        try { window.scrollTo({ top: want, behavior: "auto" }); }
        catch { window.scrollTo(0, want); }
        return true;
      }
    }
    return false;
  }
  if (smooth && Math.abs(delta) > 60) {
    window.scrollBy({ top: delta, behavior: "smooth" });
    typingSmoothUntil = performance.now() + 450;
    // A rolagem suave mira uma posição medida antes do teclado terminar
    // de abrir: quando ela assentar, mede de novo e corrige o restante
    // com um microajuste instantâneo.
    clearTimeout(typingSmoothCheck);
    typingSmoothCheck = setTimeout(() => { typingSmoothUntil = 0; scheduleTypingAdjust(false); }, 500);
  } else {
    try { window.scrollBy({ top: delta, behavior: "auto" }); }
    catch { window.scrollBy(0, delta); }
  }
  return true;
}
// Agenda UM ajuste no próximo quadro — chamadas em rajada (vários
// eventos `resize` enquanto o teclado anima) viram um único ajuste por
// quadro, sempre medido com o retângulo daquele instante.
function scheduleTypingAdjust(smooth) {
  if (typingAdjustRaf) return;
  typingAdjustRaf = requestAnimationFrame(() => {
    typingAdjustRaf = 0;
    typingAdjustStep(smooth);
  });
}
// Um quadro do laço de rastreamento: mede e microajusta; para após 3
// quadros seguidos sem nada a ajustar, ou quando expira o prazo.
function typingTrackStep(now) {
  typingTrackRaf = 0;
  if (now > typingTrackUntil || !typingScrollActive()) { typingIdleFrames = 0; return; }
  if (now < typingSmoothUntil) { typingTrackRaf = requestAnimationFrame(typingTrackStep); return; }
  const moved = typingAdjustStep(false);
  typingIdleFrames = moved ? 0 : typingIdleFrames + 1;
  if (typingIdleFrames < 3) typingTrackRaf = requestAnimationFrame(typingTrackStep);
  else typingIdleFrames = 0;
}
// (Re)inicia o rastreamento por até 900 ms — cada novo evento do teclado
// estende o prazo, então ele dura enquanto o teclado estiver animando.
function startTypingTracking() {
  typingIdleFrames = 0;
  typingTrackUntil = performance.now() + 900;
  if (!typingTrackRaf) typingTrackRaf = requestAnimationFrame(typingTrackStep);
}
function stopTypingTracking() {
  typingTrackUntil = 0;
  if (typingTrackRaf) { cancelAnimationFrame(typingTrackRaf); typingTrackRaf = 0; }
  typingIdleFrames = 0;
}
// Ponto de entrada (mesmo nome e uso de antes): posiciona a área de
// digitação logo acima do teclado, rolando só o necessário, e inicia o
// rastreamento para acompanhar o teclado enquanto ele abre/fecha.
function scrollTypingIntoView() {
  updateTypingSpacer();
  // Teclado já aberto (ex.: novo foco com ele aberto): a âncora é a
  // posição atual — a de antes do teclado abrir já passou e não há
  // como recuperá-la; sem âncora, o retorno ao fechar não rolaria nada.
  if (typingAnchorY == null && typingKeyboardHeight() > 0) typingAnchorY = window.scrollY;
  scheduleTypingAdjust(true);
  startTypingTracking();
}
// Teclado abrindo, fechando ou mudando de altura com a captura focada na
// tela de jogo: rastreia a frase quadro a quadro. Sem foco não há teclado
// a acompanhar — e sem visualViewport a janela encolhe junto com ele.
function onTypingViewportChange() {
  // O espaço e as transições do teclado NÃO dependem do foco: no Android,
  // o botão voltar pode tirar o foco antes de o teclado terminar de
  // fechar — se o `resize` final fosse ignorado por falta de foco, o
  // espaço ficaria preso e a rolagem não voltaria. Só o ajuste fino da
  // frase precisa de foco (ver typingScrollActive).
  const kb = typingKeyboardHeight();
  const wasOpen = typingKbOpen;
  typingKbOpen = kb > 0;
  const kbChanged = kb !== typingPrevKb;
  typingPrevKb = kb;
  // O espaço vem antes do ajuste: é ele que dá à página a folga para
  // rolar (ver updateTypingSpacer).
  updateTypingSpacer();
  if (!wasOpen && kb > 0) {
    // Teclado abrindo: guarda onde a página estava — é para lá que ela
    // volta quando ele fechar. Só com uma sessão de digitação ativa;
    // sem foco não há teclado a acompanhar nem retorno a fazer.
    if (typingAnchorY == null && typingScrollActive()) typingAnchorY = window.scrollY;
  } else if (wasOpen && kb <= 0) {
    // Teclado fechou (inclusive pelo botão voltar, com ou sem `blur`):
    // o espaço some e a página volta à posição pré-teclado. Sem depender
    // do `blur`, que pode nem disparar.
    if (typingAnchorY != null && $("#view-play")?.classList.contains("active")) restoreTypingScroll();
    else { typingAnchorY = null; stopTypingTracking(); }
  }
  if (!typingScrollActive()) return;
  // Um movimento real do teclado renova a janela de rastreamento ANTES
  // do ajuste, para o ajuste síncrono já poder desfazer uma rolagem
  // externa (ex.: a do navegador ao abrir o teclado) que chegou junto
  // com o movimento. `resize` repetido com a mesma altura não renova:
  // fora da animação do teclado, a posição é do jogador.
  if (kbChanged) startTypingTracking();
  // Ajuste imediato e síncrono: cada evento do teclado já deixa a frase
  // no lugar, sem depender do ritmo dos quadros — que pode ser espaçado
  // em aparelhos lentos, com o compositor parado ou com o teclado
  // animando em poucos eventos. O laço de rAF continua acompanhando a
  // animação entre um evento e outro.
  typingAdjustStep(false);
  startTypingTracking();
}
if (window.visualViewport) {
  window.visualViewport.addEventListener("resize", onTypingViewportChange);
  window.visualViewport.addEventListener("scroll", onTypingViewportChange);
  window.addEventListener("resize", onTypingViewportChange);
} else {
  window.addEventListener("resize", onTypingViewportChange);
}

// Backspace/Delete apagam o último caractere digitado — exceto no Hardcore,
// onde apagar continua bloqueado por desenho (com o aviso de sempre).
input.addEventListener("keydown", (e) => {
  // Trava de transição de onda: durante a troca de onda NADA entra no
  // campo — com preventDefault a tecla nem chega ao `input`, então o
  // teclado não tem o que devolver depois. Sem isso, a tecla digitada
  // enquanto o monstro morria ficava no campo e caía na frase seguinte.
  // Cada tecla barrada aqui também adia a liberação (ver noteStaleInput):
  // sem isso, uma rajada de teclas digitadas no instante da morte vazava
  // aos poucos, depois da trava soltar.
  if (game.inputLocked) { e.preventDefault(); noteStaleInput(); return; }
  if (!game.running || game.paused) return; // fora da partida (inclusive na contagem) nada aqui vale
  if (e.key === "Backspace" || e.key === "Delete") {
    e.preventDefault();
    // eraseChar() bloqueia no Hardcore (com o aviso) e devolve false;
    // o espelho do campo só é atualizado quando apagar de fato aconteceu.
    if (eraseChar()) {
      noteTypingActivity();
      if (input.value.length > 0) {
        input.value = input.value.slice(0, -1);
        game.prevValue = input.value;
      }
      if (game.mode === "caindo") updateFallBuffer();
    }
    return;
  }
  if (game.mode === "caindo" && (e.key === " " || e.key === "Enter")) {
    e.preventDefault();
    noteTypingActivity();
    tryDestroyWord();
  }
});

// Entrada colada ou em bloco é recusada.
input.addEventListener("paste", (e) => {
  e.preventDefault();
  if (game.inputLocked) return;
  showWarn("⚠️ Entrada recusada: texto colado não conta. Digite uma letra por vez.");
});

// Teclas mortas / acentos (ã, á, é…): enquanto o caractere está sendo
// composto (compositionstart → compositionend), os eventos `input` chegam com
// `isComposing` e NÃO valem como letra — a tecla morta sozinha não é um
// caractere nem um erro. O caractere composto só é processado quando a
// composição termina, como UMA tecla (no compositionend, quando o valor do
// campo já é o caractere final). Se a composição for abortada sem
// compositionend, o compositioncancel (e a recuperação no `input` e no
// `blur`) limpam a trava — sem isto a digitação morria (ver abaixo).
input.addEventListener("compositionstart", () => { if (game.inputLocked) { noteStaleInput(); return; } game.composing = true; game.composeGen = game.phraseGen; });
input.addEventListener("compositionupdate", () => { if (game.inputLocked) { noteStaleInput(); return; } game.composing = true; });
input.addEventListener("compositionend", () => {
  game.composing = false;
  // Composição que começou na frase anterior (ex.: acento digitado
  // enquanto o monstro morria e entregue só depois da trava soltar): o
  // texto dela é da frase antiga — drena em vez de processar.
  if (game.composeGen !== game.phraseGen) { clearCapture(); if (game.inputLocked) noteStaleInput(); return; }
  handleCaptureInput(); // a trava dentro de handleCaptureInput drena o campo
});
// Composição CANCELADA sem compositionend: o IME abortou (ex.: teclado
// dispensado no meio de um acento, troca de teclado, rotação da tela) e o
// compositionend nunca chegou. Sem este ouvinte, game.composing ficava
// preso em true e TODA a digitação seguinte era ignorada pelo `input`
// (que retorna cedo enquanto composing): o campo acumulava texto, mas
// nenhuma letra registrava na frase — o defeito relatado em 06/12/2026.
// Descarta o texto composto e não confirmado: prevValue é o espelho do
// que já foi aceito — nada da composição abortada pode vazar.
input.addEventListener("compositioncancel", () => {
  if (game.inputLocked) { noteStaleInput(); return; }
  game.composing = false;
  input.value = game.prevValue;
});
input.addEventListener("input", (e) => {
  // Trava de transição de onda: drena o campo — nunca restaura prevValue,
  // para nada digitado durante a transição sobreviver até a próxima onda.
  // Cada entrada drenada adia a liberação (ver noteStaleInput): a rajada
  // do IME só termina quando há silêncio.
  if (game.inputLocked) { noteStaleInput(); return; }
  if (game.composing && !e.isComposing) {
    // A composição anterior terminou sem compositionend nem
    // compositioncancel (o IME abortou e nenhum dos dois eventos chegou):
    // o evento atual NÃO está compondo, então a composição morreu. Sem
    // esta recuperação, game.composing ficava preso em true e a digitação
    // morria (ver compositioncancel). Descarta só o texto composto e não
    // confirmado e preserva a tecla atual (e.data), para a digitação
    // continuar exatamente de onde parou, sem perder uma letra.
    game.composing = false;
    const data = (e.inputType === "insertText" || e.inputType === "insertCompositionText") ? (e.data || "") : "";
    input.value = game.prevValue + data;
  }
  if (e.isComposing || game.composing) return; // composição em andamento: espera terminar
  handleCaptureInput(e);
});

function handleCaptureInput(e) {
  // Trava de transição de onda: drena o campo (nunca restaura prevValue —
  // restaurar é o que deixava letras da onda anterior sobreviverem no campo)
  // e adia a liberação enquanto houver entrada (ver noteStaleInput).
  if (game.inputLocked) { noteStaleInput(); return; }
  // Nada vale fora da partida, pausado, nem enquanto a recompensa da
  // onda/monstro está na tela: o relógio está congelado e uma tecla
  // perdida aqui não pode reiniciá-lo.
  if (!game.running || game.paused || (game.rpg && game.rpg.waitingReward)) { input.value = game.prevValue; return; }
  noteTypingActivity(); // tecla aceita: a interface esmaece enquanto digita
  noteKeystroke(); // marca o instante: alimenta o PPM de tempo ativo
  const val = input.value;
  if (val.length > game.prevValue.length + 1) {
    // Salto de 2+ caracteres. Só é "entrada em bloco" — e só mostra o
    // aviso — quando o navegador diz que foi uma inserção em bloco de
    // verdade: colagem, arrastar/soltar ou toque numa sugestão do teclado
    // (insertReplacementText). Todo o resto é digitação legítima entregue
    // em rajada: o Gboard compõe a palavra inteira e só a entrega no
    // compositionend, o navegador coalesceia teclas rápidas num só evento
    // `input` e o IME pode re-entregar texto guardado ao refocar o campo.
    // Esses caracteres foram digitados um por um — aceita cada um na
    // ordem, sem aviso (ver acceptBatch). Um salto sem inputType de bloco
    // nunca mostra o aviso: no máximo é descartado em silêncio.
    const type = (e && e.inputType) || "";
    if (type === "insertFromPaste" || type === "insertFromDrop" || type === "insertReplacementText" || type === "insertFromYank") {
      input.value = game.prevValue;
      showWarn("⚠️ Entrada recusada: digite uma letra por vez. Sugestões do teclado, autocompletar e texto colado não contam.");
      return;
    }
    acceptBatch(val);
    return;
  }
  if (val.length < game.prevValue.length) {
    // Apagou (o Backspace do teclado do celular nem sempre dispara keydown):
    // desfaz um caractere por caractere apagado. Se apagar for bloqueado
    // (Hardcore), o valor do campo é restaurado — nada some.
    const n = game.prevValue.length - val.length;
    let erased = 0;
    for (let k = 0; k < n; k++) { if (eraseChar()) erased++; else break; }
    if (erased < n) input.value = game.prevValue;
    else game.prevValue = val;
    if (game.mode === "caindo") updateFallBuffer();
    return;
  }
  if (val.length === game.prevValue.length) return;
  // Frase já completa, à espera da próxima (ex.: durante o `await` da
  // chamada do Hardcore em onPhraseComplete): a tecla não vale — sem ela,
  // uma letra digitada nesse intervalo contava como erro da frase nova
  // (e, no RPG, sofria contra-ataque) mesmo sem frase ativa.
  if (game.mode !== "caindo" && game.idx >= game.phrase.length) { input.value = game.prevValue; return; }
  const ch = val[val.length - 1];
  game.prevValue = val;
  if (!game.startTime) startTimer();
  if (game.mode === "caindo") { onFallingInput(); return; }
  processChar(ch);
}

// Aceita, um por um, os caracteres de uma entrega em rajada do IME — sem
// aviso: cada caractere passa pelo mesmo caminho de uma tecla digitada
// (acerto/erro, dano no RPG, PPM). Para quando a frase muda ou termina no
// meio da rajada; o que sobrou é descartado e o campo volta a espelhar só
// o que foi aceito. Se o IME reescreveu texto já aceito (o valor novo não
// começa com prevValue), não dá para atribuir a teclas — descarta tudo em
// silêncio, sem aviso: no máximo perde-se a rajada, nunca aparece um
// aviso falso.
function acceptBatch(val) {
  const prev = game.prevValue;
  if (!val.startsWith(prev)) { input.value = prev; return; }
  const inserted = val.slice(prev.length);
  const gen = game.phraseGen;
  let consumed = 0;
  for (const ch of inserted) {
    if (game.phraseGen !== gen) break; // a frase mudou no meio da rajada (setPhrase já limpou o campo)
    if (!game.running || game.paused || (game.rpg && game.rpg.waitingReward)) break;
    if (game.mode !== "caindo" && game.idx >= game.phrase.length) break; // frase completa à espera da próxima
    if (!game.startTime) startTimer();
    if (game.mode === "caindo") { onFallingInput(); }
    else processChar(ch);
    consumed++;
  }
  // Só sincroniza o campo se ninguém mexeu nele durante a rajada: a
  // destruição de uma palavra no modo Caindo zera o campo (e prevValue
  // junto) e o fim de frase limpa tudo via setPhrase — nesses casos o
  // estado do jogo já está certo e não há nada a restaurar.
  if (game.phraseGen === gen && input.value === val) {
    input.value = prev + [...inserted].slice(0, consumed).join("");
    game.prevValue = input.value;
  }
}

// Apaga o último caractere digitado e desfaz tudo o que ele causou:
// desmarca a letra, volta o cursor, ajusta acertos/erros e, no RPG,
// devolve ao monstro o dano daquela letra. Sem isso o jogador não
// conseguiria corrigir um erro de digitação.
function eraseChar() {
  if (!game.running || game.paused) return false;
  if (state.settings.hardcore) {
    showWarn("⚠️ Modo Hardcore: não é possível apagar o que foi digitado.");
    return false;
  }
  if (game.mode === "caindo") { updateFallBuffer(); return true; }
  // C1: erro pendente na letra atual (vermelha, sem avanço do cursor):
  // o Backspace só apaga a marca vermelha — o cursor já está nela e não
  // volta, e o erro continua contado (regra P2b). Sem isso, apagar depois
  // de errar apagaria a última letra certa em vez da marca do erro.
  const curSpan = phraseEl.querySelector(`[data-i="${game.idx}"]`);
  if (curSpan && curSpan.classList.contains("err")) {
    curSpan.classList.remove("err", "space-err", "pop-ok", "pop-err");
    game.phraseHadError = !!phraseEl.querySelector(".ch.err");
    updateHud();
    return true;
  }
  if (game.idx <= 0) return false;
  const i = game.idx - 1;
  const span = phraseEl.querySelector(`[data-i="${i}"]`);
  const wasOk = span ? span.classList.contains("ok") : false;
  const wasErr = span ? span.classList.contains("err") : false;
  if (span) span.classList.remove("ok", "err", "space-err", "pop-ok", "pop-err");
  const nextSpan = phraseEl.querySelector(`[data-i="${game.idx}"]`);
  if (nextSpan) nextSpan.classList.remove("current");
  if (span) span.classList.add("current");
  game.idx = i;
  if (wasOk) {
    game.correct = Math.max(0, game.correct - 1);
    if (game.mode === "rpg" || game.mode === "ondas") revertRpgDamage(i);
  } else if (wasErr) {
    // REGRA (P2b): um erro cometido CONTINUA contado mesmo que a letra seja
    // apagada — apagar só desmarca a letra. No RPG o contra-ataque já
    // aconteceu (e a vida não volta); nos modos normais, a precisão também
    // não "esquece" o erro. Sem isso, apagar e redigitar apagaria o erro
    // das estatísticas e permitiria 100% de precisão depois de levar dano.
    // game.errors e game.errorKeys NÃO são decrementados aqui.
  }
  // "Teve erro nesta frase" passa a refletir só o que continua marcado.
  game.phraseHadError = !!phraseEl.querySelector(".ch.err");
  updateHud();
  return true;
}

// Apagar uma letra certa desfaz EXATAMENTE o dano que ela causou (inclusive
// crítico) — sem isso, apagar e redigitar farmaria dano. Apagar um erro NÃO
// devolve a vida perdida no contra-ataque: o contra-ataque já aconteceu.
// O maior combo da aventura é um recorde (só cresce): apagar não o reduz,
// e redigitar só recria o mesmo combo — nada de XP, ouro ou PPM é ganho
// com apagar + redigitar, porque contadores e dano voltam juntos.
function revertRpgDamage(charIndex) {
  const r = game.rpg;
  if (!r || r.waitingReward) return;
  const dmg = (r.charDamage && r.charDamage[charIndex]) || 0;
  if (dmg > 0) {
    r.monsterHp = Math.min(monster().hp, r.monsterHp + dmg);
    r.damageDealt = Math.max(0, r.damageDealt - dmg);
    r.killDamage = Math.max(0, r.killDamage - dmg);
  }
  if (r.charCrit && r.charCrit[charIndex]) {
    r.crits = Math.max(0, r.crits - 1);
    r.killCrits = Math.max(0, r.killCrits - 1);
  }
  // A Fúria volta junto com o dano desfeito: a letra apagada não contou
  // para encher a barra (o crítico dela também não).
  r.fury = Math.max(0, (r.fury || 0) - 2 - ((r.charCrit && r.charCrit[charIndex]) ? 4 : 0));
  // A letra apagada é sempre a última digitada, então o combo perde
  // exatamente 1 passo.
  r.combo = Math.max(0, r.combo - 1);
  if (r.charDamage) r.charDamage[charIndex] = 0;
  if (r.charCrit) r.charCrit[charIndex] = false;
  updateRpgPanel();
}

function processChar(ch) {
  if (game.idx >= game.phrase.length) return; // frase já completa: sem letra, sem erro, sem contra-ataque
  const i = game.idx;
  const expected = game.phrase[i];
  const ok = ch === expected;
  if (ok) {
    // Acerto: a letra certa substitui a marca vermelha (se a letra foi
    // errada antes) e o cursor avança.
    markChar(i, true);
    game.correct++; playKeySound(true);
    game.idx++;
    if (game.mode === "rpg" || game.mode === "ondas") {
      if (game.rpg) game.rpg.battleCorrect++;
      heroAttack(i);
    }
  } else {
    // C1: a letra errada NÃO avança o cursor — fica marcada em vermelho
    // na posição atual até a letra certa chegar. Cada tecla errada conta
    // exatamente 1 erro (e, no RPG/ondas, 1 contra-ataque); redigitar a
    // letra certa não conta outro erro.
    markChar(i, false);
    game.errors++;
    game.phraseHadError = true;
    const key = (expected || ch).toLowerCase();
    game.errorKeys[key] = (game.errorKeys[key] || 0) + 1;
    playKeySound(false);
    vibrate(40);
    if (state.settings.hardcore) {
      document.body.classList.remove("hardcore-error"); void document.body.offsetWidth;
      document.body.classList.add("hardcore-error");
    }
    if (game.mode === "rpg" || game.mode === "ondas") {
      monsterCounterattack();
      if (game.rpg) { game.rpg.battleErrors++; game.rpg.killErrors++; }
    }
    // Dica breve, só no primeiro erro da partida.
    if (!game.wrongHintShown) { game.wrongHintShown = true; showWarn("Letra errada — digite a letra certa."); }
  }
  if (!game.hasTyped) { game.hasTyped = true; hideTypeHint(); }
  updateHud();
  if (game.idx >= game.phrase.length) onPhraseComplete();
}

async function onPhraseComplete() {
  if (!game.running) return; // F11b: o herói pode ter morrido na última letra — nada mais vale depois da derrota
  game.phrasesDone++;
  if (state.settings.hardcore) {
    if (!state.user) {
      state.settings.hardcoreStreak = game.phraseHadError ? 0 : state.settings.hardcoreStreak + 1;
      saveLocalSettings();
      applySettings();
      if (state.settings.hardcoreStreak >= 3) showWarn("🎉 Você completou 3 frases perfeitas! Já pode desativar o Hardcore nas Configurações.");
    } else {
      try {
        const r = await api("/api/hardcore/phrase", "POST", { perfect: !game.phraseHadError });
        state.settings.hardcoreStreak = r.hardcoreStreak;
        if (r.canDisable) showWarn("🎉 Você completou 3 frases perfeitas! Já pode desativar o Hardcore nas Configurações.");
        applySettings();
      } catch { /* segue local */ }
    }
  }
  if (game.mode === "classico" || game.mode === "diario") return endGame();
  if (game.mode === "rpg" || game.mode === "ondas") {
    if (game.rpg && game.rpg.monsterHp <= 0) return; // a recompensa já trata
    if (game.rpg && !game.rpg.waitingReward) {
      // Bônus por completar a frase: golpe extra fixo de 5 de dano — não
      // cresce com a arma, para não inflar o dano por frase do herói equipado.
      const bonus = 5;
      game.rpg.monsterHp = Math.max(0, game.rpg.monsterHp - bonus);
      game.rpg.damageDealt += bonus;
      game.rpg.killDamage += bonus;
      updateRpgPanel();
      if (game.rpg.monsterHp <= 0) return game.rpg.waveMode ? onWaveDefeated() : onMonsterDefeated();
    }
    setPhrase(nextPhraseForMode());
    return;
  }
  if (game.mode === "numeros" && game.phrasesDone >= 3) return endGame();
  setPhrase(nextPhraseForMode());
}

// ---------- Palavras que Caem ----------
function initFalling() {
  const area = $("#fall-area");
  // Remove só as palavras caídas — o mostrador do buffer (#fall-buffer)
  // fica dentro da área e NÃO pode ser apagado junto.
  area.querySelectorAll(".fall-word").forEach((el) => el.remove());
  game.falling = { words: [], lives: 3, spawnAt: 0, last: performance.now() };
  const loop = (now) => {
    if (!game.running || game.mode !== "caindo") return;
    if (!game.paused) {
      const dt = (now - game.falling.last) / 1000;
      game.falling.last = now;
      if (now - game.falling.spawnAt > 2200) {
        game.falling.spawnAt = now;
        spawnWord();
      }
      for (const w of game.falling.words.slice()) {
        w.y += dt * (46 + Math.min(40, game.phrasesDone * 4));
        w.el.style.top = w.y + "px";
        if (w.y > 300) {
          w.el.remove();
          game.falling.words = game.falling.words.filter((x) => x !== w);
          game.falling.lives--;
          updateHud();
          vibrate(80);
          playKeySound(false);
          if (game.falling.lives <= 0) return endGame();
        }
      }
    } else { game.falling.last = now; }
    updateHud();
    game.rafId = requestAnimationFrame(loop);
  };
  game.rafId = requestAnimationFrame(loop);
}
function spawnWord() {
  const area = $("#fall-area");
  const word = pick(window.WORDS);
  const el = document.createElement("div");
  el.className = "fall-word";
  el.textContent = word;
  el.style.left = Math.floor(Math.random() * 70) + "%";
  el.style.top = "0px";
  area.appendChild(el);
  game.falling.words.push({ text: word, y: 0, el });
}
function onFallingInput() {
  const val = input.value.trim().toLowerCase();
  const w = game.falling.words.find((x) => x.text.toLowerCase() === val);
  if (w) tryDestroyWord(w);
  updateFallBuffer();
}
function tryDestroyWord(found) {
  const val = input.value.trim().toLowerCase();
  const w = found || game.falling.words.find((x) => x.text.toLowerCase() === val);
  if (!w) return;
  w.el.classList.add("done");
  setTimeout(() => w.el.remove(), 150);
  game.falling.words = game.falling.words.filter((x) => x !== w);
  game.correct += w.text.length;
  game.phrasesDone++;
  playKeySound(true);
  input.value = ""; game.prevValue = "";
  updateFallBuffer();
  updateHud();
}

// ---------- Aventura RPG ----------
function maxHeroHp() {
  const lvl = state.hero && state.hero.heroLevel ? state.hero.heroLevel : 1;
  return 100 + (lvl - 1) * 4 + (equippedBonuses().maxLifeBonus || 0);
}
// Crítico: 1,5× fixo a cada 12 acertos seguidos — não cresce com a arma,
// para o dano por frase não explodir com o equipamento (ver heroDamage).
function critMultiplier() { return 1.5; }
// Dano por letra: 6 de base + 1 por nível da arma + bônus da arma de saque
// (até +6). A arma cresce devagar de propósito: com +3 por nível, um herói
// equipado matava um monstro do mundo 1 numa só frase.
function heroDamage() {
  const w = state.hero ? state.hero.weaponLevel : 0;
  return 6 + w + (equippedBonuses().weaponDamage || 0);
}
// Contra-ataque EFETIVO de um monstro: o dano base menos a armadura do
// herói (−1 por nível) e a redução dos itens equipados. É o valor que o
// jogador realmente sofre — e o ÚNICO exibido em toda a interface (mapa,
// batalha e tela de recompensa), para nenhum número divergir. Quando a
// armadura reduz o dano, o valor base aparece entre parênteses.
function effectiveMonsterDamage(baseDamage) {
  const a = state.hero ? state.hero.armorLevel : 0;
  const pct = equippedBonuses().armorReductionPct || 0;
  return Math.max(1, Math.round((baseDamage - a) * (1 - pct / 100)));
}
function monsterDamage() { return effectiveMonsterDamage(monster().damage); }
// Texto do contra-ataque para exibição: o valor efetivo, com o base entre
// parênteses só quando a armadura ou o loot reduz o dano.
function counterattackText(baseDamage) {
  const eff = effectiveMonsterDamage(baseDamage);
  return eff === baseDamage ? `${eff} por erro` : `${eff} por erro (base ${baseDamage})`;
}
// Uma "jornada" é um mundo inteiro (4 batalhas): o mesmo adventureId vale
// para os 4 abates (o servidor exige a ordem 1, 2, 3, 4 por aventura) e a
// vida do herói e os totais da jornada atravessam as batalhas. A jornada
// fica em state.rpgRun para o jogador poder sair e voltar pelo mapa.
function initRpg(worldId, monsterIdx) {
  const enemies = worldEnemies(worldId);
  const run = state.rpgRun && state.rpgRun.worldId === worldId && state.rpgRun.monsterIdx === monsterIdx ? state.rpgRun : null;
  const m = enemies[monsterIdx];
  // A fala do chefe final usa as falas neutras do dragão do castelo: as
  // falas da variante denunciam como o jogador chegou até ele ("você
  // chegou sem nunca cair", "você veio mesmo cansado…").
  const finalBossLines = worldId === "castelo" && m.boss ? (worldById("castelo").enemies[3].lines || []) : null;
  const speechLines = finalBossLines && finalBossLines.length ? finalBossLines : m.lines;
  game.rpg = {
    adventureId: run ? run.adventureId : newAdventureId(),
    worldId, monsterIdx, enemies,
    monsterHp: m.hp, heroHp: run ? run.heroHp : maxHeroHp(),
    combo: 0, crits: 0, damageDealt: run ? run.damageDealt : 0, biggestCombo: run ? run.biggestCombo : 0,
    monstersDefeated: run ? run.defeated : 0,
    // Meta diária: quantas batalhas desta jornada já contaram na meta
    // (onMonsterDefeated soma 1 por abate; o fim da aventura só soma se
    // for 0 — ver endGame). Sobrevive à saída e volta pelo mapa via rpgRun.
    goalCounted: run ? run.goalCounted || 0 : 0,
    waitingReward: false,
    // Estatísticas DESTA luta (zeradas a cada monstro) e totais da jornada.
    killDamage: 0, killCrits: 0, killBiggestCombo: 0, lastKill: null,
    adventureXp: run ? run.adventureXp : 0, adventureGold: run ? run.adventureGold : 0,
    // Dano causado por cada letra da frase atual (índice → dano aplicado e
    // se foi crítico): permite desfazer exatamente o dano ao apagar a letra.
    charDamage: [], charCrit: [],
    // Fala do monstro (provocação): começa VAZIA — ela só aparece depois
    // de um erro real (ver showMonsterTaunt, chamada no contra-ataque).
    // Antes, uma fala sorteada aqui aparecia no início da batalha mesmo
    // com 0 erros ("Auuuu! A floresta inteira ouviu seu erro!"). As falas
    // possíveis ficam em tauntLines (com o override neutro do chefe final,
    // para as falas da variante não denunciarem o destino do jogador).
    tauntLines: (speechLines && speechLines.length ? speechLines : ["Vou acabar com você!"]),
    speech: "",
    // Conduta DESTA batalha (vai para /api/rpg/reward e decide o destino).
    minLifeFrac: 1, battleCorrect: 0, battleErrors: 0, killErrors: 0,
    // Habilidades em batalha (efeitos só do cliente; recargas por tempo).
    doubleLeft: 0, shield: false, cooldowns: {},
    // Fúria: 0–100, enche a cada acerto (ver heroAttack). O bônus de +50%
    // de dano só entra quando a vida cai abaixo de 25% (ver updateRpgPanel).
    fury: 0,
  };
  setWorldProgress(worldId, monsterIdx);
  renderRpgPanel();
}
function monster() {
  const r = game.rpg;
  if (!r) return null;
  if (r.waveMode) return r.monster;
  return r.enemies[r.monsterIdx];
}
function monsterTaunt() { const r = game.rpg; return (r && r.speech) || ""; }
// Provocação do monstro: SÓ depois de um erro real. Chamada no
// contra-ataque (monsterCounterattack), que só roda quando o jogador erra
// uma letra no RPG/ondas — nunca no início da batalha ou da onda, nunca
// com 0 erros. Sorteia uma fala das tauntLines do monstro atual e mostra
// o balão (#rpg-speech), que começa escondido (ver renderRpgPanel).
function showMonsterTaunt() {
  const r = game.rpg;
  if (!r) return;
  const lines = (r.tauntLines && r.tauntLines.length ? r.tauntLines : ["Vou acabar com você!"]);
  r.speech = pick(lines);
  const el = document.getElementById("rpg-speech");
  if (el) { el.textContent = r.speech; el.hidden = false; }
}
// Reação visível a cada golpe: pisca/treme (hit) ou investida (lunge) no
// contêiner do monstro. A classe é removida quando a animação termina (com
// um prazo de segurança, porque com movimento reduzido não há animationend
// e a classe ficaria presa, travando o próximo golpe).
function flashMonster(cls, animName, ms) {
  const modelEl = document.querySelector(".rpg-monster-model");
  if (!modelEl) return;
  modelEl.classList.remove(cls);
  void modelEl.offsetWidth;
  modelEl.classList.add(cls);
  let done = false;
  const remove = () => { if (done) return; done = true; modelEl.classList.remove(cls); };
  modelEl.addEventListener("animationend", (e) => { if (e.animationName === animName) remove(); }, { once: true });
  setTimeout(remove, ms);
}
// Número de dano flutuante sobre o monstro a cada acerto. É anexado ao
// .rpg-monster-model (que updateRpgPanel() nunca reescreve) e se remove
// sozinho ao fim da animação; com movimento reduzido aparece parado.
// Nasce no canto superior direito do modelo e sobe só 20px, por isso
// nunca alcança a barra de vida (abaixo do modelo) nem os marcadores
// de monstro (acima do cartão do inimigo).
function spawnDamageFloat(applied, crit) {
  const model = document.querySelector(".rpg-monster-model");
  if (!model) return;
  const el = document.createElement("span");
  el.className = "dmg-float" + (crit ? " crit" : "");
  el.textContent = crit ? `-${applied} 💥` : `-${applied}`;
  el.setAttribute("aria-hidden", "true");
  model.appendChild(el);
  let gone = false;
  const remove = () => { if (gone) return; gone = true; el.remove(); };
  el.addEventListener("animationend", remove, { once: true });
  setTimeout(remove, 1000);
}
function heroAttack(charIndex) {
  if (!game.running || !game.rpg || game.rpg.waitingReward) return;
  game.rpg.combo++;
  game.rpg.biggestCombo = Math.max(game.rpg.biggestCombo, game.rpg.combo);
  game.rpg.killBiggestCombo = Math.max(game.rpg.killBiggestCombo, game.rpg.combo);
  let dmg = heroDamage();
  // Fúria: vida abaixo de 25% → +50% de dano por letra até se curar.
  const fury = game.rpg.heroHp < maxHeroHp() * 0.25;
  if (fury) dmg = Math.round(dmg * 1.5);
  // Golpe Duplo: as próximas 10 letras causam dano dobrado.
  if (game.rpg.doubleLeft > 0) { dmg *= 2; game.rpg.doubleLeft--; }
  let crit = false;
  if (game.rpg.combo > 0 && game.rpg.combo % 12 === 0) { dmg = Math.round(dmg * critMultiplier()); game.rpg.crits++; game.rpg.killCrits++; crit = true; }
  // Fúria: a barra enche a cada acerto (+2 por letra, +4 extra no
  // crítico) — cheia em ~42 acertos, cerca de uma frase. O bônus de +50%
  // de dano só entra quando a vida cai abaixo de 25% (ver updateRpgPanel).
  game.rpg.fury = Math.min(100, (game.rpg.fury || 0) + 2 + (crit ? 4 : 0));
  // Dano aplicado de verdade: só o que sobrou da vida do monstro (sem o
  // excesso do golpe final). Guardar o dano aplicado — e não o dano bruto —
  // é o que permite desfazer exatamente esse dano se a letra for apagada.
  const hpBefore = game.rpg.monsterHp;
  game.rpg.monsterHp = Math.max(0, game.rpg.monsterHp - dmg);
  const applied = hpBefore - game.rpg.monsterHp;
  game.rpg.damageDealt += applied;
  game.rpg.killDamage += applied;
  game.rpg.charDamage[charIndex] = applied;
  game.rpg.charCrit[charIndex] = crit;
  playBattleSound(crit ? "crit" : "attack");
  updateRpgPanel();
  // O balanço fica no desenho interno (.mm); aqui só a reação do contêiner.
  flashMonster("hit", "monster-hit", 380);
  spawnDamageFloat(applied, crit);
  if (game.rpg.monsterHp <= 0) { if (game.rpg.waveMode) onWaveDefeated(); else onMonsterDefeated(); }
}
function monsterCounterattack() {
  if (!game.running || !game.rpg || game.rpg.waitingReward) return;
  // O erro já aconteceu (esta função só é chamada quando o jogador erra
  // uma letra no RPG/ondas): o monstro provoca AGORA — nunca antes.
  showMonsterTaunt();
  game.rpg.combo = 0;
  // Escudo: bloqueia o próximo contra-ataque (e se consome).
  if (game.rpg.shield) {
    game.rpg.shield = false;
    showToast("🛡️ Escudo bloqueou o contra-ataque!");
    updateRpgPanel();
    return;
  }
  game.rpg.heroHp = Math.max(0, game.rpg.heroHp - monsterDamage());
  game.rpg.minLifeFrac = Math.min(game.rpg.minLifeFrac, game.rpg.heroHp / maxHeroHp());
  updateRpgPanel();
  flashMonster("lunge", "monster-lunge", 500);
  playBattleSound("hurt");
  if (game.rpg.heroHp <= 0) { playBattleSound("defeat"); return endGame(); }
}

// ---------- Habilidades do herói em batalha ----------
function useSkill(skillId) {
  const r = game.rpg;
  if (!r || !game.running || game.paused || r.waitingReward) return;
  const skill = (window.RPG_SKILLS || []).find((s) => s.id === skillId);
  if (!skill) return;
  const heroLevel = (state.hero && state.hero.heroLevel) || 1;
  if (heroLevel < skill.level) { showToast(`🔒 ${skill.name} desbloqueia no nível ${skill.level} do herói.`); return; }
  const readyAt = r.cooldowns[skillId] || 0;
  if (Date.now() < readyAt) return;
  if (skillId === "duplo") {
    r.doubleLeft = 10;
    showToast("⚔️ Golpe Duplo! As próximas 10 letras causam dano dobrado.");
  } else if (skillId === "escudo") {
    r.shield = true;
    showToast("🛡️ Escudo ativo! O próximo contra-ataque será bloqueado.");
  } else if (skillId === "cura") {
    const healed = Math.min(maxHeroHp() - r.heroHp, 25);
    r.heroHp += healed;
    showToast(`💚 Cura Rápida! +${healed} de vida.`);
  }
  r.cooldowns[skillId] = Date.now() + skill.cooldown * 1000;
  playKeySound(true);
  updateRpgPanel();
}
// A arena é construída UMA vez por batalha e depois só atualizada
// (updateRpgPanel): reconstruir o HTML a cada letra reiniciaria a animação
// de balanço do monstro e recriaria os botões de habilidade. A chave da
// batalha muda a cada monstro/onda, então a próxima batalha reconstrói.
function renderRpgPanel() {
  const p = $("#rpg-panel");
  const hp = $("#rpg-hero-panel");
  const r = game.rpg;
  if (!r) { p.innerHTML = ""; if (hp) hp.innerHTML = ""; delete p.dataset.battleKey; return; }
  const key = (r.waveMode ? "ondas:" + r.wave : r.worldId + ":" + r.monsterIdx) + ":" + r.adventureId;
  if (p.dataset.battleKey === key) { updateRpgPanel(); return; }
  p.dataset.battleKey = key;
  const m = monster();
  const hero = state.hero || { heroLevel: 1, weaponLevel: 0, armorLevel: 0, gold: 0, potions: 0, bigPotions: 0 };
  const model = (window.MONSTER_MODELS || {})[m.model] || "";
  const markers = r.waveMode
    ? `<div class="rpg-markers" aria-label="Onda atual"><span class="badge">🌊 ONDA ${r.wave}</span></div>`
    : `<div class="rpg-markers" aria-label="Progresso do mundo">${r.enemies.map((mo, i) => {
        const cls = i < r.monsterIdx ? "done" : i === r.monsterIdx ? "current" : "next";
        const ico = i < r.monsterIdx ? "💀" : mo.emoji;
        return `<span class="rpg-marker ${cls}" title="${displayMonsterName(r.worldId, mo)}">${ico}</span>`;
      }).join(`<span class="rpg-marker-sep">›</span>`)}</div>`;
  // A fala do chefe final nunca aparece na arena: a fala da variante
  // denuncia como o jogador chegou até ele ("o final verdadeiro espera",
  // "você chegou arrastando-se…"). Os outros monstros falam SÓ pela
  // provocação curta (#rpg-speech) — a fala longa do chefe (bossLine)
  // saiu da arena para o cartão do inimigo ficar mínimo: nome, vida,
  // uma linha curta. As regras vivem em "Como Jogar", não aqui.
  const skills = (window.RPG_SKILLS || []).map((s) => {
    const heroLevel = hero.heroLevel || 1;
    const locked = heroLevel < s.level;
    return `<button type="button" class="skill-btn${locked ? " locked" : ""}" data-skill="${s.id}" ${locked ? "disabled" : ""} title="${s.desc}">${s.icon} ${s.name}<span class="skill-cd"></span></button>`;
  }).join("");
  // Arena em DOIS painéis: o cartão do inimigo fica sozinho em #rpg-panel
  // e o cartão do herói, o combo e as habilidades vão para #rpg-hero-panel
  // — a frase (o campo de digitação) fica ENTRE os dois, colada abaixo do
  // inimigo. Antes era um painel só e a frase caía depois de tudo: o
  // herói e as habilidades ficavam entre o inimigo e a frase.
  p.innerHTML = `
    <div class="rpg-arena card rpg-enemy-card">
      ${markers}
      <div class="rpg-monster-side">
        <div class="rpg-monster-model idle${m.boss ? " boss" : ""}" aria-hidden="true">${model || `<span class="mm mm-emoji">${m.emoji}</span>`}</div>
        <div class="rpg-speech" id="rpg-speech"${monsterTaunt() ? "" : " hidden"}>${monsterTaunt()}</div>
        <div class="rpg-monster-name"><b>${m.boss && !r.waveMode ? "👑 " + displayMonsterName(r.worldId, m) : displayMonsterName(r.worldId, m)}</b> <span class="muted small">${r.waveMode ? `Onda ${r.wave}` : (m.boss ? "" : `Monstro ${r.monsterIdx + 1} de 4`)}</span> <span id="rpg-fury"></span></div>
        <div class="hpbar"><i id="rpg-monster-hp-fill"></i></div>
        <div class="small" id="rpg-monster-hp-text"></div>
      </div>
    </div>`;
  if (hp) hp.innerHTML = `
    <div class="rpg-arena card rpg-hero-block">
      <div class="rpg-hero-card">
        <div class="rpg-hero-head"><b>🧑 Herói Nv <span id="rpg-hero-level">${hero.heroLevel}</span></b></div>
        <div class="hpbar hpbar-hero"><i id="rpg-hero-hp-fill"></i></div>
        <div class="small" id="rpg-hero-hp-text"></div>
        <div class="rpg-seals" id="rpg-seals"></div>
      </div>
      <div class="combo-bar-wrap">
        <div class="small muted" id="rpg-combo-text"></div>
        <div class="combo-bar"><i id="rpg-combo-fill"></i></div>
      </div>
      <div class="fury-bar-wrap" id="rpg-fury-wrap">
        <div class="small" id="rpg-fury-text"></div>
        <div class="fury-bar"><i id="rpg-fury-fill"></i></div>
      </div>
      <div class="rpg-skills" id="rpg-skills">${skills}</div>
      <div class="small muted" id="rpg-skill-status" style="margin-top:6px"></div>
      <div class="small muted" style="margin-top:8px" id="rpg-damage-info"></div>
    </div>`;
  // Garante a ordem na tela: inimigo → frase → herói/habilidades.
  movePhraseBelowArena();
  (hp || p).querySelectorAll("[data-skill]").forEach((b) => b.addEventListener("click", () => useSkill(b.dataset.skill)));
  updateRpgPanel();
}
// Atualiza só números, barras e botões da arena — sem recriar o HTML.
function updateRpgPanel() {
  const r = game.rpg;
  if (!r || r.waitingReward) return;
  const p = $("#rpg-panel");
  if (!p || !p.dataset.battleKey) return;
  const m = monster();
  if (!m) return;
  const hero = state.hero || { heroLevel: 1, weaponLevel: 0, armorLevel: 0, gold: 0, potions: 0, bigPotions: 0 };
  const setText = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
  // Barras de preenchimento animam por transform: scaleX (GPU), nunca por
  // width — ver o CSS (.hpbar i, .combo-bar i, .fury-bar i).
  const setFill = (id, pct) => { const el = document.getElementById(id); if (el) el.style.transform = `scaleX(${Math.max(0, Math.min(100, pct)) / 100})`; };
  setFill("rpg-monster-hp-fill", (r.monsterHp / m.hp) * 100);
  setText("rpg-monster-hp-text", `${r.monsterHp}/${m.hp} · contra-ataque ${monsterDamage()}`);
  setFill("rpg-hero-hp-fill", (r.heroHp / maxHeroHp()) * 100);
  setText("rpg-hero-hp-text", `${r.heroHp}/${maxHeroHp()} de vida`);
  setText("rpg-hero-level", String(hero.heroLevel));
  const seals = $("#rpg-seals");
  if (seals) seals.innerHTML = `<span class="rpg-seal" title="Ouro do herói">🪙 ${hero.gold}<small>Ouro</small></span><span class="rpg-seal" title="Poções">🧪 ${hero.potions}<small>Poção</small></span><span class="rpg-seal" title="Poções grandes">🧪✨ ${hero.bigPotions || 0}<small>Poção G</small></span><span class="rpg-seal" title="Nível da arma">⚔️ ${hero.weaponLevel}<small>Arma</small></span><span class="rpg-seal" title="Nível da armadura">🛡️ ${hero.armorLevel}<small>Armadura</small></span>`;
  const comboInCycle = r.combo % 12;
  const comboPct = r.combo > 0 && comboInCycle === 0 ? 100 : (comboInCycle / 12) * 100;
  setText("rpg-combo-text", `Combo ${r.combo} · ${r.combo > 0 && comboInCycle === 0 ? "💥 CRÍTICO!" : `crítico em ${12 - comboInCycle}`}`);
  setFill("rpg-combo-fill", comboPct);
  // Fúria: vida abaixo de 25% → +50% de dano por letra.
  const furyEl = $("#rpg-fury");
  if (furyEl) furyEl.innerHTML = r.heroHp < maxHeroHp() * 0.25 ? `<span class="fury-badge">🔥 FÚRIA +50% de dano</span>` : "";
  // Barra de Fúria: enche a cada acerto (ver heroAttack); quando a vida
  // cai abaixo de 25% ela vira o estado ativo — +50% de dano por letra —
  // com barra e texto em vermelho pulsante, impossível não ver.
  const furyActive = r.heroHp < maxHeroHp() * 0.25;
  const furyPct = Math.max(0, Math.min(100, r.fury || 0));
  const furyWrap = $("#rpg-fury-wrap");
  if (furyWrap) furyWrap.classList.toggle("fury-active", furyActive);
  setFill("rpg-fury-fill", furyPct);
  // Fúria em uma linha curta: só o número (ou o estado ativo). A regra
  // ("enche a cada acerto; ativa com a vida abaixo de 25%") vive em
  // "Como Jogar", não na arena.
  setText("rpg-fury-text", furyActive ? "🔥 FÚRIA +50% de dano" : `Fúria ${furyPct}%`);
  // Habilidades: tempo de recarga visível no botão; travadas mostram o nível.
  const now = Date.now();
  const heroLevel = hero.heroLevel || 1;
  let active = [];
  if (r.doubleLeft > 0) active.push(`⚔️ Golpe Duplo ×2 · ${r.doubleLeft} letras`);
  if (r.shield) active.push("🛡️ Escudo ativo");
  // Os botões de habilidade vivem no painel do herói (#rpg-hero-panel),
  // depois da frase — não dentro de #rpg-panel.
  document.querySelectorAll("#rpg-hero-panel [data-skill]").forEach((b) => {
    const skill = (window.RPG_SKILLS || []).find((s) => s.id === b.dataset.skill);
    if (!skill) return;
    const cd = b.querySelector(".skill-cd");
    if (heroLevel < skill.level) {
      b.disabled = true;
      b.classList.add("locked");
      if (cd) cd.textContent = `Herói Nv ${skill.level}`;
      return;
    }
    b.classList.remove("locked");
    const readyAt = r.cooldowns[skill.id] || 0;
    const left = Math.ceil((readyAt - now) / 1000);
    if (left > 0) { b.disabled = true; if (cd) cd.textContent = `${left}s`; }
    else { b.disabled = false; if (cd) cd.textContent = ""; }
    b.classList.toggle("active-skill", (skill.id === "duplo" && r.doubleLeft > 0) || (skill.id === "escudo" && r.shield));
  });
  setText("rpg-skill-status", active.join(" · "));
  // Só o fato (dano por letra); as regras de crítico e do bônus por
  // completar a frase vivem em "Como Jogar", não na arena.
  setText("rpg-damage-info", `Dano/letra: ${heroDamage()}${r.heroHp < maxHeroHp() * 0.25 ? " 🔥 +" + Math.round(heroDamage() * 0.5) : ""}`);
}
function updateRewardHeroDisplays() {
  const r = game.rpg;
  if (!r) return;
  const hpText = $("#reward-hero-hp-text");
  if (hpText) hpText.textContent = `${r.heroHp}/${maxHeroHp()}`;
  const healedText = $("#reward-healed-text");
  if (healedText) healedText.textContent = `(+${r.rewardHealed || 0} recuperados)`;
  const hpFill = $("#reward-hero-hp-fill");
  if (hpFill) hpFill.style.transform = `scaleX(${r.heroHp / maxHeroHp()})`;
  const goldEl = $("#reward-gold");
  if (goldEl && state.hero) goldEl.textContent = `${state.hero.gold} 🪙`;
  const potCount = $("#reward-potions");
  if (potCount && state.hero) potCount.textContent = String(state.hero.potions);
  const potBigCount = $("#reward-potions-big");
  if (potBigCount && state.hero) potBigCount.textContent = String(state.hero.bigPotions || 0);
  const pot = $("#btn-use-potion");
  if (pot && state.hero) {
    const n = state.hero.potions || 0;
    pot.textContent = n > 0 ? `🧪 Usar poção (+30 vida) — ${n} disponível(is)` : "🧪 Sem poções — compre na loja abaixo";
    pot.disabled = n <= 0;
  }
  const potBig = $("#btn-use-potion-big");
  if (potBig && state.hero) {
    const n = state.hero.bigPotions || 0;
    potBig.textContent = n > 0 ? `🧪✨ Usar poção grande (+60 vida) — ${n} disponível(is)` : "🧪✨ Sem poções grandes — compre na loja abaixo";
    potBig.disabled = n <= 0;
  }
}

// Atualiza TODOS os mostradores de ouro, poções e herói a partir do estado
// fresco do herói, depois de qualquer compra ou uso de poção: a loja da
// tela inicial, a das Configurações, a loja aberta na recompensa, os selos
// da arena e o resumo do herói no Progresso. Antes, cada loja atualizava
// só a si mesma — a loja que não foi usada ficava com ouro/poções antigos
// (a da recompensa mostrava 40 🪙 / 0 poções depois de comprar 1 poção).
async function refreshHeroDisplays() {
  if (state.user) {
    try {
      const h = await api("/api/hero");
      state.hero = h;
      if (h.bonuses) state.heroBonuses = h.bonuses;
    } catch { /* usa o estado atual */ }
  }
  updateRewardHeroDisplays();
  if (game.rpg && !game.rpg.waitingReward) updateRpgPanel();
  // Se a loja estiver aberta no modal, o conteúdo dela é refeito também —
  // sem recriar a tela de recompensa que está por baixo (F10).
  const shopModal = $("#shop-modal");
  if (shopModal && shopModal.classList.contains("show")) await renderShopModalBody();
  await renderHomeShop();
  await renderShop();
  await renderHeroSummary();
  await renderHeroInventory();
}

async function onMonsterDefeated() {
  const r = game.rpg;
  if (!r || r.waitingReward) return; // uma recompensa por monstro
  const killIndex = r.monsterIdx + 1;
  const m = monster();
  const world = worldById(r.worldId);
  const isBoss = !!m.boss;
  const isFinalBoss = r.worldId === "castelo" && isBoss;
  r.monstersDefeated++;
  r.waitingReward = true;
  // Meta diária: a batalha vencida conta 1 na hora — com conta ou sem.
  // O fim da aventura não soma de novo (ver endGame); goalCounted marca
  // quantas batalhas desta jornada já contaram. Vale mesmo se o crédito
  // da recompensa falhar depois: o monstro caiu, a vitória é real.
  noteMatchPlayedToday();
  r.goalCounted = (r.goalCounted || 0) + 1;
  // Trava de entrada também na campanha (antes só existia nas ondas):
  // letras digitadas no instante da morte — ou devolvidas atrasadas pelo
  // IME ao recuperar o foco — não podem cair na próxima batalha. A trava
  // só solta depois da contagem da próxima batalha (ver showPrematch).
  game.inputLocked = true;
  game.composing = false;
  game.paused = true; // o tempo fica pausado na tela de recompensa
  freezeTimer();
  playBattleSound("victory");
  clearFocusDim(); // luta encerrada: a interface volta inteira
  phraseEl.style.display = "none";
  input.style.display = "none";
  // Nada da frase pode sobrar no campo nem ficar focado na tela de recompensa.
  input.blur();
  clearCapture();
  hideTypeHint();
  const pauseBtn = $("#btn-pause");
  if (pauseBtn) { pauseBtn.disabled = true; pauseBtn.textContent = "⏸ Pausar"; }
  // Animação de derrota: o monstro cai e some antes da tela de recompensa.
  const modelEl = document.querySelector(".rpg-monster-model");
  if (modelEl) { modelEl.classList.remove("idle", "hit", "lunge"); modelEl.classList.add("defeated"); }
  const rewardShownAt = Date.now();
  // Estatísticas DESTA luta, antes de zerar para o próximo monstro.
  r.lastKill = { monster: m.name, damage: r.killDamage, crits: r.killCrits, biggestCombo: r.killBiggestCombo };
  // Precisão DESTA batalha (o servidor faz a média por batalha para o destino).
  const battleTotal = r.battleCorrect + r.battleErrors;
  const battleAcc = battleTotal ? Math.round((r.battleCorrect / battleTotal) * 100) : 100;
  // Impecável: o chefe caiu sem nenhum erro E sem o herói levar dano
  // (vida cheia a batalha inteira) — é o que desbloqueia "Mundo Impecável".
  const flawless = isBoss && r.killErrors === 0 && r.minLifeFrac >= 1;
  // Crédito IMEDIATO da recompensa: o ouro/XP entram agora, para poder
  // gastar na loja entre as lutas — e sair daqui não perde o que já ganhou.
  const fallback = worldKillReward(r.worldId, killIndex);
  let xp = fallback.xp;
  let gold = fallback.gold;
  let creditNote = "";
  let loot = null;
  let lootKnown = false; // o servidor disse se houve loot (null = nenhum)
  let newAchievements = [];
  let ending = null;
  const levelBefore = (state.hero && state.hero.heroLevel) || 1;
  const maxHpBefore = maxHeroHp();
  // Teclas com erro DESTA batalha (só o que ainda não foi registrado): vão
  // no corpo da recompensa para o servidor registrar junto com o crédito —
  // e, para o convidado, entram no perfil local agora. Se a aventura for
  // abandonada depois, esta batalha já está contada no Progresso.
  const battleKeys = computeUnmergedErrorKeys();
  let keysRecorded = false; // as teclas desta batalha já entraram no progresso
  if (state.user) {
    try {
      const res = await api("/api/rpg/reward", "POST", {
        adventureId: r.adventureId, worldId: r.worldId, killIndex, monster: m.name,
        flawless, minLife: r.minLifeFrac, potionsUsed: loadConduct().potionsUsed, accuracy: battleAcc,
        errorKeys: battleKeys, date: todayStr(), // dia local do jogador — o teto diário e a meta usam ele
      });
      keysRecorded = true;
      xp = res.xp ?? xp;
      gold = res.gold ?? gold;
      state.hero = Object.assign({}, state.hero, {
        gold: res.goldTotal ?? (state.hero ? state.hero.gold : 0),
        heroLevel: res.heroLevel ?? (state.hero ? state.hero.heroLevel : 1),
        heroXp: res.heroXp ?? (state.hero ? state.hero.heroXp : 0),
      });
      if ("loot" in res) { loot = res.loot; lootKnown = true; }
      if (Array.isArray(res.newAchievements)) newAchievements = res.newAchievements;
      if (res.destiny) state.rpgDestiny = res.destiny;
      if (res.ending) ending = res.ending;
      if (res.worldCompleted) completeWorldLocal(r.worldId);
    } catch (e) {
      if (e.status === 409) {
        // Já creditado antes (repetição da mesma aventura): vale a fórmula;
        // busca os totais atuais do herói no servidor. As teclas desta
        // batalha já entraram no progresso no primeiro crédito.
        keysRecorded = true;
        try { state.hero = await api("/api/hero"); } catch { /* segue com os valores locais */ }
      } else if (e.status === 429) {
        gold = 0;
        creditNote = `Limite diário de ouro atingido (${RPG_DAILY_GOLD_CAP} 🪙/dia) — o ouro do herói desta vitória não foi creditado.`;
        // Sem crédito, sem registro: as teclas ficam para o fim da aventura.
      } else {
        // 400 = o servidor recusou antes de qualquer registro; qualquer
        // outro erro pode ter creditado sem a resposta chegar — marca para
        // não contar duas vezes no fim da aventura.
        if (e.status !== 400) keysRecorded = true;
        // Servidor sem o contrato RPG 2.0 (ou fora do ar): crédito local,
        // com os mesmos valores, para a recompensa nunca se perder.
        const gh = Object.assign({}, loadGuestHero(), state.hero || {});
        gh.gold = (gh.gold || 0) + gold;
        addHeroXp(gh, xp);
        state.hero = gh;
        if (state.user) creditNote = "Recompensa guardada neste aparelho (o servidor não confirmou) — ela vale para esta sessão.";
      }
    }
  } else {
    const gh = loadGuestHero();
    gh.gold += gold;
    addHeroXp(gh, xp);
    saveGuestHero(gh);
    state.hero = Object.assign({}, state.hero, gh);
    recordGuestBattle("rpg", battleKeys);
    keysRecorded = true;
  }
  if (keysRecorded) markErrorKeysMerged(battleKeys);
  // Conduta desta batalha (local; o servidor soma a dele no /api/rpg/reward).
  recordKillConduct(r.minLifeFrac, battleAcc);
  // Loot local quando o servidor não respondeu sobre loot.
  if (!lootKnown) {
    loot = rollLocalLoot(isBoss);
    if (loot) addLootToInventory(loot);
  } else if (loot) {
    addLootToInventory(loot);
  }
  // Conquistas de chefe/loot para o convidado (com conta, vêm do servidor
  // em res.newAchievements e já aparecem na tela de recompensa).
  if (!state.user) {
    const ga = checkGuestRpgAchievements({ isBoss, flawless, loot });
    if (ga.length) newAchievements = newAchievements.concat(ga);
  }
  r.adventureXp += xp;
  r.adventureGold += gold;
  // Vida recuperada na hora da recompensa (+10, até o máximo). Guarda o
  // valor DE FATO recuperado (pode ser menor que 10 perto da vida máxima):
  // a tela de recompensa mostra esse total, e cada poção usada nela soma
  // a cura real ao mesmo total — o texto nunca fica desatualizado.
  const hpBeforeKillHeal = r.heroHp;
  r.heroHp = Math.min(maxHeroHp(), r.heroHp + RPG_KILL_HEAL);
  r.rewardHealed = r.heroHp - hpBeforeKillHeal;
  // Subida de nível do herói (P2c): celebrada na tela de recompensa.
  const levelAfter = (state.hero && state.hero.heroLevel) || 1;
  const maxHpAfter = maxHeroHp();
  const leveledUp = levelAfter > levelBefore;
  if (leveledUp) playBattleSound("levelup");
  if (!game.running || game.rpg !== r) return; // o jogador saiu no meio do crédito
  // A tela de recompensa só aparece depois da animação de derrota (650ms).
  const wait = Math.max(0, 650 - (Date.now() - rewardShownAt));
  await new Promise((res) => setTimeout(res, wait));
  if (!game.running || game.rpg !== r) return;
  // Guarda a jornada para a próxima batalha (mesma aventura, mesma vida).
  state.rpgRun = {
    worldId: r.worldId, monsterIdx: r.monsterIdx + 1, adventureId: r.adventureId,
    heroHp: r.heroHp, defeated: r.monstersDefeated,
    damageDealt: r.damageDealt, biggestCombo: r.biggestCombo,
    adventureXp: r.adventureXp, adventureGold: r.adventureGold,
    goalCounted: r.goalCounted || 0,
  };
  if (isBoss) completeWorldLocal(r.worldId);
  else setWorldProgress(r.worldId, r.monsterIdx + 1);
  const next = r.enemies[r.monsterIdx + 1];
  const p = $("#rpg-panel");
  // A recompensa substitui a arena: o bloco do herói some junto (antes
  // ele vivia dentro do mesmo painel e sumia com ele).
  const hp = $("#rpg-hero-panel");
  if (hp) hp.innerHTML = "";
  const last = r.monsterIdx === r.enemies.length - 1;
  const hero = state.hero || { gold: 0, potions: 0, bigPotions: 0 };
  const kill = r.lastKill;
  const rarity = loot ? (window.RPG_LOOT_RARITY || {})[loot.rarity] : null;
  const nextIsBoss = next && next.boss;
  const nextIsFinal = !!next && isFinalBossMonster(r.worldId, next);
  p.innerHTML = `
    <div class="card highlight reward-enter" style="text-align:center">
      <h2>🎉 Monstro derrotado: ${displayMonsterName(r.worldId, m)}!</h2>
      ${leveledUp ? `<div class="levelup-banner"><div class="lvl-title">🎉 Nível UP! Herói Nv ${levelAfter}</div><div class="small">Sua vida máxima subiu de ${maxHpBefore} para ${maxHpAfter}!</div></div>` : ""}
      <div class="stats">
        <div class="stat"><b>+${xp} XP</b><span>XP do herói</span></div>
        <div class="stat"><b>+${gold} 🪙</b><span>Ouro do herói</span></div>
        <div class="stat"><b>${battleAcc}%</b><span>Precisão nesta luta</span></div>
      </div>
      <details class="res-details"><summary>Ver detalhes</summary>
        <div class="stats">
          <div class="stat"><b>${kill.damage}</b><span>Dano nesta luta</span></div>
          <div class="stat"><b>${kill.crits}</b><span>Críticos</span></div>
          <div class="stat"><b>${kill.biggestCombo}</b><span>Maior combo</span></div>
        </div>
      </details>
      ${loot ? `<p class="loot-line">🎁 Saque: <span class="loot-rarity-${String(loot.rarity).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")}" style="color:${rarity ? rarity.color : "inherit"}">${loot.name} (${rarity ? rarity.label : loot.rarity})</span></p><p class="small muted">${lootBonusText(loot)} · veja no Inventário do herói, no Progresso.</p>` : ""}
      ${newAchievements.length ? `<p class="small" style="margin-top:8px">🏆 Conquista desbloqueada: ${newAchievements.map((a) => a.name || a).join(", ")}</p>` : ""}
      <div class="reward-hero">
        <div class="small muted">Sua vida: <b id="reward-hero-hp-text">${r.heroHp}/${maxHeroHp()}</b> <span class="ok" id="reward-healed-text">(+${r.rewardHealed} recuperados)</span></div>
        <div class="hpbar hpbar-hero"><i id="reward-hero-hp-fill" style="transform:scaleX(${(r.heroHp / maxHeroHp())})"></i></div>
        <p class="small muted">Ouro do herói: <b id="reward-gold">${hero.gold} 🪙</b> · Poções: <b id="reward-potions">${hero.potions}</b> · Poções grandes: <b id="reward-potions-big">${hero.bigPotions || 0}</b></p>
      </div>
      ${creditNote ? `<p class="small" style="color:var(--gold)">${creditNote}</p>` : ""}
      ${next ? `
      <div class="card rpg-next-card">
        <div class="rpg-medallion small" aria-hidden="true">${next.emoji}</div>
        <div><b>${nextIsFinal ? "👑 Chefe Final" : nextIsBoss ? "👑 Chefe" : "Próximo oponente: " + displayMonsterName(r.worldId, next)}</b><div class="small muted">${nextIsFinal ? "O último guardião do castelo aguarda você." : `Vida ${next.hp} · contra-ataque ${counterattackText(next.damage)}`}</div></div>
      </div>` : `<p class="muted">Você venceu todos os monstros de ${world ? world.name : "este mundo"}!</p>`}
      <div class="row" style="justify-content:center; margin-top:12px">
        ${!last ? `<button class="btn" id="btn-continue">⚔️ Continuar batalhando</button>` : `<button class="btn" id="btn-continue">🏆 Ver resultado final</button>`}
        <button class="btn ghost" id="btn-use-potion" ${(hero.potions || 0) > 0 ? "" : "disabled"}>${(hero.potions || 0) > 0 ? `🧪 Usar poção (+30 vida) — ${hero.potions} disponível(is)` : "🧪 Sem poções — compre na loja abaixo"}</button>
        <button class="btn ghost" id="btn-use-potion-big" ${(hero.bigPotions || 0) > 0 ? "" : "disabled"}>${(hero.bigPotions || 0) > 0 ? `🧪✨ Usar poção grande (+60 vida) — ${hero.bigPotions} disponível(is)` : "🧪✨ Sem poções grandes — compre na loja abaixo"}</button>
        <button class="btn ghost" id="btn-rpg-shop">🛒 Loja do herói</button>
      </div>
    </div>`;
  // O final desta jornada (só no mundo 3, com o chefe final) viaja até a
  // tela de vitória em game.rpg.ending.
  if (isFinalBoss) r.ending = ending || (getDestiny().path === "heroi" ? "verdadeiro" : "sobrevivente");
  $("#btn-continue").addEventListener("click", () => {
    const btn = $("#btn-continue");
    if (!btn || btn.disabled) return; // segundo toque ignorado: um só avanço
    // Resposta imediata ao toque: o botão mostra que foi pressionado na
    // hora, antes de qualquer trabalho — a tela final aparece sem esperar
    // a rede (endGame mostra o resultado primeiro e salva em segundo plano).
    btn.disabled = true;
    btn.classList.add("pressed");
    if (last) btn.textContent = "⏳ Abrindo resultado…";
    r.waitingReward = false;
    game.paused = false;
    resumeTimer(); // retoma do ponto congelado — nunca zera o acumulado
    const pb = $("#btn-pause");
    if (pb) { pb.disabled = false; pb.textContent = "⏸ Pausar"; }
    phraseEl.style.display = "block";
    input.style.display = "block";
    if (last) { state.rpgRun = null; return endGame(); }
    startGame("rpg", { worldId: r.worldId, monsterIdx: r.monsterIdx + 1 });
  });
  const bindPotion = (btnId, type) => {
    const pot = $(btnId);
    if (!pot) return;
    pot.addEventListener("click", async () => {
      if (pot.disabled) return;
      pot.disabled = true; // evita duplo clique enquanto processa
      try {
        let healed = type === "grande" ? POTION_BIG_HEAL : POTION_HEAL;
        if (state.user) {
          const res = await api("/api/hero/potion", "POST", { type, adventureId: r.adventureId });
          healed = res.healed ?? healed;
          state.hero.potions = res.potions;
          state.hero.bigPotions = res.bigPotions;
        } else {
          const gh = loadGuestHero();
          if (type === "grande") {
            if (!gh.bigPotions) throw new Error("Você não tem Poções Grandes.");
            gh.bigPotions -= 1;
            state.hero.bigPotions = gh.bigPotions;
          } else {
            if (!gh.potions) throw new Error("Você não tem poções.");
            gh.potions -= 1;
            state.hero.potions = gh.potions;
          }
          saveGuestHero(gh);
        }
        // Cada poção usada conta na conduta (decide o destino do jogador).
        recordPotionConduct();
        const hpBeforePotion = r.heroHp;
        r.heroHp = Math.min(maxHeroHp(), r.heroHp + healed);
        // A cura real da poção (limitada pela vida máxima) soma ao total
        // recuperado desta tela de recompensa — o texto "(+N recuperados)"
        // passa a refletir a vida de fato recuperada, não só o +10 do abate.
        r.rewardHealed = (r.rewardHealed || 0) + (r.heroHp - hpBeforePotion);
        // Atualiza TODOS os mostradores (recompensa, loja aberta, selos,
        // lojas da Início/Configurações e resumo do herói) — não só a tela
        // de recompensa: a loja aberta antes mostrava a poção antiga.
        await refreshHeroDisplays();
        showToast(`Poção usada! Vida: ${r.heroHp}/${maxHeroHp()}`);
      } catch (e) { alert(e.message); await refreshHeroDisplays(); }
    });
  };
  bindPotion("#btn-use-potion", "normal");
  bindPotion("#btn-use-potion-big", "grande");
  const shop = $("#btn-rpg-shop");
  if (shop) shop.addEventListener("click", () => openShopModal());
}

// ---------- Ondas Infinitas ----------
// Monstros sem fim, um atrás do outro, cada onda mais forte: a vida cresce
// 22% por onda e o dano sobe a cada 3 ondas. Não há economia de herói nas
// ondas (o servidor só registra a melhor onda); a recompensa é o XP da
// conta ao fim, registrado em /api/saveResult como modo "ondas".
function waveMonster(wave) {
  const base = [];
  for (const w of window.RPG_WORLDS || []) for (const e of w.enemies) if (!e.boss) base.push(e);
  const src = base[(wave - 1) % base.length] || { name: "Rato da Caverna", hp: 600, damage: 7, emoji: "🐀", model: "rato", lines: [] };
  return {
    id: "onda-" + wave, name: src.name, hp: Math.round(src.hp * (1 + 0.22 * (wave - 1))),
    damage: src.damage + Math.floor((wave - 1) / 3), emoji: src.emoji, model: src.model,
    lines: src.lines || [],
  };
}
function initWaves() {
  game.rpg = {
    adventureId: newAdventureId(), waveMode: true, wave: 1,
    monster: waveMonster(1), monsterHp: waveMonster(1).hp, heroHp: maxHeroHp(),
    combo: 0, crits: 0, damageDealt: 0, biggestCombo: 0, monstersDefeated: 0,
    // Meta diária: quantas ondas desta corrida já contaram na meta
    // (onWaveDefeated soma 1 por onda; o fim da corrida só soma se for 0).
    goalCounted: 0,
    waitingReward: false,
    killDamage: 0, killCrits: 0, killBiggestCombo: 0, lastKill: null,
    adventureXp: 0, adventureGold: 0, charDamage: [], charCrit: [],
    // Provocação: começa vazia e só aparece depois de um erro real (ver
    // showMonsterTaunt). As falas possíveis ficam em tauntLines.
    tauntLines: (waveMonster(1).lines && waveMonster(1).lines.length ? waveMonster(1).lines : ["Vou acabar com você!"]),
    speech: "",
    minLifeFrac: 1, battleCorrect: 0, battleErrors: 0, killErrors: 0,
    doubleLeft: 0, shield: false, cooldowns: {},
    // Fúria: 0–100, enche a cada acerto (ver heroAttack). O bônus de +50%
    // de dano só entra quando a vida cai abaixo de 25% (ver updateRpgPanel).
    fury: 0,
  };
  renderRpgPanel();
}
async function onWaveDefeated() {
  const r = game.rpg;
  if (!r || r.waitingReward) return;
  r.waitingReward = true;
  // PORTÃO DA ONDA (4ª tentativa — as três baseadas em tempo falharam ao
  // vivo, de forma intermitente): a partir daqui, e até o fim da contagem
  // da próxima onda, NENHUMA tecla vale, e NÃO há avanço automático. A
  // próxima onda só começa quando o jogador toca em "Continuar" no
  // interstitial (showWaveGate) e depois em "Iniciar" (showPrematch com
  // unlockDirect). A trava fica ligada o tempo todo; qualquer liberação
  // por drenagem pendente é cancelada e invalidada (nada pode soltar a
  // trava no meio do portão). O campo é esvaziado, perde o foco e some da
  // tela junto com a frase — sem campo focado, o teclado do celular nem
  // tem onde entregar as letras digitadas no instante da morte.
  game.inputLocked = true;
  cancelPendingInputUnlock();
  game.composing = false;
  game.paused = true;
  freezeTimer();
  playBattleSound("victory");
  clearFocusDim(); // luta encerrada: a interface volta inteira
  // Nada da frase pode sobrar no campo nem ficar focado no portão: as
  // letras digitadas enquanto o monstro morria seriam aplicadas à frase
  // da próxima onda (vazamento entre ondas). Igual ao caminho da campanha
  // (onMonsterDefeated): descarta a entrada pendente na hora da morte —
  // tirar o foco também solta o teclado do celular, que senão poderia
  // devolver as letras guardadas nele — e setPhrase() limpa de novo ao
  // trocar a frase.
  phraseEl.style.display = "none";
  input.style.display = "none";
  input.blur();
  clearCapture();
  hideTypeHint();
  const pauseBtn = $("#btn-pause");
  if (pauseBtn) { pauseBtn.disabled = true; pauseBtn.textContent = "⏸ Pausar"; }
  const wave = r.wave;
  r.monstersDefeated++;
  // Meta diária: a onda vencida conta 1 na hora — com conta ou sem. O fim
  // da corrida não soma de novo (ver endGame); goalCounted marca quantas
  // ondas desta corrida já contaram. Vale mesmo se o registro da onda
  // falhar depois: a onda caiu, a vitória é real.
  noteMatchPlayedToday();
  r.goalCounted = (r.goalCounted || 0) + 1;
  const modelEl = document.querySelector(".rpg-monster-model");
  if (modelEl) { modelEl.classList.remove("idle", "hit", "lunge"); modelEl.classList.add("defeated"); }
  // Teclas com erro DESTA onda (só o que ainda não foi registrado): vão no
  // corpo do registro da onda — e, para o convidado, entram no perfil local
  // agora. Se a corrida for abandonada depois, esta onda já está contada.
  const waveKeys = computeUnmergedErrorKeys();
  // C2 — crédito da recompensa da onda (WAVE_REWARD: 50 🪙 / 60 XP, como
  // um abate comum da caverna): antes, a onda vencida não creditava nada
  // — nem no servidor nem para o convidado — e o ouro sumia. Com conta,
  // o servidor credita e devolve os totais; sem conta, o crédito é local.
  // Se a rede falhar, o crédito local vale (mesmo padrão da campanha) e
  // o portão avisa — a recompensa nunca se perde.
  let gold = WAVE_REWARD.gold;
  let xp = WAVE_REWARD.xp;
  let creditNote = "";
  if (state.user) {
    try {
      const res = await api("/api/rpg/wave", "POST", { adventureId: r.adventureId, wave, errorKeys: waveKeys, date: todayStr() }); // date: dia local do jogador — a meta usa ele
      if (typeof res.bestWave === "number") state.bestWave = res.bestWave;
      gold = res.gold ?? 0;
      xp = res.xp ?? 0;
      if (typeof res.goldTotal === "number") {
        state.hero = Object.assign({}, state.hero, {
          gold: res.goldTotal,
          heroLevel: res.heroLevel ?? (state.hero ? state.hero.heroLevel : 1),
          heroXp: res.heroXp ?? (state.hero ? state.hero.heroXp : 0),
        });
      }
      if (res.capHit) {
        gold = 0;
        creditNote = `Limite diário de ouro atingido (${RPG_DAILY_GOLD_CAP} 🪙/dia) — o ouro do herói desta vitória não foi creditado.`;
      }
      if (Array.isArray(res.newAchievements) && res.newAchievements.length) {
        showToast(`🏆 Conquista desbloqueada: ${res.newAchievements.map((a) => a.name || a).join(", ")}`);
      }
    } catch {
      // Servidor fora do ar (ou sem o contrato de ondas): crédito local,
      // com os mesmos valores, para a recompensa nunca se perder.
      const gh = Object.assign({}, loadGuestHero(), state.hero || {});
      gh.gold = (gh.gold || 0) + gold;
      addHeroXp(gh, xp);
      state.hero = gh;
      creditNote = "Recompensa guardada neste aparelho (o servidor não confirmou) — ela vale para esta sessão.";
    }
  } else {
    const gh = loadGuestHero();
    gh.gold += gold;
    addHeroXp(gh, xp);
    saveGuestHero(gh);
    state.hero = Object.assign({}, state.hero, gh);
    recordGuestBattle("ondas", waveKeys);
  }
  r.adventureGold += gold;
  // Marcado mesmo se a rede falhou: se o servidor registrou sem a resposta
  // chegar, o fim da corrida não contaria as teclas de novo.
  markErrorKeysMerged(waveKeys);
  saveGuestBestWave(wave);
  if (!state.user) {
    state.bestWave = loadGuestBestWave();
    // Conquista de onda 10 para o convidado (com conta, vem do servidor).
    const ga = checkGuestWaveAchievements(state.bestWave);
    if (ga.length) showToast(`🏆 Conquista desbloqueada: ${ga.map((a) => a.name).join(", ")}`);
  }
  // A tela do portão só aparece depois da animação de derrota (700 ms).
  await new Promise((res) => setTimeout(res, 700));
  if (!game.running || game.rpg !== r) return;
  // Fôlego de +5 de vida pela onda vencida (antes era dado na hora do
  // avanço automático): entra agora, para o portão mostrar a vida real
  // com que o herói vai para a próxima onda.
  r.heroHp = Math.min(maxHeroHp(), r.heroHp + 5);
  showWaveGate(r, wave, { gold, creditNote });
}
// ---------- portão entre ondas (vazamento entre ondas, 4ª tentativa) ----------
// Interstitial compacto no lugar da arena: onda vencida, vida do herói,
// ondas vencidas e precisão da onda — e UM botão, "Continuar". Enquanto
// ele está na tela, a frase e o campo de captura estão escondidos, o campo
// está sem foco e a trava de entrada está ligada: qualquer tecla que chegue
// (inclusive texto que o IME devolva atrasado) é drenada pelos handlers de
// entrada e nunca rearma liberação nenhuma (ver noteStaleInput). A próxima
// onda só existe depois do toque em Continuar — não há corrida aqui, porque
// não há avanço automático nem liberação por tempo.
function showWaveGate(r, wave, reward) {
  const p = $("#rpg-panel");
  const hp = $("#rpg-hero-panel");
  if (hp) hp.innerHTML = "";
  const battleTotal = r.battleCorrect + r.battleErrors;
  const battleAcc = battleTotal ? Math.round((r.battleCorrect / battleTotal) * 100) : 100;
  // C2: o portão mostra a recompensa da onda (ouro ganho e total do herói),
  // como a tela de recompensa da campanha — antes, a vitória na onda não
  // mostrava ouro nenhum.
  const gold = reward ? (reward.gold || 0) : 0;
  const creditNote = reward ? (reward.creditNote || "") : "";
  const heroGold = (state.hero && state.hero.gold) || 0;
  p.innerHTML = `
    <div class="card highlight reward-enter" style="text-align:center">
      <h2>🌊 Onda ${wave} vencida!</h2>
      <div class="stats">
        <div class="stat"><b>${r.heroHp}/${maxHeroHp()}</b><span>Sua vida</span></div>
        <div class="stat"><b>${r.monstersDefeated}</b><span>Ondas vencidas</span></div>
        <div class="stat"><b>${battleAcc}%</b><span>Precisão nesta onda</span></div>
        <div class="stat"><b>+${gold} 🪙</b><span>Ouro do herói</span></div>
      </div>
      <p class="small muted">Ouro do herói: <b>${heroGold} 🪙</b></p>
      ${creditNote ? `<p class="small" style="color:var(--gold)">${creditNote}</p>` : ""}
      <p class="muted">Respire — a próxima onda só começa quando você tocar em Continuar.</p>
      <div class="row" style="justify-content:center; margin-top:12px">
        <button class="btn" id="btn-wave-continue">🌊 Continuar — onda ${wave + 1}</button>
      </div>
    </div>`;
  delete p.dataset.battleKey; // a arena é reconstruída na próxima onda
  $("#btn-wave-continue").addEventListener("click", () => {
    const btn = $("#btn-wave-continue");
    if (!btn || btn.disabled) return; // segundo toque ignorado: uma só onda por toque
    btn.disabled = true;
    startNextWave(r);
  });
}
// Avanço para a próxima onda, SÓ pelo toque em Continuar no portão: monta
// o monstro da onda seguinte, mostra a arena e a frase nova e abre a
// pré-partida (botão Iniciar + contagem 3-2-1, como no começo da partida).
// O relógio total NÃO zera (keepTimer) e a trava só solta no fim da
// contagem (unlockDirect) — nunca por drenagem. Os contadores de erro da
// nova onda já foram zerados aqui, antes de qualquer tecla valer.
function startNextWave(r) {
  if (!game.running || game.rpg !== r) return;
  cancelPendingInputUnlock();
  r.wave++;
  r.monster = waveMonster(r.wave);
  r.monsterHp = r.monster.hp;
  r.tauntLines = (r.monster.lines && r.monster.lines.length ? r.monster.lines : ["Vou acabar com você!"]);
  r.speech = ""; // nova onda, novo monstro: sem provocação até o primeiro erro
  r.combo = 0; r.killDamage = 0; r.killCrits = 0; r.killBiggestCombo = 0;
  r.minLifeFrac = 1; r.battleCorrect = 0; r.battleErrors = 0; r.killErrors = 0;
  r.waitingReward = false;
  game.paused = false;
  resumeTimer(); // retoma do ponto congelado — o tempo total da partida não zera entre ondas
  phraseEl.style.display = "block";
  input.style.display = "block";
  renderRpgPanel();
  setPhrase(nextPhraseForMode());
  updateHud();
  showPrematch("ondas", { keepTimer: true, unlockDirect: true });
}
// ---------- Loja do herói (compartilhada: Configurações, Início e recompensa) ----------
function shopItemsHtml(h) {
  const shop = (h && h.shop) || SHOP_COSTS;
  const cost = (arr, lvl) => lvl >= 4 ? "MÁX" : arr[lvl] + " 🪙";
  const wl = h.weaponLevel || 0, al = h.armorLevel || 0;
  return `
    <p>Ouro do herói: <b class="shop-gold">${h.gold} 🪙</b> · Poções: <b>${h.potions}</b> · Poções grandes: <b>${h.bigPotions || 0}</b> · Arma: <b>nível ${wl}</b> · Armadura: <b>nível ${al}</b></p>
    <div class="shop-item"><div><b>⚔️ Arma nível ${wl + 1}</b><div class="small muted">+1 de dano por letra</div></div><button class="btn small" data-buy="weapon" ${wl >= 4 || h.gold < (shop.weapon[wl] ?? 9999) ? "disabled" : ""}>Comprar — ${cost(shop.weapon, wl)}</button></div>
    <div class="shop-item"><div><b>🛡️ Armadura nível ${al + 1}</b><div class="small muted">Reduz o dano do contra-ataque do monstro em 1 por nível</div></div><button class="btn small" data-buy="armor" ${al >= 4 || h.gold < (shop.armor[al] ?? 9999) ? "disabled" : ""}>Comprar — ${cost(shop.armor, al)}</button></div>
    <div class="shop-item"><div><b>🧪 Poção</b><div class="small muted">Recupera 30 de vida entre as lutas</div></div><button class="btn small" data-buy="potion" ${h.gold < shop.potion ? "disabled" : ""}>Comprar — ${shop.potion} 🪙</button></div>
    <div class="shop-item"><div><b>🧪✨ Poção Grande</b><div class="small muted">Recupera 60 de vida entre as lutas</div></div><button class="btn small" data-buy="big_potion" ${h.gold < (shop.bigPotion ?? 55) ? "disabled" : ""}>Comprar — ${shop.bigPotion ?? 55} 🪙</button></div>
    <div class="shop-inventory"></div>`;
}
// Inventário do herói (itens de saque): um por slot pode ficar equipado;
// equipar outro do mesmo slot desequipa o atual. O item equipado fica marcado.
function inventoryHtml() {
  const items = getInventory();
  if (!items.length) return `<p class="small muted" style="margin-top:12px">Inventário vazio — derrote monstros para ganhar itens de saque. Os chefes sempre deixam um item.</p>`;
  const slotName = { arma: "Arma", armadura: "Armadura", amuleto: "Amuleto" };
  // Itens idênticos (mesmo nome, raridade e slot) aparecem agrupados com
  // a quantidade — antes, dois saques iguais listavam o mesmo nome duas
  // vezes e pareciam um erro.
  const groups = [];
  for (const it of items) {
    const key = `${it.name}|${it.rarity}|${it.slot}`;
    const g = groups.find((x) => x.key === key);
    if (g) g.items.push(it);
    else groups.push({ key, name: it.name, rarity: it.rarity, slot: it.slot, items: [it] });
  }
  const rows = groups.map((g) => {
    const it = g.items[0];
    const rarity = (window.RPG_LOOT_RARITY || {})[g.rarity] || { label: g.rarity, color: "inherit" };
    const equipped = g.items.some((x) => x.equipped);
    const equipTarget = g.items.find((x) => !x.equipped) || it;
    const qty = g.items.length > 1 ? ` <span class="small muted">×${g.items.length}</span>` : "";
    return `<div class="inv-item"><div><b style="color:${rarity.color}">${g.name}</b>${qty} <span class="small muted">(${rarity.label} · ${slotName[g.slot] || g.slot})</span><div class="small muted">${lootBonusText(it)}</div></div>${equipped ? `<span class="equipped-tag">✓ Equipado</span>` : `<button class="btn ghost small" data-equip="${equipTarget.id}">Equipar</button>`}</div>`;
  }).join("");
  return `<h3 style="margin-top:14px">🎒 Seu inventário</h3>${rows}`;
}
async function equipItem(itemId) {
  if (state.user) {
    try {
      const res = await api("/api/hero/items/equip", "POST", { itemId });
      if (res.bonuses) state.heroBonuses = res.bonuses;
      const items = await api("/api/hero/items");
      state.heroItems = items.items || [];
      if (items.bonuses) state.heroBonuses = items.bonuses;
      return;
    } catch (e) { throw e; }
  }
  const items = loadGuestInventory();
  const it = items.find((x) => x.id === itemId);
  if (!it) throw new Error("Item não encontrado.");
  for (const x of items) if (x.slot === it.slot) x.equipped = false;
  it.equipped = true;
  saveGuestInventory(items);
}
async function buyShopItem(item) {
  if (state.user) {
    const res = await api("/api/hero/buy", "POST", { item });
    state.hero = Object.assign({}, state.hero, { gold: res.gold, weaponLevel: res.weaponLevel, armorLevel: res.armorLevel, potions: res.potions, bigPotions: res.bigPotions });
    return;
  }
  // Convidado: loja local, com os mesmos preços — sem chamada ao servidor.
  const h = loadGuestHero();
  const lvl = item === "weapon" ? h.weaponLevel : item === "armor" ? h.armorLevel : 0;
  const cost = item === "potion" ? SHOP_COSTS.potion : item === "big_potion" ? SHOP_COSTS.bigPotion : SHOP_COSTS[item][lvl];
  if ((item === "weapon" && h.weaponLevel >= 4) || (item === "armor" && h.armorLevel >= 4)) throw new Error("Esse item já está no nível máximo.");
  if (h.gold < cost) throw new Error(`Você precisa de ${cost} de ouro.`);
  h.gold -= cost;
  if (item === "weapon") h.weaponLevel += 1;
  if (item === "armor") h.armorLevel += 1;
  if (item === "potion") h.potions += 1;
  if (item === "big_potion") h.bigPotions = (h.bigPotions || 0) + 1;
  saveGuestHero(h);
  state.hero = Object.assign({}, state.hero, h);
}
function bindShopButtons(container) {
  container.querySelectorAll("[data-buy]").forEach((b) => b.addEventListener("click", async () => {
    if (b.disabled) return; // segundo toque enquanto a compra processa
    b.disabled = true;
    try {
      await buyShopItem(b.dataset.buy);
      // Uma compra mexe em todos os mostradores de ouro/poções do jogo.
      await refreshHeroDisplays();
      showToast("Compra realizada!");
    } catch (e) { alert(e.message); b.disabled = false; }
  }));
  container.querySelectorAll("[data-equip]").forEach((b) => b.addEventListener("click", async () => {
    if (b.disabled) return;
    b.disabled = true;
    try {
      await equipItem(b.dataset.equip);
      await refreshHeroDisplays();
      showToast("Item equipado!");
    } catch (e) { alert(e.message); b.disabled = false; }
  }));
  const inv = container.querySelector(".shop-inventory");
  if (inv) { inv.innerHTML = inventoryHtml(); bindShopButtons(inv); }
}
// ---------- Loja do herói: um botão, abre num modal ----------
// A loja nunca mais aparece como uma seção longa na página: em Início, nas
// Configurações e entre as lutas há só um botão compacto com o ouro atual,
// e o conteúdo (itens, preços, inventário) abre num modal, sob demanda.
// A compra em si não muda: buyShopItem/equipItem e os mostradores de ouro
// continuam os mesmos; só a apresentação mudou.
async function loadShopHero() {
  if (state.user) {
    const h = await api("/api/hero");
    state.hero = h;
    if (h.bonuses) state.heroBonuses = h.bonuses;
    await ensureHeroItems();
    return h;
  }
  return Object.assign({}, loadGuestHero(), { shop: SHOP_COSTS });
}
function shopButtonHtml(h, btnId) {
  return `<p class="small muted" style="margin:0 0 10px">Ouro do herói: <b>${h.gold} 🪙</b> · Poções: <b>${h.potions}</b> · Poções grandes: <b>${h.bigPotions || 0}</b></p><button class="btn" id="${btnId}" type="button">🛒 Abrir Loja do herói</button>`;
}
async function renderShopModalBody() {
  const body = $("#shop-modal-body");
  if (!body) return;
  let h = null;
  try { h = await loadShopHero(); }
  catch { body.innerHTML = "<p class='muted'>Não foi possível carregar a loja agora.</p>"; return; }
  body.innerHTML = shopItemsHtml(h);
  bindShopButtons(body);
}
async function openShopModal() {
  const modal = $("#shop-modal");
  if (!modal) return;
  const body = $("#shop-modal-body");
  if (body) body.innerHTML = "<p class='muted'>Carregando a loja…</p>";
  modal.classList.add("show");
  await renderShopModalBody();
}
function closeShopModal() {
  const modal = $("#shop-modal");
  if (modal) modal.classList.remove("show");
}
async function renderHomeShop() {
  const el = $("#home-shop");
  if (!el) return;
  let h = null;
  try { h = await loadShopHero(); }
  catch { el.innerHTML = "<p class='muted'>Não foi possível carregar a loja agora.</p>"; return; }
  el.innerHTML = shopButtonHtml(h, "btn-open-shop-home");
  const btn = $("#btn-open-shop-home");
  if (btn) btn.addEventListener("click", () => openShopModal());
}

// ---------- fim de partida ----------
async function endGame() {
  if (!game.running) return;
  stopGame();
  const seconds = nowElapsed() / 1000;
  const ppm = currentPpm();
  const acc = accuracy();
  const rpgWon = game.mode === "rpg" && game.rpg && game.rpg.monsterIdx === game.rpg.enemies.length - 1 && game.rpg.heroHp > 0;
  // Derrota no RPG: 0 estrelas e 0 XP da partida.
  const stars = game.mode === "rpg" && !rpgWon ? 0
    : acc >= 95 && ppm >= 50 ? 3 : acc >= 85 && ppm >= 30 ? 2 : 1;
  // Só as teclas com erro ainda não registradas seguem para o progresso:
  // as das batalhas/ondas já vencidas entraram no ato do abate (ou no
  // registro da onda) — mandar tudo de novo contaria duas vezes.
  const errorKeysDelta = takeUnmergedErrorKeys();
  const payload = {
    mode: game.mode, ppm, accuracy: acc, seconds, date: todayStr(),
    correct: game.correct, errors: game.errors, errorKeys: errorKeysDelta,
    adventureId: game.mode === "rpg" && game.rpg ? game.rpg.adventureId : undefined,
    rpg: game.mode === "rpg" ? { monstersDefeated: game.rpg ? game.rpg.monstersDefeated : 0, won: rpgWon, worldId: game.rpg ? game.rpg.worldId : undefined } : undefined,
    wave: game.mode === "ondas" && game.rpg ? game.rpg.wave : undefined,
  };
  // Aventura RPG: a tela final aparece NA HORA, sem esperar a rede. Antes,
  // o botão "Ver resultado final" parecia não responder no primeiro toque
  // porque a transição esperava /api/saveResult + /api/progress (num
  // cold start, vários segundos). O salvamento roda em segundo plano e só
  // atualiza a linha "XP da conta" quando confirma (ou avisa se falhar).
  if (game.mode === "rpg") {
    // XP do herói: a SOMA do XP já creditado por monstro — inclusive na
    // derrota, quando 1 ou 2 monstros já caíram (o XP deles continua com
    // o herói). Nunca uma fórmula recalculada aqui.
    const heroXp = game.rpg ? game.rpg.adventureXp : 0;
    // XP da conta (P2a): o convidado também ganha e vê — guardado no
    // aparelho e transferido via resultados ao criar a conta.
    const accountXp = state.user ? null : 10 + Math.round(ppm / 2) + stars * 5;
    if (rpgWon && game.rpg) completeWorldLocal(game.rpg.worldId);
    state.rpgRun = null;
    // A aventura concluída (vitória ou derrota) conta no dia jogado e na meta.
    noteGuestPlayDay();
    // As batalhas vencidas nela já contaram uma a uma (onMonsterDefeated):
    // só soma aqui quando nenhuma batalha foi vencida — derrota sem abates
    // — para a mesma aventura nunca contar duas vezes na meta.
    if (!(game.rpg && game.rpg.goalCounted > 0)) noteMatchPlayedToday();
    showRpgEnd({ ppm, acc, seconds, stars, xp: heroXp, won: rpgWon, accountXp, worldId: game.rpg ? game.rpg.worldId : null, ending: game.rpg ? game.rpg.ending : null });
    renderHome();
    saveRpgResultInBackground(payload, accountXp);
    return;
  }
  // Conquistas/prêmio do convidado nesta partida (com conta, vêm do servidor).
  let guestAch = [];
  let guestStreak = 0;
  let guestDailyReward = null;
  let saved = null;
  if (state.user) {
    try { saved = await api("/api/saveResult", "POST", payload); state.progress = await api("/api/progress"); }
    catch (e) {
      if (e.status === 409) { alert(e.message); showView("home"); renderHome(); return; }
      alert(e.message);
    }
  } else {
    const guest = JSON.parse(localStorage.getItem("md_guest_results") || "[]");
    guest.push(payload);
    localStorage.setItem("md_guest_results", JSON.stringify(guest.slice(-100)));
    // Só o resto (delta): as teclas das batalhas/ondas já vencidas nesta
    // corrida entraram no perfil no ato de cada vitória.
    mergeGuestErrorKeys(payload.errorKeys);
    if (game.mode === "diario") localStorage.setItem("md_daily_done", todayStr());
    // Sequência e conquistas do convidado, avaliadas sobre o progresso local.
    guestStreak = noteGuestPlayDay();
    guestAch = checkGuestMatchAchievements(payload, { streakDays: guestStreak, hour: new Date().getHours(), matches: guestMatchesCount() });
    if (game.mode === "diario") guestDailyReward = dailyRewardFor(guestStreak, stars);
  }
  // A partida concluída conta na meta do dia (com conta ou sem). Nas ondas,
  // cada onda vencida já contou uma a uma (onWaveDefeated): só soma aqui
  // quando nenhuma onda foi vencida, para a mesma corrida nunca contar duas vezes.
  if (!(game.mode === "ondas" && game.rpg && game.rpg.goalCounted > 0)) noteMatchPlayedToday();
  // XP da conta: o que /api/saveResult creditou pela partida — ou, sem
  // conta, uma estimativa local, que também é SOMADA ao total do convidado
  // (P2a: o convidado vê e guarda seu XP da conta; ao criar a conta, os
  // resultados transferidos creditam o mesmo XP no servidor).
  let xp;
  if (!state.user && game.mode === "diario") {
    // Prêmio progressivo do convidado: mesma fórmula do servidor, com a
    // sequência de hoje. O ouro do bônus entra no ouro do herói local e
    // viaja para a conta no claim, junto com o resto do herói.
    const reward = guestDailyReward || dailyRewardFor(guestStreak, stars);
    xp = reward.xp;
    if (reward.gold > 0) { const gh = loadGuestHero(); gh.gold += reward.gold; saveGuestHero(gh); }
  } else xp = saved ? saved.xpEarned : 10 + Math.round(ppm / 2) + stars * 5;
  if (!state.user) addGuestAccountXp(xp);
  $("#res-stars").textContent = "★".repeat(stars) + "☆".repeat(3 - stars);
  renderStarCriteria($("#res-stars-criteria"), stars, acc, ppm, true);
  const resSub = $("#res-subtitle");
  resSub.textContent = "";
  $("#res-ppm").textContent = ppm;
  $("#res-acc").textContent = acc + "%";
  $("#res-time").textContent = seconds.toFixed(1) + "s";
  $("#res-xp").textContent = "+" + xp;
  // m12: os detalhes do resultado mostram os acertos e erros da partida.
  const resHits = $("#res-hits");
  if (resHits) resHits.textContent = game.correct;
  const resErrors = $("#res-errors");
  if (resErrors) resErrors.textContent = game.errors;
  const resXpLabel = $("#res-xp-label");
  // m9: o valor é sempre XP da conta (o convidado também ganha e guarda
  // no aparelho) — o texto longo de antes escondia o rótulo.
  if (resXpLabel) resXpLabel.textContent = "XP da conta";
  const vs = ppm >= MOBILE_AVG_PPM ? "acima" : "abaixo";
  $("#res-ppm-explain").textContent = `PPM significa palavras por minuto: quantas palavras você digitaria em um minuto nesse ritmo. A média de quem digita no celular é ${MOBILE_AVG_PPM} PPM — você ficou ${vs} da média. PPM calculado sobre o tempo digitando: pausas longas não contam.`;
  const ach = saved ? (saved.newAchievements || []) : guestAch;
  $("#res-achievements").innerHTML = ach.length
    ? "🏆 Conquista desbloqueada: " + ach.map((a) => a.name).join(", ")
    : "";
  $("#btn-again").disabled = game.mode === "diario"; // daily cannot be replayed today (4b)
  $("#res-daily-note").textContent = game.mode === "diario"
    ? "Você já completou o desafio de hoje. Volte amanhã!"
    : "";
  $("#btn-again").onclick = () => startGame(game.mode);
  $("#btn-share").onclick = () => shareResult(ppm, acc, stars, xp);
  $("#btn-home").onclick = () => showView("home");
  showView("result");
  renderHome();
}

// Salva o resultado da Aventura RPG em segundo plano, depois que a tela
// final já está visível. Atualiza só a linha "XP da conta" (e o nível do
// herói, por segurança) — nada mais na tela muda. Sem este atraso, o botão
// "Ver resultado final" parecia não responder no primeiro toque.
async function saveRpgResultInBackground(payload, accountXp) {
  if (state.user) {
    try {
      const saved = await api("/api/saveResult", "POST", payload);
      state.progress = await api("/api/progress");
      if (state.progress) {
        if (state.progress.rpgDestiny) state.rpgDestiny = state.progress.rpgDestiny;
        if (state.progress.rpgFinalBoss) state.rpgFinalBoss = state.progress.rpgFinalBoss;
        if (state.progress.rpgWorlds) {
          for (const id of WORLD_ORDER) {
            if (state.progress.rpgWorlds[id]) {
              state.rpgWorlds[id].unlocked = !!state.progress.rpgWorlds[id].unlocked;
              state.rpgWorlds[id].completed = !!state.progress.rpgWorlds[id].completed;
              if (state.rpgWorlds[id].completed) state.rpgWorlds[id].progress = 4;
            }
          }
        }
      }
      try { state.hero = await api("/api/hero"); } catch { /* segue */ }
      updateRpgEndAccountXp(saved ? saved.xpEarned : 0);
      showRpgEndAchievements(saved ? saved.newAchievements : []);
      const hl = $("#rpg-end-hero-level");
      if (hl && state.hero) hl.textContent = state.hero.heroLevel ?? 1;
    } catch (e) {
      if (e.status === 409) updateRpgEndSaveNote("Esta partida já estava salva — nada foi duplicado.");
      else updateRpgEndSaveNote("Não foi possível salvar o resultado na conta agora — o ouro e o XP do herói já estão guardados.");
    }
    return;
  }
  // Convidado: o mesmo registro local de antes, mais o XP da conta (P2a).
  // O resultado guarda as teclas com erro do fim da aventura (delta) e o
  // perfil local recebe só esse resto — as das batalhas já vencidas
  // entraram no ato de cada abate.
  const guest = JSON.parse(localStorage.getItem("md_guest_results") || "[]");
  guest.push(payload);
  localStorage.setItem("md_guest_results", JSON.stringify(guest.slice(-100)));
  mergeGuestErrorKeys(payload.errorKeys);
  // Conquistas da aventura para o convidado (mesmas regras do servidor).
  showRpgEndAchievements(checkGuestMatchAchievements(payload, { streakDays: loadGuestStreak().streakDays, hour: new Date().getHours(), matches: guestMatchesCount() }));
  if (typeof accountXp === "number") {
    addGuestAccountXp(accountXp);
    updateRpgEndAccountXp(accountXp);
  }
}

// Conquistas novas na tela final da Aventura RPG (conta ou convidado).
function showRpgEndAchievements(list) {
  const el = $("#rpg-end-achievements");
  if (!el) return;
  el.textContent = list && list.length
    ? "🏆 Conquista desbloqueada: " + list.map((a) => a.name).join(", ")
    : "";
}

// Tela final própria da Aventura RPG: vitória e derrota distintas.
// Mostra as DUAS progressões com nomes distintos: "XP do herói" (o que a
// jornada creditou por monstro) e "XP da conta" (o que a partida valeu na
// conta — SEMPRE visível agora, inclusive para convidados, P2a).
// accountXp: null = salvando… · número = confirmado.
// No mundo 3, a vitória mostra o final da história conforme o destino
// (verdadeiro ou sobrevivente).
function showRpgEnd({ ppm, acc, seconds, stars, xp, won, accountXp, worldId, ending }) {
  const r = game.rpg;
  const defeated = r ? r.monstersDefeated : 0;
  const world = worldId ? worldById(worldId) : null;
  const worldName = world ? world.name : "Aventura RPG";
  $("#rpg-end-art").textContent = won ? "🏆" : "💀";
  $("#rpg-end-title").textContent = won
    ? (worldId === "castelo" ? "👑 Campanha completa! O reino está livre!" : `Vitória! Mundo ${worldName} concluído!`)
    : "Derrota — o monstro venceu desta vez";
  $("#rpg-end-sub").textContent = won
    ? (worldId === "castelo"
      ? "Você venceu o chefe final e completou os três mundos. Seu herói fica com o ouro e o XP conquistados em cada batalha."
      : `Você venceu todos os monstros de ${worldName}. Seu herói fica com o ouro e o XP conquistados em cada batalha.`)
    : `Você derrotou ${defeated} de 4 monstros.${defeated > 0 ? " O ouro e o XP das batalhas vencidas continuam com o seu herói." : " Treine um pouco mais e tente de novo!"}`;
  const endEl = $("#rpg-end-ending");
  if (endEl) {
    if (won && worldId === "castelo" && ending && window.RPG_ENDINGS && window.RPG_ENDINGS[ending]) {
      // O texto do final aparece como conclusão, sob um título neutro —
      // sem o título do final e sem nenhuma pista de que exista outro
      // final ou de como ele foi decidido. Os dois finais e os títulos
      // continuam em RPG_ENDINGS; só nunca são mostrados.
      const e = window.RPG_ENDINGS[ending];
      endEl.innerHTML = `<b>Fim da jornada</b><br>${e.text}`;
      endEl.style.display = "";
    } else {
      endEl.textContent = "";
      endEl.style.display = "none";
    }
  }
  $("#rpg-end-stars").textContent = "★".repeat(stars) + "☆".repeat(3 - stars);
  renderStarCriteria($("#rpg-end-stars-criteria"), stars, acc, ppm, won);
  $("#rpg-end-damage").textContent = r ? r.damageDealt : 0;
  $("#rpg-end-crits").textContent = r ? r.crits : 0;
  $("#rpg-end-combo").textContent = r ? r.biggestCombo : 0;
  // m12: os detalhes do fim da aventura mostram os acertos e erros.
  const rpgEndHits = $("#rpg-end-hits");
  if (rpgEndHits) rpgEndHits.textContent = game.correct;
  const rpgEndErrors = $("#rpg-end-errors");
  if (rpgEndErrors) rpgEndErrors.textContent = game.errors;
  $("#rpg-end-acc").textContent = acc + "%";
  $("#rpg-end-ppm").textContent = ppm;
  $("#rpg-end-time").textContent = seconds.toFixed(1) + "s";
  $("#rpg-end-xp").textContent = "+" + xp;
  $("#rpg-end-gold").textContent = (r ? r.adventureGold : 0) + " 🪙";
  $("#rpg-end-defeated").textContent = defeated + "/4";
  const hero = state.hero || { heroLevel: 1 };
  $("#rpg-end-hero-level").textContent = hero.heroLevel ?? 1;
  updateRpgEndAccountXp(accountXp);
  showView("rpg-end");
}

// Linha "XP da conta" da tela final do RPG: "…" enquanto salva, o valor
// quando confirma. Sempre visível — o convidado também ganha XP da conta
// (guardado no aparelho e transferido ao criar a conta).
function updateRpgEndAccountXp(accountXp) {
  const stat = $("#rpg-end-account-xp-stat");
  const val = $("#rpg-end-account-xp");
  const note = $("#rpg-end-save-note");
  if (!stat || !val) return;
  stat.style.display = "";
  if (accountXp === null || accountXp === undefined) {
    val.textContent = "…";
    if (note) note.textContent = "Salvando o resultado na sua conta…";
    return;
  }
  val.textContent = "+" + accountXp;
  if (note) note.textContent = "";
}
function updateRpgEndSaveNote(msg) {
  const note = $("#rpg-end-save-note");
  if (note) note.textContent = msg;
  const val = $("#rpg-end-account-xp");
  if (val) val.textContent = "—";
}

async function shareResult(ppm, acc, stars, xp) {
  const mode = MODES.find((m) => m.id === game.mode).name;
  const text = `⌨️ Mestre da Digitação — ${mode}: ${ppm} PPM, ${acc}% de precisão, ${"★".repeat(stars)} e +${xp} XP da conta! Consegue me superar?`;
  if (navigator.share) {
    try { await navigator.share({ title: "Mestre da Digitação", text }); showToast("Compartilhado!"); return; } catch { /* cancelado */ }
  }
  try { await navigator.clipboard.writeText(text); showToast("Resultado copiado!"); }
  catch { alert(text); }
}

// ---------- progresso ----------
async function renderProgress() {
  const stats = $("#progress-stats");
  const lead = $("#progress-lead");
  let p = state.progress;
  if (state.user) {
    // Progresso sempre fresco ao abrir a tela: a melhor onda, o ouro e o
    // XP podem ter mudado desde a última leitura (ondas, recompensas).
    try { p = state.progress = await api("/api/progress"); } catch { /* mantém o cache */ }
  }
  if (!p) {
    lead.hidden = false;
    lead.textContent = "Convidado — progresso salvo neste aparelho.";
    const guest = JSON.parse(localStorage.getItem("md_guest_results") || "[]");
    const best = guest.reduce((m, r) => Math.max(m, r.ppm), 0);
    const ga = loadGuestAccount();
    const bw = getBestWave();
    // "Partidas" são as corridas concluídas; "Batalhas de RPG" são os
    // monstros e as ondas derrotados — incluindo os de aventuras e corridas
    // abandonadas no meio, que não geram resultado.
    const battles = loadGuestBattles();
    const streak = currentStreakDays();
    stats.innerHTML = `<div class="stat"><b>${ga.level}</b><span>Nível da conta</span></div><div class="stat"><b>${ga.xp}</b><span>XP da conta</span></div><div class="stat"><b>${best}</b><span>Melhor PPM</span></div>${streak > 0 ? `<div class="stat"><b>${streak} 🔥</b><span>Dias seguidos</span></div>` : ""}${bw > 0 ? `<div class="stat"><b>${bw} 🌊</b><span>Melhor onda</span></div>` : ""}<div class="stat"><b>${guestMatchesCount()}</b><span>Partidas</span></div>${battles > 0 ? `<div class="stat"><b>${battles} ⚔️</b><span>Batalhas de RPG</span></div>` : ""}`;
    $("#records").innerHTML = recordRowsHtml(computeGuestRecords());
    $("#error-keys").innerHTML = renderErrorBars(JSON.parse(localStorage.getItem("md_guest_keys") || "{}"));
    // Conquistas também valem para o convidado (guardadas neste aparelho e
    // transferidas para a conta no claim) — não ficam atrás de "crie uma conta".
    $("#achievements").innerHTML = allGuestAchievements().map((a) =>
      `<div class="ach ${a.unlocked ? "unlocked" : "locked"}"><span class="ico">${ACH_ICONS[a.id] || "🏆"}</span><div><b>${a.name}</b><div class="small muted">${a.unlocked ? "Desbloqueada" : "Bloqueada"}</div></div></div>`).join("");
    drawChart(guest.map((r) => ({ ppm: r.ppm, date: r.date })));
    renderHeroSummary();
    renderHeroInventory();
    return;
  }
  // O resumo já está nos cartões acima; o texto repetido some.
  lead.hidden = true;
  // "Partidas" são as corridas concluídas; "Batalhas de RPG" são os monstros
  // e as ondas derrotados — incluindo os de aventuras e corridas abandonadas
  // no meio, que não geram resultado.
  const battles = (p.rpgBattles || 0) + (p.rpgWaveBattles || 0);
  stats.innerHTML = `
    <div class="stat"><b>${p.level}</b><span>Nível da conta</span></div>
    <div class="stat"><b>${p.xp}</b><span>XP da conta</span></div>
    <div class="stat"><b>${p.bestPpm}</b><span>Melhor PPM</span></div>
    <div class="stat"><b>${p.streakDays} 🔥</b><span>Dias seguidos</span></div>
    ${typeof p.rpgBestWave === "number" && p.rpgBestWave > 0 ? `<div class="stat"><b>${p.rpgBestWave} 🌊</b><span>Melhor onda</span></div>` : ""}
    <div class="stat"><b>${p.matches}</b><span>Partidas</span></div>
    <div class="stat"><b>${p.gold} 🪙</b><span>Ouro do herói</span></div>
    ${battles > 0 ? `<div class="stat"><b>${battles} ⚔️</b><span>Batalhas de RPG</span></div>` : ""}`;
  $("#records").innerHTML = recordRowsHtml(p.records || {});
  $("#error-keys").innerHTML = renderErrorBars(p.errorKeys);
  $("#achievements").innerHTML = p.allAchievements.map((a) =>
    `<div class="ach ${a.unlocked ? "unlocked" : "locked"}"><span class="ico">${ACH_ICONS[a.id] || "🏆"}</span><div><b>${a.name}</b><div class="small muted">${a.unlocked ? "Desbloqueada" : "Bloqueada"}</div></div></div>`).join("");
  drawChart(p.history || []);
  renderHeroSummary(p);
  renderHeroInventory();
}
async function renderHeroSummary(p) {
  const el = $("#hero-summary");
  if (!el) return;
  if (!state.user) {
    // Convidado: resumo do herói local (F7), em vez do convite de login.
    const gh = loadGuestHero();
    el.innerHTML = `<div class="stats">
    <div class="stat"><b>${gh.heroLevel}</b><span>Nível do herói</span></div>
    <div class="stat"><b>${gh.heroXp}/${heroLevelNeed(gh.heroLevel)}</b><span>XP do herói</span></div>
    <div class="stat"><b>${gh.weaponLevel}</b><span>Arma</span></div>
    <div class="stat"><b>${gh.armorLevel}</b><span>Armadura</span></div>
    <div class="stat"><b>${gh.gold} 🪙</b><span>Ouro do herói</span></div>
    <div class="stat"><b>${gh.potions} 🧪</b><span>Poções</span></div>
    <div class="stat"><b>${gh.bigPotions || 0} 🧪✨</b><span>Poções grandes</span></div>
  </div>`;
    return;
  }
  let h = (p && p.hero) || null;
  if (!h && p && p.heroLevel !== undefined) h = { heroLevel: p.heroLevel, heroXp: p.heroXp, weaponLevel: p.weaponLevel, armorLevel: p.armorLevel, gold: p.gold, potions: p.potions, bigPotions: p.bigPotions };
  if (!h) h = state.hero;
  if (!h) { try { h = state.hero = await api("/api/hero"); } catch { h = null; } }
  if (!h) { el.innerHTML = "<p class='muted'>Não foi possível carregar os dados do herói agora.</p>"; return; }
  el.innerHTML = `<div class="stats">
    <div class="stat"><b>${h.heroLevel ?? 1}</b><span>Nível do herói</span></div>
    <div class="stat"><b>${h.heroXp ?? 0}/${heroLevelNeed(h.heroLevel ?? 1)}</b><span>XP do herói</span></div>
    <div class="stat"><b>${h.weaponLevel ?? 0}</b><span>Arma</span></div>
    <div class="stat"><b>${h.armorLevel ?? 0}</b><span>Armadura</span></div>
    <div class="stat"><b>${h.gold ?? 0} 🪙</b><span>Ouro do herói</span></div>
    <div class="stat"><b>${h.potions ?? 0} 🧪</b><span>Poções</span></div>
    <div class="stat"><b>${h.bigPotions ?? 0} 🧪✨</b><span>Poções grandes</span></div>
  </div>`;
}
// Inventário do herói no Progresso (mesma lista da loja, com equipar).
async function renderHeroInventory() {
  const el = $("#hero-inventory");
  if (!el) return;
  if (state.user && state.heroItems === null) {
    try {
      const res = await api("/api/hero/items");
      state.heroItems = res.items || [];
      if (res.bonuses) state.heroBonuses = res.bonuses;
    } catch { state.heroItems = []; }
  }
  el.innerHTML = inventoryHtml();
  bindShopButtons(el);
}
function renderErrorBars(keys) {
  const entries = Object.entries(keys).sort((a, b) => b[1] - a[1]).slice(0, 6);
  if (!entries.length) return "<p class='muted'>Nenhum erro registrado ainda — ótimo sinal!</p>";
  const max = entries[0][1];
  return entries.map(([k, v]) => `<div class="bar-row"><b>${k.toUpperCase()}</b><div class="track"><i style="width:${(v / max) * 100}%"></i></div><span>${v}×</span></div>`).join("");
}
function drawChart(history) {
  const c = $("#chart");
  const ctx = c.getContext("2d");
  ctx.clearRect(0, 0, c.width, c.height);
  if (!history.length) { ctx.fillStyle = "#888"; ctx.font = "16px sans-serif"; ctx.fillText("Sem partidas registradas ainda.", 20, 110); return; }
  const pts = history.slice(-30);
  const max = Math.max(60, ...pts.map((h) => h.ppm));
  const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent") || "#a9d6e5";
  // Com muitos pontos, os rótulos do eixo X alternam em duas linhas para
  // não se sobreporem — por isso o espaço inferior (padB) cresce.
  const twoRows = pts.length > 8;
  const padL = 48, padB = twoRows ? 38 : 24, padT = 12, padR = 40; // folga à direita para o último rótulo não ser cortado
  const plotH = c.height - padT - padB;
  const yFor = (v) => c.height - padB - (v / max) * plotH;
  const xFor = (i) => padL + (i * (c.width - padL - padR)) / Math.max(1, pts.length - 1);
  // Y-axis scale with gridlines (0, half, max).
  ctx.fillStyle = "#888"; ctx.font = "12px sans-serif"; ctx.textAlign = "left";
  [0, Math.round(max / 2), max].forEach((v) => {
    const y = yFor(v);
    ctx.strokeStyle = "rgba(136,136,136,0.35)"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(c.width - padR, y); ctx.stroke();
    ctx.fillText(v + " PPM", 4, y + 4);
  });
  // Line.
  ctx.strokeStyle = accent.trim(); ctx.lineWidth = 2; ctx.beginPath();
  pts.forEach((h, i) => { const x = xFor(i), y = yFor(h.ppm); i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); });
  ctx.stroke();
  // Valor de cada partida: bolinha em cada ponto e o PPM escrito junto —
  // no celular não há hover, então o valor precisa estar desenhado. Com
  // muitas partidas, rotula só uma a cada `step` (e sempre a última) para
  // os números não se sobreporem.
  const step = Math.max(1, Math.ceil(pts.length / 12));
  ctx.font = "11px sans-serif"; ctx.textAlign = "center";
  pts.forEach((h, i) => {
    const x = xFor(i), y = yFor(h.ppm);
    ctx.beginPath(); ctx.fillStyle = accent.trim(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill();
    if (i % step !== 0 && i !== pts.length - 1) return;
    ctx.fillStyle = "#888";
    const lx = Math.max(padL + 12, Math.min(c.width - padR - 12, x));
    ctx.fillText(String(h.ppm), lx, Math.max(y - 8, 11));
  });
  // Rótulos do eixo X: a DATA local (dd/mm) de CADA partida — nunca
  // "Partida N". O histórico chega com date "YYYY-MM-DD" — do servidor
  // (/api/progress) e do convidado (payload salva date: todayStr()). Um
  // resultado antigo, salvo antes de existir o campo date, não tem data
  // para mostrar e fica com "—": nenhuma data é inventada.
  const labelFor = (h) => {
    if (h.date) {
      // "YYYY-MM-DD" (ou um ISO completo — corta na data antes de partir).
      const parts = String(h.date).slice(0, 10).split("-");
      if (parts.length === 3) return `${parts[2]}/${parts[1]}`;
      return String(h.date);
    }
    return "—";
  };
  // TODOS os pontos são rotulados. Com poucos pontos, numa só linha; com
  // muitos, alternando duas linhas (pares embaixo, ímpares acima) para os
  // rótulos não se sobreporem. O primeiro fica à esquerda e o último à
  // direita, para nenhum ser cortado na borda.
  ctx.fillStyle = "#888";
  ctx.font = "11px sans-serif";
  pts.forEach((h, i) => {
    ctx.textAlign = i === 0 ? "left" : i === pts.length - 1 ? "right" : "center";
    let x = xFor(i);
    if (i === 0) x = Math.max(x, padL);
    if (i === pts.length - 1) x = Math.min(x, c.width - 4);
    const y = twoRows ? (i % 2 === 0 ? c.height - 6 : c.height - 19) : c.height - 6;
    ctx.fillText(labelFor(h), x, y);
  });
}

// ---------- ranking ----------
// Linhas em cartão, sem tabela: nada corta nem rola na horizontal em 360px.
// O ranking só tem jogadores reais com conta — nenhum nome é inventado.
// Acima da lista, o jogador vê o próprio melhor como referência pessoal:
// com conta, ele está na lista (destacado); como convidado, o progresso é
// só deste aparelho e não aparece no ranking — dito com clareza.
function rankingPersonalHtml() {
  if (state.user) {
    const best = (state.progress && state.progress.bestPpm) || 0;
    return best > 0
      ? `<div class="card" style="margin-bottom:12px"><b>Seu melhor: ${best} PPM</b></div>`
      : `<div class="card" style="margin-bottom:12px"><b>Jogue uma partida para aparecer no ranking.</b></div>`;
  }
  const guest = JSON.parse(localStorage.getItem("md_guest_results") || "[]");
  const best = guest.reduce((m, r) => Math.max(m, r.ppm), 0);
  return best > 0
    ? `<div class="card" style="margin-bottom:12px"><b>Seu melhor (neste aparelho): ${best} PPM</b><p class="small muted" style="margin-top:4px">Convidado: crie uma conta para entrar no ranking.</p></div>`
    : `<div class="card" style="margin-bottom:12px"><b>Jogue uma partida e crie uma conta para aparecer no ranking.</b></div>`;
}
async function renderRanking() {
  const body = $("#ranking-body");
  const actions = $("#ranking-actions");
  if (state.user && !state.progress) { try { state.progress = await api("/api/progress"); } catch { /* segue sem o melhor pessoal */ } }
  try {
    const { ranking } = await api("/api/ranking");
    if (!ranking.length) {
      // Estado vazio: uma linha curta e um único botão.
      body.innerHTML = `<p><b>O ranking ainda está vazio — seja o primeiro!</b></p>`;
      if (actions) {
        actions.innerHTML = "";
        const btn = document.createElement("button");
        btn.className = "btn";
        if (state.user) {
          btn.textContent = "Jogar agora";
          btn.addEventListener("click", () => showView("home"));
        } else {
          btn.textContent = "Criar conta";
          btn.addEventListener("click", () => openAuth("register"));
        }
        actions.appendChild(btn);
      }
      return;
    }
    const personal = rankingPersonalHtml();
    if (actions) actions.innerHTML = "";
    const medals = ["🥇", "🥈", "🥉"];
    body.innerHTML = personal + `<div class="rank-list">` +
      ranking.map((r) => `<div class="rank-row${state.user && r.username === state.user.username ? " me" : ""}">
        <span class="rank-pos">${r.position <= 3 ? medals[r.position - 1] : r.position}</span>
        <span class="rank-who"><span class="rank-name"><span class="${r.online ? "online-dot" : "offline-dot"}" title="${r.online ? "On-line agora" : "Off-line"}"></span>${escapeHtml(r.displayName || r.username)}${r.online ? " (on-line)" : ""}</span><span class="rank-meta">Nível da conta ${r.level} · ${r.matches} ${r.matches === 1 ? "partida" : "partidas"} · ${r.xp} XP da conta</span></span>
        <span class="rank-ppm"><b>${r.bestPpm}</b><span>PPM</span></span>
      </div>`).join("") + "</div>";
  } catch { body.innerHTML = "<p class='muted'>Não foi possível carregar o ranking agora.</p>"; }
}

// ---------- configurações ----------
function renderSettings() {
  const tp = $("#theme-picker");
  tp.innerHTML = "";
  for (const t of THEMES) {
    const b = document.createElement("button");
    b.className = "btn small" + (state.settings.theme === t.id ? "" : " ghost");
    b.textContent = t.name;
    b.addEventListener("click", () => { state.settings.theme = t.id; persistSettings(); renderSettings(); });
    tp.appendChild(b);
  }
  const sel = $("#set-sound");
  sel.innerHTML = SOUNDS.map((s) => `<option value="${s.id}" ${state.settings.sound === s.id ? "selected" : ""}>${s.name}</option>`).join("");
  sel.onchange = () => { state.settings.sound = sel.value; persistSettings(); };
  // Um único controle de som: o seletor acima. O botão só ouve o som escolhido.
  const previewBtn = $("#btn-sound-preview");
  if (previewBtn) previewBtn.onclick = () => { playKeySound(true); };
  const vol = $("#set-volume");
  vol.value = state.settings.volume;
  vol.onchange = () => { state.settings.volume = vol.value; persistSettings(); };
  const font = $("#set-font");
  font.value = state.settings.fontSize;
  font.onchange = () => { state.settings.fontSize = font.value; persistSettings(); };
  const diff = $("#set-difficulty");
  if (diff) {
    diff.value = state.settings.difficulty || "medio";
    diff.onchange = () => { setDifficulty(diff.value); renderSettings(); };
  }
  renderAccountArea();
  renderShop();
}
$("#btn-toggle-sound").addEventListener("click", () => { state.settings.soundOn = !state.settings.soundOn; persistSettings(); });
$("#btn-toggle-vib").addEventListener("click", () => { state.settings.vibration = !state.settings.vibration; persistSettings(); });
$("#btn-toggle-focus").addEventListener("click", () => { state.settings.focusMode = state.settings.focusMode === false; persistSettings(); showToast(state.settings.focusMode ? "Modo foco ligado: a tela esmaece enquanto você digita." : "Modo foco desligado: a tela fica inteira enquanto você digita."); });
$("#btn-hardcore").addEventListener("click", async () => {
  if (!state.settings.hardcore) {
    $("#hardcore-modal").classList.add("show");
    return;
  } else {
    if (state.user) {
      try { await api("/api/hardcore", "POST", { enabled: false }); state.settings.hardcore = false; state.settings.hardcoreStreak = 0; }
      catch (e) { alert(e.message); return; }
    } else if (state.settings.hardcoreStreak >= 3) { state.settings.hardcore = false; state.settings.hardcoreStreak = 0; }
    else { alert(`Complete ${3 - state.settings.hardcoreStreak} frase(s) perfeita(s) seguida(s) para desativar o Hardcore.`); return; }
    persistSettings();
  }
});
$("#btn-hardcore-confirm").addEventListener("click", async () => {
  $("#hardcore-modal").classList.remove("show");
  state.settings.hardcore = true;
  state.settings.hardcoreStreak = 0;
  if (state.user) { try { await api("/api/hardcore", "POST", { enabled: true }); } catch (e) { alert(e.message); } }
  persistSettings();
  showToast("Modo Hardcore ativado!");
});
$("#btn-hardcore-cancel").addEventListener("click", () => $("#hardcore-modal").classList.remove("show"));

// Loja nas Configurações: só um botão compacto com o ouro atual — o
// conteúdo abre no mesmo modal da tela inicial e da recompensa.
async function renderShop() {
  const el = $("#shop");
  if (!el) return;
  let h = null;
  try { h = await loadShopHero(); }
  catch { el.innerHTML = "<p class='muted'>Não foi possível carregar a loja agora.</p>"; return; }
  if (!state.user) state.hero = h;
  el.innerHTML = shopButtonHtml(h, "btn-open-shop-settings");
  const btn = $("#btn-open-shop-settings");
  if (btn) btn.addEventListener("click", () => openShopModal());
}
// Fechar o modal da loja: botão e toque fora dele.
$("#shop-modal-close").addEventListener("click", () => closeShopModal());
$("#shop-modal").addEventListener("click", (e) => { if (e.target === $("#shop-modal")) closeShopModal(); });

// ---------- inicialização ----------
(async function init() {
  applySettings();
  // Primeira pintura imediata, com os dados locais (ou "Carregando…"
  // enquanto a conta não responde): antes, a Início só era pintada
  // depois do /api/me — e mostrava os zeros do HTML estático até a rede
  // responder, parecendo vazia mesmo com o progresso salvo.
  renderHome();
  await refreshMe();
  renderHome();
  showView("home");
})();
