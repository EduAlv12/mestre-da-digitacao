// Mestre da Digitação — aplicativo (SPA em JS puro).
// Fala com a API em /api/*. Progresso de convidado fica no localStorage
// e é transferido para a conta ao criar/entrar (rota /api/claim).
"use strict";

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));
const MOBILE_AVG_PPM = 38;

const MODES = [
  { id: "classico", name: "Clássico", diff: "Fácil", info: "1 frase", icon: "⌨️", stars: 1, desc: "Digite uma frase completa com calma. Ideal para começar e medir sua precisão." },
  { id: "tempo", name: "Contra o Tempo", diff: "Médio", info: "60 s · várias frases", icon: "⏱️", stars: 2, desc: "60 segundos para digitar o máximo de frases que conseguir. Velocidade conta." },
  { id: "rapida", name: "Partida Rápida", diff: "Fácil", info: "30 s · aquecimento", icon: "⚡", stars: 1, desc: "30 segundos de aquecimento, direto da tela inicial com o botão Partida Rápida." },
  { id: "caindo", name: "Palavras que Caem", diff: "Difícil", info: "90 s · 3 vidas", icon: "🌧️", stars: 3, desc: "As palavras caem na tela: digite cada uma antes que chegue ao chão. Você tem 3 vidas." },
  { id: "diario", name: "Desafio Diário", diff: "Médio", info: "1 frase · 1× por dia", icon: "⭐", stars: 2, desc: "Um texto por dia, valendo de 30 a 60 XP. Só pode ser feito uma vez por dia." },
  { id: "rpg", name: "Aventura RPG", diff: "Difícil", info: "3 monstros", icon: "⚔️", stars: 3, desc: "Batalhe 3 monstros em sequência: cada letra certa ataca, cada erro sofre contra-ataque." },
  { id: "teclas", name: "Treino de Teclas", diff: "Fácil", info: "Até 6 teclas", icon: "🎯", stars: 1, desc: "Pratique as letras que você mais erra. Até 6 teclas pré-selecionadas do seu perfil de erros." },
  { id: "numeros", name: "Números e Pontuação", diff: "Médio", info: "3 frases", icon: "🔢", stars: 2, desc: "Códigos, valores, datas e frases formais — para digitar números e sinais com segurança." },
];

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
};

// ---------- fórmulas compartilhadas da Aventura RPG (iguais às do servidor) ----------
const SHOP_COSTS = { weapon: [50, 120, 250, 500], armor: [50, 120, 250, 500], potion: 30 };
const RPG_KILL_GOLD = 40;   // ouro por monstro derrotado
const RPG_KILL_HEAL = 10;   // vida recuperada ao derrotar um monstro
const POTION_HEAL = 30;     // vida recuperada por poção
const RPG_KILL_XP = (killIndex) => 30 + killIndex * 15; // 45 / 60 / 75
function heroLevelNeed(level) { return level * 100; }
function addHeroXp(hero, xp) {
  hero.heroXp = (hero.heroXp || 0) + xp;
  hero.heroLevel = Math.max(1, hero.heroLevel || 1);
  while (hero.heroXp >= heroLevelNeed(hero.heroLevel)) {
    hero.heroXp -= heroLevelNeed(hero.heroLevel);
    hero.heroLevel += 1;
  }
  return hero;
}

// ---------- estrelas: os mesmos critérios do servidor (starsFor) ----------
// 3★: precisão ≥ 95% e PPM ≥ 50 · 2★: precisão ≥ 85% e PPM ≥ 30 · 1★: abaixo.
// Na derrota da Aventura RPG não há estrelas (0), mesmo com boa precisão.
function starCriteriaText() {
  return "3★: precisão ≥ 95% e PPM ≥ 50 · 2★: precisão ≥ 85% e PPM ≥ 30 · 1★: abaixo disso";
}
function starsExplanation(stars, acc, ppm, won) {
  if (won === false) return "Derrota: nenhuma estrela — vença os 3 monstros para ganhar estrelas.";
  if (stars >= 3) return `3 estrelas! Você fez ${acc}% de precisão e ${ppm} PPM — acima dos mínimos.`;
  if (stars === 2) {
    const falta = [];
    if (acc < 95) falta.push(`precisão ${acc}% (precisa de ≥ 95%)`);
    if (ppm < 50) falta.push(`${ppm} PPM (precisa de ≥ 50)`);
    return `2 estrelas — para 3★ faltou: ${falta.join(" e ")}.`;
  }
  const falta = [];
  if (acc < 85) falta.push(`precisão ${acc}% (precisa de ≥ 85%)`);
  if (ppm < 30) falta.push(`${ppm} PPM (precisa de ≥ 30)`);
  return `1 estrela — para 2★ faltou: ${falta.join(" e ")}.`;
}
function renderStarCriteria(el, stars, acc, ppm, won) {
  if (!el) return;
  el.innerHTML = `<p class="small muted" style="margin-top:10px"><b>Como ganhar estrelas:</b> ${starCriteriaText()}</p><p class="small" style="margin-top:4px">${starsExplanation(stars, acc, ppm, won)}</p>`;
}
function newAdventureId() {
  try { if (window.crypto && crypto.randomUUID) return crypto.randomUUID(); } catch { /* fallback abaixo */ }
  return "adv-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
}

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
function todayStr() { return new Date().toISOString().slice(0, 10); }
function loadGuestHero() {
  const base = { gold: 0, heroXp: 0, heroLevel: 1, potions: 0, weaponLevel: 0, armorLevel: 0 };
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
    ? `Logado como ${state.user.displayName || state.user.username} — seu progresso está salvo na sua conta e continua em qualquer aparelho.`
    : "Uma partida curta de 30 segundos para aquecer os dedos. Seu progresso está salvo neste aparelho. Crie uma conta para sincronizá-lo.";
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
  if (id === "ranking") { renderRanking(); rankingId = setInterval(renderRanking, 15000); }
  if (id === "settings") renderSettings();
  if (id === "home") renderHome();
  if (id === "account") renderAccountArea();
}
$$("[data-view]").forEach((b) => b.addEventListener("click", () => { $("#more-sheet").classList.remove("show"); showView(b.dataset.view); }));
$("#tab-more").addEventListener("click", () => $("#more-sheet").classList.add("show"));
$("#more-close").addEventListener("click", () => $("#more-sheet").classList.remove("show"));
$("#more-sheet").addEventListener("click", (e) => { if (e.target === $("#more-sheet")) $("#more-sheet").classList.remove("show"); });

// ---------- início ----------
function renderModeGrid() {
  const grid = $("#mode-grid");
  grid.innerHTML = "";
  for (let i = 0; i < MODES.length; i++) {
    const m = MODES[i];
    const div = document.createElement("div");
    div.className = "card mode-card";
    div.innerHTML = `<div class="mode-top"><span class="mode-icon" aria-hidden="true">${m.icon}</span><span class="mode-level">Fase ${i + 1}</span><span class="diff ${m.diff === "Difícil" ? "dificil" : ""}">${m.diff}</span></div><h3>${m.name}</h3><p class="mode-meta">${m.info}</p><p class="mode-stars" aria-label="Dificuldade ${m.stars} de 3">${"★".repeat(m.stars)}${"☆".repeat(3 - m.stars)}</p><p>${m.desc}</p>`;
    const btn = document.createElement("button");
    btn.className = "btn small";
    btn.textContent = "▶ Jogar";
    if (m.id === "diario" && isDailyDone()) { btn.disabled = true; btn.textContent = "Concluído hoje"; }
    btn.addEventListener("click", () => { if (m.id === "rpg") openRpgIntro(); else startGame(m.id); });
    div.appendChild(btn);
    grid.appendChild(div);
  }
}

function openRpgIntro() { $("#rpg-intro-modal").classList.add("show"); }
$("#btn-rpg-start").addEventListener("click", () => { $("#rpg-intro-modal").classList.remove("show"); startGame("rpg"); });
$("#btn-rpg-back").addEventListener("click", () => $("#rpg-intro-modal").classList.remove("show"));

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
function renderHomeRecords() {
  const el = $("#home-records");
  if (!el) return;
  const records = state.user ? ((state.progress && state.progress.records) || {}) : computeGuestRecords();
  el.innerHTML = recordRowsHtml(records);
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
  renderModeGrid(); // re-render: daily state may have changed (disables diario card)
  updateHomeGuestNote();
  renderHomeRecords();
  renderHomeShop();
}
$("#btn-daily").addEventListener("click", () => startGame("diario"));
$("#btn-start-now").addEventListener("click", () => startGame("rapida"));
$("#btn-rpg-again").addEventListener("click", () => startGame("rpg"));
$("#btn-rpg-ranking").addEventListener("click", () => showView("ranking"));
$("#btn-rpg-home").addEventListener("click", () => showView("home"));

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
      if (p.settings) Object.assign(state.settings, { theme: p.settings.theme, sound: p.settings.sound, volume: p.settings.volume, vibration: p.settings.vibration, fontSize: p.settings.fontSize, soundOn: p.settings.soundOn, hardcore: p.settings.hardcore, hardcoreStreak: p.settings.hardcoreStreak });
      applySettings();
    } catch { /* segue sem progresso */ }
    heartbeat();
    if (heartbeatId) clearInterval(heartbeatId);
    heartbeatId = setInterval(heartbeat, 60000);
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
    // Reivindica o progresso de convidado (results + settings + daily + hero).
    const guest = JSON.parse(localStorage.getItem("md_guest_results") || "[]");
    const dailyDone = localStorage.getItem("md_daily_done") === todayStr() ? todayStr() : null;
    let guestHero = null;
    try { guestHero = JSON.parse(localStorage.getItem("md_guest_hero") || "null"); } catch { guestHero = null; }
    if (guest.length || dailyDone || guestHero) {
      const claimBody = { results: guest, settings: state.settings };
      if (dailyDone) claimBody.dailyDone = dailyDone;
      if (guestHero) claimBody.hero = guestHero;
      const r = await api("/api/claim", "POST", claimBody);
      localStorage.removeItem("md_guest_results");
      localStorage.removeItem("md_guest_hero");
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
    el.innerHTML = `<p>Você está jogando como <b>convidado</b>. Seu progresso está salvo neste aparelho. Crie uma conta para sincronizá-lo.</p><div class="row" style="margin-top:10px"><button class="btn small" id="btn-open-auth">Entrar / Criar conta</button></div>`;
    const b = $("#btn-open-auth");
    if (b) b.addEventListener("click", () => openAuth("login"));
    const guest = JSON.parse(localStorage.getItem("md_guest_results") || "[]");
    const best = guest.reduce((m, r) => Math.max(m, r.ppm), 0);
    if (summaryEl) summaryEl.innerHTML = `<div class="stats">
      <div class="stat"><b>${guest.length}</b><span>Partidas (neste aparelho)</span></div>
      <div class="stat"><b>${best}</b><span>Melhor PPM</span></div></div>
      <p class="small muted">Crie uma conta para guardar esse progresso e continuar em qualquer aparelho.</p>`;
    if (pwCard) pwCard.hidden = true;
    if (delCard) delCard.hidden = true;
    return;
  }

  el.innerHTML = `<p>Logado como <b>${state.user.displayName || state.user.username}</b>${state.user.displayName ? ` (${state.user.username})` : ""}. Seu progresso fica salvo na conta e continua em qualquer aparelho.</p>
    <div class="row" style="margin-top:10px"><button class="btn ghost small" id="btn-account-logout">Sair</button></div>`;
  const out = $("#btn-account-logout");
  if (out) out.addEventListener("click", () => doLogout());

  let p = state.progress;
  if (!p) { try { p = state.progress = await api("/api/progress"); } catch { p = null; } }
  if (summaryEl) {
    // As duas progressões aparecem juntas e com nomes distintos, para nunca
    // se contradizerem: "XP da conta" é o XP das partidas (o que sobe o
    // nível da conta); "XP do herói" é o XP de RPG por monstro derrotado
    // (o que sobe o nível do herói). Ex.: vitória no RPG dá +180 XP do
    // herói (45+60+75, herói Nível 2) e +95 XP da conta (conta Nível 1).
    summaryEl.innerHTML = p ? `<div class="stats">
      <div class="stat"><b>${p.level}</b><span>Nível da conta</span></div>
      <div class="stat"><b>${p.xp}</b><span>XP da conta</span></div>
      <div class="stat"><b>${p.heroLevel ?? 1}</b><span>Nível do herói</span></div>
      <div class="stat"><b>${p.heroXp ?? 0}/${heroLevelNeed(p.heroLevel ?? 1)}</b><span>XP do herói</span></div>
      <div class="stat"><b>${p.matches}</b><span>Partidas</span></div>
      <div class="stat"><b>${p.bestPpm}</b><span>Melhor PPM</span></div>
      <div class="stat"><b>${p.streakDays} 🔥</b><span>${p.streakDays === 1 ? "Dia seguido" : "Dias seguidos"}</span></div>
      <div class="stat"><b>${p.gold} 🪙</b><span>Ouro</span></div></div>`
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
  startTime: 0, elapsed: 0,
  timerId: null, rafId: null,
  phrasesDone: 0, phraseHadError: false,
  rpg: null, falling: null, duration: 0,
  composing: false, // composição de acento em andamento (tecla morta)
  hasTyped: false, // já digitou algo nesta partida (some a dica "toque aqui")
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
    s.textContent = game.phrase[i];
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
  if (game.duration) {
    const left = Math.max(0, game.duration - Math.floor(nowElapsed() / 1000));
    timeHtml = `<span class="hud-item">⏱ <b>${left}s</b></span>`;
  } else {
    timeHtml = `<span class="hud-item">⏱ <b>${(nowElapsed() / 1000).toFixed(1)}s</b></span>`;
  }
  const ppm = currentPpm();
  const livesHtml = game.mode === "caindo" && game.falling ? `<span class="hud-item">❤️ Vidas: <b>${game.falling.lives}</b></span>` : "";
  $("#hud").innerHTML = `${timeHtml}${livesHtml}<span class="hud-item">PPM: <b>${ppm}</b></span><span class="hud-item">Acertos: <b>${game.correct}</b></span><span class="hud-item">Erros: <b>${game.errors}</b></span><span class="hud-item">Precisão: <b>${accuracy()}%</b></span>`;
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
  if (game.mode === "tempo" || game.mode === "rapida") {
    const pool = window.PHRASES.filter((p) => !game.usedPhrases.has(p));
    const phrase = pick(pool.length ? pool : window.PHRASES);
    game.usedPhrases.add(phrase);
    return phrase;
  }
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

async function startGame(mode) {
  if (mode === "diario" && state.user) {
    try {
      const d = await api("/api/daily");
      if (d.played) { alert("Você já concluiu o Desafio Diário de hoje. Volte amanhã!"); return; }
    } catch { /* segue */ }
  }
  if (mode === "diario" && !state.user) {
    if (localStorage.getItem("md_daily_done") === new Date().toISOString().slice(0, 10)) { alert("Você já concluiu o Desafio Diário de hoje. Volte amanhã!"); return; }
  }
  if (mode === "rpg") {
    if (state.user) {
      try { state.hero = await api("/api/hero"); } catch { state.hero = { gold: 0, potions: 0, weaponLevel: 0, armorLevel: 0, heroLevel: 1, heroXp: 0 }; }
    } else {
      const gh = loadGuestHero();
      state.hero = { gold: gh.gold, potions: gh.potions, weaponLevel: gh.weaponLevel, armorLevel: gh.armorLevel, heroLevel: gh.heroLevel, heroXp: gh.heroXp };
    }
  }
  stopGame(); // limpa partida anterior e qualquer contagem em andamento
  Object.assign(game, {
    mode, running: false, paused: false, correct: 0, errors: 0, errorKeys: {},
    startTime: 0, elapsed: 0, phrasesDone: 0, rpg: null, falling: null,
    duration: mode === "tempo" ? 60 : mode === "rapida" ? 30 : mode === "caindo" ? 90 : 0,
    usedPhrases: new Set(), composing: false, hasTyped: false,
  });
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
    : "Toque na frase e digite o texto — uma letra por vez. O teclado do celular funciona de verdade.";
  $("#btn-pause").style.display = "inline-block"; // pause disponível em todos os modos
  $("#btn-pause").textContent = "⏸ Pausar";
  showView("play");
  setPhrase(nextPhraseForMode());
  showTypeHint();
  updateFallBuffer();
  if (mode === "rpg") initRpg();
  updateHud();
  // Contagem regressiva "3, 2, 1" antes de TODA partida: o relógio e o PPM
  // só começam a contar depois dela, e o nome do modo fica visível.
  runCountdown(MODES.find((m) => m.id === mode).name, () => {
    game.running = true;
    startTimer();
    if (mode === "caindo") initFalling();
    game.timerId = setInterval(tick, 200);
    setTimeout(() => input.focus(), 50);
  });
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
  if (game.mode === "rpg" && game.rpg && game.rpg.waitingReward) return;
  if (game.duration && nowElapsed() / 1000 >= game.duration) return endGame();
  updateHud();
}

function pauseGame() {
  if (!game.running) return;
  if (game.rpg && game.rpg.waitingReward) return;
  game.paused = !game.paused;
  if (game.paused) { freezeTimer(); $("#btn-pause").textContent = "▶ Continuar"; }
  else { game.startTime = Date.now(); $("#btn-pause").textContent = "⏸ Pausar"; input.focus(); }
  updateHud();
}
$("#btn-pause").addEventListener("click", pauseGame);
$("#btn-quit").addEventListener("click", () => { stopGame(); showView("home"); });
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
  // Nada da partida pode ficar no campo de captura nem na tela.
  clearCapture();
  hideTypeHint();
  const fb = $("#fall-buffer");
  if (fb) fb.hidden = true;
}

// A frase É o campo de digitação: tocar nela (ou na área de queda) abre o
// teclado do celular e foca a captura invisível. O anel de foco aparece na
// frase enquanto se digita.
phraseEl.addEventListener("click", () => input.focus());
phraseEl.addEventListener("focus", () => input.focus());
$("#fall-area").addEventListener("click", () => input.focus());
input.addEventListener("focus", () => {
  phraseEl.classList.add("typing-focus");
  $("#fall-area").classList.add("typing-focus");
});
input.addEventListener("blur", () => {
  phraseEl.classList.remove("typing-focus");
  $("#fall-area").classList.remove("typing-focus");
});

// Backspace/Delete apagam o último caractere digitado — exceto no Hardcore,
// onde apagar continua bloqueado por desenho (com o aviso de sempre).
input.addEventListener("keydown", (e) => {
  if (!game.running || game.paused) return; // fora da partida (inclusive na contagem) nada aqui vale
  if (e.key === "Backspace" || e.key === "Delete") {
    e.preventDefault();
    // eraseChar() bloqueia no Hardcore (com o aviso) e devolve false;
    // o espelho do campo só é atualizado quando apagar de fato aconteceu.
    if (eraseChar()) {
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
    tryDestroyWord();
  }
});

// Entrada colada ou em bloco é recusada.
input.addEventListener("paste", (e) => {
  e.preventDefault();
  showWarn("⚠️ Entrada recusada: texto colado não conta. Digite uma letra por vez.");
});

// Teclas mortas / acentos (ã, á, é…): enquanto o caractere está sendo
// composto (compositionstart → compositionend), os eventos `input` chegam com
// `isComposing` e NÃO valem como letra — a tecla morta sozinha não é um
// caractere nem um erro. O caractere composto só é processado quando a
// composição termina, como UMA tecla (no compositionend, quando o valor do
// campo já é o caractere final).
input.addEventListener("compositionstart", () => { game.composing = true; });
input.addEventListener("compositionupdate", () => { game.composing = true; });
input.addEventListener("compositionend", () => {
  game.composing = false;
  handleCaptureInput();
});
input.addEventListener("input", (e) => {
  if (e.isComposing || game.composing) return; // composição em andamento: espera terminar
  handleCaptureInput();
});

function handleCaptureInput() {
  if (!game.running || game.paused) { input.value = game.prevValue; return; }
  const val = input.value;
  if (val.length > game.prevValue.length + 1) {
    // Entrada em bloco: sugestão do teclado, autocompletar ou colagem.
    input.value = game.prevValue;
    showWarn("⚠️ Entrada recusada: digite uma letra por vez. Sugestões do teclado, autocompletar e texto colado não contam.");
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
  const ch = val[val.length - 1];
  game.prevValue = val;
  if (!game.startTime) startTimer();
  if (game.mode === "caindo") { onFallingInput(); return; }
  processChar(ch);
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
  if (game.idx <= 0) return false;
  const i = game.idx - 1;
  const span = phraseEl.querySelector(`[data-i="${i}"]`);
  const wasOk = span ? span.classList.contains("ok") : false;
  const wasErr = span ? span.classList.contains("err") : false;
  if (span) span.classList.remove("ok", "err", "space-err");
  const nextSpan = phraseEl.querySelector(`[data-i="${game.idx}"]`);
  if (nextSpan) nextSpan.classList.remove("current");
  if (span) span.classList.add("current");
  game.idx = i;
  if (wasOk) {
    game.correct = Math.max(0, game.correct - 1);
    if (game.mode === "rpg") revertRpgDamage(i);
  } else if (wasErr) {
    game.errors = Math.max(0, game.errors - 1);
    const key = (game.phrase[i] || "").toLowerCase();
    if (key && game.errorKeys[key]) {
      game.errorKeys[key] -= 1;
      if (game.errorKeys[key] <= 0) delete game.errorKeys[key];
    }
    // O contra-ataque do monstro já aconteceu: apagar o erro não devolve
    // a vida do herói (regra documentada em revertRpgDamage).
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
  // A letra apagada é sempre a última digitada, então o combo perde
  // exatamente 1 passo.
  r.combo = Math.max(0, r.combo - 1);
  if (r.charDamage) r.charDamage[charIndex] = 0;
  if (r.charCrit) r.charCrit[charIndex] = false;
  renderRpgPanel();
}

function processChar(ch) {
  const i = game.idx;
  const expected = game.phrase[i];
  const ok = ch === expected;
  markChar(i, ok);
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
  if (game.mode === "rpg" && ok) heroAttack(i);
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
  if (game.mode === "rpg") {
    if (game.rpg && game.rpg.monsterHp <= 0) return; // a recompensa já trata
    if (game.rpg && !game.rpg.waitingReward) {
      // Bônus por completar a frase: golpe extra que cresce com o nível da arma.
      const w = state.hero ? state.hero.weaponLevel : 0;
      const bonus = 5 + w * 5;
      game.rpg.monsterHp = Math.max(0, game.rpg.monsterHp - bonus);
      game.rpg.damageDealt += bonus;
      game.rpg.killDamage += bonus;
      renderRpgPanel();
      if (game.rpg.monsterHp <= 0) return onMonsterDefeated();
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
function maxHeroHp() { const lvl = state.hero && state.hero.heroLevel ? state.hero.heroLevel : 1; return 100 + (lvl - 1) * 4; }
function critMultiplier() { const w = state.hero ? state.hero.weaponLevel : 0; return 2 + w * 0.5; }
function initRpg() {
  game.rpg = {
    adventureId: newAdventureId(), // um por aventura; reutilizado nos 3 créditos de recompensa
    monsterIdx: 0, monsterHp: window.MONSTERS[0].hp, heroHp: maxHeroHp(),
    combo: 0, crits: 0, damageDealt: 0, biggestCombo: 0, monstersDefeated: 0,
    waitingReward: false,
    // Estatísticas DESTA luta (zeradas a cada monstro) e totais da aventura.
    killDamage: 0, killCrits: 0, killBiggestCombo: 0, lastKill: null,
    adventureXp: 0, adventureGold: 0,
    // Dano causado por cada letra da frase atual (índice → dano aplicado e
    // se foi crítico): permite desfazer exatamente o dano ao apagar a letra.
    charDamage: [], charCrit: [],
  };
  renderRpgPanel();
}
function monster() { return window.MONSTERS[game.rpg.monsterIdx]; }
function monsterTaunt() { const m = monster(); return (m && m.taunt) || "Vou acabar com você!"; }
function heroDamage() { const w = state.hero ? state.hero.weaponLevel : 0; return 6 + w * 3; }
function monsterDamage() { const a = state.hero ? state.hero.armorLevel : 0; return Math.max(1, monster().damage - a); }
function heroAttack(charIndex) {
  if (!game.running || !game.rpg || game.rpg.waitingReward) return;
  game.rpg.combo++;
  game.rpg.biggestCombo = Math.max(game.rpg.biggestCombo, game.rpg.combo);
  game.rpg.killBiggestCombo = Math.max(game.rpg.killBiggestCombo, game.rpg.combo);
  let dmg = heroDamage();
  let crit = false;
  if (game.rpg.combo > 0 && game.rpg.combo % 12 === 0) { dmg = Math.round(dmg * critMultiplier()); game.rpg.crits++; game.rpg.killCrits++; crit = true; }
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
  renderRpgPanel();
  if (game.rpg.monsterHp <= 0) onMonsterDefeated();
}
function monsterCounterattack() {
  if (!game.running || !game.rpg || game.rpg.waitingReward) return;
  game.rpg.combo = 0;
  game.rpg.heroHp = Math.max(0, game.rpg.heroHp - monsterDamage());
  renderRpgPanel();
  playBattleSound("hurt");
  if (game.rpg.heroHp <= 0) { playBattleSound("defeat"); return endGame(); }
}
function renderRpgPanel() {
  const p = $("#rpg-panel");
  const r = game.rpg;
  if (!r) { p.innerHTML = ""; return; }
  const m = monster();
  const hero = state.hero || { heroLevel: 1, weaponLevel: 0, armorLevel: 0, gold: 0, potions: 0 };
  const comboInCycle = r.combo % 12;
  const comboPct = r.combo > 0 && comboInCycle === 0 ? 100 : (comboInCycle / 12) * 100;
  const markers = window.MONSTERS.map((mo, i) => {
    const cls = i < r.monsterIdx ? "done" : i === r.monsterIdx ? "current" : "next";
    const ico = i < r.monsterIdx ? "💀" : mo.emoji;
    return `<span class="rpg-marker ${cls}" title="${mo.name}">${ico}</span>`;
  }).join(`<span class="rpg-marker-sep">›</span>`);
  p.innerHTML = `
    <div class="rpg-arena card">
      <div class="rpg-markers" aria-label="Progresso da aventura">${markers}</div>
      <div class="rpg-stage">
        <div class="rpg-monster-side">
          <div class="rpg-medallion" aria-hidden="true">${m.emoji}</div>
          <div class="rpg-speech">${monsterTaunt()}</div>
          <div class="rpg-monster-name"><b>${m.name}</b> <span class="muted small">Monstro ${r.monsterIdx + 1} de 3</span></div>
          <div class="hpbar"><i style="width:${(r.monsterHp / m.hp) * 100}%"></i></div>
          <div class="small">${r.monsterHp}/${m.hp} de vida · contra-ataque ${m.damage} por erro</div>
        </div>
        <div class="rpg-hero-card">
          <div class="rpg-hero-head"><b>🧑 Herói</b><span class="muted small">Nv ${hero.heroLevel}</span></div>
          <div class="hpbar hero"><i style="width:${(r.heroHp / maxHeroHp()) * 100}%"></i></div>
          <div class="small">${r.heroHp}/${maxHeroHp()} de vida</div>
          <div class="rpg-seals">
            <span class="rpg-seal" title="Ouro">🪙 ${hero.gold}</span>
            <span class="rpg-seal" title="Poções">🧪 ${hero.potions}</span>
            <span class="rpg-seal" title="Nível da arma">⚔️ ${hero.weaponLevel}</span>
            <span class="rpg-seal" title="Nível da armadura">🛡️ ${hero.armorLevel}</span>
          </div>
        </div>
      </div>
      <div class="combo-bar-wrap">
        <div class="small muted">Combo: ${r.combo} · ${r.combo > 0 && comboInCycle === 0 ? "💥 CRÍTICO!" : `próximo crítico em ${12 - comboInCycle} acerto(s) seguido(s)`}</div>
        <div class="combo-bar"><i style="width:${comboPct}%"></i></div>
      </div>
      <div class="small muted" style="margin-top:8px">Dano por letra: ${heroDamage()} · Crítico: ${critMultiplier()}× a cada 12 acertos seguidos · Completar a frase: +${5 + (hero.weaponLevel || 0) * 5} de dano</div>
    </div>`;
}
// Atualiza SÓ os mostradores do herói na tela de recompensa (ouro, poções,
// vida e botão de poção) sem recriar o painel — recriar o painel apagaria
// a tela de recompensa (F1). Usado após usar poção ou comprar na loja.
function updateRewardHeroDisplays() {
  const r = game.rpg;
  if (!r) return;
  const hpText = $("#reward-hero-hp-text");
  if (hpText) hpText.textContent = `${r.heroHp}/${maxHeroHp()}`;
  const hpFill = $("#reward-hero-hp-fill");
  if (hpFill) hpFill.style.width = `${(r.heroHp / maxHeroHp()) * 100}%`;
  const goldEl = $("#reward-gold");
  if (goldEl && state.hero) goldEl.textContent = `${state.hero.gold} 🪙`;
  const potCount = $("#reward-potions");
  if (potCount && state.hero) potCount.textContent = String(state.hero.potions);
  const pot = $("#btn-use-potion");
  if (pot && state.hero) {
    const n = state.hero.potions || 0;
    pot.textContent = n > 0 ? `🧪 Usar poção (+30 vida) — ${n} disponível(is)` : "🧪 Sem poções — compre na loja abaixo";
    pot.disabled = n <= 0;
  }
}

// Atualiza TODOS os mostradores de ouro, poções e herói a partir do estado
// fresco do herói, depois de qualquer compra ou uso de poção: a loja da
// tela inicial, a das Configurações, a loja aberta na recompensa, os selos
// da arena e o resumo do herói no Progresso. Antes, cada loja atualizava
// só a si mesma — a loja que não foi usada ficava com ouro/poções antigos
// (a da recompensa mostrava 40 🪙 / 0 poções depois de comprar 1 poção).
async function refreshHeroDisplays() {
  if (state.user) { try { state.hero = await api("/api/hero"); } catch { /* usa o estado atual */ } }
  updateRewardHeroDisplays();
  if (game.rpg && !game.rpg.waitingReward) renderRpgPanel();
  const inline = $("#rpg-shop-inline");
  if (inline && inline.style.display !== "none") await renderRpgShopInline();
  await renderHomeShop();
  await renderShop();
  await renderHeroSummary();
}

async function onMonsterDefeated() {
  const r = game.rpg;
  if (!r || r.waitingReward) return; // uma recompensa por monstro
  const killIndex = r.monsterIdx + 1;
  const m = monster();
  r.monstersDefeated++;
  r.waitingReward = true;
  game.paused = true; // o tempo fica pausado na tela de recompensa
  freezeTimer();
  playBattleSound("victory");
  phraseEl.style.display = "none";
  input.style.display = "none";
  // Nada da frase pode sobrar no campo nem ficar focado na tela de recompensa.
  input.blur();
  clearCapture();
  hideTypeHint();
  const pauseBtn = $("#btn-pause");
  if (pauseBtn) { pauseBtn.disabled = true; pauseBtn.textContent = "⏸ Pausado"; }
  // Estatísticas DESTA luta, antes de zerar para o próximo monstro.
  r.lastKill = { monster: m.name, damage: r.killDamage, crits: r.killCrits, biggestCombo: r.killBiggestCombo };
  // Crédito IMEDIATO da recompensa (F2): o ouro/XP entram agora, para poder
  // gastar na loja entre as lutas — e sair daqui não perde o que já ganhou.
  let xp = RPG_KILL_XP(killIndex); // 45 / 60 / 75
  let gold = RPG_KILL_GOLD; // 40
  let creditNote = "";
  if (state.user) {
    try {
      const res = await api("/api/rpg/reward", "POST", { adventureId: r.adventureId, killIndex, monster: m.name });
      xp = res.xp ?? xp;
      gold = res.gold ?? gold;
      state.hero = Object.assign({}, state.hero, {
        gold: res.goldTotal ?? (state.hero ? state.hero.gold : 0),
        heroLevel: res.heroLevel ?? (state.hero ? state.hero.heroLevel : 1),
        heroXp: res.heroXp ?? (state.hero ? state.hero.heroXp : 0),
      });
    } catch (e) {
      if (e.status === 409) {
        // Já creditado antes (repetição da mesma aventura): vale a fórmula;
        // busca os totais atuais do herói no servidor.
        try { state.hero = await api("/api/hero"); } catch { /* segue com os valores locais */ }
      } else if (e.status === 429) {
        gold = 0;
        creditNote = "Limite diário de ouro atingido (360 🪙/dia) — o ouro desta vitória não foi creditado.";
      } else {
        creditNote = "Não foi possível confirmar a recompensa no servidor — os valores mostrados são os da batalha.";
      }
    }
  } else {
    const gh = loadGuestHero();
    gh.gold += gold;
    addHeroXp(gh, xp);
    saveGuestHero(gh);
    state.hero = Object.assign({}, state.hero, gh);
  }
  r.adventureXp += xp;
  r.adventureGold += gold;
  // Vida recuperada na hora da recompensa (+10, até o máximo).
  r.heroHp = Math.min(maxHeroHp(), r.heroHp + RPG_KILL_HEAL);
  if (!game.running || game.rpg !== r) return; // o jogador saiu no meio do crédito
  const next = window.MONSTERS[r.monsterIdx + 1];
  const p = $("#rpg-panel");
  const last = r.monsterIdx === 2;
  const hero = state.hero || { gold: 0, potions: 0 };
  const kill = r.lastKill;
  p.innerHTML = `
    <div class="card highlight" style="text-align:center">
      <h2>🎉 Monstro derrotado: ${m.name}!</h2>
      <div class="stats">
        <div class="stat"><b>${kill.damage}</b><span>Dano nesta luta</span></div>
        <div class="stat"><b>${kill.crits}</b><span>Críticos</span></div>
        <div class="stat"><b>${kill.biggestCombo}</b><span>Maior combo</span></div>
        <div class="stat"><b>${accuracy()}%</b><span>Precisão até aqui</span></div>
        <div class="stat"><b>+${xp} XP</b><span>XP do herói</span></div>
        <div class="stat"><b>+${gold} 🪙</b><span>Ouro</span></div>
      </div>
      <div class="reward-hero">
        <div class="small muted">Sua vida: <b id="reward-hero-hp-text">${r.heroHp}/${maxHeroHp()}</b> <span class="ok">(+${RPG_KILL_HEAL} recuperados)</span></div>
        <div class="hpbar hero"><i id="reward-hero-hp-fill" style="width:${(r.heroHp / maxHeroHp()) * 100}%"></i></div>
        <p class="small muted">Seu ouro: <b id="reward-gold">${hero.gold} 🪙</b> · Poções: <b id="reward-potions">${hero.potions}</b></p>
      </div>
      ${creditNote ? `<p class="small" style="color:var(--gold)">${creditNote}</p>` : ""}
      ${next ? `
      <div class="card rpg-next-card">
        <div class="rpg-medallion small" aria-hidden="true">${next.emoji}</div>
        <div><b>Próximo oponente: ${next.name}</b><div class="small muted">Vida ${next.hp} · contra-ataque ${next.damage} por erro</div><div class="small muted">${next.taunt || ""}</div></div>
      </div>` : `<p class="muted">Você venceu todos os monstros!</p>`}
      <div class="row" style="justify-content:center; margin-top:12px">
        ${!last ? `<button class="btn" id="btn-continue">⚔️ Continuar batalhando</button>` : `<button class="btn" id="btn-continue">🏆 Ver resultado final</button>`}
        <button class="btn ghost" id="btn-use-potion" ${(hero.potions || 0) > 0 ? "" : "disabled"}>${(hero.potions || 0) > 0 ? `🧪 Usar poção (+30 vida) — ${hero.potions} disponível(is)` : "🧪 Sem poções — compre na loja abaixo"}</button>
        <button class="btn ghost" id="btn-rpg-shop">🛒 Loja do herói</button>
      </div>
      <div id="rpg-shop-inline" style="display:none; margin-top:12px"></div>
    </div>`;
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
    game.startTime = Date.now();
    const pb = $("#btn-pause");
    if (pb) { pb.disabled = false; pb.textContent = "⏸ Pausar"; }
    phraseEl.style.display = "block";
    input.style.display = "block";
    if (last) return endGame();
    r.monsterIdx++;
    r.monsterHp = window.MONSTERS[r.monsterIdx].hp;
    r.combo = 0;
    r.killDamage = 0; r.killCrits = 0; r.killBiggestCombo = 0;
    renderRpgPanel();
    setPhrase(nextPhraseForMode()); // a nova frase só aparece agora
    input.focus();
  });
  const pot = $("#btn-use-potion");
  if (pot) pot.addEventListener("click", async () => {
    if (pot.disabled) return;
    pot.disabled = true; // evita duplo clique enquanto processa
    try {
      let healed = POTION_HEAL;
      if (state.user) {
        const res = await api("/api/hero/potion", "POST", { adventureId: r.adventureId });
        healed = res.healed ?? POTION_HEAL;
        state.hero.potions = res.potions;
      } else {
        const gh = loadGuestHero();
        if (!gh.potions) throw new Error("Você não tem poções.");
        gh.potions -= 1;
        saveGuestHero(gh);
        state.hero.potions = gh.potions;
      }
      r.heroHp = Math.min(maxHeroHp(), r.heroHp + healed);
      // Atualiza TODOS os mostradores (recompensa, loja aberta, selos,
      // lojas da Início/Configurações e resumo do herói) — não só a tela
      // de recompensa: a loja aberta antes mostrava a poção antiga.
      await refreshHeroDisplays();
      showToast(`Poção usada! Vida: ${r.heroHp}/${maxHeroHp()}`);
    } catch (e) { alert(e.message); await refreshHeroDisplays(); }
  });
  const shop = $("#btn-rpg-shop");
  if (shop) shop.addEventListener("click", () => {
    const box = $("#rpg-shop-inline");
    if (!box) return;
    const open = box.style.display === "none";
    box.style.display = open ? "block" : "none";
    if (open) renderRpgShopInline();
  });
}
// ---------- Loja do herói (compartilhada: Configurações, Início e recompensa) ----------
function shopItemsHtml(h) {
  const shop = (h && h.shop) || SHOP_COSTS;
  const cost = (arr, lvl) => lvl >= 4 ? "MÁX" : arr[lvl] + " 🪙";
  const wl = h.weaponLevel || 0, al = h.armorLevel || 0;
  return `
    <p>Seu ouro: <b class="shop-gold">${h.gold} 🪙</b> · Poções: <b>${h.potions}</b> · Arma: <b>nível ${wl}</b> · Armadura: <b>nível ${al}</b></p>
    <div class="shop-item"><div><b>⚔️ Arma nível ${wl + 1}</b><div class="small muted">+3 de dano por letra · crítico mais forte (+0,5× por nível) · bônus maior ao completar frases (+5 por nível)</div></div><button class="btn small" data-buy="weapon" ${wl >= 4 || h.gold < (shop.weapon[wl] ?? 9999) ? "disabled" : ""}>Comprar — ${cost(shop.weapon, wl)}</button></div>
    <div class="shop-item"><div><b>🛡️ Armadura nível ${al + 1}</b><div class="small muted">Reduz o dano do contra-ataque do monstro em 1 por nível</div></div><button class="btn small" data-buy="armor" ${al >= 4 || h.gold < (shop.armor[al] ?? 9999) ? "disabled" : ""}>Comprar — ${cost(shop.armor, al)}</button></div>
    <div class="shop-item"><div><b>🧪 Poção</b><div class="small muted">Recupera 30 de vida entre as lutas</div></div><button class="btn small" data-buy="potion" ${h.gold < shop.potion ? "disabled" : ""}>Comprar — ${shop.potion} 🪙</button></div>`;
}
async function buyShopItem(item) {
  if (state.user) {
    const res = await api("/api/hero/buy", "POST", { item });
    state.hero = Object.assign({}, state.hero, { gold: res.gold, weaponLevel: res.weaponLevel, armorLevel: res.armorLevel, potions: res.potions });
    return;
  }
  // Convidado: loja local, com os mesmos preços — sem chamada ao servidor.
  const h = loadGuestHero();
  const lvl = item === "weapon" ? h.weaponLevel : item === "armor" ? h.armorLevel : 0;
  const cost = item === "potion" ? SHOP_COSTS.potion : SHOP_COSTS[item][lvl];
  if ((item === "weapon" && h.weaponLevel >= 4) || (item === "armor" && h.armorLevel >= 4)) throw new Error("Esse item já está no nível máximo.");
  if (h.gold < cost) throw new Error(`Você precisa de ${cost} de ouro.`);
  h.gold -= cost;
  if (item === "weapon") h.weaponLevel += 1;
  if (item === "armor") h.armorLevel += 1;
  if (item === "potion") h.potions += 1;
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
}
async function renderHomeShop() {
  const el = $("#home-shop");
  if (!el) return;
  let h = null;
  if (state.user) {
    try { h = state.hero = await api("/api/hero"); }
    catch { el.innerHTML = "<p class='muted'>Não foi possível carregar a loja agora.</p>"; return; }
  } else {
    h = Object.assign({}, loadGuestHero(), { shop: SHOP_COSTS });
  }
  el.innerHTML = shopItemsHtml(h);
  bindShopButtons(el);
}
// Loja entre as lutas: recria SÓ a caixa da loja e atualiza os mostradores
// da tela de recompensa no lugar — o cartão de recompensa nunca é refeito (F10).
async function renderRpgShopInline() {
  const box = $("#rpg-shop-inline");
  if (!box) return;
  if (state.user) { try { state.hero = await api("/api/hero"); } catch { /* usa o estado atual */ } }
  const h = state.hero || Object.assign({}, loadGuestHero(), { shop: SHOP_COSTS });
  box.innerHTML = `
    <div class="card" style="text-align:left">
      <h3 style="margin-top:0">🛒 Loja do herói</h3>
      ${shopItemsHtml(h)}
    </div>`;
  bindShopButtons(box);
}

// ---------- fim de partida ----------
async function endGame() {
  if (!game.running) return;
  stopGame();
  const seconds = nowElapsed() / 1000;
  const ppm = currentPpm();
  const acc = accuracy();
  const rpgWon = game.mode === "rpg" && game.rpg && game.rpg.monstersDefeated >= 3;
  // Derrota no RPG: 0 estrelas e 0 XP da partida.
  const stars = game.mode === "rpg" && !rpgWon ? 0
    : acc >= 95 && ppm >= 50 ? 3 : acc >= 85 && ppm >= 30 ? 2 : 1;
  const payload = {
    mode: game.mode, ppm, accuracy: acc, seconds,
    correct: game.correct, errors: game.errors, errorKeys: game.errorKeys,
    adventureId: game.mode === "rpg" && game.rpg ? game.rpg.adventureId : undefined,
    rpg: game.mode === "rpg" ? { monstersDefeated: game.rpg ? game.rpg.monstersDefeated : 0, won: rpgWon } : undefined,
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
    showRpgEnd({ ppm, acc, seconds, stars, xp: heroXp, won: rpgWon, accountXp: state.user ? null : undefined });
    renderHome();
    saveRpgResultInBackground(payload);
    return;
  }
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
    const keys = JSON.parse(localStorage.getItem("md_guest_keys") || "{}");
    for (const [k, v] of Object.entries(game.errorKeys)) keys[k] = (keys[k] || 0) + v;
    localStorage.setItem("md_guest_keys", JSON.stringify(keys));
    if (game.mode === "diario") localStorage.setItem("md_daily_done", new Date().toISOString().slice(0, 10));
  }
  // XP da conta: o que /api/saveResult creditou pela partida — ou, sem
  // conta, uma estimativa local (não é salva em lugar nenhum).
  let xp;
  if (!state.user && game.mode === "diario") xp = stars >= 2 ? 30 + (new Date().getDate() % 31) : 10;
  else xp = saved ? saved.xpEarned : 10 + Math.round(ppm / 2) + stars * 5;
  $("#res-stars").textContent = "★".repeat(stars) + "☆".repeat(3 - stars);
  renderStarCriteria($("#res-stars-criteria"), stars, acc, ppm, true);
  const resSub = $("#res-subtitle");
  resSub.textContent = "";
  $("#res-ppm").textContent = ppm;
  $("#res-acc").textContent = acc + "%";
  $("#res-time").textContent = seconds.toFixed(1) + "s";
  $("#res-xp").textContent = "+" + xp;
  const resXpLabel = $("#res-xp-label");
  if (resXpLabel) resXpLabel.textContent = state.user ? "XP da conta" : "XP (convidado — crie uma conta para guardar)";
  const vs = ppm >= MOBILE_AVG_PPM ? "acima" : "abaixo";
  $("#res-ppm-explain").textContent = `PPM significa palavras por minuto: quantas palavras você digitaria em um minuto nesse ritmo. A média de quem digita no celular é ${MOBILE_AVG_PPM} PPM — você ficou ${vs} da média.`;
  const ach = saved && saved.newAchievements ? saved.newAchievements : [];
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
async function saveRpgResultInBackground(payload) {
  if (state.user) {
    try {
      const saved = await api("/api/saveResult", "POST", payload);
      state.progress = await api("/api/progress");
      try { state.hero = await api("/api/hero"); } catch { /* segue */ }
      updateRpgEndAccountXp(saved ? saved.xpEarned : 0);
      const hl = $("#rpg-end-hero-level");
      if (hl && state.hero) hl.textContent = state.hero.heroLevel ?? 1;
    } catch (e) {
      if (e.status === 409) updateRpgEndSaveNote("Esta partida já estava salva — nada foi duplicado.");
      else updateRpgEndSaveNote("Não foi possível salvar o resultado na conta agora — o ouro e o XP do herói já estão guardados.");
    }
    return;
  }
  // Convidado: o mesmo registro local de antes, sem XP da conta.
  const guest = JSON.parse(localStorage.getItem("md_guest_results") || "[]");
  guest.push(payload);
  localStorage.setItem("md_guest_results", JSON.stringify(guest.slice(-100)));
  const keys = JSON.parse(localStorage.getItem("md_guest_keys") || "{}");
  for (const [k, v] of Object.entries(game.errorKeys)) keys[k] = (keys[k] || 0) + v;
  localStorage.setItem("md_guest_keys", JSON.stringify(keys));
}

// Tela final própria da Aventura RPG (F5): vitória e derrota distintas.
// Mostra as DUAS progressões com nomes distintos: "XP do herói" (o que a
// aventura creditou por monstro: 45+60+75 = +180, herói Nível 2) e
// "XP da conta" (o que a partida valeu na conta: +95, conta Nível 1).
// accountXp: null = salvando… · número = confirmado · undefined = convidado.
function showRpgEnd({ ppm, acc, seconds, stars, xp, won, accountXp }) {
  const r = game.rpg;
  const defeated = r ? r.monstersDefeated : 0;
  $("#rpg-end-art").textContent = won ? "🏆" : "💀";
  $("#rpg-end-title").textContent = won ? "Vitória! Você derrotou os 3 monstros!" : "Derrota — o monstro venceu desta vez";
  $("#rpg-end-sub").textContent = won
    ? "A aventura está completa. Seu herói fica com o ouro e o XP conquistados em cada batalha."
    : `Você derrotou ${defeated} de 3 monstros.${defeated > 0 ? " O ouro e o XP das batalhas vencidas continuam com o seu herói." : " Treine um pouco mais e tente de novo!"}`;
  $("#rpg-end-stars").textContent = "★".repeat(stars) + "☆".repeat(3 - stars);
  renderStarCriteria($("#rpg-end-stars-criteria"), stars, acc, ppm, won);
  $("#rpg-end-damage").textContent = r ? r.damageDealt : 0;
  $("#rpg-end-crits").textContent = r ? r.crits : 0;
  $("#rpg-end-combo").textContent = r ? r.biggestCombo : 0;
  $("#rpg-end-acc").textContent = acc + "%";
  $("#rpg-end-ppm").textContent = ppm;
  $("#rpg-end-time").textContent = seconds.toFixed(1) + "s";
  $("#rpg-end-xp").textContent = "+" + xp;
  $("#rpg-end-gold").textContent = (r ? r.adventureGold : 0) + " 🪙";
  $("#rpg-end-defeated").textContent = defeated + "/3";
  const hero = state.hero || { heroLevel: 1 };
  $("#rpg-end-hero-level").textContent = hero.heroLevel ?? 1;
  updateRpgEndAccountXp(accountXp);
  showView("rpg-end");
}

// Linha "XP da conta" da tela final do RPG: "…" enquanto salva, o valor
// quando confirma, escondida para convidado (que não tem XP da conta).
function updateRpgEndAccountXp(accountXp) {
  const stat = $("#rpg-end-account-xp-stat");
  const val = $("#rpg-end-account-xp");
  const note = $("#rpg-end-save-note");
  if (!stat || !val) return;
  if (accountXp === undefined) { stat.style.display = "none"; if (note) note.textContent = ""; return; }
  stat.style.display = "";
  if (accountXp === null) {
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
  const text = `⌨️ Mestre da Digitação — ${mode}: ${ppm} PPM, ${acc}% de precisão, ${"★".repeat(stars)} e +${xp} XP! Consegue me superar?`;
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
  if (state.user && !p) { try { p = state.progress = await api("/api/progress"); } catch { /* */ } }
  if (!p) {
    lead.textContent = "Você está jogando como convidado. Seu progresso está salvo neste aparelho. Crie uma conta para sincronizá-lo.";
    const guest = JSON.parse(localStorage.getItem("md_guest_results") || "[]");
    const best = guest.reduce((m, r) => Math.max(m, r.ppm), 0);
    stats.innerHTML = `<div class="stat"><b>${guest.length}</b><span>Partidas (neste aparelho)</span></div><div class="stat"><b>${best}</b><span>Melhor PPM</span></div>`;
    $("#records").innerHTML = recordRowsHtml(computeGuestRecords());
    $("#error-keys").innerHTML = renderErrorBars(JSON.parse(localStorage.getItem("md_guest_keys") || "{}"));
    $("#achievements").innerHTML = "<p class='muted'>Crie uma conta para desbloquear conquistas.</p>";
    drawChart(guest.map((r) => ({ ppm: r.ppm })));
    renderHeroSummary();
    return;
  }
  lead.textContent = `Nível da conta ${p.level} · ${p.xp} XP da conta · sequência de ${p.streakDays} ${p.streakDays === 1 ? "dia" : "dias"}.`;
  stats.innerHTML = `
    <div class="stat"><b>${p.level}</b><span>Nível da conta</span></div>
    <div class="stat"><b>${p.xp}</b><span>XP da conta</span></div>
    <div class="stat"><b>${p.matches}</b><span>Partidas</span></div>
    <div class="stat"><b>${p.bestPpm}</b><span>Melhor PPM</span></div>
    <div class="stat"><b>${p.streakDays} 🔥</b><span>Dias seguidos</span></div>
    <div class="stat"><b>${p.gold} 🪙</b><span>Ouro</span></div>`;
  $("#records").innerHTML = recordRowsHtml(p.records || {});
  $("#error-keys").innerHTML = renderErrorBars(p.errorKeys);
  $("#achievements").innerHTML = p.allAchievements.map((a) =>
    `<div class="ach ${a.unlocked ? "unlocked" : "locked"}"><span class="ico">${ACH_ICONS[a.id] || "🏆"}</span><div><b>${a.name}</b><div class="small muted">${a.unlocked ? "Desbloqueada" : "Bloqueada"}</div></div></div>`).join("");
  drawChart(p.history || []);
  renderHeroSummary(p);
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
    <div class="stat"><b>${gh.gold} 🪙</b><span>Ouro</span></div>
    <div class="stat"><b>${gh.potions} 🧪</b><span>Poções</span></div>
  </div><p class="small muted">Herói de convidado, salvo neste aparelho. Crie uma conta para sincronizá-lo — e use a Loja do herói na tela inicial.</p>`;
    return;
  }
  let h = (p && p.hero) || null;
  if (!h && p && p.heroLevel !== undefined) h = { heroLevel: p.heroLevel, heroXp: p.heroXp, weaponLevel: p.weaponLevel, armorLevel: p.armorLevel, gold: p.gold, potions: p.potions };
  if (!h) h = state.hero;
  if (!h) { try { h = state.hero = await api("/api/hero"); } catch { h = null; } }
  if (!h) { el.innerHTML = "<p class='muted'>Não foi possível carregar os dados do herói agora.</p>"; return; }
  el.innerHTML = `<div class="stats">
    <div class="stat"><b>${h.heroLevel ?? 1}</b><span>Nível do herói</span></div>
    <div class="stat"><b>${h.heroXp ?? 0}/${heroLevelNeed(h.heroLevel ?? 1)}</b><span>XP do herói</span></div>
    <div class="stat"><b>${h.weaponLevel ?? 0}</b><span>Arma</span></div>
    <div class="stat"><b>${h.armorLevel ?? 0}</b><span>Armadura</span></div>
    <div class="stat"><b>${h.gold ?? 0} 🪙</b><span>Ouro</span></div>
    <div class="stat"><b>${h.potions ?? 0} 🧪</b><span>Poções</span></div>
  </div>`;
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
  const pts = history.slice(-30);
  const max = Math.max(60, ...pts.map((h) => h.ppm));
  const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent") || "#a9d6e5";
  const padL = 48, padB = 24, padT = 12, padR = 40; // folga à direita para o último rótulo não ser cortado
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
  // X-axis date labels: first / middle / last, curto (MM-DD) e alinhado para
  // dentro do gráfico — o primeiro à esquerda, o último à direita.
  const labelFor = (h, i) => (h.date ? String(h.date).slice(5, 10) : "Partida " + (i + 1));
  const idxs = pts.length === 1 ? [0] : [0, Math.floor((pts.length - 1) / 2), pts.length - 1];
  idxs.forEach((i, k) => {
    ctx.textAlign = k === 0 ? "left" : k === idxs.length - 1 ? "right" : "center";
    let x = xFor(i);
    if (k === 0) x = Math.max(x, padL);
    if (k === idxs.length - 1) x = Math.min(x, c.width - 4);
    ctx.fillText(labelFor(pts[i], i), x, c.height - 6);
  });
}

// ---------- ranking ----------
async function renderRanking() {
  const body = $("#ranking-body");
  const actions = $("#ranking-actions");
  try {
    const { ranking } = await api("/api/ranking");
    if (!ranking.length) {
      body.innerHTML = "<p class='muted'>O ranking ainda está vazio. Seja o primeiro a jogar e aparecer aqui!</p>";
      if (actions) {
        actions.innerHTML = "";
        const play = document.createElement("button");
        play.className = "btn";
        play.textContent = "Jogar agora";
        play.addEventListener("click", () => showView("home"));
        actions.appendChild(play);
        if (!state.user) {
          const create = document.createElement("button");
          create.className = "btn ghost";
          create.textContent = "Criar conta para aparecer no ranking";
          create.addEventListener("click", () => openAuth("register"));
          actions.appendChild(create);
        }
      }
      return;
    }
    if (actions) actions.innerHTML = "";
    body.innerHTML = `<table class="rank"><thead><tr><th>#</th><th>Jogador</th><th>Melhor PPM</th><th>Nível da conta</th><th>Partidas</th><th>XP da conta</th></tr></thead><tbody>` +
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
  // Um único controle de som: o seletor acima. O botão só ouve o som escolhido.
  const previewBtn = $("#btn-sound-preview");
  if (previewBtn) previewBtn.onclick = () => { playKeySound(true); };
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

async function renderShop() {
  const el = $("#shop");
  if (!el) return;
  let h = null;
  if (state.user) {
    try { h = state.hero = await api("/api/hero"); }
    catch { el.innerHTML = "<p class='muted'>Não foi possível carregar a loja agora.</p>"; return; }
  } else {
    // Convidado: loja local, com os mesmos preços (F7).
    h = Object.assign({}, loadGuestHero(), { shop: SHOP_COSTS });
    state.hero = h;
  }
  el.innerHTML = shopItemsHtml(h);
  bindShopButtons(el);
}

// ---------- inicialização ----------
(async function init() {
  applySettings();
  await refreshMe();
  renderHome();
  showView("home");
})();
