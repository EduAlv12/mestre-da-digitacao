// Mestre da Digitação — API (Express + SQLite local / Postgres via DATABASE_URL)
// Rotas: register, login, logout, me, progress, saveResult, ranking,
// heartbeat, hero (loja e poção), rpg/reward, settings, hardcore, daily, claim.
import express, { NextFunction, Request, Response } from "express";
import path from "node:path";
import crypto from "node:crypto";
import { AsyncDb, openDb, Row } from "./db.js";

const PORT = Number(process.env.PORT || 3000);
const SESSION_SECRET = process.env.SESSION_SECRET || "mestre-da-digitacao-segredo-local";
const SESSION_DAYS = 30;

const app = express();
app.use(express.json({ limit: "256kb" }));

// ---------- utilidades ----------

function todayStr(d = new Date()): string {
  return d.toISOString().slice(0, 10);
}

// Data local do jogador ("YYYY-MM-DD") enviada pelo cliente: o servidor
// roda em UTC e não conhece o fuso do aparelho. Sem ela, uma partida às
// 23h54 em São Paulo cairia no dia seguinte (UTC) — gráfico, diário e
// sequência usariam a data errada. Valor inválido ou ausente cai no dia
// do servidor, então clientes antigos continuam funcionando.
function clientDate(value: unknown): string | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const d = new Date(value + "T00:00:00Z");
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value ? null : value;
}
// Ontem no calendário do jogador, a partir do "hoje" dele.
function yesterdayFor(today: string): string {
  return todayStr(new Date(new Date(today + "T00:00:00Z").getTime() - 86400000));
}

function levelForXp(xp: number): number {
  return Math.floor(Math.sqrt(Math.max(0, xp) / 100)) + 1;
}

function starsFor(ppm: number, accuracy: number): number {
  if (accuracy >= 95 && ppm >= 50) return 3;
  if (accuracy >= 85 && ppm >= 30) return 2;
  return 1;
}

const ACHIEVEMENTS: Record<string, string> = {
  "primeira-partida": "Primeira Partida",
  "ppm-30": "30 PPM",
  "ppm-50": "50 PPM",
  "sem-erro": "Sem Nenhum Erro",
  "semana-completa": "Semana Completa",
  madrugador: "Madrugador",
  aquecendo: "Aquecendo",
  veterano: "Veterano",
  "desafio-cumprido": "Desafio Cumprido",
  "heroi-aventura": "Herói da Aventura",
  "cacador-monstros": "Caçador de Monstros",
  boss_slayer: "Matador de Chefes",
  flawless_world: "Mundo Impecável",
  wave_10: "Onda 10",
  epic_loot: "Tesouro Épico",
};

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString("hex");
}

function verifyPassword(password: string, salt: string, storedHash: string): boolean {
  const hash = hashPassword(password, salt);
  const a = Buffer.from(hash);
  const b = Buffer.from(storedHash);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function parseCookies(req: Request): Record<string, string> {
  const out: Record<string, string> = {};
  const header = req.headers.cookie || "";
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function signToken(token: string): string {
  return crypto.createHmac("sha256", SESSION_SECRET).update(token).digest("hex").slice(0, 16);
}

let db: AsyncDb;

// Erro com status HTTP, usado para devolver 400/409/429 de dentro de uma
// transação (o rollback acontece e o handler converte em resposta).
class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = "ApiError";
  }
}

// ---------- economia do RPG (contrato compartilhado com o cliente) ----------

// Mundos do RPG 2.0. Cada mundo tem 4 monstros (killIndex 1..4); o índice 4
// é o chefe. Os nomes e as recompensas são o contrato com o cliente — não
// mude sem combinar com o frontend. O chefe do castelo (índice 4) é a
// exceção: sua identidade depende do destino do jogador (ver finalBossFor).
const RPG_WORLDS: Record<string, { id: string; name: string; monsters: (string | null)[]; gold: number[]; xp: number[] }> = {
  caverna: {
    id: "caverna", name: "Caverna Sombria",
    monsters: ["Rato da Caverna", "Morcego Sombrio", "Aranha Gigante", "Rei Rato"],
    gold: [50, 50, 50, 100],
    xp: [60, 75, 90, 150],
  },
  floresta: {
    id: "floresta", name: "Floresta Encantada",
    monsters: ["Goblin Trapaceiro", "Lobo Cinzento", "Fada Sombria", "Ent Ancião"],
    gold: [60, 60, 60, 120],
    xp: [75, 90, 105, 180],
  },
  castelo: {
    id: "castelo", name: "Castelo Sombrio",
    monsters: ["Cavaleiro Caído", "Gárgula de Pedra", "Mago Negro", null],
    gold: [70, 70, 70, 0],
    xp: [90, 105, 120, 0],
  },
};
type WorldId = keyof typeof RPG_WORLDS;
const WORLD_ORDER: WorldId[] = ["caverna", "floresta", "castelo"];
// Teto diário de ouro de RPG por usuário: 960 (era 720; aumentado no
// rebalanceamento do RPG, porque a campanha inteira no caminho do Herói
// soma 940 de ouro — com 720 o abate final seria recusado com 429).
const RPG_DAILY_GOLD_CAP = 960;
// Recompensa por onda vencida no modo Ondas: igual a um abate comum da
// caverna (primeiro monstro: 50 🪙 / 60 XP — ver RPG_WORLDS.caverna).
// O cliente usa os mesmos valores como fallback local (WAVE_REWARD).
const WAVE_REWARD = { gold: 50, xp: 60 };

// ---------- destino do jogador (a conduta decide o chefe final) ----------

// Conduta agregada por usuário (tabela rpg_conduct). heroicBattles: batalhas
// vencidas com a vida do herói nunca abaixo da metade (minLife >= 0.5).
// A precisão geral é a média SIMPLES por batalha (acc_sum / acc_count),
// pois o cliente não envia a contagem de letras de cada batalha.
interface Conduct {
  heroicBattles: number;
  totalBattles: number;
  potionsUsed: number;
  accSum: number;
  accCount: number;
}

async function getConduct(userId: number, d: AsyncDb = db): Promise<Conduct> {
  await d.run("INSERT INTO rpg_conduct (user_id) VALUES (?) ON CONFLICT (user_id) DO NOTHING", [userId]);
  const row = await d.get<Row>("SELECT * FROM rpg_conduct WHERE user_id = ?", [userId]);
  return {
    heroicBattles: Number(row?.heroic_battles ?? 0),
    totalBattles: Number(row?.total_battles ?? 0),
    potionsUsed: Number(row?.potions_used ?? 0),
    accSum: Number(row?.acc_sum ?? 0),
    accCount: Number(row?.acc_count ?? 0),
  };
}

function conductAccuracy(c: Conduct): number {
  return c.accCount > 0 ? c.accSum / c.accCount : 0;
}

// Regra do destino: caminho 'heroi' quando ao menos 70% das batalhas foram
// heroicas E a precisão média é >= 90%. Qualquer outro caso é
// 'sobrevivente'. Sem batalhas registradas, o caminho começa 'sobrevivente'.
function destinyFor(c: Conduct): "heroi" | "sobrevivente" {
  if (c.totalBattles > 0 && c.heroicBattles / c.totalBattles >= 0.7 && conductAccuracy(c) >= 90) {
    return "heroi";
  }
  return "sobrevivente";
}

// Chefe final do mundo 3 (castelo), conforme o destino atual do jogador.
// 'heroi' enfrenta o Dragão das Sombras (final verdadeiro); 'sobrevivente'
// enfrenta o Dragão Enfraquecido. O servidor valida o nome do monstro
// enviado pelo cliente contra este chefe — pedir a recompensa do chefe
// verdadeiro sem ter o caminho 'heroi' é rejeitado com 400.
function finalBossFor(path: "heroi" | "sobrevivente") {
  return path === "heroi"
    ? { id: "dragao-sombras", name: "Dragão das Sombras", hp: 1500, gold: 180, xp: 260, ending: "verdadeiro" }
    : { id: "dragao-enfraquecido", name: "Dragão Enfraquecido", hp: 1300, gold: 100, xp: 150, ending: "sobrevivente" };
}

// ---------- loot (itens de batalha) ----------

// Nomes de loot por slot e raridade (pt-BR). O bônus por raridade é fixo:
// arma = +dano por letra; armadura = % de redução do contra-ataque;
// amuleto = +vida máxima. O total por slot é limitado em equippedBonuses
// (arma +6, armadura 40%, amuleto +20 de vida).
const LOOT_NAMES: Record<string, Record<string, string[]>> = {
  arma: {
    Comum: ["Espada Enferrujada", "Adaga Cega", "Machado Velho"],
    Raro: ["Lâmina da Floresta", "Espada do Cavaleiro", "Arco Élfico"],
    Épico: ["Presa Sombria", "Lâmina Ancestral", "Espada do Guardião"],
  },
  armadura: {
    Comum: ["Armadura de Couro", "Escudo Rachado", "Elmo Amassado"],
    Raro: ["Armadura de Escamas", "Escudo da Floresta", "Elmo do Guardião"],
    Épico: ["Armadura Sombria", "Manto da Floresta", "Escudo Ancestral"],
  },
  amuleto: {
    Comum: ["Amuleto de Pedra", "Pingente Simples", "Colar de Dente"],
    Raro: ["Amuleto da Lua", "Pingente Encantado", "Colar da Fada"],
    Épico: ["Coração Sombrio", "Amuleto Ancestral", "Olho Sombrio"],
  },
};
const LOOT_BONUS: Record<string, Record<string, number>> = {
  arma: { Comum: 1, Raro: 3, Épico: 6 },
  armadura: { Comum: 10, Raro: 25, Épico: 40 },
  amuleto: { Comum: 5, Raro: 10, Épico: 20 },
};

interface LootItem {
  id: string;
  name: string;
  rarity: string;
  slot: string;
  bonus: number;
}

// Sorteio de loot por abate: monstro normal tem 12% de chance de dropar
// (Comum 70% / Raro 25% / Épico 5%); o chefe SEMPRE dropa
// (Raro 70% / Épico 30%).
function rollLoot(isBoss: boolean): LootItem | null {
  if (!isBoss && Math.random() >= 0.12) return null;
  const r = Math.random();
  const rarity = isBoss
    ? (r < 0.7 ? "Raro" : "Épico")
    : (r < 0.7 ? "Comum" : r < 0.95 ? "Raro" : "Épico");
  const slots = ["arma", "armadura", "amuleto"];
  const slot = slots[Math.floor(Math.random() * slots.length)];
  const names = LOOT_NAMES[slot][rarity];
  const name = names[Math.floor(Math.random() * names.length)];
  return {
    id: crypto.randomBytes(8).toString("hex"),
    name,
    rarity,
    slot,
    bonus: LOOT_BONUS[slot][rarity],
  };
}

// Bônus dos itens equipados (um por slot), já com os tetos por slot.
async function equippedBonuses(userId: number, d: AsyncDb = db) {
  const rows = await d.all<Row>("SELECT slot, bonus FROM hero_items WHERE user_id = ? AND equipped = 1", [userId]);
  let weaponDamage = 0;
  let armorReduction = 0;
  let maxLifeBonus = 0;
  for (const row of rows) {
    if (row.slot === "arma") weaponDamage += Number(row.bonus);
    else if (row.slot === "armadura") armorReduction += Number(row.bonus);
    else if (row.slot === "amuleto") maxLifeBonus += Number(row.bonus);
  }
  return {
    weaponDamage: Math.min(6, weaponDamage),
    armorReductionPct: Math.min(40, armorReduction),
    maxLifeBonus: Math.min(20, maxLifeBonus),
  };
}

// ISO no horário local do servidor, para o created_at usado no teto diário
// combinar com o "dia" do resto do app (todayStr, também local).
function nowLocalIso(): string {
  return new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString();
}

interface AuthedRequest extends Request {
  userId?: number;
  username?: string;
  displayName?: string;
}

async function auth(req: AuthedRequest, res: Response, next: NextFunction) {
  const cookies = parseCookies(req);
  const raw = cookies.session;
  if (!raw) return res.status(401).json({ error: "Não autenticado." });
  const [token, sig] = raw.split(".");
  if (!token || sig !== signToken(token)) return res.status(401).json({ error: "Sessão inválida." });
  const sess = await db.get<{ user_id: number; expires_at: string }>(
    "SELECT user_id, expires_at FROM sessions WHERE token = ?",
    [token],
  );
  if (!sess || new Date(sess.expires_at).getTime() < Date.now()) {
    return res.status(401).json({ error: "Sessão expirada." });
  }
  const user = await db.get<{ id: number; username: string; display_name: string | null }>("SELECT id, username, display_name FROM users WHERE id = ?", [sess.user_id]);
  if (!user) return res.status(401).json({ error: "Usuário não encontrado." });
  req.userId = user.id;
  req.username = user.username;
  req.displayName = user.display_name ?? user.username;
  next();
}

async function ensureProgress(userId: number, d: AsyncDb = db) {
  await d.run("INSERT INTO progress (user_id) VALUES (?) ON CONFLICT (user_id) DO NOTHING", [userId]);
  await d.run("INSERT INTO settings (user_id) VALUES (?) ON CONFLICT (user_id) DO NOTHING", [userId]);
}

async function getProgress(userId: number, d: AsyncDb = db) {
  await ensureProgress(userId, d);
  const p = await d.get<Row>("SELECT * FROM progress WHERE user_id = ?", [userId]);
  if (!p) throw new Error("progresso não encontrado");
  return {
    xp: Number(p.xp),
    level: Number(p.level),
    matches: Number(p.matches),
    streakDays: Number(p.streak_days),
    lastPlayDate: (p.last_play_date as string | null) ?? null,
    bestPpm: Number(p.best_ppm),
    totalCorrect: Number(p.total_correct),
    totalErrors: Number(p.total_errors),
    errorKeys: JSON.parse(String(p.error_keys || "{}")) as Record<string, number>,
    achievements: JSON.parse(String(p.achievements || "[]")) as string[],
    gold: Number(p.gold),
    potions: Number(p.potions),
    bigPotions: Number(p.big_potions ?? 0),
    weaponLevel: Number(p.weapon_level),
    armorLevel: Number(p.armor_level),
    heroLevel: Number(p.hero_level),
    heroXp: Number(p.hero_xp),
    // Batalhas de RPG/ondas já jogadas (monstros derrotados e ondas vencidas),
    // contadas no ato — inclusive as de aventuras abandonadas no meio.
    rpgBattles: Number(p.rpg_battles ?? 0),
    rpgWaveBattles: Number(p.rpg_wave_battles ?? 0),
  };
}

type Progress = Awaited<ReturnType<typeof getProgress>>;

/** Limpa teclas com erro vindas do cliente: chave curta, contagem inteira e limitada. */
function sanitizeErrorKeys(input: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!input || typeof input !== "object") return out;
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (typeof k !== "string" || k.length < 1 || k.length > 2) continue;
    const n = Math.max(0, Math.min(10000, Math.round(Number(v) || 0)));
    if (n > 0) out[k] = (out[k] || 0) + n;
    if (Object.keys(out).length >= 50) break;
  }
  return out;
}

/** Soma teclas com erro ao perfil do progresso (sem zerar o que já existe). */
function mergeErrorKeys(p: Progress, keys: Record<string, number>) {
  for (const [k, v] of Object.entries(keys)) p.errorKeys[k] = (p.errorKeys[k] || 0) + v;
}

async function saveProgress(userId: number, p: Progress, d: AsyncDb = db) {
  await d.run(
    `UPDATE progress SET xp=?, level=?, matches=?, streak_days=?, last_play_date=?,
     best_ppm=?, total_correct=?, total_errors=?, error_keys=?, achievements=?,
     gold=?, potions=?, big_potions=?, weapon_level=?, armor_level=?, hero_level=?, hero_xp=?,
     rpg_battles=?, rpg_wave_battles=?,
     updated_at=? WHERE user_id=?`,
    [
      p.xp, p.level, p.matches, p.streakDays, p.lastPlayDate, p.bestPpm,
      p.totalCorrect, p.totalErrors, JSON.stringify(p.errorKeys),
      JSON.stringify(p.achievements), p.gold, p.potions, p.bigPotions, p.weaponLevel,
      p.armorLevel, p.heroLevel, p.heroXp, p.rpgBattles, p.rpgWaveBattles,
      new Date().toISOString(), userId,
    ],
  );
}

/** Aplica o resultado de uma partida ao progresso. Retorna conquistas novas. */
async function applyResult(
  userId: number,
  r: { mode: string; ppm: number; accuracy: number; seconds: number; correct?: number; errors?: number; errorKeys?: Record<string, number>; rpg?: { monstersDefeated: number; won: boolean }; hour?: number; today?: string },
  d: AsyncDb = db,
): Promise<{ progress: Progress; xpEarned: number; stars: number; newAchievements: string[]; rpgKills: number; rpgWon: boolean }> {
  const p = await getProgress(userId, d);
  // RPG: valida e limita ANTES de qualquer conta — um valor forjado ou
  // negativo nunca chega à economia. Vitória só existe com os 4 monstros.
  const rpgKills = r.mode === "rpg"
    ? Math.max(0, Math.min(4, Math.round(Number(r.rpg?.monstersDefeated) || 0)))
    : 0;
  const rpgWon = r.mode === "rpg" && rpgKills === 4 && r.rpg?.won === true;
  // O "hoje" é o do jogador (enviado pelo cliente): o dia do mês do
  // prêmio diário e a sequência precisam ser os dele, não o UTC do servidor.
  const today = clientDate(r.today) ?? todayStr();
  let stars = starsFor(r.ppm, r.accuracy);
  let xpEarned = 10 + Math.round(r.ppm / 2) + stars * 5;
  if (r.mode === "diario") xpEarned = stars >= 2 ? 30 + (Number(today.slice(8, 10)) % 31) : 10; // prêmio diário: 30–60 XP com 2+ estrelas; senão 10 XP de participação
  if (r.mode === "rpg") {
    // A economia de RPG (ouro e XP do herói) vem SÓ de /api/rpg/reward, por
    // abate. Aqui fica só o XP da partida — e a derrota não premia nada.
    if (!rpgWon) {
      stars = 0;
      xpEarned = 0;
    } else {
      xpEarned = Math.min(200, 20 + rpgKills * 25);
    }
  }
  xpEarned = Math.max(0, Math.min(300, xpEarned));

  if (p.lastPlayDate) {
    const last = new Date(p.lastPlayDate + "T00:00:00Z");
    const diff = Math.round((new Date(today + "T00:00:00Z").getTime() - last.getTime()) / 86400000);
    if (diff === 1) p.streakDays += 1;
    else if (diff > 1) p.streakDays = 1;
  } else {
    p.streakDays = 1;
  }
  p.lastPlayDate = today;
  // Prêmio diário progressivo: completar o Desafio Diário com 2+ estrelas
  // vale mais quanto maior a sequência de dias seguidos (+5 XP e +5 🪙 por
  // dia além do primeiro, até +20 XP e +25 🪙). A sequência já foi
  // atualizada acima, então o bônus usa o valor de hoje.
  if (r.mode === "diario" && stars >= 2) {
    xpEarned += Math.min(20, Math.max(0, p.streakDays - 1) * 5);
    p.gold += Math.min(25, Math.max(0, p.streakDays - 1) * 5);
  }
  p.xp += xpEarned;
  p.level = levelForXp(p.xp);
  // M3 — "Partidas": uma por sessão concluída. Partidas clássicas (e
  // diário etc.) contam no fim da partida, aqui. RPG e ondas NÃO contam
  // aqui: cada batalha/onda vencida já conta 1 no ato do crédito (ver
  // /api/rpg/reward e /api/rpg/wave) — somar o fim da sessão junto
  // contaria a mesma sessão duas vezes, e uma corrida abandonada com
  // vitórias sumiria do contador.
  if (r.mode !== "rpg" && r.mode !== "ondas") p.matches += 1;
  p.bestPpm = Math.max(p.bestPpm, r.ppm);
  p.totalCorrect += r.correct ?? 0;
  p.totalErrors += r.errors ?? 0;
  // As teclas com erro chegam já limpas; o fim da partida manda só o que
  // ainda não foi registrado por abate/onda (o cliente guarda o marcador),
  // então nada aqui conta duas vezes.
  mergeErrorKeys(p, sanitizeErrorKeys(r.errorKeys));

  const have = new Set(p.achievements);
  const unlock = (id: string) => {
    if (!have.has(id)) {
      have.add(id);
      p.achievements.push(id);
      return id;
    }
    return null;
  };
  const news: string[] = [];
  const add = (id: string | null) => { if (id) news.push(id); };
  add(unlock("primeira-partida"));
  if (r.ppm >= 30) add(unlock("ppm-30"));
  if (r.ppm >= 50) add(unlock("ppm-50"));
  if (r.accuracy >= 100 && (r.correct ?? 0) > 0) add(unlock("sem-erro"));
  if (p.streakDays >= 7) add(unlock("semana-completa"));
  if (typeof r.hour === "number" && r.hour < 7) add(unlock("madrugador"));
  if (p.matches >= 10) add(unlock("aquecendo"));
  if (p.matches >= 25) add(unlock("veterano"));
  if (r.mode === "diario") add(unlock("desafio-cumprido"));
  if (rpgKills >= 1) add(unlock("heroi-aventura"));
  if (rpgWon) add(unlock("cacador-monstros"));

  await saveProgress(userId, p, d);
  return { progress: p, xpEarned, stars, newAchievements: news, rpgKills, rpgWon };
}

// ---------- rotas de conta ----------

app.post("/api/register", async (req, res) => {
  const { username, password, displayName } = req.body ?? {};
  if (typeof username !== "string" || username.trim().length < 3 || username.trim().length > 20) {
    return res.status(400).json({ error: "O nome de usuário precisa ter de 3 a 20 caracteres." });
  }
  if (!/^[A-Za-z0-9_.-]+$/.test(username.trim())) {
    return res.status(400).json({ error: "Use apenas letras, números, ponto, traço e sublinhado." });
  }
  if (typeof password !== "string" || password.length < 6) {
    return res.status(400).json({ error: "A senha precisa ter ao menos 6 caracteres." });
  }
  const name = username.trim();
  const display = typeof displayName === "string" && displayName.trim().length > 0
    ? displayName.trim().slice(0, 30)
    : name;
  const exists = await db.get("SELECT id FROM users WHERE username = ?", [name]);
  if (exists) return res.status(409).json({ error: "Esse nome de usuário já está em uso." });
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = hashPassword(password, salt);
  const info = await db.run("INSERT INTO users (username, password_hash, salt, display_name) VALUES (?, ?, ?, ?)", [name, hash, salt, display]);
  const userId = info.lastInsertRowid;
  if (!userId) {
    console.error("Registro falhou: INSERT em users não retornou id.");
    return res.status(500).json({ error: "Não foi possível criar a conta. Tente novamente." });
  }
  await ensureProgress(userId);
  res.status(201).json({ ok: true, userId });
});

app.post("/api/login", async (req, res) => {
  const { username, password } = req.body ?? {};
  const user = await db.get<Row>("SELECT * FROM users WHERE username = ?", [String(username ?? "").trim()]);
  if (!user) return res.status(401).json({ error: "Usuário ou senha incorretos." });
  const hash = hashPassword(String(password ?? ""), String(user.salt));
  if (!crypto.timingSafeEqual(Buffer.from(hash), Buffer.from(String(user.password_hash)))) {
    return res.status(401).json({ error: "Usuário ou senha incorretos." });
  }
  const token = crypto.randomBytes(32).toString("hex");
  const expires = new Date(Date.now() + SESSION_DAYS * 86400000).toISOString();
  await db.run("INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)", [token, user.id, expires]);
  res.setHeader(
    "Set-Cookie",
    `session=${token}.${signToken(token)}; HttpOnly; Path=/; Max-Age=${SESSION_DAYS * 86400}; SameSite=Lax`,
  );
  res.json({ ok: true, username: user.username });
});

app.post("/api/logout", auth, async (req: AuthedRequest, res) => {
  const raw = parseCookies(req).session || "";
  const token = raw.split(".")[0];
  if (token) await db.run("DELETE FROM sessions WHERE token = ?", [token]);
  res.setHeader("Set-Cookie", "session=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax");
  res.json({ ok: true });
});

app.get("/api/me", auth, async (req: AuthedRequest, res) => {
  res.json({ username: req.username, userId: req.userId, displayName: req.displayName ?? req.username });
});

// Trocar o nome de exibição (o nome que aparece no ranking e na saudação).
// É o mesmo nome pedido no cadastro; aqui ele pode ser editado depois,
// pela tela de Conta. Vazio volta ao nome de usuário. Máximo de 30 caracteres.
app.post("/api/account/display-name", auth, async (req: AuthedRequest, res) => {
  const { displayName } = req.body ?? {};
  if (typeof displayName !== "string") {
    return res.status(400).json({ error: "Informe o novo nome." });
  }
  const display = displayName.trim().slice(0, 30) || req.username;
  await db.run("UPDATE users SET display_name = ? WHERE id = ?", [display, req.userId]);
  res.json({ ok: true, displayName: display });
});

// Trocar a senha: exige a senha atual e uma nova senha com ao menos 6 caracteres.
// As demais sessões do usuário são invalidadas; a sessão atual continua válida.
app.post("/api/account/password", auth, async (req: AuthedRequest, res) => {
  const { currentPassword, newPassword } = req.body ?? {};
  if (typeof currentPassword !== "string" || typeof newPassword !== "string") {
    return res.status(400).json({ error: "Informe a senha atual e a nova senha." });
  }
  if (newPassword.length < 6) {
    return res.status(400).json({ error: "A nova senha precisa ter ao menos 6 caracteres." });
  }
  const user = await db.get<Row>("SELECT password_hash, salt FROM users WHERE id = ?", [req.userId]);
  if (!user || !verifyPassword(currentPassword, String(user.salt), String(user.password_hash))) {
    return res.status(401).json({ error: "A senha atual está incorreta." });
  }
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = hashPassword(newPassword, salt);
  await db.run("UPDATE users SET password_hash = ?, salt = ? WHERE id = ?", [hash, salt, req.userId]);
  // Invalida as outras sessões; a atual continua valendo.
  const currentToken = (parseCookies(req).session || "").split(".")[0];
  if (currentToken) {
    await db.run("DELETE FROM sessions WHERE user_id = ? AND token <> ?", [req.userId, currentToken]);
  } else {
    await db.run("DELETE FROM sessions WHERE user_id = ?", [req.userId]);
  }
  res.json({ ok: true });
});

// Excluir a conta: exige a senha atual como confirmação. Apaga o usuário e
// todos os seus dados (progresso, resultados, diário, configurações, presença
// e sessões) e invalida o cookie de sessão.
app.delete("/api/account", auth, async (req: AuthedRequest, res) => {
  const { password } = req.body ?? {};
  if (typeof password !== "string" || password.length === 0) {
    return res.status(400).json({ error: "Informe a sua senha para confirmar a exclusão." });
  }
  const user = await db.get<Row>("SELECT password_hash, salt FROM users WHERE id = ?", [req.userId]);
  if (!user || !verifyPassword(password, String(user.salt), String(user.password_hash))) {
    return res.status(401).json({ error: "A senha está incorreta." });
  }
  const userId = req.userId as number;
  // Apaga os dados dependentes antes do usuário (ordem explícita, além das
  // FKs com ON DELETE CASCADE do schema, para valer nos dois motores).
  await db.run("DELETE FROM sessions WHERE user_id = ?", [userId]);
  await db.run("DELETE FROM results WHERE user_id = ?", [userId]);
  await db.run("DELETE FROM daily_results WHERE user_id = ?", [userId]);
  await db.run("DELETE FROM rpg_adventures WHERE user_id = ?", [userId]);
  await db.run("DELETE FROM rpg_rewards WHERE user_id = ?", [userId]);
  await db.run("DELETE FROM rpg_worlds WHERE user_id = ?", [userId]);
  await db.run("DELETE FROM rpg_waves WHERE user_id = ?", [userId]);
  await db.run("DELETE FROM rpg_wave_rewards WHERE user_id = ?", [userId]);
  await db.run("DELETE FROM rpg_conduct WHERE user_id = ?", [userId]);
  await db.run("DELETE FROM hero_items WHERE user_id = ?", [userId]);
  await db.run("DELETE FROM progress WHERE user_id = ?", [userId]);
  await db.run("DELETE FROM settings WHERE user_id = ?", [userId]);
  await db.run("DELETE FROM presence WHERE user_id = ?", [userId]);
  await db.run("DELETE FROM users WHERE id = ?", [userId]);
  res.setHeader("Set-Cookie", "session=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax");
  res.json({ ok: true });
});

// ---------- progresso e partidas ----------

app.get("/api/progress", auth, async (req: AuthedRequest, res) => {
  const p = await getProgress(req.userId as number);
  const best = await db.all<Row>(
    "SELECT mode, MAX(ppm) AS ppm FROM results WHERE user_id = ? GROUP BY mode",
    [req.userId],
  );
  const records: Record<string, number> = {};
  for (const row of best) records[String(row.mode)] = Number(row.ppm);
  const history = await db.all<Row>(
    "SELECT ppm, accuracy, created_at FROM results WHERE user_id = ? ORDER BY created_at ASC LIMIT 60",
    [req.userId],
  );
  const rpgStats = await db.get<Row>(
    `SELECT COALESCE(SUM(CASE WHEN won = 1 THEN 1 ELSE 0 END), 0) AS wins,
            COALESCE(MAX(monsters_defeated), 0) AS best_kills
     FROM results WHERE user_id = ? AND mode = 'rpg'`,
    [req.userId],
  );
  // Meta diária ("jogue 3 partidas"): vale CADA sessão concluída, não só
  // as partidas clássicas. As linhas de results dos modos rpg/ondas são o
  // registro do FIM da aventura/corrida (uma por sessão) e NÃO entram aqui:
  // cada batalha vencida já conta por si — um abate em rpg_rewards, uma
  // onda vencida no best_wave da aventura — e somar o fim da sessão junto
  // contaria a mesma sessão duas vezes (o cliente faz o mesmo no
  // goalCounted; ver onMonsterDefeated/onWaveDefeated/endGame).
  // "Hoje" é o dia LOCAL do jogador (?today=, enviado pelo cliente): o
  // date('now') do SQLite é UTC e viraria o dia no horário errado.
  const today = clientDate(req.query.today) ?? todayStr();
  const matchesTodayRow = await db.get<Row>(
    "SELECT COUNT(*) AS n FROM results WHERE user_id = ? AND date(created_at) = ? AND mode NOT IN ('rpg', 'ondas')",
    [req.userId, today],
  );
  const rpgKillsTodayRow = await db.get<Row>(
    "SELECT COUNT(*) AS n FROM rpg_rewards WHERE user_id = ? AND substr(created_at, 1, 10) = ?",
    [req.userId, today],
  );
  const wavesTodayRow = await db.get<Row>(
    "SELECT COALESCE(SUM(best_wave), 0) AS n FROM rpg_waves WHERE user_id = ? AND substr(created_at, 1, 10) = ?",
    [req.userId, today],
  );
  const settings = await db.get<Row>("SELECT * FROM settings WHERE user_id = ?", [req.userId]);
  // RPG 2.0: mundos concluídos, melhor onda, conduta/destino e chefe final.
  const worldsRows = await db.all<Row>(
    "SELECT world_id FROM rpg_worlds WHERE user_id = ? AND completed = 1",
    [req.userId],
  );
  const completedWorlds = new Set(worldsRows.map((r) => String(r.world_id)));
  // Desbloqueio "gruda": um mundo desbloqueia quando o anterior é
  // concluído e CONTINUA desbloqueado mesmo que o anterior seja rejogado
  // (conclusão apagada por /api/rpg/replay-world) — basta o jogador já
  // ter passado por ele (ele mesmo ou um mundo depois concluído). Sem
  // isso, rejogar a caverna trancaria a floresta no meio da jornada.
  const furthestCompleted = Math.max(-1, ...[...completedWorlds].map((w) => WORLD_ORDER.indexOf(w)));
  const rpgWorlds: Record<string, { unlocked: boolean; completed: boolean }> = {};
  WORLD_ORDER.forEach((w, i) => {
    rpgWorlds[w] = {
      unlocked: i === 0 || i <= furthestCompleted + 1,
      completed: completedWorlds.has(w),
    };
  });
  const bestWaveRow = await db.get<Row>(
    "SELECT COALESCE(MAX(best_wave), 0) AS best FROM rpg_waves WHERE user_id = ?",
    [req.userId],
  );
  const conduct = await getConduct(req.userId as number);
  const destinyPath = destinyFor(conduct);
  res.json({
    ...p,
    // Partidas concluídas hoje (para a meta diária da Início): clássicas
    // + batalhas de RPG vencidas + ondas vencidas (ver as consultas acima).
    matchesToday: Number(matchesTodayRow?.n ?? 0) + Number(rpgKillsTodayRow?.n ?? 0) + Number(wavesTodayRow?.n ?? 0),
    rpgWins: Number(rpgStats?.wins ?? 0),
    rpgBestKills: Number(rpgStats?.best_kills ?? 0),
    rpgBestWave: Number(bestWaveRow?.best ?? 0),
    rpgWorlds,
    rpgDestiny: {
      path: destinyPath,
      heroicBattles: conduct.heroicBattles,
      totalBattles: conduct.totalBattles,
      potionsUsed: conduct.potionsUsed,
      accuracy: conductAccuracy(conduct),
    },
    rpgFinalBoss: finalBossFor(destinyPath),
    achievements: p.achievements.map((id) => ({ id, name: ACHIEVEMENTS[id] ?? id })),
    allAchievements: Object.entries(ACHIEVEMENTS).map(([id, name]) => ({ id, name, unlocked: p.achievements.includes(id) })),
    records,
    history: history.map((h) => ({ ppm: Number(h.ppm), accuracy: Number(h.accuracy), date: String(h.created_at).slice(0, 10) })),
    settings: settings
      ? {
          theme: settings.theme, sound: settings.sound, volume: settings.volume,
          vibration: Boolean(settings.vibration), fontSize: settings.font_size,
          soundOn: Boolean(settings.sound_on), hardcore: Boolean(settings.hardcore),
          hardcoreStreak: Number(settings.hardcore_streak),
          focusMode: Boolean(settings.focus_mode ?? 1),
        }
      : null,
  });
});

app.post("/api/saveResult", auth, async (req: AuthedRequest, res) => {
  const userId = req.userId as number;
  const b = req.body ?? {};
  const mode = String(b.mode || "classico");
  const ppm = Math.max(0, Math.min(400, Math.round(Number(b.ppm) || 0)));
  const accuracy = Math.max(0, Math.min(100, Number(b.accuracy) || 0));
  const seconds = Math.max(0, Number(b.seconds) || 0);
  const correct = Math.max(0, Math.round(Number(b.correct) || 0));
  const errors = Math.max(0, Math.round(Number(b.errors) || 0));
  const errorKeys = (b.errorKeys && typeof b.errorKeys === "object" ? b.errorKeys : {}) as Record<string, number>;
  const hour = new Date().getHours();
  // A data é a LOCAL do jogador, enviada no corpo (date: "YYYY-MM-DD"):
  // o servidor está em UTC e uma partida às 23h54 em São Paulo cairia
  // no dia seguinte. Sem date no corpo, cai no dia do servidor.
  const today = clientDate(b.date) ?? todayStr();

  if (mode === "diario") {
    const done = await db.get("SELECT id FROM daily_results WHERE user_id = ? AND play_date = ?", [userId, today]);
    if (done) return res.status(409).json({ error: "O Desafio Diário de hoje já foi concluído. Volte amanhã!" });
  }
  const adventureId = typeof b.adventureId === "string" ? b.adventureId : "";
  // Economia + registro da partida numa só transação: ou tudo é salvo, ou nada.
  // RPG não credita ouro nem XP de herói aqui — isso vem de /api/rpg/reward.
  const { progress, xpEarned, stars, newAchievements, rpgKills, rpgWon } = await db.transaction(async (tx) => {
    const out = await applyResult(userId, {
      mode, ppm, accuracy, seconds, correct, errors, errorKeys, hour, today,
      rpg: b.rpg ? { monstersDefeated: Number(b.rpg.monstersDefeated) || 0, won: Boolean(b.rpg.won) } : undefined,
    }, tx);
    // created_at com a DATA local do jogador (a hora é a do servidor, só
    // para manter a ordem das partidas no mesmo dia): é essa data que o
    // gráfico mostra (history[].date) e que a meta usa.
    const createdAt = today + " " + new Date().toISOString().slice(11, 19);
    await tx.run(
      "INSERT INTO results (user_id, mode, ppm, accuracy, seconds, stars, xp, monsters_defeated, won, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [userId, mode, ppm, accuracy, seconds, out.stars, out.xpEarned, out.rpgKills, out.rpgWon ? 1 : 0, createdAt],
    );
    if (mode === "diario") {
      await tx.run(
        "INSERT INTO daily_results (user_id, play_date, ppm, accuracy, xp) VALUES (?, ?, ?, ?, ?)",
        [userId, today, ppm, accuracy, out.xpEarned],
      );
    }
    if (mode === "rpg" && adventureId) {
      await tx.run(
        "UPDATE rpg_adventures SET finished = 1 WHERE user_id = ? AND adventure_id = ?",
        [userId, adventureId],
      );
    }
    return out;
  });
  res.json({
    ok: true, xpEarned, stars, level: progress.level, totalXp: progress.xp,
    newAchievements: newAchievements.map((id) => ({ id, name: ACHIEVEMENTS[id] ?? id })),
  });
});

app.get("/api/daily", auth, async (req: AuthedRequest, res) => {
  // O "hoje" do desafio é o dia LOCAL do jogador (?today=, enviado pelo
  // cliente): sem ele, quem joga às 23h54 já estaria no "amanhã" do servidor.
  const today = clientDate(req.query.today) ?? todayStr();
  const done = await db.get<Row>("SELECT ppm, accuracy, xp FROM daily_results WHERE user_id = ? AND play_date = ?", [req.userId, today]);
  res.json({
    date: today,
    played: Boolean(done),
    best: done ? { ppm: Number(done.ppm), accuracy: Number(done.accuracy), xp: Number(done.xp) } : null,
  });
});

// Reivindicar progresso de convidado: envia as partidas feitas sem conta,
// além das configurações, do estado do herói (ouro/XP de RPG) e do diário feito no dia.
// Tudo o que o convidado conquistou neste aparelho passa para a conta.
app.post("/api/claim", auth, async (req: AuthedRequest, res) => {
  const userId = req.userId as number;
  const results = Array.isArray(req.body?.results) ? req.body.results : [];
  // "Hoje" local do jogador (today no corpo), para a sequência e o diário
  // reivindicados: o servidor está em UTC e não sabe o fuso do aparelho.
  const today = clientDate(req.body?.today) ?? todayStr();
  let claimed = 0;
  let dailyClaimed = false;
  // Todas as partidas reivindicadas entram numa só transação. RPG não
  // credita ouro nem XP de herói aqui (isso já veio por abate, no cliente
  // convidado, e entra uma só vez no bloco do herói abaixo).
  await db.transaction(async (tx) => {
    for (const r of results.slice(0, 200)) {
      const mode = String(r.mode || "classico");
      const ppm = Math.max(0, Math.min(400, Math.round(Number(r.ppm) || 0)));
      const accuracy = Math.max(0, Math.min(100, Number(r.accuracy) || 0));
      // A data é a LOCAL do jogador no dia em que jogou (cada resultado
      // traz a sua): sem isso, o diário e a sequência reivindicados
      // cairiam no dia UTC do servidor.
      const rToday = clientDate(r.date) ?? today;
      if (mode === "diario") {
        // O diário só vale uma vez por dia: se já foi feito na conta, não transfere de novo.
        const done = await tx.get("SELECT id FROM daily_results WHERE user_id = ? AND play_date = ?", [userId, rToday]);
        if (done) continue;
        dailyClaimed = true;
      }
      const { xpEarned, stars, rpgKills, rpgWon } = await applyResult(userId, {
        mode, ppm, accuracy, seconds: Number(r.seconds) || 0,
        correct: Number(r.correct) || 0, errors: Number(r.errors) || 0,
        errorKeys: (r.errorKeys as Record<string, number>) || {}, hour: new Date().getHours(), today: rToday,
        rpg: mode === "rpg" && r.rpg ? { monstersDefeated: Number(r.rpg.monstersDefeated) || 0, won: Boolean(r.rpg.won) } : undefined,
      }, tx);
      // created_at com a DATA local do jogador (a hora é a do servidor):
      // é essa data que o gráfico mostra (history[].date).
      const createdAt = rToday + " " + new Date().toISOString().slice(11, 19);
      await tx.run(
        "INSERT INTO results (user_id, mode, ppm, accuracy, seconds, stars, xp, monsters_defeated, won, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [userId, mode, ppm, accuracy, Number(r.seconds) || 0, stars, xpEarned, rpgKills, rpgWon ? 1 : 0, createdAt],
      );
      if (mode === "diario") {
        await tx.run(
          "INSERT INTO daily_results (user_id, play_date, ppm, accuracy, xp) VALUES (?, ?, ?, ?, ?) ON CONFLICT (user_id, play_date) DO NOTHING",
          [userId, rToday, ppm, accuracy, xpEarned],
        );
      }
      claimed += 1;
    }
  });
  // Batalhas de RPG/ondas do convidado e as teclas com erro das batalhas
  // sem resultado (aventura abandonada, ondas no meio): entram uma só vez.
  // Os resultados transferidos acima já trazem as teclas das partidas
  // concluídas, então aqui só entra o resto (errorKeys), que o cliente
  // calcula como o que está no perfil local menos o que está nos resultados.
  const claimKeys = sanitizeErrorKeys(req.body?.errorKeys);
  const claimRpgBattles = Math.max(0, Math.min(9999, Math.round(Number(req.body?.rpgBattles) || 0)));
  const claimWaveBattles = Math.max(0, Math.min(9999, Math.round(Number(req.body?.rpgWaveBattles) || 0)));
  if (Object.keys(claimKeys).length || claimRpgBattles || claimWaveBattles) {
    const p = await getProgress(userId);
    mergeErrorKeys(p, claimKeys);
    p.rpgBattles += claimRpgBattles;
    p.rpgWaveBattles += claimWaveBattles;
    // M3: cada batalha/onda vencida do convidado é uma partida — como no
    // crédito direto (as partidas rpg/ondas transferidas acima não somam
    // em applyResult, então nada conta duas vezes).
    p.matches += claimRpgBattles + claimWaveBattles;
    await saveProgress(userId, p);
  }
  // Conquistas e sequência de dias do convidado: entram na conta. Só ids
  // conhecidos entram; a sequência só é adotada se ainda estiver viva
  // (último dia jogado hoje ou ontem) — uma sequência antiga e quebrada
  // não volta. Fica a maior das duas sequências.
  const claimAchievements = Array.isArray(req.body?.achievements) ? req.body.achievements : [];
  const validClaimAch = claimAchievements.filter(
    (id: unknown): id is string => typeof id === "string" && Object.prototype.hasOwnProperty.call(ACHIEVEMENTS, id),
  );
  const claimStreak = req.body?.streak;
  const gsDays = Math.max(0, Math.min(365, Math.round(Number(claimStreak?.streakDays) || 0)));
  const gsLast = typeof claimStreak?.lastPlayDate === "string" ? claimStreak.lastPlayDate : "";
  const yesterday = yesterdayFor(today);
  const streakAlive = gsDays > 0 && /^\d{4}-\d{2}-\d{2}$/.test(gsLast) && (gsLast === today || gsLast === yesterday);
  if (validClaimAch.length || streakAlive) {
    const p = await getProgress(userId);
    let changed = false;
    for (const id of validClaimAch) {
      if (!p.achievements.includes(id)) { p.achievements.push(id); changed = true; }
    }
    if (streakAlive) {
      if (gsDays > p.streakDays) { p.streakDays = gsDays; changed = true; }
      if (!p.lastPlayDate || gsLast > p.lastPlayDate) { p.lastPlayDate = gsLast; changed = true; }
    }
    if (changed) await saveProgress(userId, p);
  }
  // O diário foi feito como convidado mas a partida não veio nos resultados:
  // marca como feito na conta sem premiar de novo.
  const dailyDone = String(req.body?.dailyDone || "");
  if (dailyDone === today && !dailyClaimed) {
    await db.run(
      "INSERT INTO daily_results (user_id, play_date, ppm, accuracy, xp) VALUES (?, ?, ?, ?, ?) ON CONFLICT (user_id, play_date) DO NOTHING",
      [userId, dailyDone, 0, 0, 0],
    );
  }
  // Configurações do convidado (tema, som, volume, fonte, vibração).
  const s = req.body?.settings;
  if (s && typeof s === "object") {
    const theme = String(s.theme || "noite-laranja");
    const sound = String(s.sound || "classico");
    const volume = ["baixo", "normal", "alto"].includes(String(s.volume)) ? String(s.volume) : "normal";
    const fontSize = ["pequeno", "medio", "grande"].includes(String(s.fontSize)) ? String(s.fontSize) : "medio";
    await db.run(
      `UPDATE settings SET theme=?, sound=?, volume=?, vibration=?, font_size=?, sound_on=?
       WHERE user_id=?`,
      [theme, sound, volume, s.vibration === false ? 0 : 1, fontSize, s.soundOn === false ? 0 : 1, userId],
    );
  }
  // Herói do convidado: ouro e XP de RPG ganhos sem conta passam para a conta.
  // O ouro/XP do convidado já inclui os créditos por abate do cliente, e o
  // applyResult acima não credita economia de RPG — então entra uma só vez.
  // Arma/armadura: fica o maior nível dos dois; poções: somam.
  const h = req.body?.hero;
  if (h && typeof h === "object") {
    const p = await getProgress(userId);
    p.gold += Math.max(0, Math.round(Number(h.gold) || 0));
    p.potions += Math.max(0, Math.round(Number(h.potions) || 0));
    p.bigPotions += Math.max(0, Math.round(Number(h.bigPotions) || 0));
    p.weaponLevel = Math.max(p.weaponLevel, Math.max(0, Math.min(4, Math.round(Number(h.weaponLevel) || 0))));
    p.armorLevel = Math.max(p.armorLevel, Math.max(0, Math.min(4, Math.round(Number(h.armorLevel) || 0))));
    p.heroXp += Math.max(0, Math.round(Number(h.heroXp) || 0));
    p.heroLevel = Math.max(p.heroLevel, Math.max(1, Math.round(Number(h.heroLevel) || 1)));
    while (p.heroXp >= p.heroLevel * 100) {
      p.heroXp -= p.heroLevel * 100;
      p.heroLevel += 1;
    }
    await saveProgress(userId, p);
  }
  // RPG 2.0 do convidado: mundos concluídos, melhor onda, itens de loot e
  // conduta (caminho do destino). Tudo soma sem duplicar: mundos e itens
  // usam ON CONFLICT DO NOTHING, a onda fica com o maior valor e a conduta
  // soma aos contadores da conta.
  const guestWorlds = req.body?.worlds;
  const worldList: string[] = Array.isArray(guestWorlds)
    ? guestWorlds.filter((w): w is string => typeof w === "string")
    : (guestWorlds && typeof guestWorlds === "object"
        ? Object.entries(guestWorlds).filter(([, done]) => done === true).map(([w]) => w)
        : []);
  for (const w of worldList) {
    if (!RPG_WORLDS[w]) continue;
    await db.run(
      "INSERT INTO rpg_worlds (user_id, world_id, completed, completed_at) VALUES (?, ?, 1, ?) " +
        "ON CONFLICT (user_id, world_id) DO UPDATE SET completed = 1",
      [userId, w, nowLocalIso()],
    );
  }
  const bestWave = Math.max(0, Math.min(999, Math.round(Number(req.body?.bestWave) || 0)));
  if (bestWave > 0) {
    const cur = await db.get<{ best_wave: number }>(
      "SELECT best_wave FROM rpg_waves WHERE user_id = ? AND adventure_id = 'guest-claim'",
      [userId],
    );
    if (cur) {
      await db.run(
        "UPDATE rpg_waves SET best_wave = ? WHERE user_id = ? AND adventure_id = 'guest-claim'",
        [Math.max(Number(cur.best_wave), bestWave), userId],
      );
    } else {
      // Data sentinela (nunca é "hoje"): esta linha guarda o melhor de
      // ondas do convidado ao longo da vida, não as ondas vencidas hoje —
      // sem a data, o claim inflaria a meta diária com ondas antigas.
      await db.run(
        "INSERT INTO rpg_waves (user_id, adventure_id, best_wave, created_at) VALUES (?, 'guest-claim', ?, '2000-01-01T00:00:00.000Z')",
        [userId, bestWave],
      );
    }
  }
  const guestItems = Array.isArray(req.body?.items) ? req.body.items : [];
  for (const it of guestItems.slice(0, 200)) {
    if (!it || typeof it !== "object") continue;
    const itemId = typeof it.id === "string" ? it.id : "";
    const slot = it.slot === "arma" || it.slot === "armadura" || it.slot === "amuleto" ? it.slot : null;
    const rarity = it.rarity === "Comum" || it.rarity === "Raro" || it.rarity === "Épico" ? it.rarity : null;
    if (!/^[A-Za-z0-9-]{4,64}$/.test(itemId) || !slot || !rarity || typeof it.name !== "string") continue;
    const bonus = Math.max(0, Math.min(40, Math.round(Number(it.bonus) || 0)));
    await db.run(
      "INSERT INTO hero_items (item_id, user_id, name, rarity, slot, bonus, equipped, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?) " +
        "ON CONFLICT (user_id, item_id) DO NOTHING",
      [itemId, userId, it.name.slice(0, 60), rarity, slot, bonus, nowLocalIso()],
    );
    if (it.equipped === true) {
      await db.run("UPDATE hero_items SET equipped = 0 WHERE user_id = ? AND slot = ? AND item_id <> ?", [userId, slot, itemId]);
      await db.run("UPDATE hero_items SET equipped = 1 WHERE user_id = ? AND item_id = ?", [userId, itemId]);
    }
  }
  const gc = req.body?.conduct;
  if (gc && typeof gc === "object") {
    const hb = Math.max(0, Math.round(Number(gc.heroicBattles) || 0));
    const tb = Math.max(0, Math.round(Number(gc.totalBattles) || 0));
    const pu = Math.max(0, Math.round(Number(gc.potionsUsed) || 0));
    let accSum = Math.max(0, Number(gc.accSum) || 0);
    let accCount = Math.max(0, Math.round(Number(gc.accCount) || 0));
    // O convidado pode mandar só a precisão média: reconstrói a soma.
    if ((!accSum || !accCount) && typeof gc.accuracy === "number" && tb > 0) {
      accSum = Math.max(0, Math.min(100, gc.accuracy)) * tb;
      accCount = tb;
    }
    await getConduct(userId);
    await db.run(
      "UPDATE rpg_conduct SET heroic_battles = heroic_battles + ?, total_battles = total_battles + ?, " +
        "potions_used = potions_used + ?, acc_sum = acc_sum + ?, acc_count = acc_count + ? WHERE user_id = ?",
      [hb, tb, pu, accSum, accCount, userId],
    );
  }
  res.json({ ok: true, claimed });
});

// ---------- ranking e presença ----------

app.get("/api/ranking", async (_req, res) => {
  const rows = await db.all<Row>(
    `SELECT u.username, u.display_name, COALESCE(MAX(r.ppm), 0) AS best_ppm,
            COALESCE(p.xp, 0) AS xp, COALESCE(p.level, 1) AS level,
            COALESCE(p.matches, 0) AS matches,
            pr.last_seen AS last_seen
     FROM users u
     LEFT JOIN results r ON r.user_id = u.id
     LEFT JOIN progress p ON p.user_id = u.id
     LEFT JOIN presence pr ON pr.user_id = u.id
     GROUP BY u.id, u.username, u.display_name, p.xp, p.level, p.matches, pr.last_seen
     ORDER BY best_ppm DESC, xp DESC`,
  );
  const now = Date.now();
  const ranking = rows.map((row, i) => ({
    position: i + 1,
    username: String(row.username),
    displayName: String((row.display_name as string | null) ?? row.username),
    bestPpm: Number(row.best_ppm),
    xp: Number(row.xp),
    level: Number(row.level),
    matches: Number(row.matches),
    online: row.last_seen ? now - new Date(String(row.last_seen)).getTime() < 3 * 60 * 1000 : false,
  }));
  res.json({ ranking });
});

app.post("/api/heartbeat", auth, async (req: AuthedRequest, res) => {
  const now = new Date().toISOString();
  await db.run(
    "INSERT INTO presence (user_id, last_seen) VALUES (?, ?) " +
      "ON CONFLICT(user_id) DO UPDATE SET last_seen = ?",
    [req.userId, now, now],
  );
  res.json({ ok: true });
});

// ---------- herói: loja e poções ----------

// Credita UM abate de monstro: ouro e XP do herói fixos por mundo e por
// abate (ver RPG_WORLDS; o chefe do castelo segue o destino do jogador).
// Os abates de uma aventura são sequenciais (1, 2, 3, 4) e cada um só é
// creditado uma vez; há um teto de 960 de ouro de RPG por usuário por dia.
// O corpo aceita ainda a conduta da batalha — minLife (menor fração de vida
// do herói, 0..1), accuracy (precisão da batalha, 0..100) e flawless (true
// quando o mundo foi terminado com a vida cheia) — que alimenta o destino.
//
// Habilidades e Fúria são efeitos só do cliente (o frontend controla os
// tempos de recarga). A recompensa por abate é FIXA por monstro/mundo:
// nenhum bônus de dano do cliente pode inflar ouro ou XP.
app.post("/api/rpg/reward", auth, async (req: AuthedRequest, res) => {
  const userId = req.userId as number;
  const b = req.body ?? {};
  const adventureId = typeof b.adventureId === "string" ? b.adventureId : "";
  const worldId = typeof b.worldId === "string" ? b.worldId : "caverna";
  const world = RPG_WORLDS[worldId];
  const killIndex = Math.round(Number(b.killIndex) || 0);
  const monster = typeof b.monster === "string" ? b.monster : "";
  const minLife = typeof b.minLife === "number" ? Math.max(0, Math.min(1, b.minLife)) : null;
  const accuracy = typeof b.accuracy === "number" ? Math.max(0, Math.min(100, b.accuracy)) : null;
  const flawless = b.flawless === true;
  // Teclas com erro desta batalha (só o que o cliente ainda não registrou).
  const errorKeys = sanitizeErrorKeys(b.errorKeys);
  // O dia é o LOCAL do jogador (date no corpo): o teto diário de ouro e a
  // meta contam o abate no dia dele, não no dia UTC do servidor.
  const today = clientDate(b.date) ?? todayStr();
  if (!/^[A-Za-z0-9-]{8,64}$/.test(adventureId)) {
    return res.status(400).json({ error: "adventureId inválido." });
  }
  if (!world) {
    return res.status(400).json({ error: "Mundo desconhecido." });
  }
  if (killIndex < 1 || killIndex > 4) {
    return res.status(400).json({ error: "killIndex precisa ser 1, 2, 3 ou 4." });
  }
  const isBoss = killIndex === 4;
  const isFinalBoss = worldId === "castelo" && isBoss;
  try {
    const out = await db.transaction(async (tx) => {
      // O destino ANTES desta batalha é o que define o chefe final: o
      // cliente mostra o chefe com base nele, e o nome enviado aqui precisa
      // bater com ele — pedir a recompensa do chefe verdadeiro sem ter o
      // caminho 'heroi' é rejeitado.
      const conductBefore = await getConduct(userId, tx);
      const destinyBefore = destinyFor(conductBefore);
      let expectedMonster: string;
      let gold: number;
      let xp: number;
      let ending: string | null = null;
      if (isFinalBoss) {
        const boss = finalBossFor(destinyBefore);
        expectedMonster = boss.name;
        gold = boss.gold;
        xp = boss.xp;
        ending = boss.ending;
      } else {
        expectedMonster = world.monsters[killIndex - 1] as string;
        gold = world.gold[killIndex - 1];
        xp = world.xp[killIndex - 1];
      }
      if (monster !== expectedMonster) {
        throw new ApiError(400, "O monstro não corresponde a esse abate.");
      }
      // Desbloqueio de mundo: floresta exige a caverna concluída; castelo
      // exige a floresta concluída — mas o desbloqueio "gruda": quem já
      // concluiu este mundo (ou um depois dele) continua podendo jogar
      // nele mesmo depois de rejogar o mundo anterior (ver /api/progress).
      if (worldId === "floresta" || worldId === "castelo") {
        const idx = WORLD_ORDER.indexOf(worldId);
        const gateWorlds = WORLD_ORDER.slice(idx - 1);
        const placeholders = gateWorlds.map(() => "?").join(",");
        const unlocked = await tx.get(
          `SELECT 1 AS one FROM rpg_worlds WHERE user_id = ? AND world_id IN (${placeholders}) AND completed = 1`,
          [userId, ...gateWorlds],
        );
        if (!unlocked) {
          throw new ApiError(403, "Complete o mundo anterior para desbloquear este mundo.");
        }
      }
      // Idempotência primeiro: um abate já creditado devolve 409, mesmo
      // que a aventura já tenha avançado ou terminado desde então.
      const already = await tx.get(
        "SELECT 1 AS one FROM rpg_rewards WHERE user_id = ? AND adventure_id = ? AND kill_index = ?",
        [userId, adventureId, killIndex],
      );
      if (already) throw new ApiError(409, "Essa recompensa já foi creditada.");
      const adv = await tx.get<{ kills: number; finished: number; world_id: string }>(
        "SELECT kills, finished, world_id FROM rpg_adventures WHERE user_id = ? AND adventure_id = ?",
        [userId, adventureId],
      );
      if (adv && Number(adv.finished) === 1) {
        throw new ApiError(400, "Essa aventura já foi finalizada.");
      }
      if (adv && String(adv.world_id) !== worldId) {
        throw new ApiError(400, "Essa aventura pertence a outro mundo.");
      }
      const kills = adv ? Number(adv.kills) : 0;
      if (kills !== killIndex - 1) {
        throw new ApiError(400, "Os abates precisam seguir a ordem: 1, 2, 3 e 4.");
      }
      const cap = await tx.get<{ total: number }>(
        "SELECT COALESCE(SUM(gold), 0) AS total FROM rpg_rewards WHERE user_id = ? AND substr(created_at, 1, 10) = ?",
        [userId, today],
      );
      if (Number(cap?.total ?? 0) + gold > RPG_DAILY_GOLD_CAP) {
        throw new ApiError(429, "Limite diário de ouro de RPG atingido (960 por dia).");
      }
      const now = nowLocalIso();
      await tx.run(
        "INSERT INTO rpg_adventures (adventure_id, user_id, world_id, kills, finished, created_at) VALUES (?, ?, ?, 0, 0, ?) " +
          "ON CONFLICT (user_id, adventure_id) DO NOTHING",
        [adventureId, userId, worldId, now],
      );
      // A condição kills = killIndex - 1 e finished = 0 protege contra
      // corridas: só uma das requisições concorrentes atualiza a linha.
      const upd = await tx.run(
        "UPDATE rpg_adventures SET kills = ? WHERE user_id = ? AND adventure_id = ? AND finished = 0 AND kills = ?",
        [killIndex, userId, adventureId, killIndex - 1],
      );
      if (upd.changes !== 1) {
        throw new ApiError(400, "Os abates precisam seguir a ordem: 1, 2, 3 e 4.");
      }
      const ins = await tx.run(
        "INSERT INTO rpg_rewards (user_id, adventure_id, kill_index, gold, xp, min_life, accuracy, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) " +
          "ON CONFLICT (user_id, adventure_id, kill_index) DO NOTHING",
        // created_at com a DATA local do jogador (a hora é a do servidor,
        // só para manter a ordem dos abates no mesmo dia): é essa data que
        // o teto diário e a meta usam.
        [userId, adventureId, killIndex, gold, xp, minLife, accuracy, today + " " + now.slice(11, 19)],
      );
      if (ins.changes !== 1) {
        throw new ApiError(409, "Essa recompensa já foi creditada.");
      }
      // Conduta desta batalha: soma aos agregados do destino. Sem minLife
      // ou accuracy no corpo, a batalha conta no total, mas não como
      // heroica nem na precisão.
      await tx.run(
        "UPDATE rpg_conduct SET total_battles = total_battles + 1, " +
          "heroic_battles = heroic_battles + ?, acc_sum = acc_sum + ?, acc_count = acc_count + ? " +
          "WHERE user_id = ?",
        [minLife !== null && minLife >= 0.5 ? 1 : 0, accuracy ?? 0, accuracy !== null ? 1 : 0, userId],
      );
      // Loot: chefe sempre dropa; monstro normal tem 12% de chance.
      const loot = rollLoot(isBoss);
      if (loot) {
        await tx.run(
          "INSERT INTO hero_items (item_id, user_id, name, rarity, slot, bonus, equipped, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)",
          [loot.id, userId, loot.name, loot.rarity, loot.slot, loot.bonus, now],
        );
      }
      // Chefe derrotado = mundo concluído.
      let worldCompleted = false;
      if (isBoss) {
        await tx.run(
          "INSERT INTO rpg_worlds (user_id, world_id, completed, completed_at) VALUES (?, ?, 1, ?) " +
            "ON CONFLICT (user_id, world_id) DO UPDATE SET completed = 1, completed_at = ?",
          [userId, worldId, now, now],
        );
        worldCompleted = true;
      }
      const p = await getProgress(userId, tx);
      // A batalha e as teclas com erro dela entram no progresso junto com a
      // recompensa, dentro da mesma transação. Um 409 (repetição do mesmo
      // abate) nunca chega aqui — o crédito já foi recusado antes — então
      // nem a batalha nem as teclas contam duas vezes. O teto diário de
      // ouro (429) também recusa antes: nessa batalha nada é registrado.
      // M3: a batalha vencida é uma partida (ver applyResult).
      p.rpgBattles += 1;
      p.matches += 1;
      mergeErrorKeys(p, errorKeys);
      p.gold += gold;
      p.heroXp += xp;
      while (p.heroXp >= p.heroLevel * 100) {
        p.heroXp -= p.heroLevel * 100;
        p.heroLevel += 1;
      }
      const have = new Set(p.achievements);
      const news: string[] = [];
      const unlock = (id: string) => {
        if (!have.has(id)) {
          have.add(id);
          p.achievements.push(id);
          news.push(id);
        }
      };
      if (isBoss) unlock("boss_slayer");
      if (isBoss && flawless) unlock("flawless_world");
      if (loot && loot.rarity === "Épico") unlock("epic_loot");
      await saveProgress(userId, p, tx);
      const conductAfter = await getConduct(userId, tx);
      return {
        gold, xp, goldTotal: p.gold, heroLevel: p.heroLevel, heroXp: p.heroXp,
        worldId, killIndex, monster, loot, worldCompleted, ending,
        newAchievements: news.map((id) => ({ id, name: ACHIEVEMENTS[id] ?? id })),
        destiny: {
          path: destinyFor(conductAfter),
          heroicBattles: conductAfter.heroicBattles,
          totalBattles: conductAfter.totalBattles,
          potionsUsed: conductAfter.potionsUsed,
          accuracy: conductAccuracy(conductAfter),
        },
      };
    });
    res.json({ ok: true, ...out });
  } catch (e) {
    if (e instanceof ApiError) return res.status(e.status).json({ error: e.message });
    throw e;
  }
});

// Registra a melhor onda alcançada numa aventura (modo ondas). A onda é
// validada (1..999) e a melhor por aventura e a melhor geral do usuário são
// mantidas — enviar a mesma onda de novo não duplica nada.
app.post("/api/rpg/wave", auth, async (req: AuthedRequest, res) => {
  const userId = req.userId as number;
  const b = req.body ?? {};
  const adventureId = typeof b.adventureId === "string" ? b.adventureId : "";
  const wave = Math.round(Number(b.wave) || 0);
  // Teclas com erro desta onda (só o que o cliente ainda não registrou).
  const errorKeys = sanitizeErrorKeys(b.errorKeys);
  // O dia é o LOCAL do jogador (date no corpo): a meta conta a corrida
  // no dia em que ela começou para ele, não no dia UTC do servidor.
  const today = clientDate(b.date) ?? todayStr();
  if (!/^[A-Za-z0-9-]{8,64}$/.test(adventureId)) {
    return res.status(400).json({ error: "adventureId inválido." });
  }
  if (wave < 1 || wave > 999) {
    return res.status(400).json({ error: "A onda precisa ser de 1 a 999." });
  }
  const out = await db.transaction(async (tx) => {
    const row = await tx.get<{ best_wave: number }>(
      "SELECT best_wave FROM rpg_waves WHERE user_id = ? AND adventure_id = ?",
      [userId, adventureId],
    );
    const prevBest = Number(row?.best_wave ?? 0);
    const adventureBest = Math.max(wave, prevBest);
    // Ondas vencidas de verdade desde o último registro: é o que conta no
    // progresso. Repetir a mesma onda (reenvio) dá zero — nem a batalha
    // nem as teclas contam duas vezes.
    const newWaves = adventureBest - prevBest;
    if (row) {
      // UPDATE não toca created_at: a data da linha é o dia em que a
      // corrida começou (primeira onda vencida) — é ele que conta na meta.
      await tx.run(
        "UPDATE rpg_waves SET best_wave = ? WHERE user_id = ? AND adventure_id = ?",
        [adventureBest, userId, adventureId],
      );
    } else {
      await tx.run(
        "INSERT INTO rpg_waves (user_id, adventure_id, best_wave, created_at) VALUES (?, ?, ?, ?)",
        // created_at com a DATA local do jogador (a hora é a do servidor):
        // é o dia em que a corrida começou para ele, e é ele que a meta usa.
        [userId, adventureId, wave, today + " " + nowLocalIso().slice(11, 19)],
      );
    }
    const best = await tx.get<{ best: number }>(
      "SELECT COALESCE(MAX(best_wave), 0) AS best FROM rpg_waves WHERE user_id = ?",
      [userId],
    );
    const bestWave = Number(best?.best ?? 0);
    const news: string[] = [];
    // C2: a onda vencida também paga ouro e XP do herói (WAVE_REWARD), sob
    // o mesmo teto diário de ouro do RPG — antes, ondas não creditavam
    // nada. O crédito é por onda NOVA (uma linha em rpg_wave_rewards por
    // onda): reenviar a mesma onda não paga de novo. Se o teto diário já
    // estourou, a recompensa da onda fica em 0 (ouro e XP) e o cliente
    // avisa (capHit) — como o 429 da campanha — mas a vitória conta
    // (batalha, teclas, meta): só a economia é barrada.
    let goldCredited = 0;
    let xpCredited = 0;
    let capHit = false;
    if (newWaves > 0) {
      const camp = await tx.get<{ total: number }>(
        "SELECT COALESCE(SUM(gold), 0) AS total FROM rpg_rewards WHERE user_id = ? AND substr(created_at, 1, 10) = ?",
        [userId, today],
      );
      const wav = await tx.get<{ total: number }>(
        "SELECT COALESCE(SUM(gold), 0) AS total FROM rpg_wave_rewards WHERE user_id = ? AND substr(created_at, 1, 10) = ?",
        [userId, today],
      );
      if (Number(camp?.total ?? 0) + Number(wav?.total ?? 0) + WAVE_REWARD.gold * newWaves > RPG_DAILY_GOLD_CAP) {
        capHit = true;
      } else {
        const now = nowLocalIso();
        for (let w = prevBest + 1; w <= adventureBest; w++) {
          const ins = await tx.run(
            "INSERT INTO rpg_wave_rewards (user_id, adventure_id, wave, gold, xp, created_at) VALUES (?, ?, ?, ?, ?, ?) " +
              "ON CONFLICT (user_id, adventure_id, wave) DO NOTHING",
            [userId, adventureId, w, WAVE_REWARD.gold, WAVE_REWARD.xp, today + " " + now.slice(11, 19)],
          );
          if (ins.changes === 1) {
            goldCredited += WAVE_REWARD.gold;
            xpCredited += WAVE_REWARD.xp;
          }
        }
      }
    }
    if (newWaves > 0 || bestWave >= 10) {
      const p = await getProgress(userId, tx);
      if (newWaves > 0) {
        p.rpgWaveBattles += newWaves;
        // M3: cada onda vencida é uma partida (como cada batalha de RPG
        // vencida) — a corrida abandonada depois não some do contador.
        p.matches += newWaves;
        mergeErrorKeys(p, errorKeys);
        p.gold += goldCredited;
        p.heroXp += xpCredited;
        while (p.heroXp >= p.heroLevel * 100) {
          p.heroXp -= p.heroLevel * 100;
          p.heroLevel += 1;
        }
      }
      if (bestWave >= 10 && !p.achievements.includes("wave_10")) {
        p.achievements.push("wave_10");
        news.push("wave_10");
      }
      await saveProgress(userId, p, tx);
    }
    const p = await getProgress(userId, tx);
    return {
      bestWave,
      adventureBest,
      gold: goldCredited,
      xp: xpCredited,
      goldTotal: p.gold,
      heroLevel: p.heroLevel,
      heroXp: p.heroXp,
      capHit,
      newAchievements: news.map((id) => ({ id, name: ACHIEVEMENTS[id] ?? id })),
    };
  });
  res.json({ ok: true, wave, ...out });
});

// Rejogar um mundo concluído: apaga a conclusão dele, para o jogador
// recomeçar do primeiro monstro. Sem isso o cliente até zerava o
// progresso local, mas o próximo /api/progress trazia `completed: true`
// de volta e o mundo seguia travado como "Concluído". Os mundos
// seguintes NÃO trancam: o desbloqueio "gruda" (ver /api/progress) —
// só o mundo rejogado volta a ficar incompleto. Conquistas, conduta,
// ouro/XP e itens já ganhos não são tocados; a nova jornada usa um
// adventureId novo, então as recompensas creditam normalmente.
app.post("/api/rpg/replay-world", auth, async (req: AuthedRequest, res) => {
  const userId = req.userId as number;
  const worldId = typeof req.body?.worldId === "string" ? req.body.worldId : "";
  if (!RPG_WORLDS[worldId]) {
    return res.status(400).json({ error: "Mundo inválido." });
  }
  const row = await db.get<{ completed: number }>(
    "SELECT completed FROM rpg_worlds WHERE user_id = ? AND world_id = ?",
    [userId, worldId],
  );
  if (!row || !row.completed) {
    return res.status(400).json({ error: "Este mundo ainda não foi concluído." });
  }
  await db.run("DELETE FROM rpg_worlds WHERE user_id = ? AND world_id = ?", [userId, worldId]);
  res.json({ ok: true, worldId });
});

const SHOP = {
  weapon: [50, 120, 250, 500],
  armor: [50, 120, 250, 500],
  potion: 30,
  bigPotion: 55,
};

app.get("/api/hero", auth, async (req: AuthedRequest, res) => {
  const p = await getProgress(req.userId as number);
  res.json({
    gold: p.gold, potions: p.potions, bigPotions: p.bigPotions,
    weaponLevel: p.weaponLevel, armorLevel: p.armorLevel,
    heroLevel: p.heroLevel, heroXp: p.heroXp,
    shop: SHOP,
    bonuses: await equippedBonuses(req.userId as number),
  });
});

// Lista os itens de loot do herói e os bônus dos equipados.
app.get("/api/hero/items", auth, async (req: AuthedRequest, res) => {
  const rows = await db.all<Row>(
    "SELECT item_id, name, rarity, slot, bonus, equipped, created_at FROM hero_items WHERE user_id = ? ORDER BY created_at DESC",
    [req.userId],
  );
  res.json({
    items: rows.map((r) => ({
      id: String(r.item_id), name: String(r.name), rarity: String(r.rarity),
      slot: String(r.slot), bonus: Number(r.bonus), equipped: Boolean(r.equipped),
    })),
    bonuses: await equippedBonuses(req.userId as number),
  });
});

// Equipa um item: um por slot; equipar outro do mesmo slot desequipa o atual.
app.post("/api/hero/items/equip", auth, async (req: AuthedRequest, res) => {
  const userId = req.userId as number;
  const itemId = typeof req.body?.itemId === "string" ? req.body.itemId : "";
  const item = await db.get<Row>(
    "SELECT * FROM hero_items WHERE user_id = ? AND item_id = ?",
    [userId, itemId],
  );
  if (!item) return res.status(404).json({ error: "Item não encontrado." });
  await db.transaction(async (tx) => {
    await tx.run("UPDATE hero_items SET equipped = 0 WHERE user_id = ? AND slot = ?", [userId, String(item.slot)]);
    await tx.run("UPDATE hero_items SET equipped = 1 WHERE user_id = ? AND item_id = ?", [userId, itemId]);
  });
  res.json({
    ok: true,
    equipped: {
      id: String(item.item_id), name: String(item.name), rarity: String(item.rarity),
      slot: String(item.slot), bonus: Number(item.bonus),
    },
    bonuses: await equippedBonuses(userId),
  });
});

app.post("/api/hero/buy", auth, async (req: AuthedRequest, res) => {
  const p = await getProgress(req.userId as number);
  const item = String(req.body?.item || "");
  let cost = 0;
  if (item === "weapon") {
    if (p.weaponLevel >= 4) return res.status(400).json({ error: "A arma já está no nível máximo." });
    cost = SHOP.weapon[p.weaponLevel];
  } else if (item === "armor") {
    if (p.armorLevel >= 4) return res.status(400).json({ error: "A armadura já está no nível máximo." });
    cost = SHOP.armor[p.armorLevel];
  } else if (item === "potion") {
    cost = SHOP.potion;
  } else if (item === "big_potion") {
    cost = SHOP.bigPotion;
  } else {
    return res.status(400).json({ error: "Item desconhecido." });
  }
  if (p.gold < cost) return res.status(400).json({ error: `Você precisa de ${cost} de ouro.` });
  p.gold -= cost;
  if (item === "weapon") p.weaponLevel += 1;
  if (item === "armor") p.armorLevel += 1;
  if (item === "potion") p.potions += 1;
  if (item === "big_potion") p.bigPotions += 1;
  await saveProgress(req.userId as number, p);
  res.json({ ok: true, gold: p.gold, weaponLevel: p.weaponLevel, armorLevel: p.armorLevel, potions: p.potions, bigPotions: p.bigPotions });
});

// Usar poção: só durante uma aventura em andamento (não finalizada) na
// qual ao menos um monstro já foi derrotado. A vida do herói fica no
// cliente; aqui o servidor só controla quando a poção pode ser gasta.
// type 'normal' (Poção, cura 30, 30 de ouro) ou 'grande' (Poção Grande,
// cura 60, 55 de ouro). Cada uso conta na conduta do jogador (potionsUsed).
app.post("/api/hero/potion", auth, async (req: AuthedRequest, res) => {
  const userId = req.userId as number;
  const adventureId = typeof req.body?.adventureId === "string" ? req.body.adventureId : "";
  const type = req.body?.type === "grande" ? "grande" : "normal";
  if (!adventureId) {
    return res.status(400).json({ error: "Informe a aventura (adventureId)." });
  }
  const adv = await db.get<{ kills: number; finished: number }>(
    "SELECT kills, finished FROM rpg_adventures WHERE user_id = ? AND adventure_id = ?",
    [userId, adventureId],
  );
  if (!adv || Number(adv.kills) < 1 || Number(adv.finished) === 1) {
    return res.status(400).json({ error: "Use poções apenas durante uma aventura em andamento, após derrotar ao menos um monstro." });
  }
  try {
    const out = await db.transaction(async (tx) => {
      const p = await getProgress(userId, tx);
      const have = type === "grande" ? p.bigPotions : p.potions;
      if (have <= 0) {
        throw new ApiError(400, type === "grande" ? "Você não tem Poções Grandes." : "Você não tem poções.");
      }
      if (type === "grande") p.bigPotions -= 1;
      else p.potions -= 1;
      await saveProgress(userId, p, tx);
      await getConduct(userId, tx);
      await tx.run("UPDATE rpg_conduct SET potions_used = potions_used + 1 WHERE user_id = ?", [userId]);
      return { potions: p.potions, bigPotions: p.bigPotions };
    });
    res.json({ ok: true, ...out, healed: type === "grande" ? 60 : 30, type });
  } catch (e) {
    if (e instanceof ApiError) return res.status(e.status).json({ error: e.message });
    throw e;
  }
});

// ---------- configurações e hardcore ----------

app.get("/api/settings", auth, async (req: AuthedRequest, res) => {
  await ensureProgress(req.userId as number);
  const s = await db.get<Row>("SELECT * FROM settings WHERE user_id = ?", [req.userId]);
  res.json({
    theme: s?.theme ?? "noite-laranja", sound: s?.sound ?? "classico",
    volume: s?.volume ?? "normal", vibration: Boolean(s?.vibration ?? 1),
    fontSize: s?.font_size ?? "medio", soundOn: Boolean(s?.sound_on ?? 1),
    hardcore: Boolean(s?.hardcore ?? 0), hardcoreStreak: Number(s?.hardcore_streak ?? 0),
    focusMode: Boolean(s?.focus_mode ?? 1),
  });
});

app.post("/api/settings", auth, async (req: AuthedRequest, res) => {
  await ensureProgress(req.userId as number);
  const b = req.body ?? {};
  const theme = String(b.theme || "noite-laranja");
  const sound = String(b.sound || "classico");
  const volume = ["baixo", "normal", "alto"].includes(String(b.volume)) ? String(b.volume) : "normal";
  const fontSize = ["pequeno", "medio", "grande"].includes(String(b.fontSize)) ? String(b.fontSize) : "medio";
  await db.run(
    `UPDATE settings SET theme=?, sound=?, volume=?, vibration=?, font_size=?, sound_on=?, focus_mode=?
     WHERE user_id=?`,
    [theme, sound, volume, b.vibration === false ? 0 : 1, fontSize, b.soundOn === false ? 0 : 1, b.focusMode === false ? 0 : 1, req.userId],
  );
  res.json({ ok: true });
});

app.post("/api/hardcore", auth, async (req: AuthedRequest, res) => {
  await ensureProgress(req.userId as number);
  const enabled = Boolean(req.body?.enabled);
  if (enabled) {
    await db.run("UPDATE settings SET hardcore=1, hardcore_streak=0 WHERE user_id=?", [req.userId]);
    return res.json({ ok: true, hardcore: true, hardcoreStreak: 0 });
  }
  // Desativar só é permitido após 3 frases perfeitas seguidas.
  const s = await db.get<Row>("SELECT hardcore_streak FROM settings WHERE user_id = ?", [req.userId]);
  if (Number(s?.hardcore_streak ?? 0) >= 3) {
    await db.run("UPDATE settings SET hardcore=0, hardcore_streak=0 WHERE user_id=?", [req.userId]);
    return res.json({ ok: true, hardcore: false, hardcoreStreak: 0 });
  }
  return res.status(400).json({
    error: `Complete ${3 - Number(s?.hardcore_streak ?? 0)} frase(s) perfeita(s) seguida(s) para desativar o modo Hardcore.`,
    hardcoreStreak: Number(s?.hardcore_streak ?? 0),
  });
});

app.post("/api/hardcore/phrase", auth, async (req: AuthedRequest, res) => {
  await ensureProgress(req.userId as number);
  const perfect = Boolean(req.body?.perfect);
  const s = await db.get<Row>("SELECT hardcore, hardcore_streak FROM settings WHERE user_id = ?", [req.userId]);
  if (!s || !Number(s.hardcore)) return res.json({ ok: true, hardcore: false, hardcoreStreak: 0 });
  const streak = perfect ? Number(s.hardcore_streak) + 1 : 0;
  await db.run("UPDATE settings SET hardcore_streak=? WHERE user_id=?", [streak, req.userId]);
  res.json({ ok: true, hardcore: true, hardcoreStreak: streak, canDisable: streak >= 3 });
});

// ---------- frontend estático ----------

app.use(express.static(path.join(__dirname, "..", "public")));
app.get("/{*splat}", (_req, res) => {
  res.sendFile(path.join(__dirname, "..", "public", "index.html"));
});

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  res.status(500).json({ error: "Erro interno do servidor." });
});

async function main() {
  db = await openDb();
  app.listen(PORT, () => {
    console.log(`Mestre da Digitação rodando em http://localhost:${PORT}`);
  });
}

main().catch((err) => {
  console.error("Falha ao iniciar o servidor:", err);
  process.exit(1);
});
