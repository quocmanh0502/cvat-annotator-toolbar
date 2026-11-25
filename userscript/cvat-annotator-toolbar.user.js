// ==UserScript==
// @name         CVAT Annotator Toolbar
// @description  Thanh công cụ trên CVAT: point cloud 3D "Điểm trắng" (tắt vertexColors, màu #FFFFFF) + "Cỡ điểm ×" + "Vòng bán kính" quanh tâm lidar, và "Lên backlog". Lên backlog cần chạy python server/server.py (xem README)
// @match        http://localhost:8080/*
// @match        https://cvat.edufun.ai/*
// @run-at       document-start
// @grant        GM_xmlhttpRequest
// @connect      127.0.0.1
// ==/UserScript==
(function () {
  const SERVER = "http://127.0.0.1:5055";
  const ORANGE = "#ff8a3d", INK = "#14213d";
  // ---------- 1. Điểm trắng: chạy TRONG TRANG (cùng "thế giới" JS với three.js của CVAT).
  // Tampermonkey MV3 chạy userscript có @grant ở thế giới tách biệt: gắn hook từ đây thì three.js không thấy.
  // Nên chèn hàm pageMain vào trang bằng <script>; hai bên nói chuyện qua thuộc tính trên <html> (DOM thì dùng chung):
  //   data-cat-white="1|0"  (userscript -> trang: bật/tắt)     data-cat-points="<n>"  (trang -> userscript: số đám điểm)
  function pageMain() {
    const root = document.documentElement;
    const WHITE = 0xffffff;
    const scenes = [];                                   // WeakRef: scene của job cũ được dọn, không giữ bộ nhớ
    // three.js tự báo mỗi Scene mới tạo qua window.__THREE_DEVTOOLS__ ("observe"); chỉ đọc nhờ hook này, không sửa code CVAT
    const hook = window.__THREE_DEVTOOLS__ || new EventTarget();
    hook.addEventListener("observe", (ev) => { const o = ev.detail; if (o && o.isScene) scenes.push(new WeakRef(o)); });
    window.__THREE_DEVTOOLS__ = hook;
    // Bật: vertexColors=false + màu #FFFFFF. Tắt: trả lại đúng giá trị gốc. Chỉ needsUpdate khi có đổi
    // (đổi vertexColors buộc biên dịch lại shader; làm mỗi 0,5 giây sẽ giật).
    function applyWhite(on) {
      let points = 0;
      for (const ref of scenes) {
        const sc = ref.deref();
        if (!sc) continue;
        sc.traverse((obj) => {
          if (!obj.isPoints || !obj.material || obj.userData.catRing) return;   // vòng bán kính: giữ màu riêng
          points++;
          rings(obj);
          for (const m of [].concat(obj.material)) {
            if (!m.color) continue;
            if (on) {
              if (!m.userData.catOrig) m.userData.catOrig = { vc: m.vertexColors, color: m.color.getHex() };
              if (m.vertexColors !== false || m.color.getHex() !== WHITE) {
                m.vertexColors = false; m.color.setHex(WHITE); m.needsUpdate = true;
              }
            } else if (m.userData.catOrig) {
              m.vertexColors = m.userData.catOrig.vc; m.color.setHex(m.userData.catOrig.color); m.needsUpdate = true;
              delete m.userData.catOrig;
            }
          }
        });
      }
      return points;
    }
    window.__catApplyWhite = applyWhite;  // Console: __catApplyWhite(true) -> số đám điểm đã xử lý

    // Vòng bán kính quanh tâm lidar (guideline: chỉ vẽ object trong 30/40/50 m). Vòng là CON của đám điểm của frame:
    // cùng hệ toạ độ lidar (tâm = gốc 0,0,0), tự mất/tạo lại khi đổi frame. three.js nằm trong bundle nén của CVAT nên
    // mượn constructor (Points, BufferGeometry, BufferAttribute, PointsMaterial) từ chính đám điểm đó.
    const RING_COLORS = [0x2fbf71, 0xff8a3d, 0xe5484d, 0x8b5cf6];   // theo bán kính tăng dần: xanh lá, cam, đỏ, tím
    function rings(points) {
      const want = root.dataset.catRings === "1"
        ? (root.dataset.catRadii || "").split(",").map(Number).filter((r) => r > 0 && r <= 500).sort((a, b) => a - b) : [];
      const key = want.join(",");
      const old = points.children.filter((c) => c.userData.catRing);
      if (old.length && old[0].userData.catRing === key) return;          // đã vẽ đúng bộ bán kính này
      for (const c of old) { points.remove(c); c.geometry.dispose(); c.material.dispose(); }
      if (!want.length) return;
      const pos = points.geometry.getAttribute("position");
      if (!pos || !pos.count) return;
      // độ cao mặt đất ≈ phân vị 5% của z (lidar thường cao hơn mặt đất ~1,5-2 m)
      const step = Math.max(1, Math.floor(pos.count / 5000)), zs = [];
      for (let i = 0; i < pos.count; i += step) { const z = pos.getZ(i); if (Number.isFinite(z)) zs.push(z); }
      zs.sort((a, b) => a - b);
      const z0 = zs.length ? zs[Math.floor(zs.length * 0.05)] : 0;
      const Pts = points.constructor, Geo = points.geometry.constructor, Attr = pos.constructor;
      const Mat = [].concat(points.material)[0].constructor;
      want.forEach((r, k) => {
        const n = Math.ceil((2 * Math.PI * r) / 0.1);                       // một điểm mỗi 10 cm: nhìn như nét liền
        const arr = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) {
          const a = (2 * Math.PI * i) / n;
          arr[3 * i] = r * Math.cos(a); arr[3 * i + 1] = r * Math.sin(a); arr[3 * i + 2] = z0;
        }
        const geo = new Geo();
        geo.setAttribute("position", new Attr(arr, 3));
        const mat = new Mat({ size: 2, sizeAttenuation: false, color: RING_COLORS[Math.min(k, RING_COLORS.length - 1)] });
        const ring = new Pts(geo, mat);
        ring.userData.catRing = key;
        ring.raycast = () => {};                                            // CVAT click/chọn không trúng vòng
        points.add(ring);
      });
    }

    // Cỡ điểm (tích hợp từ "CVAT point cloud boost"): nhân gl_PointSize trong shader điểm của three.js với uniform uCatMul.
    // Phải patch WebGL TRƯỚC khi CVAT biên dịch shader -> chạy từ document-start.
    let mul = parseFloat(root.dataset.catSize) || 1;
    function patchGL(proto) {
      const origSource = proto.shaderSource;
      proto.shaderSource = function (shader, src) {
        if (typeof src === "string" && /gl_PointSize\s*=\s*size\s*;/.test(src) && !/uCatMul/.test(src)) {
          src = src.replace(/void\s+main\s*\(/, "uniform float uCatMul;\nvoid main(")
            .replace(/gl_PointSize\s*=\s*size\s*;/, "gl_PointSize = size * uCatMul;");
          root.dataset.catSizePatched = "1";
          console.log("[cvat-toolbar] đã patch shader điểm (cỡ điểm)");
        }
        return origSource.call(this, shader, src);
      };
      // uniform chưa đặt = 0 -> điểm biến mất, nên đặt trước MỌI kiểu vẽ điểm (bản gốc chỉ có drawArrays)
      const locs = new WeakMap();
      const setMul = (gl) => {
        const prog = gl.getParameter(gl.CURRENT_PROGRAM);
        if (!prog) return;
        let loc = locs.get(prog);
        if (loc === undefined) { loc = gl.getUniformLocation(prog, "uCatMul") || false; locs.set(prog, loc); }
        if (loc) gl.uniform1f(loc, mul);
      };
      for (const name of ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced"]) {
        const orig = proto[name];
        if (typeof orig !== "function") continue;
        proto[name] = function (mode, ...rest) {
          if (mode === this.POINTS) setMul(this);
          return orig.call(this, mode, ...rest);
        };
      }
    }
    if (window.WebGLRenderingContext) patchGL(window.WebGLRenderingContext.prototype);
    if (window.WebGL2RenderingContext) patchGL(window.WebGL2RenderingContext.prototype);

    // CVAT tạo đám điểm mới mỗi lần đổi frame -> áp lại định kỳ; đọc cỡ điểm mới nhất từ thanh trượt
    setInterval(() => {
      mul = parseFloat(root.dataset.catSize) || 1;
      root.dataset.catPoints = String(applyWhite(root.dataset.catWhite === "1"));
    }, 500);
  }
  // báo cỡ điểm đã nhớ NGAY từ đầu, để những lần vẽ đầu tiên đã dùng đúng cỡ
  try { document.documentElement.dataset.catSize = localStorage.getItem("cvat_toolbar_point_size") || "3"; } catch (e) { document.documentElement.dataset.catSize = "3"; }
  try { document.documentElement.dataset.catRadii = localStorage.getItem("cvat_toolbar_radii") || "30,40,50"; } catch (e) { document.documentElement.dataset.catRadii = "30,40,50"; }
  const s = document.createElement("script");
  s.textContent = `(${pageMain.toString()})();`;
  (document.head || document.documentElement).appendChild(s);   // chạy ngay, trước bundle của CVAT (@run-at document-start)
  s.remove();

  // ---------- tiện ích
  const store = {  // nhớ lựa chọn; trình duyệt chặn bộ nhớ thì vẫn chạy, chỉ không nhớ
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* bỏ qua */ } },
  };
  const where = () => {
    const m = location.pathname.match(/\/tasks\/(\d+)(?:\/jobs\/(\d+))?/);
    return m ? { task: m[1], job: m[2] || null } : null;
  };
  const currentFrame = () => {  // ô số frame trên thanh player của CVAT; dự phòng: ?frame= trên URL
    const inp = document.querySelector(".cvat-player-frame-selector input");
    const v = inp ? parseInt(inp.value, 10) : NaN;
    if (Number.isInteger(v)) return v;
    const u = parseInt(new URLSearchParams(location.search).get("frame"), 10);
    return Number.isInteger(u) ? u : null;
  };
  // GM_xmlhttpRequest của Tampermonkey: gọi được server local cả từ trang https (fetch thường bị chặn mixed content / mạng nội bộ)
  function call(method, path, body) {
    return new Promise((resolve, reject) => GM_xmlhttpRequest({
      method, url: SERVER + path,
      headers: body === undefined ? {} : { "Content-Type": "text/plain" },
      data: body === undefined ? undefined : JSON.stringify(body),
      timeout: 600000,
      onload: (res) => {
        let r;
        try { r = JSON.parse(res.responseText); } catch (e) { return reject(new Error("server trả về không phải JSON")); }
        r.error ? reject(new Error(r.error)) : resolve(r);
      },
      onerror: () => reject(new Error("không gọi được server " + SERVER)),
      ontimeout: () => reject(new Error("server quá thời gian")),
    }));
  }
  async function cvatUsername() {  // hỏi chính trang CVAT đang mở "tôi là ai" bằng phiên đăng nhập của trình duyệt
    try {
      const r = await fetch(location.origin + "/api/users/self", { credentials: "include" });
      return r.ok ? (await r.json()).username : null;
    } catch (e) { return null; }
  }
  async function cvatImageName(task, frame) {  // tên file ảnh của frame (vd. week2-human-pose/G02/G02_124.jpg) để ghi mục "Ảnh"
    if (!task || frame === null) return "";
    try {
      const r = await fetch(`${location.origin}/api/tasks/${task}/data/meta`, { credentials: "include" });
      if (!r.ok) return "";
      const m = await r.json();
      const step = parseInt(((m.frame_filter || "").match(/step=(\d+)/) || [])[1] || "1", 10);
      const f = m.frames[Math.round((frame - (m.start_frame || 0)) / step)];
      return f ? f.name : "";
    } catch (e) { return ""; }
  }
  const el = (tag, css, text) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (text) e.textContent = text; return e; };
  const btnCss = `padding:8px 14px;border:0;border-radius:6px;font-weight:600;cursor:pointer;background:${ORANGE};color:${INK}`;

  // ---------- thanh công cụ (chờ trang có <body>: script chạy từ document-start)
  function buildUI() {
    const bar = el("div");
    // Gắn vào thanh tiêu đề CVAT, ngay trước icon GitHub (đầu .cvat-right-header, có ở cả CVAT 2.76 và 2.82).
    // CVAT có thể vẽ lại header khi chuyển trang -> kiểm tra & gắn lại định kỳ; trang không có header thì nổi ở góc phải dưới.
    const DOCKED = `display:flex;gap:10px;align-items:center;margin-right:16px;padding:4px 10px;background:#fffdf8;
      border:1px solid #d9d4c7;border-radius:8px;font:13px Arial,sans-serif;color:${INK};white-space:nowrap;line-height:normal`;
    const FLOATING = `position:fixed;right:16px;bottom:16px;z-index:9999;display:flex;gap:8px;align-items:center;
      background:#fffdf8;border:1px solid #d9d4c7;border-radius:10px;padding:8px 10px;box-shadow:0 4px 14px rgba(0,0,0,.15);
      font:13px Arial,sans-serif;color:${INK}`;
    function mount() {
      const host = document.querySelector(".cvat-right-header");
      if (host) {
        if (bar.parentNode !== host || host.firstChild !== bar) { bar.style.cssText = DOCKED; host.prepend(bar); }
      } else if (bar.parentNode !== document.body) {
        bar.style.cssText = FLOATING; document.body.appendChild(bar);
      }
    }
    const whiteLbl = el("label", "display:none;align-items:center;gap:4px;cursor:pointer");
    whiteLbl.title = "Point cloud 3D: tắt màu riêng từng điểm (vertexColors) và tô toàn bộ điểm màu trắng #FFFFFF";
    const whiteChk = el("input");
    whiteChk.type = "checkbox";
    whiteChk.checked = store.get("cvat_toolbar_white_points") === "1";
    whiteLbl.append(whiteChk, document.createTextNode("Điểm trắng"));
    // thanh trượt cỡ điểm: 1 = cỡ gốc của CVAT
    const sizeLbl = el("label", "display:none;align-items:center;gap:4px");
    sizeLbl.title = "Phóng to điểm của point cloud 3D (1 = cỡ gốc). Chỉ đổi cách hiển thị, không đổi dữ liệu";
    const sizeIn = el("input", "width:90px");
    sizeIn.type = "range"; sizeIn.min = "1"; sizeIn.max = "10"; sizeIn.step = "0.5";
    sizeIn.value = document.documentElement.dataset.catSize || "3";
    const sizeVal = el("span", "min-width:24px", sizeIn.value);
    sizeIn.oninput = () => {
      sizeVal.textContent = sizeIn.value;
      document.documentElement.dataset.catSize = sizeIn.value;
      store.set("cvat_toolbar_point_size", sizeIn.value);
    };
    sizeLbl.append(document.createTextNode("Cỡ điểm ×"), sizeIn, sizeVal);
    // vòng bán kính quanh tâm lidar (m), màu theo thứ tự: xanh lá < cam < đỏ (< tím)
    const ringLbl = el("label", "display:none;align-items:center;gap:4px;cursor:pointer");
    ringLbl.title = "Vẽ vòng bán kính quanh tâm lidar (mét, trên mặt đất). Màu theo bán kính tăng dần: xanh lá, cam, đỏ";
    const ringChk = el("input");
    ringChk.type = "checkbox";
    ringChk.checked = store.get("cvat_toolbar_rings") === "1";
    const ringIn = el("input", "width:70px;padding:1px 4px;font:12px Arial,sans-serif;border:1px solid #cfc9ba;border-radius:4px");
    ringIn.value = document.documentElement.dataset.catRadii || "30,40,50";
    const legend = el("span", "font-weight:600");
    const COLORS = ["#2fbf71", "#ff8a3d", "#e5484d", "#8b5cf6"];
    const drawLegend = () => {
      legend.textContent = "";
      ringIn.value.split(",").map(Number).filter((r) => r > 0).sort((a, b) => a - b)
        .forEach((r, k) => legend.append(el("span", `color:${COLORS[Math.min(k, 3)]};margin-left:3px`, `●${r}`)));
    };
    ringIn.onchange = () => {
      const v = ringIn.value.split(",").map((s) => Number(s.trim())).filter((r) => r > 0 && r <= 500);
      ringIn.value = v.length ? v.join(",") : "30,40,50";
      document.documentElement.dataset.catRadii = ringIn.value;
      store.set("cvat_toolbar_radii", ringIn.value);
      drawLegend();
    };
    ringIn.onclick = (e) => e.preventDefault();   // gõ vào ô không làm bật/tắt checkbox của label
    ringLbl.append(ringChk, document.createTextNode("Vòng (m)"), ringIn, legend);
    drawLegend();
    const blBtn = el("button", btnCss.replace(ORANGE, INK).replace(`color:${INK}`, "color:#fff"), "Lên backlog");
    blBtn.style.padding = "6px 12px";            // vừa chiều cao thanh tiêu đề
    bar.append(whiteLbl, sizeLbl, ringLbl, blBtn);
    mount();
    setInterval(mount, 500);

    // báo trạng thái cho phần chạy trong trang; checkbox chỉ hiện khi trang đang có point cloud 3D
    const root = document.documentElement;
    const sync = () => {
      root.dataset.catWhite = whiteChk.checked ? "1" : "0";
      root.dataset.catRings = ringChk.checked ? "1" : "0";
    };
    whiteChk.onchange = () => { store.set("cvat_toolbar_white_points", whiteChk.checked ? "1" : "0"); sync(); };
    ringChk.onchange = () => { store.set("cvat_toolbar_rings", ringChk.checked ? "1" : "0"); sync(); };
    sync();
    setInterval(() => {
      const has3d = Number(root.dataset.catPoints) > 0;
      for (const l of [whiteLbl, sizeLbl, ringLbl]) l.style.display = has3d ? "flex" : "none";
    }, 500);

    blBtn.onclick = () => openBacklog();
  }
  if (document.body) buildUI(); else document.addEventListener("DOMContentLoaded", buildUI);

  // ---------- Lên backlog: viết tự do -> AI soạn theo mẫu -> người sửa/duyệt -> kiểm tra quy tắc -> pull/commit/push
  let pop = null;
  const closePop = () => { if (pop) { pop.remove(); pop = null; } };
  const LOAI = ["Guideline chưa nói tới", "Guideline mơ hồ", "Guideline mâu thuẫn", "Pain point công cụ", "Chờ đối chiếu guideline"];
  const inCss = "width:100%;box-sizing:border-box;padding:6px;font:13px Arial,sans-serif;border:1px solid #cfc9ba;border-radius:6px";
  function openBacklog() {
    closePop();
    const w = where(), frame = w && w.job ? currentFrame() : null;
    // mở ngay dưới thanh tiêu đề (thanh công cụ nằm trên đó); trang không có header thì mở trên góc phải dưới như cũ
    const header = document.querySelector(".cvat-header");
    const place = header ? `top:${Math.round(header.getBoundingClientRect().bottom) + 8}px` : "bottom:72px";
    pop = el("div", `position:fixed;right:16px;${place};z-index:10000;width:520px;max-height:80vh;overflow:auto;background:#fffdf8;
      border:1px solid #d9d4c7;border-radius:10px;padding:16px;box-shadow:0 6px 20px rgba(0,0,0,.2);font:13px Arial,sans-serif;
      color:${INK};display:flex;flex-direction:column;gap:8px`);
    const field = (label, node) => { pop.append(el("b", "margin-top:4px", label), node); return node; };
    const ta = (rows) => { const t = el("textarea", inCss); t.rows = rows; return t; };
    const inp = () => el("input", inCss);
    const sel = (opts) => { const s = el("select", inCss); opts.forEach(([v, t]) => { const o = el("option", "", t); o.value = v; s.append(o); }); return s; };

    pop.append(el("b", "font-size:15px", "Lên problem backlog"));
    pop.append(el("div", "color:#5a6372", w && w.job ? `Link tự gắn: task ${w.task} · job ${w.job} · frame ${frame ?? "?"}`
      : "Mở một job để tự gắn link CVAT (không bắt buộc)."));
    const text = field("Bạn gặp gì? (viết tự do)", ta(4));
    const loai0 = field("Loại", sel([["", "Để AI chọn"], ...LOAI.map(x => [x, x])]));
    const muc0 = field("Mục guideline (nếu biết, vd. 3. Trạng thái điểm)", inp());
    const saiSo0 = field("Sai số cho phép (nếu có)", inp());
    saiSo0.placeholder = "vd. ±5 pixel cho vị trí `visible`; ±20 pixel cho vị trí `occluded`.";
    const draftBtn = el("button", btnCss, "Soạn bằng AI");
    const out = el("div", "display:none;flex-direction:column;gap:8px;border-top:1px solid #d9d4c7;padding-top:8px");
    const msg = el("div", "white-space:pre-wrap");
    pop.append(draftBtn, msg, out);

    let draft = null;
    const f = {};
    const mk = (k, label, node) => { out.append(el("b", "", label), node); f[k] = node; };
    mk("summary", "Tóm tắt", inp());
    mk("loai", "Loại", sel(LOAI.map(x => [x, x])));
    mk("muc", "Mục guideline", inp());
    mk("anh", "Ảnh (tự lấy theo frame)", inp());
    mk("mo_ta", "Mô tả", ta(4));
    mk("sai_so", "Sai số cho phép", inp());
    mk("options", "Các cách hiểu / hướng cân nhắc (mỗi dòng một ý)", ta(4));
    mk("cau_hoi", "Câu hỏi cho reviewer/mentor (mỗi dòng một câu)", ta(3));
    mk("xu_ly_tam", "Xử lý tạm trong lúc chờ", inp());
    mk("duplicate_of", "Trùng với mục (AI đoán; xoá nếu chắc là khác)", inp());
    const preview = el("pre", "white-space:pre-wrap;background:#f1eee6;padding:8px;border-radius:6px;font:12px monospace");
    const commitBtn = el("button", btnCss.replace(ORANGE, "#0e7c74").replace(`color:${INK}`, "color:#fff"), "Kiểm tra, ghi và push");
    out.append(el("b", "", "Bản AI soạn (xem trước)"), preview, commitBtn);

    const show = (r) => {
      msg.textContent = (r.errors && r.errors.length ? "LỖI (phải sửa):\n- " + r.errors.join("\n- ") + "\n" : "") +
        (r.warnings && r.warnings.length ? "Cảnh báo:\n- " + r.warnings.join("\n- ") : "");
      msg.style.color = r.errors && r.errors.length ? "#a8320c" : "#5a6372";
    };
    draftBtn.onclick = async () => {
      if (!text.value.trim()) return alert("Viết vài câu mô tả vấn đề trước đã.");
      draftBtn.disabled = true; draftBtn.textContent = "AI đang soạn...";
      try {
        draft = await call("POST", "/backlog/draft", { text: text.value, loai: loai0.value, muc: muc0.value, sai_so: saiSo0.value,
          task: w && w.job ? +w.task : null, job: w && w.job ? +w.job : null, frame,
          image: w && w.job ? await cvatImageName(w.task, frame) : "",
          origin: location.origin, username: await cvatUsername() });
        const e = draft.entry;
        f.summary.value = e.summary; f.loai.value = e.loai; f.muc.value = e.muc; f.mo_ta.value = e.mo_ta;
        f.anh.value = e.anh || ""; f.sai_so.value = e.sai_so || "";
        f.options.value = (e.options || []).join("\n"); f.cau_hoi.value = (e.cau_hoi || []).join("\n");
        f.xu_ly_tam.value = e.xu_ly_tam || ""; f.duplicate_of.value = e.duplicate_of || "";
        preview.textContent = `Sẽ ghi vào ${draft.file} với mã ${draft.next_id} (mã chốt lại sau khi pull):\n\n` + draft.markdown;
        out.style.display = "flex";
        show(draft);
      } catch (e) { alert("Soạn backlog lỗi: " + e.message + "\n(Đã chạy python server/server.py và đặt OPENAI_API_KEY chưa?)"); }
      finally { draftBtn.disabled = false; draftBtn.textContent = "Soạn lại bằng AI"; }
    };
    commitBtn.onclick = async () => {
      if (!draft) return;
      const entry = Object.assign({}, draft.entry, {
        summary: f.summary.value, loai: f.loai.value, muc: f.muc.value, mo_ta: f.mo_ta.value,
        anh: f.anh.value, sai_so: f.sai_so.value,
        options: f.options.value.split("\n").map(s => s.trim()).filter(Boolean),
        cau_hoi: f.cau_hoi.value.split("\n").map(s => s.trim()).filter(Boolean), xu_ly_tam: f.xu_ly_tam.value,
        duplicate_of: f.duplicate_of.value.trim() || null });
      if (!confirm("Ghi mục này vào problem-backlog.md và push lên repo team?")) return;
      commitBtn.disabled = true; commitBtn.textContent = "Đang pull / ghi / push...";
      try {
        const r = await call("POST", "/backlog/commit", { entry });
        if (!r.ok) { show(r); return; }
        alert(`Đã ghi ${r.id} vào ${r.file} và push lên repo team.\nCommit ${r.commit}\n${r.repo}`);
        closePop();
      } catch (e) { alert("Ghi backlog lỗi: " + e.message); }
      finally { commitBtn.disabled = false; commitBtn.textContent = "Kiểm tra, ghi và push"; }
    };
    const close = el("button", "align-self:flex-end;border:0;background:none;cursor:pointer;color:#5a6372", "Đóng");
    close.onclick = closePop;
    pop.append(close);
    document.body.appendChild(pop);
  }
})();
