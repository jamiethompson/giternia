import { Shards } from './shards.js';
import { createReusableToken, isReusableToken, openReusableToken } from './browser-token.js?v=2';
import {
  focusCells,
  initMap,
  avatar,
  preview,
  spawn,
  enter,
  leave,
  setWorld,
  settle,
  setSoundIcon,
} from './map.js?v=2';
import {
  Batch,
  nameInput,
  nameKey,
  validName,
  parseWorld,
  findCharacter,
  apply,
  describe,
  encodeWorld,
} from './world.js';

const storageKey = 'giternia.preview.map';
const defaultRepository = 'jamiethompson/giternia';
const defaultBranch = 'world';
const element = (id) => document.getElementById(id);
const settings = element('settings');
const repositoryInput = element('repository');
const branchInput = element('branch');
const tokenInput = element('token');
const connectButton = element('connect');
const reusableToken = element('reusable-token');
const connectionFeedback = element('connection-feedback');
const refreshButton = element('refresh');
const status = element('status');
const field = element('name');
const roster = element('roster');
const entryButton = element('enter');
let world = parseWorld({ color: '#C4D298' });
let player = null;
let connection = null;
let pollTimer;
let activeSubmission;
let noticeTimer;
let soundContext;

function notice(text) {
  const toast = element('toast');
  toast.hidden = false;
  toast.textContent = text;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => (toast.hidden = true), 2600);
}

function sound(kind) {
  if (!soundContext || soundContext.state !== 'running') return;
  const ctx = soundContext,
    osc = ctx.createOscillator(),
    volume = ctx.createGain();
  const t = ctx.currentTime;
  osc.type = kind === 'erase' ? 'triangle' : 'sine';
  osc.frequency.setValueAtTime(kind === 'erase' ? 190 : 410, t);
  osc.frequency.exponentialRampToValueAtTime(kind === 'erase' ? 65 : kind === 'tap' ? 630 : 840, t + 0.07);
  volume.gain.setValueAtTime(0.055, t);
  volume.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
  osc.connect(volume).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + 0.15);
}

function updateStatus(message, state = 'ready') {
  status.textContent = message;
  element('sync').dataset.state = state;
  const current = connection;
  const detail = current ? current.repository + ' / ' + current.branch : 'Local preview in this browser';
  const error = current?.error ? ' · ' + failureMessage(current.error, current.pending.length > 0) : '';
  element('source-status').textContent = detail + error;
  element('history').hidden = !current;
  element('history').href = current?.historyUrl ?? '';
  refreshButton.hidden = !current;
  refreshButton.disabled = !!current?.busy;
  entryButton.disabled = !!current && !current.snapshot && !current.error;
}
function redraw(reset = false) {
  setWorld(world, reset);
  if (player) player = findCharacter(world, player.name) ?? player;
  if (!player) previewName();
  if (roster.open) showRoster();
}
function previewName() {
  const selected = findCharacter(world, field.value);
  preview(field.value);
  entryButton.firstElementChild.textContent = selected ? 'Return to world' : 'Enter world';
}
function switchCharacter() {
  leave();
  element('toast').hidden = true;
  player = null;
  field.value = '';
  previewName();
  field.focus();
}
function join() {
  if (entryButton.disabled) return;
  const name = nameKey(field.value);
  if (!validName(name)) {
    notice('Enter a character name.');
    field.focus();
    return;
  }
  field.value = name;
  const existing = findCharacter(world, name);
  player = existing ?? spawn(name);
  if (!existing) change({ kind: 'join', person: player });
  enter(player);
  sound('arrive');
  element('toast').hidden = true;
  if (connection && !connection.token) notice('Visiting only. Changes stay in this tab.');
  else if (!existing) notice('Tap the ground to walk. Choose a tool to build.');
}
function showRoster() {
  const list = element('list');
  list.replaceChildren();
  if (!world.characters.length) list.textContent = 'No one has arrived yet.';
  for (const p of [...world.characters].sort((a, b) => a.name.localeCompare(b.name))) {
    const button = document.createElement('button');
    button.type = 'button';
    const image = document.createElement('canvas');
    avatar(image, p.look);
    button.append(image, document.createTextNode(p.name));
    button.onclick = () => {
      field.value = p.name;
      field.setCustomValidity('');
      previewName();
      roster.close();
      join();
    };
    list.append(button);
  }
  if (!roster.open) roster.showModal();
}

function localWorld() {
  const raw = localStorage.getItem(storageKey);
  return parseWorld(raw ? JSON.parse(raw) : { color: localStorage.getItem('giternia.preview.color') || '#C4D298' });
}

function previewWorld() {
  clearTimeout(pollTimer);
  if (player) switchCharacter();
  connection = null;
  try {
    world = localWorld();
    updateStatus('Local preview');
  } catch {
    world = parseWorld({ color: '#C4D298' });
    updateStatus('This tab only', 'error');
  }
  redraw();
}

function change(event) {
  if (!connection) {
    try {
      world = apply(localWorld(), [event]);
      localStorage.setItem(storageKey, JSON.stringify(world));
    } catch {
      world = apply(world, [event]);
      updateStatus('This tab only', 'error');
    }
    redraw();
    return;
  }
  world = apply(world, [event]);
  redraw();
  const current = connection;
  current.pending.add(event);
  if (!current.token) return;
  rememberPending(current);
  if (!current.error) updateStatus('Saving…', 'busy');
  if (!current.storage || document.hidden || !current.token) schedulePoll(current);
}

// Keep unsent actions across a reload of this tab. This journal never contains credentials.
function rememberPending(current) {
  try {
    if (current.pending.length) sessionStorage.setItem(current.journal, JSON.stringify(current.pending.events));
    else sessionStorage.removeItem(current.journal);
  } catch {
    /* Storage may be disabled. Network saves still work. */
  }
}

function restorePending(current) {
  try {
    const events = JSON.parse(sessionStorage.getItem(current.journal) ?? '[]');
    const batch = new Batch();
    for (const event of events) {
      const candidate = apply(parseWorld({ version: 1 }), [event]);
      parseWorld(candidate);
      batch.add(event);
    }
    current.pending = batch;
  } catch {
    /* Ignore malformed or inaccessible tab data. */
  }
}

function connect(repository, branch, token = '') {
  clearTimeout(pollTimer);
  if (player) switchCharacter();
  world = parseWorld({ color: '#C4D298' });
  redraw();
  const repositoryPath = repository.split('/').map(encodeURIComponent).join('/');
  const repositoryUrl = 'https://github.com/' + repositoryPath;
  const contentsUrl = 'https://api.github.com/repos/' + repositoryPath + '/contents/world.json';
  connection = {
    repository,
    branch,
    token,
    contentsUrl,
    historyUrl: repositoryUrl + '/commits/' + encodeURIComponent(branch),
    snapshot: null,
    pending: new Batch(),
    lastWrite: 0,
    journal: 'giternia.pending.' + repository + '/' + branch,
    etag: null,
    busy: false,
    error: null,
    retryAt: 0,
  };
  if (token) restorePending(connection);
  updateStatus('Connecting…', 'busy');
  return refresh();
}

class GitHubError extends Error {
  constructor(response) {
    super(`GitHub returned ${response.status}.`);
    this.status = response.status;
    this.retryAt = 0;
    if (
      response.status === 429 ||
      (response.status === 403 && response.headers.get('x-ratelimit-remaining') === '0')
    ) {
      const seconds = Number(response.headers.get('retry-after')) || 60;
      const reset = Number(response.headers.get('x-ratelimit-reset')) * 1000;
      this.retryAt = Math.max(Date.now() + seconds * 1000, reset);
    } else if (response.status === 403) {
      const seconds = Number(response.headers.get('retry-after'));
      if (seconds > 0) this.retryAt = Date.now() + seconds * 1000;
    }
  }
}

async function github(current, url, { method = 'GET', body, etag } = {}) {
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (current.token) headers.Authorization = `Bearer ${current.token}`;
  if (etag) headers['If-None-Match'] = etag;
  if (body) headers['Content-Type'] = 'application/json';

  const payload = body ? JSON.stringify(body) : undefined;
  const response = await fetch(url, {
    method,
    headers,
    body: payload,
    keepalive: Boolean(payload && new TextEncoder().encode(payload).length < 64000),
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok && response.status !== 304) throw new GitHubError(response);
  return response;
}

async function readWorld(current, force = false) {
  const url = new URL(current.contentsUrl);
  url.searchParams.set('ref', current.branch);
  const response = await github(current, url, { etag: force ? null : current.etag });
  if (response.status === 304) return;
  const file = await response.json();
  const bytes = Uint8Array.from(atob(file.content), (c) => c.charCodeAt(0));
  const raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  if (raw.version === 2) {
    const storage = new Shards(current, github);
    storage.store('world.json', raw, file.sha, response.headers.get('etag'));
    current.persist = () => rememberPending(current);
    current.storage = storage;
    return storage.poll(focusCells, false);
  }
  const data = parseWorld(raw);
  if (!file.sha) throw new Error('Invalid world file');
  current.snapshot = { data, sha: file.sha };
  current.etag = response.headers.get('etag');
}

async function save(current) {
  const events = current.pending.events;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (current !== connection) return;
    const { data, sha } = current.snapshot;
    const next = apply(data, events);
    if (JSON.stringify(next) === JSON.stringify(data)) {
      current.pending.acknowledge(events);
      rememberPending(current);
      return;
    }
    try {
      current.lastWrite = Date.now();
      const response = await github(current, current.contentsUrl, {
        method: 'PUT',
        body: { message: describe(events), branch: current.branch, sha, content: encodeWorld(next) },
      });
      const result = await response.json();
      current.snapshot = { data: next, sha: result.content.sha };
      current.etag = null;
      current.pending.acknowledge(events);
      rememberPending(current);
      return;
    } catch (error) {
      if (error.status !== 409 || attempt === 2) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1050 + Math.random() * 450));
      await readWorld(current, true);
      if (current.storage) return current.storage.save(events);
    }
  }
}

function schedulePoll(current) {
  clearTimeout(pollTimer);
  if (current !== connection || current.busy) return;
  const saving = current.token && current.pending.length > 0;
  if (document.hidden && !saving) return;
  let delay = current.token ? 15000 : 65000;
  if (current.storage && current.token) delay = 1000;
  if (saving) delay = Math.min(delay, current.pending.dueAt(current.lastWrite) - Date.now());
  if (current.error) delay = current.nextRetry - Date.now();
  delay = Math.max(delay, current.retryAt - Date.now());
  pollTimer = setTimeout(() => refresh(false), delay);
}

async function refresh(manual = true) {
  const current = connection;
  if (!current || current.busy || Date.now() < current.retryAt) return;
  clearTimeout(pollTimer);
  current.busy = true;
  refreshButton.disabled = true;
  const was = current.snapshot;
  try {
    if (current.storage) {
      if (!document.hidden || !current.snapshot) await current.storage.poll(focusCells, manual === true);
    } else if (!current.snapshot || !current.pending.length || !current.token || current.error)
      await readWorld(current);
    if (
      current.pending.length &&
      current.token &&
      (manual || Date.now() >= current.pending.dueAt(current.lastWrite))
    ) {
      if (current.storage) await current.storage.save(current.pending.events);
      else await save(current);
    }
    if (current !== connection) return;
    current.error = null;
    current.retryAt = 0;
  } catch (error) {
    current.error = error;
    current.retryAt = error.retryAt ?? 0;
    current.nextRetry = Date.now() + 45000;
  } finally {
    current.busy = false;
    if (current === connection) {
      if (current.snapshot !== was) {
        world = apply(current.snapshot.data, current.pending.events);
        redraw(true);
      }
      if (current.error) updateStatus(current.pending.length ? 'Unsaved · retry' : 'Offline · retry', 'error');
      else if (!current.token) updateStatus('Visiting', 'busy');
      else if (current.pending.length) updateStatus('Saving…', 'busy');
      else updateStatus('World synced');
      schedulePoll(current);
    }
  }
}

function failureMessage(error, writing) {
  if (error.retryAt) return 'GitHub rate limit reached. Waiting before trying again.';
  switch (error.status) {
    case 401:
      return 'GitHub rejected the token. Check the connection settings.';
    case 403:
      return writing
        ? 'GitHub refused the write. Check the token’s permissions and branch rules.'
        : 'GitHub denied access. Check your permissions or wait before refreshing.';
    case 404:
      return writing
        ? 'GitHub couldn’t write to this file. Check its location and the token’s access.'
        : 'GitHub couldn’t find world.json. Check the repository, branch, and access.';
    case 409:
      return 'Someone just changed the world. Retrying…';
    case 422:
      return 'GitHub couldn’t apply the change. Refresh to check the shared file.';
    default:
      return writing
        ? 'GitHub didn’t confirm the save. Refresh to check the shared world.'
        : error.message.startsWith('world.json') || error.message.startsWith('Couldn’t read')
          ? error.message
          : 'Couldn’t read the shared world. Check the connection or try refreshing.';
  }
}

function parseRepository(value) {
  const repository = value.trim();
  return /^[a-z\d-]+\/[a-z\d_.-]+$/i.test(repository) && !repository.endsWith('/.') && !repository.endsWith('/..')
    ? repository
    : null;
}

function setViewerUrl(repository, branch) {
  const url = new URL(window.location.href);
  url.searchParams.delete('preview');
  url.searchParams.delete('repo');
  url.searchParams.delete('branch');
  if (!repository) {
    url.searchParams.set('preview', '1');
  } else if (repository !== defaultRepository || branch !== defaultBranch) {
    url.searchParams.set('repo', repository);
    url.searchParams.set('branch', branch);
  }
  window.history.replaceState(null, '', url);
}

function showConnectionFeedback(message = '') {
  connectionFeedback.textContent = message;
  connectionFeedback.hidden = !message;
}

refreshButton.addEventListener('click', () => refresh());
element('open-settings').addEventListener('click', () => {
  settle();
  repositoryInput.value = connection?.repository ?? defaultRepository;
  branchInput.value = connection?.branch ?? defaultBranch;
  activeSubmission = null;
  tokenInput.value = '';
  reusableToken.value = '';
  connectButton.disabled = false;
  element('connection-fields').hidden = false;
  element('token-result').hidden = true;
  showConnectionFeedback();
  repositoryInput.setCustomValidity('');
  element('disconnect').hidden = !connection;
  settings.showModal();
  (connection ? tokenInput : repositoryInput).focus();
});
function closeSettings() {
  activeSubmission = null;
  tokenInput.value = '';
  reusableToken.value = '';
  settings.close();
}

element('close-settings').addEventListener('click', closeSettings);
settings.addEventListener('cancel', (event) => {
  event.preventDefault();
  closeSettings();
});
element('done').addEventListener('click', closeSettings);
element('copy-token').addEventListener('click', async () => {
  const value = reusableToken.value;
  try {
    await navigator.clipboard.writeText(value);
    if (settings.open && reusableToken.value === value) showConnectionFeedback('Reusable token copied.');
  } catch {
    if (!settings.open || reusableToken.value !== value) return;
    reusableToken.focus();
    reusableToken.select();
    showConnectionFeedback('Token selected. Use your browser’s copy command.');
  }
});

repositoryInput.addEventListener('input', () => repositoryInput.setCustomValidity(''));
element('connection').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (connectButton.disabled || element('connection-fields').hidden) return;
  const repository = parseRepository(repositoryInput.value);
  if (!repository) {
    repositoryInput.setCustomValidity('Enter a repository as owner/name.');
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
  showConnectionFeedback(reusing ? 'Opening reusable token…' : 'Connecting to GitHub…');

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
          const message = value.startsWith('giternia.v1.')
            ? 'Couldn’t open this older token. Try the browser profile where you made it, or use your GitHub token.'
            : 'Couldn’t open this reusable token. Check the token and repository, or use your GitHub token.';
          showConnectionFeedback(message);
          tokenInput.focus();
        }
        return;
      }
    }
    if (!stillOpen()) return;
    if (connection?.token && connection.pending.length) {
      if (
        connection.error &&
        !connection.busy &&
        token &&
        connection.repository === repository &&
        connection.branch === branch
      ) {
        connection.token = token;
      }
      await refresh();
      if (!stillOpen()) return;
      if (connection.pending.length) {
        showConnectionFeedback('Changes are still saving. Try again in a moment.');
        return;
      }
    }
    tokenInput.value = '';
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
      if (stillOpen()) showConnectionFeedback('Connected to GitHub. Couldn’t create a reusable token.');
      return;
    }
    if (!stillOpen()) return;
    reusableToken.value = wrapped;
    element('connection-fields').hidden = true;
    element('token-result').hidden = false;
    showConnectionFeedback();
    element('copy-token').focus();
  } finally {
    if (stillOpen()) {
      activeSubmission = null;
      connectButton.disabled = false;
    }
  }
});
element('disconnect').addEventListener('click', () => {
  if (connection?.token && connection.pending.length) {
    showConnectionFeedback('Changes are still saving. Try again in a moment.');
    return;
  }
  setViewerUrl(null);
  closeSettings();
  previewWorld();
});

window.addEventListener('storage', (event) => {
  if (!connection && event.key === storageKey) {
    try {
      world = localWorld();
      redraw(true);
    } catch {
      updateStatus('This tab only', 'error');
    }
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) settle();
  if (!connection) return;
  if (document.hidden && connection.pending.length && connection.token) void refresh();
  else schedulePoll(connection);
});

element('join').addEventListener('submit', (event) => {
  event.preventDefault();
  join();
});
function editName(event) {
  if (event.isComposing) return;
  const typed = field.value;
  const upper = nameInput(typed);
  if (upper.length < typed.length) notice('Use letters A–Z and spaces only.');
  if (upper !== typed) {
    const caret = nameInput(typed.slice(0, field.selectionStart)).length;
    field.value = upper;
    field.setSelectionRange(caret, caret);
  }
  field.setCustomValidity('');
  previewName();
}
field.addEventListener('input', editName);
field.addEventListener('compositionend', editName);
element('dice').onclick = () => {
  const roots = [
    'Ash',
    'Bram',
    'Dew',
    'Elf',
    'Fern',
    'Fenn',
    'Glim',
    'Lark',
    'Luna',
    'Moss',
    'Oak',
    'Peb',
    'Pip',
    'Rune',
    'Sor',
    'Thorn',
    'Wren',
    'Willow',
    'Zin',
  ];
  const ends = [
    'en',
    'ly',
    'by',
    'bell',
    'bloom',
    'wick',
    'tail',
    'kin',
    'ling',
    'ley',
    'wood',
    'foot',
    'fern',
    'leaf',
    'wyn',
    'lo',
  ];
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  do {
    field.value = nameKey(pick(roots) + pick(ends));
  } while (findCharacter(world, field.value) && world.characters.length < roots.length * ends.length);
  field.setCustomValidity('');
  previewName();
  sound('tap');
};
element('choose').onclick = showRoster;
element('profile').onclick = switchCharacter;
element('instructions').onclick = () => {
  settle();
  element('controls').showModal();
};
element('sync').onclick = () => element('open-settings').click();
for (const id of ['controls', 'roster']) {
  const dialog = element(id);
  dialog.querySelector('.close').onclick = () => dialog.close();
}
element('sound').onclick = async () => {
  soundContext ??= new AudioContext();
  if (element('sound').getAttribute('aria-pressed') === 'true') {
    await soundContext.suspend();
    element('sound').setAttribute('aria-pressed', 'false');
    setSoundIcon(false);
  } else {
    await soundContext.resume();
    element('sound').setAttribute('aria-pressed', 'true');
    setSoundIcon(true);
    sound('tap');
  }
};
element('fullscreen').hidden = !document.fullscreenEnabled;
element('fullscreen').onclick = async () => {
  if (document.fullscreenElement) await document.exitFullscreen();
  else await document.documentElement.requestFullscreen();
};
document.addEventListener('fullscreenchange', () => {
  const btn = element('fullscreen');
  btn.title = document.fullscreenElement ? 'EXIT FULL SCREEN' : 'FULL SCREEN';
  btn.setAttribute('aria-label', btn.title);
});

initMap({
  notice,
  sound,
  moved(i, j) {
    if (player) change({ person: player, kind: 'move', i, j });
  },
  build(i, j, kind) {
    if (world.tiles.some((t) => t.i === i && t.j === j && t.kind === kind)) return;
    change({ person: player, kind, i, j });
    sound(kind);
  },
});

async function loadLocalToken() {
  const response = await fetch('./startup.local.json', {
    cache: 'no-store',
    mode: 'same-origin',
    redirect: 'error',
    signal: AbortSignal.timeout(5000),
  });
  if (response.status === 404) return '';
  if (!response.ok) throw new Error('Local settings unavailable');
  const { browserToken } = await response.json();
  const value = browserToken.trim();
  if (!value) return '';
  const { token } = await openReusableToken(value, defaultRepository);
  return token;
}

async function start() {
  const query = new URLSearchParams(window.location.search);
  if (query.get('preview') === '1') {
    previewWorld();
    return;
  }

  const customRepository = parseRepository(query.get('repo') ?? '');
  const repository = customRepository ?? defaultRepository;
  const branch = query.get('branch')?.trim() || (customRepository ? 'main' : defaultBranch);

  let token = '';
  let warning = '';
  entryButton.disabled = true;
  element('open-settings').disabled = true;
  try {
    token = await loadLocalToken();
  } catch {
    warning = 'Check the browser token in startup.local.json.';
  } finally {
    entryButton.disabled = false;
    element('open-settings').disabled = false;
  }

  if (token) {
    const loading = connect(repository, branch, token);
    const current = connection;
    await loading;
    if (connection !== current || ![401, 403].includes(current.error?.status) || current.retryAt) return;
    warning = 'GitHub rejected the token in startup.local.json.';
  }

  const loading = connect(repository, branch);
  const viewer = connection;
  await loading;
  if (warning && connection === viewer && !viewer.error) {
    status.textContent = warning + ' Viewing without editing.';
  }
}

void start();
