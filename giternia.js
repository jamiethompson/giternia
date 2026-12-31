import { createReusableToken, isReusableToken, openReusableToken } from "./browser-token.js?v=2";

const initialColor = "#C4D298";
const palette = [initialColor, "#D59B79", "#9CA9D4", "#DEC078", "#91BFAF", "#C393AC", "#ABABC0"];
const storageKey = "giternia.preview.color";
const defaultRepository = "jamiethompson/giternia";
const defaultBranch = "world";
const element = (id) => document.getElementById(id);
const square = element("square");
const settings = element("settings");
const repositoryInput = element("repository");
const branchInput = element("branch");
const tokenInput = element("token");
const connectButton = element("connect");
const reusableToken = element("reusable-token");
const connectionFeedback = element("connection-feedback");
const refreshButton = element("refresh");
const status = element("status");
const mode = element("mode");

let localColor = initialColor;
try {
  localColor = normalizeColor(localStorage.getItem(storageKey)) ?? initialColor;
} catch {
  status.textContent = "This tab only. Browser storage is unavailable.";
}

let connection = null;
let pollTimer;
let activeSubmission;

function normalizeColor(value) {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value.toUpperCase() : null;
}

function nextColor(color) {
  return palette[(palette.indexOf(color) + 1) % palette.length];
}

function render() {
  const color = connection?.pendingColor ?? (connection ? connection.snapshot?.color ?? initialColor : localColor);
  square.style.setProperty("--color", color);
  element("hex").textContent = color;

  const editable = !connection || Boolean(connection.token && connection.snapshot && !connection.busy && Date.now() >= connection.retryAt);
  square.setAttribute("aria-disabled", String(!editable));
  square.setAttribute("aria-label", editable ? "Change the square’s color" : "View the shared square");
  element("hint").textContent = connection && !connection.token
    ? "You’re viewing the shared square."
    : "Click the square to change its color.";

  mode.textContent = connection ? connection.repository : "Local preview";
  mode.title = connection?.repository ?? "";
  mode.parentElement.dataset.state = connection ? (connection.error ? "error" : "connected") : "";
  element("world-links").hidden = !connection;
  refreshButton.disabled = Boolean(connection?.busy || (connection && Date.now() < connection.retryAt));
  element("history").href = connection?.historyUrl ?? "";
  element("open-settings").firstChild.textContent = connection
    ? (connection.token ? "GitHub connection " : "Enable editing ")
    : "Connect GitHub ";
  element("revision").hidden = !connection?.commit;
  if (connection?.commit) {
    element("commit").textContent = connection.commit.slice(0, 7);
    element("commit").href = `${connection.repositoryUrl}/commit/${connection.commit}`;
  }
}

function connect(repository, branch, token = "") {
  clearTimeout(pollTimer);
  const repositoryPath = repository.split("/").map(encodeURIComponent).join("/");
  const repositoryUrl = `https://github.com/${repositoryPath}`;
  const contentsUrl = `https://api.github.com/repos/${repositoryPath}/contents/world.json`;
  connection = {
    repository, branch, token, repositoryUrl, contentsUrl,
    historyUrl: `${repositoryUrl}/commits/${encodeURIComponent(branch)}/world.json`,
    snapshot: null,
    pendingColor: null,
    commit: null,
    etag: null,
    busy: false,
    error: null,
    retryAt: 0,
  };
  status.textContent = "Reading world.json…";
  render();
  return refresh();
}

class GitHubError extends Error {
  constructor(response) {
    super(`GitHub returned ${response.status}.`);
    this.status = response.status;
    this.retryAt = 0;
    if (response.status === 429 || (response.status === 403 && response.headers.get("x-ratelimit-remaining") === "0")) {
      const seconds = Number(response.headers.get("retry-after")) || 60;
      const reset = Number(response.headers.get("x-ratelimit-reset")) * 1000;
      this.retryAt = Math.max(Date.now() + seconds * 1000, reset);
    } else if (response.status === 403) {
      const seconds = Number(response.headers.get("retry-after"));
      if (seconds > 0) this.retryAt = Date.now() + seconds * 1000;
    }
  }
}

async function github(current, url, { method = "GET", body, etag } = {}) {
  const headers = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (current.token) headers.Authorization = `Bearer ${current.token}`;
  if (etag) headers["If-None-Match"] = etag;
  if (body) headers["Content-Type"] = "application/json";

  const response = await fetch(url, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    credentials: "omit",
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok && response.status !== 304) throw new GitHubError(response);
  return response;
}

async function readWorld(current, force = false) {
  const url = new URL(current.contentsUrl);
  url.searchParams.set("ref", current.branch);
  const response = await github(current, url, { etag: force ? null : current.etag });
  if (response.status === 304) return;

  const file = await response.json();
  let color;
  try {
    const bytes = Uint8Array.from(atob(file.content), (character) => character.charCodeAt(0));
    const data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    color = normalizeColor(data?.color);
  } catch {
    throw new Error("Couldn’t read world.json as JSON.");
  }
  if (!color || typeof file.sha !== "string" || !file.sha) {
    throw new Error("world.json needs a color like #C4D298.");
  }

  if (current.snapshot?.sha !== file.sha) current.commit = null;
  current.snapshot = { color, sha: file.sha };
  current.etag = response.headers.get("etag");
}

async function commitColor(current, color) {
  // The world file stores a single six-digit hex color, so the JSON is ASCII.
  const response = await github(current, current.contentsUrl, {
    method: "PUT",
    body: {
      message: `Change the square to ${color}`,
      content: btoa(JSON.stringify({ color }, null, 2) + "\n"),
      branch: current.branch,
      sha: current.snapshot.sha,
    },
  });
  const result = await response.json();
  current.snapshot = { color, sha: result.content.sha };
  current.commit = result.commit.sha;
  current.etag = null;
}

function failureMessage(error, writing) {
  if (error.retryAt) return "GitHub rate limit reached. Waiting before trying again.";
  switch (error.status) {
    case 401: return "GitHub rejected the token. Check the connection settings.";
    case 403: return writing ? "GitHub refused the write. Check the token’s permissions and branch rules." : "GitHub denied access. Check your permissions or wait before refreshing.";
    case 404: return writing ? "GitHub couldn’t write to this file. Check its location and the token’s access." : "GitHub couldn’t find world.json. Check the repository, branch, and access.";
    case 409: return "The square changed again while saving. Click it to try again.";
    case 422: return "GitHub couldn’t apply the change. Refresh to check the shared file.";
    default: return writing
      ? "GitHub didn’t confirm the save. Refresh to check the shared color."
      : error.message.startsWith("world.json") || error.message.startsWith("Couldn’t read")
        ? error.message
        : "Couldn’t read the shared square. Check the connection or try refreshing.";
  }
}

function schedulePoll(current) {
  clearTimeout(pollTimer);
  if (current !== connection || document.hidden || current.error?.status === 401) return;
  const interval = current.error ? 65000 : current.token ? 15000 : 65000;
  const delay = Math.max(interval, current.retryAt - Date.now());
  pollTimer = setTimeout(() => void refresh(), delay);
}

function finish(current) {
  current.busy = false;
  current.pendingColor = null;
  if (current !== connection) return;
  render();
  schedulePoll(current);
}

async function refresh() {
  const current = connection;
  if (!current || current.busy || Date.now() < current.retryAt) return;
  clearTimeout(pollTimer);
  current.busy = true;
  render();

  try {
    await readWorld(current);
    current.error = null;
    if (current === connection) {
      status.textContent = current.commit ? "Saved to GitHub." : "In sync with GitHub.";
    }
  } catch (error) {
    current.error = error;
    current.retryAt = error.retryAt ?? 0;
    if (current === connection) status.textContent = failureMessage(error, false);
  } finally {
    finish(current);
  }
}

async function changeColor() {
  const current = connection;
  if (!current) {
    localColor = nextColor(localColor);
    try {
      localStorage.setItem(storageKey, localColor);
    } catch {
      status.textContent = "This tab only. Browser storage is unavailable.";
    }
    render();
    return;
  }
  if (!current.token || current.busy || !current.snapshot || Date.now() < current.retryAt) return;
  clearTimeout(pollTimer);
  current.busy = true;
  current.pendingColor = nextColor(current.snapshot.color);
  status.textContent = "Committing the color…";
  render();

  try {
    try {
      await commitColor(current, current.pendingColor);
    } catch (error) {
      if (error.status !== 409 || current !== connection) throw error;
      await readWorld(current, true);
      if (current !== connection) return;
      current.pendingColor = nextColor(current.snapshot.color);
      render();
      await commitColor(current, current.pendingColor);
    }
    current.error = null;
    if (current === connection) status.textContent = "Saved to GitHub.";
  } catch (error) {
    current.error = error;
    current.retryAt = error.retryAt ?? 0;
    if (current === connection) status.textContent = failureMessage(error, true);
  } finally {
    finish(current);
  }
}

function parseRepository(value) {
  const repository = value.trim();
  return /^[a-z\d-]+\/[a-z\d_.-]+$/i.test(repository) && !repository.endsWith("/.") && !repository.endsWith("/..")
    ? repository
    : null;
}

function setViewerUrl(repository, branch) {
  const url = new URL(window.location.href);
  url.searchParams.delete("preview");
  url.searchParams.delete("repo");
  url.searchParams.delete("branch");
  if (!repository) {
    url.searchParams.set("preview", "1");
  } else if (repository !== defaultRepository || branch !== defaultBranch) {
    url.searchParams.set("repo", repository);
    url.searchParams.set("branch", branch);
  }
  window.history.replaceState(null, "", url);
}

function showConnectionFeedback(message = "") {
  connectionFeedback.textContent = message;
  connectionFeedback.hidden = !message;
}

square.addEventListener("click", changeColor);
refreshButton.addEventListener("click", refresh);
element("open-settings").addEventListener("click", () => {
  repositoryInput.value = connection?.repository ?? defaultRepository;
  branchInput.value = connection?.branch ?? defaultBranch;
  activeSubmission = null;
  tokenInput.value = "";
  reusableToken.value = "";
  connectButton.disabled = false;
  element("connection-fields").hidden = false;
  element("token-result").hidden = true;
  showConnectionFeedback();
  repositoryInput.setCustomValidity("");
  element("disconnect").hidden = !connection;
  settings.showModal();
  (connection ? tokenInput : repositoryInput).focus();
});
function closeSettings() {
  activeSubmission = null;
  tokenInput.value = "";
  reusableToken.value = "";
  settings.close();
}

element("close-settings").addEventListener("click", closeSettings);
settings.addEventListener("cancel", (event) => {
  event.preventDefault();
  closeSettings();
});
element("done").addEventListener("click", closeSettings);
element("copy-token").addEventListener("click", async () => {
  const value = reusableToken.value;
  try {
    await navigator.clipboard.writeText(value);
    if (settings.open && reusableToken.value === value) showConnectionFeedback("Reusable token copied.");
  } catch {
    if (!settings.open || reusableToken.value !== value) return;
    reusableToken.focus();
    reusableToken.select();
    showConnectionFeedback("Token selected. Use your browser’s copy command.");
  }
});

repositoryInput.addEventListener("input", () => repositoryInput.setCustomValidity(""));
element("connection").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (connectButton.disabled || element("connection-fields").hidden) return;
  const repository = parseRepository(repositoryInput.value);
  if (!repository) {
    repositoryInput.setCustomValidity("Enter a repository as owner/name.");
    repositoryInput.reportValidity();
    return;
  }
  const branch = branchInput.value.trim() || defaultBranch;
  const value = tokenInput.value.trim();
  const reusing = isReusableToken(value);
  const submission = {};
  const stillOpen = () => settings.open && activeSubmission === submission;
  activeSubmission = submission;
  connectButton.disabled = true;
  showConnectionFeedback(reusing ? "Opening reusable token…" : "Connecting to GitHub…");

  try {
    let token = value;
    let offerCopy = !reusing;
    if (reusing) {
      try {
        const opened = await openReusableToken(value, repository);
        token = opened.token;
        offerCopy = opened.legacy;
      } catch {
        if (stillOpen()) {
          const message = value.startsWith("giternia.v1.")
            ? "Couldn’t open this older token. Try the browser profile where you made it, or use your GitHub token."
            : "Couldn’t open this reusable token. Check the token and repository, or use your GitHub token.";
          showConnectionFeedback(message);
          tokenInput.focus();
        }
        return;
      }
    }
    if (!stillOpen()) return;
    tokenInput.value = "";
    setViewerUrl(repository, branch);
    const refreshed = connect(repository, branch, token);
    const current = connection;
    if (!token) {
      closeSettings();
      return;
    }

    await refreshed;
    if (!stillOpen()) return;
    if (current.error) {
      showConnectionFeedback(failureMessage(current.error, false));
      return;
    }
    if (!offerCopy) {
      closeSettings();
      return;
    }

    let wrapped;
    try {
      wrapped = createReusableToken(token, repository);
    } catch {
      if (stillOpen()) showConnectionFeedback("Connected to GitHub. Couldn’t create a reusable token.");
      return;
    }
    if (!stillOpen()) return;
    reusableToken.value = wrapped;
    element("connection-fields").hidden = true;
    element("token-result").hidden = false;
    showConnectionFeedback();
    element("copy-token").focus();
  } finally {
    if (stillOpen()) {
      activeSubmission = null;
      connectButton.disabled = false;
    }
  }
});
element("disconnect").addEventListener("click", () => {
  clearTimeout(pollTimer);
  connection = null;
  setViewerUrl(null);
  closeSettings();
  status.textContent = "Changes stay in this browser and sync across its tabs.";
  render();
});

window.addEventListener("storage", (event) => {
  if (event.key !== storageKey && event.key !== null) return;
  localColor = normalizeColor(event.newValue) ?? initialColor;
  if (!connection) render();
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    clearTimeout(pollTimer);
  } else if (connection) {
    schedulePoll(connection);
  }
});

async function loadLocalToken() {
  const response = await fetch("./startup.local.json", {
    cache: "no-store",
    mode: "same-origin",
    redirect: "error",
    signal: AbortSignal.timeout(5000),
  });
  if (response.status === 404) return "";
  if (!response.ok) throw new Error("Local settings unavailable");
  const { browserToken } = await response.json();
  const value = browserToken.trim();
  if (!value) return "";
  const { token } = await openReusableToken(value, defaultRepository);
  return token;
}

async function start() {
  const query = new URLSearchParams(window.location.search);
  if (query.get("preview") === "1") {
    render();
    return;
  }

  const customRepository = parseRepository(query.get("repo") ?? "");
  const repository = customRepository ?? defaultRepository;
  const branch = query.get("branch")?.trim() || (customRepository ? "main" : defaultBranch);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname);
  if (!local || repository !== defaultRepository || branch !== defaultBranch) {
    return connect(repository, branch);
  }

  let token = "";
  let warning = "";
  square.disabled = true;
  element("open-settings").disabled = true;
  try {
    token = await loadLocalToken();
  } catch {
    warning = "Check the browser token in startup.local.json.";
  } finally {
    square.disabled = false;
    element("open-settings").disabled = false;
  }

  if (token) {
    const loading = connect(repository, branch, token);
    const current = connection;
    await loading;
    if (connection !== current || ![401, 403].includes(current.error?.status) || current.retryAt) return;
    warning = "GitHub rejected the token in startup.local.json.";
  }

  const loading = connect(repository, branch);
  const viewer = connection;
  await loading;
  if (warning && connection === viewer && !viewer.error) {
    status.textContent = warning + " Viewing without editing.";
  }
}

void start();
