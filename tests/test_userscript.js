// Thử phần "Điểm trắng": userscript chèn <script> vào trang, trang bắt scene three.js qua __THREE_DEVTOOLS__,
// hai bên nói chuyện qua data-* trên <html>. Mô phỏng scene giống CVAT canvas3d (Points + PointsMaterial vertexColors=true).
const fs = require("fs");
const assert = require("assert");
const src = fs.readFileSync(process.argv[2], "utf8");

const timers = [];
const fakeSetInterval = (fn) => { timers.push(fn); return timers.length; };
const tick = () => timers.forEach((fn) => fn());

// WebGL giả: ghi lại shader được biên dịch và các lần đặt uniform
const glLog = { sources: [], uniforms: [] };
class FakeGL {
  shaderSource(sh, src) { glLog.sources.push(src); }
  drawArrays() {}
  drawElements() {}
  getParameter() { return this.prog; }
  getUniformLocation(prog, name) { return prog.uniforms.includes(name) ? { name } : null; }
  uniform1f(loc, v) { glLog.uniforms.push([loc.name, v]); }
}
FakeGL.prototype.POINTS = 0;
// "thế giới" của trang: window là EventTarget thật để thử chặn sự kiện "canvas.selected"
const page = Object.assign(new EventTarget(), { EventTarget, WebGLRenderingContext: FakeGL });
const root = { dataset: {} };                        // <html>, dùng chung giữa hai thế giới
let bodyChildren = [];
const doc = {
  documentElement: root, head: null, body: { appendChild: (n) => bodyChildren.push(n) },
  createElement: (tag) => {
    const n = { tag, style: {}, children: [], append(...c) { this.children.push(...c); }, remove() {} };
    return n;
  },
  createTextNode: (t) => ({ text: t }), addEventListener() {}, querySelector: () => null,
};
// <script> chèn vào trang: chạy textContent trong thế giới trang (window = page).
// new Function biên dịch CẢ đoạn (Điểm trắng + Hướng cuboid): sai cú pháp ở đâu cũng lỗi ngay tại đây.
let injected = "";
const pageErrors = [];
const realErr = console.error;
root.appendChild = (n) => {
  if (n.tag !== "script") return;
  injected = n.textContent;
  console.error = (...a) => pageErrors.push(a.map(String).join(" "));   // trang giả không có canvas/querySelector
  try { new Function("window", "document", "setInterval", n.textContent)(page, doc, fakeSetInterval); }
  finally { console.error = realErr; }
};
const saved = { cvat_toolbar_white_points: "1", cvat_toolbar_point_size: "4" };   // lần trước: bật Điểm trắng, cỡ điểm ×4
const store = { getItem: (k) => saved[k] ?? null, setItem() {} };
new Function("window", "document", "GM_xmlhttpRequest", "localStorage", "location", "setInterval", src)(
  {}, doc, () => {}, store, { pathname: "/tasks/622/jobs/2603", search: "", origin: "https://cvat.edufun.ai" }, fakeSetInterval);

assert.ok(page.__THREE_DEVTOOLS__, "hook phải gắn vào window của TRANG");
assert.strictEqual(root.dataset.catWhite, "1", "checkbox đã bật -> báo sang trang");

// ---- Hướng cuboid: chèn vào TRANG, lỗi được bọc (không làm hỏng tính năng khác), mặc định bật
assert.ok(injected.includes("data-cuboid-orient") && injected.includes("findStore") && injected.includes("function rotated"),
  "mã Hướng cuboid phải được chèn vào trang (store Redux chỉ thấy được từ trang)");
assert.ok(pageErrors.length === 1 && pageErrors[0].includes("Hướng cuboid không khởi động được"),
  "trang giả thiếu DOM thật -> Hướng cuboid báo lỗi gọn, không văng ra ngoài: " + pageErrors.join(" | "));
assert.strictEqual(root.dataset.catOrient, "1", "Hướng cuboid mặc định bật");

// ---- Khoá chọn: chặn "canvas.selected" do rê chuột, cho qua khi click; listener của CVAT đăng ký SAU bộ lọc
assert.strictEqual(root.dataset.catLock, "1", "Khoá chọn mặc định bật");
let cvatSelected = [];
page.addEventListener("canvas.selected", (e) => cvatSelected.push(e.detail.clientID));     // giao diện CVAT
const hover = (id) => page.dispatchEvent(new CustomEvent("canvas.selected", { cancelable: true, detail: { clientID: id } }));
const clickCanvas = () => { page.tagName = "CANVAS"; page.dispatchEvent(new Event("click")); delete page.tagName; };
hover(16);
hover(null);                                                   // rê ra chỗ trống cũng không bỏ chọn
assert.deepStrictEqual(cvatSelected, [], "rê chuột qua box khác: CVAT KHÔNG đổi box đang chọn");
assert.strictEqual(root.dataset.catLockBlocked, "2");
clickCanvas(); hover(16);                                      // CVAT phát ngay trong lúc xử lý click
assert.deepStrictEqual(cvatSelected, [16], "click vào box: vẫn chọn được");
root.dataset.catLock = "0"; hover(17);
assert.deepStrictEqual(cvatSelected, [16, 17], "tắt Khoá chọn: CVAT hoạt động như cũ");
root.dataset.catLock = "1";
// Toán xoay của bản gốc: 180° giữ L/W, ±90° đổi chỗ L/W, tâm và H giữ nguyên
const rotatedSrc = injected.match(/function rotated\(points, delta, wrap\) \{[\s\S]*?\n  \}/)[0];
const normSrc = injected.match(/const normAngle = [^\n]*/)[0];
const rotated = new Function(`${normSrc}\n${rotatedSrc}\nreturn rotated;`)();
const pts0 = [1, 2, 0.5, 0, 0, 0.3, 4.5, 1.9, 1.6];
const r180 = rotated(pts0, Math.PI, true), r90 = rotated(pts0, Math.PI / 2, true);
assert.ok(Math.abs(r180[5] - (0.3 + Math.PI - 2 * Math.PI)) < 1e-9 && r180[6] === 4.5 && r180[7] === 1.9, "180°: yaw +π (chuẩn hoá), L/W giữ");
assert.ok(Math.abs(r90[5] - (0.3 + Math.PI / 2)) < 1e-9 && r90[6] === 1.9 && r90[7] === 4.5, "90°: đổi chỗ L/W");
assert.deepStrictEqual([r90[0], r90[1], r90[2], r90[8]], [1, 2, 0.5, 1.6], "tâm và H giữ nguyên");
assert.ok(Math.abs(rotated(pts0, Math.PI, false)[5] - (0.3 + Math.PI)) < 1e-9, "keyframe track: không chuẩn hoá góc");

function color(hex) { return { v: hex, getHex() { return this.v; }, setHex(h) { this.v = h; } }; }
// three.js giả tối thiểu: đủ cho Điểm trắng + vẽ vòng (constructor mượn từ đám điểm)
class Attr { constructor(arr, size) { this.array = arr; this.itemSize = size; this.count = arr.length / size; }
  getZ(i) { return this.array[3 * i + 2]; } }
class Geo { constructor() { this.attrs = {}; this.disposed = false; } setAttribute(n, a) { this.attrs[n] = a; }
  getAttribute(n) { return this.attrs[n]; } dispose() { this.disposed = true; } }
class Mat { constructor(p = {}) { this.color = color(p.color ?? 0xffffff); this.vertexColors = p.vertexColors ?? true;
  this.size = p.size; this.sizeAttenuation = p.sizeAttenuation; this.userData = {}; this.needsUpdate = false; } dispose() {} }
class Pts { constructor(g, m) { this.isPoints = true; this.geometry = g; this.material = m; this.children = []; this.userData = {}; }
  add(c) { this.children.push(c); } remove(c) { this.children = this.children.filter((x) => x !== c); }
  traverse(fn) { fn(this); this.children.slice().forEach((c) => (c.traverse ? c.traverse(fn) : fn(c))); } }
function material() { return new Mat({ vertexColors: true }); }
function cloud() {      // đám điểm lidar giả: mặt đất z = -1.8, vài điểm cao
  const zs = []; for (let i = 0; i < 1000; i++) zs.push(i < 900 ? -1.8 : 2);
  const g = new Geo(); g.setAttribute("position", new Attr(new Float32Array(zs.flatMap((z) => [1, 1, z])), 3));
  return new Pts(g, material());
}
function scene(objs) { return { isScene: true, traverse(fn) { objs.forEach((o) => (o.traverse ? o.traverse(fn) : fn(o))); } }; }

const pts = cloud();
pts.material.color.setHex(0x123456);
const cube = { isMesh: true, material: { color: color(0xff0000), vertexColors: false, userData: {} } };
page.__THREE_DEVTOOLS__.dispatchEvent(new CustomEvent("observe", { detail: scene([pts, cube]) }));
tick();
assert.strictEqual(root.dataset.catPoints, "1", "trang báo lại 1 đám điểm -> checkbox hiện");
assert.strictEqual(pts.material.vertexColors, false);
assert.strictEqual(pts.material.color.getHex(), 0xffffff);
assert.strictEqual(cube.material.color.getHex(), 0xff0000, "cuboid giữ nguyên màu");

const pts2 = cloud();                                              // đổi frame
page.__THREE_DEVTOOLS__.dispatchEvent(new CustomEvent("observe", { detail: scene([pts2]) }));
tick();
assert.strictEqual(pts2.material.vertexColors, false, "frame mới cũng trắng");

root.dataset.catWhite = "0"; tick();                              // tắt chip "Điểm trắng"
assert.strictEqual(pts.material.vertexColors, true, "tắt: trả vertexColors gốc");
assert.strictEqual(pts.material.color.getHex(), 0x123456, "tắt: trả màu gốc");
// ---- cỡ điểm
assert.strictEqual(root.dataset.catSize, "4", "cỡ điểm đã nhớ được báo sang trang ngay từ đầu");
const gl = new FakeGL();
const pointsVS = "uniform float size;\nvoid main() {\n  gl_PointSize = size;\n  gl_PointSize *= ( scale / - mvPosition.z );\n}";
gl.shaderSource({}, pointsVS);
gl.shaderSource({}, "void main() { gl_Position = vec4(0.0); }");        // shader của cuboid: không được đụng
assert.ok(glLog.sources[0].includes("uniform float uCatMul;") && glLog.sources[0].includes("gl_PointSize = size * uCatMul;"), glLog.sources[0]);
assert.ok(!glLog.sources[1].includes("uCatMul"), "shader không phải điểm giữ nguyên");
assert.strictEqual(root.dataset.catSizePatched, "1");
tick();                                                                   // trang đọc cỡ điểm mới nhất
gl.prog = { uniforms: ["uCatMul"] };
gl.drawArrays(gl.POINTS, 0, 10);
gl.drawElements(gl.POINTS, 10, 0, 0);                                    // bản gốc thiếu: điểm sẽ biến mất
gl.drawArrays(4 /* TRIANGLES */, 0, 3);                                   // vẽ cuboid: không đặt uniform
assert.deepStrictEqual(glLog.uniforms, [["uCatMul", 4], ["uCatMul", 4]], JSON.stringify(glLog.uniforms));
root.dataset.catSize = "2.5"; tick(); gl.drawArrays(gl.POINTS, 0, 10);  // kéo thanh trượt
assert.deepStrictEqual(glLog.uniforms.at(-1), ["uCatMul", 2.5]);
// ---- vòng bán kính
assert.strictEqual(root.dataset.catRadii, "30,40,50", "bán kính mặc định");
assert.strictEqual(pts.children.length, 0, "chưa bật thì không vẽ vòng");
root.dataset.catWhite = "1"; root.dataset.catRings = "1"; tick();
const rs = pts.children.filter((c) => c.userData.catRing);
assert.strictEqual(rs.length, 3, "3 vòng 30/40/50");
const rOf = (ring) => { const a = ring.geometry.getAttribute("position").array; return Math.hypot(a[0], a[1]); };
assert.deepStrictEqual(rs.map((r) => Math.round(rOf(r))), [30, 40, 50]);
assert.ok(Math.abs(rs[0].geometry.getAttribute("position").array[2] - -1.8) < 1e-6, "vòng nằm ở độ cao mặt đất ước lượng");
assert.deepStrictEqual(rs.map((r) => r.material.color.getHex()), [0x2fbf71, 0xff8a3d, 0xe5484d], "màu xanh lá < cam < đỏ");
assert.strictEqual(rs[2].geometry.getAttribute("position").count, Math.ceil(2 * Math.PI * 50 / 0.1), "điểm mỗi 10 cm");
assert.strictEqual(rs[0].raycast(), undefined, "vòng không nhận click của CVAT");
assert.strictEqual(root.dataset.catPoints, "2", "vòng KHÔNG tính là point cloud (2 đám điểm thật: pts, pts2)");
assert.notStrictEqual(rs[0].material.color.getHex(), 0xffffff, "Điểm trắng không tô trắng vòng");
tick();
assert.strictEqual(pts.children.length, 3, "không vẽ chồng mỗi 0,5 giây");
root.dataset.catRadii = "25,50"; tick();
assert.deepStrictEqual(pts.children.map((r) => Math.round(rOf(r))), [25, 50], "đổi bán kính -> vẽ lại");
assert.ok(rs.every((r) => r.geometry.disposed), "vòng cũ được giải phóng bộ nhớ");
root.dataset.catRings = "0"; tick();
assert.strictEqual(pts.children.length, 0, "tắt -> xoá vòng");
// ---- Đổi loại Shape <-> Track (1a + 2a) với cvat-core giả
(async () => {
  const convSrc = injected.match(/async function convertType\(\) \{[\s\S]*?\n  \}\n/)[0];
  // mô hình: shape sống ở 1 frame; track có keyframe {frame: {points, outside}}, nội suy tuyến tính giữa keyframe
  function makeJob(objs, stopFrame = 20, failPut = false) {
    let nextId = 100;
    const actions = [];
    class ObjectState {
      constructor(d) { Object.assign(this, d); }
      async save() { const o = objs.get(this.clientID); o.kf[this.frame] = { points: this.points, outside: this.outside }; actions.push(["save", this.clientID, this.frame]); }
      async delete() { objs.delete(this.clientID); actions.push(["delete", this.clientID]); return true; }
    }
    // như cvat-core: get(frame, allTracks=false) bỏ track đang outside; allTracks=true thì trả về kèm outside=true
    const at = (o, f, allTracks) => {
      if (o.type === "shape") return o.frame === f ? { points: o.points, outside: false } : null;
      const ks = Object.keys(o.kf).map(Number).sort((a, b) => a - b);
      const prev = ks.filter((k) => k <= f).pop();
      if (prev === undefined) return null;
      if (o.kf[prev].outside) return allTracks ? { points: o.kf[prev].points, outside: true } : null;
      const nxt = ks.find((k) => k > f);
      if (nxt === undefined || o.kf[nxt].outside) return { points: o.kf[prev].points, outside: false };
      const t = (f - prev) / (nxt - prev);
      return { points: o.kf[prev].points.map((v, i) => v + (o.kf[nxt].points[i] - v) * t), outside: false };
    };
    const job = {
      stopFrame,
      annotations: {
        async get(f, allTracks = false) {
          return [...objs.entries()].map(([id, o]) => { const s = at(o, f, allTracks); return s && new ObjectState({ clientID: id,
            objectType: o.type, shapeType: "cuboid", frame: f, points: s.points, outside: s.outside, label: o.label,
            attributes: o.attributes, occluded: false, zOrder: 0, lock: !!o.lock, descriptions: [] }); }).filter(Boolean);
        },
        async put(arr) {
          if (failPut) throw new Error("server từ chối");
          return arr.map((s) => { const id = nextId++;
            objs.set(id, s.objectType === "track" ? { type: "track", label: s.label, attributes: s.attributes, kf: { [s.frame]: { points: s.points, outside: false } } }
              : { type: "shape", frame: s.frame, points: s.points, label: s.label, attributes: s.attributes });
            actions.push(["put", id, s.objectType]); return id; });
        },
      },
    };
    return { job, actions };
  }
  async function run(objs, frame, selId, opts = {}) {
    const { job, actions } = makeJob(objs, opts.stop, opts.failPut);
    const sel = (await job.annotations.get(frame)).find((s) => s.clientID === selId) || { clientID: selId, objectType: "track", shapeType: "cuboid", points: [0, 0, 0, 0, 0, 0, 1, 1, 1], lock: false };
    const env = { msgs: [], dispatched: [] };
    const make = new Function("env", "ctxObj", `
      let busy = false, lastKey = '';
      const isCuboid = (s) => !!s && String(s.shapeType).toLowerCase() === 'cuboid' && s.points && s.points.length >= 9;
      const isTrack = (s) => !!s && String(s.objectType).toLowerCase() === 'track';
      const getCtx = () => ctxObj;
      const toast = (m, err) => env.msgs.push((err ? 'ERR ' : '') + m);
      const refresh = async () => {};
      const scheduleDraw = () => {};
      const document = { documentElement: { dataset: {} } };
      ${convSrc}
      return convertType;`);
    const ctxObj = { job, frame, state: Object.assign(sel, opts.lock ? { lock: true } : {}),
      store: { dispatch: (a) => env.dispatched.push(a) } };
    await make(env, ctxObj)();
    return { env, actions, job };
  }
  const P = [5, -3, 0.8, 0, 0, 1.2, 4.5, 1.9, 1.6], lbl = { id: 1, name: "Car" }, attrs = { 9: "parked" };

  // 1b. Shape -> Track: track bắt đầu ở frame 5 và KÉO DÀI qua các frame sau; shape cũ bị xoá SAU khi tạo track
  let objs = new Map([[7, { type: "shape", frame: 5, points: P, label: lbl, attributes: attrs }]]);
  let r = await run(objs, 5, 7);
  assert.deepStrictEqual(r.actions.map((a) => a[0]), ["put", "delete"], "tạo track -> xoá shape (không tự thêm outside)");
  assert.ok(!objs.has(7) && objs.get(100).type === "track", "shape #7 đã thành track #100");
  assert.deepStrictEqual((await r.job.annotations.get(5)).map((s) => [s.clientID, s.points]), [[100, P]], "frame 5: track giữ nguyên vị trí/góc/kích thước");
  assert.deepStrictEqual((await r.job.annotations.get(6)).map((s) => [s.clientID, s.points]), [[100, P]], "frame 6: track vẫn còn (kéo dài)");
  assert.deepStrictEqual((await r.job.annotations.get(20)).map((s) => s.clientID), [100], "tới cuối job vẫn còn track");
  assert.deepStrictEqual(await r.job.annotations.get(4), [], "trước frame bắt đầu: chưa có track");
  assert.deepStrictEqual(Object.keys(objs.get(100).kf), ["5"], "chỉ 1 keyframe tại frame 5");
  assert.strictEqual(objs.get(100).label, lbl); assert.deepStrictEqual(objs.get(100).attributes, attrs);
  assert.deepStrictEqual(r.env.dispatched[0], { type: "ACTIVATE_OBJECT", payload: { activatedStateID: 100, activatedElementID: null, activatedAttributeID: null } });
  assert.ok(r.env.msgs[0].startsWith("✔ Đã đổi #7 shape → track thành #100 (frame 5)\nTrack kéo dài tới cuối job"), r.env.msgs[0]);

  // 2a. Track -> Shape: shape tại frame 5 lấy vị trí NỘI SUY, track bị xoá
  const P0 = [0, 0, 0, 0, 0, 0, 4, 2, 1.5], P10 = [10, 0, 0, 0, 0, 0, 4, 2, 1.5];
  objs = new Map([[3, { type: "track", label: lbl, attributes: attrs, kf: { 0: { points: P0, outside: false }, 10: { points: P10, outside: false } } }]]);
  r = await run(objs, 5, 3);
  assert.deepStrictEqual(r.actions.map((a) => a[0]), ["put", "delete"]);
  assert.ok(!objs.has(3) && objs.get(100).type === "shape" && objs.get(100).frame === 5, "track #3 đã thành shape #100 ở frame 5");
  assert.strictEqual(objs.get(100).points[0], 5, "lấy vị trí nội suy (x = 5 giữa keyframe 0 và 10)");

  // từ chối: track đang outside ở frame này / cuboid khoá / chưa chọn
  objs = new Map([[3, { type: "track", label: lbl, attributes: {}, kf: { 0: { points: P0, outside: false }, 4: { points: P0, outside: true } } }]]);
  r = await run(objs, 6, 3);
  assert.ok(r.env.msgs[0].startsWith("ERR Track đang outside") && objs.has(3) && r.actions.length === 0, "track outside: không làm gì");
  objs = new Map([[7, { type: "shape", frame: 5, points: P, label: lbl, attributes: {} }]]);
  r = await run(objs, 5, 7, { lock: true });
  assert.ok(r.env.msgs[0].includes("khoá") && objs.has(7) && r.actions.length === 0, "cuboid khoá: không làm gì");

  // lỗi khi tạo object mới -> object cũ KHÔNG bị xoá
  objs = new Map([[7, { type: "shape", frame: 5, points: P, label: lbl, attributes: {} }]]);
  r = await run(objs, 5, 7, { failPut: true });
  assert.ok(objs.has(7) && r.env.msgs[0].startsWith("ERR Lỗi đổi loại: server từ chối"), "put lỗi: shape cũ còn nguyên");

  console.log("test OK: Điểm trắng + Cỡ điểm + Vòng bán kính + Khoá chọn + Hướng cuboid + Đổi Shape↔Track (track kéo dài / shape nội suy, từ chối, an toàn khi lỗi)");
})().catch((e) => { console.error(e); process.exit(1); });
