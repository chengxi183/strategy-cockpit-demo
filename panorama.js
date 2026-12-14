(() => {
  const $ = id => document.getElementById("pan-" + id);
  const batches = published.batches ?? [];
  const tracked = trackedStrategies;
  const all = batches.flatMap(b => b.rows);
  const states = ["冻结","观察","归档","储备","旧储备","归并","淘汰","研究中"];
  const stateNames = {冻结:"当前准入",观察:"指定纳入观察",归档:"冻结归档",储备:"达标储备",旧储备:"原门槛储备",归并:"近似归并",淘汰:"未通过",研究中:"研究中"};
  const colors = {冻结:"#345dba",观察:"#745ab0",归档:"#76717c",储备:"#078574",旧储备:"#9a8a72",归并:"#b48543",淘汰:"#a8b2c2",研究中:"#9784b4"};
  const funds = new Map(tracked.map(e => [e.version,e]));
  const batchByVersion = new Map(batches.flatMap(b => b.rows.filter(r => r.version).map(r => [r.version,b.name])));
  const fmt = n => n == null || !Number.isFinite(n) ? "—" : percent(n);
  const metrics = (label,value,note) => {
    const el=node("div"); el.append(node("span",label),node("strong",value),node("small",note)); return el;
  };
  const count = (rows,state) => rows.filter(r => r.state===state).length;
  const families=[...new Set(tracked.flatMap(e=>e.tags??[]))];
  for (const f of families) $("family").add(new Option(f,f));
  $("intro").textContent="当前跟踪 " + tracked.length + " 个版本，涵盖正式准入及已登记前向跟踪的指定观察版本。";
  const saved=new URL(location.href).searchParams;
  const savedFamily=saved.get("family");
  if(families.includes(savedFamily))$("family").value=savedFamily;
  let sortKey=["cagr","histdd","dd","name","grade"].includes(saved.get("sort"))?saved.get("sort"):"net";
  let ascending=saved.get("asc")==="1", picked=saved.get("observe")||"", paired=saved.get("pair")||"", focusDay=null, plot=null;
  let initialBatch=saved.get("batch");
  let visibleVersions=[];
  const dialog=document.getElementById("version-picker"), query=document.getElementById("picker-query");
  const results=document.getElementById("picker-results");
  let pickerEntries=[], currentVersion="", onPick;
  const methods={filter:"条件排序",agree:"双重确认",tier:"三档分席",sleeve:"双组分席",short:"模型入围再选",
    small:"微盘市值",smallquiet:"小盘低波",smallprofit:"小盘盈利收益率",cash:"微盘经营现金流收益率",
    smallcash:"小盘现金流",smallstable:"小盘低波与流动性",smallsector:"小盘行业分散",
    smallmom:"小盘中期强势",smallhigh:"小盘近高点",smallliq:"小盘流动性",
    size:"规模排序",pull:"小盘回落",blend:"跌幅与模型合成",volume:"缩量与模型合成",anchor:"模型入围长期回撤",
    residual:"模型入围残差跌幅",volstrata:"波动分层",depthstrata:"跌幅分层",lowrisk:"模型入围低波",
    branch:"按触发分支选择",six:"六因子排序",index:"七因子排序",early:"七因子排序",half:"七因子排序",
    joint:"交集筛选",balanced:"均衡排序",cascade:"条件排序",alternating:"交替分席",
    halfpool:"半池筛选",thirdpool:"三分池筛选",coresort:"核心池排序",combine:"等权合成",twosleeves:"双组分席",
    micro:"小盘内筛选",buckets:"分组配额",capacity:"成交额门槛",triple:"三项等权"};
  function facts(e){
    const manifest=published.research?.[e.version], r=manifest?.rules??{};
    const strategy=r.variant??r.selection_policy??"";
    const prefix=strategy.split("_")[0];
    const timing=executionTiming(e);
    const entry=timing.entry||"未登记", exit=timing.exit||"未登记";
    let method=methods[prefix]??"其他选股方法";
    if(!(prefix in methods) && e.version.startsWith("cagr20_") && e.name.includes("·"))method=e.name.split("·").at(-1);
    if(Array.isArray(r.excluded_months)){
      if(strategy.startsWith("wide"))method="市值最小 200 只内排序";
      if(strategy.startsWith("tight"))method="市值最小 80 只内排序";
    }
    if(e.version==="simple_dual_trigger_v1")method="七因子排序";
    if(r["固定排序"]?.["深跌分"])method="深跌 90% · 弱修复 10%";
    return {family:e.tags??[],policy:manifest?entry+" · "+exit:e.stage||"待登记规则",entry,exit,
      method:manifest?method:e.stage||"待登记规则",r,manifest};
  }
  const catalogFacts=new Map(registeredStrategies.map(e=>[e.version,facts(e)]));
  const levels=[["mechanism","family","全部标签"],["policy","policy","全部入场与退出"],["method","method","全部选股方法"]]
    .map(([id,key,label])=>({select:document.getElementById("picker-"+id),key,label}));
  function narrowPicker(){
    let remaining=pickerEntries;
    const path=[];
    for(const {select,key,label} of levels){
      const previous=select.value, counts=new Map();
      for(const e of remaining){
        const value=catalogFacts.get(e.version)[key];
        for (const item of [].concat(value)) counts.set(item,(counts.get(item)??0)+1);
      }
      select.replaceChildren(new Option(label+"（"+remaining.length+"）",""));
      for(const [value,n] of counts)select.add(new Option(value+"（"+n+"）",value));
      if(counts.has(previous))select.value=previous;
      if(select.value){
        path.push(select.value);
        remaining=remaining.filter(e=>[].concat(catalogFacts.get(e.version)[key]).includes(select.value));
      }
    }
    document.getElementById("picker-path").textContent=path.join(" › ")||"当前可选版本";
    return remaining;
  }
  function renderPicker(){
    const terms=query.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const matches=narrowPicker().filter(e=>{
      const text=[e.name,e.version,e.mechanism,batchByVersion.get(e.version),e.stage,e.demo?"演示":""].join(" ").toLowerCase();
      return terms.every(t=>text.includes(t));
    });
    results.replaceChildren();
    for(const e of matches){
      const btn=node("button");
      btn.type="button";
      const current=e.version===currentVersion;
      btn.append(node("strong",e.name),node("span",[e.demo?"演示":e.mechanism,batchByVersion.get(e.version),e.stage,current?"当前选择":""].filter(Boolean).join(" · ")),node("small",e.version));
      btn.setAttribute("aria-pressed",String(current));
      btn.onclick=()=>{dialog.close();onPick(e.version);};
      results.append(btn);
    }
    document.getElementById("picker-count").textContent=matches.length+" / "+pickerEntries.length+" 个版本";
    if(!matches.length)results.append(node("p","没有匹配版本，可缩短关键词或清除搜索。","muted"));
    results.scrollTop=0;
  }
  function chooseVersion(title,entries,current,callback){
    pickerEntries=entries;currentVersion=current;onPick=callback;
    document.getElementById("picker-title").textContent=title;
    for(const {select} of levels)select.value="";
    query.value="";renderPicker();dialog.showModal();query.focus();
  }
  document.getElementById("picker-close").onclick=()=>dialog.close();
  query.oninput=renderPicker;
  for(const [i,level] of levels.entries())level.select.onchange=()=>{
    for(const next of levels.slice(i+1))next.select.value="";
    renderPicker();
  };
  document.getElementById("picker-reset").onclick=()=>{
    for(const {select} of levels)select.value="";
    query.value="";renderPicker();query.focus();
  };
  dialog.addEventListener("keydown",event=>{
    if(event.isComposing)return;
    const options=[...results.querySelectorAll("button")];
    if(!options.length)return;
    const idx=options.indexOf(document.activeElement);
    if(event.key==="Enter" && document.activeElement===query){event.preventDefault();options[0].click();}
    if((idx>=0 || document.activeElement===query) && ["ArrowUp","ArrowDown"].includes(event.key)){
      event.preventDefault();
      const next=idx<0?(event.key==="ArrowUp"?options.length-1:0):Math.min(options.length-1,Math.max(0,idx+(event.key==="ArrowUp"?-1:1)));
      options[next].focus();
    }
  });
  const switcher=document.getElementById("switch-version");
  switcher.textContent=knownStrategy.name;
  switcher.onclick=()=>chooseVersion("切换工作区策略",registeredStrategies.filter(e=>!e.admission || e.observation_only || e.admission.status==="active" || e.version===knownStrategy.version),knownStrategy.version,v=>openStrategy(v));
  for(const family of ["",...families]){
    const btn=node("button",family||"全部标签");btn.type="button";btn.dataset.family=family;
    btn.onclick=()=>{$("family").value=family;compare();};$("family-buttons").append(btn);
  }
  let batch=batches.at(-1);
  const link = (label,url) => { const a=node("a",label); a.href=url; return a; };
  function detail(version,view,label) {
    const url=new URL(location.href);
    url.searchParams.set("strategy",version); url.hash=view;
    const anchor=link(label,url);
    anchor.addEventListener("click",event=>{
      if(!event.ctrlKey && !event.metaKey && !event.shiftKey && location.protocol!=="file:")
        sessionStorage.setItem("strategy-switch",url.search);
    });
    return anchor;
  }
  const quantile=(sorted,q)=>{
    const p=(sorted.length-1)*q, i=Math.floor(p);
    return sorted[i]+(sorted[Math.ceil(p)]-sorted[i])*(p-i);
  };
  function renderRules(){
    $("rules").hidden=!paired;
    if(!paired)return;
    const pair=[funds.get(picked),funds.get(paired)];
    $("rule-left").textContent=pair[0].name;$("rule-right").textContent=pair[1].name;
    const fields=pair.map(e=>{
      const {family,entry,exit,method,r,manifest}=catalogFacts.get(e.version);
      return [family.join("、"),entry,exit,method,e.hypothesis??published.profiles?.[e.version]?.sop?.[0],r.selection_count,
        r.position_cap_weak==null?null:fmt(r.position_cap_weak),r.position_cap_other==null?null:fmt(r.position_cap_other),
        r.buy_limit_buffer==null?null:fmt(r.buy_limit_buffer),manifest?.registered_on];
    });
    const labels=["策略标签","入场条件","计划退出时点","选股方法","登记假设与选股说明","选股席位","弱市仓位上限","常态仓位上限","买入限价上浮","冻结日期"];
    const body=$("rule-rows");body.replaceChildren();
    labels.forEach((label,i)=>{
      const [left,right]=fields.map(values=>values[i]??"未登记");
      if(left!==right || !$("diff-only").checked)addRow(body,[label,left,right]);
    });
    if(!body.rows.length)addRow(body,["上述登记项目均相同"]);
  }
  $("diff-only").onchange=renderRules;
  if(["20","60"].includes(saved.get("window")))$("window").value=saved.get("window");
  $("window").onchange=compare;
  function compare(){
    const mechanismPool=tracked.filter(e=>!$("family").value || e.tags?.includes($("family").value));
    const priorBatch=initialBatch??$("filter-batch").value;
    initialBatch=null;
    $("filter-batch").replaceChildren(new Option("全部冻结批次",""));
    for(const b of batches){
      const n=mechanismPool.filter(e=>batchByVersion.get(e.version)===b.name).length;
      if(n)$("filter-batch").add(new Option(b.name+"（"+n+"）",b.name));
    }
    if([...$("filter-batch").options].some(o=>o.value===priorBatch))$("filter-batch").value=priorBatch;
    for(const btn of $("family-buttons").children)btn.setAttribute("aria-pressed",String(btn.dataset.family===$("family").value));
    const pool=tracked.filter(e=>(!$("family").value || e.tags?.includes($("family").value)) &&
      (!$("filter-batch").value || batchByVersion.get(e.version)===$("filter-batch").value));
    const source=published.forwards;
    const valid=new Map();
    for(const e of pool){
      const s=source?.[e.version];
      if(e.lifecycle?.label && e.lifecycle.label!=="待补数据" && s?.market_sessions>0 && s.series?.length>1)
        valid.set(e.version,new Map(s.series.map(p=>[p.date,p.nav])));
    }
    const maps=[...valid.values()];
    const commonDates=maps.length?[...maps[0].keys()].filter(d=>maps.every(m=>m.has(d))).sort():[];
    const limit=$("window").value;
    const dates=limit==="all"?commonDates:commonDates.slice(-(Number(limit)+1));
    const series=new Map();
    if(dates.length>1){
      for(const [v,points] of valid){
        const initial=points.get(dates[0]);
        series.set(v,dates.map(d=>points.get(d)/initial-1));
      }
    }
    const endValues=[...series.values()].map(a=>a.at(-1)).sort((a,b)=>a-b);
    const median=endValues.length?quantile(endValues,.5):null;
    $("metrics").replaceChildren(metrics("当前跟踪版本",tracked.length+" 个",families.length+" 个策略标签"),
      metrics("冻结归档",count(all,"归档")+" 个","原版本、实验及账本可查"),
      metrics("所选范围盈利",endValues.length?endValues.filter(v=>v>0).length+" / "+endValues.length:"—","2026 年前向追踪"),
      metrics("区间收益中位数",fmt(median),endValues.length?"共同区间累计扣费收益":"等待可比交易日"));
    $("period").textContent=dates.length>1?dates[0]+" 至 "+dates.at(-1)+"　·　"+(dates.length-1)+" 个共同收益观测日　·　可比 "+series.size+" / "+pool.length+" 个版本。累计收益按共同起点归一，回撤按收盘净值计算。":
        "目前没有可比较的共同交易区间。";
    $("sample-note").textContent= "2026 年首个交易日起连续追踪。图表按共同日期比较，策略分级依据各版本已核验的全期净值。";
    visibleVersions=pool;
    if(!pool.some(e=>e.version===picked))picked=pool[0]?.version??"";
    if(!pool.some(e=>e.version===paired) || paired===picked)paired="";
    if(!document.getElementById("panorama").hidden){
      const url=new URL(location.href);
      for(const [name,v] of Object.entries({family:$("family").value,batch:$("filter-batch").value,
        observe:picked===pool[0]?.version?"":picked,pair:paired,ledger:"",
        sort:sortKey==="net"?"":sortKey,asc:ascending?"1":"",window:limit==="all"?"":limit})){
        if(v)url.searchParams.set(name,v);else url.searchParams.delete(name);
      }
      if(url.href!==location.href)history.replaceState(history.state,"",url);
    }
    $("pick").disabled=!pool.length;$("pair").disabled=pool.length<2;
    $("pick").textContent=funds.get(picked)?.name??"暂无可选策略";
    $("pair").textContent=funds.get(paired)?.name??"选择对照策略";
    $("clear-pair").hidden=!paired;
    renderRules();
    const historyPeriods=new Set(pool.map(e=>e.historical_sample?.join(" 至 ")).filter(Boolean));
    $("history-period").textContent=historyPeriods.size===1?"历史回测 "+[...historyPeriods][0]+" · 九个自然年扣费 CAGR 及收盘最大回撤":"各版本历史样本见开发记录";
    const ordered=pool.map(e=>{
      const arr=series.get(e.version); let dd=null;
      if(arr){let peak=1;dd=0;for(const r of arr){peak=Math.max(peak,1+r);dd=Math.max(dd,1-(1+r)/peak);}}
      const cagr=e.admission?.limits?.["5"]?.cagr ?? e.historical_cagr ?? null;
      return {e,name:e.name,grade:e.lifecycle?.label ?? source?.[e.version]?.status,net:arr?.at(-1),dd,cagr,histdd:e.historical_mdd==null?null:Math.abs(e.historical_mdd),s:source?.[e.version]};
    }).sort((a,b)=>{
      const left=a[sortKey],right=b[sortKey];
      if(left==null || right==null)return Number(left==null)-Number(right==null);
      return (ascending?1:-1)*(typeof left==="string"?compareNames.compare(left,right):left-right);
    });
    document.querySelectorAll("[data-order]").forEach(btn=>btn.parentElement.setAttribute("aria-sort",btn.dataset.order===sortKey?(ascending?"ascending":"descending"):"none"));
    $("list-title").textContent="策略收益明细 · "+pool.length+" 个版本";
    $("rows").replaceChildren();
    for(const {e,net,dd,s,cagr} of ordered){
      const cell=node("div"); cell.append(detail(e.version,"review",e.name),node("small",batchByVersion.get(e.version)));
      const status=!s?"待接入":s.status==="DATA_BLOCKED"?"数据阻塞":s.market_sessions===0?"等待首个交易日":statusText(s.status);
      const statusCell=node("div",e.lifecycle?.label ?? status);
      statusCell.title=e.lifecycle?.reason ?? "";
      if(s?.last_processed && s.market_sessions > 0){
        const lag=e.lifecycle?.data_lag_sessions;
        statusCell.append(node("small","截至 "+s.last_processed+(lag>0?` · 滞后 ${lag} 个交易日`:""),"family-method"));
      }
      if(s?.market_sessions>0 && s.max_drawdown!=null && Math.abs(s.max_drawdown)>e.admission.max_mdd){
        statusCell.append(node("small","全账本回撤 "+fmt(Math.abs(s.max_drawdown))+"，超过历史评审参考线","family-method risk-flag"));
      }
      addRow($("rows"),[cell,fmt(cagr),fmt(e.historical_mdd==null?null:Math.abs(e.historical_mdd)),fmt(net),fmt(dd),statusCell]);
      if(e.version===picked || e.version===paired)$("rows").lastElementChild.classList.add(e.version===picked?"observed-row":"paired-row");
    }
    const points=dates.length>1?dates.map((date,i)=>{
      const set=[...series.values()].map(line=>line[i]).sort((a,b)=>a-b);
      return {lo:quantile(set,.1),mid:quantile(set,.5),hi:quantile(set,.9)};
    }):[];
    plot={dates,series,points};
    focusDay=null;
    $("chart").hidden=!points.length;
    $("empty").hidden=!!points.length;
    $("empty").textContent=!pool.length?"当前筛选范围没有冻结版本。":
      "暂无可比的共同收益区间，可查看下方账本状态。";
    $("legend").replaceChildren();
    if(points.length){
      [["individual","各版本"],["band","逐日横截面 P10–P90"],["median","逐日中位数"],["chosen",series.has(picked)&&funds.get(picked)?.name],["paired",series.has(paired)&&funds.get(paired)?.name]].forEach(([css,label])=>{
        if(label){const tag=node("span",label);tag.className=css;$("legend").append(tag);}
      });
    }
    drawChart();
  }
  function drawChart(){
    const canvas=$("chart"), ctx=canvas.getContext("2d"), width=canvas.clientWidth,height=canvas.clientHeight;
    $("point").textContent="";
    if(!width || !plot?.points.length)return;
    const ratio=window.devicePixelRatio||1; canvas.width=Math.round(width*ratio); canvas.height=Math.round(height*ratio);
    ctx.setTransform(ratio,0,0,ratio,0,0);
    const {dates,points,series}=plot;
    const bounds=[...series.values()].map(a=>[Math.min(...a),Math.max(...a)]);
    const low=Math.min(-.005,...bounds.map(a=>a[0])), high=Math.max(.005,...bounds.map(a=>a[1]));
    const left=50,right=width-12,top=14,bottom=height-28;
    const x=i=>left+i*(right-left)/(dates.length-1), y=v=>bottom-(v-low)/(high-low)*(bottom-top);
    ctx.font="11px Consolas, monospace";ctx.fillStyle="#52627b";
    for(let j=0;j<=4;j++){
      const v=low+(high-low)*j/4;ctx.strokeStyle="#dce4ed";ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(left,y(v));ctx.lineTo(right,y(v));ctx.stroke();ctx.fillText((100*v).toFixed(1)+"%",2,y(v)+4);
    }
    const axisCount=width<500?3:6;
    for(let j=0;j<axisCount;j++){
      const i=Math.round(j*(dates.length-1)/(axisCount-1));ctx.textAlign=j===0?"left":j===axisCount-1?"right":"center";ctx.fillText(dates[i].slice(5),x(i),height-7);
    }
    ctx.textAlign="left";
    function line(values,color,thickness){ctx.beginPath();values.forEach((v,i)=>i?ctx.lineTo(x(i),y(v)):ctx.moveTo(x(i),y(v)));ctx.strokeStyle=color;ctx.lineWidth=thickness;ctx.stroke();}
    for(const arr of series.values())line(arr,"rgba(98,125,165,.13)",1);
    ctx.beginPath();points.forEach((p,i)=>i?ctx.lineTo(x(i),y(p.hi)):ctx.moveTo(x(i),y(p.hi)));
    for(let i=points.length-1;i>=0;i--)ctx.lineTo(x(i),y(points[i].lo));
    ctx.closePath();ctx.fillStyle="rgba(48,105,174,.16)";ctx.fill();
    line(points.map(p=>p.mid),"#315d9c",2.2);
    const selected=series.get(picked);
    if(selected)line(selected,"#a85118",2.5);
    const comparator=series.get(paired);
    if(comparator){ctx.setLineDash([6,3]);line(comparator,"#047e74",2.5);ctx.setLineDash([]);}
    const idx=focusDay??dates.length-1;
    if(focusDay!=null){ctx.strokeStyle="#69778e";ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(x(idx),top);ctx.lineTo(x(idx),bottom);ctx.stroke();}
    $("point").textContent=[dates[idx],"中位数 "+fmt(points[idx].mid),selected?funds.get(picked).name+" "+fmt(selected[idx]):"",
      comparator?funds.get(paired).name+" "+fmt(comparator[idx]):"",selected&&comparator?"观察减对照 "+difference(selected[idx]-comparator[idx]):""].filter(Boolean).join("　·　");
  }
  $("chart").onpointermove=e=>{
    if(!plot?.points.length)return;
    const c=$("chart"),frac=(e.clientX-c.getBoundingClientRect().left-50)/(c.clientWidth-62);
    focusDay=Math.round(Math.max(0,Math.min(1,frac))*(plot.dates.length-1));drawChart();
  };
  $("chart").onpointerleave=()=>{focusDay=null;drawChart();};
  $("chart").onkeydown=e=>{
    if(!["ArrowLeft","ArrowRight"].includes(e.key)||!plot?.points.length)return;
    e.preventDefault();focusDay=Math.max(0,Math.min(plot.dates.length-1,(focusDay??plot.dates.length-1)+(e.key==="ArrowLeft"?-1:1)));drawChart();
  };
  const candidateOrder = tableOrder("pan-candidates",["name",r=>stateNames[r.state],"cagr",
    r=>r.mdd==null?null:Math.abs(r.mdd),"neighbor","control","reason"],[0,1,3,6],candidateRows);
  function candidateRows(){
    $("candidates").replaceChildren();
    const query=$("search").value.trim().toLowerCase();
    const filtered=batch.rows.filter(r=>(!$("outcome").value||r.state===$("outcome").value) &&
      [r.name,r.version,r.family,r.reason].join(" ").toLowerCase().includes(query));
    for(const r of filtered.sort(candidateOrder.compare)){
      const title=node("div");title.append(r.version?detail(r.version,"review",r.name):node("strong",r.name),node("small",r.family));
      addRow($("candidates"),[title,stateNames[r.state],fmt(r.cagr),fmt(r.mdd==null?null:Math.abs(r.mdd)),fmt(r.neighbor),fmt(r.control),r.reason||"—"]);
    }
    if(!filtered.length)addRow($("candidates"),["没有匹配的候选"]);
  }
  function development(){
    $("batches").replaceChildren();
    for(const b of batches){
      const button=node("button");button.type="button";button.setAttribute("aria-pressed",b===batch);
      button.append(node("strong",funds.get(b.name)?.name ?? b.name),node("small",b.rows.length+" 项 · "+count(b.rows,"冻结")+" 当前准入"));
      const bar=node("div",null,"pan-track");
      for(const st of states){const n=count(b.rows,st);if(n){const part=node("i");part.style.flex=String(n);part.style.background=colors[st];part.title=stateNames[st]+" "+n;bar.append(part);}}
      button.append(bar);button.onclick=()=>{batch=b;$("search").value="";development();};$("batches").append(button);
    }
    if(!batch)return;
    $("batch-title").textContent=batch.name;$("batch-stats").textContent=states.filter(s=>count(batch.rows,s)).map(s=>stateNames[s]+" "+count(batch.rows,s)).join("　·　");
    $("evidence").replaceChildren();if(batch.report)$("evidence").append(link("研究报告 ↗",batch.report));
    if(batch.source && batch.source!==batch.report)$("evidence").append(link("候选底表 ↗",batch.source));
    $("outcome").replaceChildren(new Option("全部结论",""));
    for(const s of states)if(count(batch.rows,s))$("outcome").add(new Option(stateNames[s]+" ("+count(batch.rows,s)+")",s));
    candidateRows();
  }
  $("pick").onclick=()=>chooseVersion("选择观察策略",visibleVersions,picked,v=>{if(v===paired)paired=picked;picked=v;compare();});
  $("pair").onclick=()=>chooseVersion("选择对照策略",visibleVersions.filter(e=>e.version!==picked),paired,v=>{paired=v;compare();});
  $("clear-pair").onclick=()=>{paired="";compare();};
  $("family").onchange=$("filter-batch").onchange=compare;
  const head = $("rows").closest("table").tHead.rows[0];
  for(const [i,key] of [[0,"name"],[5,"grade"]]){
    const th=head.cells[i],btn=node("button",th.textContent);
    btn.type="button";btn.dataset.order=key;th.replaceChildren(btn);
  }
  for(const btn of document.querySelectorAll("[data-order]"))btn.onclick=()=>{
    const next=btn.dataset.order;
    ascending=sortKey===next?!ascending:["dd","histdd","name","grade"].includes(next);sortKey=next;compare();
  };
  $("search").oninput=$("outcome").onchange=candidateRows;
  document.getElementById("jump-batches").onclick=()=>$("development").scrollIntoView({block:"start"});
  new ResizeObserver(drawChart).observe($("chart").parentElement);
  compare();development();
})();
