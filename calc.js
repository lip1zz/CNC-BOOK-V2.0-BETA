// CNC-BOOK: инженерные калькуляторы. Чистые данные и функции без DOM.
import { toleranceData } from './data.js';

const PI = Math.PI;
const fmt = (n, digits = 0) => {
  const value = Number(n);
  // Отрицательный ноль не должен печататься как «-0».
  return (value === 0 ? 0 : value).toLocaleString('ru-RU', { maximumFractionDigits: digits, minimumFractionDigits: 0 });
};
const plural = (n, forms) => {
  const n10 = Math.abs(n) % 10;
  const n100 = Math.abs(n) % 100;
  if (n10 === 1 && n100 !== 11) return forms[0];
  if (n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)) return forms[1];
  return forms[2];
};
const isPositive = (v, ...keys) => keys.every((k) => Number.isFinite(v[k]) && v[k] > 0);

const MATERIAL_KC = [
  { value: '1500', label: 'Сталь (Kc ≈ 1500 Н/мм²)' },
  { value: '2000', label: 'Нержавеющая сталь (Kc ≈ 2000 Н/мм²)' },
  { value: '1200', label: 'Чугун (Kc ≈ 1200 Н/мм²)' },
  { value: '700', label: 'Алюминий (Kc ≈ 700 Н/мм²)' }
];

const MATERIAL_DENSITY = [
  { value: '7.85', label: 'Сталь (7,85 г/см³)' },
  { value: '7.9', label: 'Нержавеющая сталь (7,9 г/см³)' },
  { value: '2.7', label: 'Алюминий (2,7 г/см³)' },
  { value: '8.5', label: 'Латунь (8,5 г/см³)' },
  { value: '7.2', label: 'Чугун (7,2 г/см³)' }
];

const HOLE_GRADES = ['H7', 'H8', 'H9', 'H10', 'H11'].map((g) => ({ value: g, label: g }));
const SHAFT_GRADES = ['h7', 'h8', 'h9', 'h10', 'h11'].map((g) => ({ value: g, label: g }));

const rangeUpper = (range) => {
  const m = String(range).match(/(\d+(?:\.\d+)?)\D*$/);
  return m ? parseFloat(m[1]) : Infinity;
};

function deviations(tableKey, grade, nominal) {
  const table = toleranceData.find((t) => t.key === tableKey);
  if (!table) return null;
  const col = table.columns.indexOf(grade);
  const row = table.rows.find((r) => nominal <= rangeUpper(r[0]));
  if (col < 0 || !row) return null;
  const [up, low] = row[col + 1].split('/').map(Number);
  return { up, low };
}

export const CALCS = [
  // ===== Режимы резания =====
  {
    id: 'rpm', group: 'Режимы резания', title: 'Обороты шпинделя (n)', formula: 'n = (1000 × Vc) / (π × D)',
    fields: [
      { id: 'vc', label: 'Скорость резания (Vc), м/мин', placeholder: '180' },
      { id: 'd', label: 'Диаметр (D), мм', placeholder: '50' }
    ],
    validate: (v) => (isPositive(v, 'vc', 'd') ? true : 'Скорость резания и диаметр должны быть больше нуля.'),
    compute: (v) => (1000 * v.vc) / (PI * v.d),
    format: (n) => `${fmt(n, 0)} об/мин`
  },
  {
    id: 'vc', group: 'Режимы резания', title: 'Скорость резания (Vc)', formula: 'Vc = (π × D × n) / 1000',
    fields: [
      { id: 'd', label: 'Диаметр (D), мм', placeholder: '50' },
      { id: 'n', label: 'Обороты (n), об/мин', placeholder: '1200' }
    ],
    validate: (v) => (isPositive(v, 'd', 'n') ? true : 'Диаметр и обороты должны быть больше нуля.'),
    compute: (v) => (PI * v.d * v.n) / 1000,
    format: (n) => `${fmt(n, 1)} м/мин`
  },
  {
    id: 'vf', group: 'Режимы резания', title: 'Минутная подача (Vf)', formula: 'Vf = fz × z × n',
    fields: [
      { id: 'fz', label: 'Подача на зуб (fz), мм/зуб', placeholder: '0,05' },
      { id: 'z', label: 'Число зубьев (z)', placeholder: '4' },
      { id: 'n', label: 'Обороты (n), об/мин', placeholder: '3000' }
    ],
    validate: (v) => {
      if (!isPositive(v, 'fz', 'z', 'n')) return 'Подача на зуб, число зубьев и обороты должны быть больше нуля.';
      if (!Number.isInteger(v.z)) return 'Число зубьев должно быть целым.';
      return true;
    },
    compute: (v) => v.fz * v.z * v.n,
    format: (n) => `${fmt(n, 0)} мм/мин`
  },
  {
    id: 'ap', group: 'Режимы резания', title: 'Глубина резания (ap)', formula: 'ap = (D_исх − D_кон) / 2',
    fields: [
      { id: 'din', label: 'Исходный диаметр, мм', placeholder: '52' },
      { id: 'dout', label: 'Конечный диаметр, мм', placeholder: '48' }
    ],
    validate: (v) => {
      if (!(v.din > 0 && v.dout >= 0)) return 'Исходный диаметр должен быть больше нуля, конечный не может быть отрицательным.';
      if (v.din <= v.dout) return 'Исходный диаметр должен быть больше конечного.';
      return true;
    },
    compute: (v) => (v.din - v.dout) / 2,
    format: (n) => `${fmt(n, 3)} мм`
  },
  {
    id: 'fz', group: 'Режимы резания', title: 'Подача на зуб (fz)', formula: 'fz = Vf / (z × n)',
    fields: [
      { id: 'vf', label: 'Минутная подача (Vf), мм/мин', placeholder: '600' },
      { id: 'z', label: 'Число зубьев (z)', placeholder: '4' },
      { id: 'n', label: 'Обороты (n), об/мин', placeholder: '3000' }
    ],
    validate: (v) => {
      if (!isPositive(v, 'vf', 'z', 'n')) return 'Подача, число зубьев и обороты должны быть больше нуля.';
      if (!Number.isInteger(v.z)) return 'Число зубьев должно быть целым.';
      return true;
    },
    compute: (v) => v.vf / (v.z * v.n),
    format: (n) => `${fmt(n, 4)} мм/зуб`
  },
  {
    id: 'frev', group: 'Режимы резания', title: 'Подача на оборот (f)', formula: 'f = Vf / n',
    fields: [
      { id: 'vf', label: 'Минутная подача (Vf), мм/мин', placeholder: '200' },
      { id: 'n', label: 'Обороты (n), об/мин', placeholder: '1000' }
    ],
    validate: (v) => (isPositive(v, 'vf', 'n') ? true : 'Минутная подача и обороты должны быть больше нуля.'),
    compute: (v) => v.vf / v.n,
    format: (n) => `${fmt(n, 4)} мм/об`
  },
  {
    id: 'drill', group: 'Режимы резания', title: 'Сверление: n и Vf', formula: 'n = 1000 × Vc / (π × D); Vf = f × n',
    fields: [
      { id: 'vc', label: 'Скорость резания (Vc), м/мин', placeholder: '25' },
      { id: 'd', label: 'Диаметр сверла (D), мм', placeholder: '8' },
      { id: 'f', label: 'Подача на оборот (f), мм/об', placeholder: '0,12' }
    ],
    validate: (v) => (isPositive(v, 'vc', 'd', 'f') ? true : 'Все значения должны быть больше нуля.'),
    compute: (v) => {
      const n = (1000 * v.vc) / (PI * v.d);
      return { n, vf: v.f * n };
    },
    format: (r) => `Обороты: ${fmt(r.n, 0)} об/мин\nМинутная подача: ${fmt(r.vf, 0)} мм/мин`
  },
  {
    id: 'tap', group: 'Режимы резания', title: 'Метчик: подача и время', formula: 'Vf = n × P;  T = L / Vf',
    fields: [
      { id: 'n', label: 'Обороты (n), об/мин', placeholder: '300' },
      { id: 'p', label: 'Шаг резьбы (P), мм', placeholder: '1,25' },
      { id: 'l', label: 'Длина нарезания (L), мм', placeholder: '20' }
    ],
    validate: (v) => (isPositive(v, 'n', 'p', 'l') ? true : 'Все значения должны быть больше нуля.'),
    compute: (v) => {
      const vf = v.n * v.p;
      return { vf, time: v.l / vf };
    },
    format: (r) => `Минутная подача: ${fmt(r.vf, 0)} мм/мин\nВремя: ${fmt(r.time, 2)} мин`
  },

  // ===== Время и мощность =====
  {
    id: 'time', group: 'Время и мощность', title: 'Основное время обработки', formula: 'T = L × проходы / Vf',
    fields: [
      { id: 'l', label: 'Длина обработки (L), мм', placeholder: '250' },
      { id: 'vf', label: 'Минутная подача (Vf), мм/мин', placeholder: '500' },
      { id: 'k', label: 'Число проходов', placeholder: '3' }
    ],
    validate: (v) => {
      if (!isPositive(v, 'l', 'vf', 'k')) return 'Все значения должны быть больше нуля.';
      if (!Number.isInteger(v.k)) return 'Число проходов должно быть целым.';
      return true;
    },
    compute: (v) => (v.l * v.k) / v.vf,
    format: (t) => `${fmt(t, 2)} мин (${fmt(t * 60, 0)} с)`
  },
  {
    id: 'mrr', group: 'Время и мощность', title: 'Съём материала (MRR)', formula: 'MRR = ap × ae × Vf / 1000 (см³/мин)',
    fields: [
      { id: 'ap', label: 'Глубина резания (ap), мм', placeholder: '2' },
      { id: 'ae', label: 'Ширина резания (ae), мм', placeholder: '10' },
      { id: 'vf', label: 'Минутная подача (Vf), мм/мин', placeholder: '800' }
    ],
    validate: (v) => (isPositive(v, 'ap', 'ae', 'vf') ? true : 'Все значения должны быть больше нуля.'),
    compute: (v) => (v.ap * v.ae * v.vf) / 1000,
    format: (q) => `${fmt(q, 1)} см³/мин`
  },
  {
    id: 'power', group: 'Время и мощность', title: 'Мощность резания (Pc)', formula: 'Pc = ap × ae × Vf × Kc / 60 000 000',
    fields: [
      { id: 'ap', label: 'Глубина резания (ap), мм', placeholder: '2' },
      { id: 'ae', label: 'Ширина резания (ae), мм', placeholder: '10' },
      { id: 'vf', label: 'Минутная подача (Vf), мм/мин', placeholder: '800' },
      { id: 'kc', label: 'Удельная сила резания (Kc)', type: 'select', options: MATERIAL_KC }
    ],
    validate: (v) => {
      if (!isPositive(v, 'ap', 'ae', 'vf')) return 'Геометрия и подача должны быть больше нуля.';
      if (v.kc === '' || !Number.isFinite(Number(v.kc))) return 'Выбери материал.';
      return true;
    },
    compute: (v) => (v.ap * v.ae * v.vf * Number(v.kc)) / 60000000,
    format: (p) => `${fmt(p, 2)} кВт`
  },
  {
    id: 'torque', group: 'Время и мощность', title: 'Крутящий момент (M)', formula: 'M = Pc × 9550 / n',
    fields: [
      { id: 'pc', label: 'Мощность (Pc), кВт', placeholder: '3,5' },
      { id: 'n', label: 'Обороты (n), об/мин', placeholder: '2000' }
    ],
    validate: (v) => (isPositive(v, 'pc', 'n') ? true : 'Мощность и обороты должны быть больше нуля.'),
    compute: (v) => (v.pc * 9550) / v.n,
    format: (m) => `${fmt(m, 1)} Н·м`
  },
  {
    id: 'passes', group: 'Время и мощность', title: 'Разбивка на проходы', formula: 'N = ⌈(D_заг − D_кон) / (2 × ap)⌉',
    fields: [
      { id: 'd0', label: 'Диаметр заготовки, мм', placeholder: '60' },
      { id: 'd1', label: 'Диаметр готовой детали, мм', placeholder: '50' },
      { id: 'ap', label: 'Глубина за проход (ap), мм', placeholder: '1,5' }
    ],
    validate: (v) => {
      if (!(v.d0 > 0 && v.d1 >= 0 && v.ap > 0)) return 'Диаметр заготовки и глубина должны быть больше нуля, диаметр детали — не отрицательный.';
      if (v.d0 <= v.d1) return 'Диаметр заготовки должен быть больше готового диаметра.';
      return true;
    },
    compute: (v) => {
      const ratio = (v.d0 - v.d1) / (2 * v.ap);
      // Небольшой допуск компенсирует погрешность плавающей точки: ровно целое
      // число проходов (например, 50,2 → 50 при ap = 0,1) не должно давать лишний проход.
      const count = Math.max(1, Math.ceil(ratio - 1e-9));
      return { count, perPass: (v.d0 - v.d1) / (2 * count) };
    },
    format: (r) => `${r.count} ${plural(r.count, ['проход', 'прохода', 'проходов'])} по ${fmt(r.perPass, 3)} мм`
  },

  // ===== Геометрия и координаты =====
  {
    id: 'roughness', group: 'Геометрия и координаты', title: 'Теоретическая шероховатость Ra/Rz', formula: 'Ra ≈ f²/(32·R), Rz ≈ f²/(8·R) — мкм при f, R в мм',
    fields: [
      { id: 'f', label: 'Подача на оборот (f), мм/об', placeholder: '0,2' },
      { id: 'r', label: 'Радиус при вершине (R), мм', placeholder: '0,8' }
    ],
    validate: (v) => (isPositive(v, 'f', 'r') ? true : 'Подача и радиус должны быть больше нуля.'),
    compute: (v) => ({ ra: ((v.f * v.f) / (32 * v.r)) * 1000, rz: ((v.f * v.f) / (8 * v.r)) * 1000 }),
    format: ({ ra, rz }) => `Ra ≈ ${fmt(ra, 2)} мкм\nRz ≈ ${fmt(rz, 2)} мкм\nДля идеального радиуса вершины, без вибраций.`
  },
  {
    id: 'taper', group: 'Геометрия и координаты', title: 'Конусность и угол', formula: 'K = (D − d) / L;  α = 2 × atan((D − d) / 2L)',
    fields: [
      { id: 'db', label: 'Больший диаметр (D), мм', placeholder: '30' },
      { id: 'ds', label: 'Меньший диаметр (d), мм', placeholder: '24' },
      { id: 'l', label: 'Длина конуса (L), мм', placeholder: '40' }
    ],
    validate: (v) => {
      if (!(v.db > 0 && v.ds > 0 && v.l > 0)) return 'Все значения должны быть больше нуля.';
      if (v.db <= v.ds) return 'Больший диаметр должен быть больше меньшего.';
      return true;
    },
    compute: (v) => {
      const k = (v.db - v.ds) / v.l;
      const angle = 2 * Math.atan((v.db - v.ds) / (2 * v.l)) * 180 / PI;
      return { k, angle };
    },
    format: (r) => `Конусность: ${fmt(r.k, 4)} (1:${fmt(1 / r.k, 2)})\nУгол конуса: ${fmt(r.angle, 2)}°`
  },
  {
    id: 'arc', group: 'Геометрия и координаты', title: 'Центр дуги по R (I, J)', formula: 'h = √(R² − (d/2)²);  центр на перпендикуляре к хорде',
    fields: [
      { id: 'x0', label: 'Начало X, мм', placeholder: '0' },
      { id: 'y0', label: 'Начало Y, мм', placeholder: '0' },
      { id: 'x1', label: 'Конец X, мм', placeholder: '50' },
      { id: 'y1', label: 'Конец Y, мм', placeholder: '50' },
      { id: 'r', label: 'Радиус (R), мм', placeholder: '40' }
    ],
    validate: (v) => {
      if (![v.x0, v.y0, v.x1, v.y1, v.r].every(Number.isFinite)) return 'Введи все координаты и радиус.';
      if (v.r <= 0) return 'Радиус должен быть больше нуля.';
      const d = Math.hypot(v.x1 - v.x0, v.y1 - v.y0);
      if (d === 0) return 'Начальная и конечная точки совпадают.';
      if (d > 2 * v.r) return 'Радиус слишком мал: R должен быть не меньше половины расстояния между точками.';
      return true;
    },
    compute: (v) => {
      const dx = v.x1 - v.x0, dy = v.y1 - v.y0;
      const d = Math.hypot(dx, dy);
      const h = Math.sqrt(Math.max(0, v.r * v.r - (d / 2) * (d / 2)));
      const mx = (v.x0 + v.x1) / 2, my = (v.y0 + v.y1) / 2;
      const ux = -dy / d, uy = dx / d;
      const c1 = { i: mx + ux * h - v.x0, j: my + uy * h - v.y0 };
      const c2 = { i: mx - ux * h - v.x0, j: my - uy * h - v.y0 };
      return { c1, c2 };
    },
    format: (r) => `Центр 1: I=${fmt(r.c1.i, 3)} J=${fmt(r.c1.j, 3)}\nЦентр 2: I=${fmt(r.c2.i, 3)} J=${fmt(r.c2.j, 3)}\nВыбор центра зависит от G02/G03.`
  },
  {
    id: 'bolt', group: 'Геометрия и координаты', title: 'Круговой массив отверстий', formula: 'X = Cx + R·cos φ;  Y = Cy + R·sin φ',
    fields: [
      { id: 'cx', label: 'Центр X, мм', placeholder: '100' },
      { id: 'cy', label: 'Центр Y, мм', placeholder: '100' },
      { id: 'r', label: 'Радиус (R), мм', placeholder: '40' },
      { id: 'n', label: 'Число отверстий', placeholder: '6' },
      { id: 'a0', label: 'Начальный угол, °', placeholder: '0' }
    ],
    validate: (v) => {
      if (!Number.isFinite(v.cx) || !Number.isFinite(v.cy)) return 'Введи координаты центра.';
      if (!Number.isFinite(v.a0)) return 'Начальный угол должен быть числом.';
      if (!(v.r > 0)) return 'Радиус должен быть больше нуля.';
      if (!(v.n >= 2)) return 'Нужно минимум 2 отверстия.';
      if (!Number.isInteger(v.n)) return 'Число отверстий должно быть целым.';
      if (v.n > 24) return 'Больше 24 отверстий не поддерживается.';
      return true;
    },
    compute: (v) => {
      const points = [];
      for (let i = 0; i < v.n; i += 1) {
        const angle = ((v.a0 + (360 / v.n) * i) * PI) / 180;
        points.push({ x: v.cx + v.r * Math.cos(angle), y: v.cy + v.r * Math.sin(angle), angle: (((v.a0 + (360 / v.n) * i) % 360) + 360) % 360 });
      }
      return { points, step: 360 / v.n };
    },
    format: (r) => `Шаг: ${fmt(r.step, 3)}°\n` + r.points.map((p, i) => `${i + 1}. X=${fmt(p.x, 3)} Y=${fmt(p.y, 3)} (${fmt(p.angle, 1)}°)`).join('\n')
  },
  {
    id: 'chamfer', group: 'Геометрия и координаты', title: 'Фаска 45°: смещения', formula: 'ΔZ = c;  ΔD = 2 × c',
    fields: [
      { id: 'c', label: 'Размер фаски (c), мм', placeholder: '1' }
    ],
    validate: (v) => (isPositive(v, 'c') ? true : 'Размер фаски должен быть больше нуля.'),
    compute: (v) => ({ z: v.c, d: 2 * v.c }),
    format: (r) => `По оси Z: ${fmt(r.z, 2)} мм\nПо диаметру: ${fmt(r.d, 2)} мм`
  },
  {
    id: 'index', group: 'Геометрия и координаты', title: 'Индексация окружности', formula: 'Шаг = 360° / N',
    fields: [
      { id: 'n', label: 'Число делений (N)', placeholder: '12' }
    ],
    validate: (v) => (v.n >= 2 && Number.isInteger(v.n) ? true : 'Нужно целое число делений не меньше 2.'),
    compute: (v) => 360 / v.n,
    format: (a) => `Шаг: ${fmt(a, 3)}° (${fmt(a * PI / 180, 4)} рад)`
  },

  // ===== Резьбы =====
  {
    id: 'tapDrill', group: 'Резьбы', title: 'Сверло под метрическую резьбу (≈)', formula: 'D_св ≈ d − P (профиль ≈ 75–80 %)',
    fields: [
      { id: 'd', label: 'Номинальный диаметр резьбы (d), мм', placeholder: '8' },
      { id: 'p', label: 'Шаг резьбы (P), мм', placeholder: '1,25' }
    ],
    validate: (v) => (isPositive(v, 'd', 'p') && v.d > v.p ? true : 'Диаметр резьбы и шаг должны быть больше нуля, а диаметр больше шага.'),
    compute: (v) => v.d - v.p,
    format: (d) => `${fmt(d, 3)} мм`
  },
  {
    id: 'threadDepth', group: 'Резьбы', title: 'Глубина профиля метрической резьбы (60°)', formula: 'наружная: h ≈ 0,6134 × P; внутренняя: h ≈ 0,5413 × P',
    fields: [
      { id: 'p', label: 'Шаг резьбы (P), мм', placeholder: '1,5' },
      { id: 't', label: 'Тип резьбы', type: 'select', options: [{ value: 'ext', label: 'Наружная (болт)' }, { value: 'int', label: 'Внутренняя (гайка)' }] }
    ],
    validate: (v) => {
      if (!isPositive(v, 'p')) return 'Шаг резьбы должен быть больше нуля.';
      if (v.t !== 'int' && v.t !== 'ext') return 'Выбери тип резьбы.';
      return true;
    },
    compute: (v) => (v.t === 'int' ? 0.5413 : 0.6134) * v.p,
    format: (h) => `${fmt(h, 3)} мм (на радиус)`
  },

  // ===== Точность и посадки =====
  {
    id: 'fit', group: 'Точность и посадки', title: 'Посадка: зазор (H7–H11 / h7–h11)', formula: 'S_max = ES − ei;  S_min = EI − es',
    fields: [
      { id: 'nominal', label: 'Номинальный размер, мм', placeholder: '25' },
      { id: 'hole', label: 'Допуск отверстия', type: 'select', options: HOLE_GRADES },
      { id: 'shaft', label: 'Допуск вала', type: 'select', options: SHAFT_GRADES }
    ],
    validate: (v) => {
      if (!(v.nominal > 0)) return 'Номинальный размер должен быть больше нуля.';
      if (!deviations('hole', v.hole, v.nominal) || !deviations('shaft', v.shaft, v.nominal)) return 'Для этого диаметра нет данных допусков — проверь размер или квалитет.';
      return true;
    },
    compute: (v) => {
      const hole = deviations('hole', v.hole, v.nominal);
      const shaft = deviations('shaft', v.shaft, v.nominal);
      return { maxGap: hole.up - shaft.low, minGap: hole.low - shaft.up };
    },
    format: ({ minGap, maxGap }) => {
      const mm = (x) => x.toFixed(3).replace('.', ',');
      const um = (x) => fmt(Math.round(x * 1000), 0);
      if (minGap >= 0) return `Зазор: ${mm(minGap)} … ${mm(maxGap)} мм (${um(minGap)} … ${um(maxGap)} мкм)`;
      if (maxGap <= 0) return `Натяг: ${mm(-maxGap)} … ${mm(-minGap)} мм (${um(-maxGap)} … ${um(-minGap)} мкм)`;
      return `Переходная посадка: зазор до ${mm(maxGap)} мм (${um(maxGap)} мкм), натяг до ${mm(-minGap)} мм (${um(-minGap)} мкм)`;
    }
  },

  // ===== Перевод единиц и заготовка =====
  {
    id: 'inch', group: 'Перевод единиц и заготовка', title: 'Дюймы → миллиметры', formula: 'мм = дюйм × 25,4',
    fields: [{ id: 'inch', label: 'Значение в дюймах', placeholder: '1' }],
    validate: (v) => (Number.isFinite(v.inch) ? true : 'Введи число.'),
    compute: (v) => v.inch * 25.4,
    format: (mm) => `${fmt(mm, 3)} мм`
  },
  {
    id: 'mmToInch', group: 'Перевод единиц и заготовка', title: 'Миллиметры → дюймы', formula: 'дюйм = мм / 25,4',
    fields: [{ id: 'mm', label: 'Значение в миллиметрах', placeholder: '25' }],
    validate: (v) => (Number.isFinite(v.mm) ? true : 'Введи число.'),
    compute: (v) => v.mm / 25.4,
    format: (inch) => `${fmt(inch, 4)}″ (дюйм)`
  },
  {
    id: 'sfm', group: 'Перевод единиц и заготовка', title: 'Скорость: м/мин → фут/мин', formula: 'фут/мин = м/мин × 3,28084',
    fields: [{ id: 'mmin', label: 'Скорость резания, м/мин', placeholder: '150' }],
    validate: (v) => (Number.isFinite(v.mmin) ? true : 'Введи число.'),
    compute: (v) => v.mmin * 3.28084,
    format: (sfm) => `${fmt(sfm, 1)} фут/мин (SFM)`
  },
  {
    id: 'mass', group: 'Перевод единиц и заготовка', title: 'Масса цилиндрической заготовки', formula: 'm = π × D² / 4 × L × ρ / 10⁶ (кг)',
    fields: [
      { id: 'd', label: 'Диаметр (D), мм', placeholder: '50' },
      { id: 'l', label: 'Длина (L), мм', placeholder: '100' },
      { id: 'rho', label: 'Материал', type: 'select', options: MATERIAL_DENSITY }
    ],
    validate: (v) => {
      if (!isPositive(v, 'd', 'l')) return 'Диаметр и длина должны быть больше нуля.';
      if (v.rho === '' || !Number.isFinite(Number(v.rho))) return 'Выбери материал.';
      return true;
    },
    compute: (v) => {
      const volume = (PI * v.d * v.d / 4) * v.l; // мм³
      return (volume * Number(v.rho)) / 1e6; // кг
    },
    format: (m) => `${fmt(m, 3)} кг`
  }
];
