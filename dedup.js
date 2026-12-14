(() => {
  const similarity = published.similarity;
  if (!similarity) {
    document.getElementById("pan-sim-note").textContent = "当前页面缺少家族数据，请在驾驶舱目录运行 python -B -X utf8 publish_families.py 重新发布。";
    return;
  }
  const asset = document.getElementById("pan-sim-asset");
  const mode = document.getElementById("pan-sim-mode");
  const threshold = document.getElementById("pan-sim-threshold");
  const rows = document.getElementById("pan-family-rows");
  if (!asset || !mode || !threshold || !rows) return;
  const entries = new Map(registeredStrategies.map(entry => [entry.version, entry]));
  const strategies = similarity.strategies || {};
  const replays = published.lockedReplay || {};
  const pct = value => value == null || !Number.isFinite(Number(value)) ? "—" : (Number(value) * 100).toFixed(2) + "%";
  const text = (value, className) => {
    const span = document.createElement("span");
    span.textContent = value == null ? "—" : String(value);
    if (className) span.className = className;
    return span;
  };
  const link = (entry) => {
    const a = document.createElement("a");
    const url = new URL(location.href);
    url.searchParams.set("strategy", entry.version);
    url.hash = "review";
    a.href = url;
    a.onclick=()=>{if(location.protocol!=="file:")sessionStorage.setItem("strategy-switch",url.search);};
    a.textContent = entry.name || entry.version;
    a.title = entry.version;
    return a;
  };
  const cell = (value, className) => {
    const td = document.createElement("td");
    if (value instanceof Node) td.append(value);
    else td.append(text(value, className));
    return td;
  };
  const missing=document.createElement("details");
  if(similarity.missing?.length){
    const summary=document.createElement("summary");
    summary.textContent="缺少可比历史净值 · "+similarity.missing.length+" 个版本";
    missing.append(summary);
    for(const version of similarity.missing){
      const line=document.createElement("p");
      line.append(link(entries.get(version)));
      missing.append(line);
    }
    document.getElementById("pan-sim-note").after(missing);
  }
  const opened=new Set();
  const forwardValue = (version, field) => {
    const summary = replays[version];
    if (!summary || Number(summary.market_sessions ?? 1) <= 0) return null;
    return field === "return" ? summary.cumulative_return : summary.max_drawdown == null ? null : Math.abs(summary.max_drawdown);
  };
  const familyAllowed = family => !asset.value || family.asset === asset.value;
  const order = tableOrder("pan-family-rows", [
    a=>a.family.name,a=>a.family.asset,a=>a.family.size,a=>a.row.entry.name,a=>a.row.info.origin,
    a=>(a.representative||mode.value==="similar"?a.nearest:a.row.info.toRepresentative)?.similarity,
    ({row:{entry:e}})=>e.historical_cagr_calendar??e.admission?.limits?.["5"]?.cagr??e.historical_cagr,
    a=>a.row.entry.historical_mdd==null?null:Math.abs(a.row.entry.historical_mdd),
    a=>forwardValue(a.row.version,"return"),a=>forwardValue(a.row.version,"drawdown"),
    a=>replays[a.row.version]?.last_processed
  ],[0,1,3,4,7,9],render);
  function render() {
    const selectedThreshold = Number(threshold.value || similarity.threshold || .82);
    const selectedMode = mode.value;
    const families = (similarity.families || []).filter(familyAllowed);
    const filtered = [];
    threshold.disabled = selectedMode !== "similar";
    const latest = families.flatMap(f=>f.members).map(v=>entries.get(v)?.registered_on).filter(Boolean).sort().at(-1);
    for(const family of families.sort((a,b)=>b.size-a.size)){
      for(const version of [family.representative,...family.members.filter(v=>v!==family.representative)]){
        const info=strategies[version], entry=entries.get(version);
        const representative=version===family.representative;
        if(selectedMode==="representatives" && !representative && !opened.has(family.id))continue;
        if(selectedMode==="single" && family.size!==1)continue;
        if(selectedMode==="new" && (!latest || entry.registered_on!==latest))continue;
        const nearest=info.neighbors[0];
        if(selectedMode==="similar" && !(nearest?.similarity>=selectedThreshold))continue;
        filtered.push({family,row:{version,info,entry},representative,nearest});
      }
    }
    if(selectedMode==="all")filtered.sort((a,b)=>a.row.entry.name.localeCompare(b.row.entry.name,"zh"));
    if(selectedMode==="representatives"){
      // Sort each expanded family as a block and leave the representative at the top.
      const reps = new Map(filtered.filter(a=>a.representative).map(a=>[a.family.id,a]));
      filtered.sort((a,b)=>order.compare(reps.get(a.family.id),reps.get(b.family.id)));
    } else filtered.sort(order.compare);
    rows.replaceChildren();
    if(!filtered.length){const td=rows.insertRow().insertCell();td.colSpan=11;td.textContent="当前条件无匹配策略";}
    for (const item of filtered) {
      const {family, row, representative, nearest} = item;
      const tr = document.createElement("tr");
      tr.className = representative ? "family-representative" : "family-member";
      const familyCell = document.createElement("td");
      if(representative && family.size>1 && selectedMode==="representatives"){
        const btn=document.createElement("button");
        btn.type="button";
        btn.className="text-control";
        btn.setAttribute("aria-expanded",opened.has(family.id));
        btn.textContent=(opened.has(family.id)?"▾ ":"▸ ")+family.name;
        btn.onclick=()=>{if(!opened.delete(family.id))opened.add(family.id);render();};
        familyCell.append(btn);
      }else familyCell.append(text(family.name));
      if(representative)familyCell.append(text("代表","family-badge"));
      const box=document.createElement("details"), label=document.createElement("summary");
      const target=representative||selectedMode==="similar"?nearest:row.info.toRepresentative;
      label.textContent=(representative||selectedMode==="similar"?"最近 ":"与代表 ")+pct(target?.similarity);
      box.append(label);
      for(const neighbor of row.info.neighbors){
        const line=document.createElement("div");
        line.append(link(entries.get(neighbor.version)),text(" · "+pct(neighbor.similarity)));
        line.append(text("收益 "+neighbor.correlation.toFixed(3)+" · 回撤 "+neighbor.drawdown_correlation.toFixed(3)+" · 压力 "+neighbor.stress_correlation.toFixed(3)+" · 重合 "+pct(neighbor.drawdown_overlap)+" · "+neighbor.observations+" 日","family-method"));
        box.append(line);
      }
      const replay = replays[row.version];
      const period = replay ? replay.basis + " " + replay.start_date + " 至 " + replay.last_processed : "无有效年度回放";
      tr.append(familyCell,
        cell(family.asset),
        cell(representative ? family.size : "—"),
        cell(link(row.entry)),
        cell(row.info.origin, "origin-" + row.info.origin),
        cell(box),
        cell(pct(row.entry.historical_cagr_calendar??row.entry.admission?.limits?.["5"]?.cagr??row.entry.historical_cagr)),
        cell(row.entry.historical_mdd == null ? null : pct(Math.abs(row.entry.historical_mdd))),
        cell(pct(forwardValue(row.version, "return"))),
        cell(pct(forwardValue(row.version, "drawdown"))),cell(period));
      rows.append(tr);
    }
    const shown = filtered.length;
    document.getElementById("pan-sim-summary").textContent = `${similarity.total} 个版本 · ${families.length} 个家族 · 显示 ${shown} 行`;
    document.getElementById("pan-sim-note").textContent =
      `家族采用完全连接聚类，同一家族任意两条策略均达到 ≥ ${similarity.threshold.toFixed(2)}。历史相似度由日收益相关性（50%）、回撤轨迹相关性（25%）、压力日收益相关性（15%）和回撤重合度（10%）合成。代表策略按历史年化最高选出，仅供折叠展示，家族内仍可展开比较。历史样本截至 2025-12-31，2026 列统一为年初至各版本截止日的前向回放，登记后模拟另列，回撤为正幅度。目前跨资产持仓与逐笔成交历史格式不一，暂未纳入统一评分。`;
  }
  asset.onchange = mode.onchange = threshold.onchange = render;
  window.addEventListener("hashchange", render);
  render();
})();
