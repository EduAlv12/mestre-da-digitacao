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

const RPG_MONSTERS = ["Rato da Caverna", "Goblin Trapaceiro", "Dragão das Sombras"];
const RPG_GOLD_PER_KILL = 40;
const RPG_XP_PER_KILL = (killIndex: number) => 30 + killIndex * 15; // 45/60/75
const RPG_DAILY_GOLD_CAP = 360;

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
    weaponLevel: Number(p.weapon_level),
    armorLevel: Number(p.armor_level),
    heroLevel: Number(p.hero_level),
    heroXp: Number(p.hero_xp),
  };
}

type Progress = Awaited<ReturnType<typeof getProgress>>;

async function saveProgress(userId: number, p: Progress, d: AsyncDb = db) {
  await d.run(
    `UPDATE progress SET xp=?, level=?, matches=?, streak_days=?, last_play_date=?,
     best_ppm=?, total_correct=?, total_errors=?, error_keys=?, achievements=?,
     gold=?, potions=?, weapon_level=?, armor_level=?, hero_level=?, hero_xp=?,
     updated_at=? WHERE user_id=?`,
    [
      p.xp, p.level, p.matches, p.streakDays, p.lastPlayDate, p.bestPpm,
      p.totalCorrect, p.totalErrors, JSON.stringify(p.errorKeys),
      JSON.stringify(p.achievements), p.gold, p.potions, p.weaponLevel,
      p.armorLevel, p.heroLevel, p.heroXp, new Date().toISOString(), userId,
    ],
  );
}

/** Aplica o resultado de uma partida ao progresso. Retorna conquistas novas. */
async function applyResult(
  userId: number,
  r: { mode: string; ppm: number; accuracy: number; seconds: number; correct?: number; errors?: number; errorKeys?: Record<string, number>; rpg?: { monstersDefeated: number; won: boolean }; hour?: number },
  d: AsyncDb = db,
): Promise<{ progress: Progress; xpEarned: number; stars: number; newAchievements: string[]; rpgKills: number; rpgWon: boolean }> {
  const p = await getProgress(userId, d);
  // RPG: valida e limita ANTES de qualquer conta — um valor forjado ou
  // negativo nunca chega à economia. Vitória só existe com os 3 monstros.
  const rpgKills = r.mode === "rpg"
    ? Math.max(0, Math.min(3, Math.round(Number(r.rpg?.monstersDefeated) || 0)))
    : 0;
  const rpgWon = r.mode === "rpg" && rpgKills === 3 && r.rpg?.won === true;
  let stars = starsFor(r.ppm, r.accuracy);
  let xpEarned = 10 + Math.round(r.ppm / 2) + stars * 5;
  if (r.mode === "diario") xpEarned = stars >= 2 ? 30 + (new Date().getDate() % 31) : 10; // prêmio diário: 30–60 XP com 2+ estrelas; senão 10 XP de participação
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

  const today = todayStr();
  if (p.lastPlayDate) {
    const last = new Date(p.lastPlayDate + "T00:00:00Z");
    const diff = Math.round((new Date(today + "T00:00:00Z").getTime() - last.getTime()) / 86400000);
    if (diff === 1) p.streakDays += 1;
    else if (diff > 1) p.streakDays = 1;
  } else {
    p.streakDays = 1;
  }
  p.lastPlayDate = today;
  p.xp += xpEarned;
  p.level = levelForXp(p.xp);
  p.matches += 1;
  p.bestPpm = Math.max(p.bestPpm, r.ppm);
  p.totalCorrect += r.correct ?? 0;
  p.totalErrors += r.errors ?? 0;
  if (r.errorKeys) {
    for (const [k, v] of Object.entries(r.errorKeys)) p.errorKeys[k] = (p.errorKeys[k] || 0) + v;
  }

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
  const settings = await db.get<Row>("SELECT * FROM settings WHERE user_id = ?", [req.userId]);
  res.json({
    ...p,
    rpgWins: Number(rpgStats?.wins ?? 0),
    rpgBestKills: Number(rpgStats?.best_kills ?? 0),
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

  if (mode === "diario") {
    const today = todayStr();
    const done = await db.get("SELECT id FROM daily_results WHERE user_id = ? AND play_date = ?", [userId, today]);
    if (done) return res.status(409).json({ error: "O Desafio Diário de hoje já foi concluído. Volte amanhã!" });
  }
  const adventureId = typeof b.adventureId === "string" ? b.adventureId : "";
  // Economia + registro da partida numa só transação: ou tudo é salvo, ou nada.
  // RPG não credita ouro nem XP de herói aqui — isso vem de /api/rpg/reward.
  const { progress, xpEarned, stars, newAchievements, rpgKills, rpgWon } = await db.transaction(async (tx) => {
    const out = await applyResult(userId, {
      mode, ppm, accuracy, seconds, correct, errors, errorKeys, hour,
      rpg: b.rpg ? { monstersDefeated: Number(b.rpg.monstersDefeated) || 0, won: Boolean(b.rpg.won) } : undefined,
    }, tx);
    await tx.run(
      "INSERT INTO results (user_id, mode, ppm, accuracy, seconds, stars, xp, monsters_defeated, won) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [userId, mode, ppm, accuracy, seconds, out.stars, out.xpEarned, out.rpgKills, out.rpgWon ? 1 : 0],
    );
    if (mode === "diario") {
      await tx.run(
        "INSERT INTO daily_results (user_id, play_date, ppm, accuracy, xp) VALUES (?, ?, ?, ?, ?)",
        [userId, todayStr(), ppm, accuracy, out.xpEarned],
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
  const today = todayStr();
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
      if (mode === "diario") {
        // O diário só vale uma vez por dia: se já foi feito na conta, não transfere de novo.
        const done = await tx.get("SELECT id FROM daily_results WHERE user_id = ? AND play_date = ?", [userId, todayStr()]);
        if (done) continue;
        dailyClaimed = true;
      }
      const { xpEarned, stars, rpgKills, rpgWon } = await applyResult(userId, {
        mode, ppm, accuracy, seconds: Number(r.seconds) || 0,
        correct: Number(r.correct) || 0, errors: Number(r.errors) || 0,
        errorKeys: (r.errorKeys as Record<string, number>) || {}, hour: new Date().getHours(),
        rpg: mode === "rpg" && r.rpg ? { monstersDefeated: Number(r.rpg.monstersDefeated) || 0, won: Boolean(r.rpg.won) } : undefined,
      }, tx);
      await tx.run(
        "INSERT INTO results (user_id, mode, ppm, accuracy, seconds, stars, xp, monsters_defeated, won) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [userId, mode, ppm, accuracy, Number(r.seconds) || 0, stars, xpEarned, rpgKills, rpgWon ? 1 : 0],
      );
      if (mode === "diario") {
        await tx.run(
          "INSERT INTO daily_results (user_id, play_date, ppm, accuracy, xp) VALUES (?, ?, ?, ?, ?) ON CONFLICT (user_id, play_date) DO NOTHING",
          [userId, todayStr(), ppm, accuracy, xpEarned],
        );
      }
      claimed += 1;
    }
  });
  // O diário foi feito como convidado mas a partida não veio nos resultados:
  // marca como feito na conta sem premiar de novo.
  const dailyDone = String(req.body?.dailyDone || "");
  if (dailyDone === todayStr() && !dailyClaimed) {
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

// Credita UM abate de monstro: ouro +40 e XP do herói (30 + killIndex×15).
// Os abates de uma aventura são sequenciais (1, 2, 3) e cada um só é
// creditado uma vez; há um teto de 360 de ouro de RPG por usuário por dia.
app.post("/api/rpg/reward", auth, async (req: AuthedRequest, res) => {
  const userId = req.userId as number;
  const b = req.body ?? {};
  const adventureId = typeof b.adventureId === "string" ? b.adventureId : "";
  const killIndex = Math.round(Number(b.killIndex) || 0);
  const monster = typeof b.monster === "string" ? b.monster : "";
  if (!/^[A-Za-z0-9-]{8,64}$/.test(adventureId)) {
    return res.status(400).json({ error: "adventureId inválido." });
  }
  if (killIndex < 1 || killIndex > 3) {
    return res.status(400).json({ error: "killIndex precisa ser 1, 2 ou 3." });
  }
  if (monster !== RPG_MONSTERS[killIndex - 1]) {
    return res.status(400).json({ error: "O monstro não corresponde a esse abate." });
  }
  const xp = RPG_XP_PER_KILL(killIndex);
  try {
    const out = await db.transaction(async (tx) => {
      // Idempotência primeiro: um abate já creditado devolve 409, mesmo
      // que a aventura já tenha avançado ou terminado desde então.
      const already = await tx.get(
        "SELECT 1 AS one FROM rpg_rewards WHERE user_id = ? AND adventure_id = ? AND kill_index = ?",
        [userId, adventureId, killIndex],
      );
      if (already) throw new ApiError(409, "Essa recompensa já foi creditada.");
      const adv = await tx.get<{ kills: number; finished: number }>(
        "SELECT kills, finished FROM rpg_adventures WHERE user_id = ? AND adventure_id = ?",
        [userId, adventureId],
      );
      if (adv && Number(adv.finished) === 1) {
        throw new ApiError(400, "Essa aventura já foi finalizada.");
      }
      const kills = adv ? Number(adv.kills) : 0;
      if (kills !== killIndex - 1) {
        throw new ApiError(400, "Os abates precisam seguir a ordem: 1, 2 e 3.");
      }
      const cap = await tx.get<{ total: number }>(
        "SELECT COALESCE(SUM(gold), 0) AS total FROM rpg_rewards WHERE user_id = ? AND substr(created_at, 1, 10) = ?",
        [userId, todayStr()],
      );
      if (Number(cap?.total ?? 0) + RPG_GOLD_PER_KILL > RPG_DAILY_GOLD_CAP) {
        throw new ApiError(429, "Limite diário de ouro de RPG atingido (360 por dia).");
      }
      const now = nowLocalIso();
      await tx.run(
        "INSERT INTO rpg_adventures (adventure_id, user_id, kills, finished, created_at) VALUES (?, ?, 0, 0, ?) " +
          "ON CONFLICT (user_id, adventure_id) DO NOTHING",
        [adventureId, userId, now],
      );
      // A condição kills = killIndex - 1 e finished = 0 protege contra
      // corridas: só uma das requisições concorrentes atualiza a linha.
      const upd = await tx.run(
        "UPDATE rpg_adventures SET kills = ? WHERE user_id = ? AND adventure_id = ? AND finished = 0 AND kills = ?",
        [killIndex, userId, adventureId, killIndex - 1],
      );
      if (upd.changes !== 1) {
        throw new ApiError(400, "Os abates precisam seguir a ordem: 1, 2 e 3.");
      }
      const ins = await tx.run(
        "INSERT INTO rpg_rewards (user_id, adventure_id, kill_index, gold, xp, created_at) VALUES (?, ?, ?, ?, ?, ?) " +
          "ON CONFLICT (user_id, adventure_id, kill_index) DO NOTHING",
        [userId, adventureId, killIndex, RPG_GOLD_PER_KILL, xp, now],
      );
      if (ins.changes !== 1) {
        throw new ApiError(409, "Essa recompensa já foi creditada.");
      }
      const p = await getProgress(userId, tx);
      p.gold += RPG_GOLD_PER_KILL;
      p.heroXp += xp;
      while (p.heroXp >= p.heroLevel * 100) {
        p.heroXp -= p.heroLevel * 100;
        p.heroLevel += 1;
      }
      await saveProgress(userId, p, tx);
      return { gold: RPG_GOLD_PER_KILL, xp, goldTotal: p.gold, heroLevel: p.heroLevel, heroXp: p.heroXp };
    });
    res.json({ ok: true, ...out });
  } catch (e) {
    if (e instanceof ApiError) return res.status(e.status).json({ error: e.message });
    throw e;
  }
});

const SHOP = {
  weapon: [50, 120, 250, 500],
  armor: [50, 120, 250, 500],
  potion: 30,
};

app.get("/api/hero", auth, async (req: AuthedRequest, res) => {
  const p = await getProgress(req.userId as number);
  res.json({
    gold: p.gold, potions: p.potions, weaponLevel: p.weaponLevel,
    armorLevel: p.armorLevel, heroLevel: p.heroLevel, heroXp: p.heroXp,
    shop: SHOP,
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
  } else {
    return res.status(400).json({ error: "Item desconhecido." });
  }
  if (p.gold < cost) return res.status(400).json({ error: `Você precisa de ${cost} de ouro.` });
  p.gold -= cost;
  if (item === "weapon") p.weaponLevel += 1;
  if (item === "armor") p.armorLevel += 1;
  if (item === "potion") p.potions += 1;
  await saveProgress(req.userId as number, p);
  res.json({ ok: true, gold: p.gold, weaponLevel: p.weaponLevel, armorLevel: p.armorLevel, potions: p.potions });
});

// Usar poção: só durante uma aventura em andamento (não finalizada) na
// qual ao menos um monstro já foi derrotado. A vida do herói fica no
// cliente; aqui o servidor só controla quando a poção pode ser gasta.
app.post("/api/hero/potion", auth, async (req: AuthedRequest, res) => {
  const userId = req.userId as number;
  const adventureId = typeof req.body?.adventureId === "string" ? req.body.adventureId : "";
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
  const p = await getProgress(userId);
  if (p.potions <= 0) return res.status(400).json({ error: "Você não tem poções." });
  p.potions -= 1;
  await saveProgress(userId, p);
  res.json({ ok: true, potions: p.potions, healed: 30 });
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
    `UPDATE settings SET theme=?, sound=?, volume=?, vibration=?, font_size=?, sound_on=?
     WHERE user_id=?`,
    [theme, sound, volume, b.vibration === false ? 0 : 1, fontSize, b.soundOn === false ? 0 : 1, req.userId],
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
