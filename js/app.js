import { D, params, programExamples, turningData, errorsDB, controllersDB } from './data.js';

// === Тема ===
const themeButton = document.getElementById('themeBtn');
function applyTheme(theme) {
  const selected = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = selected;
  document.documentElement.style.colorScheme = selected;
  themeButton.textContent = selected === 'dark' ? 'Светлая тема' : 'Тёмная тема';
  themeButton.setAttribute('aria-label', selected === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему');
  try { localStorage.setItem('cnc-book-theme', selected); } catch (e) {}
}
let savedTheme = 'dark';
try { savedTheme = localStorage.getItem('cnc-book-theme') || 'dark'; } catch (e) {}
applyTheme(savedTheme);
themeButton.addEventListener('click', () => applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'));

// === Состояние ===
let cycleGroup = 'all';
let kind = 'all';
let currentSection = 'codes';
const cards = document.getElementById('cards');
const search = document.getElementById('search');
const machine = document.getElementById('machine');
const control = document.getElementById('control');

function matchesMachine(x) { return machine.value === 'all' || x.type === 'Все' || x.type.split(', ').includes(machine.value); }
function matchesControl(x) { return control.value === 'all' || x.controls === 'Все' || x.controls.includes(control.value) || x.controls.includes('совместимые') || x.controls.includes('Зависит'); }
function resetCycleGroup() {
  cycleGroup = 'all';
  document.querySelectorAll('[data-cycle-group]').forEach(z => z.classList.toggle('active', z.dataset.cycleGroup === 'all'));
}

// === Рендеринг команд ===
function renderCodes() {
  const q = search.value.trim().toLowerCase();
  const isCycleView = kind === 'CYCLE' && currentSection === 'codes';
  document.getElementById('cyclePanel').classList.toggle('hide', !isCycleView);
  
  let arr = D.filter(x => {
    const isCycle = x.code.startsWith('CYCLE');
    const kindMatch = kind === 'all' || (kind === 'CYCLE' ? isCycle : x.code.startsWith(kind));
    const groupMatch = !isCycle || !isCycleView || cycleGroup === 'all' || x.group === cycleGroup;
    return kindMatch && groupMatch && matchesMachine(x) && matchesControl(x) && (!q || [x.code, x.name, x.params, x.example, x.type, x.controls, x.warning, x.group || ''].join(' ').toLowerCase().includes(q));
  });

  document.getElementById('count').textContent = arr.length + (isCycleView ? ' циклов' : ' команд');
  document.getElementById('listTitle').textContent = isCycleView ? 'Циклы SINUMERIK 840D' : kind === 'G' ? 'G-коды' : kind === 'M' ? 'M-коды' : 'Справочник команд';
  
  if (!arr.length) {
    cards.innerHTML = '<div class="empty">Ничего не найдено. Попробуй изменить запрос или фильтры.</div>';
    return;
  }

  const cardMarkup = arr.map(x => {
    const isCycle = x.code.startsWith('CYCLE');
    const details = isCycle
      ? `<div class="cycle-label">${x.group}</div><div class="kv"><span class="k">Назначение</span><span class="v">${x.name}</span></div><div class="kv"><span class="k">Вызов</span><span class="v"><div class="cycle-call">${x.example}</div></span></div><div class="kv"><span class="k">Параметры</span><span class="v">${x.params}</span></div><div class="kv"><span class="k">Стойка</span><span class="v">SINUMERIK 840D</span></div><div class="warn">⚠ ${x.warning}</div>`
      : `<div class="kv"><span class="k">Параметры</span><span class="v">${x.params}</span></div><div class="kv"><span class="k">Пример</span><span class="v"><div class="example">${x.example}</div></span></div><div class="kv"><span class="k">Совместимость</span><span class="v">${x.controls}</span></div><div class="warn">⚠ ${x.warning}</div>`;
    return `<details class="item"><summary><span class="code${isCycle ? ' cycle-code' : ''}">${x.code}</span><span><span class="itemtitle">${x.name}</span><span class="sub">${isCycle ? x.group + ' · SINUMERIK 840D' : x.type + ' · ' + x.controls}</span></span><span class="chev">⌄</span></summary><div class="detail">${details}</div></details>`;
  });

  // Независимые колонки
  const columnCount = window.matchMedia('(min-width:1280px)').matches ? 3 : window.matchMedia('(min-width:760px)').matches ? 2 : 1;
  const columns = Array.from({ length: columnCount }, () => []);
  cardMarkup.forEach((html, index) => columns[index % columnCount].push(html));
  cards.innerHTML = columns.map(items => `<div class="column-wrap">${items.join('')}</div>`).join('');
}

// === Рендеринг параметров ===
function renderParams() {
  document.getElementById('paramRows').innerHTML = params
    .filter(p => !search.value || p.join(' ').toLowerCase().includes(search.value.toLowerCase()))
    .map(p => `<tr><td>${p[0]}</td><td>${p[1]}</td><td><code>${p[2]}</code></td><td>${p[3]}</td></tr>`).join('');
}

// === Рендеринг примеров УП ===
function renderExamples() {
  const q = search.value.trim().toLowerCase();
  const filtered = programExamples.filter(ex => !q || ex.title.toLowerCase().includes(q) || ex.control.toLowerCase().includes(q));
  const container = document.getElementById('examplesCards');
  
  if (!filtered.length) { container.innerHTML = '<div class="empty">Примеры не найдены.</div>'; return; }

  container.innerHTML = filtered.map((ex, idx) => {
    const codeId = `prog-${idx}`;
    const lines = ex.code.split('\n').map((line, i) => `<div class="code-line"><span class="line-num">${i + 1}</span><span>${line}</span></div>`).join('');
    const expl = ex.explanation.map(e => `<li class="explanation-item"><code>${e.line}</code> — ${e.desc}</li>`).join('');
    
    return `<div class="item">
      <div class="detail">
        <div style="display:flex;justify-content:space-between;align-items:start;gap:10px;">
          <h3 style="margin:0;font-size:15px;color:var(--accent)">${ex.title}</h3>
          <span class="pill" style="font-size:10px">${ex.control}</span>
        </div>
        <div class="code-block-wrapper">
          <button class="copy-btn" onclick="copyCode('${codeId}')">Копировать</button>
          <pre class="code-block" id="${codeId}">${lines}</pre>
        </div>
        <ul class="explanation-list">${expl}</ul>
        <div class="warn">⚠ ${ex.warning}</div>
      </div>
    </div>`;
  }).join('');
}

window.copyCode = function(id) {
  const text = document.getElementById(id).innerText;
  navigator.clipboard.writeText(text).then(() => {
    const btn = document.querySelector(`button[onclick="copyCode('${id}')"]`);
    const orig = btn.textContent;
    btn.textContent = 'Скопировано!';
    setTimeout(() => btn.textContent = orig, 1500);
  });
};

// === Рендеринг токарной обработки ===
function renderTurning() {
  const container = document.getElementById('turningCards');
  container.innerHTML = turningData.map(t => `
    <div class="item">
      <div class="detail">
        <h3 style="margin:0 0 8px;font-size:15px;color:var(--accent)">${t.title}</h3>
        ${t.control ? `<span class="pill" style="font-size:10px;margin-bottom:8px;display:inline-block">${t.control}</span>` : ''}
        <div style="font-size:13px;line-height:1.5">${t.content}</div>
        ${t.warning ? `<div class="warn" style="margin-top:10px">⚠ ${t.warning}</div>` : ''}
      </div>
    </div>
  `).join('');
}

// === Рендеринг калькуляторов ===
function renderCalculators() {
  document.getElementById('calcContainer').innerHTML = `
    <div class="calc-card">
      <h3>Обороты шпинделя (n)</h3>
      <div class="calc-formula">n = (1000 × Vc) / (π × D)</div>
      <div class="calc-row"><label>Скорость резания (Vc), м/мин</label><input type="number" id="c_vc" step="0.1" placeholder="150"></div>
      <div class="calc-row"><label>Диаметр (D), мм</label><input type="number" id="c_d" step="0.1" placeholder="20"></div>
      <div class="calc-actions">
        <button class="calc-btn" onclick="calcRPM()">Рассчитать</button>
        <button class="calc-btn reset" onclick="resetCalc('c_vc','c_d','res_rpm')">Очистить</button>
      </div>
      <div class="calc-result" id="res_rpm">Результат: —</div>
    </div>
    <div class="calc-card">
      <h3>Скорость резания (Vc)</h3>
      <div class="calc-formula">Vc = (π × D × n) / 1000</div>
      <div class="calc-row"><label>Диаметр (D), мм</label><input type="number" id="c_d2" step="0.1" placeholder="20"></div>
      <div class="calc-row"><label>Обороты (n), об/мин</label><input type="number" id="c_n" step="1" placeholder="2500"></div>
      <div class="calc-actions">
        <button class="calc-btn" onclick="calcVc()">Рассчитать</button>
        <button class="calc-btn reset" onclick="resetCalc('c_d2','c_n','res_vc')">Очистить</button>
      </div>
      <div class="calc-result" id="res_vc">Результат: —</div>
    </div>
    <div class="calc-card">
      <h3>Минутная подача (Vf)</h3>
      <div class="calc-formula">Vf = fz × z × n</div>
      <div class="calc-row"><label>Подача на зуб (fz), мм</label><input type="number" id="c_fz" step="0.01" placeholder="0.1"></div>
      <div class="calc-row"><label>Число зубьев (z)</label><input type="number" id="c_z" step="1" placeholder="4"></div>
      <div class="calc-row"><label>Обороты (n), об/мин</label><input type="number" id="c_n2" step="1" placeholder="3000"></div>
      <div class="calc-actions">
        <button class="calc-btn" onclick="calcVf()">Рассчитать</button>
        <button class="calc-btn reset" onclick="resetCalc('c_fz','c_z','c_n2','res_vf')">Очистить</button>
      </div>
      <div class="calc-result" id="res_vf">Результат: —</div>
    </div>
    <div class="calc-card">
      <h3>Глубина резания (ap)</h3>
      <div class="calc-formula">ap = (D_исх - D_кон) / 2</div>
      <div class="calc-row"><label>Исходный диаметр, мм</label><input type="number" id="c_d_in" step="0.1" placeholder="50"></div>
      <div class="calc-row"><label>Конечный диаметр, мм</label><input type="number" id="c_d_out" step="0.1" placeholder="46"></div>
      <div class="calc-actions">
        <button class="calc-btn" onclick="calcAp()">Рассчитать</button>
        <button class="calc-btn reset" onclick="resetCalc('c_d_in','c_d_out','res_ap')">Очистить</button>
      </div>
      <div class="calc-result" id="res_ap">Результат: —</div>
    </div>
  `;
}

window.calcRPM = () => {
  const vc = parseFloat(document.getElementById('c_vc').value);
  const d = parseFloat(document.getElementById('c_d').value);
  const res = document.getElementById('res_rpm');
  if (!vc || !d || d <= 0) { res.textContent = 'Введите корректные значения (D > 0)'; res.className = 'calc-result error'; return; }
  res.textContent = Math.round((1000 * vc) / (Math.PI * d)) + ' об/мин';
  res.className = 'calc-result';
};
window.calcVc = () => {
  const d = parseFloat(document.getElementById('c_d2').value);
  const n = parseFloat(document.getElementById('c_n').value);
  const res = document.getElementById('res_vc');
  if (!d || !n || d <= 0) { res.textContent = 'Введите корректные значения'; res.className = 'calc-result error'; return; }
  res.textContent = ((Math.PI * d * n) / 1000).toFixed(1) + ' м/мин';
  res.className = 'calc-result';
};
window.calcVf = () => {
  const fz = parseFloat(document.getElementById('c_fz').value);
  const z = parseFloat(document.getElementById('c_z').value);
  const n = parseFloat(document.getElementById('c_n2').value);
  const res = document.getElementById('res_vf');
  if (!fz || !z || !n) { res.textContent = 'Заполните все поля'; res.className = 'calc-result error'; return; }
  res.textContent = (fz * z * n).toFixed(0) + ' мм/мин';
  res.className = 'calc-result';
};
window.calcAp = () => {
  const din = parseFloat(document.getElementById('c_d_in').value);
  const dout = parseFloat(document.getElementById('c_d_out').value);
  const res = document.getElementById('res_ap');
  if (!din || !dout || din <= dout) { res.textContent = 'Исходный диаметр должен быть больше конечного'; res.className = 'calc-result error'; return; }
  res.textContent = ((din - dout) / 2).toFixed(2) + ' мм';
  res.className = 'calc-result';
};
window.resetCalc = (...ids) => {
  ids.slice(0, -1).forEach(id => document.getElementById(id).value = '');
  const resId = ids[ids.length - 1];
  document.getElementById(resId).textContent = 'Результат: —';
  document.getElementById(resId).className = 'calc-result';
};

// === Рендеринг ошибок ===
function renderErrors() {
  const q = search.value.trim().toLowerCase();
  const filtered = errorsDB.filter(e => !q || e.title.toLowerCase().includes(q) || e.code.toLowerCase().includes(q));
  document.getElementById('errorsCards').innerHTML = filtered.map(e => `
    <div class="item error-card">
      <div class="detail">
        <div class="code">${e.code}</div>
        <h3 style="margin:0 0 8px;font-size:15px">${e.title}</h3>
        <div class="kv"><span class="k">Причина</span><span class="v">${e.cause}</span></div>
        <div class="kv"><span class="k">Симптомы</span><span class="v">${e.symptoms}</span></div>
        <div class="kv"><span class="k">Решение</span><span class="v">${e.solution}</span></div>
        <div class="warn">⚠ ${e.warning}</div>
      </div>
    </div>
  `).join('');
}

// === Рендеринг стоек ===
function renderControllers() {
  const q = search.value.trim().toLowerCase();
  const filtered = controllersDB.filter(c => !q || c.name.toLowerCase().includes(q));
  document.getElementById('controllersCards').innerHTML = filtered.map(c => `
    <div class="item controller-card">
      <div class="detail">
        <h3 style="margin:0 0 8px;font-size:16px">${c.name}</h3>
        <div class="kv"><span class="k">Особенности</span><span class="v">${c.features}</span></div>
        <div class="kv"><span class="k">Синтаксис</span><span class="v">${c.syntax}</span></div>
        <div class="kv"><span class="k">Отличия</span><span class="v">${c.differences}</span></div>
      </div>
    </div>
  `).join('');
}

// === Управление вкладками ===
function switchSection(section) {
  currentSection = section;
  document.querySelectorAll('.main-tabs .tab').forEach(t => t.classList.toggle('active', t.dataset.section === section));
  ['codes', 'params', 'examples', 'turning', 'calculators', 'errors', 'controllers', 'notes'].forEach(s => {
    document.getElementById(s + 'View').classList.toggle('hide', s !== section);
  });
  
  if (section === 'codes') renderCodes();
  else if (section === 'params') renderParams();
  else if (section === 'examples') renderExamples();
  else if (section === 'turning') renderTurning();
  else if (section === 'calculators') renderCalculators();
  else if (section === 'errors') renderErrors();
  else if (section === 'controllers') renderControllers();
  
  document.getElementById('cyclePanel').classList.add('hide');
}

document.querySelectorAll('.main-tabs .tab').forEach(btn => {
  btn.addEventListener('click', () => {
    if (btn.dataset.section !== 'codes' && kind === 'CYCLE') resetCycleGroup();
    switchSection(btn.dataset.section);
  });
});

// Фильтры команд
document.querySelectorAll('[data-kind]').forEach(b => b.onclick = () => {
  const nextKind = b.dataset.kind;
  if (nextKind !== 'CYCLE') resetCycleGroup();
  kind = nextKind;
  document.querySelectorAll('[data-kind]').forEach(z => z.classList.toggle('active', z === b));
  if (kind === 'CYCLE') { control.value = 'all'; resetCycleGroup(); }
  if (currentSection !== 'codes') switchSection('codes');
  else renderCodes();
});

document.querySelectorAll('[data-cycle-group]').forEach(b => b.onclick = () => {
  cycleGroup = b.dataset.cycleGroup;
  document.querySelectorAll('[data-cycle-group]').forEach(z => z.classList.toggle('active', z === b));
  renderCodes();
});

search.oninput = () => {
  if (currentSection === 'codes') renderCodes();
  else if (currentSection === 'params') renderParams();
  else if (currentSection === 'errors') renderErrors();
  else if (currentSection === 'controllers') renderControllers();
  else if (currentSection === 'examples') renderExamples();
};
machine.onchange = () => { if (currentSection === 'codes') renderCodes(); };
control.onchange = () => { if (currentSection === 'codes') renderCodes(); };

// === PWA и установка ===
document.getElementById('hideHelp').onclick = () => document.getElementById('iosHelp').classList.add('hide');
let deferredPrompt;
const desktopQuery = window.matchMedia('(min-width:760px)');
const installHelpDismissKey = 'cnc-book-install-help-dismissed';

function isInstallHelpDismissed() {
  try { return localStorage.getItem(installHelpDismissKey) === '1'; } catch (e) { return false; }
}

function applyDeviceLayout() {
  const desktop = desktopQuery.matches;
  document.documentElement.dataset.layout = desktop ? 'desktop' : 'mobile';
  const help = document.getElementById('iosHelp');
  const install = document.getElementById('installBtn');
  if (desktop) {
    install.textContent = 'Установить';
    help.innerHTML = '<b>Установка на компьютер:</b> в Chrome или Edge открой меню браузера и выбери «Установить приложение». <button class="smallbtn" id="hideHelp">Понятно</button>';
    help.classList.add('hide');
  } else {
    install.textContent = 'На экран +';
    help.innerHTML = '<b>Добавить на экран:</b> Safari → «Поделиться» → «На экран Домой». <button class="smallbtn" id="hideHelp">Понятно</button> <button class="smallbtn" id="hideHelpForever" type="button">Больше не показывать</button>';
    help.classList.toggle('hide', isInstallHelpDismissed());
  }
  document.getElementById('hideHelp').onclick = () => help.classList.add('hide');
  const hideForever = document.getElementById('hideHelpForever');
  if (hideForever) hideForever.onclick = () => {
    try { localStorage.setItem(installHelpDismissKey, '1'); } catch (e) {}
    help.classList.add('hide');
  };
}
applyDeviceLayout();
if (desktopQuery.addEventListener) desktopQuery.addEventListener('change', () => { applyDeviceLayout(); if (currentSection === 'codes') renderCodes(); });
else desktopQuery.addListener(() => { applyDeviceLayout(); if (currentSection === 'codes') renderCodes(); });

const wideQuery = window.matchMedia('(min-width:1280px)');
if (wideQuery.addEventListener) wideQuery.addEventListener('change', () => { if (currentSection === 'codes') renderCodes(); });
else wideQuery.addListener(() => { if (currentSection === 'codes') renderCodes(); });

window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredPrompt = e; });
document.getElementById('installBtn').onclick = async () => {
  if (deferredPrompt) { deferredPrompt.prompt(); deferredPrompt = null; }
  else {
    const help = document.getElementById('iosHelp');
    help.classList.remove('hide');
    help.scrollIntoView({ behavior: 'smooth' });
  }
};

// Инициализация
switchSection('codes');
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
