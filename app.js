/* India Price Tracker: reads the JSON files in ./data and draws the page. */
(function () {
  "use strict";

  const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const SERIES = [1, 2, 3, 4, 5, 6].map((i) => css("--cat-" + i));
  const INK = css("--ink");
  const INK70 = css("--ink-70");
  const INK50 = css("--ink-50");
  const INK20 = css("--ink-20");
  const GRID = css("--ink-10");
  const PAPER = css("--paper");
  const SANS = css("--sans");
  const MONO = css("--mono");

  const nf = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2, minimumFractionDigits: 2 });
  const nf1 = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1, minimumFractionDigits: 1 });
  const fmt = (v) => (v == null ? "–" : nf.format(v));
  const fmtPct = (v) => (v == null ? "–" : (v > 0 ? "+" : "") + nf.format(v) + "%");
  const pctClass = (v) => (v == null || v === 0 ? "" : v > 0 ? "up" : "down");
  const dateLabel = (iso) => {
    const d = new Date(iso + "T00:00:00");
    return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  };
  const el = (id) => document.getElementById(id);

  Chart.defaults.font.family = MONO;
  Chart.defaults.font.size = 10.5;
  Chart.defaults.color = INK50;
  Chart.defaults.borderColor = GRID;

  const charts = {};
  const configs = {};
  const narrow = window.matchMedia("(max-width: 720px)");

  // The unit is shown in a small line above the chart, not as an axis title.
  function baseOptions(unit) {
    return {
      unit: unit || "",
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: { mode: "index", intersect: false },
      elements: { point: { radius: 0, hoverRadius: 4, hitRadius: 8 }, line: { borderWidth: 2, tension: 0 } },
      scales: {
        x: { grid: { display: false }, border: { color: INK20 }, ticks: { maxTicksLimit: 8, maxRotation: 0, autoSkip: true } },
        y: { grid: { color: (c) => (c.tick && c.tick.value === 0 ? INK20 : GRID), drawTicks: false }, border: { display: false }, ticks: { padding: 10 } },
      },
      plugins: {
        legend: { position: "top", align: "start", labels: { boxWidth: 16, boxHeight: 2, color: INK, font: { family: SANS, size: 13 } } },
        tooltip: {
          backgroundColor: PAPER, titleColor: INK70, bodyColor: INK, borderColor: INK20, borderWidth: 1, cornerRadius: 0,
          titleFont: { family: MONO, size: 10.5, weight: "normal" }, bodyFont: { family: SANS, size: 13 },
          padding: 12, usePointStyle: true,
          callbacks: { label: (c) => ` ${c.dataset.label}: ${fmt(c.parsed.y)}` },
        },
      },
    };
  }

  // Marigold is light, so it gets a heavier line to stay visible on white.
  function lineDataset(label, data, color, extra) {
    return Object.assign({ label, data, borderColor: color, backgroundColor: color, spanGaps: false,
      borderWidth: color === SERIES[1] ? 3 : 2 }, extra || {});
  }

  // One 24px row per state, within bounds, so a longer list of states cannot make the chart run on.
  const barHeight = (n) => Math.min(960, Math.max(160, n * 24 + 60)) + "px";

  // Horizontal bars have no axis, so each bar carries its value at the end.
  function stateBarOptions(unit) {
    const o = baseOptions(unit);
    o.indexAxis = "y";
    o.interaction = { mode: "nearest", axis: "y", intersect: false };
    o.plugins.legend.display = false;
    o.layout = { padding: { right: 64 } };
    o.scales = {
      x: { display: false, beginAtZero: true, bounds: "data" },
      y: { grid: { display: false }, border: { color: INK20 }, ticks: { autoSkip: false, color: INK, font: { family: SANS, size: 13 } } },
    };
    return o;
  }

  const barValues = {
    id: "barValues",
    afterDatasetsDraw(chart) {
      if (chart.config.type !== "bar" || chart.options.indexAxis !== "y") return;
      const ctx = chart.ctx;
      ctx.save();
      ctx.font = `10.5px ${MONO}`; ctx.fillStyle = INK70; ctx.textBaseline = "middle"; ctx.textAlign = "left";
      chart.getDatasetMeta(0).data.forEach((bar, i) => {
        const v = chart.data.datasets[0].data[i];
        if (v != null) ctx.fillText(fmt(v), bar.x + 8, bar.y);
      });
      ctx.restore();
    },
  };

  // Names each line at its right-hand end. The text stays in ink, since marigold is not
  // readable as small text, and a short stroke beside it carries the line's colour.
  const LABEL_FONT = `12px ${SANS}`;
  const LABEL_MAX = 150;   // widest end label in px; longer names are cut with an ellipsis
  const endText = (d) => d.endLabel || d.label;
  function fitText(ctx, text, max) {
    if (ctx.measureText(text).width <= max) return text;
    let t = text;
    while (t.length > 1 && ctx.measureText(t + "…").width > max) t = t.slice(0, -1);
    return t.trimEnd() + "…";
  }
  const endLabels = {
    id: "endLabels",
    afterDatasetsDraw(chart) {
      if (!chart.options.endLabels) return;
      const ctx = chart.ctx, area = chart.chartArea, gap = 17;
      const marks = [];
      chart.data.datasets.forEach((d, i) => {
        let k = d.data.length - 1;
        while (k >= 0 && d.data[k] == null) k--;
        if (k < 0) return;
        marks.push({ y: chart.getDatasetMeta(i).data[k].y, text: endText(d), color: d.endColor || d.borderColor });
      });
      marks.sort((a, b) => a.y - b.y);
      marks.forEach((p, i) => { p.y = Math.max(p.y, i ? marks[i - 1].y + gap : area.top); });
      for (let i = marks.length - 1; i >= 0; i--) marks[i].y = Math.min(marks[i].y, i === marks.length - 1 ? area.bottom : marks[i + 1].y - gap);
      ctx.save();
      ctx.font = LABEL_FONT; ctx.textBaseline = "middle"; ctx.textAlign = "left";
      marks.forEach((p) => {
        ctx.fillStyle = p.color; ctx.fillRect(area.right + 12, p.y - 1.5, 12, 3);
        ctx.fillStyle = INK; ctx.fillText(fitText(ctx, p.text, LABEL_MAX), area.right + 30, p.y);
      });
      ctx.restore();
    },
  };
  Chart.register(barValues, endLabels);

  // Dashed line for the days carried forward with the home page averages.
  let extFromEnd = -1;
  function dashTail(ds) {
    if (extFromEnd < 0) return ds;
    return Object.assign({}, ds, {
      segment: { borderDash: (ctx) => (ctx.p0DataIndex >= ctx.chart.data.labels.length - 1 - extFromEnd ? [5, 4] : undefined) },
    });
  }

  // Lines are labelled directly where there is room, and with a legend on narrow screens.
  function placeLabels(config) {
    const sets = config.data.datasets, o = config.options;
    if (o.indexAxis === "y") o.scales.y.ticks.font.size = narrow.matches ? 11 : 13;
    if (config.type !== "line") return;
    const direct = sets.length > 1 && !narrow.matches;
    o.endLabels = direct;
    o.plugins.legend.display = sets.length > 1 && !direct;
    let width = 0;
    if (direct) {
      const ctx = document.createElement("canvas").getContext("2d");
      ctx.font = LABEL_FONT;
      width = Math.min(LABEL_MAX, Math.max(...sets.map((d) => ctx.measureText(endText(d)).width))) + 36;
    }
    o.layout = { padding: { right: width } };
  }

  function showUnit(id, unit) {
    const box = el(id).parentElement;
    let p = box.previousElementSibling;
    if (!p || !p.classList.contains("unit")) {
      p = document.createElement("p");
      p.className = "unit";
      box.before(p);
    }
    p.textContent = unit;
    p.hidden = !unit;
  }

  function draw(id, config) {
    if (charts[id]) charts[id].destroy();
    configs[id] = config;
    placeLabels(config);
    showUnit(id, config.options.unit);
    // With only a few days of data, a line is too short to see, so show its points.
    const n = (config.data.labels || []).length;
    if (config.type === "line" && n <= 31) {
      config.options.elements = Object.assign({}, config.options.elements, {
        point: { radius: n <= 3 ? 4 : 2.5, hoverRadius: 5, hitRadius: 8 },
      });
    }
    charts[id] = new Chart(el(id), config);
    return charts[id];
  }

  narrow.addEventListener("change", () => Object.keys(configs).forEach((id) => draw(id, configs[id])));

  // Keep the last n entries of a labels array and of every dataset.
  function sliceLast(labels, datasets, n) {
    if (!n || n >= labels.length) return { labels, datasets };
    const s = labels.length - n;
    return { labels: labels.slice(s), datasets: datasets.map((d) => Object.assign({}, d, { data: d.data.slice(s) })) };
  }

  function rangeButtons(name, redraw) {
    const box = document.querySelector(`.range[data-chart="${name}"]`);
    if (!box) return;
    box.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      box.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
      redraw(Number(b.dataset.r));
    });
  }

  function sparkline(canvas, values) {
    const v = values.filter((x) => x != null);
    if (v.length < 2) return;
    const dpr = window.devicePixelRatio || 1;
    const w = 110, h = 28;
    canvas.width = w * dpr; canvas.height = h * dpr;
    const ctx = canvas.getContext("2d");
    ctx.scale(dpr, dpr);
    const min = Math.min(...v), max = Math.max(...v), span = max - min || 1;
    ctx.strokeStyle = SERIES[0]; ctx.lineWidth = 1.5; ctx.beginPath();
    let first = true;
    values.forEach((x, i) => {
      if (x == null) return;
      const px = (i / (values.length - 1)) * (w - 4) + 2;
      const py = h - 3 - ((x - min) / span) * (h - 6);
      if (first) { ctx.moveTo(px, py); first = false; } else ctx.lineTo(px, py);
    });
    ctx.stroke();
  }

  function rolling(values, n) {
    return values.map((_, i) => {
      const win = values.slice(Math.max(0, i - n + 1), i + 1).filter((x) => x != null);
      return win.length >= 1 ? win.reduce((a, b) => a + b, 0) / win.length : null;
    });
  }

  function sortableTable(table, columns, rows, onClick) {
    let sortKey = null, dir = 1;
    function render() {
      const data = rows.slice();
      if (sortKey) {
        const col = columns.find((c) => c.key === sortKey);
        data.sort((a, b) => {
          const x = col.sort(a), y = col.sort(b);
          if (x == null) return 1;
          if (y == null) return -1;
          return (x > y ? 1 : x < y ? -1 : 0) * dir;
        });
      }
      table.innerHTML = "";
      const thead = table.createTHead().insertRow();
      columns.forEach((c) => {
        const th = document.createElement("th");
        th.textContent = c.title + (sortKey === c.key ? (dir > 0 ? " ▲" : " ▼") : "");
        if (c.num) th.className = "num";
        if (c.sort) th.addEventListener("click", () => { dir = sortKey === c.key ? -dir : (c.num ? -1 : 1); sortKey = c.key; render(); });
        thead.appendChild(th);
      });
      const tbody = table.createTBody();
      data.forEach((r) => {
        const tr = tbody.insertRow();
        if (onClick) { tr.className = "click"; tr.addEventListener("click", () => onClick(r)); }
        columns.forEach((c) => {
          const td = tr.insertCell();
          if (c.num) td.className = "num";
          if (c.cls) td.className += " " + c.cls(r);
          c.cell(td, r);
        });
      });
    }
    render();
  }

  // "+0.4% in a week, -1.2% in four weeks", leaving out figures that do not exist yet.
  function changeText(h) {
    const parts = [];
    if (h && h.w1 != null) parts.push(`${fmtPct(h.w1)} in a week`);
    if (h && h.w4 != null) parts.push(`${fmtPct(h.w4)} in four weeks`);
    return parts.length ? parts.join(", ") : "Weekly changes appear after a week of data";
  }

  function tile(label, value, sub) {
    return `<div class="tile"><p class="value">${value}</p><p class="label">${label}</p><p class="sub-text">${sub}</p></div>`;
  }

  /* ---------------------------------------------------------------- DoCA */

  function drawDoca(d) {
    const labels = d.dates;
    const groupNames = Object.keys(d.index.groups);
    if (d.extended_from) {
      extFromEnd = labels.length - 1 - labels.indexOf(d.extended_from);
      document.querySelectorAll(".ext-note").forEach((p) => {
        p.hidden = false;
        p.textContent = `The dashed part of each line, after ${dateLabel(d.extended_from)}, is carried forward with the ` +
          "all-India average prices on the Department of Consumer Affairs website, for the same items. It is replaced " +
          "with the state-wise figures when those are added.";
      });
    }
    const retailSets = [lineDataset("All items", d.index.all, SERIES[0], { borderWidth: 3 })].concat(
      groupNames.map((g, i) => lineDataset(g, d.index.groups[g], SERIES[(i + 1) % SERIES.length]))
    );
    const drawRetail = (n) => {
      const s = sliceLast(labels.map(dateLabel), retailSets, n);
      s.datasets = s.datasets.map(dashTail);
      draw("c-retail", { type: "line", data: s, options: baseOptions(`Index, ${dateLabel(d.base_date)} = 100`) });
    };
    drawRetail(0);
    rangeButtons("retail", drawRetail);

    // Year-on-year bars
    const yoyIdx = d.monthly.yoy.map((v, i) => (v == null ? -1 : i)).filter((i) => i >= 0);
    if (yoyIdx.length) {
      const months = yoyIdx.map((i) => d.monthly.months[i]);
      const vals = yoyIdx.map((i) => d.monthly.yoy[i]);
      const opts = baseOptions("% change on a year earlier");
      opts.plugins.legend.display = false;
      opts.plugins.tooltip.callbacks.label = (c) => ` ${fmtPct(c.parsed.y)}`;
      draw("c-yoy", {
        type: "bar",
        data: {
          labels: months.map((m) => new Date(m + "-01T00:00:00").toLocaleDateString("en-IN", { month: "short", year: "numeric" })),
          datasets: [{ label: "Year-on-year change", data: vals, backgroundColor: SERIES[0], maxBarThickness: 28 }],
        },
        options: opts,
      });
    } else {
      el("c-yoy").parentElement.hidden = true;
      el("yoy-empty").hidden = false;
    }

    // Retail against wholesale
    const rwSets = [
      lineDataset("Retail", d.index.retail_common, SERIES[0]),
      lineDataset("Wholesale", d.index.wholesale_common, SERIES[1]),
    ];
    const drawRw = (n) => {
      const s = sliceLast(labels.map(dateLabel), rwSets, n);
      s.datasets = s.datasets.map(dashTail);
      draw("c-rw", { type: "line", data: s, options: baseOptions(`Index, ${dateLabel(d.base_date)} = 100`) });
    };
    drawRw(0);
    rangeButtons("rw", drawRw);
    el("rw-note").textContent += ` The comparison uses the ${d.n_common} items for which both prices are reported.`;

    // Single item
    const sel = el("sel-item");
    d.commodities.forEach((c, i) => {
      const o = document.createElement("option");
      o.value = i; o.textContent = c.name;
      sel.appendChild(o);
    });
    const byState = d.source === "states";
    if (byState) {
      el("item-note").textContent = "Median retail price across the states that reported each day, next to the median " +
        "wholesale price converted from per quintal to per kg (or per hundred litres to per litre). The gap between " +
        "the two lines is what traders, transport and shops add.";
    }
    el("items-note").textContent = (byState
      ? `Median retail price across the ${d.n_states} states in the data, as of the latest state-wise figures. The changes compare each state's price with its own earlier price, so a state that skips a day does not show up as a price change.`
      : "Latest all-India average retail price. Prices for the additional items are shown in the unit the department reports.")
      + " Click a column heading to sort, and click an item to see its chart above.";
    const drawItem = (i) => {
      const c = d.commodities[i];
      const unit = c.unit === "as reported" ? "₹, unit as the department reports it" : "₹ " + c.unit;
      const sets = [lineDataset(`Retail${byState ? " median" : ""}`, c.retail, SERIES[0])];
      if (c.wholesale) sets.push(lineDataset(`Wholesale${byState ? " median" : ""}`, c.wholesale, SERIES[1]));
      const opts = baseOptions(unit);
      draw("c-item", { type: "line", data: { labels: labels.map(dateLabel), datasets: sets }, options: opts });
      el("item-gap").textContent = c.retail_over_wholesale != null
        ? `On ${dateLabel(c.latest_date)}, the retail price of ${c.name.toLowerCase()} was ${nf1.format(c.retail_over_wholesale)}% above the wholesale price.`
        : `The department does not report a wholesale price for ${c.name.toLowerCase()}.`;
    };
    sel.addEventListener("change", () => drawItem(Number(sel.value)));
    const tomato = d.commodities.findIndex((c) => c.name === "Tomato");
    sel.value = tomato >= 0 ? tomato : 0;
    drawItem(Number(sel.value));

    // Table
    const rows = d.commodities.map((c, i) => Object.assign({ i }, c));
    sortableTable(el("t-items"), [
      { key: "name", title: "Item", sort: (r) => r.name, cell: (td, r) => (td.textContent = r.name) },
      { key: "group", title: "Group", sort: (r) => r.group, cell: (td, r) => (td.textContent = r.group), cls: () => "group" },
      { key: "latest", title: byState ? "Median price (₹)" : "Price (₹)", num: true, sort: (r) => r.latest, cell: (td, r) => (td.textContent = fmt(r.latest)) },
      { key: "unit", title: "Unit", sort: (r) => r.unit, cell: (td, r) => (td.textContent = r.unit), cls: () => "group" },
      { key: "w1", title: "1 week", num: true, sort: (r) => r.change.w1, cell: (td, r) => (td.textContent = fmtPct(r.change.w1)), cls: (r) => pctClass(r.change.w1) },
      { key: "w4", title: "4 weeks", num: true, sort: (r) => r.change.w4, cell: (td, r) => (td.textContent = fmtPct(r.change.w4)), cls: (r) => pctClass(r.change.w4) },
      { key: "y1", title: "1 year", num: true, sort: (r) => r.change.y1, cell: (td, r) => (td.textContent = fmtPct(r.change.y1)), cls: (r) => pctClass(r.change.y1) },
      { key: "spark", title: "Last 90 days", cell: (td, r) => { const c = document.createElement("canvas"); c.className = "spark"; td.appendChild(c); sparkline(c, r.retail.slice(-90)); } },
    ], rows, (r) => { sel.value = r.i; drawItem(r.i); el("sec-rw").scrollIntoView({ behavior: "smooth" }); });

    if (d.states && Object.keys(d.states.by_commodity).length) drawRetailStates(d);

    return [
      tile("Retail index, all items", fmt(d.headline.level), changeText(d.headline)),
      tile("Change over one year", fmtPct(d.headline.y1), d.headline.y1 == null ? "Needs a full year of data" : "Retail index, all items"),
      tile("Vegetables", fmt(d.group_headline.Vegetables && d.group_headline.Vegetables.level),
        changeText(d.group_headline.Vegetables)),
    ];
  }

  function drawRetailStates(d) {
    el("sec-rstates").hidden = false;
    const sel = el("sel-rstate");
    const names = d.commodities.map((c) => c.name).filter((n) => d.states.by_commodity[n]);
    names.forEach((n) => { const o = document.createElement("option"); o.value = n; o.textContent = n; sel.appendChild(o); });
    const unitOf = (n) => (d.commodities.find((c) => c.name === n) || {}).unit || "per kg";
    const drawOne = (n) => {
      const rows = d.states.by_commodity[n].slice();
      el("c-rstates").parentElement.style.height = barHeight(rows.length);
      const opts = stateBarOptions("₹ " + unitOf(n));
      opts.plugins.tooltip.callbacks.label = (ctx) => ` ₹${fmt(ctx.parsed.x)} ${unitOf(n)}, reported on ${dateLabel(rows[ctx.dataIndex].date)}`;
      draw("c-rstates", {
        type: "bar",
        data: { labels: rows.map((r) => r.state), datasets: [{ label: n, data: rows.map((r) => r.price), backgroundColor: SERIES[0], maxBarThickness: 16 }] },
        options: opts,
      });
      sortableTable(el("t-rstates"), [
        { key: "state", title: "State", sort: (r) => r.state, cell: (td, r) => (td.textContent = r.state) },
        { key: "price", title: "₹ " + unitOf(n), num: true, sort: (r) => r.price, cell: (td, r) => (td.textContent = fmt(r.price)) },
        { key: "w4", title: "4 weeks", num: true, sort: (r) => r.w4, cell: (td, r) => (td.textContent = fmtPct(r.w4)), cls: (r) => pctClass(r.w4) },
        { key: "y1", title: "1 year", num: true, sort: (r) => r.y1, cell: (td, r) => (td.textContent = fmtPct(r.y1)), cls: (r) => pctClass(r.y1) },
        { key: "date", title: "Reported on", sort: (r) => r.date, cell: (td, r) => (td.textContent = dateLabel(r.date)) },
      ], rows);
    };
    sel.addEventListener("change", () => drawOne(sel.value));
    sel.value = names.includes("Tomato") ? "Tomato" : names[0];
    drawOne(sel.value);
  }

  /* ---------------------------------------------------------------- Mandi */

  function drawMandi(m) {
    const tiles = [];
    const wk = m.weekly;
    if (wk.weeks.length >= 2) {
      const opts = baseOptions(`Index, week of ${dateLabel(wk.weeks[0])} = 100`);
      opts.plugins.legend.display = false;
      opts.plugins.tooltip.callbacks.afterBody = (items) => `Commodities in this week: ${wk.coverage[items[0].dataIndex]}%`;
      draw("c-mandi", {
        type: "line",
        data: { labels: wk.weeks.map((w) => "Week of " + dateLabel(w)), datasets: [lineDataset("Mandi index", wk.index, SERIES[0], { pointRadius: 2.5 })] },
        options: opts,
      });
      tiles.push(tile("Mandi index", fmt(wk.headline.level), changeText(wk.headline)));
    } else {
      el("c-mandi").parentElement.hidden = true;
      el("mandi-empty").hidden = false;
    }

    // Tomato, onion, potato
    const days = m.daily.dates;
    const topSets = m.focus.map((c, i) => lineDataset(c, rolling(m.daily.series[c].median, 7), SERIES[i]));
    const drawTop = (n) => {
      const s = sliceLast(days.map(dateLabel), topSets, n);
      draw("c-top", { type: "line", data: s, options: baseOptions("₹ per kg") });
    };
    if (topSets.length) {
      drawTop(0);
      rangeButtons("top", drawTop);
      const t = m.daily.series[m.focus.find((c) => c === "Tomato") || m.focus[0]];
      const last = t.median.length - 1;
      tiles.push(tile(`${m.focus.includes("Tomato") ? "Tomato" : m.focus[0]} in mandis`, "₹" + fmt(t.median[last]),
        `Per kg, median across ${t.n[last]} reports on ${dateLabel(days[last])}`));
    } else {
      el("sec-top").hidden = true;
    }

    // Spread across markets
    const selS = el("sel-spread");
    m.tracked.forEach((c) => { const o = document.createElement("option"); o.value = c; o.textContent = c; selS.appendChild(o); });
    const drawSpread = (c) => {
      const s = m.daily.series[c];
      const band = SERIES[0] + "22";
      const opts = baseOptions("₹ per kg");
      opts.plugins.legend.labels.filter = (item) => item.text === "Median";
      draw("c-spread", {
        type: "line",
        data: {
          labels: days.map(dateLabel),
          datasets: [
            lineDataset("90th percentile", s.p90, "transparent", { backgroundColor: band, fill: "+1", borderWidth: 0, pointRadius: 0, endColor: SERIES[3] }),
            lineDataset("10th percentile", s.p10, "transparent", { backgroundColor: band, borderWidth: 0, pointRadius: 0, endColor: SERIES[3] }),
            lineDataset("Median", s.median, SERIES[0]),
          ],
        },
        options: opts,
      });
    };
    selS.addEventListener("change", () => drawSpread(selS.value));
    selS.value = m.focus[0] || m.tracked[0];
    drawSpread(selS.value);

    // States (needs one full week of mandi data)
    if (!m.states.week) { el("sec-states").hidden = true; }
    const selSt = el("sel-state");
    m.tracked.forEach((c) => { const o = document.createElement("option"); o.value = c; o.textContent = c; selSt.appendChild(o); });
    const drawStates = (c) => {
      if (!m.states.week) return;
      const rows = (m.states.by_commodity[c] || []).slice();
      const span = m.states.week === m.states.until
        ? `on ${dateLabel(m.states.until)}`
        : `from ${dateLabel(m.states.week)} to ${dateLabel(m.states.until)}`;
      el("state-note").textContent = `Median modal price across reporting markets in each state, ${span}. The change compares it with the same seven days four weeks earlier. States with no reports in these days are left out.`;
      const box = el("c-states").parentElement;
      box.style.height = barHeight(rows.length);
      const opts = stateBarOptions("₹ per kg");
      opts.plugins.tooltip.callbacks.label = (ctx) => ` ₹${fmt(ctx.parsed.x)} per kg, ${rows[ctx.dataIndex].markets} markets`;
      draw("c-states", {
        type: "bar",
        data: { labels: rows.map((r) => r.state), datasets: [{ label: c, data: rows.map((r) => r.median), backgroundColor: SERIES[0], maxBarThickness: 16 }] },
        options: opts,
      });
      sortableTable(el("t-states"), [
        { key: "state", title: "State", sort: (r) => r.state, cell: (td, r) => (td.textContent = r.state) },
        { key: "median", title: "₹ per kg", num: true, sort: (r) => r.median, cell: (td, r) => (td.textContent = fmt(r.median)) },
        { key: "w4", title: "Change in 4 weeks", num: true, sort: (r) => r.w4, cell: (td, r) => (td.textContent = fmtPct(r.w4)), cls: (r) => pctClass(r.w4) },
        { key: "markets", title: "Markets", num: true, sort: (r) => r.markets, cell: (td, r) => (td.textContent = r.markets) },
      ], rows);
    };
    selSt.addEventListener("change", () => drawStates(selSt.value));
    selSt.value = selS.value;
    drawStates(selSt.value);

    // Commodity table
    const mrows = m.tracked.map((c) => ({ name: c, ch: wk.commodity_changes[c] || {}, series: wk.commodities[c] || [], last: m.daily.series[c].median }));
    sortableTable(el("t-mandi"), [
      { key: "name", title: "Commodity", sort: (r) => r.name, cell: (td, r) => (td.textContent = r.name) },
      { key: "price", title: "Median ₹/kg, latest day", num: true, sort: (r) => lastVal(r.last), cell: (td, r) => (td.textContent = fmt(lastVal(r.last))) },
      { key: "w1", title: "1 week", num: true, sort: (r) => r.ch.w1, cell: (td, r) => (td.textContent = fmtPct(r.ch.w1)), cls: (r) => pctClass(r.ch.w1) },
      { key: "w4", title: "4 weeks", num: true, sort: (r) => r.ch.w4, cell: (td, r) => (td.textContent = fmtPct(r.ch.w4)), cls: (r) => pctClass(r.ch.w4) },
      { key: "spark", title: "Weekly index", cell: (td, r) => { const c = document.createElement("canvas"); c.className = "spark"; td.appendChild(c); sparkline(c, r.series); } },
    ], mrows, (r) => { selS.value = r.name; drawSpread(r.name); el("sec-spread").scrollIntoView({ behavior: "smooth" }); });

    return tiles;
  }

  /* ---------------------------------------------------------------- CEDA long run */

  function drawLongRun(c) {
    if (!c || !c.months || !c.months.length) return;
    el("sec-longrun").hidden = false;
    const monthLabel = (m) => new Date(m + "-01T00:00:00").toLocaleDateString("en-IN", { month: "short", year: "numeric" });
    const labels = c.months.map(monthLabel);
    const sel = el("sel-longrun");
    c.commodities.forEach((n) => { const o = document.createElement("option"); o.value = n; o.textContent = n; sel.appendChild(o); });
    let range = 0;
    const drawOne = () => {
      const s = c.series[sel.value];
      const priceSets = [lineDataset("Price", s.price, SERIES[0])];
      const qtySets = [{ label: "Arrivals", data: s.arrivals, backgroundColor: SERIES[2], maxBarThickness: 14 }];
      const p = sliceLast(labels, priceSets, range);
      const q = sliceLast(labels, qtySets, range);
      const po = baseOptions("₹ per kg");
      po.plugins.legend.display = false;
      draw("c-longrun-price", { type: "line", data: p, options: po });
      const qo = baseOptions("Tonnes");
      qo.plugins.legend.display = false;
      qo.plugins.tooltip.callbacks.label = (ctx) => ` ${new Intl.NumberFormat("en-IN").format(ctx.parsed.y)} tonnes`;
      draw("c-longrun-qty", { type: "bar", data: q, options: qo });
    };
    sel.addEventListener("change", drawOne);
    rangeButtons("longrun", (n) => { range = n; drawOne(); });
    sel.value = c.commodities.includes("Onion") ? "Onion" : c.commodities[0];
    el("longrun-note").textContent += ` Data runs from ${monthLabel(c.months[0])} to ${monthLabel(c.months[c.months.length - 1])}.`;
    drawOne();
  }


  /* ---------------------------------------------------------------- Official CPI */

  const monthLabel = (m) => new Date(m + "-01T00:00:00").toLocaleDateString("en-IN", { month: "short", year: "numeric" });
  const KIND_NAME = { general: "all items", food: "food and beverages" };

  function toggleButtons(name, onPick) {
    const box = document.querySelector(`.range[data-chart="${name}"]`);
    box.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      box.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
      onPick(b.dataset.k);
    });
  }

  // Index of the last month with a value in any of the arrays.
  function lastIndex(arrays) {
    let i = -1;
    arrays.forEach((a) => a.forEach((v, j) => { if (v != null && j > i) i = j; }));
    return i;
  }

  function drawCpi(c) {
    el("sec-cpi").hidden = false;
    const labels = c.months.map(monthLabel);
    let kind = "general", range = 0;
    const redraw = () => {
      const y = c.all_india_yoy[kind];
      const sets = [
        lineDataset("Rural", y.Rural, SERIES[0]),
        lineDataset("Urban", y.Urban, SERIES[1]),
        lineDataset("Combined", y.Combined, INK50, { borderWidth: 1.5, borderDash: [4, 3] }),
      ];
      const first = Math.min(...sets.map((d) => d.data.findIndex((v) => v != null)).filter((i) => i >= 0));
      const trimmed = { labels: labels.slice(first), datasets: sets.map((d) => Object.assign({}, d, { data: d.data.slice(first) })) };
      const s = sliceLast(trimmed.labels, trimmed.datasets, range);
      const o = baseOptions("% change on a year earlier");
      o.plugins.tooltip.callbacks.label = (ctx) => ` ${ctx.dataset.label}: ${fmtPct(ctx.parsed.y)}`;
      draw("c-cpi", { type: "line", data: s, options: o });
    };
    toggleButtons("cpi-kind", (k) => { kind = k; redraw(); });
    rangeButtons("cpi", (n) => { range = n; redraw(); });
    redraw();
    if (c.link_months && c.link_months.length) {
      el("cpi-link-note").textContent = `MoSPI moved the CPI to a new base year, 2024, from January 2025. For the years ` +
        `before that, the food and state figures come from the older series (base 2012), scaled to the new base using ` +
        `${monthLabel(c.link_months[0])} to ${monthLabel(c.link_months[c.link_months.length - 1])}, when MoSPI published both. ` +
        "The all-India index for all items is MoSPI's own back series on the new base.";
    }

    // Food groups
    const fc = c.food_classes;
    if (fc && fc.rows && fc.rows.length) {
      el("cpi-classes-title").textContent = `Food groups in ${monthLabel(fc.month)}`;
      el("cpi-classes-note").textContent = "Change on the same month a year earlier, as MoSPI reports it. Click a column heading to sort.";
      sortableTable(el("t-cpi-classes"), [
        { key: "name", title: "Group", sort: (r) => r.code, cell: (td, r) => (td.textContent = r.name) },
        { key: "r", title: "Rural", num: true, sort: (r) => r.Rural.yoy, cell: (td, r) => (td.textContent = fmtPct(r.Rural.yoy)), cls: (r) => pctClass(r.Rural.yoy) },
        { key: "u", title: "Urban", num: true, sort: (r) => r.Urban.yoy, cell: (td, r) => (td.textContent = fmtPct(r.Urban.yoy)), cls: (r) => pctClass(r.Urban.yoy) },
        { key: "c", title: "Combined", num: true, sort: (r) => r.Combined.yoy, cell: (td, r) => (td.textContent = fmtPct(r.Combined.yoy)), cls: (r) => pctClass(r.Combined.yoy) },
      ], fc.rows);
    } else {
      ["cpi-classes-title", "cpi-classes-note"].forEach((id) => (el(id).hidden = true));
    }

    if (c.states && c.states.table && c.states.table.length) drawCpiStates(c, () => kind);

    const g = c.all_india_yoy.general, f = c.all_india_yoy.food;
    const i = lastIndex([g.Combined]);
    if (i < 0) return [];
    const when = monthLabel(c.months[i]);
    return [
      tile(`CPI inflation, ${when}`, fmtPct(g.Combined[i]), `Rural ${fmtPct(g.Rural[i])}, urban ${fmtPct(g.Urban[i])}`),
      tile(`CPI food and beverages, ${when}`, fmtPct(f.Combined[i]), `Rural ${fmtPct(f.Rural[i])}, urban ${fmtPct(f.Urban[i])}`),
    ];
  }

  function drawCpiStates(c, getKind) {
    el("sec-cpi-states").hidden = false;
    const labels = c.months.map(monthLabel);
    const sel = el("sel-cpi-state");
    const names = Object.keys(c.states.series).sort();
    names.forEach((n) => { const o = document.createElement("option"); o.value = n; o.textContent = n; sel.appendChild(o); });
    const drawOne = () => {
      const kind = getKind();
      const e = c.states.series[sel.value];
      const y = e[kind + "_yoy"];
      const sets = [lineDataset("Rural", y.Rural, SERIES[0]), lineDataset("Urban", y.Urban, SERIES[1])];
      const first = Math.min(...sets.map((d) => d.data.findIndex((v) => v != null)).filter((i) => i >= 0));
      const o = baseOptions("% change on a year earlier");
      o.plugins.tooltip.callbacks.label = (ctx) => ` ${ctx.dataset.label}: ${fmtPct(ctx.parsed.y)}`;
      draw("c-cpi-state", {
        type: "line",
        data: { labels: labels.slice(first), datasets: sets.map((d) => Object.assign({}, d, { data: d.data.slice(first) })) },
        options: o,
      });
      el("cpi-state-note").textContent = `Year-on-year change in the CPI for ${KIND_NAME[kind]} in ${sel.value}, rural and urban. ` +
        `Use the buttons in the section above to switch between all items and food. The table lists every state for ` +
        `${monthLabel(c.states.month)}. Click a state to see its chart.`;
    };
    sel.addEventListener("change", drawOne);
    document.querySelector('.range[data-chart="cpi-kind"]').addEventListener("click", () => setTimeout(drawOne, 0));
    sel.value = names.includes("Karnataka") ? "Karnataka" : names[0];
    drawOne();
    sortableTable(el("t-cpi-states"), [
      { key: "state", title: "State", sort: (r) => r.state, cell: (td, r) => (td.textContent = r.state) },
      { key: "gr", title: "All items, rural", num: true, sort: (r) => r.general.Rural, cell: (td, r) => (td.textContent = fmtPct(r.general.Rural)), cls: (r) => pctClass(r.general.Rural) },
      { key: "gu", title: "All items, urban", num: true, sort: (r) => r.general.Urban, cell: (td, r) => (td.textContent = fmtPct(r.general.Urban)), cls: (r) => pctClass(r.general.Urban) },
      { key: "fr", title: "Food, rural", num: true, sort: (r) => r.food.Rural, cell: (td, r) => (td.textContent = fmtPct(r.food.Rural)), cls: (r) => pctClass(r.food.Rural) },
      { key: "fu", title: "Food, urban", num: true, sort: (r) => r.food.Urban, cell: (td, r) => (td.textContent = fmtPct(r.food.Urban)), cls: (r) => pctClass(r.food.Urban) },
    ], c.states.table, (r) => { sel.value = r.state; drawOne(); el("sec-cpi-states").scrollIntoView({ behavior: "smooth" }); });
  }

  /* ---------------------------------------------------------------- Basket */

  // Weighted index of the items in a basket. Each period is linked to the last period the basket
  // was priced, using the items priced in both. A period is left blank if the items priced in it
  // carry less than 60% of the basket's weight.
  function basketIndex(series, weights, n) {
    const names = Object.keys(weights).filter((k) => weights[k] > 0 && series[k]);
    const total = names.reduce((a, k) => a + weights[k], 0);
    const out = new Array(n).fill(null);
    if (!total) return out;
    let level = 100, ref = -1;
    for (let t = 0; t < n; t++) {
      if (ref < 0) {
        const have = names.filter((k) => series[k][t] != null).reduce((a, k) => a + weights[k], 0);
        if (have / total >= 0.6) { out[t] = level; ref = t; }
        continue;
      }
      let wsum = 0, lsum = 0;
      names.forEach((k) => {
        const a = series[k][ref], b = series[k][t];
        if (a != null && b != null && a > 0 && b > 0) { wsum += weights[k]; lsum += weights[k] * Math.log(b / a); }
      });
      if (wsum / total >= 0.6) { level *= Math.exp(lsum / wsum); out[t] = level; ref = t; }
    }
    return out;
  }

  function setupBasket(cpi, d, m, w) {
    const sources = [];
    if (cpi && cpi.items && cpi.items.names.length) {
      sources.push({
        key: "cpi", source: "National Statistics Office, MoSPI.", title: "Official CPI, all-India food items (monthly)", sectored: true,
        labels: cpi.items.months.map(monthLabel), names: cpi.items.names,
        series: (sector) => cpi.items.series[sector], official: cpi.items.weights,
        unit: `Index, ${monthLabel(cpi.items.months[0])} = 100`,
      });
    }
    if (d && d.commodities && d.commodities.length) {
      const series = {};
      d.commodities.forEach((c) => (series[c.name] = c.retail));
      sources.push({
        key: "doca", source: "Price Monitoring Division, Department of Consumer Affairs. Weights: MoSPI.", title: "Retail prices (daily)", labels: d.dates.map(dateLabel), names: d.commodities.map((c) => c.name),
        series: () => series, official: w && w.doca, unit: "Index, first day = 100",
      });
    }
    if (m && m.weekly && m.weekly.weeks.length >= 2) {
      sources.push({
        key: "mandi", source: "AGMARKNET, through data.gov.in. Weights: MoSPI.", title: "Mandi prices (weekly)", labels: m.weekly.weeks.map((x) => "Week of " + dateLabel(x)), names: m.tracked,
        series: () => m.weekly.commodities, official: w && w.mandi, unit: "Index, first week = 100",
      });
    }
    if (!sources.length) return;
    el("sec-basket").hidden = false;
    const selSrc = el("sel-basket-src"), selSec = el("sel-basket-sector");
    sources.forEach((s, i) => { const o = document.createElement("option"); o.value = i; o.textContent = s.title; selSrc.appendChild(o); });
    const weights = {};   // source key -> name -> weight, kept while the page is open
    let src = sources[0];

    function official(sector) {
      const out = {};
      if (!src.official) return null;
      src.names.forEach((n) => { const v = src.official[n]; out[n] = v ? Number(v[sector]) || 0 : 0; });
      return out;
    }
    function equal() { const out = {}; src.names.forEach((n) => (out[n] = 1)); return out; }

    function renderItems() {
      const box = el("basket-items");
      box.innerHTML = "";
      src.names.forEach((n) => {
        const row = document.createElement("label");
        row.className = "row" + (weights[src.key][n] > 0 ? "" : " off");
        const span = document.createElement("span"); span.textContent = n;
        const inp = document.createElement("input");
        inp.type = "number"; inp.min = "0"; inp.step = "any"; inp.value = +(weights[src.key][n] || 0).toFixed(4);
        inp.setAttribute("aria-label", "Weight for " + n);
        inp.addEventListener("input", () => {
          weights[src.key][n] = Math.max(0, Number(inp.value) || 0);
          row.classList.toggle("off", !(weights[src.key][n] > 0));
          renderChart();
        });
        row.append(span, inp);
        box.appendChild(row);
      });
    }

    function renderChart() {
      const sector = selSec.value;
      const series = src.series(sector);
      const idx = basketIndex(series, weights[src.key], src.labels.length);
      const o = baseOptions(src.unit);
      o.plugins.legend.display = false;
      draw("c-basket", { type: "line", data: { labels: src.labels, datasets: [lineDataset("Your basket", idx, SERIES[0])] }, options: o });
      const first = idx.findIndex((v) => v != null);
      const last = lastIndex([idx]);
      const count = Object.values(weights[src.key]).filter((v) => v > 0).length;
      el("basket-result").textContent = first >= 0 && last > first
        ? `With ${count} ${count === 1 ? "item" : "items"} in the basket, its cost changed by ${fmtPct((idx[last] / idx[first] - 1) * 100)} from ${src.labels[first]} to ${src.labels[last]}.`
        : "Add weights to at least one item with prices in more than one period to see the basket's index.";
    }

    function presets() {
      const box = el("basket-presets");
      box.innerHTML = "";
      const add = (text, fn) => { const b = document.createElement("button"); b.type = "button"; b.textContent = text; b.addEventListener("click", fn); box.appendChild(b); };
      if (src.official) add("Official CPI weights", () => { weights[src.key] = official(selSec.value); renderItems(); renderChart(); });
      add("Equal weights", () => { weights[src.key] = equal(); renderItems(); renderChart(); });
      add("Clear all", () => { weights[src.key] = {}; renderItems(); renderChart(); });
      el("basket-sector-label").hidden = !(src.sectored || src.official);
    }

    function pick(i) {
      src = sources[i];
      if (!weights[src.key]) weights[src.key] = official(selSec.value) || equal();
      presets();
      renderItems();
      renderChart();
      el("basket-source").textContent = "Source: " + src.source;
      el("basket-note").textContent = "Give each item a weight to match what your household buys, and the chart shows how " +
        "the cost of that basket has moved. A weight of zero leaves the item out. The weights are kept only while this page is open." +
        (src.official
          ? " The official CPI weights are MoSPI's item weights for the base 2024 series, for the sector picked."
          : " Every item starts with the same weight." +
            (w && w.has_weights === false ? " The official CPI weights will be offered here once they are added to the site." : ""));
    }

    selSrc.addEventListener("change", () => pick(Number(selSrc.value)));
    selSec.addEventListener("change", () => { if (src.official) weights[src.key] = official(selSec.value); renderItems(); renderChart(); });
    pick(0);
  }

  /* ---------------------------------------------------------------- Long-run link */

  function drawLinked(c) {
    const lk = c && c.linked;
    if (!lk) return;
    el("linked-box").hidden = false;
    if (!lk.link_month) {
      el("c-linked").parentElement.hidden = true;
      el("linked-note").textContent = `Our own mandi data starts in ${monthLabel(lk.live_first)}, and the CEDA data ` +
        `currently runs to ${monthLabel(lk.ceda_last)}. Once CEDA's data reaches the months we have collected, the two ` +
        "will be joined here into a single monthly index that runs from the start of the CEDA data to the latest week.";
      return;
    }
    el("linked-note").textContent = `A monthly mandi index for ${lk.commodities.length} commodities, joined from the CEDA ` +
      `data and our own collection. Up to ${monthLabel(lk.link_month)} it follows the CEDA monthly averages, and after that ` +
      "the medians we collect each day, scaled so the two meet in that month.";
    const o = baseOptions(`Index, ${monthLabel(lk.months[0])} = 100`);
    o.plugins.legend.display = false;
    const at = lk.months.indexOf(lk.link_month);
    draw("c-linked", {
      type: "line",
      data: { labels: lk.months.map(monthLabel), datasets: [lineDataset("Mandi index", lk.index, SERIES[0], {
        segment: { borderColor: (ctx) => (ctx.p0DataIndex >= at ? SERIES[2] : SERIES[0]) } })] },
      options: o,
    });
  }

  function lastVal(a) { for (let i = a.length - 1; i >= 0; i--) if (a[i] != null) return a[i]; return null; }

  /* ---------------------------------------------------------------- Meta */

  function drawMeta(meta, d, m, cpi) {
    el("demo-banner").hidden = !meta.demo;
    const rows = [];
    if (d && d.latest_date) rows.push(["Retail and wholesale", dateLabel(d.latest_date)]);
    if (m && m.latest_date) rows.push(["Mandi prices", dateLabel(m.latest_date)]);
    if (cpi && cpi.latest_month) rows.push(["Official CPI", monthLabel(cpi.latest_month)]);
    let since = "";
    if (m && m.first_date) {
      const days = m.daily.dates.length;
      since = days < 30
        ? `Mandi prices have been collected since ${dateLabel(m.first_date)}, so the charts have ${days} ${days === 1 ? "day" : "days"} of data for now and will fill in as each day is added.`
        : "";
    }
    if (rows.length) {
      rows.push(["Page rebuilt", meta.generated_at]);
      el("updated").innerHTML = `<dl class="defs">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>` +
        (since ? `<p class="since">${since}</p>` : "");
    } else {
      el("updated").textContent = "No data has been collected yet.";
    }
    const labels = {
      "retail_index.csv": "Retail and wholesale indices, daily",
      "doca_daily_prices.csv": "Retail and wholesale prices by item, daily",
      "mandi_weekly_index.csv": "Mandi index by commodity, weekly",
      "mandi_daily_medians.csv": "Mandi median prices by commodity, daily",
      "mandi_monthly_long_run.csv": "Mandi prices and arrivals by commodity, monthly, long run",
      "mandi_long_run_linked_index.csv": "Mandi index joined with the long-run data, monthly",
      "cpi_rural_urban.csv": "Official CPI, rural, urban and combined, all-India and states, monthly",
    };
    const files = (meta.downloads || []).filter((f) => labels[f]);
    el("downloads").innerHTML = files.length
      ? files.map((f) => `<li><a href="data/downloads/${f}" download>${labels[f]}<span class="meta">CSV ↓</span></a></li>`).join("")
      : "<li>Download files will appear here once data has been collected.</li>";
    el("notices").innerHTML = (meta.notices || []).map((n) => `<div class="notice"><strong>${n.date}.</strong> ${n.text}</div>`).join("");
  }

  async function getJSON(name) {
    const r = await fetch(`data/${name}?v=${Date.now()}`, { cache: "no-store" });
    if (!r.ok) throw new Error(name + " " + r.status);
    return r.json();
  }

  // Charts are drawn on canvas, which does not wait for web fonts, so load them first (for up to 2 seconds).
  const fonts = Promise.race([
    Promise.all([document.fonts.load('12px "Inter"'), document.fonts.load('11px "Roboto Mono"')]).catch(() => {}),
    new Promise((done) => setTimeout(done, 2000)),
  ]);

  // Leave out navigation links to sections that have no data yet.
  function tidyLinks() {
    document.querySelectorAll('.nav-links a[href^="#"], .foot a[href^="#"]').forEach((a) => {
      const target = el(a.getAttribute("href").slice(1));
      (a.closest("li") || a).hidden = !target || target.hidden;
    });
  }

  const optional = (name) => getJSON(name).catch(() => ({}));
  Promise.all([getJSON("meta.json"), getJSON("doca.json"), getJSON("mandi.json"), optional("ceda.json"),
               optional("cpi.json"), optional("weights.json"), fonts])
    .then(([meta, d, m, c, cpi, w]) => {
      const hasD = d && d.dates && d.dates.length;
      const hasM = m && m.daily && m.daily.dates.length;
      drawMeta(meta, hasD ? d : null, hasM ? m : null, cpi && cpi.months && cpi.months.length ? cpi : null);
      let tiles = [];
      if (hasD) tiles = tiles.concat(drawDoca(d));
      else ["sec-retail", "sec-yoy", "sec-rw", "sec-table"].forEach((s) => (el(s).hidden = true));
      if (hasM) tiles = tiles.concat(drawMandi(m));
      else ["sec-mandi", "sec-top", "sec-spread", "sec-states", "sec-mtable"].forEach((s) => (el(s).hidden = true));
      drawLongRun(c);
      drawLinked(c);
      const hasCpi = cpi && cpi.months && cpi.months.length;
      if (hasCpi) tiles = tiles.concat(drawCpi(cpi));
      setupBasket(hasCpi ? cpi : null, hasD ? d : null, hasM ? m : null, w);
      el("tiles").innerHTML = tiles.join("");
      tidyLinks();
    })
    .catch((err) => {
      el("updated").textContent = "The data files could not be loaded. If you have just set up the server, run the first collection and try again.";
      console.error(err);
    });
})();
