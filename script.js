const STORAGE_KEY = "dmvme_state_v1";
const OFFICIAL_STORAGE_KEY = "dmvme_official_state_v1";
const AUTO_REVISIT_SECONDS = 120;

const MAIN_QUESTIONS = Array.isArray(window.DMVME_QUESTIONS) ? window.DMVME_QUESTIONS : [];
const OFFICIAL_QUESTIONS = Array.isArray(window.DMVME_OFFICIAL_QUESTIONS) ? window.DMVME_OFFICIAL_QUESTIONS : [];
const QUESTION_LIMIT = MAIN_QUESTIONS.length;
const OFFICIAL_LIMIT = OFFICIAL_QUESTIONS.length;

const defaultState = {
  studyIndex: 0,
  studyAnswered: {},
  bookmarks: [],
  revisitMap: {},
  attemptLog: {},
  testSession: null,
  totals: {
    completedStudy: 0
  }
};

const defaultOfficialState = {
  currentIndex: 0,
  saved: [],
  revealed: {},
  search: "",
  savedOnly: false
};

let questionTimer = null;
let questionStartedAt = null;
let currentTimerKey = null;
let autoFlagTriggered = false;
let timerSlowHandler = null;

function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function shorten(text, limit = 80) {
  if (String(text).length <= limit) return text;
  return `${String(text).slice(0, limit - 1).trim()}…`;
}

function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function shuffle(array) {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function formatSeconds(totalSeconds) {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60).toString().padStart(2, "0");
  const secs = (safe % 60).toString().padStart(2, "0");
  return `${mins}:${secs}`;
}

function formatReason(reason) {
  const map = {
    bookmarked: "Bookmarked",
    slow: "Took too long",
    incorrect: "Missed in test mode",
    manual: "Marked for more practice"
  };
  return map[reason] || reason;
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return clone(defaultState);
    return {
      ...clone(defaultState),
      ...JSON.parse(raw)
    };
  } catch (error) {
    return clone(defaultState);
  }
}

function saveState(state) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function loadOfficialState() {
  try {
    const raw = localStorage.getItem(OFFICIAL_STORAGE_KEY);
    if (!raw) return clone(defaultOfficialState);
    return {
      ...clone(defaultOfficialState),
      ...JSON.parse(raw)
    };
  } catch (error) {
    return clone(defaultOfficialState);
  }
}

function saveOfficialState(state) {
  localStorage.setItem(OFFICIAL_STORAGE_KEY, JSON.stringify(state));
}

function getQuestionById(id) {
  return MAIN_QUESTIONS.find((question) => question.id === Number(id));
}

function getOfficialQuestionById(id) {
  return OFFICIAL_QUESTIONS.find((question) => question.id === Number(id));
}

function showToast(title, message) {
  let stack = document.querySelector(".toast-stack");
  if (!stack) {
    stack = document.createElement("div");
    stack.className = "toast-stack";
    document.body.appendChild(stack);
  }
  const toast = document.createElement("div");
  toast.className = "toast";
  toast.innerHTML = `<strong>${escapeHtml(title)}</strong><p>${escapeHtml(message)}</p>`;
  stack.appendChild(toast);
  setTimeout(() => toast.remove(), 3200);
}

function resetQuestionTimer(clearIdentity = true) {
  clearInterval(questionTimer);
  questionTimer = null;
  if (clearIdentity) {
    questionStartedAt = null;
    currentTimerKey = null;
    autoFlagTriggered = false;
    timerSlowHandler = null;
  }
}

function startQuestionTimer(timerKey, timeEl, onSlow) {
  if (currentTimerKey !== timerKey || !questionStartedAt) {
    resetQuestionTimer(true);
    currentTimerKey = timerKey;
    questionStartedAt = Date.now();
    autoFlagTriggered = false;
  }

  timerSlowHandler = onSlow || timerSlowHandler;

  const paint = () => {
    const elapsed = Math.floor((Date.now() - questionStartedAt) / 1000);
    if (timeEl) timeEl.textContent = formatSeconds(elapsed);
    if (elapsed >= AUTO_REVISIT_SECONDS && !autoFlagTriggered && typeof timerSlowHandler === "function") {
      autoFlagTriggered = true;
      timerSlowHandler(elapsed);
    }
  };

  paint();

  if (!questionTimer) {
    questionTimer = setInterval(paint, 250);
  }
}

function updateFooterNav() {
  const page = document.body.dataset.page;
  const activePage = page === "official" ? "resources" : page;
  document.querySelectorAll("[data-nav]").forEach((link) => {
    link.classList.toggle("active", link.dataset.nav === activePage);
  });
}

function updateHeaderChip() {
  const chip = document.querySelector("[data-header-chip]");
  if (!chip) return;

  if (document.body.dataset.page === "official") {
    const officialState = loadOfficialState();
    chip.textContent = `${OFFICIAL_LIMIT} official cards · ${officialState.saved.length} saved`;
    return;
  }

  const state = loadState();
  const revisitCount = Object.keys(state.revisitMap).length;
  chip.textContent = `${QUESTION_LIMIT} questions loaded · ${revisitCount} to revisit`;
}

function getStats() {
  const state = loadState();
  return {
    practiced: Object.keys(state.studyAnswered).length,
    revisit: Object.keys(state.revisitMap).length,
    bookmarked: state.bookmarks.length
  };
}

function initHomePage() {
  const stats = getStats();
  const practicedEl = document.querySelector("[data-stat='practiced']");
  const revisitEl = document.querySelector("[data-stat='revisit']");
  const bookmarkedEl = document.querySelector("[data-stat='bookmarked']");

  if (practicedEl) practicedEl.textContent = `${stats.practiced}/${QUESTION_LIMIT}`;
  if (revisitEl) revisitEl.textContent = String(stats.revisit);
  if (bookmarkedEl) bookmarkedEl.textContent = String(stats.bookmarked);

  const recentList = document.querySelector("[data-recent-focus]");
  if (recentList) {
    const state = loadState();
    const focusIds = Object.keys(state.revisitMap).slice(0, 3);
    if (!focusIds.length) {
      recentList.innerHTML = `<div class="pill">No flagged questions yet — clean board.</div>`;
    } else {
      recentList.innerHTML = focusIds.map((id) => {
        const question = getQuestionById(id);
        if (!question) return "";
        return `<div class="pill">Q${question.id}: ${escapeHtml(shorten(question.question, 60))}</div>`;
      }).join("");
    }
  }
}

function markRevisit(questionId, reason = "manual") {
  const state = loadState();
  if (!state.revisitMap[questionId]) state.revisitMap[questionId] = [];
  if (!state.revisitMap[questionId].includes(reason)) {
    state.revisitMap[questionId].push(reason);
    saveState(state);
  }
}

function toggleBookmark(questionId) {
  const state = loadState();
  const idx = state.bookmarks.indexOf(questionId);
  if (idx >= 0) {
    state.bookmarks.splice(idx, 1);
  } else {
    state.bookmarks.push(questionId);
    if (!state.revisitMap[questionId]) state.revisitMap[questionId] = [];
    if (!state.revisitMap[questionId].includes("bookmarked")) state.revisitMap[questionId].push("bookmarked");
  }
  saveState(state);
  return state.bookmarks.includes(questionId);
}

function isBookmarked(questionId) {
  return loadState().bookmarks.includes(questionId);
}

function initStudyPage() {
  if (!document.querySelector("[data-study-root]")) return;
  renderStudyPage();
}

function renderStudyPage() {
  const root = document.querySelector("[data-study-root]");
  if (!root || !QUESTION_LIMIT) return;

  const state = loadState();
  const question = MAIN_QUESTIONS[state.studyIndex] || MAIN_QUESTIONS[0];
  const record = state.studyAnswered[question.id] || null;
  const timeLabelId = `study-timer-${question.id}`;

  root.innerHTML = `
    <div class="question-meta">
      <div class="stack">
        <div class="badge">Study Mode</div>
        <div class="badge">${escapeHtml(question.category)}</div>
        <div class="badge">Question ${question.id} of ${QUESTION_LIMIT}</div>
      </div>
      <div class="badge">Time on this card: <span id="${timeLabelId}">00:00</span></div>
    </div>
    <div class="progress-bar"><span style="width:${((state.studyIndex + 1) / QUESTION_LIMIT) * 100}%"></span></div>
    <section class="card question-card">
      <div class="question-card-inner">
        <div class="question-header">
          <div class="stack" style="gap:10px;">
            <div class="badge">${isBookmarked(question.id) ? "★ Bookmarked" : "☆ Not bookmarked"}</div>
            <div class="badge">${(state.revisitMap[question.id] || []).map(formatReason).join(" · ") || "No revisit tags yet"}</div>
          </div>
        </div>
        <div class="question-scroll">
          <p class="question-text">${escapeHtml(question.question)}</p>
        </div>
        <div class="answers" data-answers></div>
        <div data-study-feedback></div>
        <div class="control-row">
          <button class="btn btn-secondary" data-action="prev">← Previous</button>
          <button class="btn btn-primary" data-action="next">Next →</button>
          <button class="btn btn-secondary" data-action="bookmark">${isBookmarked(question.id) ? "Remove bookmark" : "Bookmark question"}</button>
          <button class="btn btn-mint" data-action="mark-revisit">Mark for revisit</button>
        </div>
      </div>
    </section>
  `;

  const answersWrap = root.querySelector("[data-answers]");
  const feedbackWrap = root.querySelector("[data-study-feedback]");

  question.choices.forEach((choice) => {
    const btn = document.createElement("button");
    btn.className = "answer-btn";
    btn.innerHTML = `
      <div class="answer-letter">${escapeHtml(choice.id.toUpperCase())}</div>
      <div class="answer-copy">${escapeHtml(choice.text)}</div>
    `;

    if (record) {
      btn.classList.add("locked");
      if (choice.id === question.answer) btn.classList.add("correct");
      if (choice.id === record.selected && record.selected !== question.answer) btn.classList.add("incorrect");
      if (choice.id === record.selected) btn.classList.add("selected");
      btn.disabled = true;
    } else {
      btn.addEventListener("click", () => handleStudyAnswer(question, choice.id));
    }

    answersWrap.appendChild(btn);
  });

  if (record) {
    const correctChoice = question.choices.find((choice) => choice.id === question.answer);
    feedbackWrap.innerHTML = `
      <div class="info-panel ${record.correct ? "success" : "warning"}">
        <h4>${record.correct ? "Nice — that one’s locked in." : "Close — this one needs another lap."}</h4>
        <p><strong>Correct answer:</strong> ${escapeHtml(correctChoice.id.toUpperCase())}. ${escapeHtml(correctChoice.text)}</p>
        <p>This card is stored locally, so she can leave and come right back without losing progress.</p>
      </div>
    `;
    resetQuestionTimer(true);
    const timerEl = document.getElementById(timeLabelId);
    if (timerEl) timerEl.textContent = formatSeconds(record.elapsedSeconds || 0);
  } else {
    const timerEl = document.getElementById(timeLabelId);
    startQuestionTimer(`study-${question.id}`, timerEl, () => {
      markRevisit(question.id, "slow");
      updateHeaderChip();
      showToast("Flagged for later", `Question ${question.id} got auto-saved to Revisit after 2 minutes.`);
    });
  }

  root.querySelector("[data-action='prev']").onclick = () => {
    const nextState = loadState();
    nextState.studyIndex = (nextState.studyIndex - 1 + QUESTION_LIMIT) % QUESTION_LIMIT;
    saveState(nextState);
    resetQuestionTimer(true);
    renderStudyPage();
  };

  root.querySelector("[data-action='next']").onclick = () => {
    const nextState = loadState();
    nextState.studyIndex = (nextState.studyIndex + 1) % QUESTION_LIMIT;
    saveState(nextState);
    resetQuestionTimer(true);
    renderStudyPage();
  };

  root.querySelector("[data-action='bookmark']").onclick = () => {
    const active = toggleBookmark(question.id);
    updateHeaderChip();
    showToast(active ? "Bookmarked" : "Bookmark removed", `Question ${question.id} ${active ? "was saved" : "was removed"} from quick access.`);
    renderStudyPage();
  };

  root.querySelector("[data-action='mark-revisit']").onclick = () => {
    markRevisit(question.id, "manual");
    updateHeaderChip();
    showToast("Saved for later", `Question ${question.id} is waiting in Revisit Mode.`);
    renderStudyPage();
  };
}

function handleStudyAnswer(question, selected) {
  const state = loadState();
  const elapsedSeconds = questionStartedAt ? Math.floor((Date.now() - questionStartedAt) / 1000) : 0;
  const correct = selected === question.answer;

  state.studyAnswered[question.id] = {
    selected,
    correct,
    elapsedSeconds
  };

  if (!correct) {
    if (!state.revisitMap[question.id]) state.revisitMap[question.id] = [];
    if (!state.revisitMap[question.id].includes("incorrect")) state.revisitMap[question.id].push("incorrect");
  }

  if (elapsedSeconds >= AUTO_REVISIT_SECONDS) {
    if (!state.revisitMap[question.id]) state.revisitMap[question.id] = [];
    if (!state.revisitMap[question.id].includes("slow")) state.revisitMap[question.id].push("slow");
  }

  state.totals.completedStudy = Object.keys(state.studyAnswered).length;
  saveState(state);
  updateHeaderChip();
  resetQuestionTimer(true);
  renderStudyPage();
}

function createTestSession(length, shuffleMode) {
  const state = loadState();
  const history = Array.isArray(state.testSession?.history) ? [...state.testSession.history] : [];
  const ids = (shuffleMode ? shuffle(MAIN_QUESTIONS) : [...MAIN_QUESTIONS])
    .slice(0, Math.min(length, QUESTION_LIMIT))
    .map((question) => question.id);

  return {
    questionIds: ids,
    currentIndex: 0,
    answers: {},
    finished: false,
    score: null,
    detail: [],
    history
  };
}

function initTestPage() {
  const root = document.querySelector("[data-test-root]");
  if (!root) return;

  const state = loadState();
  if (!state.testSession) {
    root.innerHTML = `
      <div class="grid test-setup">
        <section class="card form-card">
          <div class="badge">Build a practice run</div>
          <h3 style="margin:0;">Set up the pressure level</h3>
          <p class="muted">Pick how many questions she wants, choose shuffled or fixed order, then run it with no instant answer reveal, plus an automatic revisit flag if a question sits for more than ${AUTO_REVISIT_SECONDS / 60} minutes.</p>
          <label class="form-label">
            Number of questions
            <select class="select-input" data-test-length>
              <option value="10">10 quick warm-up</option>
              <option value="20">20 medium session</option>
              <option value="36" selected>36 full simulation</option>
              <option value="50">50 marathon run</option>
            </select>
          </label>
          <label class="form-label">
            Order
            <select class="select-input" data-test-order>
              <option value="shuffle" selected>Shuffle everything</option>
              <option value="fixed">Keep PDF order</option>
            </select>
          </label>
          <div class="mini-grid">
            <button class="btn btn-primary full" data-start-test>Start test</button>
            <button class="btn btn-secondary full" data-clear-history>Clear test history</button>
          </div>
        </section>
        <section class="card result-card">
          <h4>Built for real studying, not fake pressure</h4>
          <p>Wrong answers, bookmarked cards, and slow cards all feed into Revisit Mode automatically so the weak spots stay visible.</p>
          <div class="tag-row">
            <div class="tag">Auto-save progress</div>
            <div class="tag">Local only</div>
            <div class="tag">Mobile first</div>
          </div>
        </section>
      </div>
    `;

    root.querySelector("[data-start-test]").onclick = () => {
      const length = Number(root.querySelector("[data-test-length]").value);
      const shuffleMode = root.querySelector("[data-test-order]").value === "shuffle";
      const nextState = loadState();
      nextState.testSession = createTestSession(length, shuffleMode);
      saveState(nextState);
      resetQuestionTimer(true);
      renderActiveTest();
    };

    root.querySelector("[data-clear-history]").onclick = () => {
      const nextState = loadState();
      nextState.testSession = null;
      saveState(nextState);
      showToast("History cleared", "Fresh slate unlocked.");
      initTestPage();
    };
    return;
  }

  renderActiveTest();
}

function renderActiveTest() {
  const root = document.querySelector("[data-test-root]");
  const state = loadState();
  const session = state.testSession;
  if (!root || !session) return;

  if (session.finished) {
    renderTestResults();
    return;
  }

  const currentId = session.questionIds[session.currentIndex];
  const question = getQuestionById(currentId);
  if (!question) return;
  const selected = session.answers[currentId] || null;
  const answeredCount = Object.keys(session.answers).length;
  const timeLabelId = `test-timer-${question.id}`;

  root.innerHTML = `
    <div class="question-meta">
      <div class="stack">
        <div class="badge">Test Mode</div>
        <div class="badge">${answeredCount}/${session.questionIds.length} answered</div>
        <div class="badge">${escapeHtml(question.category)}</div>
      </div>
      <div class="badge">Live timer: <span id="${timeLabelId}">00:00</span></div>
    </div>
    <div class="progress-bar"><span style="width:${(answeredCount / session.questionIds.length) * 100}%"></span></div>
    <section class="card question-card">
      <div class="question-card-inner">
        <div class="question-header">
          <div class="badge">Question ${session.currentIndex + 1} of ${session.questionIds.length}</div>
          <div class="badge">${(state.revisitMap[question.id] || []).map(formatReason).join(" · ") || "No revisit tags yet"}</div>
        </div>
        <div class="question-scroll">
          <p class="question-text">${escapeHtml(question.question)}</p>
        </div>
        <div class="answers" data-test-answers></div>
        <div class="control-row">
          <button class="btn btn-secondary" data-test-nav="prev">← Previous</button>
          <button class="btn btn-secondary" data-test-action="flag">Mark for revisit</button>
          <button class="btn btn-primary" data-test-nav="next">${session.currentIndex === session.questionIds.length - 1 ? "Review results" : "Next →"}</button>
          <button class="btn btn-ghost" data-test-action="quit">Quit test</button>
        </div>
      </div>
    </section>
  `;

  const answersWrap = root.querySelector("[data-test-answers]");
  question.choices.forEach((choice) => {
    const btn = document.createElement("button");
    btn.className = "answer-btn";
    if (selected === choice.id) btn.classList.add("selected");
    btn.innerHTML = `
      <div class="answer-letter">${escapeHtml(choice.id.toUpperCase())}</div>
      <div class="answer-copy">${escapeHtml(choice.text)}</div>
    `;
    btn.onclick = () => {
      const liveState = loadState();
      liveState.testSession.answers[currentId] = choice.id;
      saveState(liveState);
      renderActiveTest();
    };
    answersWrap.appendChild(btn);
  });

  root.querySelector("[data-test-action='flag']").onclick = () => {
    markRevisit(question.id, "manual");
    updateHeaderChip();
    showToast("Queued for practice", `Question ${question.id} is now in Revisit Mode.`);
    renderActiveTest();
  };

  root.querySelector("[data-test-action='quit']").onclick = () => {
    const liveState = loadState();
    liveState.testSession = null;
    saveState(liveState);
    resetQuestionTimer(true);
    showToast("Test closed", "Progress was not graded.");
    initTestPage();
  };

  root.querySelector("[data-test-nav='prev']").onclick = () => {
    const liveState = loadState();
    liveState.testSession.currentIndex = Math.max(0, liveState.testSession.currentIndex - 1);
    saveState(liveState);
    resetQuestionTimer(true);
    renderActiveTest();
  };

  root.querySelector("[data-test-nav='next']").onclick = () => {
    const liveState = loadState();
    const liveSession = liveState.testSession;
    if (liveSession.currentIndex === liveSession.questionIds.length - 1) {
      finalizeTestSession();
    } else {
      liveSession.currentIndex += 1;
      saveState(liveState);
      resetQuestionTimer(true);
      renderActiveTest();
    }
  };

  const timerEl = document.getElementById(timeLabelId);
  startQuestionTimer(`test-${question.id}`, timerEl, () => {
    markRevisit(question.id, "slow");
    updateHeaderChip();
    showToast("Flagged for later", `Question ${question.id} sat too long and got added to Revisit.`);
  });
}

function finalizeTestSession() {
  const state = loadState();
  const session = state.testSession;
  if (!session) return;

  let correct = 0;
  const detail = session.questionIds.map((id) => {
    const question = getQuestionById(id);
    const selected = session.answers[id] || null;
    const ok = selected === question.answer;
    if (ok) correct += 1;
    if (!ok) {
      if (!state.revisitMap[id]) state.revisitMap[id] = [];
      if (!state.revisitMap[id].includes("incorrect")) state.revisitMap[id].push("incorrect");
    }
    return { id, selected, answer: question.answer, correct: ok };
  });

  const score = Math.round((correct / session.questionIds.length) * 100);
  session.finished = true;
  session.completedAt = Date.now();
  session.score = score;
  session.detail = detail;
  session.history = Array.isArray(session.history) ? session.history : [];
  session.history.unshift({ score, count: session.questionIds.length, completedAt: session.completedAt });
  session.history = session.history.slice(0, 8);

  state.testSession = session;
  saveState(state);
  resetQuestionTimer(true);
  updateHeaderChip();
  renderTestResults();
}

function renderTestResults() {
  const root = document.querySelector("[data-test-root]");
  const state = loadState();
  const session = state.testSession;
  if (!root || !session || !session.finished) return;

  const correctCount = session.detail.filter((item) => item.correct).length;
  const missed = session.detail.filter((item) => !item.correct);

  root.innerHTML = `
    <section class="card result-card">
      <div class="badge">Results locked in</div>
      <h3 style="margin:0;">Score: ${session.score}%</h3>
      <p class="muted">${correctCount} correct out of ${session.questionIds.length}. Every missed question already got pushed into Revisit Mode.</p>
      <div class="mini-grid">
        <div class="info-panel success">
          <h4>Correct</h4>
          <p>${correctCount}</p>
        </div>
        <div class="info-panel warning">
          <h4>Needs work</h4>
          <p>${missed.length}</p>
        </div>
      </div>
      <div class="inline-actions">
        <button class="btn btn-primary" data-test-restart>Run another test</button>
        <a class="btn btn-secondary" href="revisit.html">Open Revisit Mode</a>
      </div>
    </section>
    <div class="section-title">
      <div>
        <h3>Missed or unanswered questions</h3>
        <p>These are the ones to grind on before the next run.</p>
      </div>
    </div>
    <div class="results-grid" data-results-grid></div>
  `;

  const grid = root.querySelector("[data-results-grid]");
  if (!missed.length) {
    grid.innerHTML = `<div class="card empty-state">No misses this round. That’s clean.</div>`;
  } else {
    missed.forEach((item) => {
      const question = getQuestionById(item.id);
      const correctChoice = question.choices.find((choice) => choice.id === question.answer);
      const selectedChoice = question.choices.find((choice) => choice.id === item.selected);
      const card = document.createElement("section");
      card.className = "card result-card";
      card.innerHTML = `
        <div class="badge">Q${question.id}</div>
        <h4>${escapeHtml(shorten(question.question, 90))}</h4>
        <p><strong>Your answer:</strong> ${selectedChoice ? `${escapeHtml(selectedChoice.id.toUpperCase())}. ${escapeHtml(selectedChoice.text)}` : "No answer selected"}</p>
        <p><strong>Correct answer:</strong> ${escapeHtml(correctChoice.id.toUpperCase())}. ${escapeHtml(correctChoice.text)}</p>
      `;
      grid.appendChild(card);
    });
  }

  root.querySelector("[data-test-restart]").onclick = () => {
    const nextState = loadState();
    nextState.testSession = null;
    saveState(nextState);
    initTestPage();
  };
}

function initRevisitPage() {
  const root = document.querySelector("[data-revisit-root]");
  if (!root) return;

  const state = loadState();
  const entries = Object.entries(state.revisitMap)
    .map(([id, reasons]) => ({ id: Number(id), reasons, question: getQuestionById(id) }))
    .filter((entry) => entry.question);

  root.innerHTML = `
    <div class="toggle-row" data-filter-row>
      <button class="filter-chip active" data-filter="all">All flagged</button>
      <button class="filter-chip" data-filter="bookmarked">Bookmarked</button>
      <button class="filter-chip" data-filter="slow">Slow cards</button>
      <button class="filter-chip" data-filter="incorrect">Missed answers</button>
      <button class="filter-chip" data-filter="manual">Manual saves</button>
    </div>
    <div class="revisit-list" data-revisit-list></div>
  `;

  const list = root.querySelector("[data-revisit-list]");

  function renderList(filter) {
    const filtered = filter === "all" ? entries : entries.filter((entry) => entry.reasons.includes(filter));
    if (!filtered.length) {
      list.innerHTML = `
        <section class="card empty-state">
          Nothing in that bucket yet. Once she bookmarks, misses, or sits on a card too long, it’ll show up here.
        </section>
      `;
      return;
    }

    list.innerHTML = "";
    filtered.sort((a, b) => a.id - b.id).forEach((entry) => {
      const question = entry.question;
      const card = document.createElement("section");
      card.className = "card revisit-item";
      card.innerHTML = `
        <div class="badge">Question ${question.id}</div>
        <h4>${escapeHtml(question.question)}</h4>
        <div class="tag-row">${entry.reasons.map((reason) => `<span class="tag">${escapeHtml(formatReason(reason))}</span>`).join("")}</div>
        <div class="link-list">
          ${question.choices.map((choice) => `
            <div class="link-tile ${choice.id === question.answer ? "correct-choice" : ""}">
              <div class="link-copy">
                <strong>${escapeHtml(choice.id.toUpperCase())}.</strong>
                <small>${escapeHtml(choice.text)}</small>
              </div>
              ${choice.id === question.answer ? `<span class="badge">Correct</span>` : ""}
            </div>
          `).join("")}
        </div>
        <div class="inline-actions">
          <button class="btn btn-secondary" data-open-study="${question.id}">Open in Study Mode</button>
          <button class="btn btn-danger" data-clear-item="${question.id}">Clear from revisit</button>
        </div>
      `;
      list.appendChild(card);
    });

    list.querySelectorAll("[data-open-study]").forEach((btn) => {
      btn.onclick = () => {
        const id = Number(btn.dataset.openStudy);
        const liveState = loadState();
        liveState.studyIndex = Math.max(0, MAIN_QUESTIONS.findIndex((item) => item.id === id));
        saveState(liveState);
        window.location.href = "study.html";
      };
    });

    list.querySelectorAll("[data-clear-item]").forEach((btn) => {
      btn.onclick = () => {
        const id = btn.dataset.clearItem;
        const liveState = loadState();
        delete liveState.revisitMap[id];
        saveState(liveState);
        updateHeaderChip();
        initRevisitPage();
      };
    });
  }

  renderList("all");

  root.querySelectorAll("[data-filter]").forEach((chip) => {
    chip.onclick = () => {
      root.querySelectorAll("[data-filter]").forEach((item) => item.classList.remove("active"));
      chip.classList.add("active");
      renderList(chip.dataset.filter);
    };
  });
}

function toggleOfficialSaved(questionId) {
  const state = loadOfficialState();
  const idx = state.saved.indexOf(questionId);
  if (idx >= 0) {
    state.saved.splice(idx, 1);
  } else {
    state.saved.push(questionId);
  }
  saveOfficialState(state);
  return state.saved.includes(questionId);
}

function isOfficialSaved(questionId) {
  return loadOfficialState().saved.includes(questionId);
}

function initOfficialPage() {
  if (!document.querySelector("[data-official-root]")) return;
  renderOfficialPage();
}

function renderOfficialPage() {
  const root = document.querySelector("[data-official-root]");
  if (!root || !OFFICIAL_LIMIT) return;

  const state = loadOfficialState();
  const currentQuestion = OFFICIAL_QUESTIONS[state.currentIndex] || OFFICIAL_QUESTIONS[0];
  const isSaved = state.saved.includes(currentQuestion.id);
  const isRevealed = Boolean(state.revealed[currentQuestion.id]);
  const timerId = `official-timer-${currentQuestion.id}`;

  const visibleItems = OFFICIAL_QUESTIONS.filter((item) => {
    const matchesSearch = !state.search || `${item.question} ${item.answer} ${item.category}`.toLowerCase().includes(state.search.toLowerCase());
    const matchesSaved = !state.savedOnly || state.saved.includes(item.id);
    return matchesSearch && matchesSaved;
  });

  root.innerHTML = `
    <section class="card official-study-card">
      <div class="question-meta">
        <div class="stack">
          <div class="badge">Official DMV question deck</div>
          <div class="badge">${escapeHtml(currentQuestion.category)}</div>
          <div class="badge">Card ${currentQuestion.id} of ${OFFICIAL_LIMIT}</div>
        </div>
        <div class="badge">Time on this card: <span id="${timerId}">00:00</span></div>
      </div>
      <div class="progress-bar"><span style="width:${(currentQuestion.id / OFFICIAL_LIMIT) * 100}%"></span></div>
      <div class="question-scroll">
        <p class="question-text">${escapeHtml(currentQuestion.question)}</p>
      </div>
      <div class="flash-answer ${isRevealed ? "" : "flash-placeholder"}">
        ${isRevealed
          ? `<h4>Answer</h4><p>${escapeHtml(currentQuestion.answer)}</p>`
          : `<h4>Tap reveal when she’s ready</h4><p>Keep it hidden first so she can think through it, then flip the answer open.</p>`}
      </div>
      <div class="control-row">
        <button class="btn btn-secondary" data-official-action="prev">← Previous</button>
        <button class="btn btn-primary" data-official-action="reveal">${isRevealed ? "Hide answer" : "Reveal answer"}</button>
        <button class="btn btn-secondary" data-official-action="next">Next →</button>
        <button class="btn btn-mint" data-official-action="save">${isSaved ? "Remove from saved" : "Save for later"}</button>
      </div>
      <div class="toolbar-row">
        <div class="count-chip">${state.saved.length} saved for extra practice</div>
        <div class="inline-actions">
          <button class="btn btn-secondary" data-official-action="random">Random card</button>
          <a class="btn btn-ghost" href="https://www.dmv.ca.gov/portal/driver-education-and-safety/educational-materials/sample-driver-license-dl-knowledge-tests/" target="_blank" rel="noopener">Open DMV sample tests</a>
        </div>
      </div>
    </section>

    <section class="card official-list-card">
      <div class="section-title" style="margin:0;">
        <div>
          <h3>Organized question list</h3>
          <p>Search it, skim it, or jump straight into a specific card.</p>
        </div>
        <div class="count-chip">${visibleItems.length} showing</div>
      </div>
      <div class="toolbar-row">
        <input class="input-search" data-official-search type="search" placeholder="Search by rule, topic, or keyword…" value="${escapeHtml(state.search)}" />
        <button class="btn ${state.savedOnly ? "btn-primary" : "btn-secondary"}" data-official-action="toggle-saved-only">${state.savedOnly ? "Showing saved only" : "Show saved only"}</button>
      </div>
      <div class="notice-bar">This deck is perfect for clean repetition: read the question, think it through, reveal the answer, then save the ones she keeps getting sticky on.</div>
      <div class="official-list" data-official-list>
        ${visibleItems.length ? visibleItems.map((item) => `
          <section class="card official-item">
            <div class="stack">
              <div class="badge">Question ${item.id}</div>
              <div class="badge">${escapeHtml(item.category)}</div>
              ${state.saved.includes(item.id) ? `<div class="badge">Saved</div>` : ""}
            </div>
            <h4>${escapeHtml(item.question)}</h4>
            <p class="answer-line"><strong>Answer:</strong> ${escapeHtml(item.answer)}</p>
            <div class="inline-actions">
              <button class="btn btn-secondary" data-open-official="${item.id}">Open this card</button>
              <button class="btn ${state.saved.includes(item.id) ? "btn-danger" : "btn-mint"}" data-toggle-official="${item.id}">${state.saved.includes(item.id) ? "Remove saved" : "Save this one"}</button>
            </div>
          </section>
        `).join("") : `<section class="card empty-state">No questions match that search yet.</section>`}
      </div>
    </section>
  `;

  const timerEl = document.getElementById(timerId);
  startQuestionTimer(`official-${currentQuestion.id}`, timerEl, () => {
    if (!isOfficialSaved(currentQuestion.id)) {
      toggleOfficialSaved(currentQuestion.id);
      updateHeaderChip();
      showToast("Saved automatically", `Official question ${currentQuestion.id} was saved after sitting for 2 minutes.`);
      renderOfficialPage();
    }
  });

  root.querySelector("[data-official-action='prev']").onclick = () => {
    const nextState = loadOfficialState();
    nextState.currentIndex = (nextState.currentIndex - 1 + OFFICIAL_LIMIT) % OFFICIAL_LIMIT;
    saveOfficialState(nextState);
    resetQuestionTimer(true);
    renderOfficialPage();
  };

  root.querySelector("[data-official-action='next']").onclick = () => {
    const nextState = loadOfficialState();
    nextState.currentIndex = (nextState.currentIndex + 1) % OFFICIAL_LIMIT;
    saveOfficialState(nextState);
    resetQuestionTimer(true);
    renderOfficialPage();
  };

  root.querySelector("[data-official-action='reveal']").onclick = () => {
    const nextState = loadOfficialState();
    nextState.revealed[currentQuestion.id] = !nextState.revealed[currentQuestion.id];
    saveOfficialState(nextState);
    renderOfficialPage();
  };

  root.querySelector("[data-official-action='save']").onclick = () => {
    const active = toggleOfficialSaved(currentQuestion.id);
    updateHeaderChip();
    showToast(active ? "Saved for later" : "Removed from saved", `Official question ${currentQuestion.id} ${active ? "joined" : "left"} the extra-practice pile.`);
    renderOfficialPage();
  };

  root.querySelector("[data-official-action='random']").onclick = () => {
    const nextState = loadOfficialState();
    nextState.currentIndex = Math.floor(Math.random() * OFFICIAL_LIMIT);
    saveOfficialState(nextState);
    resetQuestionTimer(true);
    renderOfficialPage();
  };

  root.querySelector("[data-official-action='toggle-saved-only']").onclick = () => {
    const nextState = loadOfficialState();
    nextState.savedOnly = !nextState.savedOnly;
    saveOfficialState(nextState);
    renderOfficialPage();
  };

  const searchInput = root.querySelector("[data-official-search]");
  searchInput.addEventListener("input", () => {
    const nextState = loadOfficialState();
    nextState.search = searchInput.value.trim();
    saveOfficialState(nextState);
    renderOfficialPage();
  });

  root.querySelectorAll("[data-open-official]").forEach((btn) => {
    btn.onclick = () => {
      const id = Number(btn.dataset.openOfficial);
      const nextState = loadOfficialState();
      nextState.currentIndex = Math.max(0, OFFICIAL_QUESTIONS.findIndex((item) => item.id === id));
      saveOfficialState(nextState);
      resetQuestionTimer(true);
      renderOfficialPage();
      window.scrollTo({ top: 0, behavior: "smooth" });
    };
  });

  root.querySelectorAll("[data-toggle-official]").forEach((btn) => {
    btn.onclick = () => {
      const id = Number(btn.dataset.toggleOfficial);
      const active = toggleOfficialSaved(id);
      updateHeaderChip();
      showToast(active ? "Saved" : "Removed", `Official question ${id} ${active ? "was saved" : "was removed"}.`);
      renderOfficialPage();
    };
  });
}

function initResourcesPage() {
  const handbookPreview = document.querySelector("[data-pdf-preview]");
  if (handbookPreview) handbookPreview.src = "assets/sample-dmv-questions.pdf";
}

function wireResetButtons() {
  document.querySelectorAll("[data-reset-progress]").forEach((btn) => {
    btn.onclick = () => {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(OFFICIAL_STORAGE_KEY);
      showToast("Progress reset", "Everything is wiped and reloaded.");
      setTimeout(() => window.location.reload(), 250);
    };
  });
}

document.addEventListener("DOMContentLoaded", () => {
  updateFooterNav();
  updateHeaderChip();
  wireResetButtons();

  const page = document.body.dataset.page;
  if (page === "home") initHomePage();
  if (page === "study") initStudyPage();
  if (page === "test") initTestPage();
  if (page === "revisit") initRevisitPage();
  if (page === "resources") initResourcesPage();
  if (page === "official") initOfficialPage();
});

window.addEventListener("beforeunload", () => resetQuestionTimer(true));
