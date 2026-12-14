const status = document.getElementById("refresh-status");
const readyMessage = status.textContent;
status.textContent = "正在加载驾驶舱快照…";

function loadScript(path) {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = path;
    script.onload = resolve;
    script.onerror = reject;
    document.head.append(script);
  });
}

try {
  await loadScript("snapshot-core.js");
  const data = window.strategyDashboard;
  for (const [version, curve] of Object.entries(data.forwardCurves)) {
    data.forwards[version].series = curve.map(([date, nav]) => ({date, nav}));
  }
  delete data.forwardCurves;
  const requested = new URLSearchParams(location.search).get("strategy");
  const selected = data.strategies.find(entry => entry.version === requested)
    ?? data.strategies.find(entry => entry.admission?.status === "active") ?? data.strategies[0];

  if (selected) {
    await loadScript("snapshot-details/" + encodeURIComponent(selected.version) + ".js");
    for (const [key, value] of Object.entries(window.cockpitSnapshotDetail)) {
      (data[key] ??= {})[selected.version] = value;
    }
  }
  for (const path of ["dashboard-history-additions.js", "dashboard.js", "workbench.js", "panorama.js", "dedup.js"]) {
    await loadScript(path);
  }
  status.textContent = readyMessage;
} catch (error) {
  console.error(error);
  status.textContent = "快照加载失败，请使用新版浏览器或刷新后重试。";
}
