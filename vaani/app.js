import { post, serverKeys } from './api.js';
import { Recorder, MAX_SECONDS, blobToBase64 } from './audio.js';

const $ = id => document.getElementById(id);
const el = {
  messages: $('messages'), welcome: $('welcome'), suggestions: $('suggestions'),
  status: $('status'), compose: $('compose'), prompt: $('prompt'), send: $('send'), mic: $('mic'),
  voice: $('voice-replies'), recording: $('recording'), timer: $('timer'), level: $('level'),
  keysButton: $('keys-button'), keysDot: $('keys-dot'), dialog: $('keys'), keyForm: $('key-form'),
};
const PROVIDERS = { deepseek: 'DeepSeek', bodhan: 'Bodhan AI' };
const SUGGESTIONS = {
  te: ['హైదరాబాద్‌లో చూడదగ్గ ప్రదేశాలు ఏమిటి?', 'ఆరోగ్యకరమైన అల్పాహారం సూచించండి', 'కృత్రిమ మేధస్సు అంటే ఏమిటి?'],
  en: ['Plan a weekend in Hyderabad', 'Suggest a healthy breakfast', 'Explain AI in simple words'],
};

const state = {
  keys: { deepseek: '', bodhan: '' },
  server: {},
  history: [],
  busy: false,
  recorder: null,
};

// ---------- helpers ----------

const language = () => document.querySelector('input[name="language"]:checked').value;
const hasKey = name => Boolean(state.keys[name] || state.server[name]);
const scrollDown = () => el.messages.scrollTo({ top: el.messages.scrollHeight, behavior: 'smooth' });

function setStatus(text = '', kind = 'info') {
  el.status.textContent = text;
  el.status.dataset.kind = kind;
}

function render() {
  const recording = Boolean(state.recorder);
  el.compose.hidden = recording;
  el.recording.hidden = !recording;
  el.prompt.disabled = el.mic.disabled = state.busy;
  el.send.disabled = state.busy || !el.prompt.value.trim();
  el.compose.classList.toggle('busy', state.busy);
  for (const input of document.querySelectorAll('input[name="language"]')) input.disabled = state.busy || recording;
  el.keysDot.dataset.ok = hasKey('deepseek');
}

function autosize() {
  el.prompt.style.height = 'auto';
  el.prompt.style.height = `${Math.min(el.prompt.scrollHeight, 180)}px`;
}

function renderSuggestions() {
  el.suggestions.replaceChildren(...SUGGESTIONS[language()].map(text => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip';
    chip.textContent = text;
    chip.lang = language();
    chip.onclick = () => { el.prompt.value = text; autosize(); render(); el.prompt.focus(); };
    return chip;
  }));
}

function requireKeys(names) {
  const missing = names.filter(name => !hasKey(name));
  if (!missing.length) return true;
  setStatus(`Add your ${missing.map(n => PROVIDERS[n]).join(' and ')} key to continue.`, 'error');
  openKeys();
  return false;
}

async function withBusy(task) {
  state.busy = true;
  render();
  try {
    await task();
  } catch (error) {
    setStatus(error.message, 'error');
  } finally {
    state.busy = false;
    render();
  }
}

// ---------- messages ----------

function addMessage(role, text, note = '') {
  el.welcome.hidden = true;
  const bubble = document.createElement('article');
  bubble.className = `message ${role}`;
  const meta = document.createElement('small');
  meta.textContent = role === 'user' ? (note || 'You') : 'Vaani';
  const body = document.createElement('p');
  body.textContent = text;
  bubble.append(meta, body);
  el.messages.append(bubble);
  scrollDown();
  return bubble;
}

function addTyping() {
  const bubble = document.createElement('article');
  bubble.className = 'message assistant typing';
  bubble.setAttribute('aria-label', 'Vaani is typing');
  bubble.innerHTML = '<span></span><span></span><span></span>';
  el.messages.append(bubble);
  scrollDown();
  return bubble;
}

async function attachAudio(bubble, text, lang) {
  const button = bubble.querySelector('.play') ?? document.createElement('button');
  button.type = 'button';
  button.className = 'play';
  button.disabled = true;
  button.textContent = 'Generating audio…';
  if (!button.isConnected) bubble.append(button);
  try {
    const audio = await post('speak', { key: state.keys.bodhan, text, language: lang }, { audio: true });
    const player = document.createElement('audio');
    player.controls = true;
    player.src = URL.createObjectURL(audio);
    button.replaceWith(player);
    player.play().catch(() => {});
    scrollDown();
  } catch (error) {
    button.disabled = false;
    button.textContent = 'Retry audio';
    button.onclick = () => withBusy(() => attachAudio(bubble, text, lang));
    setStatus(error.message, 'error');
  }
}

/** Sends one user message and shows the reply. On failure the text goes back into the box. */
async function converse(text, { fromMic = false } = {}) {
  const lang = language();
  const spoken = el.voice.checked;
  const userBubble = addMessage('user', text, fromMic ? 'You · spoken' : '');
  const typing = addTyping();
  let reply;
  try {
    reply = await post('chat', {
      key: state.keys.deepseek, text, spoken, language: lang, history: state.history.slice(-12),
    });
  } catch (error) {
    userBubble.classList.add('failed');
    el.prompt.value = text;
    autosize();
    throw error;
  } finally {
    typing.remove();
  }
  state.history.push({ role: 'user', content: text }, { role: 'assistant', content: reply.text });
  setStatus('');
  const bubble = addMessage('assistant', reply.text);
  if (spoken) await attachAudio(bubble, reply.text, lang);
}

// ---------- typing ----------

el.compose.addEventListener('submit', event => {
  event.preventDefault();
  const text = el.prompt.value.trim();
  if (!text || state.busy || !requireKeys(el.voice.checked ? ['deepseek', 'bodhan'] : ['deepseek'])) return;
  el.prompt.value = '';
  autosize();
  withBusy(() => converse(text));
});

el.prompt.addEventListener('keydown', event => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    el.compose.requestSubmit();
  }
});
el.prompt.addEventListener('input', () => { autosize(); render(); });

el.voice.addEventListener('change', () => {
  if (el.voice.checked && !hasKey('bodhan')) requireKeys(['bodhan']);
});

// ---------- recording ----------

const formatTime = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

el.mic.addEventListener('click', () => {
  if (state.busy || !requireKeys(['deepseek', 'bodhan'])) return;
  withBusy(async () => {
    setStatus('Waiting for microphone permission…');
    const recorder = new Recorder({
      onTick: seconds => { el.timer.textContent = formatTime(Math.min(seconds, MAX_SECONDS)); },
      onLevel: level => { el.level.style.transform = `scaleX(${level})`; },
      onLimit: finishRecording,
    });
    await recorder.start();
    el.timer.textContent = '0:00';
    state.recorder = recorder;
    setStatus('Listening… speak now.');
  });
});

async function finishRecording() {
  const recorder = state.recorder;
  if (!recorder) return;
  state.recorder = null;
  await withBusy(async () => {
    const wav = await recorder.stop();
    setStatus('Transcribing your voice…');
    const { text } = await post('transcribe', {
      key: state.keys.bodhan, audio: await blobToBase64(wav), language: language(),
    });
    setStatus('');
    await converse(text, { fromMic: true });
  });
}

$('stop-recording').addEventListener('click', finishRecording);
$('cancel-recording').addEventListener('click', async () => {
  const recorder = state.recorder;
  state.recorder = null;
  await recorder?.cancel();
  setStatus('Recording discarded.');
  render();
});

// ---------- language ----------

for (const input of document.querySelectorAll('input[name="language"]')) {
  input.addEventListener('change', () => {
    document.documentElement.lang = language();
    renderSuggestions();
  });
}

// ---------- API keys ----------

function updateKeyBadges() {
  for (const name of Object.keys(PROVIDERS)) {
    const badge = $(`${name}-state`);
    const [text, kind] = state.keys[name] ? ['Saved for this tab', 'ok']
      : state.server[name] ? ['Using server key', 'ok'] : ['Not set', 'missing'];
    badge.textContent = text;
    badge.dataset.kind = kind;
  }
}

function openKeys() {
  for (const name of Object.keys(PROVIDERS)) $(name).value = state.keys[name];
  updateKeyBadges();
  el.dialog.showModal();
}

el.keysButton.addEventListener('click', openKeys);
$('cancel-keys').addEventListener('click', () => el.dialog.close());
el.keyForm.addEventListener('submit', event => {
  event.preventDefault();
  for (const name of Object.keys(PROVIDERS)) state.keys[name] = $(name).value.trim();
  el.dialog.close();
  setStatus('Keys saved for this tab.', 'ok');
  render();
});
el.dialog.addEventListener('close', () => {
  for (const name of Object.keys(PROVIDERS)) $(name).value = '';
});

// ---------- start ----------

serverKeys().then(keys => { state.server = keys; render(); });
renderSuggestions();
render();
