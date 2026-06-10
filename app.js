"use strict";

const QUIZ_JSON_PATHS = ["rn_quiz_livello3.json", "rn_quiz_pe_cesena.json"];
const QUIZ_FALLBACK_BASE_URL = "https://raw.githubusercontent.com/gciatto/quiz-antincendio-lv3/refs/heads/master/";
const STORAGE_KEY = "quiz_antincendio_l3_state_v1";

const dom = {
  seedInput: document.getElementById("seedInput"),
  applySeedBtn: document.getElementById("applySeedBtn"),
  exportBtn: document.getElementById("exportBtn"),
  importBtn: document.getElementById("importBtn"),
  fullResetBtn: document.getElementById("fullResetBtn"),
  stateBox: document.getElementById("stateBox"),
  statusMsg: document.getElementById("statusMsg"),
  statsBox: document.getElementById("statsBox"),
  questionsNavTop: document.getElementById("questionsNavTop"),
  questionsNavBottom: document.getElementById("questionsNavBottom"),
  jumpToBottomBtn: document.getElementById("jumpToBottomBtn"),
  jumpToTopBtn: document.getElementById("jumpToTopBtn"),
  questionsRoot: document.getElementById("questionsRoot"),
  questionTemplate: document.getElementById("questionTemplate")
};

let questions = [];
let byId = new Map();
let state = null;

function getQuestionImageDataUrl(question) {
  if (!question || !Array.isArray(question.question_images) || question.question_images.length === 0) {
    return null;
  }

  for (const img of question.question_images) {
    if (!img || typeof img !== "object") {
      continue;
    }
    if (typeof img.data_base64 !== "string" || !img.data_base64.trim()) {
      continue;
    }
    const mime = typeof img.mime_type === "string" && img.mime_type.trim() ? img.mime_type.trim() : "image/png";
    return `data:${mime};base64,${img.data_base64}`;
  }

  return null;
}

function attachQuestionImage(card, qTextEl, question) {
  const imageSrc = getQuestionImageDataUrl(question);
  if (!imageSrc) {
    return;
  }

  card.classList.add("has-question-image");
  const img = document.createElement("img");
  img.className = "question-image";
  img.src = imageSrc;
  img.alt = `Immagine associata alla domanda ${question.question_id}`;
  img.loading = "lazy";
  qTextEl.insertAdjacentElement("afterend", img);
}

function hashStringToUint32(value) {
  let h = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let t = seed >>> 0;
  return function rand() {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), t | 1);
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleWithSeed(items, seedText) {
  const arr = items.slice();
  const rand = mulberry32(hashStringToUint32(seedText));
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function defaultSeed() {
  const now = new Date();
  return `seed-${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
}

function makeInitialState() {
  return {
    seed: defaultSeed(),
    answered: {},
    history: []
  };
}

function sanitizeState(raw) {
  const next = makeInitialState();
  if (!raw || typeof raw !== "object") {
    return next;
  }
  if (typeof raw.seed === "string" && raw.seed.trim()) {
    next.seed = raw.seed.trim();
  }
  if (raw.answered && typeof raw.answered === "object") {
    for (const [qid, info] of Object.entries(raw.answered)) {
      if (!byId.has(qid)) {
        continue;
      }
      if (!info || typeof info !== "object") {
        continue;
      }
      const selected = String(info.selected || "").toUpperCase();
      const isCorrect = Boolean(info.isCorrect);
      if (selected === "A" || selected === "B" || selected === "C") {
        next.answered[qid] = { selected, isCorrect };
      }
    }
  }
  if (Array.isArray(raw.history)) {
    const seen = new Set();
    for (const qid of raw.history) {
      if (typeof qid !== "string") {
        continue;
      }
      if (!next.answered[qid]) {
        continue;
      }
      if (seen.has(qid)) {
        continue;
      }
      seen.add(qid);
      next.history.push(qid);
    }
  }
  for (const qid of Object.keys(next.answered)) {
    if (!next.history.includes(qid)) {
      next.history.push(qid);
    }
  }
  return next;
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      state = makeInitialState();
      saveState();
      return;
    }
    state = sanitizeState(JSON.parse(raw));
  } catch (_) {
    state = makeInitialState();
  }
  saveState();
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function getOrder() {
  const ids = questions.map((q) => q.question_id);
  return shuffleWithSeed(ids, state.seed);
}

function getNextUnansweredId(order) {
  for (const qid of order) {
    if (!state.answered[qid]) {
      return qid;
    }
  }
  return null;
}

function setStatus(message, isError = false) {
  dom.statusMsg.textContent = message;
  dom.statusMsg.style.color = isError ? "#b9382d" : "#5f6b7a";
}

function computeStats() {
  const answeredEntries = Object.values(state.answered);
  let ok = 0;
  let ko = 0;
  for (const item of answeredEntries) {
    if (item.isCorrect) {
      ok += 1;
    } else {
      ko += 1;
    }
  }
  const total = questions.length;
  const done = answeredEntries.length;
  const left = Math.max(total - done, 0);
  const accuracy = done ? ((ok / done) * 100).toFixed(1) : "0.0";
  return { total, done, left, ok, ko, accuracy };
}

function renderStats() {
  const s = computeStats();
  const rows = [
    ["Totali", s.total],
    ["Risposte date", s.done],
    ["Da fare", s.left],
    ["Corrette", s.ok],
    ["Errate", s.ko],
    ["Accuratezza", `${s.accuracy}%`]
  ];
  dom.statsBox.innerHTML = "";
  for (const [k, v] of rows) {
    const el = document.createElement("div");
    el.className = "stat";
    el.innerHTML = `<div class="k">${k}</div><div class="v">${v}</div>`;
    dom.statsBox.appendChild(el);
  }
}

function makeAnsweredCard(question, answerInfo) {
  const fragment = dom.questionTemplate.content.cloneNode(true);
  const card = fragment.querySelector(".question-card");
  const qidEl = fragment.querySelector(".q-id");
  const qTextEl = fragment.querySelector(".q-text");
  const answersEl = fragment.querySelector(".answers");
  const feedbackEl = fragment.querySelector(".feedback");
  const actionsEl = fragment.querySelector(".actions");

  qidEl.textContent = `Domanda ${question.question_id}`;
  qTextEl.textContent = question.question_text;
  attachQuestionImage(card, qTextEl, question);

  for (const key of ["A", "B", "C"]) {
    const isPicked = answerInfo.selected === key;
    const isCorrect = question.correct_answer === key;

    const wrap = document.createElement("label");
    wrap.className = "answer-item answer-item-disabled";
    if (isCorrect) {
      wrap.classList.add("answer-correct");
    } else if (isPicked) {
      wrap.classList.add("answer-picked-wrong");
    } else {
      wrap.classList.add("answer-other");
    }

    const input = document.createElement("input");
    input.type = "radio";
    input.name = `answered-${question.question_id}`;
    input.value = key;
    input.checked = isPicked;
    input.disabled = true;

    const text = document.createElement("span");
    text.innerHTML = `<strong>${key}.</strong> ${question.answers[key]}`;

    wrap.appendChild(input);
    wrap.appendChild(text);
    answersEl.appendChild(wrap);
  }

  if (answerInfo.isCorrect) {
    feedbackEl.textContent = "Risposta corretta.";
    feedbackEl.classList.add("ok");
  } else {
    feedbackEl.textContent = `Risposta errata. Corretta: ${question.correct_answer}.`;
    feedbackEl.classList.add("bad");
  }

  const resetBtn = document.createElement("button");
  resetBtn.type = "button";
  resetBtn.className = "reset-one";
  resetBtn.textContent = "Resetta questa domanda";
  resetBtn.addEventListener("click", () => {
    if (!confirm("Vuoi davvero riportare questa domanda tra le non risposte?")) {
      return;
    }
    delete state.answered[question.question_id];
    state.history = state.history.filter((qid) => qid !== question.question_id);
    saveState();
    renderAll();
    setStatus(`Domanda ${question.question_id} ripristinata come non risposta.`);
  });
  actionsEl.appendChild(resetBtn);

  card.dataset.questionId = question.question_id;
  return fragment;
}

function makeActiveCard(question) {
  const fragment = dom.questionTemplate.content.cloneNode(true);
  const card = fragment.querySelector(".question-card");
  const qidEl = fragment.querySelector(".q-id");
  const qTextEl = fragment.querySelector(".q-text");
  const answersEl = fragment.querySelector(".answers");
  const feedbackEl = fragment.querySelector(".feedback");

  qidEl.textContent = `Domanda ${question.question_id}`;
  qTextEl.textContent = question.question_text;
  attachQuestionImage(card, qTextEl, question);

  for (const key of ["A", "B", "C"]) {
    const id = `q-${question.question_id}-${key}`;
    const wrap = document.createElement("label");
    wrap.className = "answer-item";
    wrap.setAttribute("for", id);
    wrap.innerHTML = `
      <input type="radio" id="${id}" name="q-${question.question_id}" value="${key}">
      <span><strong>${key}.</strong> ${question.answers[key]}</span>
    `;
    answersEl.appendChild(wrap);
  }

  answersEl.addEventListener("change", (evt) => {
    const target = evt.target;
    if (!(target instanceof HTMLInputElement) || target.type !== "radio") {
      return;
    }
    const selected = target.value;
    const isCorrect = selected === question.correct_answer;
    state.answered[question.question_id] = { selected, isCorrect };
    if (!state.history.includes(question.question_id)) {
      state.history.push(question.question_id);
    }
    saveState();

    if (isCorrect) {
      feedbackEl.textContent = "Corretto.";
      feedbackEl.className = "feedback ok";
    } else {
      feedbackEl.textContent = `Errato. Risposta corretta: ${question.correct_answer}.`;
      feedbackEl.className = "feedback bad";
    }

    for (const input of answersEl.querySelectorAll("input[type='radio']")) {
      input.disabled = true;
    }

    setTimeout(() => {
      renderAll();
      const cards = dom.questionsRoot.querySelectorAll(".question-card");
      if (cards.length > 0) {
        cards[cards.length - 1].scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }, 120);
  });

  return fragment;
}

function renderDoneMessage() {
  const box = document.createElement("div");
  box.className = "done-box";
  const p = document.createElement("p");
  p.textContent = "Hai completato tutte le domande disponibili per questo seed.";
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "danger";
  btn.textContent = "Reset completo";
  btn.addEventListener("click", onFullReset);
  box.appendChild(p);
  box.appendChild(btn);
  return box;
}

function updateQuestionNavigation() {
  const itemCount = dom.questionsRoot.children.length;
  const canJump = itemCount > 1;
  dom.questionsNavTop.hidden = !canJump;
  dom.questionsNavBottom.hidden = !canJump;
}

function renderAll() {
  dom.seedInput.value = state.seed;
  renderStats();
  dom.questionsRoot.innerHTML = "";

  for (const qid of state.history) {
    const answerInfo = state.answered[qid];
    if (!answerInfo) {
      continue;
    }
    const q = byId.get(qid);
    if (!q) {
      continue;
    }
    dom.questionsRoot.appendChild(makeAnsweredCard(q, answerInfo));
  }

  const order = getOrder();
  const nextId = getNextUnansweredId(order);
  if (nextId) {
    const nextQ = byId.get(nextId);
    dom.questionsRoot.appendChild(makeActiveCard(nextQ));
  } else {
    dom.questionsRoot.appendChild(renderDoneMessage());
  }

  updateQuestionNavigation();
}

function exportState() {
  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    storageKey: STORAGE_KEY,
    state
  };
  const text = JSON.stringify(payload, null, 2);
  dom.stateBox.value = text;
  navigator.clipboard.writeText(text).then(
    () => setStatus("Stato esportato nel box e copiato negli appunti."),
    () => setStatus("Stato esportato nel box. Copia manuale necessaria.")
  );
}

function importState() {
  const text = dom.stateBox.value.trim();
  if (!text) {
    setStatus("Nessun JSON da importare.", true);
    return;
  }
  try {
    const parsed = JSON.parse(text);
    const incoming = parsed && parsed.state ? parsed.state : parsed;
    state = sanitizeState(incoming);
    saveState();
    renderAll();
    setStatus("Stato importato correttamente.");
  } catch (_err) {
    setStatus("Import fallito: JSON non valido.", true);
  }
}

function onApplySeed() {
  const seed = dom.seedInput.value.trim();
  if (!seed) {
    setStatus("Inserisci un seed valido.", true);
    return;
  }
  state.seed = seed;
  saveState();
  renderAll();
  setStatus("Seed aggiornato.");
}

function onFullReset() {
  if (!confirm("Confermi il reset completo del quiz?")) {
    return;
  }
  state = makeInitialState();
  saveState();
  renderAll();
  setStatus("Reset completo effettuato.");
}

async function loadQuizFile(path) {
  try {
    const response = await fetch(path, { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    return {
      questions: await response.json(),
      usedFallback: false,
      path
    };
  } catch (_localErr) {
    const fallbackUrl = `${QUIZ_FALLBACK_BASE_URL}${path}`;
    const response = await fetch(fallbackUrl, { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`Fetch locale e fallback falliti per ${path} (fallback HTTP ${response.status})`);
    }
    return {
      questions: await response.json(),
      usedFallback: true,
      path
    };
  }
}

async function init() {
  try {
    const results = await Promise.all(QUIZ_JSON_PATHS.map((path) => loadQuizFile(path)));
    const seenIds = new Set();
    questions = [];
    byId = new Map();

    for (const result of results) {
      if (!Array.isArray(result.questions)) {
        throw new Error(`Il file ${result.path} non contiene un array di domande.`);
      }
      for (const q of result.questions) {
        q.question_id = String(q.question_id);
        if (seenIds.has(q.question_id)) {
          throw new Error(`question_id duplicato rilevato: ${q.question_id}`);
        }
        seenIds.add(q.question_id);
        questions.push(q);
      }
    }

    for (const q of questions) {
      q.question_id = String(q.question_id);
      byId.set(q.question_id, q);
    }

    loadState();
    renderAll();

    dom.applySeedBtn.addEventListener("click", onApplySeed);
    dom.exportBtn.addEventListener("click", exportState);
    dom.importBtn.addEventListener("click", importState);
    dom.fullResetBtn.addEventListener("click", onFullReset);
    dom.jumpToBottomBtn.addEventListener("click", () => {
      dom.questionsNavBottom.scrollIntoView({ behavior: "smooth", block: "end" });
    });
    dom.jumpToTopBtn.addEventListener("click", () => {
      window.scrollTo({ top: 0, behavior: "smooth" });
    });

    const fallbackCount = results.filter((result) => result.usedFallback).length;
    if (fallbackCount > 0) {
      setStatus(`Quiz caricato da ${results.length} file (${fallbackCount} via fallback remoto). Il progresso viene salvato automaticamente in locale.`);
    } else {
      setStatus(`Quiz caricato da ${results.length} file. Il progresso viene salvato automaticamente in locale.`);
    }
  } catch (err) {
    setStatus(`Errore caricamento quiz: ${String(err)}`, true);
  }
}

init();
