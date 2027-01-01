// Loaded only by the loopback preview. Adapters read an explicit list of labels,
// never page URLs, form values, local storage or audio. Screenshots are opt-in.
(() => {
  const project = document.currentScript.dataset.project;
  const {version, adapter: enabled} = document.currentScript.dataset;
  const adapter = enabled === '1' && window.geniePreview?.version === 1
    ? window.geniePreview : null;

  function capture() {
    const context = { opened: new Date().toISOString(), viewport: innerWidth + '×' + innerHeight };
    try {
      for (const [key, value] of Object.entries(adapter?.context?.() ?? {})) {
        if (Object.keys(context).length === 16) break;
        if (!/^[a-zA-Z]+$/.test(key) || key in context) continue;
        if (['string', 'number', 'boolean'].includes(typeof value)) {
          // Count Unicode code points as the server does, even at an emoji boundary.
          context[key] = Array.from(String(value)).slice(0, 320).join('')
            .replace(/[\uD800-\uDFFF]/gu, '\uFFFD');
        }
      }
    } catch {
      // An unavailable app label must never block a typed note.
    }
    return context;
  }

  const host = document.createElement('aside');
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `
    <style>
      :host { all: initial; position: fixed; z-index: 2147483647; top: 82px; right: 24px;
        color: #fff8e7; font: 14px/1.4 system-ui, sans-serif; }
      * { box-sizing: border-box; }
      [hidden] { display: none !important; }
      button { color: inherit; cursor: pointer; background: none; font: inherit; font-weight: 600;
        display: inline-flex; align-items: center; justify-content: center; gap: 7px;
        padding: 9px 12px; border: 1px solid #f2cf8e55; border-radius: 10px; }
      button:disabled { opacity: .56; cursor: default; }
      button:hover:enabled { filter: brightness(1.2); background-color: #344b40; }
      button:focus-visible, textarea:focus { outline: 2px solid #f2cf8e; outline-offset: 2px; }
      #launch, form, #queue, #tray, #attention, #comparison { background: #192820f7; border: 1px solid #d6ba7b94;
        box-shadow: 0 3px 16px #10161040; border-radius: 18px; }
      #launch { border-radius: 30px; font-size: 13px; }
      #launch:hover { background: #344b40; }
      kbd { color: #f2cf8e; font: 600 11px system-ui; border: 1px solid #f2cf8e64;
        border-radius: 4px; padding: 0 4px; }
      svg { width: 17px; height: 17px; color: #f2cf8e; }
      form, #tray, #comparison { padding: 16px; margin: 0; width: min(336px, 100vw - 24px);
        max-height: calc(100dvh - 98px); overflow: auto; }
      header, footer { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
      strong { font-size: 17px; }
      #close { font: 22px/1 system-ui; border: 0; padding: 3px 6px; }
      #where { overflow-wrap:anywhere; max-height:6em; overflow:auto; color: #f2cf8e; font-size: 12px; margin: 2px 0 12px; }
      textarea { display: block; color: inherit; background: #0f1c17; width: 100%; padding: 12px;
        border: 1px solid #ffe0a352; font: 15px/1.45 system-ui; border-radius: 9px; min-height: 90px;
        resize: vertical; user-select: text; }
      textarea::placeholder { color: #acb7af; }
      #status { font-size: 12px; color: #c5cfbf; margin: 11px 0; }
      #snapshot { font-size: 13px; margin-top: 10px; padding: 7px 10px; }
      #picture img, #comparison img { display: block; width: 100%; max-height: 185px; object-fit: contain; margin: 9px 0; }
      #picture a, article a { color: #f2cf8e; }
      #picture footer, article a { font-size: 12px; }
      article a { display: block; margin: 6px 0; }
      #status[data-error] { color: #ffbc9d; }
      #voice[aria-pressed=true] { color: #ffc1ad; border-color: #ffab91; }
      #save { background: #f2cf8e; color: #192820; }
      #save:enabled:hover { background: #ffe1ac; }
      @media(max-width:750px), (max-height:530px) {
        :host { right: 12px; top: 62px; }
        #launch { padding: 9px; }
        form, #tray { max-height: calc(100dvh - 74px); }
        kbd { display:none; }
        textarea { font-size:16px; }
      }
      #bar { display:flex; justify-content:flex-end; gap:6px; }
      #queue { border-radius:30px; font-size:13px; color:#ffda92; }
      #attention { background:#f2cf8e; color:#192820; border-radius:30px; font-size:13px; }
      #attention.alert { background:#783c25; color:white; }
      #question { overflow-wrap:anywhere; margin:12px 0 }
      #question p { margin:0 0 8px }
      #question small, #items .prompt { color:#f2cf8e; font-size:13px }
      #items .prompt { margin:8px 0; font-weight:600 }
      .actions { display:flex; flex-wrap:wrap; gap:6px; margin-top:10px }
      .actions button { padding:7px 10px; font-size:13px; overflow-wrap:anywhere; max-width:100% }
      .actions button.primary, #comparison [aria-pressed=true] { background:#f2cf8e; color:#192820 }
      #items details { margin-top:10px; font-size:12px; color:#ddd9c7 }
      #items summary { color:#f2cf8e; cursor:pointer }
      #items details p { margin:7px 0 0 }
      #items .report summary { overflow:hidden; white-space:nowrap; text-overflow:ellipsis }
      #items .report[open] summary { white-space:normal }
      #items .report[open] summary span { display:none }
      #comparison { width:min(520px,100vw - 32px); background:#192820; }
      #comparison img { max-height:48dvh }
      #comparison header button { padding:5px 9px }
      #comparison p { font-size:13px; margin-bottom:0 }
      #comparison[data-live] { padding:7px; width:auto; }
      #comparison[data-live] strong, #comparison[data-live] #evidence { display:none }
      #comparison header { gap:6px; flex-wrap:wrap }
      #comparison[data-live] header { justify-content:flex-end }
      #tray { margin-top:8px; max-height:calc(100dvh - 158px); overscroll-behavior:contain; }
      #tray header { margin-bottom:10px; }
      #hide { padding:3px 9px; }
      #items article { border-top:1px solid #ffffff28; padding:10px 0; font-size:13px; white-space:pre-wrap; overflow-wrap:anywhere; }
      #items b { display:block; color:#f3d397; margin-bottom:4px; }
      #items article[data-state=required] b { color:#ffa388; }
      #items article[data-state=done] b { color:#a5deb3; }
      #items small { display:block; margin-top:6px; color:#ddd9c7; font-size:12px; }
      #revision {border-radius:24px;background:#192820f7;color:#afdeac;font-size:12px}
      #revision[data-reload]{background:#784229;color:#fff}
      #filter{color:inherit;background:#253d32;padding:6px;border:1px solid #dfca944f;border-radius:8px;width:100%;font:inherit}
      #items article[draggable=true]{cursor:grab}
      #items .priority{display:flex;gap:6px;align-items:center;color:#ddd4be;font-size:12px;margin-bottom:4px}
      #items .priority span{flex:1}
      #items article.before{box-shadow:inset 0 3px #efcb89}
      #items article.after{box-shadow:inset 0 -3px #efcb89}
      #items .priority button{padding:1px 9px}
      #queueError{color:#ffbaa1}
      @media(max-width:500px){#bar{max-width:calc(100vw - 24px);flex-wrap:wrap}#bar button{padding:7px 8px}}
      #items time { float:right; font-size:11px; color:#c8cdb9; }
    </style>
    <div id="bar">
    <button id="revision" title="Watching the local build" aria-live="polite">ϟ Live</button>
    <button id="attention" aria-expanded="false" aria-controls="tray" hidden>For you</button>
    <button id="queue" aria-expanded="false" aria-controls="tray">Queue</button>
    <button id="launch" aria-label="Add a local note" aria-keyshortcuts="N" title="Add a local note (N)">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true">
        <path d="M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4M4 16l4 4"/>
      </svg>
      <span id="caption" role="status">Note</span><kbd>N</kbd>
    </button>
    </div>
    <section id="tray" hidden>
      <header><strong>Feedback queue</strong><button id="hide">Close</button></header>
      <select id="filter" aria-label="Filter notes by status">
        <option value="all">All except archived</option>
        <option value="personal">For you</option>
        <option value="open">Open notes</option>
        <option value="working">In progress</option>
        <option value="queued">Queued</option>
        <option value="required">Feedback required</option>
        <option value="done">Done</option>
        <option value="archived">Archived</option>
      </select>
      <div id="queueError" role="status"></div>
      <div id="items"></div>
    </section>
    <section id="comparison" aria-label="Compare screenshot" hidden>
      <header><strong>Compare</strong><button id="viewApp">View app</button><button id="back">Back to queue</button></header>
      <div id="evidence">
        <img alt="Saved screenshot" hidden>
        <div class="actions">
          <button id="before" aria-pressed="true">Saved</button>
          <button id="now" aria-pressed="false">Capture now</button>
          <button id="retake" hidden>Retake</button>
        </div>
        <p role="status"></p>
      </div>
    </section>
    <form hidden aria-label="Local feedback">
      <header><strong>Local note</strong><button type="button" id="close" aria-label="Minimise note" title="Minimise (Esc)">×</button></header>
      <div id="where"></div>
      <div id="question" hidden>
        <p></p><small></small><div class="actions"></div>
      </div>
      <textarea maxlength="4000" rows="4" aria-label="Feedback" placeholder="What did you notice?"></textarea>
      <button type="button" id="snapshot">Take screenshot</button>
      <div hidden id="picture">
        <img alt="Preview screenshot attached to this draft">
        <footer><a id="download">Download JPEG</a>
          <button type="button" id="detach">Remove</button></footer>
      </div>
      <p id="status" role="status"></p>
      <footer>
        <button type="button" id="voice" aria-pressed="false">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
            <rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4M9 22h6"/>
          </svg>
          <span>Dictate</span>
        </button>
        <button id="save" type="submit" disabled>Save note</button>
      </footer>
    </form>`;
  document.body.append(host);
  const $ = (selector) => root.querySelector(selector);
  const form = $('form'),
    input = $('textarea'),
    launch = $('#launch'),
    voice = $('#voice');
  const shortcut = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ Enter' : 'Ctrl Enter';
  const idle = 'Local notes only. Press ' + shortcut + ' to save.';
  const fallback = 'Type here or use your keyboard’s dictation.';
  const speech = window.SpeechRecognition || window.webkitSpeechRecognition;
  const options = { langs: ['en-US'], processLocally: true };
  const supported = speech && 'processLocally' in speech.prototype && speech.available;
  let draft,
    recognition,
    saving = false,
    installing = false,
    timer;
  let installOffered = false;

  function status(text, error = false) {
    $('#status').textContent = text;
    $('#status').toggleAttribute('data-error', error);
  }
  let capturing = false;
  function showContext() {
    const {opened, viewport, ...labels} = draft.context;
    const details = Object.entries(labels).map(([key, value]) => key + ' ' + value);
    $('#where').textContent = [project, viewport, ...details].join(' · ');
  }
  function picture() {
    const src = draft?.image;
    $('#picture').hidden = !src;
    $('#snapshot').textContent = src ? 'Retake screenshot' : 'Take screenshot';
    if (src) {
      $('#picture img').src = $('#download').href = src;
      $('#download').download = project + '-' + draft.id + '.jpg';
    } else {
      $('#picture img').removeAttribute('src');
      $('#download').removeAttribute('href');
    }
  }
  const canCapture = typeof adapter?.capture === 'function';
  $('#detach').onclick = () => {
    delete draft.image;
    picture();
    status(idle);
  };
  // A comparison and a note use the same explicit one-frame adapter. Only
  // the note path attaches an image or reads context.
  function sceneImage() {
    return new Promise((resolve, reject) => {
      let active = true;
      const timeout = setTimeout(() => {
        active = false;
        reject(new Error('No frame available. Reload the local preview and try again.'));
      }, 3000);
      const paint = (scene) => {
        if (!active) return;
        active = false;
        clearTimeout(timeout);
        try {
          const canvas = document.createElement('canvas');
          const factor = Math.min(1, 1920 / Math.max(scene.width, scene.height));
          canvas.width = Math.round(scene.width * factor);
          canvas.height = Math.round(scene.height * factor);
          canvas.getContext('2d').drawImage(scene, 0, 0, canvas.width, canvas.height);
          const src = canvas.toDataURL('image/jpeg', 0.9);
          if (src.length > 2000023 || !src.startsWith('data:image/jpeg;base64,')) throw Error();
          resolve(src);
        } catch {
          reject(new Error('Could not capture the scene. Try a smaller window.'));
        }
      };
      try {
        adapter.capture(paint);
      } catch {
        active = false;
        clearTimeout(timeout);
        reject(new Error('Capture unavailable. You can still send a note.'));
      }
    });
  }
  $('#snapshot').onclick = async () => {
    capturing = true;
    controls();
    status('Capturing the next frame…');
    try {
      draft.image = await sceneImage();
      draft.context = capture();
      showContext();
      picture();
      status('Attached to this draft. Save a note to store it locally.');
    } catch (error) {
      status(error.message, true);
    } finally {
      capturing = false;
      controls();
    }
  };
  function controls() {
    $('#snapshot').disabled = $('#detach').disabled = saving || capturing;
    input.readOnly = saving || !!recognition;
    $('#save').disabled = capturing || input.readOnly || !input.value.trim() || input.value.length > input.maxLength;
    $('#close').disabled = saving || capturing;
    voice.disabled = saving || installing;
    // Never replace a tester’s edits with a stray suggestion click.
    const edited = input.value && !draft?.reply?.choices?.includes(input.value);
    for (const button of $('#question').querySelectorAll('button')) button.disabled = input.readOnly || edited;
  }
  const tray = $('#tray'), queueButton = $('#queue'), attention = $('#attention');
  const revision = $('#revision'), filter = $('#filter');
  let previous = '', checking = false;
  function showQueue(show, view = filter.value) {
    if (view !== filter.value) {
      filter.value = view;
      previous = '';
      tray.scrollTop = 0;
    }
    tray.hidden = !show;
    queueButton.setAttribute('aria-expanded', String(show && view !== 'personal'));
    attention.setAttribute('aria-expanded', String(show && view === 'personal'));
    if (show) updateQueue();
  }
  queueButton.onclick = () => showQueue(tray.hidden || filter.value === 'personal', usualFilter);
  attention.onclick = () => showQueue(tray.hidden || filter.value !== 'personal', 'personal');
  $('#hide').onclick = () => showQueue(false);
  const showBuild = (label, hint, reload = false) => {
    revision.textContent = label;
    revision.title = hint;
    revision.toggleAttribute('data-reload', reload);
  };
  revision.onclick = () => {
    if (!revision.hasAttribute('data-reload')) return showQueue(true);
    if (draft || saving) {
      showQueue(true);
      $('#queueError').textContent = 'Save your draft before reloading.';
      return;
    }
    location.reload();
  };
  function updateBuild(next) {
    if (!next) return;
    if (next === version) showBuild('ϟ Live', 'Watching the local build');
    else showBuild('↻ Reload', 'The build changed. Save any draft first.', true);
  }
  let dragged,
    updating = false;
  const filterKey = 'feedback-filter-' + project;
  try {
    const saved = localStorage.getItem(filterKey) || sessionStorage.getItem(filterKey);
    if ([...filter.options].some(option => option.value === saved)) filter.value = saved;
  } catch {} // The current tab still remembers the selection without storage.
  // A quick visit to For you should leave the regular queue filter intact.
  let usualFilter = filter.value === 'personal' ? 'all' : filter.value;
  filter.onchange = () => {
    if (filter.value !== 'personal') {
      usualFilter = filter.value;
      try { localStorage.setItem(filterKey, usualFilter); } catch {}
    }
    previous = '';
    showQueue(true);
  };
  function reorder(id, target, after) {
    if (id && target && id !== target) changeQueue('move', { id, target, after });
  }
  async function changeQueue(action, data) {
    if (updating) return;
    updating = true;
    try {
      const result = await fetch('/_feedback/' + action, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
        signal: AbortSignal.timeout(5000),
      });
      if (result.status === 409) {
        $('#queueError').textContent = 'This note has changed. Check the latest version.';
        return;
      }
      if (!result.ok) throw Error();
      $('#queueError').textContent = '';
    } catch {
      $('#queueError').textContent = 'Could not update the queue. Try again.';
    } finally {
      updating = false;
      dragged = null;
      previous = '';
      updateQueue();
    }
  }
  function priority(article, row, items) {
    const index = items.indexOf(row);
    const bar = document.createElement('div');
    bar.className = 'priority';
    const caption = document.createElement('span');
    caption.textContent = '⠿  Priority ' + row.priority;
    bar.append(caption);
    for (const dir of [-1, 1]) {
      const b = document.createElement('button');
      b.textContent = dir < 0 ? '↑' : '↓';
      b.title = dir < 0 ? 'Move up' : 'Move down';
      b.disabled = !items[index + dir];
      b.onclick = () => reorder(row.id, items[index + dir].id, dir > 0);
      bar.append(b);
    }
    article.append(bar);
    article.draggable = true;
    article.ondragstart = (e) => {
      dragged = row.id;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', row.id);
    };
    const bottom = (e) => e.clientY > article.getBoundingClientRect().top + article.offsetHeight * 0.5;
    article.ondragover = (e) => {
      if (!dragged || dragged === row.id) return;
      e.preventDefault();
      article.className = bottom(e) ? 'after' : 'before';
    };
    article.ondragleave = () => (article.className = '');
    article.ondragend = () => {
      dragged = null;
    };
    article.ondrop = (e) => {
      e.preventDefault();
      article.className = '';
      reorder(dragged, row.id, bottom(e));
    };
  }
  async function readPrivate(route) {
    const response = await fetch('/_feedback/' + route, {
      headers: { 'X-Playtest': project }, signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw Error();
    return response;
  }

  const comparison = $('#comparison'), evidence = $('#evidence img'), hint = $('#evidence p');
  let pair;
  function closeComparison() {
    if (!pair) return;
    if (pair.saved) URL.revokeObjectURL(pair.saved);
    pair = undefined;
    comparison.hidden = true;
    evidence.removeAttribute('src');
    $('#bar').hidden = false;
  }
  $('#back').onclick = () => {
    closeComparison();
    showQueue(true);
    filter.focus();
  };
  $('#viewApp').onclick = () => {
    const live = comparison.toggleAttribute('data-live');
    $('#viewApp').textContent = live ? 'Show comparison' : 'View app';
  };
  function showFrame(now) {
    evidence.hidden = false;
    evidence.alt = now ? 'Current scene' : 'Saved screenshot';
    evidence.src = now ? pair.now : pair.saved;
    $('#before').setAttribute('aria-pressed', String(!now));
    $('#now').setAttribute('aria-pressed', String(now));
    $('#now').textContent = pair.now ? 'Now' : 'Capture now';
    $('#retake').hidden = !pair.now;
    hint.textContent = now ? 'Current scene · Discarded when you close this comparison.'
      : 'Saved with the report · ' + pair.shot;
  }
  evidence.onerror = () => {
    if (!pair) return;
    evidence.hidden = true;
    hint.textContent = 'Could not display this image. Try the download link.';
  };
  $('#before').onclick = () => showFrame(false);
  $('#now').onclick = () => pair.now ? showFrame(true) : compareNow();
  $('#retake').onclick = compareNow;
  async function compareNow() {
    const current = pair;
    $('#now').disabled = $('#retake').disabled = true;
    hint.textContent = 'Capturing the current scene…';
    try {
      current.now = await sceneImage();
      if (current === pair) showFrame(true);
    } catch (error) {
      if (current === pair) hint.textContent = error.message;
    } finally {
      if (current === pair) $('#now').disabled = $('#retake').disabled = false;
    }
  }
  async function compare(shot) {
    showQueue(false);
    $('#bar').hidden = true;
    const current = pair = { shot };
    comparison.hidden = false;
    comparison.removeAttribute('data-live');
    $('#viewApp').textContent = 'View app';
    $('#back').focus();
    $('#now').hidden = !canCapture;
    $('#before').disabled = $('#now').disabled = true;
    $('#now').textContent = 'Capture now';
    evidence.hidden = $('#retake').hidden = true;
    hint.textContent = 'Loading the saved screenshot…';
    try {
      const blob = await (await readPrivate('shots/' + shot)).blob();
      if (current !== pair) return;
      current.saved = URL.createObjectURL(blob);
      $('#before').disabled = $('#now').disabled = false;
      showFrame(false);
    } catch {
      if (current === pair) hint.textContent = 'Could not load this screenshot. You can still review the app.';
    }
  }
  function button(parent, label, action, primary = false) {
    const el = document.createElement('button');
    el.type = 'button';
    el.textContent = label;
    el.onclick = action;
    if (primary) el.className = 'primary';
    parent.append(el);
  }
  function attachment(article, shot) {
    if (!/^[a-f0-9]{12}[.]jpg$/.test(shot)) return;
    const links = document.createElement('div');
    links.className = 'actions';
    button(links, 'Compare', () => compare(shot));
    const link = document.createElement('a');
    link.href = '#';
    link.textContent = 'Download screenshot · ' + shot;
    link.onclick = async (event) => {
      event.preventDefault();
      try {
        const response = await readPrivate('shots/' + shot);
        const a = document.createElement('a');
        a.href = URL.createObjectURL(await response.blob());
        a.download = project + '-' + shot;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      } catch {
        $('#queueError').textContent = 'Could not load this screenshot.';
      }
    };
    links.append(link);
    article.append(links);
  }
  function decisionHistory(article, row) {
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = 'Past decisions';
    const content = document.createElement('div');
    details.append(summary, content);
    article.append(details);
    details.ontoggle = async () => {
      if (!details.open || content.childElementCount) return;
      content.textContent = 'Loading…';
      try {
        const decisions = await (await readPrivate('decisions/' + row.id)).json();
        content.replaceChildren();
        for (const entry of decisions) {
          const p = document.createElement('p');
          p.textContent = [entry.question, entry.recommend && 'Suggested · ' + entry.recommend,
            'Reply · ' + entry.answer].filter(Boolean).join('\n');
          content.append(p);
        }
      } catch {
        content.textContent = 'Could not load decisions. Close and open to retry.';
      }
    };
  }
  function noteActions(article, row) {
    const actions = document.createElement('div');
    actions.className = 'actions';
    const edit = () => {
      if (draft) {
        $('#queueError').textContent = 'Finish your current draft first.';
        return;
      }
      $('#queueError').textContent = '';
      open(row);
    };
    if (row.status === 'required') {
      button(actions, 'Reply', edit, true);
    } else {
      const archived = row.status === 'archived';
      const review = !archived && !!row.try;
      const label = archived ? 'Restore to Done' : review ? 'Looks good' : 'Archive';
      button(actions, label, () => changeQueue('archive', {
        id: row.id, archived: !archived, expected: row.revision,
      }), review);
      button(actions, review ? 'Needs work…' : 'Reopen', edit);
    }
    article.append(actions);
  }

  function reportDetails(article, row) {
    const details = document.createElement('details');
    details.className = 'report';
    const summary = document.createElement('summary');
    const excerpt = document.createElement('span');
    excerpt.textContent = ' · ' + row.text;
    summary.append('Original note', excerpt);
    const report = document.createElement('p');
    report.textContent = row.text;
    details.append(summary, report);
    if (row.status === 'done') {
      const result = document.createElement('p');
      result.textContent = row.message;
      details.append(result);
    }
    for (const shot of row.shots?.slice(0, -1) ?? []) attachment(details, shot);
    article.append(details);
  }

  async function updateQueue() {
    if (document.hidden || checking) return;
    checking = true;
    try {
      const res = await readPrivate('queue');
      updateBuild(res.headers.get('X-Preview-Version'));
      if (dragged || updating) return;
      const data = await res.text();
      if (previous === data) return;
      const labels = {required: 'Feedback required', working: 'In progress', queued: 'Queued',
        done: 'Done', archived: 'Archived'};
      const all = JSON.parse(data);
      const isOpen = (r) => r.status !== 'done' && r.status !== 'archived';
      const pending = all.filter(isOpen);
      pending.forEach((row, index) => (row.priority = index + 1));
      const completed = all
        .filter((r) => !isOpen(r))
        .sort((a, b) => b.updated.localeCompare(a.updated));
      const rows = [...pending, ...completed];
      const personal = filter.value === 'personal';
      const forTester = r => r.status === 'required' || (r.status === 'done' && r.try);
      const count = rows.filter(forTester).length;
      attention.hidden = count === 0;
      attention.classList.toggle('alert', pending.some(r => r.status === 'required'));
      attention.textContent = 'For you · ' + count;
      queueButton.textContent = 'Queue · ' + pending.length;
      const list = $('#items');
      list.replaceChildren();
      const shown = rows.filter(
        (r) =>
          (personal && forTester(r)) ||
          (filter.value === 'all' && r.status !== 'archived') ||
          r.status === filter.value ||
          (filter.value === 'open' && isOpen(r)),
      );
      if (!shown.length) list.textContent = personal ? 'All caught up.'
        : rows.length ? 'No matching notes.' : 'No saved notes yet.';
      const active = shown.filter(isOpen);
      for (const row of shown) {
        const article = document.createElement('article');
        article.dataset.state = row.status;
        if (isOpen(row) && !personal) priority(article, row, active);
        const label = document.createElement('b'),
          stamp = document.createElement('time');
        label.textContent = row.status === 'done' && row.try ? 'Try this' : labels[row.status];
        stamp.textContent = new Date(row.updated).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        });
        article.append(stamp, label);
        if (!personal) article.append(row.text);
        if (row.message && (!personal || row.status === 'required')) {
          const detail = document.createElement('small');
          detail.textContent = row.message;
          if (row.status === 'required') detail.className = 'prompt';
          article.append(detail);
        }
        if (row.status === 'done' && row.try) {
          const prompt = document.createElement('p');
          prompt.className = 'prompt';
          prompt.textContent = row.try;
          article.append(prompt);
        }
        if (personal) reportDetails(article, row);
        const shots = row.shots ?? [];
        for (const shot of personal ? shots.slice(-1) : shots) attachment(article, shot);
        if (row.hasDecisions) decisionHistory(article, row);
        if (!isOpen(row) || row.status === 'required') noteActions(article, row);
        list.append(article);
      }
      previous = data;
    } catch {
      previous = '';
      queueButton.textContent = 'Queue offline';
    } finally {
      checking = false;
    }
  }
  updateQueue();
  setInterval(updateQueue, 3000);
  document.addEventListener('visibilitychange', updateQueue);

  function open(row) {
    closeComparison();
    showQueue(false);
    $('#bar').hidden = true;
    clearTimeout(timer);
    if (!draft) {
      const id = crypto.randomUUID().replaceAll('-', '').slice(0, 12);
      draft = row?.status === 'required' ? { id, reply: row }
        : { id, context: capture(), dictated: false, reopen: row?.id, expected: row?.revision };
    }
    const { reply, reopen } = draft;
    $('#snapshot').hidden = !!reply || !canCapture;
    $('#question').hidden = !reply;
    $('form strong').textContent = reply ? 'Reply' : reopen ? 'Add a follow-up' : 'Local note';
    $('#save').textContent = reply ? 'Save reply' : reopen ? 'Reopen note' : 'Save note';
    if (reply) {
      $('#where').textContent = reply.text;
      $('#question p').textContent = reply.message;
      $('#question small').textContent = reply.recommend ? 'Suggested · ' + reply.recommend : '';
      const choices = $('#question .actions');
      choices.replaceChildren();
      for (const choice of reply.choices ?? []) {
        button(choices, choice, () => {
          input.value = choice;
          input.oninput();
          input.focus();
        });
      }
      input.placeholder = 'Type your answer or edit a suggestion…';
    } else {
      if (row) input.placeholder = 'Add more detail about “' + row.text.slice(0, 80) + '”';
      else if (!reopen) input.placeholder = 'What did you notice?';
      showContext();
    }
    launch.hidden = true;
    form.hidden = false;
    picture();
    voice.hidden = !supported;
    status(supported ? idle : fallback);
    controls();
    input.focus();
  }
  function close() {
    if (saving || capturing) return;
    cancelVoice();
    if (!input.value.trim() && !draft?.image) {
      draft = null;
      input.value = '';
    }
    form.hidden = true;
    $('#bar').hidden = false;
    launch.hidden = false;
    $('#caption').textContent = draft ? 'Draft' : 'Note';
  }
  launch.onclick = () => open();
  $('#close').onclick = close;
  input.oninput = () => {
    if (input.value.length <= input.maxLength) status(supported ? idle : fallback);
    controls();
  };
  // Stop app shortcuts even for targets retargeted to the shadow host.
  for (const event of ['keydown', 'keypress', 'keyup']) {
    root.addEventListener(event, (e) => {
      e.stopPropagation();
      if (event !== 'keydown' || e.isComposing) return;
      if (form.hidden) {
        if (e.key === 'Escape') {
          if (pair) $('#back').click();
          else showQueue(false);
        }
        return;
      }
      if (e.key === 'Escape') close();
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !$('#save').disabled) {
        e.preventDefault();
        form.requestSubmit();
      }
    });
  }
  window.addEventListener(
    'keydown',
    (e) => {
      if (
        e.key.toLowerCase() !== 'n' ||
        e.metaKey ||
        e.altKey ||
        e.ctrlKey ||
        e.repeat ||
        e.isComposing ||
        (e.target === host && !form.hidden) ||
        e.composedPath()[0]?.isContentEditable ||
        e.composedPath()[0]?.matches?.('input,textarea,select') ||
        e.target.isContentEditable ||
        e.target.matches?.('input,textarea,select')
      )
        return;
      e.preventDefault();
      e.stopImmediatePropagation();
      open();
    },
    true,
  );
  form.onsubmit = async (e) => {
    e.preventDefault();
    if ($('#save').disabled) return;
    saving = true;
    controls();
    status('Saving locally…');
    try {
      const { reply } = draft;
      const text = input.value.trim();
      const data = reply ? { id: reply.id, submission: draft.id, question: reply.revision, text }
        : { ...draft, text };
      const response = await fetch(reply ? '/_feedback/replies' : '/_feedback/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
        signal: AbortSignal.timeout(6000),
      });
      if (response.status === 409) {
        status('This note has changed. Copy your text, clear the draft and check the latest note.', true);
        return;
      }
      if (response.status !== 204) throw Error();
      saving = false;
      input.value = '';
      delete draft.image;
      picture();
      close();
      if (reply) {
        showQueue(true);
        filter.focus();
      } else updateQueue();
      $('#caption').textContent = 'Saved ✓';
      timer = setTimeout(() => {
        $('#caption').textContent = 'Note';
      }, 2100);
    } catch {
      status('Couldn’t save. Check the local server and retry. Your draft is still here.', true);
    } finally {
      saving = false;
      controls();
    }
  };

  function resetVoice() {
    recognition = null;
    installOffered = false;
    voice.setAttribute('aria-pressed', 'false');
    $('#voice span').textContent = 'Dictate';
    controls();
  }
  function cancelVoice() {
    const active = recognition;
    resetVoice();
    active?.abort();
  }
  window.addEventListener('pagehide', cancelVoice);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) cancelVoice();
  });
  voice.onclick = async () => {
    if (recognition) {
      status('Finishing dictation…');
      recognition.stop();
      return;
    }
    const current = draft;
    let available;
    installing = true;
    controls();
    try {
      available = await speech.available(options);
      if (form.hidden || current !== draft) return;
      if (available === 'downloadable') {
        if (!installOffered) {
          installOffered = true;
          $('#voice span').textContent = 'Install English';
          status(
            'Your browser needs its English speech pack for on-device dictation. Install once, then press Dictate.',
          );
          return;
        }
        status('Installing the English speech pack…');
        if (!(await speech.install(options))) throw Error();
        if (current !== draft || form.hidden) return;
        installOffered = false;
        status('Ready. Press Dictate to begin.');
        $('#voice span').textContent = 'Dictate';
        return;
      }
      if (available === 'downloading') {
        status('The speech pack is downloading. Try again in a moment.');
        return;
      }
      if (available !== 'available') throw Error();
    } catch {
      status('On-device speech is unavailable. ' + fallback, true);
      return;
    } finally {
      installing = false;
      controls();
    }
    if (form.hidden || current !== draft || document.hidden || saving) return;
    const before = input.value.trimEnd();
    const session = new speech();
    recognition = session;
    session.lang = options.langs[0];
    session.processLocally = true;
    session.continuous = true;
    session.interimResults = true;
    voice.setAttribute('aria-pressed', 'true');
    $('#voice span').textContent = 'Stop';
    status('Waiting for microphone access…');
    controls();
    session.onstart = () => {
      if (session === recognition) status('Listening on this device. Press Stop when you’re done.');
    };
    session.onresult = (e) => {
      if (session !== recognition) return;
      const spoken = Array.from(e.results, (result) => result[0].transcript.trim())
        .join(' ')
        .trim();
      if (!spoken) return;
      draft.dictated = true;
      input.value = [before, spoken].filter(Boolean).join(' ');
      input.scrollTop = input.scrollHeight;
    };
    session.onerror = (e) => {
      if (session !== recognition) return;
      resetVoice();
      status(
        e.error === 'not-allowed'
          ? 'Allow microphone access to dictate, or type a note.'
          : 'Dictation stopped. ' + fallback,
        true,
      );
    };
    session.onend = () => {
      if (session !== recognition) return;
      resetVoice();
      status(
        input.value.length > input.maxLength
          ? 'Shorten this note to 4,000 characters.'
          : 'Review your note before saving.',
      );
      input.focus();
    };
    try {
      session.start();
    } catch {
      resetVoice();
      status('Couldn’t start dictation. ' + fallback, true);
    }
  };
})();
