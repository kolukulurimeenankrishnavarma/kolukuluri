/* Build Pulse worksheet: step player + in-browser workspace.
   Runs JavaScript (Web Worker), TypeScript (transpile + type-check), Python (Pyodide),
   SQL (sql.js / SQLite) and React (Babel + iframe) next to the worksheet. */
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };
  var reduceMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function scrollToEl(el) { el.scrollIntoView({ block: 'start', behavior: reduceMotion ? 'auto' : 'smooth' }); }

  var CDNJS = 'https://cdnjs.cloudflare.com/ajax/libs/';
  var URLS = {
    ts: CDNJS + 'typescript/5.4.5/typescript.min.js',
    tsLib: 'https://cdn.jsdelivr.net/npm/typescript@5.4.5/lib/',
    pyodide: 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/',
    sql: CDNJS + 'sql.js/1.10.3/',
    babel: CDNJS + 'babel-standalone/7.24.7/babel.min.js',
    react: CDNJS + 'react/18.3.1/umd/react.production.min.js',
    reactDom: CDNJS + 'react-dom/18.3.1/umd/react-dom.production.min.js'
  };

  var scriptCache = {};
  function loadScript(src) {
    if (!scriptCache[src]) {
      scriptCache[src] = new Promise(function (resolve, reject) {
        var s = document.createElement('script');
        s.src = src; s.async = true;
        s.onload = resolve;
        s.onerror = function () { delete scriptCache[src]; reject(new Error('Could not download ' + src.split('/').slice(-3).join('/'))); };
        document.head.appendChild(s);
      });
    }
    return scriptCache[src];
  }

  /* Keep the sticky header height in a CSS variable */
  var topbar = $('.topbar');
  function setTop() { document.documentElement.style.setProperty('--topbar-h', topbar.offsetHeight + 'px'); }
  if (window.ResizeObserver) new ResizeObserver(setTop).observe(topbar);
  setTop();

  /* =====================================================================
     STEP PLAYER
     ===================================================================== */
  var ICON = {
    play: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5v11l9-5.5z"/></svg>',
    pause: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 2.5h3v11h-3zM9.5 2.5h3v11h-3z"/></svg>'
  };
  var steps = $$('.step');
  var budget = steps.map(function (st) {
    var ph = st.closest('section.phase');
    var n = ph.querySelectorAll('.step').length;
    return Math.max(60, Math.round((Number(ph.dataset.min) || 30) * 60 / n));
  });
  var P = { idx: 0, left: 0, playing: false, timer: null };
  P.idx = Math.min(Math.max(0, (store.get('pulse-player-v1', {}).idx) || 0), steps.length - 1);
  P.left = budget[P.idx];
  var pl = { prev: $('#plPrev'), play: $('#plPlay'), next: $('#plNext'), pos: $('#plPos'), title: $('#plTitle'), time: $('#plTime') };

  function fmtTime(s) {
    var a = Math.abs(s), m = Math.floor(a / 60), x = a % 60;
    return (s < 0 ? '+' : '') + String(m).padStart(2, '0') + ':' + String(x).padStart(2, '0');
  }
  function renderPlayer() {
    var st = steps[P.idx], ph = st.closest('section.phase');
    steps.forEach(function (s, i) { s.classList.toggle('is-current', i === P.idx); });
    pl.pos.textContent = 'Step ' + (P.idx + 1) + ' of ' + steps.length + ' · Phase ' + ph.dataset.chip.split(' ')[0];
    pl.title.textContent = st.querySelector('h3').textContent;
    pl.time.textContent = fmtTime(P.left);
    pl.time.classList.toggle('over', P.left < 0);
    pl.time.title = P.left < 0 ? 'Time is up for this step. Finish the Check, tick Done, or press Next.' : 'Suggested time left for this step';
    pl.play.innerHTML = (P.playing ? ICON.pause + '<span>Pause</span>' : ICON.play + '<span>Play</span>');
    pl.play.setAttribute('aria-label', P.playing ? 'Pause the step timer' : 'Play: start the step timer');
    pl.play.classList.toggle('on', P.playing);
    pl.prev.disabled = P.idx === 0;
    pl.next.disabled = P.idx === steps.length - 1;
  }
  function goStep(i, scroll) {
    P.idx = Math.max(0, Math.min(steps.length - 1, i));
    P.left = budget[P.idx];
    store.set('pulse-player-v1', { idx: P.idx });
    renderPlayer();
    if (scroll !== false) scrollToEl(steps[P.idx]);
  }
  function play() {
    if (P.playing) return;
    P.playing = true;
    scrollToEl(steps[P.idx]);
    P.timer = setInterval(function () { P.left--; renderPlayer(); }, 1000);
    renderPlayer();
  }
  function pause() { P.playing = false; clearInterval(P.timer); renderPlayer(); }
  pl.play.addEventListener('click', function () { P.playing ? pause() : play(); });
  pl.prev.addEventListener('click', function () { goStep(P.idx - 1); });
  pl.next.addEventListener('click', function () { goStep(P.idx + 1); });

  // Ticking Done on the current step while playing moves on to the next one
  document.addEventListener('change', function (e) {
    var cb = e.target.closest && e.target.closest('.tick input');
    if (!cb || !cb.checked) return;
    var i = steps.indexOf(cb.closest('.step'));
    if (i === P.idx && P.playing && i < steps.length - 1) setTimeout(function () { goStep(i + 1); }, 600);
  });
  // Click a step number to make it the current step
  steps.forEach(function (st, i) {
    var n = st.querySelector('.num');
    if (!n) return;
    n.setAttribute('role', 'button'); n.tabIndex = 0; n.title = 'Make this the current step';
    function pick() { goStep(i, false); }
    n.addEventListener('click', pick);
    n.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
  });
  renderPlayer();

  /* =====================================================================
     WORKSPACE
     ===================================================================== */
  var LANGS = {
    js:    { label: 'JavaScript', mode: 'javascript', indent: 2, ext: 'js' },
    ts:    { label: 'TypeScript', mode: { name: 'javascript', typescript: true }, indent: 2, ext: 'ts' },
    py:    { label: 'Python', mode: 'python', indent: 4, ext: 'py' },
    sql:   { label: 'SQL', mode: 'text/x-sqlite', indent: 2, ext: 'sql' },
    react: { label: 'React', mode: 'jsx', indent: 2, ext: 'jsx' },
    notes: { label: 'Notes', mode: 'markdown', indent: 2, ext: 'md' }
  };
  var ORDER = ['js', 'ts', 'py', 'sql', 'react', 'notes'];

  var EXTRA = {
    js: [
      { name: 'Tiny event bus (events and listeners)', text: [
        "// The idea behind Node's EventEmitter, in a few lines",
        'class Bus {',
        '  #handlers = {};',
        '  on(name, fn) { (this.#handlers[name] ??= []).push(fn); }',
        '  emit(name, ...args) { for (const fn of this.#handlers[name] ?? []) fn(...args); }',
        '}',
        '',
        'const bus = new Bus();',
        "bus.on('job:updated', (job) => console.log('UI sees job', job.id, 'is', job.status));",
        "bus.on('job:updated', (job) => job.status === 'done' && console.log('Logger: job', job.id, 'finished'));",
        '',
        "const job = { id: 1, status: 'queued' };",
        "for (const status of ['running', 'done']) {",
        '  job.status = status;',
        "  bus.emit('job:updated', job); // the emitter does not know who is listening",
        '}'
      ].join('\n') },
      { name: 'A real second thread (Web Worker)', text: [
        '// Count primes on another thread while this one stays free',
        'const src = `',
        '  onmessage = (e) => {',
        '    let count = 0;',
        '    for (let i = 2; i <= e.data; i++) {',
        '      let prime = true;',
        '      for (let j = 2; j * j <= i; j++) if (i % j === 0) { prime = false; break; }',
        '      if (prime) count++;',
        '    }',
        '    postMessage(count);',
        '  };`;',
        "const worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));",
        '',
        "const tick = setInterval(() => console.log('main thread is still free'), 250);",
        'const started = performance.now();',
        '',
        'worker.onmessage = (e) => {',
        '  clearInterval(tick);',
        '  console.log(`primes: ${e.data} in ${Math.round(performance.now() - started)} ms`);',
        '  worker.terminate();',
        '};',
        'worker.postMessage(5_000_000);'
      ].join('\n') }
    ],
    ts: [
      { name: 'Narrowing with a deliberate mistake', text: [
        'type Shape =',
        "  | { kind: 'circle'; radius: number }",
        "  | { kind: 'rect'; width: number; height: number };",
        '',
        'function area(s: Shape): number {',
        '  switch (s.kind) {',
        "    case 'circle': return Math.PI * s.radius ** 2;",
        "    case 'rect': return s.width * s.height;",
        '  }',
        '}',
        '',
        'const shapes: Shape[] = [',
        "  { kind: 'circle', radius: 2 },",
        "  { kind: 'rect', width: 3, height: 4 },",
        '];',
        'shapes.forEach((s) => console.log(s.kind, area(s).toFixed(2)));',
        '',
        '// Run works even with this mistake, because running only strips types.',
        '// Press "Check types" to see TypeScript catch it.',
        "const oops: Shape = { kind: 'triangle', base: 3 };"
      ].join('\n') }
    ],
    py: [
      { name: 'Pydantic validation (what FastAPI does for you)', text: [
        'from pydantic import BaseModel, Field, ValidationError',
        '',
        '',
        'class ProcessIn(BaseModel):',
        '    job_id: int',
        '    urls: list[str] = Field(min_length=1, max_length=10)',
        '',
        '',
        '# "7" is converted to the int 7',
        'print(ProcessIn(job_id="7", urls=["https://example.com"]))',
        '',
        'try:',
        '    ProcessIn(job_id="seven", urls=[])',
        'except ValidationError as exc:',
        '    print(exc)  # FastAPI turns this into a 422 response'
      ].join('\n') },
      { name: 'Merging word counts with Counter', text: [
        'import re',
        'from collections import Counter',
        '',
        'pages = [',
        '    "FastAPI makes Python APIs fast to build and easy to test.",',
        '    "Python async code waits for the network without blocking anything.",',
        ']',
        '',
        'total = Counter()',
        'for text in pages:',
        '    total += Counter(re.findall(r"[a-z]{4,}", text.lower()))',
        '',
        'print(total.most_common(5))'
      ].join('\n') }
    ],
    sql: [
      { name: 'Watch the triggers write history', text: [
        '-- Run db/schema.sql first (Examples menu), then this.',
        "INSERT INTO jobs (user_id, type, input) VALUES (1, 'prime_count', '{\"n\": 100}');",
        "UPDATE jobs SET status = 'running' WHERE id = (SELECT MAX(id) FROM jobs);",
        "UPDATE jobs SET status = 'done'    WHERE id = (SELECT MAX(id) FROM jobs);",
        '',
        'SELECT j.id, j.status, e.from_status, e.to_status, e.at',
        'FROM jobs j',
        'JOIN job_events e ON e.job_id = j.id',
        'WHERE j.id = (SELECT MAX(id) FROM jobs)',
        'ORDER BY e.id;'
      ].join('\n') },
      { name: 'Try to break the constraints', text: [
        '-- Each of these should be refused. Every statement runs on its own,',
        '-- so you see one error per rule the database enforces.',
        '',
        '-- CHECK: status must be queued, running, done or failed',
        "INSERT INTO jobs (user_id, type, input, status) VALUES (1, 'prime_count', '{}', 'finished');",
        '',
        '-- FOREIGN KEY: there is no user 99',
        "INSERT INTO jobs (user_id, type, input) VALUES (99, 'prime_count', '{}');",
        '',
        '-- UNIQUE: this email is already taken',
        "INSERT INTO users (name, email) VALUES ('Copy', 'demo@example.com');"
      ].join('\n') },
      { name: 'Report: jobs per status (GROUP BY)', text: [
        'SELECT status, COUNT(*) AS jobs',
        'FROM jobs',
        'GROUP BY status',
        'ORDER BY jobs DESC;'
      ].join('\n') }
    ],
    react: [
      { name: 'Mini Pulse with fake live updates', text: [
        'function App() {',
        '  const [jobs, setJobs] = useState([',
        "    { id: 2, status: 'running' },",
        "    { id: 1, status: 'done' },",
        '  ]);',
        '',
        '  // Pretend server events: every second, move each job one step forward',
        '  useEffect(() => {',
        "    const order = ['queued', 'running', 'done'];",
        '    const timer = setInterval(() => {',
        '      setJobs((prev) => prev.map((j) =>',
        "        j.status === 'done' ? j : { ...j, status: order[order.indexOf(j.status) + 1] }",
        '      ));',
        '    }, 1000);',
        '    return () => clearInterval(timer); // cleanup, like es.close()',
        '  }, []);',
        '',
        '  function addJob() {',
        "    setJobs((prev) => [{ id: prev.length + 1, status: 'queued' }, ...prev]);",
        '  }',
        '',
        "  const colours = { queued: '#e5e7eb', running: '#fde68a', done: '#a7f3d0' };",
        '',
        '  return (',
        "    <main style={{ padding: 16 }}>",
        '      <h2>Mini Pulse</h2>',
        '      <button onClick={addJob}>Add job</button>',
        "      <ul style={{ listStyle: 'none', padding: 0 }}>",
        '        {jobs.map((j) => (',
        "          <li key={j.id} style={{ margin: '6px 0' }}>",
        '            Job #{j.id}{\' \'}',
        "            <b style={{ background: colours[j.status], padding: '2px 8px', borderRadius: 99 }}>{j.status}</b>",
        '          </li>',
        '        ))}',
        '      </ul>',
        '    </main>',
        '  );',
        '}'
      ].join('\n') }
    ]
  };

  var START = {
    js: EXTRA.js[0].text,
    ts: EXTRA.ts[0].text,
    py: EXTRA.py[1].text,
    sql: '-- Load "db/schema.sql" from the Examples menu, then try your own queries.\nSELECT sqlite_version() AS sqlite;',
    react: EXTRA.react[0].text,
    notes: [
      '# My notes',
      '',
      'Write the answers in your own words. They are saved in this browser.',
      '',
      '## Event loop vs threads',
      '',
      '## Async vs parallel',
      '',
      '## When to use processes',
      '',
      '## What each table is for',
      '',
      '## Why the webhook needs a token',
      ''
    ].join('\n')
  };

  /* Which worksheet code blocks can run here */
  function langFor(label, text) {
    if (/\.sql\b/.test(label)) return 'sql';
    if (/\.py\b/.test(label)) return /fastapi|__file__|TestClient/.test(text) ? null : 'py';
    if (/\.mjs\b/.test(label)) return null;
    if (/\.js\b/.test(label)) return 'js';
    if (/\.tsx\b/.test(label)) return null;
    if (/\.ts\b/.test(label)) return /^\s*import\s/m.test(text) ? null : 'ts';
    return null;
  }

  var FROM_SHEET = { js: [], ts: [], py: [], sql: [], react: [], notes: [] };
  var saved = store.get('pulse-ws-v1', {});
  var W = {
    lang: LANGS[saved.lang] ? saved.lang : 'js',
    code: saved.code || {},
    cm: null, docs: {}, fallback: null,
    js: null, jsKill: null, jsStart: 0,
    py: null, pyReady: false, pyBusy: false,
    SQL: null, db: null,
    tsLibs: null
  };

  var el = {
    ws: $('#ws'), tabs: $('#wsTabs'), ex: $('#wsExamples'), run: $('#wsRun'), stop: $('#wsStop'),
    check: $('#wsCheck'), reset: $('#wsReset'), clear: $('#wsClear'), editor: $('#wsEditor'),
    out: $('#wsOut'), status: $('#wsStatus'), frame: $('#wsFrame'), toggle: $('#wsToggle'),
    close: $('#wsClose'), resize: $('#wsResize')
  };

  /* ---------- output ---------- */
  function print(type, text) {
    var empty = $('.empty', el.out); if (empty) empty.remove();
    var line = document.createElement('div');
    line.className = 'ln ' + type;
    line.textContent = text;
    el.out.appendChild(line);
    el.out.scrollTop = el.out.scrollHeight;
  }
  function clearOut(msg) {
    el.out.replaceChildren();
    if (msg) { var p = document.createElement('div'); p.className = 'empty'; p.textContent = msg; el.out.appendChild(p); }
  }
  function status(text, kind) { el.status.textContent = text; el.status.className = 'ws-status ' + (kind || ''); }
  function printTable(columns, rows) {
    var empty = $('.empty', el.out); if (empty) empty.remove();
    var wrap = document.createElement('div'); wrap.className = 'tbl';
    var t = document.createElement('table');
    var tr = document.createElement('tr');
    columns.forEach(function (c) { var th = document.createElement('th'); th.textContent = c; tr.appendChild(th); });
    var thead = document.createElement('thead'); thead.appendChild(tr); t.appendChild(thead);
    var tb = document.createElement('tbody');
    rows.forEach(function (r) {
      var row = document.createElement('tr');
      r.forEach(function (v) {
        var td = document.createElement('td');
        if (v === null) { td.textContent = 'NULL'; td.className = 'null'; } else td.textContent = String(v);
        row.appendChild(td);
      });
      tb.appendChild(row);
    });
    t.appendChild(tb); wrap.appendChild(t); el.out.appendChild(wrap);
    el.out.scrollTop = el.out.scrollHeight;
  }

  /* ---------- editor ---------- */
  function getCode() {
    if (W.cm) return W.cm.getValue();
    return W.fallback.value;
  }
  function setCode(text) {
    if (W.cm) { W.cm.setValue(text); W.cm.focus(); }
    else { W.fallback.value = text; W.code[W.lang] = text; save(); }
  }
  var saveTimer = null;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      if (W.cm) ORDER.forEach(function (k) { if (W.docs[k]) W.code[k] = W.docs[k].getValue(); });
      store.set('pulse-ws-v1', { lang: W.lang, code: W.code, open: document.body.classList.contains('ws-open'), width: W.width || null });
    }, 300);
  }

  function initEditor() {
    if (window.CodeMirror) {
      ORDER.forEach(function (k) {
        W.docs[k] = CodeMirror.Doc(W.code[k] != null ? W.code[k] : START[k], LANGS[k].mode);
      });
      W.cm = CodeMirror(el.editor, {
        value: W.docs[W.lang],
        lineNumbers: true, matchBrackets: true, autoCloseBrackets: true,
        indentUnit: LANGS[W.lang].indent, tabSize: 4, lineWrapping: false,
        extraKeys: {
          'Ctrl-Enter': function () { run(); },
          'Cmd-Enter': function () { run(); },
          Tab: function (cm) {
            if (cm.somethingSelected()) cm.indentSelection('add');
            else cm.replaceSelection(' '.repeat(cm.getOption('indentUnit')), 'end');
          },
          'Shift-Tab': function (cm) { cm.indentSelection('subtract'); }
        }
      });
      W.cm.on('change', save);
    } else {
      // CodeMirror did not load: plain textarea fallback
      W.fallback = document.createElement('textarea');
      W.fallback.className = 'fallback'; W.fallback.spellcheck = false; W.fallback.id = 'wsFallback';
      W.fallback.value = W.code[W.lang] != null ? W.code[W.lang] : START[W.lang];
      W.fallback.addEventListener('input', function () { W.code[W.lang] = W.fallback.value; save(); });
      W.fallback.addEventListener('keydown', function (e) {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); run(); }
      });
      el.editor.appendChild(W.fallback);
    }
  }

  /* ---------- tabs and toolbar ---------- */
  ORDER.forEach(function (k) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'ws-tab'; b.setAttribute('role', 'tab'); b.dataset.lang = k; b.textContent = LANGS[k].label;
    b.addEventListener('click', function () { setLang(k); });
    el.tabs.appendChild(b);
  });

  function buildExamples() {
    var k = W.lang;
    el.ex.replaceChildren();
    var first = document.createElement('option'); first.value = ''; first.textContent = 'Load an example…'; el.ex.appendChild(first);
    function group(label, list, prefix) {
      if (!list.length) return;
      var g = document.createElement('optgroup'); g.label = label;
      list.forEach(function (item, i) {
        var o = document.createElement('option'); o.value = prefix + i; o.textContent = item.name; g.appendChild(o);
      });
      el.ex.appendChild(g);
    }
    group('From the worksheet', FROM_SHEET[k], 's');
    group('Extra experiments', EXTRA[k] || [], 'x');
    el.ex.hidden = k === 'notes';
  }
  el.ex.addEventListener('change', function () {
    var v = el.ex.value; if (!v) return;
    var list = v[0] === 's' ? FROM_SHEET[W.lang] : EXTRA[W.lang];
    var item = list[Number(v.slice(1))];
    if (item) { setCode(item.text); status('Loaded “' + item.name + '”. Press Run.'); }
    el.ex.value = '';
  });

  function setLang(k) {
    if (!LANGS[k]) return;
    if (!W.cm && W.fallback) { W.code[W.lang] = W.fallback.value; W.fallback.value = W.code[k] != null ? W.code[k] : START[k]; }
    W.lang = k;
    if (W.cm) {
      if (W.cm.getDoc() !== W.docs[k]) W.cm.swapDoc(W.docs[k]);
      W.cm.setOption('indentUnit', LANGS[k].indent);
      setTimeout(function () { W.cm.refresh(); }, 0);
    }
    $$('.ws-tab', el.tabs).forEach(function (b) { b.setAttribute('aria-selected', String(b.dataset.lang === k)); });
    el.check.hidden = k !== 'ts';
    el.reset.hidden = k !== 'sql';
    el.run.hidden = el.stop.hidden = el.clear.hidden = k === 'notes';
    el.frame.hidden = k !== 'react';
    buildExamples();
    if (k === 'notes') { clearOut('Notes are saved in this browser as you type.'); status('Notes'); }
    else if (k === 'py' && !W.pyReady) { clearOut('Press Run. The first run downloads Python (about 10 MB), so it takes a few seconds.'); status('Ready'); }
    else if (k === 'react') { clearOut('Press Run to render your App component above. console.log output appears here.'); status('Ready'); }
    else if (k === 'sql') { clearOut('Load “db/schema.sql” from the examples and press Run to create the tables. The database stays between runs until you press Reset DB.'); status(W.db ? 'Database ready' : 'Ready'); }
    else { clearOut('Press Run or Ctrl+Enter. Output appears here.'); status('Ready'); }
    save();
  }

  function run() {
    var k = W.lang, code = getCode();
    if (k === 'notes') return;
    clearOut();
    if (k === 'js') return runJS(code);
    if (k === 'ts') return runTS(code);
    if (k === 'py') return runPy(code);
    if (k === 'sql') return runSQL(code);
    if (k === 'react') return runReact(code);
  }
  function stop() {
    var k = W.lang;
    if (k === 'js' || k === 'ts') stopJS('Stopped.');
    if (k === 'py') stopPy();
    if (k === 'react') { el.frame.srcdoc = ''; status('Stopped'); }
    if (k === 'sql') status('Nothing to stop');
  }
  el.run.addEventListener('click', run);
  el.stop.addEventListener('click', stop);
  el.clear.addEventListener('click', function () { clearOut(); status('Cleared'); });
  el.check.addEventListener('click', function () { clearOut(); checkTypes(getCode()); });
  el.reset.addEventListener('click', function () {
    if (!W.SQL) { status('Nothing to reset yet'); return; }
    newDb(); clearOut(); print('info', 'Database cleared. Run db/schema.sql again to recreate the tables.'); status('Fresh database', 'ok');
  });

  /* ---------- JavaScript (Web Worker) ---------- */
  var JS_PRELUDE = [
    "const __fmt = (v) => { if (typeof v === 'string') return v; if (v instanceof Error) return v.stack || String(v); if (typeof v === 'function') return v.toString();",
    "  try { const s = JSON.stringify(v, (k, x) => typeof x === 'bigint' ? x + 'n' : (x instanceof Map ? Object.fromEntries(x) : x instanceof Set ? [...x] : x), 2); return s === undefined ? String(v) : s; } catch (e) { return String(v); } };",
    "const __send = (type, args) => postMessage({ type, text: args.map(__fmt).join(' ') });",
    'const __labels = {};',
    "self.console = { log: (...a) => __send('log', a), info: (...a) => __send('log', a), debug: (...a) => __send('log', a), table: (...a) => __send('log', a),",
    "  warn: (...a) => __send('warn', a), error: (...a) => __send('error', a),",
    "  time: (l = 'default') => { __labels[l] = performance.now(); },",
    "  timeEnd: (l = 'default') => __send('log', [l + ': ' + (performance.now() - (__labels[l] ?? performance.now())).toFixed(1) + ' ms']) };",
    "self.process = { exit: () => { postMessage({ type: 'exit' }); close(); }, env: {}, argv: [], platform: 'browser' };",
    'let __main = false; const __live = new Set(); let __workers = 0;',
    'const __st = setTimeout, __si = setInterval, __ct = clearTimeout, __ci = clearInterval;',
    "const __check = () => __st(() => { if (__main && __live.size === 0 && __workers === 0) postMessage({ type: 'idle' }); }, 0);",
    'self.setTimeout = (fn, ms, ...a) => { const id = __st(() => { __live.delete(id); try { fn(...a); } finally { __check(); } }, ms); __live.add(id); return id; };',
    'self.clearTimeout = (id) => { __ct(id); __live.delete(id); __check(); };',
    'self.setInterval = (fn, ms, ...a) => { const id = __si(fn, ms, ...a); __live.add(id); return id; };',
    'self.clearInterval = (id) => { __ci(id); __live.delete(id); __check(); };',
    'if (self.Worker) { const __W = self.Worker; self.Worker = class extends __W { constructor(...a) { super(...a); __workers++; } terminate() { super.terminate(); __workers--; __check(); } }; }',
    "self.addEventListener('error', (e) => { e.preventDefault(); __send('error', [e.message]); });",
    "self.addEventListener('unhandledrejection', (e) => { e.preventDefault(); __send('error', ['Unhandled promise rejection: ' + __fmt(e.reason)]); });"
  ].join('\n');

  function stopJS(msg) {
    clearTimeout(W.jsKill);
    if (W.js) { W.js.terminate(); W.js = null; if (msg) print('info', msg); status('Stopped'); }
  }
  function runJS(src) {
    stopJS();
    var body = JS_PRELUDE + '\n;(async () => {\n' + src + '\n})().catch((e) => __send("error", [e])).finally(() => { __main = true; __check(); });\n';
    var url = URL.createObjectURL(new Blob([body], { type: 'text/javascript' }));
    var w;
    try { w = new Worker(url); } catch (e) { print('error', e.message); status('Error', 'err'); return; }
    setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
    W.js = w; W.jsStart = performance.now();
    status('Running… (Stop ends it)', 'busy');
    var errored = false;
    w.onmessage = function (e) {
      var m = e.data, ms = Math.round(performance.now() - W.jsStart);
      if (m.type === 'idle' || m.type === 'exit') {
        if (m.type === 'exit') print('info', 'process.exit() called after ' + ms + ' ms');
        w.terminate(); if (W.js === w) W.js = null; clearTimeout(W.jsKill);
        status(errored ? 'Finished with errors' : 'Finished in ' + ms + ' ms', errored ? 'err' : 'ok');
        return;
      }
      if (m.type === 'error') errored = true;
      print(m.type, m.text);
    };
    w.onerror = function (e) {
      e.preventDefault(); errored = true;
      var line = e.lineno ? ' (line ' + Math.max(1, e.lineno - JS_PRELUDE.split('\n').length - 2) + ')' : '';
      print('error', (e.message || 'Script error') + line);
      w.terminate(); if (W.js === w) W.js = null; status('Error', 'err');
    };
    W.jsKill = setTimeout(function () { if (W.js === w) stopJS('Stopped automatically after 60 seconds.'); }, 60000);
  }

  /* ---------- TypeScript ---------- */
  function ensureTS() { return loadScript(URLS.ts); }
  function runTS(src) {
    status('Loading TypeScript…', 'busy');
    ensureTS().then(function () {
      var out = ts.transpileModule(src, {
        compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
        reportDiagnostics: true
      });
      if (out.diagnostics && out.diagnostics.length) {
        out.diagnostics.forEach(function (d) { print('error', fmtDiag(d)); });
        status('Syntax error', 'err');
        return;
      }
      runJS('const exports = {}; const module = { exports };\n' + out.outputText);
    }).catch(function (e) { print('error', e.message); status('Error', 'err'); });
  }
  function fmtDiag(d) {
    var msg = ts.flattenDiagnosticMessageText(d.messageText, '\n');
    if (d.file && d.start != null) {
      var p = d.file.getLineAndCharacterOfPosition(d.start);
      return 'Line ' + (p.line + 1) + ':' + (p.character + 1) + '  ' + msg + '  (TS' + d.code + ')';
    }
    return msg;
  }
  var TS_LIBS = ['es5', 'es2015.core', 'es2015.collection', 'es2015.iterable', 'es2015.generator', 'es2015.promise',
    'es2015.proxy', 'es2015.reflect', 'es2015.symbol', 'es2015.symbol.wellknown', 'es2016.array.include',
    'es2017.object', 'es2017.string', 'es2018.promise', 'es2019.array', 'es2019.object', 'es2020.string',
    'es2021.string', 'es2022.array', 'es2022.object'];
  var TS_GLOBALS = [
    'declare var console: { log(...a: any[]): void; info(...a: any[]): void; warn(...a: any[]): void; error(...a: any[]): void; table(...a: any[]): void; time(label?: string): void; timeEnd(label?: string): void };',
    'declare function setTimeout(fn: (...a: any[]) => void, ms?: number, ...a: any[]): number;',
    'declare function clearTimeout(id?: number): void;',
    'declare function setInterval(fn: (...a: any[]) => void, ms?: number, ...a: any[]): number;',
    'declare function clearInterval(id?: number): void;',
    'declare var performance: { now(): number };',
    'declare var process: { exit(code?: number): never; env: Record<string, string | undefined> };',
    'declare var exports: any; declare var module: any;'
  ].join('\n');
  function checkTypes(src) {
    status('Checking types…', 'busy');
    ensureTS().then(function () {
      if (!W.tsLibs) {
        W.tsLibs = Promise.all(TS_LIBS.map(function (n) {
          return fetch(URLS.tsLib + 'lib.' + n + '.d.ts').then(function (r) {
            if (!r.ok) throw new Error('Could not download lib.' + n + '.d.ts');
            return r.text();
          }).then(function (t) { return ['lib.' + n + '.d.ts', t]; });
        })).catch(function (e) { W.tsLibs = null; throw e; });
      }
      return W.tsLibs;
    }).then(function (libs) {
      var files = { 'main.ts': src, 'globals.d.ts': TS_GLOBALS };
      libs.forEach(function (p) { files[p[0]] = p[1]; });
      var opts = { noLib: true, strict: true, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, noEmit: true, types: [] };
      var cache = W.tsSf || (W.tsSf = {});
      var host = {
        getSourceFile: function (f, v) {
          if (files[f] == null) return undefined;
          if (f !== 'main.ts' && cache[f]) return cache[f];
          var sf = ts.createSourceFile(f, files[f], v);
          if (f !== 'main.ts') cache[f] = sf;
          return sf;
        },
        getDefaultLibFileName: function () { return 'lib.es5.d.ts'; },
        writeFile: function () {}, getCurrentDirectory: function () { return '/'; },
        getDirectories: function () { return []; }, fileExists: function (f) { return files[f] != null; },
        readFile: function (f) { return files[f]; }, getCanonicalFileName: function (f) { return f; },
        useCaseSensitiveFileNames: function () { return true; }, getNewLine: function () { return '\n'; }
      };
      var program = ts.createProgram(Object.keys(files), opts, host);
      var diags = ts.getPreEmitDiagnostics(program).filter(function (d) { return d.file && d.file.fileName === 'main.ts'; });
      if (!diags.length) { print('ok', 'No type errors. ✓'); status('Types OK', 'ok'); return; }
      diags.forEach(function (d) { print('error', fmtDiag(d)); });
      status(diags.length + ' type error' + (diags.length > 1 ? 's' : ''), 'err');
    }).catch(function (e) { print('error', e.message); status('Error', 'err'); });
  }

  /* ---------- Python (Pyodide in a worker) ---------- */
  function pyWorkerMain() {
    var py, ready;
    var PRE = [
      'import asyncio',
      '_pending = []',
      'def _run(coro, **kw):',
      '    _pending.append(asyncio.ensure_future(coro))',
      'asyncio.run = _run',
      'async def _drain():',
      '    while _pending:',
      '        await _pending.pop(0)'
    ].join('\n');
    self.onmessage = async function (e) {
      var m = e.data;
      if (m.init) {
        importScripts(m.init + 'pyodide.js');
        ready = (async function () {
          py = await loadPyodide({ indexURL: m.init });
          py.setStdout({ batched: function (s) { postMessage({ type: 'log', text: s }); } });
          py.setStderr({ batched: function (s) { postMessage({ type: 'error', text: s }); } });
          await py.runPythonAsync(PRE);
          postMessage({ type: 'ready' });
        })().catch(function (err) { postMessage({ type: 'fatal', text: String(err && err.message || err) }); });
        return;
      }
      await ready;
      var t0 = performance.now(), ok = true;
      try {
        await py.loadPackagesFromImports(m.code, { messageCallback: function (s) { if (/^Loading|^Loaded/.test(s)) postMessage({ type: 'info', text: s }); } });
        var g = py.globals.get('dict')();
        g.set('__name__', '__main__');
        await py.runPythonAsync(m.code, { globals: g });
        await py.runPythonAsync('await _drain()');
        g.destroy();
      } catch (err) {
        ok = false;
        try { py.runPython('_pending.clear()'); } catch (e2) {}
        var text = String(err && err.message || err);
        var at = text.indexOf('File "<exec>"');
        if (at > -1) text = 'Traceback (most recent call last):\n  ' + text.slice(at);
        postMessage({ type: 'error', text: text });
      }
      postMessage({ type: 'done', ok: ok, ms: Math.round(performance.now() - t0) });
    };
  }
  function startPy() {
    if (W.py) return;
    var url = URL.createObjectURL(new Blob(['(' + pyWorkerMain.toString() + ')()'], { type: 'text/javascript' }));
    W.py = new Worker(url);
    W.pyReady = false;
    W.py.onmessage = function (e) {
      var m = e.data;
      if (m.type === 'ready') { W.pyReady = true; if (!W.pyBusy) status('Python ready', 'ok'); return; }
      if (m.type === 'fatal') { print('error', 'Python could not start: ' + m.text); status('Error', 'err'); stopPy(true); return; }
      if (m.type === 'done') { W.pyBusy = false; status(m.ok ? 'Finished in ' + m.ms + ' ms' : 'Finished with errors', m.ok ? 'ok' : 'err'); return; }
      print(m.type, m.text);
    };
    W.py.onerror = function (e) { e.preventDefault(); print('error', e.message || 'Python worker error'); status('Error', 'err'); };
    W.py.postMessage({ init: URLS.pyodide });
  }
  function stopPy(silent) {
    if (W.py) { W.py.terminate(); W.py = null; W.pyReady = false; W.pyBusy = false; if (!silent) { print('info', 'Stopped. Python restarts on the next run.'); status('Stopped'); } }
  }
  function runPy(src) {
    if (/ThreadPoolExecutor|ProcessPoolExecutor|import threading|multiprocessing/.test(src)) {
      print('info', 'Note: Python in the browser runs on a single thread, so threads and processes cannot start here. Run this file on your PC to see the real timings.');
    }
    if (W.pyBusy) { stopPy(true); }
    startPy();
    W.pyBusy = true;
    status(W.pyReady ? 'Running…' : 'Starting Python (first run downloads about 10 MB)…', 'busy');
    W.py.postMessage({ code: src });
  }

  /* ---------- SQL (sql.js) ---------- */
  function newDb() {
    if (W.db) W.db.close();
    W.db = new W.SQL.Database();
    W.db.run('PRAGMA foreign_keys = ON;');
  }
  function ensureSQL() {
    if (W.SQL) return Promise.resolve();
    status('Loading SQLite…', 'busy');
    return loadScript(URLS.sql + 'sql-wasm.js').then(function () {
      return initSqlJs({ locateFile: function (f) { return URLS.sql + f; } });
    }).then(function (SQL) { W.SQL = SQL; newDb(); });
  }
  function tableExists(name) {
    try { return W.db.exec("SELECT 1 FROM sqlite_master WHERE type='table' AND name='" + name + "'").length > 0; } catch (e) { return false; }
  }
  function runSQL(src) {
    ensureSQL().then(function () {
      if (/create\s+table\s+users\b/i.test(src) && tableExists('users')) {
        newDb();
        print('info', 'Started a fresh database for this schema.');
      }
      var t0 = performance.now(), ran = 0, tables = 0, errors = 0, changed = 0;
      function tip(msg) {
        if (/no such table/.test(msg)) print('info', 'Tip: load “db/schema.sql” from the examples and run it first.');
        if (/already exists/.test(msg)) print('info', 'Tip: press Reset DB to start again.');
      }
      try {
        // Run each statement on its own so one refusal does not hide the next
        var it = W.db.iterateStatements(src);
        for (var stmt = it.next(); !stmt.done; stmt = it.next()) {
          var s = stmt.value;
          var text = s.getSQL().replace(/^(\s*--[^\n]*(\n|$))*/, '').trim().split('\n')[0];
          try {
            var cols = s.getColumnNames(), rows = [];
            while (s.step()) rows.push(s.get());
            ran++;
            if (cols.length) { printTable(cols, rows); tables++; } else changed += W.db.getRowsModified();
          } catch (e) {
            errors++;
            print('error', e.message + '\n  in: ' + text);
            tip(e.message);
          } finally { s.free(); }
        }
      } catch (e) {
        errors++;
        print('error', e.message);
        tip(e.message);
      }
      if (!tables && ran) print('ok', 'Done. ' + ran + ' statement' + (ran === 1 ? '' : 's') + ' ran, ' + changed + ' row' + (changed === 1 ? '' : 's') + ' changed.');
      status(errors ? errors + ' statement' + (errors === 1 ? ' was' : 's were') + ' refused' : 'Finished in ' + Math.round(performance.now() - t0) + ' ms', errors ? 'err' : 'ok');
    }).catch(function (e) { print('error', e.message); status('Error', 'err'); });
  }

  /* ---------- React (Babel + sandboxed iframe) ---------- */
  window.addEventListener('message', function (e) {
    if (e.source !== el.frame.contentWindow || !e.data || !e.data.__ws) return;
    print(e.data.type, e.data.text);
    if (e.data.type === 'error') status('Error in your component', 'err');
  });
  function runReact(src) {
    status('Loading the JSX compiler…', 'busy');
    loadScript(URLS.babel).then(function () {
      var cleaned = src
        .replace(/^\s*import\s[^\n]*$/gm, '')
        .replace(/export\s+default\s+/g, '')
        .replace(/^\s*export\s+/gm, '');
      var compiled;
      try {
        compiled = Babel.transform(cleaned, {
          presets: [['react'], ['typescript', { isTSX: true, allExtensions: true }]],
          filename: 'App.tsx'
        }).code;
      } catch (err) {
        print('error', err.message); status('Syntax error', 'err'); return;
      }
      var bridge = '(function () {' +
        'var fmt = function (a) { try { return typeof a === "string" ? a : (a instanceof Error ? a.message : JSON.stringify(a)); } catch (e) { return String(a); } };' +
        'var send = function (type, args) { parent.postMessage({ __ws: 1, type: type, text: Array.prototype.map.call(args, fmt).join(" ") }, "*"); };' +
        'console.log = function () { send("log", arguments); }; console.info = console.log;' +
        'console.warn = function () { send("warn", arguments); };' +
        'console.error = function () { send("error", arguments); };' +
        'window.addEventListener("error", function (e) { send("error", [e.message]); });' +
        '})();';
      var setup = '["useState","useEffect","useRef","useMemo","useCallback","useReducer","useContext","createContext","Fragment"].forEach(function (k) { window[k] = React[k]; });';
      var html = '<!doctype html><html><head><meta charset="utf-8">' +
        '<style>body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;color:#1d2a23;background:#fff;font-size:15px}button{font:inherit;padding:6px 12px;cursor:pointer}</style></head>' +
        '<body><div id="root"></div>' +
        '<script>' + bridge + '<\/script>' +
        '<script src="' + URLS.react + '"><\/script><script src="' + URLS.reactDom + '"><\/script>' +
        '<script>' + setup + '<\/script>' +
        '<script>\n' + compiled.replace(/<\/script/gi, '<\\/script') + '\n<\/script>' +
        '<script>try { if (typeof App !== "function") throw new Error("Define a component called App, for example: function App() { return <h1>Hi</h1>; }"); ReactDOM.createRoot(document.getElementById("root")).render(React.createElement(App)); } catch (e) { console.error(e.message); }<\/script>' +
        '</body></html>';
      el.frame.hidden = false;
      el.frame.srcdoc = html;
      status('Rendered', 'ok');
    }).catch(function (e) { print('error', e.message); status('Error', 'err'); });
  }

  /* ---------- Try it buttons on worksheet code blocks ---------- */
  $$('.code').forEach(function (wrap) {
    var label = wrap.dataset.label || '';
    var codeEl = $('code', wrap), copy = $('.code-head .copy', wrap);
    if (!codeEl || !copy) return;
    var text = codeEl.textContent, lang = langFor(label, text);
    if (!lang) return;
    FROM_SHEET[lang].push({ name: label.replace(/\s*\(.*\)\s*$/, ''), text: text });
    var btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'try'; btn.textContent = 'Try it ▸';
    btn.title = 'Open this in the workspace and run it';
    btn.addEventListener('click', function () {
      openWS(true);
      setLang(lang);
      setCode(text);
      run();
    });
    copy.before(btn);
  });

  /* ---------- open / close / resize ---------- */
  function openWS(open) {
    document.body.classList.toggle('ws-open', open);
    el.toggle.setAttribute('aria-pressed', String(open));
    el.toggle.title = open ? 'Hide the workspace' : 'Show the workspace';
    if (open && W.cm) setTimeout(function () { W.cm.refresh(); }, 0);
    save();
  }
  el.toggle.addEventListener('click', function () { openWS(!document.body.classList.contains('ws-open')); });
  el.close.addEventListener('click', function () { openWS(false); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && innerWidth < 1000 && document.body.classList.contains('ws-open')) openWS(false);
  });

  if (saved.width) { W.width = saved.width; document.documentElement.style.setProperty('--ws-w', saved.width + 'px'); }
  el.resize.addEventListener('pointerdown', function (e) {
    e.preventDefault();
    el.resize.classList.add('drag');
    el.resize.setPointerCapture(e.pointerId);
    function move(ev) {
      var w = Math.round(Math.min(Math.max(innerWidth - ev.clientX, 340), innerWidth * 0.7));
      W.width = w;
      document.documentElement.style.setProperty('--ws-w', w + 'px');
    }
    function up() {
      el.resize.classList.remove('drag');
      el.resize.removeEventListener('pointermove', move);
      el.resize.removeEventListener('pointerup', up);
      if (W.cm) W.cm.refresh();
      save();
    }
    el.resize.addEventListener('pointermove', move);
    el.resize.addEventListener('pointerup', up);
  });

  /* ---------- start ---------- */
  initEditor();
  setLang(W.lang);
  openWS(saved.open != null ? saved.open : innerWidth >= 1000);
})();
