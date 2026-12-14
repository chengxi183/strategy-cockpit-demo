"use strict";

const byId = id => document.getElementById(id);
const node = (tag, content, className) => {
  const element = document.createElement(tag);
  if (content != null) element.textContent = content;
  if (className) element.className = className;
  return element;
};
const historicalAdmission = published.admissionPolicy ?? {min_cagr: .18, max_mdd: .25};
const admissionYield = Math.round(historicalAdmission.min_cagr * 100) + "%";
const admissionDrawdown = Math.round(historicalAdmission.max_mdd * 100) + "%";
const accountPercent = value => value == null ? "—" : percent(value);
const drawdownPercent = value => accountPercent(value == null ? null : Math.abs(value));
const difference = value => {
  if (value == null) return "—";
  const rounded = Number((value * 100).toFixed(2));
  return (rounded > 0 ? "+" : "") + (rounded || 0).toFixed(2) + " 个百分点";
};
const dateTime = value => value ? new Intl.DateTimeFormat("zh-CN", {
  dateStyle: "short", timeStyle: "short", timeZone: "Asia/Shanghai"
}).format(new Date(value)) : "—";
const currency = value => value == null ? "—" : "¥" + value.toLocaleString("zh-CN", {maximumFractionDigits: 0});
const version = knownStrategy.version;
const research = published.research?.[version];
const selectionAudit = published.selectionAudit?.[version];
const sample = knownStrategy.historical_sample ?? research?.historical_sample;
const periodLabel = sample?.length === 2 ? sample.join(" 至 ") : "";
const setText = (id, value) => { byId(id).textContent = value ?? "—"; };

function addRow(container, values) {
  const row = container.insertRow();
  for (const value of values) {
    const cell = row.insertCell();
    if (value instanceof Node) cell.append(value);
    else cell.textContent = value;
  }
}

function recordList(container, entries) {
  for (const [index, entry] of entries.entries()) {
    const [label, value] = Array.isArray(entry) ? entry : ["规则 " + (index + 1), entry];
    const line = node("div");
    line.append(node("dt", label), node("dd", value ?? "—"));
    container.append(line);
  }
}

// Use original values before rounding, filtering or pagination. Keep missing values last.
const compareNames = new Intl.Collator("zh-CN", {numeric:true});
function tableOrder(bodyId, columns, ascendingFirst, onChange, initial = -1) {
  let column = initial, asc = false;
  const header = byId(bodyId).closest("table").tHead.rows[0];
  const paint = () => Array.from(header.cells).forEach((th,i) => {
    th.setAttribute("aria-sort", i !== column ? "none" : asc ? "ascending" : "descending");
  });
  const bind = () => {
    Array.from(header.cells).forEach((th,i) => {
      const button = node("button", th.textContent, "order-column");
      button.type = "button";
      button.title = "按" + th.textContent + "排序，再次点击切换方向";
      button.onclick = () => {
        asc = column === i ? !asc : ascendingFirst.includes(i);
        column = i;
        paint();
        onChange(i,asc);
      };
      th.replaceChildren(button);
    });
    paint();
  };
  bind();
  return {
    bind,
    set(i,ascending) { column=i; asc=ascending; paint(); },
    compare(a,b) {
      if (column < 0) return 0;
      const key = columns[column];
      if (typeof key === "object") return asc ? key.compare(a,b) : key.compare(b,a);
      const value = row => typeof key === "function" ? key(row) : row[key];
      const x=value(a), y=value(b);
      const missing = n => n == null || n === "" || (typeof n === "number" && !Number.isFinite(n));
      if (missing(x) || missing(y)) return Number(missing(x))-Number(missing(y));
      const order = typeof x === "number" && typeof y === "number" ? x-y : compareNames.compare(x,y);
      return asc ? order : -order;
    }
  };
}

const steps = ["假设与目标", "数据与股票池", "主因子", "辅助因子与模型", "市场适用条件",
  "组合构建", "风险与历史评审", "冻结与前向"];
function renderResearchComparisons() {
  const area = byId("research-comparisons");
  for (const group of published.comparisons ?? []) {
    const means = group.history_means ?? {};
    const members = group.members.filter(member => Number.isFinite(means[member.id]));
    if (members.length < 2 || !members.some(member => member.version === version)) continue;
    const baseline = members.find(member => member.role === "基线") ?? members[0];
    const panel = node("details", null, "card section-gap");
    const source = node("a", "逐日底稿 ↗");
    source.href = group.history;
    panel.append(node("summary", "历史选股对照"), node("p", group.name, "section-gap"),
      node("p", group.controls, "table-note"),
      node("p", group.history_start + " 至 " + group.history_end + " · " + group.history_days +
        " 个同日、同到期窗口 · 信号日等权", "table-note"),
      trackingTable(["选股方法","平均每信号净收益","相对基线"], members.map(member =>
        [member.name, accountPercent(means[member.id]), difference(means[member.id] - means[baseline.id])])),
      source);
    area.append(panel);
  }
  area.hidden = !area.childElementCount;
}
function executionTiming(entry) {
  const rules = published.research?.[entry.version]?.rules ?? {};
  if (rules["市场适用条件"]?.["入场环境"]) {
    return {entry: rules["市场适用条件"]["入场环境"], exit: "最长 20 日 · 止损与风控退出"};
  }
  if (rules.family === "periodic") {
    const months = rules.excluded_months?.join("/");
    return {entry: [months && "避开 " + months + " 月", "每 " + rules.clock_sessions + " 个交易日调仓"].filter(Boolean).join(" · "),
      exit: rules.early_calendar_exit ? "调仓或进入排除月份" : "下次固定调仓时退出"};
  }
  if (rules.index && rules.sell_terms) {
    const {even_slot_close: even, odd_slot_queue_close: odd} = rules.sell_terms;
    return {entry: rules.gate === "index" || rules.selection_policy === "index" || rules.breadth_enabled === false || !rules.breadth
      ? "指数急跌" : "指数急跌或市场普跌", exit: (even === odd ? even : even + "/" + odd) + " 日退出"};
  }
  return {entry: "", exit: ""};
}

function familyVersion(entry, view) {
  const link = node("a", entry.name, "strategy-cell");
  const url = new URL(location.href);
  url.searchParams.set("strategy", entry.version);
  url.searchParams.delete("study");
  url.hash = view;
  link.href = url.href;
  return link;
}


const stageName = step => Number.isInteger(step) && steps[step - 1] ? step + " / 8 · " + steps[step - 1] : "";
setText("context-mechanism", knownStrategy.mechanism ?? "");
setText("context-stage", knownStrategy.stage);
byId("demo-label").hidden = !knownStrategy.demo;
setText("context-step", stageName(knownStrategy.sop_step));
const admission = knownStrategy.admission;
const mainCagr = admission?.limits?.["5"]?.cagr;
setText("target-cagr", admission ? knownStrategy.stage + " · " + admission.reason :
  (data.targets?.cagr == null ? "" : "原研究目标 ≥ " + percent(data.targets.cagr, 0)));
setText("target-mdd", data.targets?.mdd == null ? "" : "研究参考线 " + percent(data.targets.mdd, 0));
setText("historical-rounds", data.rounds == null ? "" : data.rounds + " 轮相对独立机会");
setText("historical-series-name", knownStrategy.name);
setText("historical-compare-name", data.chart_compare);
byId("historical-compare-name").parentElement.hidden = !data.chart?.nav?.[1];
const chartYears = [...new Set((data.chart?.dates ?? []).map(date => date.slice(0, 4)))];
if (chartYears.length > 2) {
  for (const year of chartYears.slice(1).filter((_, index) => index === Math.floor(chartYears.length / 3) - 1 ||
      index === Math.floor(2 * chartYears.length / 3) - 1)) {
    const button = node("button", year === chartYears.at(-1) ? year : year + "–" + chartYears.at(-1));
    button.type = "button";
    button.dataset.range = year;
    button.setAttribute("aria-pressed", "false");
    byId("history-ranges").append(button);
  }
}
byId("historical-chart-card").hidden = !data.chart;
byId("pressure-card").hidden = !data.pressure?.length;
byId("history-cards").hidden = !data.chart && !data.pressure?.length;
byId("phases-card").hidden = !data.phases?.length;
for (const phase of data.phases ?? []) {
  const row = node("div", null, "fact");
  row.append(node("span", phase.name), node("strong", percent(phase.cagr)));
  byId("phases").append(row);
}
const referenceCagr = data.baseline?.cagr ?? knownStrategy.historical_cagr;
for (const test of data.pressure ?? []) {
  const row = node("div", null, "pressure-row");
  const label = node("div", null, "pressure-label");
  label.append(node("span", test.name), node("b", accountPercent(test.cagr)));
  const bar = node("div", null, "bar");
  const fill = node("i");
  fill.style.width = Math.min(100, Math.max(0, referenceCagr > 0 ? 100 * test.cagr / referenceCagr : 0)) + "%";
  bar.append(fill);
  row.append(label, bar);
  byId("pressure").append(row);
}
const retention = referenceCagr > 0 && data.pressure?.at(-1)?.cagr != null ?
  percent(data.pressure.at(-1).cagr / referenceCagr, 1) : "—";
byId("pressure").nextElementSibling.hidden = !data.pressure?.at(-1)?.name.startsWith("去");
for (const note of data.historical_notes ?? []) byId("overview-notes").append(node("p", note, "fact"));
const sources = {...data.sources, report: knownStrategy.research_file, freeze: knownStrategy.manifest,
  account: knownStrategy.experiment_sources?.[0]?.path, forward: knownStrategy.forward_summary,
  sourceAudit: knownStrategy.source_audit, sop: "资料/策略开发SOP.md"};
for (const link of document.querySelectorAll("[data-source]")) {
  const source = sources[link.dataset.source];
  link.hidden = !source;
  if (source) link.href = source;
}
byId("overview-cagr-label").textContent = mainCagr == null ? "扣费年化（原研究口径）" : "扣费 CAGR（自然年）";
const displayValues = {version, cagr: accountPercent(mainCagr ?? knownStrategy.historical_cagr),
  mdd: drawdownPercent(knownStrategy.historical_mdd), signals: data.signals ?? "—",
  nav: forward?.nav?.toFixed(4) ?? "—", calendar: published.marketDates?.at(-1) ?? forward?.calendar_last ?? "—", retention};
for (const element of document.querySelectorAll("[data-value]")) element.textContent = displayValues[element.dataset.value] ?? "—";

setText("review-context", [knownStrategy.name, periodLabel && "历史样本 " + periodLabel,
  research?.registered_on && "登记 " + research.registered_on, knownStrategy.development_type].filter(Boolean).join(" · "));
byId("review-forward").hidden = !forward;
byId("historical-performance").hidden = !data.chart && !data.pressure?.length &&
  !data.phases?.length && !data.historical_notes?.length && knownStrategy.historical_cagr == null;
byId("historical-notes").hidden = !data.historical_notes?.length;
for (const [index, name] of steps.entries()) {
  const card = node("article", null, "sop-step");
  if (knownStrategy.sop_step === index + 1) card.classList.add("current-step");
  const title = node("h3");
  title.append(node("span", String(index + 1).padStart(2, "0"), "step-no"), document.createTextNode(name));
  let evidence = data.sop?.[index] ?? (index === 0 ? knownStrategy.hypothesis : "");
  if (index === 7 && research?.registered_on) {
    evidence = research.registered_on + " 研究冻结。" + (forward ? "2026 年前向追踪截至 " + forward.last_processed + "。" : "等待前向记录。");
  }
  card.append(title, node("p", evidence || "待补充研究证据"));
  if (index === 3 && selectionAudit) {
    const a = selectionAudit;
    card.append(node("p", a.days + " 个同信号日，入选股相对深跌全池 " + difference(a.vs_pool) +
      "，相对超跌反转简版 " + difference(a.vs_baseline) + "，HAC t = " + a.hac_t.toFixed(2) +
      "。延迟一天相对简版 " + difference(a.delayed) + "。按市值和成交额分组扣除组均值后，相对简版 " +
      difference(a.matched_delta) + "。主限价全账户 CAGR 相对简版 " + difference(a.cagr_delta) + "。"));
    const link = node("a", "同信号选股增量底稿 ↗");
    link.href = a.source;
    card.append(link);
  }
  const evidenceSource = [null, null, sources.factor, sources.factor, sources.sensitivity, sources.account, sources.report, sources.freeze][index];
  if (evidenceSource && evidence) {
    const link = node("a", "查看底稿 ↗");
    link.href = evidenceSource;
    card.append(link);
  }
  byId("sop-steps").append(card);
}

const reader = research?.reader;
const decisions = data.decisions ?? [];
const synopsis = reader?.summary || knownStrategy.hypothesis || knownStrategy.mechanism;
function tradingRules(r, layers) {
  const rows = [];
  function add(label, value) {
    if (typeof value === "string" && value.trim() && value !== synopsis &&
        !rows.some(([,text]) => text === value)) rows.push([label, value]);
  }
  if (typeof r.signal === "string" && Array.isArray(r.trade_universe)) {
    const names = {"510300":"沪深300","159915":"创业板","518880":"黄金","513100":"纳指","511880":"货币"};
    add("登记标的池", r.trade_universe.map(code => [names[String(code).slice(0,6)],code].filter(Boolean).join(" ")).join("、") + "。具体可选标的以信号为准。");
    add("选谁与何时退出", r.signal);
    add("交易约束", [r.sizing, r.liquidity, r.buy_gap_limit != null && "买入保护价为前收上浮 " + percent(r.buy_gap_limit,0),
      r.minimum_hold_sessions && "最短持有 " + r.minimum_hold_sessions + " 个交易日"].filter(Boolean).join(" · "));
    add("数据缺口", r.forward_missing_input_rule);
  }
  const stocks = knownStrategy.update_script?.startsWith("stock_");
  if (stocks && r.pool_bounds?.length === 3) {
    const [lo,hi,adv] = r.pool_bounds;
    add("股票池", "总市值 " + lo/1e8 + "–" + hi/1e8 + " 亿元，近 20 日均成交额至少 " + adv/1e4 + " 万元。");
  }
  if (stocks) add("开仓条件", {
    market_up:"在日均成交额至少 1000 万元的合格股票中，近 20 日上涨的占比超过 43%，且站上 40 日均线的占比超过 40%。",
    smalltrend:"跟踪总市值不超过 80 亿元、日均成交额至少 1000 万元的合格股票。该等权组合净值高于 140 日均线时允许开仓。",
    repair:"在日均成交额至少 1000 万元的合格股中，近 20 日上涨占比超过 27% 且较 6 日前提高超过 7 个百分点。另一种触发情形是近 14 日曾有超过 24% 的股票单日跌超 2.5%，且当前近 20 日上涨占比超过 46%。"
  }[r.gate]);
  const wide = knownStrategy.update_script === "stock_wide_forward.py";
  if ((wide || knownStrategy.update_script === "stock_characteristic_forward.py") && r.fields?.length === 2 && r.directions?.length === 2) {
    const names = {ashare_characteristics_cvturn:"换手率变异系数",ashare_characteristics_ocfp_ttm:"经营现金流收益率",
      sell_pressure_fade:"抛压减轻程度",skip5_trend_90:"剔除最近 5 日的 90 日涨幅",path_efficiency_90:"90 日上涨路径效率",
      gtja191_070:"6 日成交额标准差",gtja191_095:"20 日成交额标准差",gtja191_110:"20 日上行与下行幅度之比",gtja191_145:"短长周期成交量差的相对值"};
    const weights = wide ? (r.with_size ? [.35,.35,.30] : [.5,.5,0]) : [...(r.weights || []), r.size_weight];
    if (weights.length === 3 && weights.every(Number.isFinite)) {
      const terms = r.fields.map((key,i) => (names[key] || key) + (r.directions[i] < 0 ? "越低越好" : "越高越好") + "（" + percent(weights[i],0) + "）");
      if (weights[2]) terms.push("总市值越小越好（" + percent(weights[2],0) + "）");
      add("怎样排名", "按同池分位加权，" + terms.join("，") + "。按总分从高到低选股。");
    }
  }
  for (const [i,item] of layers.entries()) {
    const [key,value] = Array.isArray(item) ? item : [i === layers.length-1 ? "执行" : "信号 " + (i+1),item];
    if (wide && key === "执行" && String(value).includes("条件下使用") && rows.some(([label])=>label==="怎样排名")) {
      add("执行","每 " + r.step + " 个交易日收盘复核，最多 " + r.seats + " 只，目标仓位 " + percent(r.cap,0) + "。次日开盘模拟交易。");
      continue;
    }
    add(key,value);
  }
  if (!rows.length && typeof r.frozen_rule === "string" && !r.frozen_rule.includes("???")) add("冻结规则",r.frozen_rule);
  if (reader?.position && !rows.some(([key])=>key==="买多少")) add("仓位限制",reader.position);
  return rows;
}
const summaryRules = tradingRules(research?.rules ?? {}, reader?.layers?.length ? reader.layers : data.rules_summary ?? []);
byId("rules-card").hidden = !summaryRules.length && !synopsis;
byId("reader-summary").textContent = synopsis ?? "";
byId("decisions-card").hidden = !decisions.length;
recordList(byId("rules-summary"), summaryRules);
for (const id of reader?.parents ?? []) {
  const parent = registeredStrategies.find(e => e.version === id);
  if (!parent) continue;
  const parentReader = published.research[id]?.reader;
  const partial = research.rules.legs?.includes("capital") && parentReader?.parents?.length > 0;
  const detail = node("details", null, "component-rules");
  detail.append(node("summary", partial ? "复用的资本回报动量账户" : "组成策略 · " + parent.name));
  if (!partial) detail.open = true;
  const list = node("dl", null, "reader-layers");
  const selected = (parentReader?.layers ?? []).filter(([key]) => partial
    ? key === "资本回报动量" : ["交易对象","何时有信号","何时调仓","怎样挑股票","何时退出"].includes(key));
  recordList(list, selected);
  if (!partial && parentReader?.position) recordList(list, [["账户仓位", parentReader.position]]);
  detail.append(list, familyVersion(parent,"review"));
  byId("reader-components").append(detail);
}
const evidenceRows = [];
if (reader?.question && reader.question !== synopsis) evidenceRows.push(["研究问题", reader.question]);
if (reader?.comparison) evidenceRows.push(["关键对照", reader.comparison]);
else if (selectionAudit) {
  evidenceRows.push(["关键对照", "在相同信号日，所选股票的窗口净收益相对超跌反转简版平均差 " +
    difference(selectionAudit.vs_baseline) + "；按市值和成交额分组后为 " + difference(selectionAudit.matched_delta) + "。"]);
} else if (data.sop?.[2]) {
  evidenceRows.push(["选股证据", [data.sop[2], data.sop[3]].filter(Boolean).join(" ")]);
}
if (admission?.limits?.["4"] && admission.limits["5"]) {
  const a = admission.limits["5"], b = admission.limits["4"];
  evidenceRows.push(["准入怎么判", "2017—2025年，买入限价从前收上浮5%收紧到4%，扣费年化分别为" +
    percent(a.cagr) + "和" + percent(b.cagr) + "，最大收盘回撤为" + drawdownPercent(a.mdd) + "和" +
    drawdownPercent(b.mdd) + "。当前两档均要求年化至少 " + admissionYield + "、回撤至多 " + admissionDrawdown + "。"]);
  const scenarios = (published.accounts?.[version] ?? []).filter(row => row.rule === admission.rule &&
    row.period === "full" && row.limit === 5);
  const stress = [];
  for (const [key,label] of [["cost2","交易费用加倍"],["delay1","延迟一个交易日"],["drop_own","剔除高贡献时段"]]) {
    const row = scenarios.find(x => x.variant === key);
    if (!row) continue;
    const annual = row.cagr_calendar ?? (Math.pow(1 + row.cagr, (data.chart.dates.length / 252) / 9) - 1);
    stress.push(label + "后为" + percent(annual));
  }
  if (stress.length) evidenceRows.push(["压力有多大", "以5%限价档扣费年化" + percent(a.cagr) + "为参照，" + stress.join("，") + "。"]);
}
recordList(byId("reader-evidence"), evidenceRows);
byId("review-evidence").hidden = !evidenceRows.length && !decisions.length;
for (const [label, value] of decisions) byId("rule-decisions").append(node("h3", label, "section-gap"), node("p", value));
const specification = data.parameter_layout === "dual_trigger" ? research : null;
byId("parameters-card").hidden = !research?.rules;
if (specification?.rules) {
  const rule = specification.rules;
  const days = count => count + " 交易日";
  const fields = [
    ["指数急跌", [
      ["观察期", days(rule.index.lookback)],
      ["累计跌幅 ≥", percent(-rule.index.return_max, 1)],
      ["冷却", days(rule.index.cooldown_sessions)]
    ]],
    ["普跌触发", [
      ["广度股票池", "市值 ≥ " + rule.breadth.min_market_cap_cny / 1e8 + " 亿元"],
      ["近 " + rule.breadth.stock_lookback + " 日跌幅 ≥", percent(rule.breadth.stock_loss_min, 1)],
      ["满足跌幅股票占比 ≥", percent(rule.breadth.fraction_min, 1)],
      ["冷却", days(rule.breadth.cooldown_sessions)]
    ]],
    ["选股与仓位", [
      ["深跌入围", "近 20 日跌幅前 " + percent(rule.candidate_fall20_fraction, 0)],
      ["每批入选", rule.selection_count + " 只"],
      ["弱市／其他上限", percent(rule.position_cap_weak, 0) + "／" + percent(rule.position_cap_other, 0)],
      ["弱市判定", "上日中证 800 距 MA120 ≤ " + percent(rule.weak_market_prior_close_ma120_distance_max, 0)]
    ]],
    ["执行与成本", [
      ["买入限价", "前收盘 +" + percent(rule.buy_limit_buffer, 0)],
      ["卖出设置", "第 " + rule.sell_terms.even_slot_close + " 日收盘／第 " + rule.sell_terms.odd_slot_queue_close + " 日后可卖开盘"],
      ["初始本金", currency(rule.initial_cash_cny)],
      ["佣金与摩擦", "万 3（最低 5 元）＋万 5"],
      ["卖出印花税", "按成交日税率"]
    ]]
  ];
  for (const [title, entries] of fields) {
    const group = node("article", null, "parameter-group");
    const list = node("dl", null, "records");
    recordList(list, entries);
    group.append(node("h3", title), list);
    byId("parameter-groups").append(group);
  }
} else if (data.parameter_groups?.length) {
  for (const [title, entries] of data.parameter_groups) {
    const group = node("article", null, "parameter-group");
    const list = node("dl", null, "records");
    recordList(list, entries);
    group.append(node("h3", title), list);
    byId("parameter-groups").append(group);
  }
} else if (reader?.parameters?.length) {
  const list = node("dl", null, "reader-layers");
  recordList(list, reader.parameters);
  byId("parameter-groups").classList.remove("parameter-grid");
  byId("parameter-groups").append(list);
} else {
  byId("parameter-groups").hidden = true;
}
const model = research?.forward_model;
byId("model-card").hidden = !model?.features?.length;
if (model?.features?.length) {
  const featureNames = {
    fall20_rank: "近 20 日跌幅秩", scaled_rank: "波动调整后跌幅秩", adjusted_rank: "市场调整后下跌秩",
    fall5_rank: "近 5 日跌幅秩", contraction_rank: "成交额收缩秩", prior_vol_rank: "前期波动率秩",
    distance_high200_rank: "距近 200 日高点位置秩"
  };
  byId("model-note").textContent = "模型把候选股票各项特征的排名乘以下列系数后合成分数，用于比较同批股票。系数的正负表示评分方向，大小取决于输入尺度。岭回归的惩罚强度 α = " + model.alpha + " · " + model.training_days + " 个训练日 · " +
    model.training_rows.toLocaleString("zh-CN") + " 条记录 · 最晚标签到期 " + model.latest_label_maturity;
  model.features.forEach((feature, index) => addRow(byId("factor-rows"),
    [featureNames[feature] ?? feature, model.coefficients[index].toFixed(6)]));
}

const stampDate = date => date ? date + " 收盘" : "—";
byId("forward-empty").hidden = !!forward;
byId("forward-workspace").hidden = !forward;
if (forward) {
  const life = knownStrategy.lifecycle;
  byId("forward-review-card").hidden = !life;
  if (life) setText("forward-review-title", [life.label, life.live_test?.mature_rounds != null &&
    "成熟 " + life.live_test.mature_rounds + " 轮", "展开分级依据"].filter(Boolean).join(" · "));
  setText("forward-review-state",life?.reason);
  const review = [["评审结论",life?.label],["评审日期",life?.decision_date],
    ["前向评审覆盖",life?.sessions > 0 ? life.sessions + " 个交易日 · 截至 " + forward.last_processed : null],
    ["累计费后收益",accountPercent(life?.net_return)],["全期费后年化",accountPercent(life?.annualized)],
    ["全期最大回撤",drawdownPercent(life?.drawdown)]];
  if (life?.live_test && !life.archived) {
    const test = life.live_test;
    review.push(["成熟轮次", test.mature_rounds ?? "待核验"]);
    if (test.economic_review) {
      const {status, reason} = test.economic_review;
      review.push(["经济合理性", status + "。 " + reason]);
    }
    if (test.unmet.length) review.push(["实盘测试候选待达条件", test.unmet.join("。") + "。"]);
  }
  recordList(byId("forward-review"), review);
  const recent = forward.recent_signals ?? [];
  byId("no-signals").hidden = !!recent.length;
  byId("signal-table").hidden = !recent.length;
  for (const signal of [...recent].reverse()) {
    const names = node("details");
    names.append(node("summary", signal.candidates.length + " 只"), node("p", signal.candidates.join("、"), "symbol-list"));
    addRow(byId("signal-rows"), [signal.signal_date, ["season","periodic"].includes(research?.rules?.family)?"季节窗口内的定期调仓":signal.branches.map(key =>
      ({index:"指数急跌", breadth:"普跌"})[key] ?? key).join(" / "), signal.deep_pool_size ?? "—", names]);
  }
}

const account = published.accountDetails?.[version];

const tradeFields = ["trade-symbol", "trade-side", "trade-month", "trade-reason"];
const tradeLabels = {
  buy: "买入", sell: "卖出", close_time: "到期收盘", time: "到期退出", max_holding: "到期退出",
  stop_loss: "止损", trailing_stop: "移动止盈", market_rebound_failure: "反弹失败",
  market_risk_exit: "市场风险退出", delist: "退市"
};
const tradeLabel = reason => tradeLabels[reason] ?? reason ?? "—";
const signedPercent = amount => (amount > 0 ? "+" : "") + percent(Math.abs(amount) < 1e-10 ? 0 : amount);
let tradeMode = "fills";
let tradePage = 0;
let stockPage = 0;
const pageSize = 25;

function setTradeOptions(id, values, label = value => value) {
  const select = byId(id);
  const selected = select.value;
  select.replaceChildren(new Option("全部", ""), ...values.map(value => new Option(label(value), value)));
  select.value = values.includes(selected) ? selected : "";
}

function matchesStock(row, query) {
  const terms = [row.code, row.symbol, row.name].filter(Boolean);
  if (row.code) terms.push(row.code.slice(-2) + row.code.slice(0, 6));
  return terms.some(value => value.toLowerCase().includes(query));
}

function stockCell(row, openTrades) {
  const cell = node("div", null, "stock-identity");
  const title = node(openTrades ? "button" : "strong", row.name || row.code, openTrades ? "stock-link" : null);
  if (openTrades) {
    title.type = "button";
    title.setAttribute("aria-label", "查看 " + (row.name || row.code) + " 的成交");
    title.addEventListener("click", () => {
      tradeMode = "fills";
      byId("trade-symbol").value = row.code;
      for (const field of tradeFields.slice(1)) byId(field).value = "";
      renderTradeTable();
      byId("trade-symbol").focus({preventScroll: true});
      byId("trade-detail").scrollIntoView({block: "start"});
    });
  }
  cell.append(title, node("small", openTrades ? row.code : row.code + " · " + row.board));
  return cell;
}

const instrumentName = row => row.name || row.code || row.symbol;
const stockOrder = tableOrder("stock-rows",
  [instrumentName,"board","realized","unrealized","total",r=>r.buys+r.sells,"closed","fees"], [0,1],
  (i,asc) => {
    const select = byId("stock-sort");
    const key = i===4 ? (asc ? "loss":"total") : !asc && i===2 ? "realized" : !asc && i===3 ? "unrealized" : "header";
    if (key==="header" && !select.querySelector('[value="header"]')) {
      const option = new Option("按表头排序","header");
      option.disabled = true;
      select.add(option);
    }
    select.value = key;
    stockPage=0;
    renderStocks();
  },4);
const tradeOrders = {};
function renderStocks() {
  if (!account?.stocks) return;
  const query = byId("stock-query").value.trim().toLowerCase();
  const board = byId("stock-board").value;
  const filtered = account.stocks.filter(row => (!board || board === row.board) && matchesStock(row, query))
    .sort(stockOrder.compare);
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  stockPage = Math.min(stockPage, pages - 1);
  const body = byId("stock-rows");
  body.replaceChildren();
  for (const row of filtered.slice(stockPage * pageSize, (stockPage + 1) * pageSize)) {
    const total = node("strong", difference(row.total), row.total > 0 ? "stock-gain" : row.total < 0 ? "stock-loss" : null);
    addRow(body, [stockCell(row, true), row.board, difference(row.realized),
      difference(row.unrealized), total, row.buys + " / " + row.sells, row.closed, accountPercent(row.fees)]);
  }
  if (!filtered.length) addRow(body, [account.stocks.length ? "当前筛选无匹配股票" : "该账本暂无持仓或成交"]);
  setText("stock-count", filtered.length + " 只 · 第 " + (stockPage + 1) + "／" + pages + " 页");
  byId("stock-prev").disabled = stockPage === 0;
  byId("stock-next").disabled = stockPage >= pages - 1;
}

function renderTradeRows() {
  if (!account) return;
  const closed = tradeMode === "trades";
  const date = row => closed ? row.exit : row.date;
  const query = byId("trade-symbol").value.trim().toLowerCase();
  const side = byId("trade-side").value;
  const month = byId("trade-month").value;
  const reason = byId("trade-reason").value;
  const amount = value => value == null ? "—" : account.unit === "CNY"
    ? "¥" + value.toLocaleString("zh-CN", {minimumFractionDigits: 2, maximumFractionDigits: 2}) : value.toFixed(5);
  const filtered = account[tradeMode].filter(row =>
    matchesStock(row, query) &&
    (closed || !side || side === row.side) && (!month || date(row).startsWith(month)) &&
    (!reason || reason === row.reason)).sort(tradeOrders[tradeMode].compare);
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  tradePage = Math.min(tradePage, totalPages - 1);
  const body = byId("trade-rows");
  body.replaceChildren();
  for (const row of filtered.slice(tradePage * pageSize, (tradePage + 1) * pageSize)) {
    const stock = row.code ? stockCell(row, false) : row.name || row.symbol;
    addRow(body, closed
      ? [row.exit, stock, row.entry, tradeLabel(row.reason), amount(row.pnl), accountPercent(row.ret), difference(row.contribution)]
      : [row.date, stock, tradeLabel(row.side), row.price?.toFixed(4) ?? "—",
        row.shares ?? "—", amount(row.amount), amount(row.fee), row.side === "sell" ? tradeLabel(row.reason) : "—"]);
  }
  const emptyText = account[tradeMode].length ? "当前筛选无匹配记录" : "该账本尚无此类记录";
  if (!filtered.length) addRow(body, [emptyText]);
  setText("trade-count", filtered.length + " 笔 · 第 " + (tradePage + 1) + "／" + totalPages + " 页");
  byId("trade-prev").disabled = tradePage === 0;
  byId("trade-next").disabled = tradePage >= totalPages - 1;
}

function renderTradeTable(resetPage = true) {
  if (!account) return;
  const closed = tradeMode === "trades";
  const entries = account[tradeMode];
  const suffix = account.unit === "NAV" ? "（归一化资金）" : "（元）";
  byId("mode-fills").setAttribute("aria-pressed", String(!closed));
  byId("mode-closed").setAttribute("aria-pressed", String(closed));
  byId("trade-side-field").hidden = closed;
  byId("trade-price-basis").textContent = account.unit === "NAV"
    ? "成交价为引擎记录的复权模拟价，金额按原账本归一化资金表示。" : "成交额和费用按账本金额列示，部分旧账本缺少原始股数或成交价。";
  const titles = closed
    ? ["卖出日", "股票", "买入日", "退出原因", "净损益" + suffix, "净收益率", "账户收益贡献"]
    : ["成交日", "股票", "方向", "模拟成交价", "股数", "成交额" + suffix, "费用" + suffix, "退出原因"];
  byId("trade-columns").replaceChildren(...titles.map(label => {
    const th = node("th", label);
    th.scope = "col";
    return th;
  }));
  if (tradeOrders[tradeMode]) tradeOrders[tradeMode].bind();
  else tradeOrders[tradeMode] = tableOrder("trade-rows", closed ?
    ["exit",instrumentName,"entry",r=>tradeLabel(r.reason),"pnl","ret","contribution"] :
    ["date",instrumentName,r=>tradeLabel(r.side),"price","shares","amount","fee",r=>r.side==="sell"?tradeLabel(r.reason):null],
    closed ? [1,3] : [1,2,7], () => {tradePage=0; renderTradeRows();},0);
  setTradeOptions("trade-month", [...new Set(entries.map(row => (closed ? row.exit : row.date).slice(0, 7)))].sort().reverse());
  setTradeOptions("trade-reason", [...new Set(entries.filter(row => closed || row.side === "sell").map(row => row.reason))].sort(), tradeLabel);
  if (resetPage) tradePage = 0;
  renderTradeRows();
}

function recentPerformance(points, count) {
  if (points.length <= count) return null;
  const slice = points.slice(-count-1);
  let peak = slice[0].nav, worst = 0;
  for (const {nav} of slice) {
    peak = Math.max(nav, peak);
    worst = Math.max(worst, 1 - nav / peak);
  }
  return {ret: slice.at(-1).nav / slice[0].nav - 1, worst, start:slice[1].date};
}

function renderRecent(snapshot) {
  const points = snapshot.series;
  if (!points || points.length < 2 || points.some(p=>!Number.isFinite(p.nav) || p.nav<=0)) return;
  const host = byId("recent-window");
  const end = points.at(-1);
  const header = node("div", null, "head");
  header.append(node("h2","近期表现与回撤"),node("span","前向模拟 · 截至 " + end.date));
  const grid = node("div",null,"operations-grid");
  const cell = (label,value,note) => {
    const box = node("div");
    box.append(node("small",label),node("b",value),node("small",note));
    grid.append(box);
  };
  for (const n of [20,60]) {
    const w = recentPerformance(points,n);
    cell("近 " + n + " 个交易日收益",w ? signedPercent(w.ret) : "样本不足",
      w ? w.start + " 起 · 区间最大回撤 " + drawdownPercent(w.worst) : "尚未满 " + n + " 日");
  }
  let high = 0, peak = 0, trough = 0, worst = 0;
  points.forEach((p,i) => {
    if (p.nav >= points[high].nav) high = i;
    const dd = 1 - p.nav / points[high].nav;
    if (dd > worst) { worst = dd; peak = high; trough = i; }
  });
  const elapsed = points.length - 1 - high;
  cell("当前回撤",drawdownPercent(1-end.nav/points[high].nav),
    elapsed ? "距 " + points[high].date + " 高点已过 " + elapsed + " 个交易日" : "当前处于前向净值高点");
  const recovery = points.findIndex((p,i)=>i>trough && p.nav>=points[peak].nav);
  cell("全期最大回撤区间",worst ? drawdownPercent(worst) : "未发生回撤",
    worst ? points[peak].date + " 至 " + points[trough].date + " · " +
      (recovery<0 ? "尚未收复" : points[recovery].date + " 收复") : "净值未低于此前高点");
  host.replaceChildren(header,grid);
  const actions = node("div",null,"ops-actions");
  function jump(label, date) {
    if (!date) return;
    const button = node("button",label + " " + date);
    button.type = "button";
    button.onclick = () => {
      chooseTrackingDate(date);
      byId("tracking-date").closest("article").scrollIntoView({block:"center"});
    };
    actions.append(button);
  }
  jump(snapshot.operations?.fee_basis ? "最近发生费用" : "最近成交",snapshot.operations?.traded?.at(-1));
  if (worst) jump("最大回撤低点",points[trough].date);
  jump("最新交易日",end.date);
  host.append(actions);
  host.hidden = false;
}

function renderOperations(host, stats) {
  if (!stats) return;
  // An already running publisher may still have the previous frequency labels in memory.
  if (version==="global_etf_offshore_low_vol_30d_v1" && stats.frequency.includes("最短持有")) {
    const checks = forward.series.slice(1).map((_,i)=>(2185+i)%10===0).slice(-60).filter(Boolean).length;
    stats = {...stats, checks, frequency:"每 10 个境内交易日收盘检查",
      execution:"纳指 ETF、黄金 ETF 二选一。均无正分时持现金，下一交易日开盘执行。"};
  }
  const header = node("div", null, "head");
  header.append(node("h2", "持仓与调仓"), node("span",
    `模拟回放 · ${stats.start} 至 ${stats.end} · ${stats.sessions} 个交易日`));
  const grid = node("div", null, "operations-grid");
  function column(title, value, note) {
    const cell = node("div");
    cell.append(node("small", title), node("b", value), node("small", note));
    grid.append(cell);
  }
  const quantity = n => n === 0 ? "空仓" : `${n} ${stats.unit}`;
  const latest = stats.latest == null ? "未记录" : quantity(stats.latest);
  const sides = stats.longs == null ? "" : ` · 多 ${stats.longs} / 空 ${stats.latest - stats.longs}`;
  column("期末持仓", latest + sides, stats.target);
  const typical = stats.typical == null ? "全期空仓" :
    `中位 ${quantity(stats.typical)} · 最多 ${quantity(stats.peak)}`;
  column("有仓日持仓数", stats.flat == null ? "未记录" : typical,
    stats.flat == null ? "缺少连续的日末持仓" :
    `空仓 ${stats.flat} 天，占 ${(100 * stats.flat / stats.sessions).toFixed(1)}%`);
  column("规则频率", stats.frequency, stats.checks == null ? "检查次数未记录" :
    `近 ${stats.window} 个交易日应检查 ${stats.checks} 次`);
  column("模拟成交", stats.traded ? `近 ${stats.window} 个交易日成交 ${stats.recent} 天` : "未记录",
    stats.traded?.length ? "最近成交 " + stats.traded.at(-1) : stats.traded ? "全期无成交" : "缺少可核对的成交记录");
  host.replaceChildren(header, grid);
  const days = forward.series.slice(1).map(row => row.date);
  const sameAccount = account && account.start === forward.series[0].date && account.end === stats.end;
  if (sameAccount && days.length && days.every(day => Number.isFinite(account.daily?.[day]?.cash))) {
    const holdings = days.map(day => 1 - account.daily[day].cash);
    const latest = account.daily[stats.end].holdings;
    const top = latest?.filter(lot=>Number.isFinite(lot.weight)).sort((a,b)=>b.weight-a.weight).slice(0,3);
    const note = ["全期日均仓位 " + accountPercent(holdings.reduce((a,b)=>a+b,0)/days.length) + "（含空仓日）",
      "期末仓位 " + accountPercent(holdings.at(-1))];
    if (top?.length) note.push("期末主要持仓 " + top.map(lot => (lot.name || lot.code) + " " + accountPercent(lot.weight)).join("、"));
    host.append(node("p",note.join(" · "),"ops-grid-note"));
  }
  if (stats.execution) host.append(node("p", stats.execution));
  if (stats.distribution || stats.traded) {
    const details = node("details");
    details.append(node("summary", [stats.distribution && "持仓分布", stats.traded &&
      `全期成交日（${stats.traded.length} 天）`].filter(Boolean).join("与")));
    if (stats.distribution) details.append(node("p", stats.distribution.map(
      ([count, days]) => `${quantity(count)} · ${days} 天`).join("　｜　")));
    if (stats.traded?.length) {
      details.append(node("p", [...stats.traded].reverse().join("　"), "ops-dates"));
      details.append(node("small", (stats.fee_basis ? "依据账本发生交易费用的日期统计。" : "") +
        "同日多笔成交计一天，含仅买入或仅卖出的日期。"));
    }
    host.append(details);
  }
  host.hidden = false;
}

function renderAccountView() {
  const snapshot = forward;
  const registered = published.registrationLedgers?.[version];
  if (registered) {
    const note = byId("registration-ledger");
    note.hidden = false;
    note.textContent = "登记后独立模拟（辅助观察） · " + (registered.market_sessions > 0 ?
      registered.start_date + " 至 " + registered.last_processed + " · 收益 " + accountPercent(registered.cumulative_return) + " · 最大回撤 " + drawdownPercent(registered.max_drawdown)
      : "尚无登记后交易日");
  }
  if (!snapshot) return;
  renderRecent(snapshot);
  const showOperations = stats => {
    renderOperations(byId("forward-operations"), stats);
    renderOperations(byId("review-operations"), stats);
  };
  if (snapshot.operations) showOperations(snapshot.operations);
  else if (location.protocol !== "file:") {
    fetch("资料/2026持仓与调仓.json", {cache: "no-store"}).then(r => r.json()).then(data => {
      const [stats, nav] = data[version] || [];
      if (stats && stats.end === snapshot.last_processed && nav.length === snapshot.series.length &&
          nav.every((n, i) => n === snapshot.series[i].nav)) showOperations(stats);
    }).catch(error => console.warn("持仓与调仓资料读取失败", error));
  }
  const pool = research?.rules?.["股票池"];
  const v65Pool = pool?.["板块"] && pool?.["风险及估值过滤"]
    ? "冻结股票池 " + pool["板块"] + " · " + pool["风险及估值过滤"] : null;
  setText("forward-context", [knownStrategy.name, version, v65Pool, published.lockedReplay?.[version]?.basis, "2026 年首个交易日起模拟"].filter(Boolean).join(" · "));
  const market = published.marketDates ?? [];
  const latest = market.at(-1) ?? snapshot.calendar_last;
  const lag = market.filter(day => day > snapshot.last_processed).length;
  setText("forward-period", ["账户截至 " + snapshot.last_processed,
    latest && "行情截至 " + latest, lag ? "滞后 " + lag + " 个交易日" : null,
    snapshot.market_sessions + (knownStrategy.demo ? " 条演示记录" : " 个有效交易日")].filter(Boolean).join(" · "));
  byId("forward-period").parentElement.classList.toggle("lagging", lag > 0 || snapshot.status === "DATA_BLOCKED");
  setText("account-nav", snapshot.series?.at(-1)?.nav?.toFixed(4));
  setText("forward-status", knownStrategy.demo ? "演示快照" : statusText(snapshot.status));
  byId("forward-status").classList.toggle("pending", knownStrategy.demo || snapshot.status !== "UPDATED");
  setText("forward-return", accountPercent(snapshot.cumulative_return));
  setText("forward-mdd", drawdownPercent(snapshot.max_drawdown));
  const benchmark = published.benchmark ?? {};
  const anchor = benchmark[snapshot.series?.[0]?.date];
  const close = benchmark[snapshot.last_processed];
  setText("forward-benchmark", anchor && close ? accountPercent(close / anchor - 1) : "—");
  setText("forward-freeze-note", knownStrategy.demo ? "净值、信号和评审轮数均为虚构的界面示例。" :
      "前向追踪以 2025 年最后一个交易日净值 1 为期初，按冻结规则模拟并扣除交易费用。区间按钮只改变图表视野。");
  byId("forward-message").hidden = snapshot.status === "UPDATED" || !snapshot.message;
  setText("forward-message", snapshot.message);
  byId("account-missing").hidden = !!account || knownStrategy.demo;
  byId("combo-legs").hidden = !snapshot.latest_legs;
  if (snapshot.latest_legs) {
    const rows = byId("combo-leg-rows");
    rows.replaceChildren();
    for (const [name,leg] of Object.entries(snapshot.latest_legs))
      addRow(rows,[name,leg.cash.toFixed(2),leg.held.toFixed(2),Object.keys(leg.positions).length,leg.fee.toFixed(2)]);
  }
  byId("return-breakdown").hidden = !account;
  byId("trade-detail").hidden = !account;
  byId("stock-attribution").hidden = !account?.stocks;
  if (account) {
    const components = [
      metric("已实现净损益贡献", difference(account.realized), "按期初净值计算"),
      metric("未平仓浮动损益贡献", difference(account.unrealized), "按期末收盘估值"),
      metric("交易费用", accountPercent(account.fees), "占期初净值，已计入净损益")
    ];
    if (Math.abs(account.other) >= 1e-8) components.push(metric("其他净值变动", difference(account.other), "与逐笔净损益和浮动损益对账后的差额"));
    byId("return-components").replaceChildren(...components);
    setText("return-window", account.start + " 至 " + account.end);
    setText("return-interpretation", "损益贡献以期初净值为分母，月度收益以各月期初净值为分母。");
    const scale = Math.max(.01, ...account.months.map(row => Math.abs(row.ret)));
    const monthRows = account.months.map(row => {
      const line = node("div", null, "month-row");
      const track = node("div", null, "month-track");
      const bar = node("i", null, row.ret < 0 ? "negative" : "positive");
      bar.style.width = 50 * Math.abs(row.ret) / scale + "%";
      track.append(bar);
      line.append(node("span", row.month), track, node("strong", signedPercent(row.ret)));
      return line;
    });
    byId("monthly-returns").replaceChildren(...monthRows);
    if (!monthRows.length) byId("monthly-returns").append(node("p", "等待首个交易日", "muted"));
    const exits = byId("exit-breakdown");
    exits.replaceChildren();
    for (const row of account.exits) addRow(exits, [tradeLabel(row.reason), row.count, accountPercent(row.win_rate), difference(row.contribution)]);
    if (!account.exits.length) addRow(exits, ["暂无平仓", "—", "—", "—"]);
    if (account.stocks) {
      const counts = new Map();
      for (const row of account.stocks) counts.set(row.board, (counts.get(row.board) ?? 0) + 1);
      const boards = [...counts.keys()];
      setTradeOptions("stock-board", boards);
      setText("stock-boards", boards.length
        ? "成交及期末持仓 · " + boards.map(board => board + " " + counts.get(board) + " 只").join(" · ")
        : "该账本暂无持仓或成交");
      setText("stock-attribution-note", "损益贡献和费用均按账本期初净值计算。损益已含费用。点击股票查看成交。" +
        (account.marks_reconciled ? "" : "期末逐股估值暂未对平，持仓股的浮动和合计贡献暂缺。"));
      stockPage = 0;
      renderStocks();
    }
    renderTradeTable();
  }
}
for (const [id, mode] of [["mode-fills", "fills"], ["mode-closed", "trades"]]) {
  byId(id).addEventListener("click", () => { tradeMode = mode; renderTradeTable(); });
}
for (const id of tradeFields) {
  byId(id).addEventListener(id === "trade-symbol" ? "input" : "change", () => { tradePage = 0; renderTradeRows(); });
}
byId("trade-prev").addEventListener("click", () => { tradePage -= 1; renderTradeRows(); });
byId("trade-next").addEventListener("click", () => { tradePage += 1; renderTradeRows(); });
for (const id of ["stock-query", "stock-board", "stock-sort"]) {
  byId(id).addEventListener(id === "stock-query" ? "input" : "change", () => {
    if (id==="stock-sort") {
      const key=byId(id).value;
      stockOrder.set(({realized:2,unrealized:3})[key] ?? 4,key==="loss");
    }
    stockPage = 0; renderStocks();
  });
}
byId("stock-prev").addEventListener("click", () => { stockPage -= 1; renderStocks(); });
byId("stock-next").addEventListener("click", () => { stockPage += 1; renderStocks(); });
renderAccountView();

const datedDetails = account?.daily ?? {};
const trackingNames = new Map((account?.stocks ?? []).filter(row=>row.name).map(row=>[row.code,row.name]));
const stockLabel = code => [trackingNames.get(code) ?? published.securityNames?.[code],code].filter(Boolean).join(" ");
const fillsOn = new Map();
for (const fill of account?.fills ?? []) {
  if (!fillsOn.has(fill.date)) fillsOn.set(fill.date, []);
  fillsOn.get(fill.date).push(fill);
}
const triggerLabel = branch => ({index:"指数急跌",breadth:"市场普跌",periodic:"定期调仓"})[branch] ?? branch;

function trackingTable(labels, rows) {
  const box = node("div", null, "table-wrap");
  const table = node("table");
  const head = node("thead");
  const body = node("tbody");
  const header = node("tr");
  for (const label of labels) {
    const th = node("th", label);
    th.scope = "col";
    header.append(th);
  }
  head.append(header);
  for (const row of rows) addRow(body, row);
  table.append(head, body);
  box.append(table);
  return box;
}

function renderTrackingDay() {
  const area = byId("tracking-day-data");
  area.replaceChildren();
  const point = forwardPoints.find(row=>row.date === trackingDate);
  const dateLabel = trackingDate ?? "—";
  const formatNav = value => Number.isFinite(value) ? value.toFixed(4) : "—";
  setText("tracking-readout", point ? [dateLabel,"净值 " + formatNav(point.nav),
    "中证 800 " + formatNav(point.benchmark),"回撤 " + accountPercent(point.drawdown)].join(" · ") : dateLabel + " · 无净值记录");
  if (!point) {
    area.append(node("p", trackingDate > forward.last_processed ? "所选日期超出已核验账本范围。" : "该日期没有前向账本记录。", "notice"));
    return;
  }
  if (point === forwardPoints[0]) {
    area.append(node("p", "前向账户期初净值。", "table-note"));
    return;
  }
  const idx = forwardPoints.indexOf(point);
  const traded = forward.operations?.traded;
  const dayInfo = ["前向当日收益 " + signedPercent(point.nav / forwardPoints[idx-1].nav - 1)];
  if (traded) dayInfo.push(traded.includes(trackingDate) ?
    (forward.operations.fee_basis ? "有交易费用记录" : "有模拟成交") : (forward.operations.fee_basis ? "无交易费用记录" : "无模拟成交"));
  area.append(node("p",dayInfo.join(" · "),"tracking-decision"));
  const daily = datedDetails[trackingDate];
  if (!daily) {
    area.append(node("p", "该日未提供逐笔成交与持仓明细。", "table-note"));
    return;
  }
  if (account.start !== forwardPoints[0].date) {
    area.append(node("p","以下信号、成交和持仓来自 " + account.start + " 建账的独立模拟账户。","notice"));
  }
  const signal = daily.signal || {};
  const rules = research?.rules ?? {};
  const thresholds = rules.index && rules.breadth && Number.isFinite(signal.index_return);
  if (thresholds) {
    const indexGate = signal.index_return <= rules.index.return_max;
    const breadthGate = signal.index_return < 0 && signal.breadth >= rules.breadth.fraction_min;
    const branches = signal.branches ?? [];
    const title = branches.length ? branches.map(triggerLabel).join("、") + "触发" :
      indexGate || breadthGate ? "市场条件满足，冷却未结束" : "市场条件未触发";
    area.append(node("p", title, "tracking-decision"));
    const ledger = node("dl", null, "records");
    recordList(ledger, [
      ["中证 800 近 20 日", accountPercent(signal.index_return) + " · 门槛 ≤ " + accountPercent(rules.index.return_max)],
      ["普跌比例", accountPercent(signal.breadth) + " · 门槛 ≥ " + accountPercent(rules.breadth.fraction_min) + "（指数近 20 日收益为负）"],
      ...Object.entries(daily.cooldown ?? {}).filter(([key])=>!branches.includes(key)).map(([key,value])=>
        [triggerLabel(key) + "间隔", value.elapsed + " / " + rules[key].cooldown_sessions + " 个交易日 · 上次 " + value.date]),
      ...(signal.deep_pool_size ? [["深跌初筛", signal.deep_pool_size + " 只"]] : []),
    ]);
    area.append(ledger);
  } else if (version === "v65") {
    const title = signal.lock ? "慢跌锁存停买" : signal.index_return > -.05 ? "市场门槛未达" :
      signal.candidate_count ? "收盘有买入候选" : "收盘无新增候选";
    area.append(node("p", title, "tracking-decision"));
    const ledger = node("dl", null, "records");
    recordList(ledger, [
      ["中证 800 近 20 日", Number.isFinite(signal.index_return) ? accountPercent(signal.index_return) + " · 门槛 ≤ −5%" : null],
      ["慢跌状态", signal.slow ? "慢跌" : "未触发"], ["锁存", signal.lock ? "停买" : "未锁存"],
      ["候选数量", signal.candidate_count],
    ]);
    area.append(ledger);
  } else if (signal.target) {
    area.append(node("p", "收盘目标 · " + (signal.target === "cash" ? "现金" : stockLabel(signal.target)), "tracking-decision"));
  } else if (!Object.keys(signal).length) {
    area.append(node("p","当日未记录收盘信号。","table-note"));
  } else if (!signal.candidates?.length) {
    area.append(node("p", "本日无调仓名单。", "tracking-decision"));
  }

  if (signal.candidates?.length) {
    const picks = node("details");
    picks.append(node("summary", (signal.signal_date ?? trackingDate) + " 收盘名单 · " + signal.candidates.length + " 只"),
      trackingTable(["顺位","标的"],signal.candidates.map((code,i)=>[i+1,stockLabel(code)])));
    area.append(picks);
  }
  const fills = fillsOn.get(trackingDate) ?? [];
  const missingFills = !Array.isArray(account?.fills) || (account.start === forwardPoints[0].date &&
    traded?.includes(trackingDate) && !fills.length);
  const trades = node("details");
  trades.append(node("summary",missingFills ? "当日成交笔数未记录" : "当日模拟成交 · " + fills.length + " 笔"));
  if (fills.length) trades.append(trackingTable(["标的","方向","退出原因"],fills.map(f=>[
    stockLabel(f.code),tradeLabel(f.side),f.side === "sell" ? tradeLabel(f.reason) : "—"])));
  if (daily.preopen != null)
    trades.append(node("p","开盘模拟委托 " + daily.preopen + " 笔。","table-note"));
  if ((daily.limit_denied ?? 0) || (daily.overlap ?? 0) || (daily.unfunded ?? 0))
    trades.append(node("p",["限价未买 " + (daily.limit_denied ?? 0),"已有持仓跳过 " + (daily.overlap ?? 0),
      "预算不足 " + (daily.unfunded ?? 0)].join(" · "),"table-note"));
  if (!fills.length) trades.append(node("p",missingFills ? "缺少逐笔明细。" : "当日无模拟成交。","table-note"));
  area.append(trades);
  if (daily.holdings) {
    const positions = node("details");
    positions.append(node("summary","收盘持仓 · " + daily.holdings.length + " 只 · 现金 " + accountPercent(daily.cash)));
    if (daily.holdings.length) positions.append(trackingTable(["持仓","权重","待退出"],daily.holdings.map(lot=>
      [lot.name ? lot.name + " " + lot.code : stockLabel(lot.code),accountPercent(lot.weight),lot.pending ? tradeLabel(lot.pending) : "—"])));
    area.append(positions);
  }
}

function chooseTrackingDate(date) {
  trackingDate = date;
  if (forwardPoints.some(point=>point.date === date) && !visibleForwardPoints().some(point=>point.date === date)) {
    forwardRange = "all";
  }
  byId("tracking-date").value = date;
  document.querySelectorAll("[data-forward-range]").forEach(button=>
    button.setAttribute("aria-pressed",String(button.dataset.forwardRange === forwardRange)));
  renderTrackingDay();
  drawForwardCharts();
}

function renderTrackingStock(query) {
  const area = byId("tracking-stock-result");
  area.replaceChildren();
  const key = query.trim().toLowerCase();
  if (!key) {
    area.append(node("p","输入代码或名称查看该策略的追踪记录。","table-note"));
    return;
  }
  const match = code => stockLabel(code).toLowerCase().includes(key);
  const results = [];
  for (const [day,daily] of Object.entries(datedDetails)) {
    const signal = daily.signal;
    const picks = signal.candidates ?? [];
    const selected = picks.filter(match);
    const watch = (signal.deep_pool ?? []).filter(code=>match(code) && !picks.includes(code));
    for (const code of selected) results.push([signal.signal_date ?? day,code,"入选 · 第 " + (picks.indexOf(code)+1) + " 位"]);
    for (const code of watch) results.push([signal.signal_date ?? day,code,"进入深跌池，未入选"]);
    for (const fill of fillsOn.get(day) ?? []) if (match(fill.code)) {
      results.push([day,fill.code,"模拟" + tradeLabel(fill.side) + (fill.side === "sell" ? " · " + tradeLabel(fill.reason) : "")]);
    }
  }
  const latest = datedDetails[forward.last_processed]?.holdings ?? [];
  for (const lot of latest.filter(lot=>match(lot.code))) results.push([forward.last_processed,lot.code,"最新收盘持仓 · " + accountPercent(lot.weight)]);
  if (!results.length) {
    area.append(node("p","已发布的候选、成交和期末持仓内无匹配记录。个股未进入候选时，查看对应日期的市场条件。","table-note"));
    return;
  }
  results.sort((a,b)=>b[0].localeCompare(a[0]));
  const recent = results.slice(0, 30);
  area.append(node("p",results.length + " 条记录" + (recent.length < results.length ? " · 显示最近 30 条" : ""),"table-note"),
    trackingTable(["日期","标的","记录"],recent.map(([day,code,label])=>{
      const go = node("button",day,"text-control");
      go.type = "button";
      go.addEventListener("click",()=>{chooseTrackingDate(day);byId("tracking-date").focus();});
      return [go,stockLabel(code),label];
    })));
}

renderResearchComparisons();
if (location.hash === "#cohorts" && !byId("research-comparisons").hidden) {
  showView();
}

if (forwardPoints.length) {
  const dateInput = byId("tracking-date");
  dateInput.min = forwardPoints[0].date;
  dateInput.max = published.marketDates?.at(-1) >= trackingDate ? published.marketDates.at(-1) : trackingDate;
  dateInput.addEventListener("change",()=>{if (dateInput.value) chooseTrackingDate(dateInput.value);});
  document.querySelectorAll("[data-forward-range]").forEach(button=>button.addEventListener("click",()=>{
    forwardRange = button.dataset.forwardRange;
    const points = visibleForwardPoints();
    chooseTrackingDate(points.some(point=>point.date === trackingDate) ? trackingDate : points.at(-1).date);
  }));
  forwardCanvas.addEventListener("click",event=>{
    const points = visibleForwardPoints();
    const i = Math.round((event.offsetX-53) / Math.max(1, forwardCanvas.clientWidth-68) * (points.length-1));
    chooseTrackingDate(points[Math.max(0,Math.min(i,points.length-1))].date);
  });
  forwardCanvas.addEventListener("keydown",event=>{
    if (!["ArrowLeft","ArrowRight"].includes(event.key)) return;
    event.preventDefault();
    const points = visibleForwardPoints();
    const index = points.findIndex(point=>point.date === trackingDate);
    const next = index + (event.key === "ArrowLeft" ? -1 : 1);
    chooseTrackingDate(points[Math.max(0,Math.min(next,points.length-1))].date);
  });
  chooseTrackingDate(trackingDate);
  const query = byId("tracking-stock-query");
  if (account) {
    byId("tracking-stock").hidden = false;
    query.addEventListener("input",()=>renderTrackingStock(query.value));
    if (version === "v65" || version === "simple_dual_trigger_v1") {
      for (const [code,name] of [["300502.SZ","新易盛"],["300720.SZ","海川智能"]]) {
        const button = node("button",name,"secondary");
        button.type = "button";
        button.addEventListener("click",()=>{query.value=code;renderTrackingStock(code);});
        byId("tracking-stock-shortcuts").append(button);
      }
    }
    renderTrackingStock("");
  }
}

if (Array.isArray(forward?.diagnostics) && specification) {
  byId("diagnostic-card").hidden = false;
  const renderDiagnostics = () => {
    const rows = forward.diagnostics.filter(row => [row.selected, row.deep_pool, row.csi800].every(Number.isFinite));
    const meanDiff = (a, b) => rows.length ? rows.reduce((sum, row) => sum + row[a] - row[b], 0) / rows.length : null;
    const pp = value => value == null ? "—" : (value > 0 ? "+" : "") + (value * 100).toFixed(2);
    byId("diagnostic-kpis").replaceChildren(
      metric("已完成观察", rows.length, "信号日"),
      metric("入选股减深跌池", pp(meanDiff("selected", "deep_pool")), "信号日等权 · 个百分点"),
      metric("深跌池减中证 800", pp(meanDiff("deep_pool", "csi800")), "信号日等权 · 个百分点"),
      metric("入选股跑赢深跌池", rows.length ? rows.filter(row => row.selected > row.deep_pool).length + " / " + rows.length : "—", "信号日")
    );
    const body = byId("diagnostic-rows");
    body.replaceChildren();
    for (const row of [...rows].sort((a, b) => b.date.localeCompare(a.date))) {
      addRow(body, [row.date, row.observed_through, row.candidate_count, accountPercent(row.selected),
        accountPercent(row.deep_pool), accountPercent(row.csi800), difference(row.selected - row.deep_pool)]);
    }
    byId("diagnostic-details").hidden = !rows.length;
    setText("diagnostic-note", rows.length
      ? "个股取 8 日和 10 日两档可执行扣费收益的均值，指数用对应开盘价变动。满 20 个交易日后入表。信号窗口可能重叠，账户净值与独立轮数另见上方。"
      : "此区间暂无已完成 20 个交易日观察窗口的信号。");
  };
  renderDiagnostics();
}
const audit = forward?.market_source;
recordList(byId("source-health"), [
  ["市场行情截止", published.marketDates?.at(-1) ?? forward?.calendar_last],
  ["前向账本截止", forward?.last_processed],
  ["价格基准", "中证 800 收盘价，同期归一化到 1"],
  ["最近取数（北京时间）", dateTime(audit?.fetched_at)],
  ["缓存行情覆盖", audit?.sessions == null ? null : audit.sessions + " 个交易日"],
  [specification ? "中证 800 数据" : "指数行情", audit?.index ? "Tushare " + audit.index.primary_rows + " 日 · 腾讯补充 " + audit.index.fallback_rows + " 日" : null],
  ["腾讯重叠核对", audit?.index?.tencent_verified_days == null ? null : audit.index.tencent_verified_days + " 日"],
  ["最近数据状态", knownStrategy.demo ? "演示快照" : statusText(forward?.status)]
]);
recordList(byId("ledger-health"), [
  ["入账更新时间（北京时间）", dateTime(forward?.updated_at)],
  ["账户现金", currency(forward?.cash)],
  ["持仓股票数", forward?.positions],
  ["收盘仓位", accountPercent(forward?.exposure)],
  ["开收盘最大回撤", drawdownPercent(forward?.open_close_drawdown)],
  ["累计交易费用", currency(forward?.fees)]
]);

const ruleLabels = data.rule_labels ?? {};
const variantLabels = {
  base: "原交易口径", cost2: "交易费用加倍", delay1: "晚一日买入",
  drop_common: "去除指定共同两轮", drop_own: "去除各规格贡献最高两轮", drop_cluster: "去除贡献最高两个连续入场簇"
};
const periods = data.period_labels ?? {};
const accounts = published.accounts?.[version] ?? [];
const unique = key => [...new Set(accounts.map(row => row[key]))];
const periodKeys = unique("period").filter(key => key !== "full").sort();
if (unique("period").includes("full")) periodKeys.push("full");
const baselineRule = data.baseline_rule;
const experimentRule = byId("experiment-rule");
const experimentLimit = byId("experiment-limit");
const experimentVariant = byId("experiment-variant");
const experimentPeriod = byId("experiment-period");
for (const key of unique("rule")) experimentRule.add(new Option(ruleLabels[key] ?? key, key));
for (const key of unique("limit").sort((a,b) => b - a)) experimentLimit.add(new Option("前收盘上浮 " + key + "%", key));
for (const key of unique("variant")) experimentVariant.add(new Option(variantLabels[key] ?? key, key));
for (const key of periodKeys) experimentPeriod.add(new Option(periods[key] ?? key, key));
if (baselineRule) experimentRule.value = data.default_rule ?? baselineRule;
if (unique("variant").includes("base")) experimentVariant.value = "base";
if (periodKeys.includes("full")) experimentPeriod.value = "full";
byId("experiments").hidden = !accounts.length;

function findAccount(rule, limit, variant, period) {
  return accounts.find(entry => entry.rule === rule && entry.limit === limit &&
    entry.variant === variant && entry.period === period);
}

function metric(label, value, note) {
  const card = node("div", null, "metric");
  card.append(node("div", label, "key"), node("strong", value), node("small", note));
  return card;
}

function neighbors(container, choices, limit) {
  container.replaceChildren();
  const header = node("div", null, "neighbor muted");
  header.append(node("small", "门槛"), node("span"), node("small", "年化"), node("small", "回撤"));
  container.append(header);
  for (const [label, key] of choices) {
    const result = findAccount(key, limit, "base", "full");
    const row = node("div", null, "neighbor" + (key === baselineRule ? " baseline" : ""));
    const track = node("div", null, "neighbor-track");
    track.setAttribute("aria-hidden", "true");
    const fill = node("i");
    fill.style.width = Math.max(0, Math.min(100, (result?.cagr ?? 0) * 400)) + "%";
    track.append(fill);
    row.append(node("b", label), track, node("small", accountPercent(result?.cagr)),
      node("small", drawdownPercent(result?.mdd)));
    container.append(row);
  }
  container.append(node("p", "全期 252 交易日折年 · " + limit + "% 限价", "table-note"));
}

const runOrder = tableOrder("run-rows",[row=>ruleLabels[row.rule] ?? row.rule,"cagr","cagr",
  row=>row.mdd==null?null:Math.abs(row.mdd),"exposure","source"],[0,3,5],showExperiment);
function showExperiment() {
  const rule = experimentRule.value;
  const limit = Number(experimentLimit.value);
  const variant = experimentVariant.value;
  const period = experimentPeriod.value;
  const result = findAccount(rule, limit, variant, period);
  const baseline = findAccount(baselineRule, limit, variant, period);
  const runs = accounts.filter(item => item.limit === limit && item.variant === variant && item.period === period);
  setText("run-context", [periods[period] ?? period, "前收盘上浮 " + limit + "%", variantLabels[variant] ?? variant,
    runs.length + " 项已发布结果"].join(" · "));
  const runBody = byId("run-rows");
  runBody.replaceChildren();
  for (const item of runs.sort(runOrder.compare)) {
    const pick = node("button", ruleLabels[item.rule] ?? item.rule, "strategy-cell");
    pick.type = "button";
    pick.setAttribute("aria-pressed", String(item.rule === rule));
    pick.addEventListener("click", () => {
      experimentRule.value = item.rule;
      showExperiment();
      byId("run-rows").querySelector('[aria-pressed="true"]')?.focus({preventScroll: true});
    });
    const link = node("a", "CSV ↗");
    if (item.source) link.href = item.source;
    addRow(runBody, [pick, accountPercent(item.cagr), baseline ? difference(item.cagr - baseline.cagr) : "—",
      drawdownPercent(item.mdd), accountPercent(item.exposure), item.source ? link : "—"]);
    if (item.rule === rule) runBody.lastElementChild.classList.add("selected-strategy");
  }
  byId("experiment-results").replaceChildren(
    metric("扣费年化（252 日）", accountPercent(result?.cagr), "基准 " + accountPercent(baseline?.cagr)),
    metric("收盘最大回撤", drawdownPercent(result?.mdd), "基准 " + drawdownPercent(baseline?.mdd)),
    metric("开收盘最大回撤", drawdownPercent(result?.open_mdd), "基准 " + drawdownPercent(baseline?.open_mdd)),
    metric("平均收盘仓位", accountPercent(result?.exposure), "基准 " + accountPercent(baseline?.exposure))
  );
  byId("experiment-status").textContent = result && baseline ?
    "同限价、同压力场景下，年化差 " + difference(result.cagr - baseline.cagr) + "。" :
    result ? "已发布该组合的历史结果。" : "该组合暂无已发布的历史结果。";
  const rows = byId("experiment-rows");
  rows.replaceChildren();
  for (const key of periodKeys) {
    const item = findAccount(rule, limit, variant, key);
    const base = findAccount(baselineRule, limit, variant, key);
    const delta = item && base ? item.cagr - base.cagr : null;
    addRow(rows, [periods[key] ?? key, accountPercent(item?.cagr), accountPercent(base?.cagr),
      node("span", difference(delta), delta > 0 ? "delta-up" : delta < 0 ? "delta-down" : ""),
      drawdownPercent(item?.mdd), drawdownPercent(base?.mdd)]);
  }
  const sensitivity = byId("sensitivity-cards");
  sensitivity.replaceChildren();
  for (const selection of data.sensitivity ?? []) {
    const card = node("article", null, "card");
    const chart = node("div", null, "neighbors");
    neighbors(chart, selection.choices, limit);
    card.append(node("h2", selection.title), chart);
    sensitivity.append(card);
  }
}
for (const select of [experimentRule, experimentLimit, experimentVariant, experimentPeriod]) {
  select.addEventListener("change", showExperiment);
}
if (accounts.length) showExperiment();

const journalStates = ["待研究", "数据阻塞", "因子检验中", "策略验证中", "已完成", "已否决"];
byId("demo-journal").hidden = !data.demo_journal?.length;
recordList(byId("demo-journal-rows"), data.demo_journal ?? []);
const studyDialog = byId("study-dialog");
const studyForm = byId("study-form");
const journalFilter = byId("journal-filter");
const onlineDashboard = false;
let journalRows = published.journals?.[version] ?? [];
let activeStudy = null;
let journalLoaded = false;
let journalLoading = false;
for (const [index, name] of steps.entries()) studyForm.elements.step.add(new Option(name, index + 1));
for (const state of journalStates) {
  journalFilter.add(new Option(state));
  studyForm.elements.status.add(new Option(state));
}

async function dashboardRequest(route, payload) {
  const options = {cache: "no-store"};
  if (payload) Object.assign(options, {method: "POST", headers: {"Content-Type": "application/json"},
    body: JSON.stringify(payload)});
  const response = await fetch(route, options);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

const journalOrder = tableOrder("journal-rows",["title","step","status","updated_at"],[0,1,2],renderJournal);
function renderJournal() {
  const rows = byId("journal-rows");
  rows.replaceChildren();
  const visible = journalRows.filter(item => !journalFilter.value || item.status === journalFilter.value);
  byId("journal-table").hidden = !visible.length;
  byId("journal-status").textContent = (visible.length ? "显示 " + visible.length + " 条研究记录" :
    journalFilter.value ? "该状态下暂无记录" : "暂无研究记录") + (onlineDashboard ? "" : " · 上次发布快照");
  for (const item of visible.sort(journalOrder.compare)) {
    const name = node("div");
    const edit = node("button", item.title, "strategy-cell");
    edit.type = "button";
    edit.addEventListener("click", () => openStudy(item));
    name.append(edit, node("div", item.mechanism, "muted"));
    addRow(rows, [name, steps[item.step - 1], node("span", item.status, "state"), dateTime(item.updated_at)]);
  }
}

async function loadJournal() {
  if (!onlineDashboard || journalLoaded || journalLoading || byId("review").hidden || !byId("journal").open) return;
  journalLoading = true;
  try {
    byId("journal-status").textContent = "正在读取研究日志…";
    journalRows = await dashboardRequest("/api/journal?strategy=" + encodeURIComponent(version));
    journalLoaded = true;
    renderJournal();
  } catch (error) {
    byId("journal-status").textContent = error.message || "研究日志读取失败";
  } finally {
    journalLoading = false;
  }
}

function openStudy(item) {
  activeStudy = item?.id ? item : null;
  studyForm.reset();
  studyForm.elements.mechanism.value = knownStrategy.mechanism ?? "";
  studyForm.elements.baseline.value = version;
  studyForm.elements.step.value = knownStrategy.sop_step ?? 1;
  byId("study-title").textContent = onlineDashboard ? (activeStudy ? "编辑研究" : "新建研究") : "研究记录";
  for (const field of new FormData(studyForm).keys()) {
    if (item?.[field] != null) studyForm.elements[field].value = item[field];
  }
  if (!onlineDashboard) {
    for (const field of studyForm.querySelectorAll("input,textarea")) field.readOnly = true;
    for (const select of studyForm.querySelectorAll("select")) {
      select.value = item?.[select.name] ?? "";
      select.disabled = true;
    }
  }
  byId("submit-study").hidden = !onlineDashboard;
  byId("study-status").textContent = "";
  studyDialog.showModal();
}

studyForm.addEventListener("submit", async event => {
  event.preventDefault();
  if (!onlineDashboard) return;
  const payload = Object.fromEntries(new FormData(studyForm));
  payload.strategy = version;
  payload.step = Number(payload.step);
  if (activeStudy) Object.assign(payload, {id: activeStudy.id, revision: activeStudy.revision});
  const submit = byId("submit-study");
  const close = byId("close-study");
  submit.disabled = close.disabled = true;
  try {
    journalRows = await dashboardRequest("/api/journal", payload);
    journalLoaded = true;
    journalFilter.value = "";
    renderJournal();
    studyDialog.close();
  } catch (error) {
    byId("study-status").textContent = error.message || "保存失败，请重试";
    if (activeStudy && /记录已有更新/.test(error.message)) journalLoaded = false;
  } finally {
    submit.disabled = close.disabled = false;
  }
});
studyDialog.addEventListener("cancel", event => {
  if (byId("submit-study").disabled) event.preventDefault();
});
byId("close-study").addEventListener("click", () => studyDialog.close());
studyDialog.addEventListener("close", loadJournal);
byId("new-study").addEventListener("click", () => openStudy());
byId("save-experiment").addEventListener("click", () => {
  byId("journal").open = true;
  openStudy({
    title: knownStrategy.name + " · 参数复核", baseline: version, step: 5,
    parameters: [
      experimentRule.selectedOptions[0].textContent, "前收盘上浮 " + experimentLimit.value + "% 买入限价",
      experimentVariant.selectedOptions[0].textContent, experimentPeriod.selectedOptions[0].textContent
    ].join("\n")
  });
});
byId("journal").addEventListener("toggle", loadJournal);
journalFilter.addEventListener("change", renderJournal);
window.addEventListener("hashchange", loadJournal);
if (onlineDashboard) {
  void loadJournal();
} else {
  byId("new-study").disabled = byId("save-experiment").disabled = true;
  renderJournal();
}

const stageFilter = byId("stage-filter");
const lifecycleFilter = byId("catalog-life");
const policy = published.lifecyclePolicy;
const liveTest = policy?.live_test;
const forwardLag = policy?.max_forward_lag_sessions ?? 0;
if (policy) recordList(byId("grade-rules"),[
  ["评审起点","从 2026 年首个交易日计，满 " + policy.minimum_sessions + " 个交易日后按连续有效净值分级。"],
  ...(liveTest ? [["实盘测试候选","达到重点跟踪线，前向账本连续覆盖最新收盘。全期至少 " +
    liveTest.minimum_sessions + " 个交易日、" + liveTest.minimum_rounds + " 个成熟轮次，并通过经济机制定性审阅。驾驶舱自动应用审阅结论。投入资金前单独复核交易与风控。"]] : []),
  ["重点跟踪","全期费后年化满足任一条件。 " + policy.promotion_rules.map(rule => {
    const annualized = rule.annualized_return_above !== undefined
      ? "年化 > " + percent(rule.annualized_return_above)
      : percent(rule.min_annualized_return) + " ≤ 年化 " +
        (rule.annualized_return_below !== undefined
          ? "< " + percent(rule.annualized_return_below)
          : "≤ " + percent(rule.max_annualized_return));
    return rule.drawdown_below === undefined
      ? annualized + " 且 Calmar > " + rule.calmar_above
      : annualized + " 且最大回撤 < " + percent(rule.drawdown_below);
  }).join("；") + "。Calmar 为全期费后年化除以最大回撤。"],
  ["已剔除","自 " + policy.negative_return_exclusion.first_close + " 起，满 " + policy.minimum_sessions + " 个有效交易日且全期费后累计收益 < " +
    percent(policy.negative_return_exclusion.cumulative_return_below) + "。进入历史回收站，保留账本。"],
  ["继续观察","前向样本未满，或收益和回撤处于晋级与剔除线之间。"],
  ["待补数据","末尾滞后最多 " + forwardLag + " 个交易日时，按已核验净值分级。中间断档、净值无效或滞后超过容差时，待补齐后评审。"],
  ["默认排序","实盘测试候选优先，其次是重点跟踪、继续观察和待补数据。同档中，先看候选条件缺项数、数据滞后和距最低成熟轮次的差距，再按 Calmar、费后年化从高到低排。"]
]);
const strategySearch = byId("strategy-search");
const selectedTags = new Set();
const tagChoices = byId("catalog-tags");
const tagsInUse = new Set(registeredStrategies.flatMap(entry => entry.tags ?? []));
const vocabulary = published.tagVocabulary ?? [...tagsInUse].map(name => ({name}));
const termsByName = new Map(vocabulary.map(term => [term.name, term]));
for (const term of vocabulary) {
  const tag = term.name;
  if (term.definition) {
    byId("catalog-glossary").append(node("dt", tag + " · " + term.group), node("dd", term.definition));
  }
  if (!tagsInUse.has(tag)) continue;
  const button = node("button", tag);
  button.title = term.definition ?? tag;
  button.type = "button";
  button.setAttribute("aria-pressed", "false");
  button.addEventListener("click", () => {
    if (selectedTags.has(tag)) selectedTags.delete(tag);
    else selectedTags.add(tag);
    button.setAttribute("aria-pressed", String(selectedTags.has(tag)));
    renderCatalog();
  });
  tagChoices.append(button);
}

for (const stage of new Set(registeredStrategies.map(entry => entry.stage))) stageFilter.add(new Option(stage));
const replayFor = e => published.forwards?.[e.version];
const annualFor = f => f?.market_sessions > 0 && f.cumulative_return != null ? Math.pow(1+f.cumulative_return,252/f.market_sessions)-1 : null;
const gradePriority = new Map([
  ["实盘测试候选",5], ["重点跟踪",4], ["继续观察",3], ["待补数据",2], ["已剔除",0]
]);
function gradeCalmar(life) {
  if (!Number.isFinite(life.annualized) || !Number.isFinite(life.drawdown)) return -Infinity;
  if (life.drawdown > 0) return life.annualized / life.drawdown;
  return life.annualized > 0 ? Infinity : 0;
}
function missingMatureRounds(life) {
  const rounds = life.live_test?.mature_rounds;
  return Number.isInteger(rounds) ? Math.max(0, (liveTest?.minimum_rounds ?? 0) - rounds) : Infinity;
}
function compareForwardGrade(a,b) {
  const x = a.lifecycle ?? {}, y = b.lifecycle ?? {};
  const rank = (gradePriority.get(x.label) ?? 1) - (gradePriority.get(y.label) ?? 1);
  if (rank) return rank;
  const readiness = (y.live_test?.unmet?.length ?? Infinity) - (x.live_test?.unmet?.length ?? Infinity)
    || (y.data_lag_sessions ?? Infinity) - (x.data_lag_sessions ?? Infinity)
    || missingMatureRounds(y) - missingMatureRounds(x);
  if (readiness) return readiness;
  const calmarX = gradeCalmar(x), calmarY = gradeCalmar(y);
  if (calmarX !== calmarY) return calmarX > calmarY ? 1 : -1;
  return (x.annualized ?? -Infinity) - (y.annualized ?? -Infinity) || compareNames.compare(b.name,a.name);
}
const catalogOrder = tableOrder("strategy-rows", [
  "name",{compare:compareForwardGrade},e=>replayFor(e)?.cumulative_return,e=>annualFor(replayFor(e)),
  e=>replayFor(e)?.max_drawdown == null ? null : Math.abs(replayFor(e).max_drawdown), e=>replayFor(e)?.last_processed
], [0,4],renderCatalog,1);
function renderCatalog() {
  const rows = byId("strategy-rows");
  rows.replaceChildren();
  const search = strategySearch.value.trim().toLowerCase();
  for (const entry of [...registeredStrategies].sort(catalogOrder.compare)) {
    if (byId("only-frozen").checked && !hasTrackingStatus(entry)) continue;
    const life = entry.lifecycle;
    if (lifecycleFilter.value ? life?.label !== lifecycleFilter.value : life?.archived) continue;
    const tags = entry.tags ?? [];
    if (![...selectedTags].every(tag => tags.includes(tag))) continue;
    const aliases = tags.flatMap(tag => termsByName.get(tag)?.aliases ?? []);
    const text = [entry.name, entry.version, entry.mechanism, ...tags, ...aliases].join(" ").toLowerCase();
    if (!text.includes(search) || (stageFilter.value && entry.stage !== stageFilter.value)) continue;
    const title = node("div");
    const select = node("button", entry.name, "strategy-cell");
    select.type = "button";
    select.addEventListener("click", () => openStrategy(entry.version, published.forwards?.[entry.version] ? "forward" : "review"));
    title.append(select);
    if (entry.demo) title.append(node("span", "演示", "state pending demo-tag"));
    title.append(node("div", entry.version, "mono muted version-code"));
    if (tags.length) {
      const labels = node("div", "", "catalog-row-tags");
      for (const tag of tags) labels.append(node("span", tag));
      title.append(labels);
    }
    const snapshot = published.forwards?.[entry.version];
    const badge = node("span",life?.label ?? entry.stage,"grade-badge");
    badge.dataset.grade = life?.label ?? "";
    badge.title = life?.reason ?? "";
    const cutoff = node("div", snapshot?.last_processed ?? "—");
    if (life?.data_lag_sessions > 0) cutoff.append(node("small", `滞后 ${life.data_lag_sessions} 个交易日`, "family-method"));
    addRow(rows, [title, badge, accountPercent(snapshot?.cumulative_return), accountPercent(annualFor(snapshot)),
      drawdownPercent(snapshot?.max_drawdown), cutoff]);
    const headings = byId("strategy-rows").closest("table").tHead.rows[0].cells;
    Array.from(rows.lastElementChild.cells).forEach((cell,i)=>cell.dataset.label=headings[i].textContent);
    if (entry.version === version) rows.lastElementChild.classList.add("selected-strategy");
  }
  byId("catalog-empty").hidden = !!rows.rows.length;
  byId("catalog-match").textContent = (selectedTags.size ? [...selectedTags].join(" + ") + " · " : "") + rows.rows.length + " 个版本";
}
stageFilter.addEventListener("change", () => {
  if (stageFilter.value && stageFilter.value !== "已研究冻结") byId("only-frozen").checked = false;
  renderCatalog();
});
byId("only-frozen").addEventListener("change", renderCatalog);
lifecycleFilter.addEventListener("change", renderCatalog);
strategySearch.addEventListener("input", renderCatalog);
renderCatalog();

const strategyDialog = byId("strategy-dialog");
const strategyForm = byId("strategy-form");
const strategySave = byId("submit-strategy");
const strategyClose = byId("close-strategy");
const strategySaveStatus = byId("strategy-save-status");
const strategyStages = ["待研究", "数据阻塞", "因子检验中", "策略验证中", "历史评审中", "已否决"];
const editStrategy = byId("edit-strategy");
let editingStrategy = false;
for (const stage of strategyStages) strategyForm.elements.stage.add(new Option(stage));
for (const [index, step] of steps.slice(0, 7).entries()) strategyForm.elements.sop_step.add(new Option(step, index + 1));
byId("new-strategy").disabled = !onlineDashboard;
editStrategy.hidden = !onlineDashboard || !!knownStrategy.demo || !!knownStrategy.manifest || !!knownStrategy.forward_summary ||
  !strategyStages.includes(knownStrategy.stage);
function showStrategyForm(edit) {
  editingStrategy = edit;
  strategyForm.reset();
  strategySaveStatus.textContent = "";
  setText("strategy-dialog-title", edit ? "更新策略进度" : "新建策略");
  strategySave.textContent = edit ? "保存进度" : "登记策略";
  byId("strategy-progress-fields").hidden = !edit;
  strategyForm.elements.version.readOnly = edit;
  if (edit) {
    for (const key of ["name", "version", "mechanism", "hypothesis", "stage", "sop_step"]) {
      if (knownStrategy[key] != null) strategyForm.elements[key].value = knownStrategy[key];
    }
  }
  strategyDialog.showModal();
}
byId("new-strategy").addEventListener("click", () => showStrategyForm(false));
editStrategy.addEventListener("click", () => showStrategyForm(true));
strategyClose.addEventListener("click", () => strategyDialog.close());
strategyDialog.addEventListener("cancel", event => {
  if (strategySave.disabled) event.preventDefault();
});
strategyForm.addEventListener("submit", async event => {
  event.preventDefault();
  strategySave.disabled = strategyClose.disabled = true;
  try {
    const payload = Object.fromEntries(new FormData(strategyForm));
    if (editingStrategy) Object.assign(payload, {action:"edit", sop_step:Number(payload.sop_step)});
    const entry = await dashboardRequest("/api/strategies", payload);
    if (editingStrategy) {
      sessionStorage.setItem("strategy-switch", location.search);
      location.reload();
    } else {
      openStrategy(entry.version, "review");
    }
  } catch (error) {
    strategySaveStatus.textContent = error.message || "登记失败";
  } finally {
    strategySave.disabled = strategyClose.disabled = false;
  }
});
