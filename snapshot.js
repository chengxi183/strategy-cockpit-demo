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
  const parts = await Promise.all(["snapshot-1.bin", "snapshot-2.bin", "snapshot-3.bin", "snapshot-4.bin", "snapshot-5.bin"].map(async path => {
    const response = await fetch(path);
    if (!response.ok) throw new Error(String(response.status));
    return response.arrayBuffer();
  }));
  const stream = new Blob(parts).stream().pipeThrough(new DecompressionStream("gzip"));
  window.strategyDashboard = await new Response(stream).json();
  for (const path of ["dashboard-history-additions.js", "dashboard.js", "workbench.js", "panorama.js", "dedup.js"]) {
    await loadScript(path);
  }
  status.textContent = readyMessage;
} catch (error) {
  console.error(error);
  status.textContent = "快照加载失败，请使用新版浏览器或刷新后重试。";
}
