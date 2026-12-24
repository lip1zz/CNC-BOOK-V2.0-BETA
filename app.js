// CNC-BOOK — логика приложения
import { D, params, programExamples, turningData, errorsDB, controllersDB } from './data.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n, digits = 0) => Number(n).toLocaleString('ru-RU', { maximumFractionDigits: digits, minimumFractionDigits: 0 });

// ===== Тема =====
const themeBtn = $('#themeBtn');
const THEME_KEY = 'cnc-book-theme';
const mqLight = window.matchMedia('(prefers-color-scheme: light)');

function readStoredTheme() {
  try { return localStorage.getItem(THEME_KEY); } catch { return null; }
}

function applyTheme(theme) {
  const t = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = t;
  document.documentElement.style.colorScheme = t;
  themeBtn.textContent = t === 'dark' ? 'Светлая тема' : 'Тёмная тема';
  themeBtn.setAttribute('aria-label', t === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему');
}

applyTheme(readStoredTheme() || (mqLight.matches ? 'light' : 'dark'));

themeBtn.addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  try { localStorage.setItem(THEME_KEY, next); } catch { /* приватный режим */ }
});

function onSchemeChange(e) {
  if (!readStoredTheme()) applyTheme(e.matches ? 'light' : 'dark');
}
if (mqLight.addEventListener) mqLight.addEventListener('change', onSchemeChange);
else if (mqLight.addListener) mqLight.addListener(onSchemeChange);

// ===== Состояние и элементы =====
let kind = 'all';
let cycleGroup = 'all';
let currentSection = 'codes';
const openCards = new Set();
const KNOWN_CONTROLS = ['Fanuc', 'Siemens', 'Haas', 'Syntec', 'Mitsubishi', 'Heidenhain'];
const SECTIONS = ['codes', 'params', 'examples', 'turning', 'calculators', 'errors', 'controllers', 'notes'];
const PLACEHOLDERS = {
  codes: 'Поиск: G71, M08, CYCLE81…',
  params: 'Поиск по адресу или назначению…',
  examples: 'Поиск по примерам УП…',
  turning: 'Поиск по токарной обработке…',
  errors: 'Поиск по коду, причине или симптому…',
  controllers: 'Поиск по стойке…',
  notes: 'Поиск по правилам…'
};

const cards = $('#cards');
const search = $('#search');
const machine = $('#machine');
const control = $('#control');
const countEl = $('#count');
const listTitle = $('#listTitle');
const cyclePanel = $('#cyclePanel');
const codeFilters = $('#codeFilters');
const selectsWrap = $('#selectsWrap');
const searchWrap = $('#searchWrap');
const paramRows = $('#paramRows');
const examplesCards = $('#examplesCards');
const turningCards = $('#turningCards');
const calcContainer = $('#calcContainer');
const errorsCards = $('#errorsCards');
const controllersCards = $('#controllersCards');
const notesView = $('#notesView');
const notesEmpty = $('#notesEmpty');

// ===== Вспомогательные функции =====
function plural(n, forms) {
  const n10 = n % 10;
  const n100 = n % 100;
  if (n10 === 1 && n100 !== 11) return forms[0];
  if (n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)) return forms[1];
  return forms[2];
}

function getColumnCount() {
  if (window.matchMedia('(min-width: 1280px)').matches) return 3;
  if (window.matchMedia('(min-width: 760px)').matches) return 2;
  return 1;
}

function syncOpen(container, prefix) {
  for (const key of Array.from(openCards)) {
    if (key.startsWith(prefix)) openCards.delete(key);
  }
  $$('details.card[open]', container).forEach((d) => {
    if (d.dataset.key) openCards.add(d.dataset.key);
  });
}

function matchesMachine(x) {
  const sel = machine.value;
  if (sel === 'all') return true;
  if (x.type === 'Все') return true;
  return x.type.split(',').map((s) => s.trim().toLowerCase()).includes(sel.toLowerCase());
}

function matchesControl(x) {
  const sel = control.value;
  if (sel === 'all') return true;
  const c = (x.controls || '').toLowerCase();
  if (c === 'все') return true;
  if (sel === 'Другие') return !KNOWN_CONTROLS.some((k) => c.includes(k.toLowerCase()));
  return c.includes(sel.toLowerCase());
}

function resetCycleGroup() {
  cycleGroup = 'all';
  $$('[data-cycle-group]').forEach((b) => {
    const active = b.dataset.cycleGroup === 'all';
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
  });
}

// ===== Рендеринг команд =====
function cardMarkup(x) {
  const isCycle = x.code.startsWith('CYCLE');
  const key = 'code:' + x.code;
  const meta = isCycle
    ? `${esc(x.group)} · SINUMERIK 840D`
    : `${esc(x.type)} · ${esc(x.controls)}`;
  const body = isCycle
    ? `<div class="kv"><span>Группа</span><b>${esc(x.group)}</b></div>
       <div class="kv"><span>Назначение</span><b>${esc(x.name)}</b></div>
       <div class="kv"><span>Вызов</span><code>${esc(x.example)}</code></div>
       <div class="kv"><span>Параметры</span><b>${esc(x.params)}</b></div>
       <div class="kv"><span>Стойка</span><b>${esc(x.controls)}</b></div>
       ${x.warning ? `<p class="warn">⚠ ${esc(x.warning)}</p>` : ''}`
    : `<div class="kv"><span>Параметры</span><b>${esc(x.params)}</b></div>
       <div class="kv"><span>Пример</span><code>${esc(x.example)}</code></div>
       <div class="kv"><span>Совместимость</span><b>${esc(x.controls)}</b></div>
       ${x.warning ? `<p class="warn">⚠ ${esc(x.warning)}</p>` : ''}`;

  return `<details class="card" data-key="${esc(key)}"${openCards.has(key) ? ' open' : ''}>
    <summary>
      <span class="code">${esc(x.code)}</span>
      <span class="card-title">${esc(x.name)}</span>
      <span class="card-meta">${meta}</span>
      <span class="chev" aria-hidden="true">⌄</span>
    </summary>
    <div class="card-body">${body}</div>
  </details>`;
}

function renderCodes() {
  syncOpen(cards, 'code:');
  const q = search.value.trim().toLowerCase();
  const isCycleView = kind === 'CYCLE';
  cyclePanel.classList.toggle('hide', !isCycleView);

  const arr = D.filter((x) => {
    const isCycle = x.code.startsWith('CYCLE');
    const kindMatch = kind === 'all' || (kind === 'CYCLE' ? isCycle : x.code.startsWith(kind) && !isCycle);
    const groupMatch = !isCycle || !isCycleView || cycleGroup === 'all' || x.group === cycleGroup;
    const haystack = [x.code, x.name, x.params, x.example, x.type, x.controls, x.warning, x.group || ''].join(' ').toLowerCase();
    return kindMatch && groupMatch && matchesMachine(x) && matchesControl(x) && (!q || haystack.includes(q));
  });

  countEl.textContent = `${arr.length} ${plural(arr.length, isCycleView ? ['цикл', 'цикла', 'циклов'] : ['команда', 'команды', 'команд'])}`;
  listTitle.textContent = isCycleView
    ? 'Циклы SINUMERIK 840D'
    : kind === 'G' ? 'G-коды' : kind === 'M' ? 'M-коды' : 'Справочник команд';

  if (!arr.length) {
    cards.dataset.cols = '1';
    cards.innerHTML = '<p class="empty">Ничего не найдено. Измени запрос или сбрось фильтры.</p>';
    return;
  }

  const markup = arr.map(cardMarkup);
  const cols = getColumnCount();
  const perCol = Math.ceil(markup.length / cols);
  const columns = [];
  for (let i = 0; i < cols; i += 1) columns.push(markup.slice(i * perCol, (i + 1) * perCol));

  cards.dataset.cols = String(cols);
  cards.innerHTML = columns.map((items) => `<div class="cards-col">${items.join('')}</div>`).join('');
}

// ===== Параметры =====
function renderParams() {
  const q = search.value.trim().toLowerCase();
  const rows = params.filter((p) => !q || p.join(' ').toLowerCase().includes(q));
  if (!rows.length) {
    paramRows.innerHTML = '<tr><td colspan="4" class="empty">Параметры не найдены. Измени запрос.</td></tr>';
    return;
  }
  paramRows.innerHTML = rows.map((p) => `<tr>
      <td><code>${esc(p[0])}</code></td>
      <td>${esc(p[1])}</td>
      <td><code>${esc(p[2])}</code></td>
      <td>${esc(p[3])}</td>
    </tr>`).join('');
}

// ===== Примеры УП =====
function renderExamples() {
  syncOpen(examplesCards, 'ex:');
  const q = search.value.trim().toLowerCase();
  const filtered = programExamples.filter((ex) => {
    if (!q) return true;
    const haystack = [ex.title, ex.control, ex.code, ex.warning, ...ex.explanation.map((e) => e.desc)].join(' ').toLowerCase();
    return haystack.includes(q);
  });

  if (!filtered.length) {
    examplesCards.innerHTML = '<p class="empty">Примеры не найдены. Измени запрос.</p>';
    return;
  }

  examplesCards.innerHTML = filtered.map((ex) => {
    const key = 'ex:' + ex.title;
    const idx = programExamples.indexOf(ex);
    const lines = ex.code.split('\n').map((line) => `<span class="ln">${esc(line)}</span>`).join('');
    const expl = ex.explanation.map((e) => `<li><code>${esc(e.line)}</code> — ${esc(e.desc)}</li>`).join('');
    return `<details class="card ex-card" data-key="${esc(key)}"${openCards.has(key) ? ' open' : ''}>
      <summary>
        <span class="card-title">${esc(ex.title)}</span>
        <span class="card-meta">${esc(ex.control)}</span>
        <span class="chev" aria-hidden="true">⌄</span>
      </summary>
      <div class="card-body">
        <div class="ex-toolbar">
          <button type="button" class="btn small primary" data-copy="${idx}">Копировать код</button>
        </div>
        <pre class="code-block" aria-label="Текст управляющей программы">${lines}</pre>
        <h4>Построчное пояснение</h4>
        <ul class="expl">${expl}</ul>
        ${ex.warning ? `<p class="warn">⚠ ${esc(ex.warning)}</p>` : ''}
      </div>
    </details>`;
  }).join('');
}

async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* переходим к запасному способу */ }

  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '0';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, ta.value.length);
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

examplesCards.addEventListener('click', async (event) => {
  const btn = event.target.closest('[data-copy]');
  if (!btn) return;
  const ex = programExamples[Number(btn.dataset.copy)];
  if (!ex) return;

  const ok = await copyText(ex.code);
  if (!btn.dataset.label) btn.dataset.label = btn.textContent;
  btn.textContent = ok ? 'Скопировано!' : 'Не удалось скопировать';
  clearTimeout(btn._timer);
  btn._timer = setTimeout(() => { btn.textContent = btn.dataset.label; }, 1600);
});

// ===== Токарная обработка =====
function renderTurning() {
  const q = search.value.trim().toLowerCase();
  const list = turningData.filter((t) => {
    if (!q) return true;
    const plain = String(t.content).replace(/<[^>]+>/g, ' ');
    return [t.title, t.control || '', plain, t.warning || ''].join(' ').toLowerCase().includes(q);
  });

  if (!list.length) {
    turningCards.innerHTML = '<p class="empty">Ничего не найдено. Измени запрос.</p>';
    return;
  }

  turningCards.innerHTML = list.map((t) => `<article class="info-card">
      <h3>${esc(t.title)}</h3>
      ${t.control ? `<p class="badge-row"><span class="badge">${esc(t.control)}</span></p>` : ''}
      ${t.content}
      ${t.warning ? `<p class="warn">⚠ ${esc(t.warning)}</p>` : ''}
    </article>`).join('');
}

// ===== Калькуляторы =====
const CALCS = [
  {
    id: 'rpm',
    title: 'Обороты шпинделя (n)',
    formula: 'n = (1000 × Vc) / (π × D)',
    fields: [
      { id: 'vc', label: 'Скорость резания (Vc), м/мин', placeholder: '180' },
      { id: 'd', label: 'Диаметр (D), мм', placeholder: '50' }
    ],
    validate: (v) => (v.vc > 0 && v.d > 0 ? true : 'Скорость резания и диаметр должны быть больше нуля.'),
    compute: (v) => Math.round((1000 * v.vc) / (Math.PI * v.d)),
    format: (n) => `${fmt(n)} об/мин`
  },
  {
    id: 'vc',
    title: 'Скорость резания (Vc)',
    formula: 'Vc = (π × D × n) / 1000',
    fields: [
      { id: 'd', label: 'Диаметр (D), мм', placeholder: '50' },
      { id: 'n', label: 'Обороты (n), об/мин', placeholder: '1200' }
    ],
    validate: (v) => (v.d > 0 && v.n > 0 ? true : 'Диаметр и обороты должны быть больше нуля.'),
    compute: (v) => (Math.PI * v.d * v.n) / 1000,
    format: (n) => `${fmt(n, 1)} м/мин`
  },
  {
    id: 'vf',
    title: 'Минутная подача (Vf)',
    formula: 'Vf = fz × z × n',
    fields: [
      { id: 'fz', label: 'Подача на зуб (fz), мм', placeholder: '0,05' },
      { id: 'z', label: 'Число зубьев (z)', placeholder: '4' },
      { id: 'n', label: 'Обороты (n), об/мин', placeholder: '3000' }
    ],
    validate: (v) => {
      if (!(v.fz > 0 && v.z > 0 && v.n > 0)) return 'Подача на зуб, число зубьев и обороты должны быть больше нуля.';
      if (!Number.isInteger(v.z)) return 'Число зубьев должно быть целым числом.';
      return true;
    },
    compute: (v) => v.fz * v.z * v.n,
    format: (n) => `${fmt(n)} мм/мин`
  },
  {
    id: 'ap',
    title: 'Глубина резания (ap)',
    formula: 'ap = (D_исх − D_кон) / 2',
    fields: [
      { id: 'din', label: 'Исходный диаметр, мм', placeholder: '52' },
      { id: 'dout', label: 'Конечный диаметр, мм', placeholder: '48' }
    ],
    validate: (v) => {
      if (!(v.din > 0 && v.dout >= 0)) return 'Диаметры не могут быть отрицательными, исходный — больше нуля.';
      if (v.din <= v.dout) return 'Исходный диаметр должен быть больше конечного.';
      return true;
    },
    compute: (v) => (v.din - v.dout) / 2,
    format: (n) => `${fmt(n, 2)} мм`
  }
];

function renderCalculators() {
  calcContainer.innerHTML = CALCS.map((c) => `<article class="calc-card" data-calc="${c.id}">
      <h3>${esc(c.title)}</h3>
      <p class="formula">${esc(c.formula)}</p>
      ${c.fields.map((f) => `<label class="field">
          <span>${esc(f.label)}</span>
          <input type="text" inputmode="decimal" autocomplete="off" data-field="${f.id}" placeholder="${esc(f.placeholder || '0')}">
        </label>`).join('')}
      <div class="calc-actions">
        <button type="button" class="btn primary" data-action="calc">Рассчитать</button>
        <button type="button" class="btn ghost" data-action="clear">Очистить</button>
      </div>
      <p class="calc-result" data-result aria-live="polite">Результат: —</p>
    </article>`).join('');
}

function readCalcValues(card) {
  const values = {};
  let allFilled = true;
  $$('input[data-field]', card).forEach((input) => {
    const raw = input.value.trim().replace(/\s+/g, '').replace(',', '.');
    const num = raw === '' ? NaN : Number(raw);
    if (!Number.isFinite(num)) allFilled = false;
    values[input.dataset.field] = num;
  });
  return { values, allFilled };
}

calcContainer.addEventListener('click', (event) => {
  const btn = event.target.closest('[data-action]');
  if (!btn) return;
  const card = btn.closest('.calc-card');
  if (!card) return;
  const calc = CALCS.find((c) => c.id === card.dataset.calc);
  const result = $('[data-result]', card);
  if (!calc || !result) return;

  if (btn.dataset.action === 'clear') {
    $$('input[data-field]', card).forEach((input) => { input.value = ''; });
    result.textContent = 'Результат: —';
    result.classList.remove('error');
    return;
  }

  const { values, allFilled } = readCalcValues(card);
  if (!allFilled) {
    result.textContent = 'Введи числа во все поля. Дробная часть — через запятую или точку.';
    result.classList.add('error');
    return;
  }

  const verdict = calc.validate(values);
  if (verdict !== true) {
    result.textContent = verdict;
    result.classList.add('error');
    return;
  }

  result.textContent = 'Результат: ' + calc.format(calc.compute(values));
  result.classList.remove('error');
});

// ===== Ошибки =====
function renderErrors() {
  syncOpen(errorsCards, 'err:');
  const q = search.value.trim().toLowerCase();
  const list = errorsDB.filter((e) => {
    if (!q) return true;
    return [e.code, e.title, e.cause, e.symptoms, e.solution, e.warning].join(' ').toLowerCase().includes(q);
  });

  if (!list.length) {
    errorsCards.innerHTML = '<p class="empty">Ошибки не найдены. Измени запрос.</p>';
    return;
  }

  errorsCards.innerHTML = list.map((e) => {
    const key = 'err:' + e.code;
    return `<details class="card" data-key="${esc(key)}"${openCards.has(key) ? ' open' : ''}>
      <summary>
        <span class="code">${esc(e.code)}</span>
        <span class="card-title">${esc(e.title)}</span>
        <span class="chev" aria-hidden="true">⌄</span>
      </summary>
      <div class="card-body">
        <div class="kv"><span>Причина</span><b>${esc(e.cause)}</b></div>
        <div class="kv"><span>Симптомы</span><b>${esc(e.symptoms)}</b></div>
        <div class="kv"><span>Решение</span><b>${esc(e.solution)}</b></div>
        ${e.warning ? `<p class="warn">⚠ ${esc(e.warning)}</p>` : ''}
      </div>
    </details>`;
  }).join('');
}

// ===== Стойки =====
function renderControllers() {
  syncOpen(controllersCards, 'ctrl:');
  const q = search.value.trim().toLowerCase();
  const list = controllersDB.filter((c) => {
    if (!q) return true;
    return [c.name, c.features, c.syntax, c.differences, c.warning || ''].join(' ').toLowerCase().includes(q);
  });

  if (!list.length) {
    controllersCards.innerHTML = '<p class="empty">Стойки не найдены. Измени запрос.</p>';
    return;
  }

  controllersCards.innerHTML = list.map((c) => {
    const key = 'ctrl:' + c.name;
    return `<details class="card" data-key="${esc(key)}"${openCards.has(key) ? ' open' : ''}>
      <summary>
        <span class="card-title">${esc(c.name)}</span>
        <span class="chev" aria-hidden="true">⌄</span>
      </summary>
      <div class="card-body">
        <div class="kv"><span>Особенности</span><b>${esc(c.features)}</b></div>
        <div class="kv"><span>Синтаксис</span><code>${esc(c.syntax)}</code></div>
        <div class="kv"><span>Отличия</span><b>${esc(c.differences)}</b></div>
        ${c.warning ? `<p class="warn">⚠ ${esc(c.warning)}</p>` : ''}
      </div>
    </details>`;
  }).join('');
}

// ===== Важно знать =====
function renderNotes() {
  const q = search.value.trim().toLowerCase();
  let visible = 0;
  $$('[data-note]', notesView).forEach((el) => {
    const match = !q || (el.dataset.search || '').toLowerCase().includes(q);
    el.hidden = !match;
    if (match) visible += 1;
  });
  notesEmpty.classList.toggle('hide', visible > 0);
}

// ===== Навигация и фильтры =====
function renderActive() {
  if (currentSection === 'codes') renderCodes();
  else if (currentSection === 'params') renderParams();
  else if (currentSection === 'examples') renderExamples();
  else if (currentSection === 'turning') renderTurning();
  else if (currentSection === 'errors') renderErrors();
  else if (currentSection === 'controllers') renderControllers();
  else if (currentSection === 'notes') renderNotes();
}

function switchSection(section) {
  currentSection = section;
  $$('.main-tabs .tab').forEach((t) => {
    const active = t.dataset.section === section;
    t.classList.toggle('active', active);
    t.setAttribute('aria-pressed', String(active));
  });
  SECTIONS.forEach((s) => {
    const el = document.getElementById(s + 'View');
    if (el) el.classList.toggle('hide', s !== section);
  });
  codeFilters.classList.toggle('hide', section !== 'codes');
  searchWrap.classList.toggle('hide', section === 'calculators');
  if (PLACEHOLDERS[section]) search.placeholder = PLACEHOLDERS[section];
  renderActive();
}

$$('.main-tabs .tab').forEach((btn) => {
  btn.addEventListener('click', () => switchSection(btn.dataset.section));
});

$$('[data-kind]').forEach((btn) => {
  btn.addEventListener('click', () => {
    kind = btn.dataset.kind;
    $$('[data-kind]').forEach((b) => {
      const active = b === btn;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', String(active));
    });
    if (kind !== 'CYCLE') resetCycleGroup();
    selectsWrap.classList.toggle('hide', kind === 'CYCLE');
    if (kind === 'CYCLE') {
      machine.value = 'all';
      control.value = 'all';
    }
    if (currentSection !== 'codes') switchSection('codes');
    else renderCodes();
  });
});

$$('[data-cycle-group]').forEach((btn) => {
  btn.addEventListener('click', () => {
    cycleGroup = btn.dataset.cycleGroup;
    $$('[data-cycle-group]').forEach((b) => {
      const active = b === btn;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', String(active));
    });
    renderCodes();
  });
});

search.addEventListener('input', renderActive);
machine.addEventListener('change', () => { if (currentSection === 'codes') renderCodes(); });
control.addEventListener('change', () => { if (currentSection === 'codes') renderCodes(); });

// ===== Раскладка и подсказка установки =====
const mqDesktop = window.matchMedia('(min-width: 760px)');
const mqWide = window.matchMedia('(min-width: 1280px)');
const DISMISS_KEY = 'cnc-book-install-help-dismissed';
const help = $('#iosHelp');
const helpText = $('#installHelpText');
const installBtn = $('#installBtn');
const hideHelpBtn = $('#hideHelp');
const hideHelpForeverBtn = $('#hideHelpForever');

const ua = navigator.userAgent || '';
const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isAndroid = /Android/.test(ua);

function installHelpMessage() {
  if (isIOS) return 'Добавить на экран: в Safari нажми «Поделиться» → «На экран Домой» → «Добавить».';
  if (isAndroid) return 'Установить: в Chrome нажми меню ⋮ → «Установить приложение» (или «Добавить на главный экран»).';
  return 'Установка на компьютер: в Chrome или Edge открой меню браузера и выбери «Установить приложение».';
}

function isDismissed() {
  try { return localStorage.getItem(DISMISS_KEY) === '1'; } catch { return false; }
}

let helpDismissed = isDismissed();
let helpClosed = false;

helpText.textContent = installHelpMessage();

function applyLayout() {
  const desktop = mqDesktop.matches;
  document.documentElement.dataset.layout = desktop ? 'desktop' : 'mobile';
  installBtn.textContent = desktop ? 'Установить' : 'На экран +';
  if (desktop) help.classList.add('hide');
  else help.classList.toggle('hide', helpDismissed || helpClosed);
}

hideHelpBtn.addEventListener('click', () => {
  helpClosed = true;
  help.classList.add('hide');
});

hideHelpForeverBtn.addEventListener('click', () => {
  helpDismissed = true;
  helpClosed = true;
  try { localStorage.setItem(DISMISS_KEY, '1'); } catch { /* приватный режим */ }
  help.classList.add('hide');
});

let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
});

window.addEventListener('appinstalled', () => {
  deferredPrompt = null;
  help.classList.add('hide');
});

installBtn.addEventListener('click', async () => {
  if (deferredPrompt) {
    const promptEvent = deferredPrompt;
    deferredPrompt = null;
    try {
      promptEvent.prompt();
      await promptEvent.userChoice;
    } catch { /* пользователь закрыл диалог */ }
    return;
  }
  help.classList.remove('hide');
  help.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
});

function onDesktopChange() {
  applyLayout();
  if (currentSection === 'codes') renderCodes();
}
function onWideChange() {
  if (currentSection === 'codes') renderCodes();
}

if (mqDesktop.addEventListener) mqDesktop.addEventListener('change', onDesktopChange);
else if (mqDesktop.addListener) mqDesktop.addListener(onDesktopChange);

if (mqWide.addEventListener) mqWide.addEventListener('change', onWideChange);
else if (mqWide.addListener) mqWide.addListener(onWideChange);

// ===== Версия и обновления =====
const APP_VERSION = 'v8 · 2026-12-24';
const versionEl = $('#appVersion');
const updateBtn = $('#updateBtn');

if (versionEl) versionEl.textContent = APP_VERSION;

function setUpdateLabel(text, disabled) {
  if (!updateBtn) return;
  updateBtn.textContent = text;
  updateBtn.disabled = Boolean(disabled);
}

async function clearCaches() {
  if (!('caches' in window)) return;
  try {
    const keys = await caches.keys();
    await Promise.all(keys.map((key) => caches.delete(key)));
  } catch { /* приватный режим или запрет кэша */ }
}

async function forceUpdate() {
  setUpdateLabel('Обновляем…', true);
  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((reg) => reg.update().catch(() => null)));
    }
  } catch { /* игнорируем */ }
  await clearCaches();
  location.reload();
}

if (updateBtn) {
  updateBtn.addEventListener('click', () => {
    setUpdateLabel('Проверяем…', true);
    const online = navigator.onLine !== false;
    if (!online) {
      setUpdateLabel('Нет сети — повтори позже', false);
      setTimeout(() => setUpdateLabel('Проверить обновления', false), 2200);
      return;
    }
    forceUpdate();
  });
}

// ===== Service Worker =====
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  window.addEventListener('load', () => {
    const hadController = Boolean(navigator.serviceWorker.controller);
    let reloaded = false;

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloaded) return;
      reloaded = true;
      location.reload();
    });

    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        // Проверяем обновление при возврате на вкладку и раз в 30 минут.
        const check = () => reg.update().catch(() => null);
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') check();
        });
        setInterval(check, 30 * 60 * 1000);

        reg.addEventListener('updatefound', () => {
          const installing = reg.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              setUpdateLabel('Доступно обновление', false);
            }
          });
        });
      })
      .catch((err) => {
        console.warn('Service Worker не зарегистрирован:', err);
      });
  });
}

// ===== Инициализация =====
renderCalculators();
applyLayout();
switchSection('codes');
