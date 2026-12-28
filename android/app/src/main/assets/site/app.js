// CNC-BOOK — логика приложения
import { D, params, programExamples, turningData, machinesData, toolingData, toleranceData, errorsDB, controllersDB } from './data.js';
// Калькуляторы вынесены в calc.js и подгружаются отдельно: при сбое загрузки
// остальной справочник продолжает работать, а вкладка покажет сообщение.
let CALCS = [];

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n, digits = 0) => Number(n).toLocaleString('ru-RU', { maximumFractionDigits: digits, minimumFractionDigits: 0 });
// Поиск без учёта регистра и различий ё/е («жесткое» найдёт «жёсткое»).
const norm = (v) => String(v ?? '').toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
// Запись вида «G54–G59» находится по любому номеру из диапазона (G55, G57…),
// а короткая запись «G1»/«M8» — по канонической «G01»/«M08».
function codeMatches(code, q) {
  const unifyDashes = (s) => String(s).toLowerCase().replace(/[–−—]/g, '-');
  const c = unifyDashes(code);
  const query = unifyDashes(q);
  if (c.includes(query)) return true;
  const m = query.match(/^([gm])(\d+(?:\.\d+)?)$/);
  if (!m) return false;
  const letter = m[1].toUpperCase();
  const n = parseFloat(m[2]);
  const exact = String(code).match(/^([GM])(\d+(?:\.\d+)?)$/);
  if (exact && exact[1] === letter && parseFloat(exact[2]) === n) return true;
  const r = String(code).match(/^([GM])(\d+)\s*[–-]\s*(?:[GM])?(\d+)$/);
  if (r && letter === r[1]) {
    return n >= parseInt(r[2], 10) && n <= parseInt(r[3], 10);
  }
  return false;
}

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
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', t === 'dark' ? '#101722' : '#f2f5f8');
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
const SECTIONS = ['codes', 'params', 'examples', 'turning', 'tooling', 'tolerances', 'calculators', 'errors', 'controllers', 'machines', 'notes'];
const PLACEHOLDERS = {
  codes: 'Поиск: G71, M08, CYCLE81…',
  params: 'Поиск по адресу или назначению…',
  examples: 'Поиск по примерам УП…',
  turning: 'Поиск по токарной обработке…',
  tooling: 'Поиск по резцам и фрезам (EN)…',
  tolerances: 'Поиск по размеру или отклонению…',
  errors: 'Поиск по коду, причине или симптому…',
  controllers: 'Поиск по стойке…',
  machines: 'Поиск по станкам…',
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
const toolingCards = $('#toolingCards');
const toleranceCards = $('#toleranceCards');
const calcContainer = $('#calcContainer');
const errorsCards = $('#errorsCards');
const controllersCards = $('#controllersCards');
const machinesCards = $('#machinesCards');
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

// Раскрытые карточки запоминаем по data-key через события toggle. Карточка,
// временно скрытая поиском или фильтром, не должна «забываться»: иначе после
// очистки запроса она бы закрылась.
[cards, examplesCards, errorsCards, controllersCards].forEach((container) => {
  container.addEventListener('toggle', (event) => {
    const d = event.target;
    if (!(d instanceof HTMLDetailsElement) || !d.isConnected || !d.dataset.key) return;
    if (d.open) openCards.add(d.dataset.key);
    else openCards.delete(d.dataset.key);
  }, true);
});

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
  const q = norm(search.value);
  const isCycleView = kind === 'CYCLE';
  cyclePanel.classList.toggle('hide', !isCycleView);

  const arr = D.filter((x) => {
    const isCycle = x.code.startsWith('CYCLE');
    const kindMatch = kind === 'all' || (kind === 'CYCLE' ? isCycle : x.code.startsWith(kind) && !isCycle);
    const groupMatch = !isCycle || !isCycleView || cycleGroup === 'all' || x.group === cycleGroup;
    const haystack = norm([x.code, x.name, x.params, x.example, x.type, x.controls, x.warning, x.group || ''].join(' '));
    return kindMatch && groupMatch && matchesMachine(x) && matchesControl(x) && (!q || codeMatches(x.code, q) || haystack.includes(q));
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
  const q = norm(search.value);
  const rows = params.filter((p) => !q || norm(p.join(' ')).includes(q));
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
  const q = norm(search.value);
  const filtered = programExamples.filter((ex) => {
    if (!q) return true;
    const haystack = norm([ex.title, ex.control, ex.code, ex.warning, ...ex.explanation.map((e) => e.line + ' ' + e.desc)].join(' '));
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
  const q = norm(search.value);
  const list = turningData.filter((t) => {
    if (!q) return true;
    const plain = String(t.content).replace(/<[^>]+>/g, ' ');
    return norm([t.title, t.control || '', plain, t.warning || ''].join(' ')).includes(q);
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

// ===== Режущий инструмент (резцы и фрезы) =====
// Схемы рисуются inline-SVG: никаких картинок из интернета.
const svgStroke = 'fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"';
const svgFill = 'fill="currentColor" opacity=".13"';
const svgEdge = 'fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"';
const svgHint = 'fill="none" stroke="currentColor" stroke-width="1.2" stroke-dasharray="3 3" opacity=".8"';
const svgThin = 'fill="currentColor" fill-opacity="0" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"';
const svgLabel = (x, y, t) => `<text x="${x}" y="${y}" text-anchor="middle" class="svg-label">${t}</text>`;
const toolSvg = (inner, label) => `<svg class="tool-svg" viewBox="0 0 120 80" role="img" aria-label="${esc(label)}" focusable="false">${inner}</svg>`;

const TOOL_ICONS = {
  // --- Резцы ---
  'Right-hand turning tool (RH)': toolSvg(`
    <rect x="36" y="30" width="66" height="20" rx="2" ${svgStroke}/>
    <path d="M36 30 L24 40 L36 50 Z" ${svgFill}/>
    <path d="M36 30 L24 40 L36 50" ${svgStroke}/>
    <path d="M24 40 L36 33" ${svgEdge}/>
    <path d="M30 34 A 9 9 0 0 1 30 46" ${svgHint}/>
    ${svgLabel(74, 22, '80° RH')}
  `, 'Right-hand turning tool with an 80 degree tip angle'),
  'Left-hand turning tool (LH)': toolSvg(`
    <rect x="18" y="30" width="66" height="20" rx="2" ${svgStroke}/>
    <path d="M84 30 L96 40 L84 50 Z" ${svgFill}/>
    <path d="M84 30 L96 40 L84 50" ${svgStroke}/>
    <path d="M96 40 L84 33" ${svgEdge}/>
    <path d="M90 34 A 9 9 0 0 0 90 46" ${svgHint}/>
    ${svgLabel(46, 22, '80° LH')}
  `, 'Left-hand turning tool with an 80 degree tip angle'),
  'Neutral (straight) tool': toolSvg(`
    <rect x="14" y="22" width="92" height="18" rx="2" ${svgStroke}/>
    <path d="M46 40 H74 V56 H46 Z" ${svgFill}/>
    <path d="M46 40 H74 V56 H46 Z" ${svgStroke}/>
    <path d="M46 56 H74" ${svgEdge}/>
    ${svgLabel(94, 34, '90°')}
  `, 'Neutral turning tool with the cutting edge square to the shank'),
  'Solid HSS tool bit': toolSvg(`
    <path d="M18 52 H102 V66 H18 Z" ${svgStroke}/>
    <path d="M19 52 L32 30 L45 52" ${svgStroke}/>
    <path d="M32 30 V52" ${svgHint}/>
    ${svgLabel(78, 46, '60°')}
  `, 'Solid high-speed steel tool bit ground to a 60 degree point'),
  'Brazed-tip tool (carbide-tipped)': toolSvg(`
    <rect x="36" y="30" width="66" height="20" rx="2" ${svgStroke}/>
    <path d="M36 30 L16 40 L36 50 Z" fill="currentColor" opacity=".45"/>
    <path d="M36 30 L16 40 L36 50" ${svgStroke}/>
    <path d="M36 30 V50" ${svgThin}/>
    ${svgLabel(74, 22, 'brazed tip')}
  `, 'Brazed carbide tip on a steel shank'),
  'Indexable insert tool': toolSvg(`
    <rect x="44" y="34" width="58" height="14" rx="2" ${svgStroke}/>
    <path d="M44 41 L30 28 L14 41 L30 54 Z" ${svgFill}/>
    <path d="M44 41 L30 28 L14 41 L30 54 Z" ${svgStroke}/>
    <circle cx="30" cy="41" r="2.6" fill="currentColor"/>
    ${svgLabel(80, 24, '80° insert')}
  `, 'Indexable rhombic insert clamped in a holder'),
  'Roughing turning tool': toolSvg(`
    <rect x="36" y="30" width="66" height="20" rx="2" ${svgStroke}/>
    <path d="M36 30 L16 40 L36 50 Z" ${svgFill}/>
    <path d="M36 30 L16 40 L36 50" ${svgStroke}/>
    <path d="M16 40 L21 36 L25 40 L30 35 L34 38 L36 34" ${svgEdge}/>
    ${svgLabel(74, 22, 'roughing')}
  `, 'Roughing turning tool with a chip breaker on the cutting edge'),
  'Finishing turning tool': toolSvg(`
    <rect x="36" y="30" width="66" height="20" rx="2" ${svgStroke}/>
    <path d="M36 30 L22 36 Q14 40 22 44 L36 50" ${svgStroke}/>
    <path d="M14 40 H20" ${svgHint}/>
    ${svgLabel(74, 22, 'R0.4')}
  `, 'Finishing turning tool with a small 0.4 mm nose radius'),
  'Facing tool': toolSvg(`
    <rect x="18" y="12" width="22" height="56" rx="2" ${svgHint}/>
    <rect x="52" y="32" width="52" height="16" rx="2" ${svgStroke}/>
    <path d="M52 32 L42 40 L52 48 Z" ${svgFill}/>
    <path d="M52 32 L42 40 L52 48" ${svgStroke}/>
    ${svgLabel(84, 24, '95° facing')}
  `, 'Facing tool fed radially against the end face of the part'),
  'Parting-off (cut-off) tool': toolSvg(`
    <rect x="18" y="10" width="24" height="60" rx="2" ${svgHint}/>
    <rect x="54" y="35" width="50" height="10" rx="1" ${svgStroke}/>
    <path d="M54 35 L42 40 L54 45 Z" ${svgFill}/>
    <path d="M54 35 L42 40 L54 45" ${svgStroke}/>
    ${svgLabel(84, 26, '3 mm blade')}
  `, 'Narrow parting-off blade cutting the part from the bar'),
  'Grooving tool (external / internal)': toolSvg(`
    <rect x="18" y="10" width="24" height="60" rx="2" ${svgHint}/>
    <rect x="58" y="26" width="46" height="28" rx="2" ${svgStroke}/>
    <rect x="48" y="33" width="10" height="14" rx="1" ${svgFill}/>
    <rect x="48" y="33" width="10" height="14" rx="1" ${svgStroke}/>
    ${svgLabel(82, 20, 'grooving insert')}
  `, 'Grooving tool with an insert ground to the groove width'),
  'Threading tool': toolSvg(`
    <rect x="36" y="30" width="66" height="20" rx="2" ${svgStroke}/>
    <path d="M36 28 L18 38 L18 42 L36 52" ${svgStroke}/>
    <path d="M18 38 L24 40 L18 42" ${svgThin}/>
    ${svgLabel(76, 22, '60° thread')}
  `, 'Threading tool with a 60 degree metric thread profile'),
  'Boring bar (internal turning tool)': toolSvg(`
    <circle cx="50" cy="40" r="24" ${svgHint}/>
    <rect x="38" y="36" width="70" height="8" rx="2" ${svgStroke}/>
    <path d="M38 36 L26 40 L38 44 Z" ${svgFill}/>
    <path d="M38 36 L26 40 L38 44" ${svgStroke}/>
    ${svgLabel(88, 28, 'boring bar')}
  `, 'Boring bar turning the inside of a bore'),
  'Form tool': toolSvg(`
    <rect x="40" y="30" width="62" height="20" rx="2" ${svgStroke}/>
    <path d="M40 30 V34 H28 V38 H20 V46 H28 V50 H40 Z" ${svgFill}/>
    <path d="M40 30 V34 H28 V38 H20 V46 H28 V50 H40" ${svgStroke}/>
    ${svgLabel(78, 22, 'profile')}
  `, 'Form tool ground to the finished profile'),
  'Round-nose (radius) tool': toolSvg(`
    <rect x="40" y="30" width="62" height="20" rx="2" ${svgStroke}/>
    <path d="M40 30 A12 12 0 0 0 40 50" ${svgStroke}/>
    <path d="M28 40 H40" ${svgHint}/>
    ${svgLabel(80, 22, 'R nose')}
  `, 'Round-nose turning tool with a large radius'),
  'Wiper insert': toolSvg(`
    <rect x="36" y="30" width="66" height="20" rx="2" ${svgStroke}/>
    <path d="M36 30 L22 34 L22 46 L36 50" ${svgStroke}/>
    <path d="M22 34 V46" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"/>
    ${svgLabel(76, 22, 'wiper')}
  `, 'Wiper insert with a flat edge that improves surface finish'),

  // --- Фрезы ---
  'End mill (square corner)': toolSvg(`
    <rect x="52" y="6" width="16" height="20" rx="2" ${svgStroke}/>
    <rect x="46" y="26" width="28" height="36" rx="2" ${svgStroke}/>
    <path d="M46 32 L74 44 M46 44 L74 56" ${svgThin}/>
    <path d="M46 62 H74" ${svgEdge}/>
    ${svgLabel(96, 46, 'Z4')}
  `, 'Square corner end mill with helical flutes and a flat bottom'),
  'Corner radius end mill': toolSvg(`
    <rect x="52" y="6" width="16" height="20" rx="2" ${svgStroke}/>
    <path d="M46 26 V54 Q46 62 54 62 H66 Q74 62 74 54 V26" ${svgStroke}/>
    <path d="M46 54 Q46 62 54 62" stroke="currentColor" stroke-width="3" fill="none" stroke-linecap="round"/>
    ${svgLabel(96, 46, 'R')}
  `, 'Corner radius end mill with rounded bottom corners'),
  'Ball nose end mill': toolSvg(`
    <rect x="52" y="6" width="16" height="20" rx="2" ${svgStroke}/>
    <path d="M46 26 V48 Q46 62 60 62 Q74 62 74 48 V26" ${svgStroke}/>
    ${svgLabel(96, 48, 'R = D/2')}
  `, 'Ball nose end mill with a hemispherical tip'),
  'Roughing end mill (hogger)': toolSvg(`
    <rect x="52" y="6" width="16" height="20" rx="2" ${svgStroke}/>
    <path d="M46 26 V34 L52 38 L46 42 L52 46 L46 50 L52 54 L46 58 V62 H74 V58 L68 54 L74 50 L68 46 L74 42 L68 38 L74 34 V26 Z" ${svgStroke}/>
    ${svgLabel(96, 46, 'hogger')}
  `, 'Roughing end mill with a serrated edge that breaks chips'),
  'Slot drill (2-flute end mill)': toolSvg(`
    <rect x="52" y="6" width="16" height="22" rx="2" ${svgStroke}/>
    <rect x="50" y="28" width="20" height="26" rx="2" ${svgStroke}/>
    <path d="M50 32 L70 46 M70 32 L50 46" ${svgThin}/>
    <path d="M50 54 L60 66 L70 54 Z" ${svgStroke}/>
    ${svgLabel(94, 44, '2 flutes')}
  `, 'Two-flute slot drill that can plunge and cut a slot'),
  'Chamfer mill (countersink)': toolSvg(`
    <rect x="52" y="6" width="16" height="18" rx="2" ${svgStroke}/>
    <path d="M48 24 V50 L60 62 L72 50 V24 Z" ${svgStroke}/>
    <path d="M48 50 L60 62 L72 50" ${svgEdge}/>
    ${svgLabel(92, 40, '90°')}
  `, 'Chamfer mill with a 90 degree included angle'),
  'T-slot cutter': toolSvg(`
    <rect x="52" y="6" width="16" height="26" rx="2" ${svgStroke}/>
    <rect x="56" y="32" width="8" height="14" ${svgStroke}/>
    <rect x="30" y="46" width="60" height="12" rx="2" ${svgStroke}/>
    ${svgLabel(100, 34, 'T-slot')}
  `, 'T-slot cutter with a wide head on a narrow neck'),
  'Dovetail cutter': toolSvg(`
    <rect x="52" y="6" width="16" height="20" rx="2" ${svgStroke}/>
    <path d="M52 26 L37 52 H83 L68 26" ${svgStroke}/>
    <path d="M37 52 H83" ${svgEdge}/>
    ${svgLabel(92, 40, '60°')}
  `, 'Dovetail cutter with 60 degree angled flutes'),
  'Woodruff keyseat cutter': toolSvg(`
    <rect x="54" y="6" width="12" height="22" rx="2" ${svgStroke}/>
    <circle cx="60" cy="44" r="16" ${svgStroke}/>
    <circle cx="60" cy="44" r="3" fill="currentColor"/>
    ${svgLabel(96, 48, 'keyseat')}
  `, 'Woodruff keyseat cutter with a semicircular profile'),
  'Thread mill': toolSvg(`
    <rect x="52" y="6" width="16" height="16" rx="2" ${svgStroke}/>
    <rect x="50" y="22" width="20" height="36" rx="2" ${svgStroke}/>
    <path d="M50 26 l6 3 -6 3 6 3 -6 3 6 3 -6 3 6 3 -6 3" ${svgThin}/>
    ${svgLabel(94, 44, 'helical')}
  `, 'Thread mill used with helical interpolation'),
  'Fly cutter': toolSvg(`
    <rect x="52" y="6" width="16" height="16" rx="2" ${svgStroke}/>
    <rect x="14" y="26" width="92" height="9" rx="3" ${svgStroke}/>
    <circle cx="60" cy="30" r="6" ${svgStroke}/>
    <path d="M14 35 L14 46 L23 40 Z" ${svgFill}/>
    <path d="M14 35 L14 46 L23 40" ${svgStroke}/>
    ${svgLabel(84, 20, '1 tooth')}
  `, 'Fly cutter with a single point tool in a wide arbor'),
  'Carbide burr (rotary file)': toolSvg(`
    <rect x="56" y="6" width="8" height="18" rx="2" ${svgStroke}/>
    <ellipse cx="60" cy="44" rx="13" ry="19" ${svgStroke}/>
    <path d="M50 32 L70 56 M70 32 L50 56 M60 26 V62" ${svgThin}/>
    ${svgLabel(94, 44, 'burr')}
  `, 'Carbide burr with many small flutes for deburring'),
  'Face mill / shell mill': toolSvg(`
    <rect x="56" y="6" width="8" height="14" rx="2" ${svgStroke}/>
    <rect x="16" y="28" width="88" height="18" rx="8" ${svgStroke}/>
    <rect x="20" y="46" width="10" height="5" rx="1" fill="currentColor" opacity=".5"/>
    <rect x="38" y="46" width="10" height="5" rx="1" fill="currentColor" opacity=".5"/>
    <rect x="56" y="46" width="10" height="5" rx="1" fill="currentColor" opacity=".5"/>
    <rect x="74" y="46" width="10" height="5" rx="1" fill="currentColor" opacity=".5"/>
    <rect x="92" y="46" width="10" height="5" rx="1" fill="currentColor" opacity=".5"/>
    ${svgLabel(60, 74, 'Z5 inserts')}
  `, 'Face mill with replaceable inserts around the edge'),
  'Slab mill (plain milling cutter)': toolSvg(`
    <rect x="14" y="28" width="92" height="24" rx="6" ${svgStroke}/>
    <path d="M26 28 V52 M38 28 V52 M50 28 V52 M62 28 V52 M74 28 V52 M86 28 V52 M98 28 V52" ${svgThin}/>
    <circle cx="60" cy="40" r="4" ${svgStroke}/>
    ${svgLabel(60, 74, 'slab mill')}
  `, 'Slab mill with straight teeth on a horizontal arbor'),
  'Side and face cutter': toolSvg(`
    <circle cx="60" cy="42" r="22" ${svgStroke}/>
    <ellipse cx="60" cy="42" rx="5" ry="22" ${svgHint}/>
    <path d="M60 20 l-3 -5 M60 64 l-3 5 M38 42 l-5 -3 M82 42 l5 -3" ${svgThin}/>
    <circle cx="60" cy="42" r="5" ${svgStroke}/>
    ${svgLabel(96, 22, 'side &amp; face')}
  `, 'Side and face cutter with teeth on the rim and both sides'),
  'Slitting saw': toolSvg(`
    <rect x="56" y="6" width="8" height="12" rx="1" ${svgStroke}/>
    <circle cx="60" cy="42" r="26" stroke="currentColor" stroke-width="1.5" fill="none"/>
    <circle cx="60" cy="42" r="20" ${svgHint}/>
    <circle cx="60" cy="42" r="5" ${svgStroke}/>
    ${svgLabel(96, 22, 'thin blade')}
  `, 'Thin slitting saw for deep narrow slots'),
  'Angular milling cutter': toolSvg(`
    <rect x="52" y="6" width="16" height="16" rx="2" ${svgStroke}/>
    <path d="M40 56 L60 22 L80 56" ${svgStroke}/>
    ${svgLabel(60, 74, '60° included')}
  `, 'Angular milling cutter with a 60 degree included angle'),
  'Convex / concave (radius) cutter': toolSvg(`
    <path d="M12 56 H34 A12 12 0 0 1 58 56 H70 A12 12 0 0 0 94 56 H108" stroke="currentColor" stroke-width="2.4" fill="none"/>
    ${svgLabel(46, 30, 'convex')}
    ${svgLabel(82, 74, 'concave')}
  `, 'Form cutters producing a convex edge and a concave groove'),
  'Gear hob': toolSvg(`
    <rect x="56" y="6" width="8" height="14" rx="1" ${svgStroke}/>
    <rect x="34" y="20" width="52" height="36" rx="6" ${svgStroke}/>
    <path d="M40 22 L56 54 M52 22 L68 54 M64 22 L80 54" ${svgThin}/>
    <path d="M46 20 V56 M62 20 V56 M78 20 V56" ${svgHint}/>
    ${svgLabel(60, 74, 'gear hob')}
  `, 'Gear hob with helical cutting edges and gashes')
};

function renderTooling() {
  const q = norm(search.value);
  const groups = toolingData
    .map((g) => ({
      ...g,
      items: g.items.filter((i) => !q || norm([i.name, i.desc, i.ru || '', i.descRu || ''].join(' ')).includes(q))
    }))
    .filter((g) => g.items.length);

  if (!groups.length) {
    toolingCards.innerHTML = '<p class="empty">Инструмент не найден. Измени запрос.</p>';
    return;
  }

  toolingCards.innerHTML = groups.map((g) => `<section class="tool-group" aria-label="${esc(g.group)}">
      <h3 class="tool-group-title">${esc(g.group)} <span class="tool-group-ru">· ${esc(g.groupRu)}</span> <span class="badge">${g.items.length}</span></h3>
      <div class="stack">
        ${g.items.map((i) => `<article class="info-card">
          <h4>${esc(i.name)}${i.ru ? ` <span class="tool-name-ru">${esc(i.ru)}</span>` : ''}</h4>
          ${TOOL_ICONS[i.name] ? `<div class="tool-figure">${TOOL_ICONS[i.name]}</div>` : ''}
          <p>${esc(i.descRu || i.desc)}</p>
        </article>`).join('')}
      </div>
    </section>`).join('');
}

// ===== Допуски и посадки =====
function renderTolerances() {
  // Приводим запрос и данные к одному виду: дефис/минус и пробелы вокруг «/».
  const tidy = (s) => norm(s).replace(/[–−]/g, '-').replace(/\s*\/\s*/g, '/');
  const q = tidy(search.value);
  const groups = toleranceData.map((t) => ({
    ...t,
    rows: t.rows.filter((row) => !q || tidy(row.join(' ')).includes(q) || norm(t.title).includes(q) || t.columns.some((c) => tidy(c).includes(q)))
  })).filter((t) => t.rows.length);

  if (!groups.length) {
    toleranceCards.innerHTML = '<p class="empty">Ничего не найдено. Измени запрос.</p>';
    return;
  }

  toleranceCards.innerHTML = groups.map((t) => {
    const body = t.rows.map(([range, ...values]) => `<tr>
          <td class="tol-range">${esc(range)}</td>
          ${values.map((v) => `<td class="tol-value">${esc(String(v).replace('/', ' / '))}</td>`).join('')}
        </tr>`).join('');
    return `<section class="tol-group" aria-label="${esc(t.title)}">
      <h3>${esc(t.title)}</h3>
      <p class="hint">${esc(t.note)}</p>
      <div class="table-wrap" tabindex="0" role="region" aria-label="Таблица: ${esc(t.title)}">
        <table class="tol-table">
          <caption class="sr-only">${esc(t.title)}: предельные отклонения по ISO 286, мм</caption>
          <thead><tr><th scope="col">Размер, мм</th>${t.columns.map((c) => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead>
          <tbody>${body}</tbody>
        </table>
      </div>
    </section>`;
  }).join('');
}

// ===== Калькуляторы =====
function calcFieldMarkup(field) {
  if (field.type === 'select') {
    return `<label class="field"><span>${esc(field.label)}</span><select data-field="${esc(field.id)}">${(field.options || []).map((o) => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join('')}</select></label>`;
  }
  return `<label class="field"><span>${esc(field.label)}</span><input type="text" inputmode="decimal" autocomplete="off" data-field="${esc(field.id)}" placeholder="${esc(field.placeholder || '0')}"></label>`;
}

function renderCalculators() {
  if (!CALCS.length) {
    calcContainer.innerHTML = '<p class="empty">Калькуляторы не загрузились. Переустанови приложение или открой сайт с интернетом.</p>';
    return;
  }
  const groups = Array.from(new Set(CALCS.map((c) => c.group)));
  calcContainer.innerHTML = groups.map((group) => `<section class="calc-group" aria-label="${esc(group)}">
      <h3 class="calc-group-title">${esc(group)}</h3>
      <div class="calc-grid">
        ${CALCS.filter((c) => c.group === group).map((c) => `<article class="calc-card" data-calc="${esc(c.id)}">
          <h4>${esc(c.title)}</h4>
          <p class="formula">${esc(c.formula)}</p>
          <fieldset class="calc-fields">
            <legend class="sr-only">${esc(c.title)}</legend>
            ${c.fields.map(calcFieldMarkup).join('')}
          </fieldset>
          <div class="calc-actions">
            <button type="button" class="btn primary" data-action="calc">Рассчитать</button>
            <button type="button" class="btn ghost" data-action="clear">Очистить</button>
          </div>
          <p class="calc-result" role="status" aria-atomic="true" data-result>Результат: —</p>
        </article>`).join('')}
      </div>
    </section>`).join('');
}

const hasInvalidNumber = (value) => {
  if (typeof value === 'number') return !Number.isFinite(value);
  if (Array.isArray(value)) return value.some(hasInvalidNumber);
  if (value && typeof value === 'object') return Object.values(value).some(hasInvalidNumber);
  return false;
};

// Поддерживает «1000.5», «1000,5» и «1.000,5» (последний разделитель — десятичный).
function parseNumber(raw) {
  let s = String(raw).trim().replace(/\s+/g, '');
  if (!s) return NaN;
  const hasComma = s.includes(',');
  const hasDot = s.includes('.');
  if (hasComma && hasDot) {
    s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (hasComma) {
    s = s.replace(',', '.');
  }
  if ((s.match(/\./g) || []).length > 1 || s.includes(',')) return NaN;
  return Number(s);
}

function readCalcValues(card, calc) {
  const values = {};
  let allFilled = true;
  calc.fields.forEach((field) => {
    const el = card.querySelector(`[data-field="${field.id}"]`);
    if (!el) {
      allFilled = false;
      return;
    }
    if (field.type === 'select') {
      values[field.id] = el.value;
      return;
    }
    const num = parseNumber(el.value);
    if (!Number.isFinite(num)) allFilled = false;
    values[field.id] = num;
  });
  return { values, allFilled };
}

calcContainer.addEventListener('click', (event) => {
  const btn = event.target.closest('[data-action]');
  if (!btn) return;
  const card = btn.closest('.calc-card');
  if (!card) return;
  const calc = CALCS.find((c) => c.id === card.dataset.calc);
  const result = card.querySelector('[data-result]');
  if (!calc || !result) return;

  if (btn.dataset.action === 'clear') {
    card.querySelectorAll('input[data-field]').forEach((input) => { input.value = ''; });
    card.querySelectorAll('select[data-field]').forEach((select) => { select.selectedIndex = 0; });
    result.textContent = 'Результат: —';
    result.classList.remove('error');
    return;
  }

  const { values, allFilled } = readCalcValues(card, calc);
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

  const calculated = calc.compute(values);
  if (hasInvalidNumber(calculated)) {
    result.textContent = 'Результат выходит за допустимый числовой диапазон. Проверь введённые значения.';
    result.classList.add('error');
    return;
  }
  result.textContent = 'Результат: ' + calc.format(calculated, values);
  result.classList.remove('error');
});

// ===== Ошибки =====
function renderErrors() {
  const q = norm(search.value);
  const list = errorsDB.filter((e) => {
    if (!q) return true;
    return norm([e.code, e.title, e.cause, e.symptoms, e.solution, e.warning].join(' ')).includes(q);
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
  const q = norm(search.value);
  const list = controllersDB.filter((c) => {
    if (!q) return true;
    return norm([c.name, c.features, c.syntax, c.differences, c.warning || ''].join(' ')).includes(q);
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

// ===== Станки =====
function renderMachines() {
  const q = norm(search.value);
  const list = machinesData.filter((m) => {
    if (!q) return true;
    const plain = String([m.description, m.scheme, m.operation, m.maintenance].join(' ')).replace(/<[^>]+>/g, ' ');
    const hay = [
      m.name, m.manufacturer, m.kind, m.control, (m.aliases || []).join(' '), (m.badges || []).join(' '),
      (m.specs || []).map((row) => row.join(' ')).join(' '), plain, m.warning || '', m.source || ''
    ];
    return norm(hay.join(' ')).includes(q);
  });

  if (!list.length) {
    machinesCards.innerHTML = '<p class="empty">Станки не найдены. Измени запрос.</p>';
    return;
  }

  machinesCards.innerHTML = list.map((m) => `<article class="info-card machine-card" data-machine="${esc(m.id || '')}">
      <h3>${esc(m.name)}</h3>
      ${(m.badges || []).length ? `<p class="badge-row">${m.badges.map((b) => `<span class="badge">${esc(b)}</span>`).join(' ')}</p>` : ''}
      ${m.description || ''}
      ${m.scheme || ''}
      ${(m.specs || []).length ? `<h4>Технические характеристики</h4>
      <div class="table-wrap" tabindex="0" role="region" aria-label="Таблица: технические характеристики ${esc(m.name)}">
        <table>
          <thead>
            <tr><th scope="col">Параметр</th><th scope="col">Значение</th></tr>
          </thead>
          <tbody>${m.specs.map((row) => `<tr><td>${esc(row[0])}</td><td>${esc(row[1])}</td></tr>`).join('')}</tbody>
        </table>
      </div>` : ''}
      ${m.operation || ''}
      ${m.maintenance || ''}
      ${m.warning ? `<p class="warn">⚠ ${esc(m.warning)}</p>` : ''}
      ${m.source ? `<p class="source-note">Источник: ${esc(m.source)}</p>` : ''}
    </article>`).join('');
}

// ===== Важно знать =====
function renderNotes() {
  const q = norm(search.value);
  let visible = 0;
  $$('[data-note]', notesView).forEach((el) => {
    const match = !q || norm(el.dataset.search || '').includes(q) || norm(el.textContent).includes(q);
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
  else if (currentSection === 'tooling') renderTooling();
  else if (currentSection === 'tolerances') renderTolerances();
  else if (currentSection === 'errors') renderErrors();
  else if (currentSection === 'controllers') renderControllers();
  else if (currentSection === 'machines') renderMachines();
  else if (currentSection === 'notes') renderNotes();
}

// Активная вкладка не должна оставаться за краем горизонтальной ленты:
// прокручиваем только саму ленту вкладок, не трогая прокрутку страницы.
function revealTab(tab) {
  const bar = tab.parentElement;
  if (!bar || bar.scrollWidth <= bar.clientWidth) return;
  const barRect = bar.getBoundingClientRect();
  const tabRect = tab.getBoundingClientRect();
  const pad = 12;
  let target = bar.scrollLeft;
  if (tabRect.left < barRect.left) target = bar.scrollLeft - (barRect.left - tabRect.left) - pad;
  else if (tabRect.right > barRect.right) target = bar.scrollLeft + (tabRect.right - barRect.right) + pad;
  else return;
  const max = bar.scrollWidth - bar.clientWidth;
  target = Math.max(0, Math.min(max, target));
  if (bar.scrollTo) bar.scrollTo({ left: target, behavior: 'smooth' });
  else bar.scrollLeft = target;
}
function switchSection(section) {
  currentSection = section;
  $$('.main-tabs .tab').forEach((t) => {
    const active = t.dataset.section === section;
    t.classList.toggle('active', active);
    t.setAttribute('aria-pressed', String(active));
    if (active) revealTab(t);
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

// Колесо мыши над горизонтальной лентой (вкладки, схемы станков) листает её в сторону
// (на телефоне лента листается свайпом; полоса прокрутки скрыта).
function scrollHorizontallyByWheel(el, event) {
  if (el.scrollWidth <= el.clientWidth) return;
  const raw = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
  if (!raw) return;
  const unit = event.deltaMode === 1 ? 32 : event.deltaMode === 2 ? el.clientWidth : 1;
  const max = el.scrollWidth - el.clientWidth;
  const before = el.scrollLeft;
  el.scrollLeft = Math.max(0, Math.min(max, before + raw * unit));
  if (el.scrollLeft !== before) event.preventDefault();
}

const tabsBar = $('.main-tabs');
if (tabsBar) {
  tabsBar.addEventListener('wheel', (event) => scrollHorizontallyByWheel(tabsBar, event), { passive: false });
}
machinesCards.addEventListener('wheel', (event) => {
  const box = event.target.closest('.machine-scroll');
  if (box) scrollHorizontallyByWheel(box, event);
}, { passive: false });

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
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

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
  const installed = isStandalone();
  installBtn.classList.toggle('hide', installed);
  installBtn.setAttribute('aria-hidden', String(installed));
  installBtn.tabIndex = installed ? -1 : 0;
  if (installed) help.classList.add('hide');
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
  installBtn.classList.add('hide');
  installBtn.setAttribute('aria-hidden', 'true');
  installBtn.tabIndex = -1;
  help.classList.add('hide');
});

installBtn.addEventListener('click', async () => {
  if (isStandalone()) {
    installBtn.classList.add('hide');
    help.classList.add('hide');
    return;
  }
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
    navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.warn('Service Worker не зарегистрирован:', err);
    });
  });
}

// ===== Инициализация =====
async function loadCalculators() {
  try {
    ({ CALCS } = await import('./calc.js'));
  } catch (e) {
    console.warn('calc.js не загружен:', e);
  }
  renderCalculators();
}
loadCalculators();
applyLayout();
switchSection('codes');

// ===== Новогодняя тема =====
const FESTIVE_KEY = 'cnc-book-festive';
const festiveBtn = $('#festiveBtn');
const garlandSvg = $('#garland');
const garlandLayer = $('#garlandLayer');
const snowCanvas = $('#snow');
const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
let festiveOn = false;
let stopSnow = null;

function readFestive() {
  try {
    const saved = localStorage.getItem(FESTIVE_KEY);
    if (saved === '0' || saved === '1') return saved === '1';
  } catch (e) { /* приватный режим */ }
  return new Date().getMonth() === 11; // в декабре включаем по умолчанию
}

function drawGarland() {
  if (!garlandSvg) return;
  if (!festiveOn) {
    garlandSvg.innerHTML = '';
    return;
  }
  const width = Math.max(320, (garlandLayer && garlandLayer.clientWidth) || window.innerWidth);
  const height = 44;
  garlandSvg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  garlandSvg.setAttribute('width', String(width));
  garlandSvg.setAttribute('height', String(height));

  const scallops = Math.max(2, Math.round(width / 240));
  const segWidth = width / scallops;
  const sag = 14;
  let wire = 'M0 6';
  for (let i = 0; i < scallops; i += 1) {
    wire += ` Q ${(i * segWidth + segWidth / 2).toFixed(1)} ${6 + sag * 2} ${((i + 1) * segWidth).toFixed(1)} 6`;
  }

  const bulbs = [];
  const count = Math.max(6, Math.round(width / 52));
  for (let k = 0; k < count; k += 1) {
    const x = ((k + 0.5) / count) * width;
    const seg = Math.min(scallops - 1, Math.floor(x / segWidth));
    const t = (x - seg * segWidth) / segWidth;
    const wireY = 6 + 4 * sag * t * (1 - t);
    const y = wireY + 7;
    const delay = (k * 0.45) % 6;
    bulbs.push(`<g class="bulb" style="animation-delay:${delay ? '-' + delay.toFixed(2) : '0'}s"><line class="bulb-cap" x1="${x.toFixed(1)}" y1="${(wireY + 1).toFixed(1)}" x2="${x.toFixed(1)}" y2="${(y - 4).toFixed(1)}"/><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4"/></g>`);
  }

  garlandSvg.innerHTML = `<path class="wire" d="${wire}"/>${bulbs.join('')}`;
}

function startSnow() {
  const ctx = snowCanvas && snowCanvas.getContext('2d');
  if (!ctx) return null;

  let frame = 0;
  let flakes = [];
  let width = 0;
  let height = 0;
  let resizeTimer = 0;

  const newFlake = (anywhere) => {
    const r = 0.8 + Math.random() * 2.2;
    const alpha = 0.25 + Math.random() * 0.5;
    // Строки цвета считаются один раз на снежинку, а не каждый кадр.
    return {
      x: Math.random() * width,
      y: anywhere ? Math.random() * height : -12,
      r,
      vy: 0.25 + r * 0.22,
      vx: (Math.random() - 0.5) * 0.35,
      phase: Math.random() * Math.PI * 2,
      dark: `rgba(220,235,255,${alpha.toFixed(3)})`,
      light: `rgba(70,110,150,${(alpha * 0.7).toFixed(3)})`
    };
  };

  const applySize = () => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const nextWidth = snowCanvas.clientWidth || window.innerWidth;
    const nextHeight = snowCanvas.clientHeight || window.innerHeight;
    const widthChanged = nextWidth !== width;
    width = nextWidth;
    height = nextHeight;
    snowCanvas.width = Math.round(width * dpr);
    snowCanvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = Math.max(30, Math.min(150, Math.round((width * height) / 16000)));
    if (widthChanged || !flakes.length) flakes = Array.from({ length: count }, () => newFlake(true));
    else {
      while (flakes.length < count) flakes.push(newFlake(true));
      if (flakes.length > count) flakes.length = count;
    }
  };

  const onResize = () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(applySize, 150);
  };

  const clearCanvas = () => {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, snowCanvas.width, snowCanvas.height);
    ctx.restore();
  };

  const tick = () => {
    clearCanvas();
    const light = document.documentElement.dataset.theme === 'light';
    const now = performance.now() / 1000;
    for (let i = 0; i < flakes.length; i += 1) {
      const f = flakes[i];
      f.y += f.vy;
      f.x += f.vx + Math.sin(now + f.phase) * 0.25;
      if (f.y - f.r > height) flakes[i] = newFlake(false);
      if (f.x < -12) f.x = width + 12;
      else if (f.x > width + 12) f.x = -12;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fillStyle = light ? f.light : f.dark;
      ctx.fill();
    }
    frame = requestAnimationFrame(tick);
  };

  const onVisibility = () => {
    cancelAnimationFrame(frame);
    if (!document.hidden) frame = requestAnimationFrame(tick);
  };

  applySize();
  window.addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', onVisibility);
  frame = requestAnimationFrame(tick);

  return () => {
    cancelAnimationFrame(frame);
    clearTimeout(resizeTimer);
    window.removeEventListener('resize', onResize);
    document.removeEventListener('visibilitychange', onVisibility);
    clearCanvas();
  };
}

function applyFestive(on, save) {
  festiveOn = on;
  document.documentElement.dataset.festive = on ? 'on' : 'off';
  if (festiveBtn) festiveBtn.setAttribute('aria-pressed', String(on));
  if (save) {
    try { localStorage.setItem(FESTIVE_KEY, on ? '1' : '0'); } catch (e) { /* приватный режим */ }
  }
  drawGarland();
  if (stopSnow) {
    stopSnow();
    stopSnow = null;
  }
  if (on && !reducedMotionQuery.matches) stopSnow = startSnow();
}

// resize может срабатывать десятки раз в секунду: гирлянду перестраиваем не чаще кадра.
let garlandFrame = 0;
function scheduleGarland() {
  if (garlandFrame) return;
  garlandFrame = requestAnimationFrame(() => {
    garlandFrame = 0;
    drawGarland();
  });
}

if (festiveBtn) festiveBtn.addEventListener('click', () => applyFestive(!festiveOn, true));
window.addEventListener('resize', scheduleGarland);
if (reducedMotionQuery.addEventListener) reducedMotionQuery.addEventListener('change', () => applyFestive(festiveOn, false));
else if (reducedMotionQuery.addListener) reducedMotionQuery.addListener(() => applyFestive(festiveOn, false));
applyFestive(readFestive(), false);
