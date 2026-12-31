// 暫時的檢查工具：網址有 ?dbgw 才會跑，列出超出畫面寬度的元素
(function () {
  if (!/dbgw/.test(location.search)) return;
  function check() {
    const W = document.documentElement.clientWidth, out = [];
    document.querySelectorAll("body *").forEach(el => {
      const r = el.getBoundingClientRect();
      if (r.width && (r.right > W + 0.5 || r.left < -0.5)) {
        let p = el.parentElement, clipped = false;
        while (p && p !== document.body) { const o = getComputedStyle(p).overflowX; if (o !== "visible") { clipped = true; break; } p = p.parentElement; }
        if (!clipped) out.push((el.id ? "#" + el.id : el.tagName.toLowerCase() + "." + String(el.className).split(" ").join(".")) + " L" + Math.round(r.left) + " R" + Math.round(r.right));
      }
    });
    let box = document.getElementById("dbgw");
    if (!box) { box = document.createElement("pre"); box.id = "dbgw"; box.style.cssText = "position:fixed;top:60px;left:8px;right:8px;z-index:99;background:#fff;color:#000;font-size:11px;white-space:pre-wrap;max-height:50vh;overflow:auto;border:1px solid red;margin:0;padding:4px"; document.body.appendChild(box); }
    box.textContent = "W=" + W + " scrollW=" + document.documentElement.scrollWidth + " bodyScrollW=" + document.body.scrollWidth + "\n" + out.slice(0, 30).join("\n");
  }
  setInterval(check, 1500);
})();
