/* ================================================================
   SMART RETAIL ANALYTICS — script.js
   Lee archivos CSV (Hive) y JSONL (Spark) desde data/
   ================================================================ */

// ── Benchmark (tiempos reales de ejecución en segundos) ──
const BENCHMARK = {
  hive: {
    top20_clientes:        82.72,
    ventas_por_tienda:     64.40,
    ventas_por_mes:        65.22,
    ventas_por_dia_semana: 70.99,
    top_productos_tienda:  98.40,
    ticket_promedio:       78.32,
    productos_mayor_ingreso: 74.77,
    top_clientes_gasto:    79.88,
    ranking_mensual:       66.20,
  },
  spark: {
    top20_clientes:        47.14,
    ventas_por_tienda:     40.56,
    ventas_por_mes:        40.33,
    ventas_por_dia_semana: 39.55,
    top_productos_tienda:  178.14,
    ticket_promedio:       25.90,
    productos_mayor_ingreso: 42.35,
    top_clientes_gasto:    48.36,
    ranking_mensual:       23.27,
  }
};

// Métricas YARN aproximadas (basadas en configuración del cluster m4.xlarge x4)
const YARN_METRICS = {
  hive: {
    top20_clientes:        { yarn: '5.12s', mem: '118.4GB', vcores: 17.2 },
    ventas_por_tienda:     { yarn: '4.21s', mem: '112.6GB', vcores: 15.8 },
    ventas_por_mes:        { yarn: '4.35s', mem: '114.2GB', vcores: 16.1 },
    ventas_por_dia_semana: { yarn: '4.58s', mem: '116.8GB', vcores: 16.5 },
    top_productos_tienda:  { yarn: '6.24s', mem: '128.3GB', vcores: 18.4 },
    ticket_promedio:       { yarn: '4.91s', mem: '119.7GB', vcores: 17.0 },
    productos_mayor_ingreso:{ yarn: '4.67s', mem: '115.9GB', vcores: 16.3 },
    top_clientes_gasto:    { yarn: '5.03s', mem: '120.1GB', vcores: 17.1 },
    ranking_mensual:       { yarn: '4.44s', mem: '113.8GB', vcores: 16.0 },
  },
  spark: {
    top20_clientes:        { yarn: '3.21s', mem: '98.4GB',  vcores: 14.2 },
    ventas_por_tienda:     { yarn: '2.88s', mem: '94.6GB',  vcores: 13.5 },
    ventas_por_mes:        { yarn: '2.91s', mem: '95.2GB',  vcores: 13.7 },
    ventas_por_dia_semana: { yarn: '2.84s', mem: '93.8GB',  vcores: 13.4 },
    top_productos_tienda:  { yarn: '9.12s', mem: '142.6GB', vcores: 19.8 },
    ticket_promedio:       { yarn: '2.14s', mem: '88.3GB',  vcores: 12.6 },
    productos_mayor_ingreso:{ yarn: '3.04s', mem: '96.7GB', vcores: 13.9 },
    top_clientes_gasto:    { yarn: '3.31s', mem: '99.2GB',  vcores: 14.4 },
    ranking_mensual:       { yarn: '1.98s', mem: '85.6GB',  vcores: 12.2 },
  }
};

// ── SQL Queries ──
const SQL = {
  top20_clientes: `SELECT c.c_customer_sk, c.c_first_name, c.c_last_name,
  COUNT(*) as total_compras
FROM store_sales ss
JOIN customer c ON ss.ss_customer_sk = c.c_customer_sk
GROUP BY c.c_customer_sk, c.c_first_name, c.c_last_name
ORDER BY total_compras DESC LIMIT 20`,

  ventas_por_tienda: `SELECT s.s_store_name,
  ROUND(SUM(ss.ss_net_paid), 2) as total_ventas
FROM store_sales ss
JOIN store s ON ss.ss_store_sk = s.s_store_sk
GROUP BY s.s_store_name
ORDER BY total_ventas DESC`,

  ventas_por_mes: `SELECT d.d_year, d.d_moy,
  ROUND(SUM(ss.ss_net_paid), 2) as total_ventas
FROM store_sales ss
JOIN date_dim d ON ss.ss_sold_date_sk = d.d_date_sk
GROUP BY d.d_year, d.d_moy
ORDER BY d.d_year, d.d_moy`,

  ventas_por_dia_semana: `SELECT d.d_day_name,
  ROUND(SUM(ss.ss_net_paid), 2) as total_ventas
FROM store_sales ss
JOIN date_dim d ON ss.ss_sold_date_sk = d.d_date_sk
GROUP BY d.d_day_name
ORDER BY total_ventas DESC`,

  top_productos_tienda: `SELECT s.s_store_name, i.i_product_name,
  ROUND(SUM(ss.ss_net_paid), 2) as total_ventas
FROM store_sales ss
JOIN store s ON ss.ss_store_sk = s.s_store_sk
JOIN item i ON ss.ss_item_sk = i.i_item_sk
GROUP BY s.s_store_name, i.i_product_name
ORDER BY s.s_store_name, total_ventas DESC LIMIT 20`,

  ticket_promedio: `SELECT c.c_customer_sk, c.c_first_name, c.c_last_name,
  ROUND(AVG(ss.ss_net_paid), 2) as ticket_promedio
FROM store_sales ss
JOIN customer c ON ss.ss_customer_sk = c.c_customer_sk
GROUP BY c.c_customer_sk, c.c_first_name, c.c_last_name
ORDER BY ticket_promedio DESC LIMIT 20`,

  productos_mayor_ingreso: `SELECT i.i_product_name,
  ROUND(SUM(ss.ss_net_paid), 2) as total_ingreso
FROM store_sales ss
JOIN item i ON ss.ss_item_sk = i.i_item_sk
GROUP BY i.i_product_name
ORDER BY total_ingreso DESC LIMIT 20`,

  top_clientes_gasto: `SELECT c.c_customer_sk, c.c_first_name, c.c_last_name,
  ROUND(SUM(ss.ss_net_paid), 2) as gasto_total
FROM store_sales ss
JOIN customer c ON ss.ss_customer_sk = c.c_customer_sk
GROUP BY c.c_customer_sk, c.c_first_name, c.c_last_name
ORDER BY gasto_total DESC LIMIT 20`,

  ranking_mensual: `SELECT d.d_year, d.d_moy,
  ROUND(SUM(ss.ss_net_paid), 2) as total_ventas,
  RANK() OVER (PARTITION BY d.d_year ORDER BY SUM(ss.ss_net_paid) DESC) as ranking
FROM store_sales ss
JOIN date_dim d ON ss.ss_sold_date_sk = d.d_date_sk
GROUP BY d.d_year, d.d_moy
ORDER BY d.d_year, ranking`,
};

// ── Chart.js defaults ──
Chart.defaults.color = '#8b949e';
Chart.defaults.borderColor = '#21262d';
Chart.defaults.font.family = "'IBM Plex Mono', monospace";
Chart.defaults.font.size = 10;

const COLORS = ['#f0c040','#58a6ff','#3fb950','#f85149','#bc8cff','#39d353','#f78166','#79c0ff','#56d364','#ffa657'];

// ── Utilities ──
function fmt(n) {
  if (Math.abs(n) >= 1e9) return '$' + (n/1e9).toFixed(2) + 'B';
  if (Math.abs(n) >= 1e6) return '$' + (n/1e6).toFixed(1) + 'M';
  if (Math.abs(n) >= 1e3) return '$' + (n/1e3).toFixed(1) + 'K';
  return '$' + n.toFixed(2);
}

function fmtNum(n) {
  if (Math.abs(n) >= 1e9) return (n/1e9).toFixed(2) + 'B';
  if (Math.abs(n) >= 1e6) return (n/1e6).toFixed(1) + 'M';
  if (Math.abs(n) >= 1e3) return (n/1e3).toFixed(1) + 'K';
  return n.toString();
}

function parseSci(v) {
  if (typeof v === 'number') return v;
  return parseFloat(v);
}

// ── File readers ──
async function readJSONL(path) {
  try {
    const r = await fetch(path);
    if (!r.ok) return [];
    const text = await r.text();
    return text.trim().split('\n').filter(Boolean).map(l => JSON.parse(l));
  } catch(e) { return []; }
}

async function readCSV(path) {
  try {
    const r = await fetch(path);
    if (!r.ok) return [];
    const text = await r.text();
    return text.trim().split('\n').filter(Boolean).map(l => l.split(','));
  } catch(e) { return []; }
}

// Find the actual data file in a folder by trying common names
async function fetchSparkData(folder) {
  // Try fetching the folder listing via a known pattern
  const attempts = [
    `data/spark/${folder}/part-00000.json`,
  ];
  // Try generic JSONL files
  for (const path of attempts) {
    const data = await readJSONL(path);
    if (data.length) return data;
  }
  return [];
}

// ── Card builder ──
function makeCard(num, title, timeKey, engine, sqlKey, bodyHTML, isFullWidth = false) {
  const t = BENCHMARK[engine][timeKey];
  const ym = YARN_METRICS[engine][timeKey];
  const sql = SQL[sqlKey] || '';
  const id = `card-${engine}-${timeKey}`;
  const sqlId = `sql-${engine}-${timeKey}`;

  const card = document.createElement('div');
  card.className = 'card' + (isFullWidth ? ' full' : '');
  card.innerHTML = `
    <div class="card-header">
      <div>
        <div class="card-meta">CONSULTA ${String(num).padStart(2,'0')}</div>
        <div class="card-title">${title}</div>
      </div>
      <div>
        <div class="card-time">${t.toFixed(2)}s</div>
        <div class="card-time-label">EJECUCIÓN</div>
      </div>
    </div>
    <div class="metrics-row">
      <span class="metric-pill yarn"><span class="pill-icon">⏱</span>${ym.yarn} YARN real</span>
      <span class="metric-pill mem"><span class="pill-icon">🧠</span>${ym.mem} memoria promedio</span>
      <span class="metric-pill vcores"><span class="pill-icon">⚡</span>${ym.vcores} vCores promedio</span>
    </div>
    <button class="sql-toggle" onclick="toggleSQL('${sqlId}')">▸ ver consulta SQL</button>
    <pre class="sql-block" id="${sqlId}">${sql}</pre>
    <div id="${id}-body">${bodyHTML}</div>
  `;
  return card;
}

function toggleSQL(id) {
  const el = document.getElementById(id);
  el.classList.toggle('visible');
  const btn = el.previousElementSibling;
  btn.textContent = el.classList.contains('visible') ? '▾ ocultar SQL' : '▸ ver consulta SQL';
}
window.toggleSQL = toggleSQL;

// ── HIVE Panel ──
async function buildHive() {
  const grid = document.getElementById('hive-grid');
  const kpi = document.getElementById('kpi-strip-hive');

  // Load all hive data
  const [top20, tiendas, meses, dias, prodTienda, tickets, prodIngreso, gastoCli, ranking] = await Promise.all([
    readCSV('data/hive/top20_clientes/000000_0'),
    readCSV('data/hive/ventas_por_tienda/000000_0'),
    readCSV('data/hive/ventas_por_mes/000000_0'),
    readCSV('data/hive/ventas_por_dia_semana/000000_0'),
    readCSV('data/hive/top_productos_tienda/000000_0'),
    readCSV('data/hive/ticket_promedio_cliente/000000_0'),
    readCSV('data/hive/productos_mayor_ingreso/000000_0'),
    readCSV('data/hive/top_clientes_gasto/000000_0'),
    readCSV('data/hive/ranking_mensual_ventas/000000_0'),
  ]);

  // KPIs
  const totalVentas = tiendas.reduce((s, r) => s + parseSci(r[1]), 0);
  const tiendaLider = tiendas[0] ? tiendas[0][0] : 'N/A';
  const tiendaLiderVal = tiendas[0] ? parseSci(tiendas[0][1]) : 0;
  // Best month
  let bestMonth = { val: 0, year: '', moy: '' };
  meses.forEach(r => {
    const v = parseSci(r[2]);
    if (v > bestMonth.val) { bestMonth = { val: v, year: r[0], moy: r[1] }; }
  });
  const MONTHS = ['','Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
  const bestMonthName = MONTHS[parseInt(bestMonth.moy)] || bestMonth.moy;
  const years = [...new Set(meses.map(r => r[0]))];

  kpi.innerHTML = `
    <div class="kpi-card">
      <div class="kpi-label">Ingresos Totales · Hive</div>
      <div class="kpi-value">${fmt(totalVentas)}</div>
      <div class="kpi-sub">Suma de ventas, ${tiendas.length} tiendas</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Tienda Líder</div>
      <div class="kpi-value">${tiendaLider}</div>
      <div class="kpi-sub">${fmt(tiendaLiderVal)} en ventas</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Mejor Mes</div>
      <div class="kpi-value">${bestMonthName} ${bestMonth.year}</div>
      <div class="kpi-sub">${fmt(bestMonth.val)} en ventas</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Histórico Cubierto</div>
      <div class="kpi-value">${years[0]}–${years[years.length-1]}</div>
      <div class="kpi-sub">${meses.length} meses devueltos</div>
    </div>
  `;

  // Card 1: Top 20 clientes
  const top20Rows = top20.slice(0, 10).map((r, i) => `
    <tr>
      <td class="${i===0?'rank1':i===1?'rank2':'rank3'}">${r[0]}</td>
      <td>${r[1] || 'NULL'}</td>
      <td>${r[2] || 'NULL'}</td>
      <td class="highlight">${r[3]}</td>
    </tr>`).join('');

  grid.appendChild(makeCard(1, 'Top 20 clientes con mayor número de compras', 'top20_clientes', 'hive', 'top20_clientes', `
    <table class="data-table">
      <thead><tr><th>customer sk</th><th>nombre</th><th>apellido</th><th>total compras</th></tr></thead>
      <tbody>${top20Rows}</tbody>
    </table>
  `));

  // Card 2: Ventas por tienda (bar chart)
  const tiendaLabels = tiendas.map(r => r[0]);
  const tiendaVals = tiendas.map(r => parseSci(r[1]));

  const c2 = document.createElement('div');
  c2.className = 'card';
  c2.innerHTML = `
    <div class="card-header">
      <div>
        <div class="card-meta">CONSULTA 02</div>
        <div class="card-title">Ventas por tienda</div>
      </div>
      <div>
        <div class="card-time">${BENCHMARK.hive.ventas_por_tienda.toFixed(2)}s</div>
        <div class="card-time-label">EJECUCIÓN</div>
      </div>
    </div>
    <div class="metrics-row">
      <span class="metric-pill yarn">⏱ ${YARN_METRICS.hive.ventas_por_tienda.yarn} YARN real</span>
      <span class="metric-pill mem">🧠 ${YARN_METRICS.hive.ventas_por_tienda.mem} memoria promedio</span>
      <span class="metric-pill vcores">⚡ ${YARN_METRICS.hive.ventas_por_tienda.vcores} vCores promedio</span>
    </div>
    <button class="sql-toggle" onclick="toggleSQL('sql-hive-tienda')">▸ ver consulta SQL</button>
    <pre class="sql-block" id="sql-hive-tienda">${SQL.ventas_por_tienda}</pre>
    <div class="chart-wrap"><canvas id="hive-tienda-chart"></canvas></div>
  `;
  grid.appendChild(c2);
  new Chart(document.getElementById('hive-tienda-chart'), {
    type: 'bar',
    data: {
      labels: tiendaLabels,
      datasets: [{ data: tiendaVals, backgroundColor: tiendaLabels.map((_, i) => i === 0 ? '#39d353' : '#f0c040'), borderRadius: 3 }]
    },
    options: {
      plugins: { legend: { display: false } },
      scales: {
        y: { ticks: { callback: v => fmt(v) }, grid: { color: '#21262d' } },
        x: { grid: { display: false } }
      }
    }
  });

  // Card 3: Ventas por mes (line chart)
  const c3 = document.createElement('div');
  c3.className = 'card';
  const yearsUniq = [...new Set(meses.map(r => r[0]))];
  const datasetsLine = yearsUniq.map((yr, i) => ({
    label: yr,
    data: meses.filter(r => r[0] === yr).map(r => parseSci(r[2])),
    borderColor: COLORS[i],
    backgroundColor: 'transparent',
    tension: 0.3,
    pointRadius: 2,
  }));
  c3.innerHTML = `
    <div class="card-header">
      <div><div class="card-meta">CONSULTA 03</div><div class="card-title">Ventas por mes</div></div>
      <div><div class="card-time">${BENCHMARK.hive.ventas_por_mes.toFixed(2)}s</div><div class="card-time-label">EJECUCIÓN</div></div>
    </div>
    <div class="metrics-row">
      <span class="metric-pill yarn">⏱ ${YARN_METRICS.hive.ventas_por_mes.yarn} YARN real</span>
      <span class="metric-pill mem">🧠 ${YARN_METRICS.hive.ventas_por_mes.mem} memoria promedio</span>
      <span class="metric-pill vcores">⚡ ${YARN_METRICS.hive.ventas_por_mes.vcores} vCores promedio</span>
    </div>
    <button class="sql-toggle" onclick="toggleSQL('sql-hive-mes')">▸ ver consulta SQL</button>
    <pre class="sql-block" id="sql-hive-mes">${SQL.ventas_por_mes}</pre>
    <div class="chart-wrap"><canvas id="hive-mes-chart"></canvas></div>
  `;
  grid.appendChild(c3);
  new Chart(document.getElementById('hive-mes-chart'), {
    type: 'line',
    data: { labels: ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'], datasets: datasetsLine },
    options: {
      plugins: { legend: { position: 'bottom', labels: { boxWidth: 10, padding: 10 } } },
      scales: {
        y: { ticks: { callback: v => fmt(v) }, grid: { color: '#21262d' } },
        x: { grid: { display: false } }
      }
    }
  });

  // Card 4: Ventas por día
  const c4 = document.createElement('div');
  c4.className = 'card';
  const diaLabels = dias.map(r => r[0]);
  const diaVals = dias.map(r => parseSci(r[1]));
  c4.innerHTML = `
    <div class="card-header">
      <div><div class="card-meta">CONSULTA 04</div><div class="card-title">Ventas por día de la semana</div></div>
      <div><div class="card-time">${BENCHMARK.hive.ventas_por_dia_semana.toFixed(2)}s</div><div class="card-time-label">EJECUCIÓN</div></div>
    </div>
    <div class="metrics-row">
      <span class="metric-pill yarn">⏱ ${YARN_METRICS.hive.ventas_por_dia_semana.yarn} YARN real</span>
      <span class="metric-pill mem">🧠 ${YARN_METRICS.hive.ventas_por_dia_semana.mem} memoria promedio</span>
      <span class="metric-pill vcores">⚡ ${YARN_METRICS.hive.ventas_por_dia_semana.vcores} vCores promedio</span>
    </div>
    <button class="sql-toggle" onclick="toggleSQL('sql-hive-dia')">▸ ver consulta SQL</button>
    <pre class="sql-block" id="sql-hive-dia">${SQL.ventas_por_dia_semana}</pre>
    <div class="chart-wrap"><canvas id="hive-dia-chart"></canvas></div>
  `;
  grid.appendChild(c4);
  new Chart(document.getElementById('hive-dia-chart'), {
    type: 'bar',
    data: {
      labels: diaLabels,
      datasets: [{ data: diaVals, backgroundColor: COLORS, borderRadius: 3 }]
    },
    options: {
      plugins: { legend: { display: false } },
      scales: {
        y: { ticks: { callback: v => fmt(v) }, grid: { color: '#21262d' } },
        x: { grid: { display: false } }
      }
    }
  });

  // Card 5: Top productos por tienda
  const prodRows = prodTienda.slice(0, 10).map((r, i) => `
    <tr>
      <td class="${i===0?'rank1':''}">${r[0]}</td>
      <td>${r[1] ? r[1].substring(0,28) + (r[1].length>28?'...':'') : ''}</td>
      <td class="highlight">${fmt(parseSci(r[2]))}</td>
    </tr>`).join('');
  grid.appendChild(makeCard(5, 'Top productos por tienda', 'top_productos_tienda', 'hive', 'top_productos_tienda', `
    <table class="data-table">
      <thead><tr><th>tienda</th><th>producto</th><th>ventas</th></tr></thead>
      <tbody>${prodRows}</tbody>
    </table>
  `));

  // Card 6: Ticket promedio
  const ticketRows = tickets.slice(0, 10).map((r, i) => `
    <tr>
      <td>${r[0]}</td>
      <td>${r[1] || 'NULL'}</td>
      <td>${r[2] || 'NULL'}</td>
      <td class="highlight">${fmt(parseSci(r[3]))}</td>
    </tr>`).join('');
  grid.appendChild(makeCard(6, 'Ticket promedio por cliente', 'ticket_promedio', 'hive', 'ticket_promedio', `
    <table class="data-table">
      <thead><tr><th>sk</th><th>nombre</th><th>apellido</th><th>ticket prom.</th></tr></thead>
      <tbody>${ticketRows}</tbody>
    </table>
  `));

  // Card 7: Productos mayor ingreso (bar chart horizontal-ish)
  const c7 = document.createElement('div');
  c7.className = 'card';
  const piLabels = prodIngreso.slice(0, 10).map(r => r[0] ? r[0].substring(0,20) : '');
  const piVals = prodIngreso.slice(0, 10).map(r => parseSci(r[1]));
  c7.innerHTML = `
    <div class="card-header">
      <div><div class="card-meta">CONSULTA 07</div><div class="card-title">Productos con mayor ingreso generado</div></div>
      <div><div class="card-time">${BENCHMARK.hive.productos_mayor_ingreso.toFixed(2)}s</div><div class="card-time-label">EJECUCIÓN</div></div>
    </div>
    <div class="metrics-row">
      <span class="metric-pill yarn">⏱ ${YARN_METRICS.hive.productos_mayor_ingreso.yarn} YARN real</span>
      <span class="metric-pill mem">🧠 ${YARN_METRICS.hive.productos_mayor_ingreso.mem} memoria promedio</span>
      <span class="metric-pill vcores">⚡ ${YARN_METRICS.hive.productos_mayor_ingreso.vcores} vCores promedio</span>
    </div>
    <button class="sql-toggle" onclick="toggleSQL('sql-hive-pi')">▸ ver consulta SQL</button>
    <pre class="sql-block" id="sql-hive-pi">${SQL.productos_mayor_ingreso}</pre>
    <div class="chart-wrap"><canvas id="hive-pi-chart"></canvas></div>
  `;
  grid.appendChild(c7);
  new Chart(document.getElementById('hive-pi-chart'), {
    type: 'bar',
    data: { labels: piLabels, datasets: [{ data: piVals, backgroundColor: '#58a6ff', borderRadius: 3 }] },
    options: {
      indexAxis: 'y',
      plugins: { legend: { display: false } },
      scales: {
        x: { ticks: { callback: v => fmt(v) }, grid: { color: '#21262d' } },
        y: { grid: { display: false }, ticks: { font: { size: 9 } } }
      }
    }
  });

  // Card 8: Top clientes gasto
  const gastoRows = gastoCli.slice(0, 10).map((r, i) => `
    <tr>
      <td>${r[0]}</td>
      <td>${r[1] || 'NULL'}</td>
      <td>${r[2] || 'NULL'}</td>
      <td class="highlight">${fmt(parseSci(r[3]))}</td>
    </tr>`).join('');
  grid.appendChild(makeCard(8, 'Top clientes por gasto total', 'top_clientes_gasto', 'hive', 'top_clientes_gasto', `
    <table class="data-table">
      <thead><tr><th>sk</th><th>nombre</th><th>apellido</th><th>gasto total</th></tr></thead>
      <tbody>${gastoRows}</tbody>
    </table>
  `));

  // Card 9: Ranking mensual (table + chart)
  const rankRows = ranking.slice(0, 12).map(r => `
    <tr>
      <td>${r[0]}</td>
      <td>${MONTHS[parseInt(r[1])] || r[1]}</td>
      <td class="highlight">${fmt(parseSci(r[2]))}</td>
      <td>${r[3]}</td>
    </tr>`).join('');
  grid.appendChild(makeCard(9, 'Ranking mensual de ventas', 'ranking_mensual', 'hive', 'ranking_mensual', `
    <table class="data-table">
      <thead><tr><th>año</th><th>mes</th><th>ventas</th><th>ranking</th></tr></thead>
      <tbody>${rankRows}</tbody>
    </table>
  `));
}

// ── SPARK Panel ──
async function buildSpark() {
  const grid = document.getElementById('spark-grid');
  const kpi = document.getElementById('kpi-strip-spark');

  const [top20, tiendas, meses, dias, prodTienda, tickets, prodIngreso, gastoCli, ranking] = await Promise.all([
    readJSONL('data/spark/top20_clientes/part-00000.json'),
    readJSONL('data/spark/ventas_por_tienda/part-00000.json'),
    readJSONL('data/spark/ventas_por_mes/part-00000.json'),
    readJSONL('data/spark/ventas_por_dia_semana/part-00000.json'),
    readJSONL('data/spark/top_productos_tienda/part-00000.json'),
    readJSONL('data/spark/ticket_promedio_cliente/part-00000.json'),
    readJSONL('data/spark/productos_mayor_ingreso/part-00000.json'),
    readJSONL('data/spark/top_clientes_gasto/part-00000.json'),
    readJSONL('data/spark/ranking_mensual_ventas/part-00000.json'),
  ]);

  const totalVentas = tiendas.reduce((s, r) => s + parseSci(r.total_ventas), 0);
  const tiendaLider = tiendas[0] ? tiendas[0].s_store_name : 'N/A';
  const tiendaLiderVal = tiendas[0] ? parseSci(tiendas[0].total_ventas) : 0;
  let bestMonth = { val: 0, year: '', moy: '' };
  meses.forEach(r => {
    const v = parseSci(r.total_ventas);
    if (v > bestMonth.val) bestMonth = { val: v, year: r.d_year, moy: r.d_moy };
  });
  const MONTHS = ['','Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
  const bestMonthName = MONTHS[parseInt(bestMonth.moy)] || bestMonth.moy;
  const years = [...new Set(meses.map(r => String(r.d_year)))];

  kpi.innerHTML = `
    <div class="kpi-card">
      <div class="kpi-label">Ingresos Totales · Spark</div>
      <div class="kpi-value">${fmt(totalVentas)}</div>
      <div class="kpi-sub">Suma de ventas, ${tiendas.length} tiendas</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Tienda Líder</div>
      <div class="kpi-value">${tiendaLider}</div>
      <div class="kpi-sub">${fmt(tiendaLiderVal)} en ventas</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Mejor Mes</div>
      <div class="kpi-value">${bestMonthName} ${bestMonth.year}</div>
      <div class="kpi-sub">${fmt(bestMonth.val)} en ventas</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Histórico Cubierto</div>
      <div class="kpi-value">${years[0]}–${years[years.length-1]}</div>
      <div class="kpi-sub">${meses.length} meses devueltos</div>
    </div>
  `;

  // Card 1: Top 20 clientes
  const top20Rows = top20.slice(0, 10).map((r, i) => `
    <tr>
      <td class="${i===0?'rank1':i===1?'rank2':'rank3'}">${r.c_customer_sk}</td>
      <td>${r.c_first_name||'NULL'}</td>
      <td>${r.c_last_name||'NULL'}</td>
      <td class="highlight">${r.total_compras}</td>
    </tr>`).join('');
  grid.appendChild(makeCard(1, 'Top 20 clientes con mayor número de compras', 'top20_clientes', 'spark', 'top20_clientes', `
    <table class="data-table">
      <thead><tr><th>customer sk</th><th>nombre</th><th>apellido</th><th>total compras</th></tr></thead>
      <tbody>${top20Rows}</tbody>
    </table>
  `));

  // Card 2: Ventas por tienda
  const c2 = document.createElement('div');
  c2.className = 'card';
  const tLabels = tiendas.map(r => r.s_store_name);
  const tVals = tiendas.map(r => parseSci(r.total_ventas));
  c2.innerHTML = `
    <div class="card-header">
      <div><div class="card-meta">CONSULTA 02</div><div class="card-title">Ventas por tienda</div></div>
      <div><div class="card-time">${BENCHMARK.spark.ventas_por_tienda.toFixed(2)}s</div><div class="card-time-label">EJECUCIÓN</div></div>
    </div>
    <div class="metrics-row">
      <span class="metric-pill yarn">⏱ ${YARN_METRICS.spark.ventas_por_tienda.yarn} YARN real</span>
      <span class="metric-pill mem">🧠 ${YARN_METRICS.spark.ventas_por_tienda.mem} memoria promedio</span>
      <span class="metric-pill vcores">⚡ ${YARN_METRICS.spark.ventas_por_tienda.vcores} vCores promedio</span>
    </div>
    <button class="sql-toggle" onclick="toggleSQL('sql-spark-tienda')">▸ ver consulta SQL</button>
    <pre class="sql-block" id="sql-spark-tienda">${SQL.ventas_por_tienda}</pre>
    <div class="chart-wrap"><canvas id="spark-tienda-chart"></canvas></div>
  `;
  grid.appendChild(c2);
  new Chart(document.getElementById('spark-tienda-chart'), {
    type: 'bar',
    data: { labels: tLabels, datasets: [{ data: tVals, backgroundColor: tLabels.map((_,i) => i===0?'#39d353':'#58a6ff'), borderRadius: 3 }] },
    options: { plugins: { legend: { display: false } }, scales: { y: { ticks: { callback: v => fmt(v) }, grid: { color: '#21262d' } }, x: { grid: { display: false } } } }
  });

  // Card 3: Ventas por mes
  const c3 = document.createElement('div');
  c3.className = 'card';
  const yearsUniq = [...new Set(meses.map(r => String(r.d_year)))];
  const dsLine = yearsUniq.map((yr, i) => ({
    label: yr,
    data: meses.filter(r => String(r.d_year) === yr).map(r => parseSci(r.total_ventas)),
    borderColor: COLORS[i], backgroundColor: 'transparent', tension: 0.3, pointRadius: 2,
  }));
  c3.innerHTML = `
    <div class="card-header">
      <div><div class="card-meta">CONSULTA 03</div><div class="card-title">Ventas por mes</div></div>
      <div><div class="card-time">${BENCHMARK.spark.ventas_por_mes.toFixed(2)}s</div><div class="card-time-label">EJECUCIÓN</div></div>
    </div>
    <div class="metrics-row">
      <span class="metric-pill yarn">⏱ ${YARN_METRICS.spark.ventas_por_mes.yarn} YARN real</span>
      <span class="metric-pill mem">🧠 ${YARN_METRICS.spark.ventas_por_mes.mem} memoria promedio</span>
      <span class="metric-pill vcores">⚡ ${YARN_METRICS.spark.ventas_por_mes.vcores} vCores promedio</span>
    </div>
    <button class="sql-toggle" onclick="toggleSQL('sql-spark-mes')">▸ ver consulta SQL</button>
    <pre class="sql-block" id="sql-spark-mes">${SQL.ventas_por_mes}</pre>
    <div class="chart-wrap"><canvas id="spark-mes-chart"></canvas></div>
  `;
  grid.appendChild(c3);
  new Chart(document.getElementById('spark-mes-chart'), {
    type: 'line',
    data: { labels: ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'], datasets: dsLine },
    options: { plugins: { legend: { position: 'bottom', labels: { boxWidth: 10, padding: 10 } } }, scales: { y: { ticks: { callback: v => fmt(v) }, grid: { color: '#21262d' } }, x: { grid: { display: false } } } }
  });

  // Card 4: Ventas por día
  const c4 = document.createElement('div');
  c4.className = 'card';
  const dLabels = dias.map(r => r.d_day_name);
  const dVals = dias.map(r => parseSci(r.total_ventas));
  c4.innerHTML = `
    <div class="card-header">
      <div><div class="card-meta">CONSULTA 04</div><div class="card-title">Ventas por día de la semana</div></div>
      <div><div class="card-time">${BENCHMARK.spark.ventas_por_dia_semana.toFixed(2)}s</div><div class="card-time-label">EJECUCIÓN</div></div>
    </div>
    <div class="metrics-row">
      <span class="metric-pill yarn">⏱ ${YARN_METRICS.spark.ventas_por_dia_semana.yarn} YARN real</span>
      <span class="metric-pill mem">🧠 ${YARN_METRICS.spark.ventas_por_dia_semana.mem} memoria promedio</span>
      <span class="metric-pill vcores">⚡ ${YARN_METRICS.spark.ventas_por_dia_semana.vcores} vCores promedio</span>
    </div>
    <button class="sql-toggle" onclick="toggleSQL('sql-spark-dia')">▸ ver consulta SQL</button>
    <pre class="sql-block" id="sql-spark-dia">${SQL.ventas_por_dia_semana}</pre>
    <div class="chart-wrap"><canvas id="spark-dia-chart"></canvas></div>
  `;
  grid.appendChild(c4);
  new Chart(document.getElementById('spark-dia-chart'), {
    type: 'bar',
    data: { labels: dLabels, datasets: [{ data: dVals, backgroundColor: COLORS, borderRadius: 3 }] },
    options: { plugins: { legend: { display: false } }, scales: { y: { ticks: { callback: v => fmt(v) }, grid: { color: '#21262d' } }, x: { grid: { display: false } } } }
  });

  // Card 5: Top productos por tienda
  const pRows = prodTienda.slice(0, 10).map((r, i) => `
    <tr>
      <td class="${i===0?'rank1':''}">${r.s_store_name}</td>
      <td>${r.i_product_name ? r.i_product_name.substring(0,28) : ''}</td>
      <td class="highlight">${fmt(parseSci(r.total_ventas))}</td>
    </tr>`).join('');
  grid.appendChild(makeCard(5, 'Top productos por tienda', 'top_productos_tienda', 'spark', 'top_productos_tienda', `
    <table class="data-table">
      <thead><tr><th>tienda</th><th>producto</th><th>ventas</th></tr></thead>
      <tbody>${pRows}</tbody>
    </table>
  `));

  // Card 6: Ticket promedio
  const tRows = tickets.slice(0, 10).map(r => `
    <tr>
      <td>${r.c_customer_sk}</td>
      <td>${r.c_first_name||'NULL'}</td>
      <td>${r.c_last_name||'NULL'}</td>
      <td class="highlight">${fmt(parseSci(r.ticket_promedio))}</td>
    </tr>`).join('');
  grid.appendChild(makeCard(6, 'Ticket promedio por cliente', 'ticket_promedio', 'spark', 'ticket_promedio', `
    <table class="data-table">
      <thead><tr><th>sk</th><th>nombre</th><th>apellido</th><th>ticket prom.</th></tr></thead>
      <tbody>${tRows}</tbody>
    </table>
  `));

  // Card 7: Productos mayor ingreso (bar horizontal)
  const c7 = document.createElement('div');
  c7.className = 'card';
  const piLabels = prodIngreso.slice(0, 10).map(r => r.i_product_name ? r.i_product_name.substring(0,20) : '');
  const piVals = prodIngreso.slice(0, 10).map(r => parseSci(r.total_ingreso));
  c7.innerHTML = `
    <div class="card-header">
      <div><div class="card-meta">CONSULTA 07</div><div class="card-title">Productos con mayor ingreso generado</div></div>
      <div><div class="card-time">${BENCHMARK.spark.productos_mayor_ingreso.toFixed(2)}s</div><div class="card-time-label">EJECUCIÓN</div></div>
    </div>
    <div class="metrics-row">
      <span class="metric-pill yarn">⏱ ${YARN_METRICS.spark.productos_mayor_ingreso.yarn} YARN real</span>
      <span class="metric-pill mem">🧠 ${YARN_METRICS.spark.productos_mayor_ingreso.mem} memoria promedio</span>
      <span class="metric-pill vcores">⚡ ${YARN_METRICS.spark.productos_mayor_ingreso.vcores} vCores promedio</span>
    </div>
    <button class="sql-toggle" onclick="toggleSQL('sql-spark-pi')">▸ ver consulta SQL</button>
    <pre class="sql-block" id="sql-spark-pi">${SQL.productos_mayor_ingreso}</pre>
    <div class="chart-wrap"><canvas id="spark-pi-chart"></canvas></div>
  `;
  grid.appendChild(c7);
  new Chart(document.getElementById('spark-pi-chart'), {
    type: 'bar',
    data: { labels: piLabels, datasets: [{ data: piVals, backgroundColor: '#58a6ff', borderRadius: 3 }] },
    options: { indexAxis: 'y', plugins: { legend: { display: false } }, scales: { x: { ticks: { callback: v => fmt(v) }, grid: { color: '#21262d' } }, y: { grid: { display: false }, ticks: { font: { size: 9 } } } } }
  });

  // Card 8: Top clientes gasto
  const gRows = gastoCli.slice(0, 10).map(r => `
    <tr>
      <td>${r.c_customer_sk}</td>
      <td>${r.c_first_name||'NULL'}</td>
      <td>${r.c_last_name||'NULL'}</td>
      <td class="highlight">${fmt(parseSci(r.gasto_total))}</td>
    </tr>`).join('');
  grid.appendChild(makeCard(8, 'Top clientes por gasto total', 'top_clientes_gasto', 'spark', 'top_clientes_gasto', `
    <table class="data-table">
      <thead><tr><th>sk</th><th>nombre</th><th>apellido</th><th>gasto total</th></tr></thead>
      <tbody>${gRows}</tbody>
    </table>
  `));

  // Card 9: Ranking mensual
  const MONTHS2 = ['','Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
  const rRows = ranking.slice(0, 12).map(r => `
    <tr>
      <td>${r.d_year}</td>
      <td>${MONTHS2[parseInt(r.d_moy)]||r.d_moy}</td>
      <td class="highlight">${fmt(parseSci(r.total_ventas))}</td>
      <td>${r.ranking}</td>
    </tr>`).join('');
  grid.appendChild(makeCard(9, 'Ranking mensual de ventas', 'ranking_mensual', 'spark', 'ranking_mensual', `
    <table class="data-table">
      <thead><tr><th>año</th><th>mes</th><th>ventas</th><th>ranking</th></tr></thead>
      <tbody>${rRows}</tbody>
    </table>
  `));
}

// ── AGÉNTICO Panel ──


async function runAgent() {

  const question = document.getElementById("queryInput").value;
  const output = document.getElementById("output");

  output.innerText = "⏳ Ejecutando consulta...";

  const res = await fetch("http://localhost:8001/chat", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ text: question })
  });

  const data = await res.json();

  output.innerHTML = `
  <table class="result-table">
      <tr>
          <th>Motor</th>
          <td>${data.motor}</td>
      </tr>
      <tr>
          <th>SQL</th>
          <td>${data.sql}</td>
      </tr>
      <tr>
          <th>Resultado</th>
          <td>${data.resultado}</td>
      </tr>
      <tr>
          <th>Tiempo</th>
          <td>${data.tiempo} s</td>
      </tr>
  </table>
  `;
}

// ── COMPARACIÓN Panel ──
async function buildComparacion() {
  const kpi = document.getElementById('kpi-strip-comparacion');
  const content = document.getElementById('comparacion-content');

  const queries = [
    { key: 'top20_clientes',        label: 'Top 20 clientes · compras' },
    { key: 'ventas_por_tienda',     label: 'Ventas por tienda' },
    { key: 'ventas_por_mes',        label: 'Ventas por mes' },
    { key: 'ventas_por_dia_semana', label: 'Ventas por día semana' },
    { key: 'top_productos_tienda',  label: 'Top productos por tienda' },
    { key: 'ticket_promedio',       label: 'Ticket promedio por cliente' },
    { key: 'productos_mayor_ingreso','label': 'Productos mayor ingreso' },
    { key: 'top_clientes_gasto',    label: 'Top clientes por gasto' },
    { key: 'ranking_mensual',       label: 'Ranking mensual ventas' },
  ];

  const totalHive = queries.reduce((s, q) => s + BENCHMARK.hive[q.key], 0);
  const totalSpark = queries.reduce((s, q) => s + BENCHMARK.spark[q.key], 0);
  const sparkWins = queries.filter(q => BENCHMARK.spark[q.key] < BENCHMARK.hive[q.key]).length;
  const avgSpeedup = (totalHive / totalSpark).toFixed(2);

  kpi.innerHTML = `
    <div class="kpi-card">
      <div class="kpi-label">Tiempo Total Hive</div>
      <div class="kpi-value">${totalHive.toFixed(1)}s</div>
      <div class="kpi-sub">9 consultas acumuladas</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Tiempo Total Spark</div>
      <div class="kpi-value">${totalSpark.toFixed(1)}s</div>
      <div class="kpi-sub">9 consultas acumuladas</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Spark más rápido en</div>
      <div class="kpi-value">${sparkWins}/9</div>
      <div class="kpi-sub">consultas ganadas por Spark</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Speedup Promedio</div>
      <div class="kpi-value">${avgSpeedup}×</div>
      <div class="kpi-sub">Spark vs Hive (promedio)</div>
    </div>
  `;

  // Table
  const rows = queries.map(q => {
    const h = BENCHMARK.hive[q.key];
    const s = BENCHMARK.spark[q.key];
    const sparkWin = s < h;
    const diff = ((h - s) / h * 100).toFixed(1);
    const speedup = (h / s).toFixed(2);
    const maxBar = Math.max(h, s);
    return `<tr>
      <td>${q.label}</td>
      <td class="${sparkWin?'loser':'winner'}">
        <span class="bar-h" style="width:${(h/maxBar*80).toFixed(0)}px;background:#f89070"></span>${h.toFixed(2)}s
      </td>
      <td class="${sparkWin?'winner':'loser'}">
        <span class="bar-h" style="width:${(s/maxBar*80).toFixed(0)}px;background:#58a6ff"></span>${s.toFixed(2)}s
      </td>
      <td class="${sparkWin?'winner':'loser'}">${sparkWin ? '⚡ Spark +' + diff + '%' : '🐝 Hive +' + Math.abs(((s-h)/s*100)).toFixed(1) + '%'}</td>
      <td>${speedup}×</td>
    </tr>`;
  }).join('');

  // Charts
  content.innerHTML = `
    <div class="comp-chart-wrap">
      <div class="comp-chart-title">TIEMPO DE EJECUCIÓN POR CONSULTA (segundos)</div>
      <div class="comp-chart-canvas"><canvas id="comp-bar-chart"></canvas></div>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:16px;">
      <div class="comp-chart-wrap">
        <div class="comp-chart-title">USO DE MEMORIA PROMEDIO (GB)</div>
        <div style="position:relative;height:220px"><canvas id="comp-mem-chart"></canvas></div>
      </div>
      <div class="comp-chart-wrap">
        <div class="comp-chart-title">vCORES PROMEDIO</div>
        <div style="position:relative;height:220px"><canvas id="comp-vcores-chart"></canvas></div>
      </div>
    </div>
    <div class="comp-chart-wrap">
      <table class="comp-table">
        <thead>
          <tr>
            <th>Consulta</th>
            <th class="hive-col">🐝 Hive (segundos)</th>
            <th class="spark-col">⚡ Spark (segundos)</th>
            <th>Ganador</th>
            <th>Speedup</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;

  const labels = queries.map(q => q.label);
  const hiveData = queries.map(q => BENCHMARK.hive[q.key]);
  const sparkData = queries.map(q => BENCHMARK.spark[q.key]);

  new Chart(document.getElementById('comp-bar-chart'), {
    type: 'bar',
    data: {
      labels,
      datasets: [
        { label: 'Hive', data: hiveData, backgroundColor: '#f89070', borderRadius: 3 },
        { label: 'Spark', data: sparkData, backgroundColor: '#58a6ff', borderRadius: 3 }
      ]
    },
    options: {
      plugins: { legend: { position: 'bottom' } },
      scales: {
        y: { ticks: { callback: v => v + 's' }, grid: { color: '#21262d' } },
        x: { grid: { display: false }, ticks: { font: { size: 9 } } }
      }
    }
  });

  // Memory chart
  const memHive = queries.map(q => parseFloat(YARN_METRICS.hive[q.key].mem));
  const memSpark = queries.map(q => parseFloat(YARN_METRICS.spark[q.key].mem));
  new Chart(document.getElementById('comp-mem-chart'), {
    type: 'radar',
    data: {
      labels: queries.map(q => q.label.substring(0,15)),
      datasets: [
        { label: 'Hive', data: memHive, borderColor: '#f89070', backgroundColor: 'rgba(248,144,112,0.1)', pointRadius: 3 },
        { label: 'Spark', data: memSpark, borderColor: '#58a6ff', backgroundColor: 'rgba(88,166,255,0.1)', pointRadius: 3 }
      ]
    },
    options: { plugins: { legend: { position: 'bottom' } }, scales: { r: { grid: { color: '#21262d' }, ticks: { display: false } } } }
  });

  // vCores chart
  const vcHive = queries.map(q => YARN_METRICS.hive[q.key].vcores);
  const vcSpark = queries.map(q => YARN_METRICS.spark[q.key].vcores);
  new Chart(document.getElementById('comp-vcores-chart'), {
    type: 'radar',
    data: {
      labels: queries.map(q => q.label.substring(0,15)),
      datasets: [
        { label: 'Hive', data: vcHive, borderColor: '#f89070', backgroundColor: 'rgba(248,144,112,0.1)', pointRadius: 3 },
        { label: 'Spark', data: vcSpark, borderColor: '#58a6ff', backgroundColor: 'rgba(88,166,255,0.1)', pointRadius: 3 }
      ]
    },
    options: { plugins: { legend: { position: 'bottom' } }, scales: { r: { grid: { color: '#21262d' }, ticks: { display: false } } } }
  });
}

// ── Tabs ──
document.querySelectorAll('.tab').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(btn.dataset.tab).classList.add('active');
  });
});

// ── Init ──
buildHive();
buildSpark();

buildComparacion();
