"use strict";
const published = window.strategyDashboard ?? {};
const additions = window.strategyDashboardHistoryAdditions;
if (additions) {
  const existing = new Set((published.strategies ?? []).map(entry => entry.version));
  const newEntries = additions.strategies.filter(entry => !existing.has(entry.version));
  if (newEntries.length) {
    published.admissionPolicy = additions.admissionPolicy;
    published.tagVocabulary ??= additions.tagVocabulary;
    published.strategies = [...(published.strategies ?? []), ...newEntries];
    for (const key of ["profiles", "research", "accounts"]) {
      published[key] ??= {};
      for (const entry of newEntries) published[key][entry.version] = additions[key][entry.version];
    }
    const versions = new Set(newEntries.map(entry => entry.version));
    published.batches ??= [];
    for (const batch of additions.batches) {
      const rows = batch.rows.filter(row => versions.has(row.version));
      if (!rows.length) continue;
      const existingBatch = published.batches.find(item => item.report === batch.report);
      if (existingBatch) existingBatch.rows.push(...rows);
      else published.batches.push({...batch, rows});
    }
  }
}
const registeredStrategies = published.strategies ?? [];
const hasTrackingStatus = entry =>
  !!entry.lifecycle && (entry.admission?.status === "active" || entry.observation_only === true);
const trackedStrategies = registeredStrategies.filter(entry => hasTrackingStatus(entry) && !entry.lifecycle.archived);
const requestedVersion = new URL(location.href).searchParams.get("strategy");
const knownStrategy = registeredStrategies.find(entry => entry.version === requestedVersion) ??
  registeredStrategies.find(entry => entry.admission?.status === "active") ?? registeredStrategies[0] ?? {version:"", name:"策略开发驾驶台", stage:"待登记"};
const data = published.profiles?.[knownStrategy.version] ?? {};
const forward = published.forwards?.[knownStrategy.version];
const percent = (number, digits = 2) => (100 * number).toFixed(digits) + "%";
const statusLabels = {ARCHIVED:"已归档",AWAITING_DATA:"等待可用行情", DATA_BLOCKED:"数据待补", UPDATED:"已核验"};
const statusText = status => statusLabels[status] ?? "待发布";
const strategySelect = document.getElementById("strategy-select");
for (const entry of registeredStrategies) strategySelect.add(new Option(entry.name + " · " + entry.version, entry.version));
strategySelect.value = knownStrategy.version;
function openStrategy(version, view) {
  const url = new URL(location.href);
  url.searchParams.set("strategy", version);
  if (view) url.hash = view;
  if (location.protocol !== "file:") sessionStorage.setItem("strategy-switch", url.search);
  location.assign(url);
}
strategySelect.addEventListener("change", () => openStrategy(strategySelect.value));

const labels = {catalog:"策略总表", forward:"前向追踪", review:"策略研究", panorama:"全库比较"};
const researchAnchors = {overview:"historical-performance", cohorts:"research-comparisons", experiments:"experiments", journal:"journal"};
function showView() {
  const hash = location.hash.slice(1);
  const section = Object.hasOwn(researchAnchors, hash) ? document.getElementById(researchAnchors[hash]) : null;
  const view = section ? "review" : Object.hasOwn(labels, hash) ? hash :
    requestedVersion ? (forward ? "forward" : "review") : "catalog";
  const globalView = view === "panorama" || view === "catalog";
  document.querySelector(".strategy-context").hidden = globalView;
  document.querySelector(".rail-foot").hidden = globalView;
  document.querySelector("main > footer").hidden = globalView;
  for (const name of Object.keys(labels)) {
    document.getElementById(name).hidden = name !== view;
  }
  for (const button of document.querySelectorAll(".nav button")) {
    if (button.dataset.view === view) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  }
  document.getElementById("crumb-label").textContent = labels[view];
  tooltip.hidden = true;
  if (view === "review") {
    if (section instanceof HTMLDetailsElement && !section.hidden) section.open = true;
    if (hash === "cohorts" && section?.firstElementChild instanceof HTMLDetailsElement) {
      section.firstElementChild.open = true;
    }
    draw();
  }
  if (view === "forward") drawForwardCharts();
  if (section && !section.hidden) section.scrollIntoView();
  else window.scrollTo(0, 0);
}
for (const button of document.querySelectorAll("[data-view]")) {
  button.addEventListener("click", () => {
    if (location.hash === "#" + button.dataset.view) showView();
    else location.hash = button.dataset.view;
  });
}

const canvas = document.getElementById("performance");
const tooltip = document.getElementById("tooltip");
const ctx = canvas.getContext("2d");
const colors = ["#285ddd", "#b57941"];
const dates = data.chart?.dates ?? [];
let chartMode = "nav";
let range = "all";
let hover = null;
let plot;

function updatePressed(selector, key, value) {
  for (const button of document.querySelectorAll(selector)) {
    button.setAttribute("aria-pressed", String(button.dataset[key] === value));
  }
}
function draw() {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height || dates.length < 2) return;
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  const left = 48;
  const right = width - 14;
  const top = 12;
  const bottom = height - 27;
  const end = dates.length - 1;
  const start = range === "all" ? 0 : Math.min(end - 1, Math.max(0, dates.findIndex(date => date >= range + "-01-01")));
  const lines = data.chart[chartMode];
  const shown = lines.map(line => line.slice(start));
  const minValue = Math.min(...shown.flat());
  const maxValue = Math.max(...shown.flat());
  const step = chartMode === "nav" ? 1 : .05;
  const min = Math.floor(minValue / step) * step;
  const max = Math.max(min + step, Math.ceil(maxValue / step) * step);
  const x = index => left + (index - start) * (right - left) / (end - start);
  const y = value => bottom - (value - min) * (bottom - top) / (max - min);
  plot = {left, right, top, bottom, start, end, x};

  ctx.font = "11px Consolas, monospace";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  for (let tick = min; tick <= max + 1e-9; tick += step) {
    const row = y(tick);
    ctx.strokeStyle = "#e4ebe7";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(left, row);
    ctx.lineTo(right, row);
    ctx.stroke();
    ctx.fillStyle = "#596a6c";
    const label = Math.abs(tick) < 1e-9 ? 0 : tick;
    ctx.fillText(chartMode === "nav" ? label.toFixed(0) : percent(label, 0), left - 8, row);
  }
  ctx.textAlign = "center";
  const firstYear = Number(dates[start].slice(0, 4));
  const lastYear = Number(dates[end].slice(0, 4));
  const yearStride = (right - left) / (lastYear - firstYear + 1) < 42 ? 2 : 1;
  for (let year = firstYear; year <= lastYear; year += yearStride) {
    const at = dates.findIndex(date => date.startsWith(String(year)));
    ctx.fillStyle = "#596a6c";
    ctx.fillText(String(year), x(at), bottom + 15);
  }
  function trace(series) {
    ctx.moveTo(x(start), y(series[start]));
    for (let i = start + 1; i <= end; i += 1) ctx.lineTo(x(i), y(series[i]));
  }
  const gradient = ctx.createLinearGradient(0, top, 0, bottom);
  gradient.addColorStop(0, "#739bf54c");
  gradient.addColorStop(1, "#739bf508");
  ctx.beginPath();
  trace(lines[0]);
  ctx.lineTo(x(end), bottom);
  ctx.lineTo(x(start), bottom);
  ctx.closePath();
  ctx.fillStyle = gradient;
  ctx.fill();
  for (const lineIndex of lines.length > 1 ? [1, 0] : [0]) {
    ctx.beginPath();
    ctx.strokeStyle = colors[lineIndex];
    ctx.lineWidth = lineIndex === 0 ? 2.15 : 1.65;
    ctx.lineJoin = "round";
    ctx.setLineDash(lineIndex === 1 ? [4, 4] : []);
    trace(lines[lineIndex]);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  if (hover !== null && hover >= start && hover <= end) {
    const xpos = x(hover);
    ctx.strokeStyle = "#879691";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(xpos, top);
    ctx.lineTo(xpos, bottom);
    ctx.stroke();
    lines.forEach((line, i) => {
      ctx.beginPath();
      ctx.fillStyle = colors[i];
      ctx.arc(xpos, y(line[hover]), 3.5, 0, 2 * Math.PI);
      ctx.fill();
    });
    const format = value => chartMode === "nav" ? value.toFixed(3) : percent(value);
    tooltip.replaceChildren();
    const labels = [knownStrategy.name, data.chart_compare ?? "对照"];
    for (const [tag, content] of [["small", dates[hover]], ...lines.map((line,i)=>["div",labels[i] + " " + format(line[hover])])]) {
      const element = document.createElement(tag);
      element.textContent = content;
      tooltip.append(element);
    }
    tooltip.hidden = false;
    tooltip.style.left = Math.max(0, Math.min(xpos + 10, width - tooltip.offsetWidth - 2)) + "px";
    tooltip.style.top = "17px";
  }
}
for (const button of document.querySelectorAll("[data-chart]")) {
  button.addEventListener("click", () => {
    chartMode = button.dataset.chart;
    updatePressed("[data-chart]", "chart", chartMode);
    document.getElementById("chart-note").textContent = chartMode === "nav" ? "初始净值 1.00 · 按日收盘估值" : "相对截至当日的历史净值峰值";
    canvas.setAttribute("aria-label", "历史" + button.textContent + "曲线，可用方向键查看交易日");
    draw();
  });
}
document.getElementById("history-ranges").addEventListener("click", event => {
  const button = event.target.closest("[data-range]");
  if (!button) return;
  range = button.dataset.range;
  updatePressed("[data-range]", "range", range);
  hover = null;
  tooltip.hidden = true;
  draw();
});
canvas.addEventListener("pointermove", event => {
  if (!plot) return;
  const position = event.clientX - canvas.getBoundingClientRect().left;
  const fraction = Math.min(1, Math.max(0, (position - plot.left) / (plot.right - plot.left)));
  const next = plot.start + Math.round(fraction * (plot.end - plot.start));
  if (hover === next) return;
  hover = next;
  draw();
});
function clearHover() {
  hover = null;
  tooltip.hidden = true;
  draw();
}
canvas.addEventListener("pointerleave", clearHover);
canvas.addEventListener("blur", clearHover);
canvas.addEventListener("keydown", event => {
  if (!["ArrowLeft","ArrowRight","Home","End"].includes(event.key) || !plot) return;
  event.preventDefault();
  if (event.key === "Home") hover = plot.start;
  else if (event.key === "End") hover = plot.end;
  else hover = Math.max(plot.start, Math.min(plot.end, (hover ?? plot.start) + (event.key === "ArrowLeft" ? -1 : 1)));
  draw();
});
const forwardCanvas = document.getElementById("forward-chart");
function drawForwardChart(forwardCanvas, points, selectedDate) {
  const width = forwardCanvas.clientWidth;
  const height = forwardCanvas.clientHeight;
  if (!width || !height) return;
  const ratio = devicePixelRatio || 1;
  forwardCanvas.width = Math.round(width * ratio);
  forwardCanvas.height = Math.round(height * ratio);
  const context = forwardCanvas.getContext("2d");
  context.scale(ratio, ratio);
  context.font = "11px Consolas, monospace";
  context.fillStyle = "#56676d";
  if (!points.length) {
    context.fillText("等待账本发布", 18, 35);
    return;
  }
  const values = points.flatMap(point => [point.nav, point.benchmark].filter(Number.isFinite));
  const margin = 53, right = width - 15, bottom = height * .66, top = 14;
  const ddTop = bottom + 15, ddBottom = height - 27;
  const pad = Math.max((Math.max(...values) - Math.min(...values)) * .08, .012);
  const low = Math.min(...values) - pad, high = Math.max(...values) + pad;
  const x = index => margin + (right - margin) * index / Math.max(points.length - 1, 1);
  const y = value => bottom - (value - low) * (bottom - top) / (high - low);
  const worst = Math.min(-.01, ...points.map(p=>p.drawdown).filter(Number.isFinite));
  const ddY = v => ddTop + (ddBottom - ddTop) * v / worst;
  for (let i = 0; i <= 4; i += 1) {
    const value = low + (high - low) * i / 4;
    context.strokeStyle = "#e4ebe7";
    context.beginPath();
    context.moveTo(margin, y(value));
    context.lineTo(right, y(value));
    context.stroke();
    context.fillText(value.toFixed(3), 4, y(value) + 4);
  }
  function lineFor(key, color, dash, ordinate) {
    context.strokeStyle = color;
    context.setLineDash(dash);
    context.lineWidth = 2;
    context.beginPath();
    let connected = false;
    points.forEach((point, i) => {
      const value = point[key];
      if (Number.isFinite(value)) {
        if (connected) context.lineTo(x(i), ordinate(value));
        else context.moveTo(x(i), ordinate(value));
        connected = true;
      } else connected = false;
    });
    context.stroke();
  }
  lineFor("benchmark", "#758b98", [4, 3], y);
  lineFor("nav", "#13766a", [], y);
  lineFor("drawdown", "#ad654b", [], ddY);
  context.fillText("0%", 5, ddTop + 4);
  context.fillText(percent(worst), 5, ddBottom + 4);
  const selected = points.findIndex(point => point.date === selectedDate);
  if (selected >= 0) {
    const position = x(selected);
    context.strokeStyle = "#6a7891";
    context.setLineDash([4, 4]);
    context.beginPath();
    context.moveTo(position, top);
    context.lineTo(position, ddBottom);
    context.stroke();
    context.fillStyle = "#13766a";
    context.beginPath();
    context.arc(position, y(points[selected].nav), 4, 0, 2 * Math.PI);
    context.fill();
  }
  context.setLineDash([]);
  context.fillStyle = "#56676d";
  context.fillText(points[0].date, margin, height - 6);
  if (points.length > 1) {
    context.textAlign = "right";
    context.fillText(points.at(-1).date, right, height - 6);
  }
}
const forwardPoints = (forward?.series ?? []).map(point => {
  const prices = published.benchmark ?? {};
  const base = prices[forward.series[0].date];
  const close = prices[point.date];
  return {...point, benchmark: base && close ? close / base : null};
});
let trackingDate = forwardPoints.at(-1)?.date;
let forwardRange = "all";
function visibleForwardPoints() {
  return forwardRange === "all" ? forwardPoints : forwardPoints.slice(-Number(forwardRange)-1);
}
function drawForwardCharts() {
  drawForwardChart(forwardCanvas, visibleForwardPoints(), trackingDate);
}
const forwardResize = new ResizeObserver(drawForwardCharts);
forwardResize.observe(forwardCanvas);
window.addEventListener("hashchange", showView);
new ResizeObserver(draw).observe(canvas);
showView();