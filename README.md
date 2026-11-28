# CVAT Annotator Toolbar

Thanh công cụ gắn vào **thanh tiêu đề CVAT** giúp người gán nhãn làm nhanh và đúng guideline hơn:

![CVAT Annotator Toolbar trên job 3D: thanh công cụ ở thanh tiêu đề (Điểm trắng, Cỡ điểm, Vòng, Khoá chọn, Hướng cuboid, Lên backlog), point cloud trắng và bảng Hướng cuboid](docs/screenshot.png)

*Job point cloud 3D trên CVAT: thanh công cụ nằm trên thanh tiêu đề, "Điểm trắng" đang bật, ba vòng bán kính
**30 m** (xanh lá), **40 m** (cam), **50 m** (đỏ) quanh tâm lidar giúp biết object nào nằm trong giới hạn cần vẽ.*

| Mục | Khi nào hiện | Làm gì | Cần server? |
|---|---|---|---|
| **Điểm trắng** (chip) | trang có point cloud 3D | tắt màu riêng từng điểm (`vertexColors`), tô điểm `#FFFFFF`; tắt chip trả lại màu gốc | không |
| **Cỡ điểm ×** | trang có point cloud 3D | phóng to điểm 1–10 lần (1 = cỡ gốc của CVAT) | không |
| **Vòng** (chip) + ô `30,40,50` | trang có point cloud 3D | vẽ vòng bán kính quanh tâm lidar trên mặt đất (xanh lá < cam < đỏ) để vẽ đúng giới hạn khoảng cách | không |
| **Khoá chọn** (chip) | job 3D (bật sẵn) | rê chuột qua box khác (trên đường sang Top/Side/Front) **không làm đổi** box đang chọn; đổi box = click, bỏ chọn = click chỗ trống, hoặc chọn ở thanh bên | không |
| **Hướng cuboid** (chip) | job 3D (bật sẵn) | bảng nổi "🧭 Hướng cuboid": đổi hướng đầu cuboid (xoay 180° / ±90°) mà **giữ nguyên khung**; cả track hoặc chỉ frame đang xem; nút **⇄ đổi Shape ↔ Track** | không |
| **Lên backlog** | luôn | viết tự do → AI soạn theo mẫu của team → kiểm tra → ghi vào `problem-backlog-tuan-N.md` và push lên repo team | **có** |

Ba mục đầu chạy hoàn toàn trong trình duyệt và **chỉ đổi cách hiển thị trên máy bạn**: không sửa dữ liệu, annotation hay server CVAT.
**Hướng cuboid thì SỬA annotation** (góc yaw, đổi chỗ L/W khi xoay 90°) — xong nhớ **Ctrl+S** để lưu, **Ctrl+Z** để hoàn tác.
Đã chạy trên CVAT 2.76 (cvat.edufun.ai) và kiểm theo mã CVAT 2.82.

---

## 1. Tích hợp nhanh: chỉ các mục hiển thị 3D (5 phút, không cần server)

1. Cài tiện ích **[Tampermonkey](https://www.tampermonkey.net/)** cho Chrome hoặc Edge.
2. Mở `chrome://extensions` (Edge: `edge://extensions`) → bật **Developer mode** → Tampermonkey → **Details** → bật **Allow User Scripts**.
   Thiếu bước này Chrome chặn mọi userscript (menu Tampermonkey hiện dải xanh "Please enable Allow User Scripts").
3. Tampermonkey → **Create a new script** → xoá nội dung mẫu → dán toàn bộ [`userscript/cvat-annotator-toolbar.user.js`](userscript/cvat-annotator-toolbar.user.js) → **Ctrl+S**.
4. **CVAT của bạn không phải `cvat.edufun.ai` hay `localhost:8080`?** Thêm một dòng `@match` ở đầu script, ví dụ:
   ```js
   // @match        https://cvat.ten-cong-ty.com/*
   ```
5. Mở một job 3D và tải lại bằng **Ctrl+Shift+R**. Thanh công cụ (nền tối) nằm trên thanh tiêu đề CVAT, cạnh icon GitHub; bấm vào chip để bật/tắt (sáng xanh = đang bật).

> Script cần chạy **trước khi CVAT tải** (`@run-at document-start`) để bắt được scene 3D và shader điểm.
> Mở job mà chưa thấy các mục 3D thì tải lại trang.

## 2. Tích hợp "Lên backlog" (cần server trên máy)

Yêu cầu: **Python 3.10+**, **git** đã đăng nhập GitHub bằng tài khoản **có quyền push** vào repo backlog của team,
và một **API key OpenAI**. Không cần cài thêm thư viện Python nào.

```bash
git clone https://github.com/quocmanh0502/cvat-annotator-toolbar.git
cd cvat-annotator-toolbar
```

**Đặt API key OpenAI** — một lần, trong biến môi trường. **Không bao giờ dán key vào code hay commit lên git.**
```powershell
# Windows (PowerShell)
[Environment]::SetEnvironmentVariable('OPENAI_API_KEY','<key của bạn>','User')
```
```bash
# macOS / Linux
echo 'export OPENAI_API_KEY="<key của bạn>"' >> ~/.bashrc && source ~/.bashrc
```

**Trỏ tới repo backlog của team** (mặc định là repo `AI20K-Build-Phase-Cohort-5/A-018`; team khác thì đặt biến này):
```powershell
$env:BACKLOG_REPO_URL = "https://github.com/<org>/<repo>.git"
```

**Chạy server** và để cửa sổ chạy suốt:
```powershell
$env:PYTHONUTF8 = 1; python server/server.py
```
Thấy `Server CVAT Annotator Toolbar: http://127.0.0.1:5055` là được (kiểm tra: mở http://127.0.0.1:5055/health).
Lần đầu bấm **Lên backlog**, Tampermonkey hỏi quyền kết nối `127.0.0.1` → chọn **Always allow**.

Kiểm tra quyền push (cần GitHub CLI): `gh api repos/<org>/<repo> --jq .permissions.push` → `true`.

### Biến môi trường

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `OPENAI_API_KEY` | — (bắt buộc) | key OpenAI. Trên Windows server đọc cả biến **User**, nên đổi key không cần mở cửa sổ mới |
| `OPENAI_MODEL` | `gpt-4.1-mini` | model soạn nháp |
| `BACKLOG_REPO_URL` | repo A-018 | repo chứa `problem-backlog-tuan-N.md` |
| `BACKLOG_REPO_DIR` | `work/team_repos/<tên repo>` | nơi clone repo team |
| `BACKLOG_FILE` | file tuần mới nhất | ép ghi vào một file cụ thể |
| `CVAT_URL` | `https://cvat.edufun.ai` | link mặc định nếu trang không gửi |

## 3. Lên backlog ghi như thế nào

Repo team chia backlog theo tuần: `problem-backlog-tuan-1.md`, `problem-backlog-tuan-2.md`, ...

- Ghi vào file tuần **mới nhất** (số tuần lớn nhất). Sang tuần mới, team chỉ cần tạo file tuần đó (có bảng **Danh sách**).
- Mã **đánh lại theo tuần**: số `P-XXX` lớn nhất **trong file tuần đó** + 1 (tuần mới bắt đầu `P-001`).
  Mã được lấy **sau khi `git pull`**, nên hai người ghi cùng lúc không trùng; push bị từ chối thì tự pull và thử lại.
- Thêm **1 dòng cuối bảng Danh sách** và **mục chi tiết ở cuối file** (tăng dần, ngăn bằng `---`):
  Loại · Mục guideline · Người phát hiện · Job/frame · Ảnh · Mô tả · Sai số cho phép · Các cách hiểu · Câu hỏi · Xử lý tạm · Trạng thái `🔴 Mở`.
- **Kiểm tra trước khi ghi** (bằng quy tắc, không phụ thuộc AI): đủ trường, loại hợp lệ, "Guideline mơ hồ" có ≥ 2 cách hiểu,
  link đúng dạng, không có ký tự `|` làm vỡ bảng, **không trùng** mục đã có ở mọi tuần (báo kèm tuần, vd. `P-012 (tuan-2)`).
- Người phát hiện, link job/frame và tên ảnh lấy từ **phiên đăng nhập CVAT trên trình duyệt** — không cần mật khẩu CVAT.
- Luôn có bước **xem trước và sửa** từng trường; bấm "Kiểm tra, ghi và push" mới tạo **commit thật trên `main`** của repo team, mang tên bạn.

## 4. Cấu trúc

```text
userscript/cvat-annotator-toolbar.user.js   # dán vào Tampermonkey
server/server.py                            # server local cho "Lên backlog" (127.0.0.1:5055, chỉ nghe trên máy)
server/backlog.py                           # soạn (OpenAI) + kiểm tra + git pull/commit/push
templates/problem-backlog.md                # mẫu, chỉ dùng khi repo team còn trống
tests/test_userscript.js                    # tự kiểm userscript với three.js / WebGL giả
docs/screenshot.png                         # ảnh minh hoạ trong README
work/                                       # không commit: bản clone repo team
```

## 5. Kiểm tra

```bash
python server/backlog.py                                          # -> cvat_backlog selftest OK
node tests/test_userscript.js userscript/cvat-annotator-toolbar.user.js
```

## 6. Gỡ rối

| Triệu chứng | Cách xử lý |
|---|---|
| Không thấy thanh công cụ | bật **Allow User Scripts**; script đang bật; có `@match` đúng tên miền; Ctrl+Shift+R |
| Thấy "Lên backlog" nhưng không có các mục 3D | trang chưa có point cloud, hoặc script chạy trễ → Ctrl+Shift+R. Console (F12): `__catApplyWhite(true)` > 0 là đã bắt được scene |
| Cỡ điểm không đổi | Console phải có dòng `[cvat-toolbar] đã patch shader điểm`; không có thì tải lại trang |
| "không gọi được server" | chưa chạy `python server/server.py`, hoặc chưa cho phép Tampermonkey kết nối `127.0.0.1` |
| "OpenAI từ chối (... expired_secret_key)" | key hết hạn/bị thu hồi: tạo key mới, đặt lại `OPENAI_API_KEY`, chạy lại server |
| "push thất bại" | tài khoản git trên máy không có quyền push vào repo team |
| Vòng bán kính lệch | point cloud phải ở hệ toạ độ lidar (tâm = 0,0,0); bán kính theo đơn vị của file (thường là mét) |

## 7. Khoá chọn

**Pain point:** bấm vào một box để sửa, rồi đưa chuột sang khung Top/Side/Front — trên đường đi lỡ rê qua box khác thì
CVAT tự chọn box đó, tới nơi thì các khung đang hiện box khác chứ không phải box mình muốn.

**Cách tool xử lý:** CVAT phát sự kiện `canvas.selected` cả khi **rê chuột** lẫn khi **click**. Khi chip **Khoá chọn** bật,
tool chỉ cho qua sự kiện phát ra **ngay sau một cú click** (< 400 ms); sự kiện do rê chuột bị chặn trước khi tới giao diện CVAT.

- Chọn box: **click** vào box. Bỏ chọn: **click chỗ trống**. Chọn ở **thanh bên** vẫn dùng như thường.
- Rê chuột đi đâu cũng không đổi box đang chọn (kể cả rê ra chỗ trống).
- Không sửa dữ liệu. Tắt chip là CVAT trở lại cách chọn-khi-rê như cũ.

## 8. Hướng cuboid

Tích hợp từ userscript *CVAT 3D Cuboid Orientation Fix* v1.2.0 (giữ nguyên logic). Dùng khi cuboid vẽ đúng khung nhưng
**đầu xe (trục x, mũi tên đỏ) chĩa sai phía**.

1. Chọn một cuboid trong job 3D. Bảng **🧭 Hướng cuboid** (góc phải dưới, kéo tiêu đề để dời, `▁` thu gọn, `⟳` xoay hình
   cho giống view Top) vẽ cuboid nhìn từ trên xuống cùng các điểm quanh nó: **đỏ = đầu (x) · xanh lá = bên trái (y) · ⊙ xanh biển = z lên**.
2. Rê chuột lên hình: trục **sau khi xoay** hiện đậm ("Đầu mới"). **Bấm vào phía muốn làm đầu**, hoặc dùng nút / phím:
   **Alt+R** 180° · **Alt+T** +90° · **Alt+Shift+T** −90°.
3. Tâm, đáy và chiều cao giữ nguyên; xoay 90° thì L và W đổi chỗ nên khung vẫn y như cũ.
4. **Track: xoay cả mọi keyframe** (bật sẵn): xoay mọi keyframe của track (bỏ qua keyframe outside / đang khoá). Tắt: chỉ frame đang xem.
5. **Ctrl+Z** hoàn tác (mỗi keyframe một bước) · **Ctrl+S** để lưu lên server.

**⇄ Đổi loại Shape ↔ Track** (nút cuối bảng, dùng khi lỡ vẽ sai loại):
- **Shape → Track:** tạo track có keyframe tại frame đang xem; track **kéo dài qua các frame sau** (đứng yên ở vị trí này
  tới cuối job) như track CVAT bình thường. Tua các frame sau để **chỉnh khung** (mỗi lần chỉnh thành keyframe, CVAT nội suy ở giữa)
  và **đặt outside** ở frame vật ra khỏi tầm nhìn — quên chỉnh thì các frame sau sẽ sai khung.
- **Track → Shape:** tạo shape ở **frame đang xem** từ vị trí nội suy của track tại frame đó, rồi xoá **cả track**
  (các frame khác của track mất theo — chỉ dùng khi track là vẽ nhầm).
- Giữ nhãn, thuộc tính, vị trí, góc, kích thước; object mới có **ID mới**. Tạo object mới trước, xoá cũ sau (lỗi giữa chừng không mất dữ liệu).
- Từ chối khi cuboid đang khoá hoặc track đang outside ở frame này. **Ctrl+Z** hoàn tác (vài bước) · **Ctrl+S** để lưu.

Tắt chip **Hướng cuboid** trên thanh công cụ để ẩn bảng và tắt phím tắt. Đã cài bản userscript riêng thì chỉ một bản chạy (không chạy 2 lần).

## 9. Cách hoạt động (cho người muốn sửa)

- **Điểm trắng / Vòng:** three.js trong CVAT báo mỗi scene mới qua hook `__THREE_DEVTOOLS__`; script chỉ **đọc** scene,
  đổi material của đám điểm và gắn thêm vòng (con của đám điểm, không nhận click). Phần này chèn vào trang bằng `<script>`
  vì Tampermonkey (Manifest V3) chạy userscript ở "thế giới" JS tách biệt với trang.
- **Cỡ điểm:** sửa shader điểm của three.js (`gl_PointSize = size` → `size * uCatMul`) trước khi CVAT biên dịch.
- **Hướng cuboid:** tìm store Redux của CVAT qua React fiber trên `#root`, đọc cuboid đang chọn, gán `points` mới rồi
  `save()` và dispatch `UPDATE_ANNOTATIONS_SUCCESS` để giao diện cập nhật; cũng được chèn vào trang bằng `<script>`.
- **Lên backlog:** userscript gọi server local bằng `GM_xmlhttpRequest` (không bị chặn mixed content khi CVAT chạy https).
