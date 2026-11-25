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
const page = { EventTarget, WebGLRenderingContext: FakeGL };   // "thế giới" của trang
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
// <script> chèn vào trang: chạy textContent trong thế giới trang (window = page)
root.appendChild = (n) => { if (n.tag === "script") new Function("window", "document", "setInterval", n.textContent)(page, doc, fakeSetInterval); };
const saved = { cvat_toolbar_white_points: "1", cvat_toolbar_point_size: "4" };   // lần trước: bật Điểm trắng, cỡ điểm ×4
const store = { getItem: (k) => saved[k] ?? null, setItem() {} };
new Function("window", "document", "GM_xmlhttpRequest", "localStorage", "location", "setInterval", src)(
  {}, doc, () => {}, store, { pathname: "/tasks/622/jobs/2603", search: "", origin: "https://cvat.edufun.ai" }, fakeSetInterval);

assert.ok(page.__THREE_DEVTOOLS__, "hook phải gắn vào window của TRANG");
assert.strictEqual(root.dataset.catWhite, "1", "checkbox đã bật -> báo sang trang");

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

root.dataset.catWhite = "0"; tick();                              // bỏ tick checkbox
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
console.log("test OK: Điểm trắng + Cỡ điểm + Vòng bán kính (30/40/50 m, mặt đất, màu, không click trúng, đổi/tắt)");
