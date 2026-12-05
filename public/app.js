// Mestre da Digitação — aplicativo (SPA em JS puro).
// Fala com a API em /api/*. Progresso de convidado fica no localStorage
// e é transferido para a conta ao criar/entrar (rota /api/claim).
"use strict";

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));
const MOBILE_AVG_PPM = 38;

const MODES = [
  { id: "classico", name: "Clássico", diff: "Fácil", desc: "Digite uma frase completa com calma. Ideal para começar e medir sua precisão." },
  { id: "tempo", name: "Contra o Tempo", diff: "Médio", desc: "60 segundos para digitar o máximo de frases que conseguir. Velocidade conta." },
  { id: "rapida", name: "Partida Rápida", diff: "Fácil", desc: "30 segundos de aquecimento, direto da tela inicial com o botão Começar agora." },
  { id: "caindo", name: "Palavras que Caem", diff: "Difícil", desc: "As palavras caem na tela: digite cada uma antes que chegue ao chão. Você tem 3 vidas." },
  { id: "diario", name: "Desafio Diário", diff: "Médio", desc: "Um texto por dia, valendo de 30 a 60 XP. Só pode ser feito uma vez por dia." },
  { id: "rpg", name: "Aventura RPG", diff: "Difícil", desc: "Batalhe 3 monstros em sequência: cada letra certa ataca, cada erro sofre contra-ataque." },
  { id: "teclas", name: "Treino de Teclas", diff: "Fácil", desc: "Pratique as letras que você mais erra. Até 6 teclas pré-selecionadas do seu perfil de erros." },
  { id: "numeros", name: "Números e Pontuação", diff: "Médio", desc: "Códigos, valores, datas e frases formais — para digitar números e sinais com segurança." },
];

const THEMES = [
  { id: "noite-laranja", name: "Noite Laranja" },
  { id: "oceano", name: "Oceano" },
  { id: "floresta", name: "Floresta" },
  { id: "ametista", name: "Ametista" },
  { id: "claro", name: "Claro" },
  { id: "amoled-laranja", name: "AMOLED Laranja" },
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
};

// ---------- estado ----------
const state = {
  user: null, // { username }
  progress: null,
  settings: loadLocalSettings(),
  hero: null,
  daily: null,
};

function loadLocalSettings() {
  try {
    return Object.assign(
      { theme: "noite-laranja", sound: "classico", volume: "normal", vibration: true, fontSize: "medio", soundOn: true, hardcore: false, hardcoreStreak: 0 },
      JSON.parse(localStorage.getItem("md_settings") || "{}"),
    );
  } catch { return { theme: "noite-laranja", sound: "classico", volume: "normal", vibration: true, fontSize: "medio", soundOn: true, hardcore: false, hardcoreStreak: 0 }; }
}

function saveLocalSettings() {
  localStorage.setItem("md_settings", JSON.stringify(state.settings));
}

function applySettings() {
  const s = state.settings;
  document.documentElement.dataset.theme = s.theme;
  document.body.className = "font-" + (s.fontSize || "medio");
  $("#btn-toggle-sound").textContent = s.soundOn ? "🔊 Som: ligado" : "🔇 Som: desligado";
  $("#btn-toggle-vib").textContent = s.vibration ? "📳 Vibração: ligada" : "📳 Vibração: desligada";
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
  const res = await fetch(path, {
    method,
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Erro ${res.status}`);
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
function vibrate(ms = 15) {
  if (state.settings.vibration && navigator.vibrate) navigator.vibrate(ms);
}

// ---------- navegação ----------
function showView(id) {
  $$(".view").forEach((v) => v.classList.toggle("active", v.id === "view-" + id));
  $$("#main-nav button").forEach((b) => b.classList.toggle("active", b.dataset.view === id));
  window.scrollTo(0, 0);
  if (id === "progress") renderProgress();
  if (id === "ranking") renderRanking();
  if (id === "settings") renderSettings();
  if (id === "home") renderHome();
}
$$("#main-nav button").forEach((b) => b.addEventListener("click", () => showView(b.dataset.view)));

// ---------- início ----------
function renderModeGrid() {
  const grid = $("#mode-grid");
  grid.innerHTML = "";
  for (const m of MODES) {
    const div = document.createElement("div");
    div.className = "card mode-card";
    div.innerHTML = `<span class="diff ${m.diff === "Difícil" ? "dificil" : ""}">${m.diff}</span><h3>${m.name}</h3><p>${m.desc}</p>`;
    const btn = document.createElement("button");
    btn.className = "btn small";
    btn.textContent = "Jogar";
    btn.addEventListener("click", () => startGame(m.id));
    div.appendChild(btn);
    grid.appendChild(div);
  }
}

function dailyText() {
  return window.DAILY[new Date().getDate() - 1];
}

async function renderHome() {
  renderModeGrid();
  $("#daily-preview").textContent = "“" + dailyText() + "”";
  const status = $("#daily-status");
  if (state.user) {
    try {
      state.daily = await api("/api/daily");
      status.textContent = state.daily.played
        ? `Concluído hoje — melhor: ${state.daily.best.ppm} PPM, ${state.daily.best.xp} XP. Volte amanhã!`
        : "Prêmio de hoje: de 30 a 60 XP.";
      $("#btn-daily").disabled = state.daily.played;
    } catch { status.textContent = "Prêmio de hoje: de 30 a 60 XP."; }
  } else {
    const done = localStorage.getItem("md_daily_done") === new Date().toISOString().slice(0, 10);
    status.textContent = done ? "Concluído hoje como convidado. Volte amanhã!" : "Prêmio de hoje: de 30 a 60 XP.";
    $("#btn-daily").disabled = done;
  }
}
$("#btn-daily").addEventListener("click", () => startGame("diario"));
$("#btn-start-now").addEventListener("click", () => startGame("rapida"));

// ---------- usuário / conta ----------
async function refreshMe() {
  try {
    state.user = await api("/api/me");
  } catch { state.user = null; }
  const box = $("#userbox");
  if (state.user) {
    box.innerHTML = "";
    const span = document.createElement("span");
    span.textContent = "Olá, " + state.user.username;
    const btn = document.createElement("button");
    btn.className = "btn ghost small";
    btn.textContent = "Sair";
    btn.addEventListener("click", async () => { await api("/api/logout", "POST"); state.user = null; state.progress = null; renderUserbox(); showView("home"); });
    box.append(span, btn);
    try {
      const p = await api("/api/progress");
      state.progress = p;
      if (p.settings) Object.assign(state.settings, { theme: p.settings.theme, sound: p.settings.sound, volume: p.settings.volume, vibration: p.settings.vibration, fontSize: p.settings.fontSize, soundOn: p.settings.soundOn, hardcore: p.settings.hardcore, hardcoreStreak: p.settings.hardcoreStreak });
      applySettings();
    } catch { /* segue sem progresso */ }
    heartbeat();
    setInterval(heartbeat, 60000);
  } else {
    renderUserbox();
  }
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
  $("#auth-submit").textContent = mode === "login" ? "Entrar" : "Criar conta";
  $("#auth-switch").textContent = mode === "login" ? "Criar conta" : "Já tenho conta";
  $("#auth-error").textContent = "";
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
  try {
    if (authMode === "register") await api("/api/register", "POST", { username, password });
    await api("/api/login", "POST", { username, password });
    // Reivindica o progresso de convidado.
    const guest = JSON.parse(localStorage.getItem("md_guest_results") || "[]");
    if (guest.length) {
      const r = await api("/api/claim", "POST", { results: guest });
      localStorage.removeItem("md_guest_results");
      err.textContent = "";
      alert(`Bem-vindo(a)! ${r.claimed} partida(s) de convidado foram transferidas para sua conta.`);
    }
    $("#auth-modal").classList.remove("show");
    await refreshMe();
    showView("home");
  } catch (e) { err.textContent = e.message; }
});

function renderAccountArea() {
  const el = $("#account-area");
  if (!el) return;
  el.innerHTML = state.user
    ? `<p>Logado como <b>${state.user.username}</b>. Seu progresso fica salvo na conta e continua em qualquer aparelho.</p>`
    : `<p>Você está jogando como <b>convidado</b>. Seu progresso fica só neste aparelho. Crie uma conta para guardá-lo e continuar em qualquer lugar.</p><div class="row" style="margin-top:10px"><button class="btn small" id="btn-open-auth">Entrar / Criar conta</button></div>`;
  const b = $("#btn-open-auth");
  if (b) b.addEventListener("click", () => openAuth("login"));
}

// ---------- motor do jogo ----------
const game = {
  mode: "classico", running: false, paused: false,
  phrase: "", idx: 0, prevValue: "",
  correct: 0, errors: 0, errorKeys: {},
  startTime: 0, elapsed: 0, pauseStart: 0,
  timerId: null, rafId: null,
  phrasesDone: 0, phraseHadError: false,
  rpg: null, falling: null, duration: 0,
};

const input = $("#type-input");
const phraseEl = $("#phrase");
const warnEl = $("#warn");

function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function shuffle(a) { const x = a.slice(); for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; }

function renderPhrase() {
  phraseEl.innerHTML = "";
  for (let i = 0; i < game.phrase.length; i++) {
    const s = document.createElement("span");
    s.className = "ch" + (i === game.idx ? " current" : "");
    s.textContent = game.phrase[i] === " " ? " " : game.phrase[i];
    s.dataset.i = String(i);
    phraseEl.appendChild(s);
  }
}
function markChar(i, ok) {
  const s = phraseEl.querySelector(`[data-i="${i}"]`);
  if (!s) return;
  s.classList.remove("current");
  s.classList.add(ok ? "ok" : "err");
  if (game.phrase[i] === " " && !ok) s.classList.add("space-err");
  const next = phraseEl.querySelector(`[data-i="${i + 1}"]`);
  if (next) next.classList.add("current");
}
function showWarn(msg) {
  warnEl.textContent = msg;
  warnEl.classList.add("show");
  setTimeout(() => warnEl.classList.remove("show"), 3500);
}

function startTimer() { game.startTime = Date.now(); game.elapsed = 0; }
function nowElapsed() {
  if (!game.startTime) return 0;
  return game.elapsed + (game.paused ? 0 : (Date.now() - game.startTime - pausedTotal()));
}
let pausedAccum = 0;
function pausedTotal() { return pausedAccum; }

function updateHud() {
  const mode = MODES.find((m) => m.id === game.mode);
  let timeHtml = "";
  if (game.duration) {
    const left = Math.max(0, game.duration - Math.floor(nowElapsed() / 1000));
    timeHtml = `<span>⏱ <b>${left}s</b></span>`;
  } else {
    timeHtml = `<span>⏱ <b>${(nowElapsed() / 1000).toFixed(1)}s</b></span>`;
  }
  const ppm = currentPpm();
  $("#hud").innerHTML = `${timeHtml}<span>PPM: <b>${ppm}</b></span><span>Acertos: <b>${game.correct}</b></span><span>Erros: <b>${game.errors}</b></span><span>Precisão: <b>${accuracy()}%</b></span>`;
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
function currentPpm() {
  const min = nowElapsed() / 60000;
  if (min <= 0) return 0;
  return Math.round(game.correct / 5 / min);
}

function nextPhraseForMode() {
  if (game.mode === "numeros") return pick(window.NUMBERS);
  if (game.mode === "teclas") return buildKeyPhrase();
  if (game.mode === "diario") return dailyText();
  return pick(window.PHRASES);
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
  game.prevValue = "";
  input.value = "";
  game.phraseHadError = false;
  renderPhrase();
}

async function startGame(mode) {
  if (mode === "diario" && state.user) {
    try {
      const d = await api("/api/daily");
      if (d.played) { alert("Você já concluiu o Desafio Diário de hoje. Volte amanhã!"); return; }
    } catch { /* segue */ }
  }
  if (mode === "rpg") {
    try { state.hero = await api("/api/hero"); } catch { state.hero = { gold: 0, potions: 0, weaponLevel: 0, armorLevel: 0, heroLevel: 1, heroXp: 0 }; }
  }
  Object.assign(game, {
    mode, running: true, paused: false, correct: 0, errors: 0, errorKeys: {},
    startTime: 0, elapsed: 0, phrasesDone: 0, rpg: null, falling: null,
    duration: mode === "tempo" ? 60 : mode === "rapida" ? 30 : mode === "caindo" ? 90 : 0,
  });
  pausedAccum = 0;
  $("#play-title").textContent = MODES.find((m) => m.id === mode).name;
  $("#fall-area").style.display = mode === "caindo" ? "block" : "none";
  phraseEl.style.display = mode === "caindo" ? "none" : "block";
  input.style.display = "block";
  $("#rpg-panel").innerHTML = "";
  $("#play-hint").textContent =
    mode === "caindo" ? "Digite a palavra que está caindo e aperte Espaço para derrubá-la antes que ela chegue ao chão."
    : mode === "rpg" ? "Cada letra certa ataca o monstro. Cada erro deixa o monstro contra-atacar. Vença os 3 monstros!"
    : mode === "teclas" ? "Frases montadas com as letras que você mais erra: " + (selectedKeys().join(", ") || "jogue algumas partidas para descobrir") + "."
    : state.settings.hardcore ? "Modo Hardcore ativo: não é possível apagar. 3 frases perfeitas seguidas desativam o modo."
    : "Digite o texto. O teclado do celular funciona de verdade: uma letra por vez.";
  $("#btn-pause").style.display = game.duration || mode === "classico" ? "inline-block" : "none";
  $("#btn-pause").textContent = "⏸ Pausar";
  showView("play");
  setPhrase(nextPhraseForMode());
  if (mode === "rpg") initRpg();
  if (mode === "caindo") initFalling();
  updateHud();
  game.timerId = setInterval(tick, 200);
  setTimeout(() => input.focus(), 50);
}

function tick() {
  if (!game.running || game.paused) return;
  if (game.mode === "rpg" && game.rpg && game.rpg.waitingReward) return;
  if (game.duration && nowElapsed() / 1000 >= game.duration) return endGame();
  updateHud();
}

function pauseGame() {
  if (!game.running) return;
  game.paused = !game.paused;
  if (game.paused) { game.pauseStart = Date.now(); $("#btn-pause").textContent = "▶ Continuar"; }
  else { pausedAccum += Date.now() - game.pauseStart; $("#btn-pause").textContent = "⏸ Pausar"; input.focus(); }
  updateHud();
}
$("#btn-pause").addEventListener("click", pauseGame);
$("#btn-quit").addEventListener("click", () => { stopGame(); showView("home"); });
function stopGame() {
  game.running = false;
  clearInterval(game.timerId);
  cancelAnimationFrame(game.rafId || 0);
  document.body.classList.remove("hardcore-playing");
}

// Bloqueia apagar no Hardcore.
input.addEventListener("keydown", (e) => {
  if (state.settings.hardcore && (e.key === "Backspace" || e.key === "Delete")) {
    e.preventDefault();
    showWarn("⚠️ Modo Hardcore: não é possível apagar o que foi digitado.");
  }
  if (game.mode === "caindo" && (e.key === " " || e.key === "Enter")) {
    e.preventDefault();
    tryDestroyWord();
  }
});

// Entrada colada ou em bloco é recusada.
input.addEventListener("paste", (e) => {
  e.preventDefault();
  showWarn("⚠️ Entrada recusada: texto colado não conta. Digite uma letra por vez.");
});
input.addEventListener("input", () => {
  if (!game.running || game.paused) { input.value = game.prevValue; return; }
  const val = input.value;
  if (val.length > game.prevValue.length + 1) {
    // Entrada em bloco: sugestão do teclado, autocompletar ou colagem.
    input.value = game.prevValue;
    showWarn("⚠️ Entrada recusada: digite uma letra por vez. Sugestões do teclado, autocompletar e texto colado não contam.");
    return;
  }
  if (val.length < game.prevValue.length) { game.prevValue = val; return; } // apagou
  if (val.length === game.prevValue.length) return;
  const ch = val[val.length - 1];
  game.prevValue = val;
  if (!game.startTime) startTimer();
  if (game.mode === "caindo") { onFallingInput(); return; }
  processChar(ch);
});

function processChar(ch) {
  const expected = game.phrase[game.idx];
  const ok = ch === expected;
  markChar(game.idx, ok);
  if (ok) { game.correct++; playKeySound(true); }
  else {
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
    if (game.mode === "rpg") monsterCounterattack();
  }
  game.idx++;
  if (game.mode === "rpg" && ok) heroAttack();
  updateHud();
  if (game.idx >= game.phrase.length) onPhraseComplete();
}

async function onPhraseComplete() {
  game.phrasesDone++;
  if (state.settings.hardcore) {
    try {
      const r = await api("/api/hardcore/phrase", "POST", { perfect: !game.phraseHadError });
      state.settings.hardcoreStreak = r.hardcoreStreak;
      if (r.canDisable) showWarn("🎉 Você completou 3 frases perfeitas! Já pode desativar o Hardcore nas Configurações.");
      applySettings();
    } catch { /* segue local */ }
  }
  if (game.mode === "classico" || game.mode === "diario") return endGame();
  if (game.mode === "rpg") {
    if (game.rpg && game.rpg.monsterHp <= 0) return; // a recompensa já trata
    setPhrase(nextPhraseForMode());
    return;
  }
  if (game.mode === "numeros" && game.phrasesDone >= 3) return endGame();
  setPhrase(nextPhraseForMode());
}

// ---------- Palavras que Caem ----------
function initFalling() {
  const area = $("#fall-area");
  area.innerHTML = "";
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
  updateHud();
}

// ---------- Aventura RPG ----------
function initRpg() {
  game.rpg = {
    monsterIdx: 0, monsterHp: window.MONSTERS[0].hp, heroHp: 100,
    combo: 0, crits: 0, damageDealt: 0, biggestCombo: 0, monstersDefeated: 0,
    waitingReward: false,
  };
  renderRpgPanel();
}
function monster() { return window.MONSTERS[game.rpg.monsterIdx]; }
function heroDamage() { const w = state.hero ? state.hero.weaponLevel : 0; return 8 + w * 4; }
function monsterDamage() { const a = state.hero ? state.hero.armorLevel : 0; return Math.max(1, monster().damage - a); }
function heroAttack() {
  if (!game.rpg || game.rpg.waitingReward) return;
  game.rpg.combo++;
  game.rpg.biggestCombo = Math.max(game.rpg.biggestCombo, game.rpg.combo);
  let dmg = heroDamage();
  if (game.rpg.combo > 0 && game.rpg.combo % 12 === 0) { dmg *= 2; game.rpg.crits++; }
  game.rpg.monsterHp = Math.max(0, game.rpg.monsterHp - dmg);
  game.rpg.damageDealt += dmg;
  renderRpgPanel();
  if (game.rpg.monsterHp <= 0) onMonsterDefeated();
}
function monsterCounterattack() {
  if (!game.rpg || game.rpg.waitingReward) return;
  game.rpg.combo = 0;
  game.rpg.heroHp = Math.max(0, game.rpg.heroHp - monsterDamage());
  renderRpgPanel();
  if (game.rpg.heroHp <= 0) return endGame();
}
function renderRpgPanel() {
  const p = $("#rpg-panel");
  const r = game.rpg;
  if (!r) { p.innerHTML = ""; return; }
  const m = monster();
  p.innerHTML = `
    <div class="card">
      <div class="row" style="justify-content:space-between">
        <div><b>${m.emoji} ${m.name}</b> <span class="muted small">Monstro ${r.monsterIdx + 1} de 3</span></div>
        <div><b>🧑 Herói</b> <span class="muted small">Nv ${state.hero ? state.hero.heroLevel : 1} · ⚔️ Arma ${state.hero ? state.hero.weaponLevel : 0} · 🛡️ ${state.hero ? state.hero.armorLevel : 0}</span></div>
      </div>
      <div class="row" style="margin-top:10px">
        <div style="flex:1"><div class="small muted">Vida do monstro</div><div class="hpbar"><i style="width:${(r.monsterHp / m.hp) * 100}%"></i></div><div class="small">${r.monsterHp}/${m.hp}</div></div>
        <div style="flex:1"><div class="small muted">Sua vida</div><div class="hpbar hero"><i style="width:${r.heroHp}%"></i></div><div class="small">${r.heroHp}/100</div></div>
      </div>
      <div class="small muted" style="margin-top:8px">Combo: ${r.combo} · Próximo crítico a cada 12 acertos seguidos · Dano por letra: ${heroDamage()}${r.combo >= 12 ? " (crítico!)" : ""}</div>
    </div>`;
}
function onMonsterDefeated() {
  const r = game.rpg;
  r.monstersDefeated++;
  r.waitingReward = true;
  game.paused = true; // o tempo fica pausado na tela de recompensa
  const xp = 20 + r.monstersDefeated * 25;
  const gold = 40;
  const healed = 10;
  const next = window.MONSTERS[r.monsterIdx + 1];
  const p = $("#rpg-panel");
  const last = r.monsterIdx === 2;
  p.innerHTML = `
    <div class="card highlight" style="text-align:center">
      <h2>🎉 Monstro derrotado: ${monster().name}!</h2>
      <div class="stats">
        <div class="stat"><b>${r.damageDealt}</b><span>Dano causado</span></div>
        <div class="stat"><b>${r.crits}</b><span>Críticos</span></div>
        <div class="stat"><b>${r.biggestCombo}</b><span>Maior combo</span></div>
        <div class="stat"><b>${accuracy()}%</b><span>Precisão</span></div>
        <div class="stat"><b>+${xp} XP</b><span>Recompensa</span></div>
        <div class="stat"><b>+${gold} 🪙</b><span>Ouro</span></div>
      </div>
      <p class="muted">Vida recuperada: +${healed}. ${next ? `Próximo oponente: ${next.emoji} ${next.name} (vida ${next.hp}, dano ${next.damage}).` : "Você venceu todos os monstros!"}</p>
      <div class="row" style="justify-content:center; margin-top:12px">
        ${!last ? `<button class="btn" id="btn-continue">⚔️ Continuar batalhando</button>` : `<button class="btn" id="btn-continue">🏆 Ver resultado final</button>`}
        ${state.hero && state.hero.potions > 0 ? `<button class="btn ghost" id="btn-use-potion">🧪 Usar poção (+30 vida) — ${state.hero.potions} disponível(is)</button>` : ""}
        <button class="btn ghost" id="btn-rpg-shop">🛒 Loja do herói</button>
      </div>
    </div>`;
  $("#btn-continue").addEventListener("click", () => {
    r.waitingReward = false;
    game.paused = false;
    if (last) return endGame();
    r.monsterIdx++;
    r.monsterHp = window.MONSTERS[r.monsterIdx].hp;
    r.combo = 0;
    r.heroHp = Math.min(100, r.heroHp + healed);
    renderRpgPanel();
    setPhrase(nextPhraseForMode()); // a nova frase só aparece agora
    input.focus();
  });
  const pot = $("#btn-use-potion");
  if (pot) pot.addEventListener("click", async () => {
    try {
      const res = await api("/api/hero/potion", "POST");
      state.hero.potions = res.potions;
      r.heroHp = Math.min(100, r.heroHp + res.healed);
      renderRpgPanel();
      pot.textContent = `🧪 Poção usada! Vida: ${r.heroHp} — ${res.potions} restante(s)`;
      pot.disabled = true;
    } catch (e) { alert(e.message); }
  });
  const shop = $("#btn-rpg-shop");
  if (shop) shop.addEventListener("click", () => { stopGame(); showView("settings"); });
}

// ---------- fim de partida ----------
async function endGame() {
  if (!game.running) return;
  stopGame();
  const seconds = nowElapsed() / 1000;
  const ppm = currentPpm();
  const acc = accuracy();
  const stars = acc >= 95 && ppm >= 50 ? 3 : acc >= 85 && ppm >= 30 ? 2 : 1;
  const rpgWon = game.mode === "rpg" && game.rpg && game.rpg.monstersDefeated >= 3;
  const payload = {
    mode: game.mode, ppm, accuracy: acc, seconds,
    correct: game.correct, errors: game.errors, errorKeys: game.errorKeys,
    rpg: game.mode === "rpg" ? { monstersDefeated: game.rpg ? game.rpg.monstersDefeated : 0, won: rpgWon } : undefined,
  };
  let saved = null;
  if (state.user) {
    try { saved = await api("/api/saveResult", "POST", payload); state.progress = await api("/api/progress"); }
    catch (e) { alert(e.message); }
  } else {
    const guest = JSON.parse(localStorage.getItem("md_guest_results") || "[]");
    guest.push(payload);
    localStorage.setItem("md_guest_results", JSON.stringify(guest.slice(-100)));
    const keys = JSON.parse(localStorage.getItem("md_guest_keys") || "{}");
    for (const [k, v] of Object.entries(game.errorKeys)) keys[k] = (keys[k] || 0) + v;
    localStorage.setItem("md_guest_keys", JSON.stringify(keys));
    if (game.mode === "diario") localStorage.setItem("md_daily_done", new Date().toISOString().slice(0, 10));
  }
  const xp = saved ? saved.xpEarned : 10 + Math.round(ppm / 2) + stars * 5;
  $("#res-stars").textContent = "★".repeat(stars) + "☆".repeat(3 - stars);
  $("#res-ppm").textContent = ppm;
  $("#res-acc").textContent = acc + "%";
  $("#res-time").textContent = seconds.toFixed(1) + "s";
  $("#res-xp").textContent = "+" + xp;
  const vs = ppm >= MOBILE_AVG_PPM ? "acima" : "abaixo";
  $("#res-ppm-explain").textContent = `PPM significa palavras por minuto: quantas palavras você digitaria em um minuto nesse ritmo. A média de quem digita no celular é ${MOBILE_AVG_PPM} PPM — você ficou ${vs} da média.`;
  const ach = saved && saved.newAchievements ? saved.newAchievements : [];
  $("#res-achievements").innerHTML = ach.length
    ? "🏆 Conquista desbloqueada: " + ach.map((a) => a.name).join(", ")
    : (rpgWon ? "👑 Você derrotou os 3 monstros e venceu a Aventura RPG!" : "");
  $("#btn-again").onclick = () => startGame(game.mode);
  $("#btn-share").onclick = () => shareResult(ppm, acc, stars, xp);
  $("#btn-home").onclick = () => showView("home");
  showView("result");
  renderHome();
}

async function shareResult(ppm, acc, stars, xp) {
  const mode = MODES.find((m) => m.id === game.mode).name;
  const text = `⌨️ Mestre da Digitação — ${mode}: ${ppm} PPM, ${acc}% de precisão, ${"★".repeat(stars)} e +${xp} XP! Consegue me superar?`;
  if (navigator.share) {
    try { await navigator.share({ title: "Mestre da Digitação", text }); return; } catch { /* cancelado */ }
  }
  try { await navigator.clipboard.writeText(text); alert("Resultado copiado! Cole onde quiser compartilhar."); }
  catch { alert(text); }
}

// ---------- progresso ----------
async function renderProgress() {
  const stats = $("#progress-stats");
  const lead = $("#progress-lead");
  let p = state.progress;
  if (state.user && !p) { try { p = state.progress = await api("/api/progress"); } catch { /* */ } }
  if (!p) {
    lead.textContent = "Você está jogando como convidado. Crie uma conta para salvar o progresso e vê-lo aqui.";
    const guest = JSON.parse(localStorage.getItem("md_guest_results") || "[]");
    const best = guest.reduce((m, r) => Math.max(m, r.ppm), 0);
    stats.innerHTML = `<div class="stat"><b>${guest.length}</b><span>Partidas (neste aparelho)</span></div><div class="stat"><b>${best}</b><span>Melhor PPM</span></div>`;
    $("#records").innerHTML = "<p class='muted'>Sem recordes salvos ainda.</p>";
    $("#error-keys").innerHTML = renderErrorBars(JSON.parse(localStorage.getItem("md_guest_keys") || "{}"));
    $("#achievements").innerHTML = "<p class='muted'>Crie uma conta para desbloquear conquistas.</p>";
    drawChart(guest.map((r) => ({ ppm: r.ppm })));
    return;
  }
  lead.textContent = `Nível ${p.level} · ${p.xp} XP · sequência de ${p.streakDays} dia(s).`;
  stats.innerHTML = `
    <div class="stat"><b>${p.level}</b><span>Nível</span></div>
    <div class="stat"><b>${p.xp}</b><span>XP total</span></div>
    <div class="stat"><b>${p.matches}</b><span>Partidas</span></div>
    <div class="stat"><b>${p.bestPpm}</b><span>Melhor PPM</span></div>
    <div class="stat"><b>${p.streakDays} 🔥</b><span>Dias seguidos</span></div>
    <div class="stat"><b>${p.gold} 🪙</b><span>Ouro</span></div>`;
  const modeNames = Object.fromEntries(MODES.map((m) => [m.id, m.name]));
  $("#records").innerHTML = Object.keys(p.records).length
    ? Object.entries(p.records).map(([m, v]) => `<div class="row" style="justify-content:space-between; padding:6px 0; border-bottom:1px solid var(--border)"><span>${modeNames[m] || m}</span><b>${v} PPM</b></div>`).join("")
    : "<p class='muted'>Nenhum recorde ainda — jogue uma partida!</p>";
  $("#error-keys").innerHTML = renderErrorBars(p.errorKeys);
  $("#achievements").innerHTML = p.allAchievements.map((a) =>
    `<div class="ach ${a.unlocked ? "" : "locked"}"><span class="ico">${ACH_ICONS[a.id] || "🏆"}</span><div><b>${a.name}</b><div class="small muted">${a.unlocked ? "Desbloqueada" : "Bloqueada"}</div></div></div>`).join("");
  drawChart(p.history || []);
}
function renderErrorBars(keys) {
  const entries = Object.entries(keys).sort((a, b) => b[1] - a[1]).slice(0, 8);
  if (!entries.length) return "<p class='muted'>Nenhum erro registrado ainda — ótimo sinal!</p>";
  const max = entries[0][1];
  return entries.map(([k, v]) => `<div class="bar-row"><b>${k.toUpperCase()}</b><div class="track"><i style="width:${(v / max) * 100}%"></i></div><span>${v}×</span></div>`).join("");
}
function drawChart(history) {
  const c = $("#chart");
  const ctx = c.getContext("2d");
  ctx.clearRect(0, 0, c.width, c.height);
  if (!history.length) { ctx.fillStyle = "#888"; ctx.font = "16px sans-serif"; ctx.fillText("Sem partidas registradas ainda.", 20, 110); return; }
  const pts = history.slice(-30).map((h) => h.ppm);
  const max = Math.max(60, ...pts);
  const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent") || "#ff7a00";
  ctx.strokeStyle = accent.trim(); ctx.lineWidth = 2; ctx.beginPath();
  pts.forEach((v, i) => {
    const x = 30 + (i * (c.width - 50)) / Math.max(1, pts.length - 1);
    const y = c.height - 20 - (v / max) * (c.height - 40);
    i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  });
  ctx.stroke();
  ctx.fillStyle = "#888"; ctx.font = "12px sans-serif";
  ctx.fillText(max + " PPM", 8, 16);
  ctx.fillText("0", 8, c.height - 8);
}

// ---------- ranking ----------
async function renderRanking() {
  const body = $("#ranking-body");
  try {
    const { ranking } = await api("/api/ranking");
    if (!ranking.length) { body.innerHTML = "<p class='muted'>O ranking ainda está vazio. Seja o primeiro a jogar e aparecer aqui!</p>"; return; }
    body.innerHTML = `<table class="rank"><thead><tr><th>#</th><th>Jogador</th><th>Melhor PPM</th><th>Nível</th><th>Partidas</th><th>XP</th></tr></thead><tbody>` +
      ranking.map((r) => `<tr class="${state.user && r.username === state.user.username ? "me" : ""}"><td>${r.position}</td><td><span class="${r.online ? "online-dot" : "offline-dot"}"></span>${r.username}${r.online ? " (on-line)" : ""}</td><td>${r.bestPpm}</td><td>${r.level}</td><td>${r.matches}</td><td>${r.xp}</td></tr>`).join("") + "</tbody></table>";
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
  const previews = $("#sound-previews");
  previews.innerHTML = "";
  for (const s of SOUNDS) {
    const b = document.createElement("button");
    b.className = "btn ghost small";
    b.textContent = "▶ " + s.name;
    b.addEventListener("click", () => { const old = state.settings.sound; state.settings.sound = s.id; playKeySound(true); state.settings.sound = old; });
    previews.appendChild(b);
  }
  const vol = $("#set-volume");
  vol.value = state.settings.volume;
  vol.onchange = () => { state.settings.volume = vol.value; persistSettings(); };
  const font = $("#set-font");
  font.value = state.settings.fontSize;
  font.onchange = () => { state.settings.fontSize = font.value; persistSettings(); };
  renderAccountArea();
  renderShop();
}
$("#btn-toggle-sound").addEventListener("click", () => { state.settings.soundOn = !state.settings.soundOn; persistSettings(); });
$("#btn-toggle-vib").addEventListener("click", () => { state.settings.vibration = !state.settings.vibration; persistSettings(); });
$("#btn-hardcore").addEventListener("click", async () => {
  if (!state.settings.hardcore) {
    const ok = confirm("⚠️ ATENÇÃO — Modo Hardcore:\n\n• Você NÃO poderá apagar nada do que digitar.\n• A tela vai balançar o tempo todo durante a partida (e mais forte a cada erro).\n• Para desativar, você precisa completar 3 frases seguidas SEM NENHUM ERRO.\n\nDeseja ativar mesmo assim?");
    if (!ok) return;
    state.settings.hardcore = true;
    state.settings.hardcoreStreak = 0;
    if (state.user) { try { await api("/api/hardcore", "POST", { enabled: true }); } catch (e) { alert(e.message); } }
    persistSettings();
  } else {
    if (state.user) {
      try { await api("/api/hardcore", "POST", { enabled: false }); state.settings.hardcore = false; state.settings.hardcoreStreak = 0; }
      catch (e) { alert(e.message); return; }
    } else if (state.settings.hardcoreStreak >= 3) { state.settings.hardcore = false; state.settings.hardcoreStreak = 0; }
    else { alert(`Complete ${3 - state.settings.hardcoreStreak} frase(s) perfeita(s) seguida(s) para desativar o Hardcore.`); return; }
    persistSettings();
  }
});

async function renderShop() {
  const el = $("#shop");
  if (!state.user) { el.innerHTML = "<p class='muted'>Entre na sua conta para usar a loja do herói.</p>"; return; }
  try {
    const h = state.hero = await api("/api/hero");
    const cost = (arr, lvl) => lvl >= 4 ? "MÁX" : arr[lvl] + " 🪙";
    el.innerHTML = `
      <p>Seu ouro: <b>${h.gold} 🪙</b> · Poções: <b>${h.potions}</b> · Arma: <b>nível ${h.weaponLevel}</b> · Armadura: <b>nível ${h.armorLevel}</b></p>
      <div class="shop-item"><div><b>⚔️ Arma nível ${h.weaponLevel + 1}</b><div class="small muted">+4 de dano por letra certa</div></div><button class="btn small" data-buy="weapon" ${h.weaponLevel >= 4 || h.gold < (h.shop.weapon[h.weaponLevel] ?? 9999) ? "disabled" : ""}>Comprar — ${cost(h.shop.weapon, h.weaponLevel)}</button></div>
      <div class="shop-item"><div><b>🛡️ Armadura nível ${h.armorLevel + 1}</b><div class="small muted">−1 de dano do monstro por nível</div></div><button class="btn small" data-buy="armor" ${h.armorLevel >= 4 || h.gold < (h.shop.armor[h.armorLevel] ?? 9999) ? "disabled" : ""}>Comprar — ${cost(h.shop.armor, h.armorLevel)}</button></div>
      <div class="shop-item"><div><b>🧪 Poção</b><div class="small muted">Recupera 30 de vida entre as lutas</div></div><button class="btn small" data-buy="potion" ${h.gold < h.shop.potion ? "disabled" : ""}>Comprar — ${h.shop.potion} 🪙</button></div>`;
    el.querySelectorAll("[data-buy]").forEach((b) => b.addEventListener("click", async () => {
      try { await api("/api/hero/buy", "POST", { item: b.dataset.buy }); renderShop(); if (state.progress) state.progress = await api("/api/progress"); }
      catch (e) { alert(e.message); }
    }));
  } catch { el.innerHTML = "<p class='muted'>Não foi possível carregar a loja agora.</p>"; }
}

// ---------- inicialização ----------
(async function init() {
  applySettings();
  await refreshMe();
  renderHome();
  showView("home");
})();
