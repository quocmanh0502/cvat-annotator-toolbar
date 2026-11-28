// ==UserScript==
// @name         CVAT Annotator Toolbar
// @description  Thanh công cụ trên CVAT: point cloud 3D "Điểm trắng" (tắt vertexColors, màu #FFFFFF) + "Cỡ điểm ×" + "Vòng bán kính" quanh tâm lidar + "Hướng cuboid" (đổi hướng đầu cuboid), và "Lên backlog". Lên backlog cần chạy python server/server.py (xem README)
// @match        http://localhost:8080/*
// @match        https://cvat.edufun.ai/*
// @run-at       document-start
// @grant        GM_xmlhttpRequest
// @connect      127.0.0.1
// ==/UserScript==
(function () {
  const SERVER = "http://127.0.0.1:5055";

  // ---------- 0. Giao diện chung: một bộ lớp .cat-* (nền tối hợp khung 3D của CVAT, một màu nhấn xanh dương).
  // Chèn vào <html> từ document-start; DOM dùng chung nên cả thanh công cụ lẫn bảng chạy trong trang (Hướng cuboid) đều dùng.
  const CSS = `
.cat-bar, .cat-panel {
  --cat-bg:#161a22; --cat-surface:#1e2430; --cat-surface-2:#272f3d; --cat-line:#323b4d;
  --cat-text:#e8ecf3; --cat-mute:#98a2b3; --cat-accent:#4f8cff; --cat-accent-soft:rgba(79,140,255,.16);
  --cat-ok:#34d399; --cat-warn:#fbbf24; --cat-err:#f87171;
  font:13px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif; color:var(--cat-text); box-sizing:border-box;
}
.cat-bar *, .cat-panel * { box-sizing:border-box; }
.cat-bar { display:flex; align-items:center; gap:4px; margin-right:16px; padding:3px; background:var(--cat-bg);
  border:1px solid var(--cat-line); border-radius:10px; white-space:nowrap; line-height:1; }
.cat-bar.is-floating { position:fixed; right:16px; bottom:16px; z-index:9999; margin:0; box-shadow:0 8px 24px rgba(0,0,0,.35); }
.cat-group, .cat-field, .cat-row { display:flex; align-items:center; gap:6px; }
.cat-group { gap:4px; }
.cat-field { padding:0 6px; color:var(--cat-mute); font-size:12px; }
.cat-field__label { color:var(--cat-mute); }
.cat-field__val { min-width:30px; color:var(--cat-text); font-variant-numeric:tabular-nums; }
.cat-sep { width:1px; height:20px; background:var(--cat-line); margin:0 2px; flex:none; }
.cat-chip { display:inline-flex; align-items:center; gap:6px; height:28px; padding:0 10px; border-radius:7px;
  border:1px solid transparent; background:transparent; color:var(--cat-mute); font:600 12px/1 inherit; font-family:inherit; cursor:pointer; }
.cat-chip:hover { background:var(--cat-surface-2); color:var(--cat-text); }
.cat-chip__dot { width:8px; height:8px; border-radius:50%; background:#4b5568; transition:background .15s; }
.cat-chip.is-on { background:var(--cat-accent-soft); border-color:rgba(79,140,255,.45); color:#d6e4ff; }
.cat-chip.is-on .cat-chip__dot { background:var(--cat-accent); box-shadow:0 0 0 3px rgba(79,140,255,.25); }
.cat-range { width:84px; accent-color:var(--cat-accent); cursor:pointer; }
.cat-input { width:100%; padding:6px 8px; background:var(--cat-surface); color:var(--cat-text); border:1px solid var(--cat-line);
  border-radius:7px; font:inherit; font-size:12.5px; outline:none; }
.cat-input:focus { border-color:var(--cat-accent); box-shadow:0 0 0 3px var(--cat-accent-soft); }
.cat-input::placeholder { color:#6b7487; }
textarea.cat-input { resize:vertical; min-height:60px; }
select.cat-input option { background:var(--cat-surface); }
.cat-input--sm { width:78px; height:26px; padding:2px 6px; font-size:12px; }
.cat-legend-dots { display:inline-flex; gap:6px; font-size:11px; font-weight:600; }
.cat-legend-dot { color:var(--c,#98a2b3); }
.cat-legend-dot::before { content:"●"; margin-right:2px; }
.cat-btn { display:inline-flex; align-items:center; justify-content:center; gap:6px; height:30px; padding:0 12px;
  border-radius:7px; border:1px solid var(--cat-line); background:var(--cat-surface-2); color:var(--cat-text);
  font:600 12px/1 inherit; font-family:inherit; cursor:pointer; transition:background .15s,border-color .15s; }
.cat-btn:hover:not(:disabled) { background:#313a4b; border-color:#435069; }
.cat-btn:disabled { opacity:.45; cursor:not-allowed; }
.cat-btn--primary { background:var(--cat-accent); border-color:var(--cat-accent); color:#fff; }
.cat-btn--primary:hover:not(:disabled) { background:#3d7bf0; border-color:#3d7bf0; }
.cat-btn--block { width:100%; }
.cat-btn--grow { flex:1; }
.cat-chip:focus-visible, .cat-btn:focus-visible, .cat-icon-btn:focus-visible { outline:2px solid var(--cat-accent); outline-offset:2px; }
.cat-panel { position:fixed; z-index:10000; display:flex; flex-direction:column; background:var(--cat-bg);
  border:1px solid var(--cat-line); border-radius:12px; box-shadow:0 16px 40px rgba(0,0,0,.45); overflow:hidden; }
.cat-panel--wide { width:520px; max-height:82vh; }
.cat-panel__head { display:flex; align-items:center; gap:6px; padding:9px 10px 9px 14px; border-bottom:1px solid var(--cat-line);
  background:var(--cat-surface); }
.cat-panel__title { flex:1; font-weight:650; font-size:13px; }
.cat-icon-btn { width:26px; height:26px; display:inline-flex; align-items:center; justify-content:center; border:0; border-radius:6px;
  background:transparent; color:var(--cat-mute); font-size:13px; cursor:pointer; }
.cat-icon-btn:hover { background:var(--cat-surface-2); color:var(--cat-text); }
.cat-panel__body { display:flex; flex-direction:column; gap:10px; padding:12px 14px 14px; }
.cat-scroll { overflow:auto; }
.cat-stack { display:flex; flex-direction:column; gap:4px; min-width:0; }
.cat-stack--section { gap:10px; padding-top:12px; border-top:1px solid var(--cat-line); }
.cat-grid2 { display:grid; grid-template-columns:1fr 1fr; gap:10px; }
.cat-label { font-size:11px; font-weight:650; letter-spacing:.02em; color:var(--cat-mute); text-transform:uppercase; }
.cat-section-title { font-weight:650; }
.cat-hint { font-size:11.5px; color:var(--cat-mute); }
.cat-context { align-self:flex-start; padding:3px 8px; border-radius:999px; background:var(--cat-surface-2); color:var(--cat-mute); font-size:11.5px; }
.cat-msg { min-height:0; font-size:12px; white-space:pre-wrap; color:var(--cat-mute); }
.cat-msg:empty { display:none; }
.cat-msg.is-ok { color:var(--cat-ok); } .cat-msg.is-warn { color:var(--cat-warn); } .cat-msg.is-err { color:var(--cat-err); }
.cat-pre { margin:0; padding:10px; max-height:220px; overflow:auto; white-space:pre-wrap; background:var(--cat-surface);
  border:1px solid var(--cat-line); border-radius:8px; font:12px/1.5 ui-monospace,Consolas,monospace; color:#cdd5e2; }
.cat-divider { height:1px; background:var(--cat-line); }
.cat-check { display:flex; align-items:center; gap:8px; cursor:pointer; color:var(--cat-text); font-size:12px; }
.cat-check input { accent-color:var(--cat-accent); }
.cat-info { color:var(--cat-mute); font-size:12px; min-height:34px; }
.cat-info b { color:var(--cat-text); }
.cat-canvas { display:block; border-radius:8px; background:#0c0f15; border:1px solid var(--cat-line); cursor:pointer; }
.cat-legend { display:flex; gap:10px; flex-wrap:wrap; font-size:11.5px; color:var(--cat-mute); }
`;
  const style = document.createElement("style");
  style.textContent = CSS;
  (document.head || document.documentElement).appendChild(style);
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

    // Khoá chọn: canvas3d của CVAT phát "canvas.selected" ở 2 chỗ — khi RÊ CHUỘT (vòng lặp vẽ dò vật dưới con trỏ) và khi
    // CLICK (ngay trong lúc xử lý click). Rê chuột sang Top/Side/Front dễ đi ngang box khác -> đổi box đang chọn ngoài ý muốn.
    // Bật data-cat-lock="1": chỉ cho qua "canvas.selected" ngay sau một cú click (< 400 ms); loại do rê chuột bị chặn ở pha
    // capture của window, TRƯỚC listener của giao diện CVAT. Chọn ở thanh bên không đi qua sự kiện này nên không ảnh hưởng.
    let clickAt = -1e9;
    window.addEventListener("click", (e) => { if (e.target && e.target.tagName === "CANVAS") clickAt = performance.now(); }, true);
    window.addEventListener("canvas.selected", (e) => {
      if (root.dataset.catLock !== "1") return;
      if (performance.now() - clickAt < 400) return;          // chọn bằng click: cho qua
      e.stopImmediatePropagation();                            // do rê chuột: giữ nguyên box đang chọn
      root.dataset.catLockBlocked = String((Number(root.dataset.catLockBlocked) || 0) + 1);
    }, true);

    // CVAT tạo đám điểm mới mỗi lần đổi frame -> áp lại định kỳ; đọc cỡ điểm mới nhất từ thanh trượt
    setInterval(() => {
      mul = parseFloat(root.dataset.catSize) || 1;
      root.dataset.catPoints = String(applyWhite(root.dataset.catWhite === "1"));
    }, 500);
  }
  // báo cỡ điểm đã nhớ NGAY từ đầu, để những lần vẽ đầu tiên đã dùng đúng cỡ
  try { document.documentElement.dataset.catSize = localStorage.getItem("cvat_toolbar_point_size") || "3"; } catch (e) { document.documentElement.dataset.catSize = "3"; }
  try { document.documentElement.dataset.catRadii = localStorage.getItem("cvat_toolbar_radii") || "30,40,50"; } catch (e) { document.documentElement.dataset.catRadii = "30,40,50"; }
  // ---------- 2. Hướng cuboid (tích hợp từ userscript "CVAT 3D Cuboid Orientation Fix" v1.2.0, giữ nguyên logic).
  // Đổi hướng đầu cuboid (xoay 180° / ±90°) mà giữ nguyên khung; SỬA DỮ LIỆU qua store Redux của CVAT, nên phải chạy
  // TRONG TRANG (thuộc tính React trên #root không thấy được từ thế giới tách biệt của userscript).
  // Khác bản gốc: chờ <body> (tool chạy từ document-start), tắt được bằng checkbox "Hướng cuboid" (data-cat-orient="0"),
  // và bọc lỗi để CVAT đổi phiên bản cũng không làm hỏng các tính năng khác.
  function orientMain() {
    const start = () => { try {
  if (document.documentElement.getAttribute('data-cuboid-orient')) return;   // đã có bản cài riêng: không chạy 2 lần
  document.documentElement.setAttribute('data-cuboid-orient', '1');

  const LS = {
    get: (k, d) => { const v = localStorage.getItem('cuboidOrient.' + k); return v == null ? d : JSON.parse(v); },
    set: (k, v) => localStorage.setItem('cuboidOrient.' + k, JSON.stringify(v)),
  };
  let allKeyframes = LS.get('allKeyframes', true);
  let viewRot = LS.get('viewRot', 0); // xoay hình xem trước (0/90/180/270°) cho giống view Top của CVAT
  let busy = false;
  let store = null;

  // ------------------------------------------------------------ đọc store Redux / canvas của CVAT
  function findStore() {
    if (store) return store;
    const root = document.getElementById('root');
    if (!root) return null;
    let fiber = null;
    const key = Object.keys(root).find((k) => k.startsWith('__reactContainer$'));
    if (key) fiber = root[key];
    else if (root._reactRootContainer) {
      const rc = root._reactRootContainer;
      fiber = (rc._internalRoot && rc._internalRoot.current) || rc.current;
    }
    const stack = [fiber];
    let steps = 0;
    while (stack.length && steps++ < 20000) {
      const f = stack.pop();
      if (!f) continue;
      const p = f.memoizedProps;
      const cand = p && (p.store || (p.value && p.value.store));
      if (cand && typeof cand.getState === 'function' && typeof cand.dispatch === 'function') {
        store = cand;
        store.subscribe(scheduleDraw);
        return store;
      }
      if (f.sibling) stack.push(f.sibling);
      if (f.child) stack.push(f.child);
    }
    return null;
  }

  const isCuboid = (s) => !!s && String(s.shapeType).toLowerCase() === 'cuboid' && s.points && s.points.length >= 9;
  const isTrack = (s) => !!s && String(s.objectType).toLowerCase() === 'track';
  const deg = (r) => ((r * 180) / Math.PI).toFixed(1);
  const normAngle = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a <= -Math.PI) a += 2 * Math.PI; return a; };

  function getCtx() {
    const s = findStore();
    if (!s) return null;
    const ann = s.getState().annotation;
    if (!ann) return null;
    const job = ann.job && ann.job.instance;
    const frame = ann.player && ann.player.frame ? ann.player.frame.number : null;
    const id = ann.annotations && ann.annotations.activatedStateID;
    const states = (ann.annotations && ann.annotations.states) || [];
    const state = id == null ? null : states.find((x) => x.clientID === id) || null;
    const canvas = ann.canvas && ann.canvas.instance;
    return { store: s, job, frame, state, canvas };
  }

  // Point cloud đang hiển thị: đối tượng THREE.Points lớn nhất trong scene perspective
  function getCloud(canvas) {
    if (!canvas) return null;
    let view = canvas.view && canvas.view.views ? canvas.view : null;
    if (!view) for (const k of Object.keys(canvas)) { const v = canvas[k]; if (v && v.views && v.views.perspective) { view = v; break; } }
    const scene = view && view.views.perspective && view.views.perspective.scene;
    if (!scene) return null;
    let best = null;
    const visit = (o) => {
      if (o.isPoints && !(o.userData && (o.userData.chOverlay || o.userData.catRing)) && o.geometry && o.geometry.attributes && o.geometry.attributes.position) {
        if (!best || o.geometry.attributes.position.count > best.geometry.attributes.position.count) best = o;
      }
      (o.children || []).forEach(visit);
    };
    visit(scene);
    if (!best) return null;
    if (best.updateMatrixWorld) best.updateMatrixWorld(true);
    const attr = best.geometry.attributes.position;
    return { arr: attr.array, count: attr.count, stride: attr.itemSize || 3, m: best.matrixWorld && best.matrixWorld.elements };
  }

  // Các điểm (x, y, z) gần cuboid, để vẽ hình xem trước
  function nearPoints(cloud, p, radius) {
    if (!cloud) return [];
    const out = [];
    const { arr, count, stride, m } = cloud;
    const bottom = p[2] - p[8] / 2, top = p[2] + p[8] / 2;
    for (let i = 0; i < count; i++) {
      let x = arr[i * stride], y = arr[i * stride + 1], z = arr[i * stride + 2];
      if (m) {
        const X = m[0] * x + m[4] * y + m[8] * z + m[12];
        const Y = m[1] * x + m[5] * y + m[9] * z + m[13];
        z = m[2] * x + m[6] * y + m[10] * z + m[14];
        x = X; y = Y;
      }
      if (Math.abs(x - p[0]) > radius || Math.abs(y - p[1]) > radius) continue;
      if (z < bottom + 0.1 || z > top + 0.5) continue; // bỏ mặt đất
      out.push(x, y, (z - bottom) / Math.max(0.3, p[8]));
      if (out.length > 60000) break;
    }
    return out;
  }

  // ------------------------------------------------------------ xoay
  // delta là π (180°) hoặc ±π/2 (90°, đổi chỗ L/W). Tâm và H giữ nguyên.
  // Không chuẩn hoá góc cho keyframe track, để hiệu số góc giữa các keyframe (nên nội suy) giữ y như cũ.
  function rotated(points, delta, wrap) {
    const p = points.slice();
    p[5] = wrap ? normAngle(p[5] + delta) : p[5] + delta;
    if (Math.abs(Math.abs(delta) - Math.PI / 2) < 1e-6) [p[6], p[7]] = [p[7], p[6]];
    return p;
  }

  async function trackKeyframes(job, id, fromFrame) {
    const stateAt = async (f) => ((await job.annotations.get(f, true, [])) || []).find((x) => x.clientID === id) || null;
    const cur = await stateAt(fromFrame);
    if (!cur || !cur.keyframes) return null;
    const keys = [];
    let f = cur.keyframes.first != null ? cur.keyframes.first : fromFrame, guard = 0;
    while (f != null && guard++ < 10000) {
      const s = f === fromFrame ? cur : await stateAt(f);
      if (!s) break;
      if (s.keyframe) keys.push({ f, s });
      const next = s.keyframes ? s.keyframes.next : null;
      f = next != null && next > f ? next : null;
    }
    return keys;
  }

  async function refresh(ctx) {
    const fresh = ((await ctx.job.annotations.get(ctx.frame, false, [])) || []);
    let history;
    try { history = await ctx.job.actions.get(); } catch (e) { /* bỏ qua */ }
    ctx.store.dispatch({ type: 'UPDATE_ANNOTATIONS_SUCCESS', payload: { states: fresh, history } });
  }

  async function rotate(delta) {
    if (busy) return;
    if (document.documentElement.dataset.catOrient === '0') return;   // đã tắt "Hướng cuboid" trên thanh công cụ
    const ctx = getCtx();
    if (!ctx || !ctx.job || ctx.frame == null) { toast('Chưa vào job 3D', true); return; }
    if (!isCuboid(ctx.state)) { toast('Chưa chọn cuboid: bấm vào cuboid (hoặc chọn ở danh sách bên phải)', true); return; }
    if (ctx.state.lock) { toast('Cuboid đang khoá (lock): mở khoá rồi làm lại', true); return; }
    busy = true;
    const label = delta > 3 ? '180°' : delta > 0 ? '+90°' : '−90°';
    try {
      const id = ctx.state.clientID;
      if (isTrack(ctx.state) && allKeyframes) {
        const keys = await trackKeyframes(ctx.job, id, ctx.frame);
        if (!keys || !keys.length) { toast('Không đọc được các keyframe của track', true); return; }
        let changed = 0, skipped = 0;
        for (const { s } of keys) {
          if (s.outside) continue;
          if (s.lock) { skipped++; continue; }
          s.points = rotated(s.points, delta, false);
          await s.save();
          changed++;
        }
        await refresh(ctx);
        toast(`✔ Đã xoay ${label} cho ${changed} keyframe của track #${id}` + (skipped ? `\n(bỏ qua ${skipped} keyframe khoá)` : ''));
      } else {
        const fresh = ((await ctx.job.annotations.get(ctx.frame, false, [])) || []).find((x) => x.clientID === id);
        if (!fresh) { toast('Không tìm thấy cuboid ở frame này', true); return; }
        fresh.points = rotated(fresh.points, delta, true);
        await fresh.save();
        await refresh(ctx);
        toast(`✔ Đã xoay ${label}` + (isTrack(ctx.state) ? ' (chỉ frame này)' : '') + ' · Ctrl+Z để hoàn tác');
      }
    } catch (err) {
      console.error('[cuboid-orient]', err);
      toast('Lỗi: ' + err.message, true);
    } finally {
      busy = false;
      lastKey = '';
      scheduleDraw();
    }
  }

  // ------------------------------------------------------------ đổi loại Shape <-> Track (thêm cho CVAT Annotator Toolbar)
  // Shape -> Track: tạo track với keyframe tại frame đang xem; track KÉO DÀI qua các frame sau (đứng yên ở vị trí này tới
  //   cuối job) như track CVAT bình thường — người gán tự chỉnh khung ở các frame sau và đặt outside khi vật ra khỏi tầm nhìn.
  // Track -> Shape: tạo shape ở frame đang xem từ vị trí NỘI SUY của track tại frame đó.
  // Tạo object mới TRƯỚC, xoá object cũ SAU: lỗi giữa chừng không mất dữ liệu. Giữ nhãn, thuộc tính, vị trí/góc/kích thước.
  // Dựng ObjectState y như CVAT tạo track (mã UI 2.76): {shapeType, objectType, source, zOrder, label, points, frame, occluded, attributes, descriptions}.
  async function convertType() {
    if (busy) return;
    if (document.documentElement.dataset.catOrient === '0') return;
    const ctx = getCtx();
    if (!ctx || !ctx.job || ctx.frame == null) { toast('Chưa vào job 3D', true); return; }
    if (!isCuboid(ctx.state)) { toast('Chưa chọn cuboid: bấm vào cuboid (hoặc chọn ở danh sách bên phải)', true); return; }
    if (ctx.state.lock) { toast('Cuboid đang khoá (lock): mở khoá rồi làm lại', true); return; }
    const f = ctx.frame, oldId = ctx.state.clientID, toTrack = !isTrack(ctx.state);
    busy = true;
    try {
      // allTracks = true: lấy cả track đang outside ở frame này (để báo lỗi rõ thay vì "không tìm thấy")
      const cur = ((await ctx.job.annotations.get(f, true, [])) || []).find((x) => x.clientID === oldId);
      if (!cur) { toast('Không tìm thấy cuboid ở frame này', true); return; }
      if (!toTrack && cur.outside) { toast('Track đang outside ở frame này: chuyển tới frame track còn hiện rồi làm lại', true); return; }
      const ObjectState = cur.constructor;            // lớp ObjectState của cvat-core, lấy từ object có sẵn
      const neo = new ObjectState({
        objectType: toTrack ? 'track' : 'shape', shapeType: cur.shapeType, source: 'manual',
        zOrder: cur.zOrder || 0, label: cur.label, points: cur.points.slice(), frame: f,
        occluded: !!cur.occluded, attributes: { ...(cur.attributes || {}) }, descriptions: cur.descriptions || [],
      });
      const [newId] = await ctx.job.annotations.put([neo]);
      const note = toTrack ? `\nTrack kéo dài tới cuối job: tua các frame sau để chỉnh khung, đặt outside khi vật ra khỏi tầm nhìn.` : '';
      await cur.delete(f, false);                    // xoá object cũ SAU khi object mới đã tạo xong
      await refresh(ctx);
      ctx.store.dispatch({ type: 'ACTIVATE_OBJECT', payload: { activatedStateID: newId, activatedElementID: null, activatedAttributeID: null } });
      toast(`✔ Đã đổi #${oldId} ${toTrack ? 'shape → track' : 'track → shape'} thành #${newId} (frame ${f})${note}\n` +
        'Ctrl+Z để hoàn tác (vài bước) · Ctrl+S để lưu');
    } catch (err) {
      console.error('[cuboid-convert]', err);
      toast('Lỗi đổi loại: ' + err.message, true);
    } finally {
      busy = false;
      lastKey = '';
      scheduleDraw();
    }
  }

  // ------------------------------------------------------------ phím tắt
  window.addEventListener('keydown', (e) => {
    if (!e.altKey || e.ctrlKey || e.metaKey) return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    let delta = null;
    if (e.code === 'KeyR' && !e.shiftKey) delta = Math.PI;
    else if (e.code === 'KeyT') delta = e.shiftKey ? -Math.PI / 2 : Math.PI / 2;
    if (delta == null) return;
    e.preventDefault();
    e.stopPropagation();
    if (!e.repeat) rotate(delta);
  }, true);

  // ------------------------------------------------------------ bảng điều khiển
  const SIZE = 240;
  // Giống trục của cuboid trong CVAT: đỏ = hướng đầu (x), xanh lá = bên trái (y), xanh biển = trục z (hướng lên)
  const C_X = '#ff4d4d', C_Y = '#3ddc84', C_Z = '#4d8dff', C_BOX = '#cfd3e6';
  // Giao diện theo bộ lớp .cat-* chung của CVAT Annotator Toolbar (CSS chèn từ userscript); logic giữ nguyên bản gốc
  const panel = document.createElement('div');
  const pos = LS.get('pos', null);
  panel.className = 'cat-panel';
  panel.style.cssText = 'display:none;width:' + (SIZE + 26) + 'px;user-select:none;' +
    (pos ? `left:${pos[0]}px;top:${pos[1]}px` : 'right:16px;bottom:16px');
  panel.innerHTML = `
    <div data-head class="cat-panel__head" style="cursor:move">
      <span class="cat-panel__title">🧭 Hướng cuboid</span>
      <button data-rotv class="cat-icon-btn" title="Xoay hình xem trước 90° cho giống view Top của CVAT">⟳</button>
      <button data-min class="cat-icon-btn" title="Thu gọn / mở">▁</button>
    </div>
    <div data-body class="cat-panel__body">
      <div data-info class="cat-info">—</div>
      <canvas data-cv class="cat-canvas" width="${SIZE * 2}" height="${SIZE * 2}" style="width:${SIZE}px;height:${SIZE}px"></canvas>
      <div class="cat-legend">
        <span><b style="color:${C_X}">➜</b> đầu (x)</span><span><b style="color:${C_Y}">➜</b> trái (y)</span><span><b style="color:${C_Z}">⊙</b> z lên</span>
      </div>
      <div class="cat-hint">Rê chuột lên hình để xem trước · bấm vào phía muốn làm đầu</div>
      <div class="cat-row">
        <button data-d="-90" class="cat-btn cat-btn--grow" title="Alt+Shift+T">↶ −90°</button>
        <button data-d="180" class="cat-btn cat-btn--grow" title="Alt+R">⇅ 180°</button>
        <button data-d="90" class="cat-btn cat-btn--grow" title="Alt+T">↷ +90°</button>
      </div>
      <label class="cat-check"><input type="checkbox" data-all> Track: xoay cả mọi keyframe</label>
      <div class="cat-divider"></div>
      <button data-conv class="cat-btn cat-btn--block" title="Shape → Track: track bắt đầu ở frame này và kéo dài qua các frame sau. Track → Shape: shape ở frame này, xoá track.">⇄ Đổi loại</button>
      <div data-msg class="cat-msg"></div>
    </div>`;
  document.body.appendChild(panel);
  const $ = (s) => panel.querySelector(s);
  const cv = $('[data-cv]'), g = cv.getContext('2d');

  const convBtn = $('[data-conv]');
  convBtn.onclick = () => convertType();
  panel.querySelectorAll('button[data-d]').forEach((b) => {
    b.onmouseenter = () => { hoverDelta = Number(b.dataset.d) * Math.PI / 180; draw(true); };
    b.onmouseleave = () => { hoverDelta = null; draw(true); };
    b.onclick = () => rotate(Number(b.dataset.d) * Math.PI / 180);
  });
  const allBox = $('[data-all]');
  allBox.checked = allKeyframes;
  allBox.onchange = () => { allKeyframes = allBox.checked; LS.set('allKeyframes', allKeyframes); };
  let minimized = LS.get('min', false);
  const applyMin = () => { $('[data-body]').style.display = minimized ? 'none' : ''; };
  applyMin();
  $('[data-min]').onclick = () => { minimized = !minimized; LS.set('min', minimized); applyMin(); };
  $('[data-rotv]').onclick = () => { viewRot = (viewRot + 90) % 360; LS.set('viewRot', viewRot); draw(true); };

  // Kéo tiêu đề để dời bảng
  $('[data-head]').addEventListener('mousedown', (e) => {
    if (e.target.dataset.min != null || e.target.dataset.rotv != null) return;
    const r = panel.getBoundingClientRect(), ox = e.clientX - r.left, oy = e.clientY - r.top;
    const move = (ev) => {
      const x = Math.max(0, Math.min(innerWidth - 60, ev.clientX - ox)), y = Math.max(0, Math.min(innerHeight - 30, ev.clientY - oy));
      panel.style.left = x + 'px'; panel.style.top = y + 'px'; panel.style.right = panel.style.bottom = 'auto';
    };
    const up = () => {
      removeEventListener('mousemove', move); removeEventListener('mouseup', up);
      const rr = panel.getBoundingClientRect(); LS.set('pos', [Math.round(rr.left), Math.round(rr.top)]);
    };
    addEventListener('mousemove', move); addEventListener('mouseup', up);
    e.preventDefault();
  });

  let msgTimer = null;
  function toast(msg, isErr = false) {
    const el = $('[data-msg]');
    el.textContent = msg;
    el.className = 'cat-msg ' + (isErr ? 'is-err' : 'is-ok');
    clearTimeout(msgTimer);
    msgTimer = setTimeout(() => { el.textContent = ''; el.className = 'cat-msg'; }, 5000);
  }

  // ------------------------------------------------------------ vẽ hình nhìn từ trên xuống
  let hoverDelta = null; // góc xoay đang xem trước (khi rê chuột lên hình / nút)
  let cache = { key: '', pts: [], p: null }; // điểm quanh cuboid, tính lại khi cuboid/frame đổi
  let lastKey = '';
  let raf = 0;
  function scheduleDraw() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(false); }); }

  // Phép chiếu: thế giới (x, y) -> pixel. Cuboid ở giữa, viewRot xoay cả hình.
  function projector(p) {
    const ext = Math.max(p[6], p[7]) / 2 * 1.15 + 0.4;
    const s = (SIZE - 16) / (2 * ext) * 2; // canvas vẽ ở độ phân giải x2
    const a = (viewRot * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
    const c = SIZE; // tâm (độ phân giải x2)
    return {
      ext,
      to: (x, y) => { const dx = x - p[0], dy = y - p[1]; const u = dx * ca - dy * sa, v = dx * sa + dy * ca; return [c + u * s, c - v * s]; },
      from: (px, py) => { const u = (px - c) / s, v = -(py - c) / s; return [p[0] + u * ca + v * sa, p[1] - u * sa + v * ca]; },
    };
  }

  function arrow(P, x0, y0, x1, y1, color, width, text) {
    const [a, b] = P.to(x0, y0), [c, d] = P.to(x1, y1);
    const ang = Math.atan2(d - b, c - a), h = 9 * 2;
    g.strokeStyle = g.fillStyle = color; g.lineWidth = width; g.lineCap = 'round';
    g.beginPath(); g.moveTo(a, b); g.lineTo(c - Math.cos(ang) * h * 0.6, d - Math.sin(ang) * h * 0.6); g.stroke();
    g.beginPath(); g.moveTo(c, d);
    g.lineTo(c - h * Math.cos(ang - 0.45), d - h * Math.sin(ang - 0.45));
    g.lineTo(c - h * Math.cos(ang + 0.45), d - h * Math.sin(ang + 0.45));
    g.closePath(); g.fill();
    if (text) {
      g.font = 'bold 22px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      const lim = (v) => Math.max(60, Math.min(2 * SIZE - 60, v));
      const tx = lim(c + Math.cos(ang) * 22), ty = lim(d + Math.sin(ang) * 22);
      g.lineWidth = 5; g.strokeStyle = '#0c0d14'; g.strokeText(text, tx, ty); g.fillText(text, tx, ty);
    }
  }

  // Khung đáy cuboid (yaw, L, W) và 3 trục như CVAT: cạnh đầu + mũi tên đỏ (x), mũi tên xanh lá sang trái (y),
  // vòng ⊙ xanh biển ở tâm (z hướng lên, nhìn từ trên xuống nên chĩa ra khỏi màn hình)
  function drawAxes(P, p, yaw, L, W, alpha, label) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const corner = (u, v) => P.to(p[0] + u * c - v * s, p[1] + u * s + v * c);
    const pts = [corner(L / 2, W / 2), corner(-L / 2, W / 2), corner(-L / 2, -W / 2), corner(L / 2, -W / 2)];
    const k = Math.max(0.35, 0.2 * Math.max(L, W));
    g.globalAlpha = alpha;
    g.strokeStyle = C_BOX; g.lineWidth = 3;
    g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.stroke();
    g.strokeStyle = C_X; g.lineWidth = 8; g.lineCap = 'round';
    g.beginPath(); g.moveTo(...pts[3]); g.lineTo(...pts[0]); g.stroke();
    arrow(P, p[0], p[1], p[0] - s * (W / 2 + k), p[1] + c * (W / 2 + k), C_Y, 5, null);
    arrow(P, p[0], p[1], p[0] + c * (L / 2 + k), p[1] + s * (L / 2 + k), C_X, 6, label);
    const [zx, zy] = P.to(p[0], p[1]);
    g.strokeStyle = g.fillStyle = C_Z; g.lineWidth = 4;
    g.beginPath(); g.arc(zx, zy, 11, 0, 2 * Math.PI); g.stroke();
    g.beginPath(); g.arc(zx, zy, 4, 0, 2 * Math.PI); g.fill();
    g.globalAlpha = 1;
  }

  function draw(force) {
    const ctx = getCtx();
    const inJob = !!(ctx && ctx.job && /\/jobs\/\d+/.test(location.pathname)) &&
      document.documentElement.dataset.catOrient !== '0';                  // checkbox "Hướng cuboid" trên thanh công cụ
    panel.style.display = inJob ? 'block' : 'none';
    if (!inJob || minimized) return;
    const st = ctx.state;
    const ok = isCuboid(st);
    const key = ok ? `${st.clientID}|${ctx.frame}|${st.points.slice(0, 9).join(',')}|${hoverDelta}|${viewRot}` : `none|${hoverDelta}`;
    if (!force && key === lastKey) return;
    lastKey = key;
    convBtn.disabled = !ok;
    convBtn.textContent = !ok ? '⇄ Đổi loại' : isTrack(st) ? '⇄ Đổi thành Shape (frame này)' : '⇄ Đổi thành Track (từ frame này)';

    $('[data-info]').innerHTML = ok
      ? `<b>#${st.clientID}</b> ${st.label ? st.label.name : ''} · ${isTrack(st) ? 'track' : 'shape'} · yaw ${deg(st.points[5])}°<br>` +
        `<span style="opacity:.75">L ${st.points[6].toFixed(2)} · W ${st.points[7].toFixed(2)} · H ${st.points[8].toFixed(2)} m</span>`
      : 'Chưa chọn cuboid<br><span style="opacity:.75">Bấm vào 1 cuboid trong CVAT</span>';
    g.clearRect(0, 0, cv.width, cv.height);
    if (!ok) {
      g.fillStyle = '#556'; g.font = '24px system-ui,sans-serif'; g.textAlign = 'center';
      g.fillText('Chọn 1 cuboid để xem hướng', SIZE, SIZE);
      return;
    }
    const p = st.points;
    const P = projector(p);

    // lưới 1 m
    g.strokeStyle = '#1b1e2b'; g.lineWidth = 1;
    const r = Math.ceil(P.ext * 1.5);
    for (let i = -r; i <= r; i++) {
      let [a, b] = P.to(p[0] + i, p[1] - r), [c, d] = P.to(p[0] + i, p[1] + r);
      g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke();
      [a, b] = P.to(p[0] - r, p[1] + i); [c, d] = P.to(p[0] + r, p[1] + i);
      g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke();
    }

    // điểm quanh cuboid (màu theo độ cao: thấp xanh dương -> cao vàng)
    const ckey = `${st.clientID}|${ctx.frame}|${p[0]}|${p[1]}|${p[2]}|${p[6]}|${p[7]}|${p[8]}`;
    if (cache.key !== ckey) cache = { key: ckey, pts: nearPoints(getCloud(ctx.canvas), p, P.ext * 1.5) };
    const pts = cache.pts;
    for (let i = 0; i < pts.length; i += 3) {
      const [x, y] = P.to(pts[i], pts[i + 1]);
      const h = Math.max(0, Math.min(1, pts[i + 2]));
      g.fillStyle = `hsl(${220 - h * 170},85%,${55 + h * 10}%)`;
      g.fillRect(x - 1.5, y - 1.5, 3, 3);
    }

    // hướng về LiDAR (gốc toạ độ), vẽ ở mép hình
    const dl = Math.hypot(p[0], p[1]);
    if (dl > 0.5) {
      const ex = p[0] - (p[0] / dl) * P.ext * 0.95, ey = p[1] - (p[1] / dl) * P.ext * 0.95;
      const [lx, ly] = P.to(ex, ey);
      g.fillStyle = '#8a8fb0'; g.font = '20px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('● LiDAR', lx, ly);
    }

    const yaw = p[5], L = p[6], W = p[7];
    if (hoverDelta == null) {
      drawAxes(P, p, yaw, L, W, 1, null);
    } else {
      // Xem trước: trục hiện tại mờ đi, trục SAU KHI XOAY vẽ đậm. Tô nhẹ vùng đang trỏ (vùng sẽ thành đầu).
      const a = yaw + hoverDelta, quarter = Math.abs(Math.abs(hoverDelta) - Math.PI / 2) < 1e-6;
      const nL = quarter ? W : L, nW = quarter ? L : W;
      const ca = Math.cos(a), sa = Math.sin(a);
      const wpt = (u, v, k) => P.to(p[0] + k * (u * ca - v * sa), p[1] + k * (u * sa + v * ca));
      g.fillStyle = 'rgba(255,77,77,.10)';
      g.beginPath(); g.moveTo(...P.to(p[0], p[1])); g.lineTo(...wpt(nL / 2, nW / 2, 4)); g.lineTo(...wpt(nL / 2, -nW / 2, 4)); g.closePath(); g.fill();
      drawAxes(P, p, yaw, L, W, 0.25, null);
      drawAxes(P, p, a, nL, nW, 1, 'Đầu mới');
    }
  }

  // Rê chuột lên hình: vùng gần cạnh nào thì cạnh đó là đầu mới (chia hình thành 4 vùng theo 2 đường chéo của khung)
  function deltaAt(e) {
    const ctx = getCtx();
    if (!ctx || !isCuboid(ctx.state)) return null;
    const p = ctx.state.points;
    const rc = cv.getBoundingClientRect();
    const [x, y] = projector(p).from((e.clientX - rc.left) * 2, (e.clientY - rc.top) * 2);
    const dx = x - p[0], dy = y - p[1], c = Math.cos(p[5]), s = Math.sin(p[5]);
    const u = (dx * c + dy * s) / (p[6] / 2), v = (-dx * s + dy * c) / (p[7] / 2);
    if (Math.hypot(u, v) < 0.25) return null; // ngay tâm: chưa rõ hướng
    if (Math.abs(u) >= Math.abs(v)) return u > 0 ? 0 : Math.PI;
    return v > 0 ? Math.PI / 2 : -Math.PI / 2;
  }
  cv.addEventListener('mousemove', (e) => {
    const d = deltaAt(e);
    const hd = d === 0 ? null : d; // vùng đầu hiện tại: không đổi gì
    cv.title = d === 0 ? 'Đây đã là đầu hiện tại' : d == null ? '' : 'Bấm để đặt đầu ở phía này';
    if (hd !== hoverDelta) { hoverDelta = hd; draw(true); }
  });
  cv.addEventListener('mouseleave', () => { hoverDelta = null; draw(true); });
  cv.addEventListener('click', (e) => {
    const d = deltaAt(e);
    if (d == null) return;
    if (d === 0) { toast('Phía này đã là đầu hiện tại'); return; }
    hoverDelta = null;
    rotate(d);
  });

  // Store có thể chưa sẵn lúc trang vừa tải: thử lại định kỳ
  setInterval(() => { if (!store) findStore(); draw(false); }, 1000);
    } catch (err) { console.error('[cvat-toolbar] Hướng cuboid không khởi động được:', err); } };
    if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
  }

  try { document.documentElement.dataset.catOrient = localStorage.getItem("cvat_toolbar_orient") || "1"; } catch (e) { document.documentElement.dataset.catOrient = "1"; }
  try { document.documentElement.dataset.catLock = localStorage.getItem("cvat_toolbar_lock") || "1"; } catch (e) { document.documentElement.dataset.catLock = "1"; }
  const s = document.createElement("script");
  s.textContent = `(${pageMain.toString()})();\n(${orientMain.toString()})();`;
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
  // el(tag, lớp CSS, chữ) — mọi phần giao diện dùng bộ lớp .cat-* chung (xem CSS ở đầu file)
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const setOn = (node, on) => {   // trạng thái bật của chip (lớp is-on + aria-pressed cho trình đọc màn hình)
    node.className = node.className.replace(/\s*\bis-on\b/g, "") + (on ? " is-on" : "");
    if (node.setAttribute) node.setAttribute("aria-pressed", on ? "true" : "false");
  };

  // ---------- thanh công cụ (chờ trang có <body>: script chạy từ document-start)
  function buildUI() {
    const root = document.documentElement;
    const bar = el("div", "cat-bar");
    // Gắn vào thanh tiêu đề CVAT, ngay trước icon GitHub (đầu .cvat-right-header, có ở cả CVAT 2.76 và 2.82).
    // CVAT có thể vẽ lại header khi chuyển trang -> kiểm tra & gắn lại định kỳ; trang không có header thì nổi ở góc phải dưới.
    function mount() {
      const host = document.querySelector(".cvat-right-header");
      if (host) {
        if (bar.parentNode !== host || host.firstChild !== bar) { bar.className = "cat-bar"; host.prepend(bar); }
      } else if (bar.parentNode !== document.body) {
        bar.className = "cat-bar is-floating"; document.body.appendChild(bar);
      }
    }
    // chip bật/tắt: sáng màu nhấn khi bật, lưu lựa chọn, báo sang trang qua data-*
    const chip = (text, title, on, onToggle) => {
      const b = el("button", "cat-chip");
      b.type = "button"; b.title = title;
      b.append(el("span", "cat-chip__dot"), document.createTextNode(text));
      let state = on;
      setOn(b, state);
      b.onclick = () => { state = !state; setOn(b, state); onToggle(state); };
      return b;
    };

    // nhóm 3D: chỉ hiện khi trang có point cloud
    const g3d = el("div", "cat-group");
    const whiteChip = chip("Điểm trắng", "Tắt màu riêng từng điểm (vertexColors), tô toàn bộ điểm #FFFFFF",
      store.get("cvat_toolbar_white_points") === "1",
      (on) => { root.dataset.catWhite = on ? "1" : "0"; store.set("cvat_toolbar_white_points", on ? "1" : "0"); });

    const size = el("label", "cat-field");
    size.title = "Phóng to điểm của point cloud 3D (1 = cỡ gốc). Chỉ đổi cách hiển thị";
    const sizeIn = el("input", "cat-range");
    sizeIn.type = "range"; sizeIn.min = "1"; sizeIn.max = "10"; sizeIn.step = "0.5";
    sizeIn.value = root.dataset.catSize || "3";
    const sizeVal = el("span", "cat-field__val", `×${sizeIn.value}`);
    sizeIn.oninput = () => {
      sizeVal.textContent = `×${sizeIn.value}`;
      root.dataset.catSize = sizeIn.value;
      store.set("cvat_toolbar_point_size", sizeIn.value);
    };
    size.append(el("span", "cat-field__label", "Cỡ điểm"), sizeIn, sizeVal);

    // vòng bán kính quanh tâm lidar (m), màu theo thứ tự: xanh lá < cam < đỏ (< tím)
    const ringChip = chip("Vòng", "Vẽ vòng bán kính quanh tâm LiDAR trên mặt đất (mét)",
      store.get("cvat_toolbar_rings") === "1",
      (on) => { root.dataset.catRings = on ? "1" : "0"; store.set("cvat_toolbar_rings", on ? "1" : "0"); });
    const ringIn = el("input", "cat-input cat-input--sm");
    ringIn.value = root.dataset.catRadii || "30,40,50";
    ringIn.title = "Bán kính (m), cách nhau bởi dấu phẩy. Enter để áp dụng";
    ringIn.setAttribute && ringIn.setAttribute("aria-label", "Bán kính vòng (mét)");
    const legend = el("span", "cat-legend-dots");
    const COLORS = ["#2fbf71", "#ff8a3d", "#e5484d", "#8b5cf6"];
    const drawLegend = () => {
      legend.textContent = "";
      ringIn.value.split(",").map(Number).filter((r) => r > 0).sort((a, b) => a - b).forEach((r, k) => {
        const d = el("span", "cat-legend-dot", String(r));
        d.style.setProperty ? d.style.setProperty("--c", COLORS[Math.min(k, 3)]) : (d.style.color = COLORS[Math.min(k, 3)]);
        legend.append(d);
      });
    };
    ringIn.onchange = () => {
      const v = ringIn.value.split(",").map((s) => Number(s.trim())).filter((r) => r > 0 && r <= 500);
      ringIn.value = v.length ? v.join(",") : "30,40,50";
      root.dataset.catRadii = ringIn.value;
      store.set("cvat_toolbar_radii", ringIn.value);
      drawLegend();
    };
    const ring = el("div", "cat-field");
    ring.append(ringChip, ringIn, legend);
    drawLegend();

    // bật/tắt bảng "Hướng cuboid" (đổi hướng đầu cuboid + đổi Shape/Track; SỬA dữ liệu)
    const orientChip = chip("Hướng cuboid", "Bảng đổi hướng đầu cuboid và đổi Shape ↔ Track. Phím: Alt+R, Alt+T, Alt+Shift+T. Sửa dữ liệu: nhớ Ctrl+S",
      root.dataset.catOrient !== "0",
      (on) => { root.dataset.catOrient = on ? "1" : "0"; store.set("cvat_toolbar_orient", root.dataset.catOrient); });

    // khoá chọn: rê chuột qua box khác (trên đường sang Top/Side/Front) không đổi box đang chọn; đổi box = click
    const lockChip = chip("Khoá chọn", "Chỉ đổi box đang chọn khi CLICK. Rê chuột qua box khác (trên đường sang Top/Side/Front) không làm đổi. Đổi box: click vào box khác, click chỗ trống để bỏ chọn, hoặc chọn ở thanh bên",
      root.dataset.catLock === "1",
      (on) => { root.dataset.catLock = on ? "1" : "0"; store.set("cvat_toolbar_lock", root.dataset.catLock); });

    g3d.append(whiteChip, el("span", "cat-sep"), size, el("span", "cat-sep"), ring, el("span", "cat-sep"), lockChip, orientChip);
    const blBtn = el("button", "cat-btn cat-btn--primary", "Lên backlog");
    blBtn.type = "button";
    blBtn.title = "Ghi một vấn đề vào problem backlog của team (AI soạn theo mẫu)";
    const sep3d = el("span", "cat-sep");
    bar.append(g3d, sep3d, blBtn);
    mount();
    setInterval(mount, 500);

    // báo trạng thái ban đầu cho phần chạy trong trang
    root.dataset.catWhite = store.get("cvat_toolbar_white_points") === "1" ? "1" : "0";
    root.dataset.catRings = store.get("cvat_toolbar_rings") === "1" ? "1" : "0";
    setInterval(() => {
      const has3d = Number(root.dataset.catPoints) > 0;
      g3d.style.display = has3d ? "" : "none";
      sep3d.style.display = has3d ? "" : "none";
    }, 500);

    blBtn.onclick = () => openBacklog();
  }
  if (document.body) buildUI(); else document.addEventListener("DOMContentLoaded", buildUI);

  // ---------- Lên backlog: viết tự do -> AI soạn theo mẫu -> người sửa/duyệt -> kiểm tra quy tắc -> pull/commit/push
  let pop = null;
  const closePop = () => { if (pop) { pop.remove(); pop = null; } };
  const LOAI = ["Guideline chưa nói tới", "Guideline mơ hồ", "Guideline mâu thuẫn", "Pain point công cụ", "Chờ đối chiếu guideline"];
  function openBacklog() {
    closePop();
    const w = where(), frame = w && w.job ? currentFrame() : null;
    // mở ngay dưới thanh tiêu đề (thanh công cụ nằm trên đó); trang không có header thì mở trên góc phải dưới
    const header = document.querySelector(".cvat-header");
    pop = el("div", "cat-panel cat-panel--wide");
    pop.style.cssText = header ? `right:16px;top:${Math.round(header.getBoundingClientRect().bottom) + 8}px` : "right:16px;bottom:72px";
    pop.setAttribute && pop.setAttribute("role", "dialog");

    const head = el("div", "cat-panel__head");
    const close = el("button", "cat-icon-btn", "✕");
    close.type = "button"; close.title = "Đóng"; close.onclick = closePop;
    head.append(el("span", "cat-panel__title", "📝 Lên problem backlog"), close);
    const body = el("div", "cat-panel__body cat-scroll");
    pop.append(head, body);

    const ctxLine = el("div", "cat-context", w && w.job ? `task ${w.task} · job ${w.job} · frame ${frame ?? "?"}` : "Ngoài job: không tự gắn link CVAT");
    body.append(ctxLine);
    const ta = (rows) => { const t = el("textarea", "cat-input"); t.rows = rows; return t; };
    const inp = () => el("input", "cat-input");
    const sel = (opts) => { const s = el("select", "cat-input"); opts.forEach(([v, t]) => { const o = el("option", "", t); o.value = v; s.append(o); }); return s; };
    const field = (parent, label, node, hint) => {
      const box = el("label", "cat-stack");
      box.append(el("span", "cat-label", label), node);
      if (hint) box.append(el("span", "cat-hint", hint));
      parent.append(box);
      return node;
    };

    const text = field(body, "Bạn gặp gì?", ta(4), "Viết tự do; AI sẽ soạn đúng mẫu của team");
    const row = el("div", "cat-grid2");
    const loai0 = field(row, "Loại", sel([["", "Để AI chọn"], ...LOAI.map(x => [x, x])]));
    const muc0 = field(row, "Mục guideline", inp());
    muc0.placeholder = "vd. 3. Trạng thái điểm";
    body.append(row);
    const saiSo0 = field(body, "Sai số cho phép", inp());
    saiSo0.placeholder = "vd. ±5 px cho `visible`; ±20 px cho `occluded`";
    const draftBtn = el("button", "cat-btn cat-btn--primary cat-btn--block", "✨ Soạn bằng AI");
    draftBtn.type = "button";
    const msg = el("div", "cat-msg");
    body.append(draftBtn, msg);

    const out = el("div", "cat-stack cat-stack--section");
    out.style.display = "none";
    body.append(out);
    let draft = null;
    const f = {};
    const mk = (k, label, node) => { f[k] = field(out, label, node); };
    out.append(el("div", "cat-section-title", "Bản AI soạn — xem và sửa trước khi ghi"));
    mk("summary", "Tóm tắt", inp());
    const row2 = el("div", "cat-grid2");
    f.loai = field(row2, "Loại", sel(LOAI.map(x => [x, x])));
    f.muc = field(row2, "Mục guideline", inp());
    out.append(row2);
    mk("anh", "Ảnh (tự lấy theo frame)", inp());
    mk("mo_ta", "Mô tả", ta(4));
    mk("sai_so", "Sai số cho phép", inp());
    mk("options", "Các cách hiểu / hướng cân nhắc · mỗi dòng một ý", ta(4));
    mk("cau_hoi", "Câu hỏi cho reviewer/mentor · mỗi dòng một câu", ta(3));
    mk("xu_ly_tam", "Xử lý tạm trong lúc chờ", inp());
    mk("duplicate_of", "Trùng với mục (AI đoán — xoá nếu chắc là khác)", inp());
    const preview = el("pre", "cat-pre");
    const commitBtn = el("button", "cat-btn cat-btn--primary cat-btn--block", "Kiểm tra, ghi và push");
    commitBtn.type = "button";
    out.append(el("span", "cat-label", "Xem trước markdown"), preview, commitBtn);

    // thông báo trong bảng thay cho alert(): kind = "ok" | "err" | "" (trung tính)
    const say = (t, kind = "") => { msg.textContent = t; msg.className = "cat-msg" + (kind ? " is-" + kind : ""); };
    const show = (r) => {
      const t = (r.errors && r.errors.length ? "Phải sửa:\n• " + r.errors.join("\n• ") + "\n" : "") +
        (r.warnings && r.warnings.length ? "Lưu ý:\n• " + r.warnings.join("\n• ") : "");
      say(t, r.errors && r.errors.length ? "err" : t ? "warn" : "");
    };
    draftBtn.onclick = async () => {
      if (!text.value.trim()) { say("Viết vài câu mô tả vấn đề trước đã.", "err"); text.focus && text.focus(); return; }
      draftBtn.disabled = true; draftBtn.textContent = "AI đang soạn…"; say("");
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
        preview.textContent = `→ ${draft.file} · mã ${draft.next_id} (chốt lại sau khi pull)\n\n` + draft.markdown;
        out.style.display = "";
        show(draft);
      } catch (e) { say("Soạn backlog lỗi: " + e.message + "\nĐã chạy python server/server.py và đặt OPENAI_API_KEY chưa?", "err"); }
      finally { draftBtn.disabled = false; draftBtn.textContent = "✨ Soạn lại bằng AI"; }
    };
    commitBtn.onclick = async () => {
      if (!draft) return;
      const entry = Object.assign({}, draft.entry, {
        summary: f.summary.value, loai: f.loai.value, muc: f.muc.value, mo_ta: f.mo_ta.value,
        anh: f.anh.value, sai_so: f.sai_so.value,
        options: f.options.value.split("\n").map(s => s.trim()).filter(Boolean),
        cau_hoi: f.cau_hoi.value.split("\n").map(s => s.trim()).filter(Boolean), xu_ly_tam: f.xu_ly_tam.value,
        duplicate_of: f.duplicate_of.value.trim() || null });
      if (!confirm(`Ghi mục này vào ${draft.file} và push lên repo team?`)) return;   // giữ bước xác nhận trước khi push
      commitBtn.disabled = true; commitBtn.textContent = "Đang pull · ghi · push…";
      try {
        const r = await call("POST", "/backlog/commit", { entry });
        if (!r.ok) { show(r); return; }
        say(`✔ Đã ghi ${r.id} vào ${r.file} và push (commit ${r.commit}).`, "ok");
        out.style.display = "none";
        draftBtn.textContent = "✨ Soạn mục khác";
      } catch (e) { say("Ghi backlog lỗi: " + e.message, "err"); }
      finally { commitBtn.disabled = false; commitBtn.textContent = "Kiểm tra, ghi và push"; }
    };
    document.body.appendChild(pop);
  }
})();
