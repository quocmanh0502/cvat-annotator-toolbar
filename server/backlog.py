"""Nút "Lên backlog": soạn một mục problem backlog theo mẫu của team (có LLM hỗ trợ),
KIỂM TRA bằng quy tắc trước khi ghi, rồi pull -> ghi -> commit -> push lên repo của team.

Repo team chia backlog theo tuần: problem-backlog-tuan-1.md, -tuan-2.md, ...
  - ghi vào file tuần MỚI NHẤT (số tuần lớn nhất), hoặc BACKLOG_FILE nếu đặt;
  - mã P-XXX đánh lại THEO TUẦN (như team đang làm): số lớn nhất TRONG file tuần đó + 1 (tuần mới bắt đầu P-001);
  - kiểm tra trùng thì so với MỌI tuần (vấn đề đã ghi ở tuần trước không ghi lại), báo kèm tên tuần: "P-012 (tuan-2)";
  - thêm 1 dòng vào cuối bảng "Danh sách" (kể cả bảng đang trống), chi tiết thêm vào CUỐI file, ngăn bằng `---`.

Dùng qua server/server.py:
    POST /backlog/draft   body JSON {text, loai?, muc?, task?, job?, frame?, image?, origin?, username?}
                          -> {entry, next_id, file, markdown, errors, warnings}
    POST /backlog/commit  body JSON {entry} -> {ok, id, file, commit, pushed}

Biến môi trường:
    OPENAI_API_KEY   key OpenAI (bắt buộc cho /backlog/draft; đọc cả biến User của Windows)
    OPENAI_MODEL     mặc định gpt-4.1-mini
    BACKLOG_REPO_URL repo team (mặc định repo A-018 của team)
    BACKLOG_REPO_DIR nơi clone (mặc định work/team_repos/<tên repo>)
    BACKLOG_FILE     ép ghi vào file này thay vì file tuần mới nhất

Tự kiểm:  python server/backlog.py
"""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import time
import urllib.request
from difflib import SequenceMatcher
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REPO_URL = os.environ.get("BACKLOG_REPO_URL", "https://github.com/AI20K-Build-Phase-Cohort-5/A-018.git")
# mỗi repo một thư mục riêng (đổi BACKLOG_REPO_URL không làm việc nhầm trên bản clone của repo khác)
REPO_DIR = Path(os.environ.get("BACKLOG_REPO_DIR") or
                ROOT / "work" / "team_repos" / re.sub(r"\.git$", "", REPO_URL.rstrip("/").split("/")[-1].split("\\")[-1]))
SEED = ROOT / "templates" / "problem-backlog.md"   # mẫu, chỉ dùng khi repo team còn trống
MODEL = os.environ.get("OPENAI_MODEL", "gpt-4.1-mini")

LOAI = ["Guideline chưa nói tới", "Guideline mơ hồ", "Guideline mâu thuẫn", "Pain point công cụ",
        "Chờ đối chiếu guideline"]          # loại cuối: team đang dùng ở tuần 2 khi chưa xác định được mục
LINK_RE = re.compile(r"^https?://\S+/tasks/\d+/jobs/\d+(\?frame=\d+)?$")
WEEK_RE = re.compile(r"^problem-backlog-tuan-(\d+)\.md$")


# ---------- git
def git(*args, check=True):
    r = subprocess.run(["git", *args], cwd=REPO_DIR, capture_output=True, text=True, encoding="utf-8")
    if check and r.returncode != 0:
        raise RuntimeError(f"git {' '.join(args)}: {(r.stderr or r.stdout).strip()[:400]}")
    return r.stdout.strip()


def backlog_files():
    return sorted(p for p in REPO_DIR.glob("problem-backlog*.md") if p.is_file())


def target_file() -> str:
    """BACKLOG_FILE nếu đặt; không thì file tuần có số lớn nhất; repo kiểu cũ thì problem-backlog.md."""
    if os.environ.get("BACKLOG_FILE"):
        return os.environ["BACKLOG_FILE"]
    weeks = [(int(m.group(1)), p.name) for p in backlog_files() if (m := WEEK_RE.match(p.name))]
    return max(weeks)[1] if weeks else "problem-backlog.md"


def ensure_repo():
    """Clone repo team (lần đầu) rồi pull; repo trống thì khởi tạo problem-backlog.md từ templates/problem-backlog.md."""
    if not (REPO_DIR / ".git").exists():
        REPO_DIR.parent.mkdir(parents=True, exist_ok=True)
        r = subprocess.run(["git", "clone", REPO_URL, str(REPO_DIR)], capture_output=True, text=True, encoding="utf-8")
        if r.returncode != 0:
            raise RuntimeError(f"git clone: {r.stderr.strip()[:400]}")
    if not git("rev-parse", "--verify", "-q", "HEAD", check=False):     # repo trống, chưa có commit nào
        git("symbolic-ref", "HEAD", "refs/heads/main")
    else:
        git("pull", "--rebase", "-q")
    if not backlog_files():
        shutil.copyfile(SEED, REPO_DIR / "problem-backlog.md")
        git("add", "problem-backlog.md")
        git("commit", "-q", "-m", "Khởi tạo problem-backlog.md theo mẫu")
        git("push", "-q", "-u", "origin", "HEAD")


# ---------- đọc backlog hiện có (MỌI tuần)
def existing(files: dict):
    """[(mã kèm tuần, tóm tắt)] từ bảng Danh sách của mọi file; mã trùng giữa các tuần nên ghi rõ tuần."""
    out = []
    for name, t in files.items():
        tag = (m.group(1) if (m := re.search(r"(tuan-\d+)", name)) else name)
        out += [(f"{i} ({tag})", s) for i, s in
                re.findall(r"^\| *\[(P-\d{3})\]\([^)]*\) *\| *(.+?) *\| *[^|]*\| *[^|]*\| *[^|]*\| *[^|]*\| *$", t, flags=re.M)]
    return out


def next_id(text):
    """Mã kế tiếp TRONG một file (mỗi tuần đánh lại từ P-001). Đọc cả bảng lẫn tiêu đề (kể cả tiêu đề bị thụt lề)."""
    nums = [int(n) for n in re.findall(r"(?:^\s*## P-|\[P-)(\d{3})\b", text, flags=re.M)]
    return f"P-{(max(nums) + 1 if nums else 1):03d}"


def style_example(files: dict, limit=1800):
    """Một mục chi tiết có sẵn của team làm mẫu văn phong cho LLM."""
    for t in files.values():
        m = re.search(r"^## P-\d{3}\s*\n.*?(?=^---|\Z)", t, flags=re.M | re.S)
        if m:
            return m.group(0)[:limit]
    return ""


def read_all() -> dict:
    """{tên file: nội dung} của mọi file backlog."""
    return {p.name: p.read_text(encoding="utf-8") for p in backlog_files()}


# ---------- LLM (OpenAI, JSON)
def _user_env(name):
    """Windows: đọc biến môi trường User trong registry. Cửa sổ/VS Code mở TRƯỚC khi đặt biến không thấy nó qua os.environ."""
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, "Environment") as k:
            return winreg.QueryValueEx(k, name)[0]
    except (ImportError, OSError):
        return None


def llm_draft(req: dict, olds: list, example: str) -> dict:
    # ưu tiên key đang lưu trong Windows: cửa sổ mở từ trước có thể còn giữ key CŨ (đã hết hạn) trong os.environ
    key = _user_env("OPENAI_API_KEY") or os.environ.get("OPENAI_API_KEY")  # KHÔNG ghi key vào code (repo sẽ push lên GitHub)
    if not key:
        raise RuntimeError("chưa có OPENAI_API_KEY trong biến môi trường")
    sys_prompt = (
        "Bạn giúp nhóm gán nhãn (keypoint/skeleton, point cloud) ghi một mục 'problem backlog' bằng tiếng Việt, "
        "đúng văn phong mục mẫu của nhóm. Chỉ dùng thông tin người dùng đưa; không bịa số liệu, không bịa nội dung guideline. "
        "Trả JSON với các khoá: "
        "summary (một dòng ≤ 110 ký tự, dạng câu hỏi nêu tình huống và lựa chọn, vd. '...: nội suy và gán `occluded` hay gán `outside`?'; "
        "không có ký tự |), "
        f"loai (một trong: {LOAI}), "
        "muc (mục guideline đúng như người dùng ghi, vd. '3. Trạng thái điểm'; không có thì 'Chưa xác nhận'), "
        "mo_ta (2-4 câu: chuyện gì xảy ra, vì sao guideline chưa trả lời được), "
        "options (list: các cách hiểu; ít nhất 2 nếu loại là 'Guideline mơ hồ'; với 'Pain point công cụ' là các hướng đang cân nhắc), "
        "cau_hoi (list 1-3 câu hỏi cụ thể cần reviewer/mentor trả lời), "
        "xu_ly_tam (cách làm tạm trong lúc chờ; không rõ thì chuỗi rỗng), "
        "duplicate_of (mã P-xxx nếu trùng ý một mục đã có, không thì null)."
    )
    user = {"nguoi_dung_viet": req.get("text", ""), "loai_nguoi_dung_chon": req.get("loai") or None,
            "muc_guideline_nguoi_dung_ghi": req.get("muc") or None,
            "muc_mau_cua_nhom": example, "cac_muc_da_co": [{"ma": i, "tom_tat": s} for i, s in olds]}
    body = {"model": MODEL, "temperature": 0.2, "response_format": {"type": "json_object"},
            "messages": [{"role": "system", "content": sys_prompt},
                         {"role": "user", "content": json.dumps(user, ensure_ascii=False)}]}
    r = urllib.request.Request("https://api.openai.com/v1/chat/completions", data=json.dumps(body).encode(),
                               headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(r, timeout=60) as resp:
            out = json.loads(json.load(resp)["choices"][0]["message"]["content"])
    except urllib.error.HTTPError as e:   # báo rõ lý do (vd. expired_secret_key) thay vì chỉ "401 Unauthorized"
        err = json.loads(e.read() or b"{}").get("error", {})
        raise RuntimeError(f"OpenAI từ chối (HTTP {e.code}, {err.get('code')}): {(err.get('message') or '')[:150]}") from None
    if req.get("loai") in LOAI:          # người dùng đã chọn loại thì giữ lựa chọn của người
        out["loai"] = req["loai"]
    if req.get("muc"):
        out["muc"] = req["muc"]
    return out


# ---------- kiểm tra trước khi ghi (quy tắc, không phụ thuộc LLM)
def _items(v):
    return [str(o).strip() for o in (v or []) if str(o).strip()]


def validate(e: dict, olds: list):
    errors, warns = [], []
    s = (e.get("summary") or "").strip()
    if not s:
        errors.append("Thiếu tóm tắt.")
    if len(s) > 160:
        errors.append(f"Tóm tắt dài {len(s)} ký tự (tối đa 160).")
    for k in ("summary", "muc", "loai"):
        if "|" in (e.get(k) or "") or "\n" in (e.get(k) or ""):
            errors.append(f"Trường '{k}' có ký tự | hoặc xuống dòng: sẽ làm vỡ bảng Danh sách.")
    if e.get("loai") not in LOAI:
        errors.append(f"Loại phải là một trong: {', '.join(LOAI)}.")
    if len((e.get("mo_ta") or "").strip()) < 20:
        errors.append("Mô tả quá ngắn (cần ít nhất 20 ký tự).")
    opts = _items(e.get("options"))
    if e.get("loai") == "Guideline mơ hồ" and len(opts) < 2:
        errors.append("'Guideline mơ hồ' cần ít nhất 2 cách hiểu.")
    if not opts:
        warns.append("Chưa có cách hiểu / hướng cân nhắc nào.")
    if not _items(e.get("cau_hoi")):
        warns.append("Chưa có câu hỏi nào cho reviewer/mentor.")
    if not re.fullmatch(r"@\S+", e.get("reporter") or ""):
        errors.append("Người phát hiện phải có dạng @tên.")
    if not re.fullmatch(r"\d{2}/\d{2}/\d{4}", e.get("date") or ""):
        errors.append("Ngày phải có dạng dd/mm/yyyy.")
    for link in e.get("links") or []:
        if not LINK_RE.match(link.get("url", "")):
            errors.append(f"Link CVAT sai dạng .../tasks/<id>/jobs/<id>?frame=<n>: {link.get('url')}")
    if e.get("duplicate_of"):
        errors.append(f"AI cho rằng trùng với {e['duplicate_of']}: cập nhật mục đó thay vì tạo mục mới (xoá trường này nếu chắc là khác).")
    for i, old in olds:
        r = SequenceMatcher(None, s.lower(), old.lower()).ratio()
        if r >= 0.85:
            errors.append(f"Tóm tắt gần trùng {i} ({r:.0%}): “{old}”.")
        elif r >= 0.65:
            warns.append(f"Tóm tắt hơi giống {i} ({r:.0%}): “{old}”.")
    return errors, warns


# ---------- định dạng theo mẫu của team (problem-backlog-tuan-2.md)
def _numbered(items):
    return [f"  {k}. {o}" for k, o in enumerate(items, 1)]


def render(e: dict, pid: str) -> str:
    is_tool = e["loai"] == "Pain point công cụ"
    links = [l["url"] for l in e.get("links") or []]
    lines = [f"## {pid}", "", f"**{e['summary'].strip()}**", "",
             f"- **Loại:** {e['loai']}",
             f"- **Mục guideline:** {e.get('muc') or 'Chưa xác nhận'}",
             f"- **Người phát hiện:** {e['reporter']} · {e['date']}",
             f"- **Job/frame:** {' ; '.join(links)}".rstrip()]
    if e.get("anh"):
        lines.append(f"- **Ảnh:** `{e['anh'].strip()}`")
    lines.append(f"- **Mô tả:** {e['mo_ta'].strip()}")
    if (e.get("sai_so") or "").strip():
        lines.append(f"- **Sai số cho phép:** {e['sai_so'].strip()}")
    lines.append(f"- **{'Hướng đang cân nhắc' if is_tool else 'Các cách hiểu'}:**")
    lines += _numbered(_items(e.get("options")))
    q = _items(e.get("cau_hoi"))
    if q:
        lines.append("- **Câu hỏi:**")
        lines += _numbered(q)
    if (e.get("xu_ly_tam") or "").strip():
        lines.append(f"- **Xử lý tạm trong lúc chờ:** {e['xu_ly_tam'].strip()}")
    lines.append("- **Trạng thái:** 🔴 Mở — chờ reviewer/mentor xác nhận.")
    return "\n".join(lines) + "\n"


def table_row(e: dict, pid: str) -> str:
    return f"| [{pid}](#{pid.lower()}) | {e['summary'].strip()} | {e['loai']} | {e.get('muc') or 'Chưa xác nhận'} | 🔴 Mở | |"


def insert(text: str, e: dict, pid: str) -> str:
    """1 dòng vào cuối bảng Danh sách (bảng trống vẫn được) + chi tiết vào CUỐI file, ngăn bằng ---."""
    lines = text.split("\n")
    head = next((i for i, l in enumerate(lines) if re.match(r"^\| *Mã *\|", l)), None)
    if head is None or head + 1 >= len(lines) or not re.match(r"^\|[\s|:-]+\|\s*$", lines[head + 1]):
        raise RuntimeError("file backlog không có bảng 'Danh sách' (dòng tiêu đề | Mã | ... và dòng |---|)")
    end = head + 2
    while end < len(lines) and lines[end].lstrip().startswith("|"):
        end += 1
    lines.insert(end, table_row(e, pid))
    out = "\n".join(lines).rstrip()
    if not out.endswith("---"):
        out += "\n\n---"
    return out + "\n\n" + render(e, pid) + "\n---\n"


# ---------- API cho server
def draft(req: dict, cvat_url: str, username: str) -> dict:
    ensure_repo()
    files = read_all()
    olds = existing(files)
    out = llm_draft(req, olds, style_example(files))
    links = []
    if req.get("task") and req.get("job"):
        frame = f"?frame={req['frame']}" if req.get("frame") is not None else ""
        links.append({"url": f"{cvat_url}/tasks/{req['task']}/jobs/{req['job']}{frame}"})
    entry = {"summary": out.get("summary", ""), "loai": out.get("loai", ""), "muc": out.get("muc") or "Chưa xác nhận",
             "mo_ta": out.get("mo_ta", ""), "options": out.get("options") or [], "cau_hoi": out.get("cau_hoi") or [],
             "xu_ly_tam": out.get("xu_ly_tam", ""), "sai_so": req.get("sai_so", ""), "anh": req.get("image") or "",
             "reporter": f"@{username}", "date": time.strftime("%d/%m/%Y"), "links": links,
             "duplicate_of": out.get("duplicate_of")}
    errors, warns = validate(entry, olds)
    name = target_file()
    pid = next_id(files.get(name, ""))
    return {"entry": entry, "next_id": pid, "file": name,
            "markdown": table_row(entry, pid) + "\n\n" + render(entry, pid) if entry["loai"] in LOAI else "",
            "errors": errors, "warnings": warns}


def commit(entry: dict) -> dict:
    ensure_repo()                                   # pull mới nhất TRƯỚC khi lấy mã: tránh trùng P-XXX với người khác
    for attempt in (1, 2):
        files = read_all()
        errors, _ = validate(entry, existing(files))
        if errors:
            return {"ok": False, "errors": errors}
        name = target_file()
        text = files[name]
        pid = next_id(text)
        (REPO_DIR / name).write_text(insert(text, entry, pid), encoding="utf-8", newline="\n")  # giữ LF
        git("add", name)
        git("commit", "-q", "-m", f"Backlog {pid}: {entry['summary'].strip()[:60]}")
        push = subprocess.run(["git", "push", "-q"], cwd=REPO_DIR, capture_output=True, text=True, encoding="utf-8")
        if push.returncode == 0:
            return {"ok": True, "id": pid, "file": name, "commit": git("rev-parse", "--short", "HEAD"), "pushed": True, "repo": REPO_URL}
        git("reset", "-q", "--hard", "HEAD~1")      # người khác vừa push: bỏ commit của mình, pull rồi làm lại
        git("pull", "--rebase", "-q")
    raise RuntimeError(f"push thất bại 2 lần: {push.stderr.strip()[:300]}")


def selftest():
    import tempfile
    global REPO_DIR
    REPO_DIR = Path(tempfile.mkdtemp())
    tuan2 = ("## Danh sách\n\n| Mã | Tóm tắt | Loại | Mục guideline | Trạng thái | Kết quả |\n|---|---|---|---|---|---|\n"
             "| [P-001](#p-001) | Tai phải bị che: `occluded` hay `outside`? | Guideline mơ hồ | 5. ATTRIBUTE_CHECK | ✅ Đã chốt | x |\n"
             "| [P-012](#p-012) | Đeo kính trong suốt thì đánh occlued hay visible | Chờ đối chiếu guideline | Chưa xác nhận | ✅ Đã chốt | y |\n"
             "**Loại**\n\n---\n\n## P-001\n\n**Tai phải bị che**\n\n- **Loại:** Guideline mơ hồ\n\n---\n\n## P-012\n\n**Kính**\n")
    tuan3 = ("# Problem backlog\n\n## Danh sách\n\n| Mã | Tóm tắt | Loại | Mục guideline | Trạng thái | Kết quả |\n"
             "|---|---|---|---|---|---|\n\n**Loại**\n\n| Loại | Nghĩa là |\n|---|---|\n| Guideline mơ hồ | ... |\n\n**Trạng thái:** 🔴 Mở\n\n---\n")
    (REPO_DIR / "problem-backlog-tuan-2.md").write_text(tuan2, encoding="utf-8")
    (REPO_DIR / "problem-backlog-tuan-3.md").write_text(tuan3, encoding="utf-8")
    (REPO_DIR / "problem-backlog-tuan-10.md").write_text(tuan3, encoding="utf-8")   # so số, không so chữ: 10 > 3
    assert target_file() == "problem-backlog-tuan-10.md"
    (REPO_DIR / "problem-backlog-tuan-10.md").unlink()
    assert target_file() == "problem-backlog-tuan-3.md"
    files = read_all()
    assert next_id(files["problem-backlog-tuan-3.md"]) == "P-001"   # mỗi tuần đánh lại từ P-001
    assert next_id(files["problem-backlog-tuan-2.md"]) == "P-013"
    assert next_id("| [P-002](#p-002) | x |\n  ## P-011\n") == "P-012", "đọc cả tiêu đề bị thụt lề (như P-011 tuần 2)"
    olds = existing(files)
    assert [i for i, _ in olds] == ["P-001 (tuan-2)", "P-012 (tuan-2)"], olds
    assert "## P-001" in style_example(files)
    e = {"summary": "Mũ bảo hiểm che tai: nội suy và gán `occluded` hay gán `outside`?", "loai": "Guideline mơ hồ",
         "muc": "3. Trạng thái điểm", "mo_ta": "Mũ bảo hiểm che kín vùng tai, không thấy trực tiếp vị trí keypoint tai.",
         "options": ["Nội suy, gán occluded", "Gán outside"], "cau_hoi": ["Căn cứ nào để nội suy?"], "xu_ly_tam": "",
         "sai_so": "±5 pixel cho `visible`; ±20 pixel cho `occluded`.", "anh": "week3/G02/G02_010.jpg",
         "reporter": "@thanh-vien-a", "date": "26/11/2026",
         "links": [{"url": "https://cvat.edufun.ai/tasks/622/jobs/2603?frame=9"}], "duplicate_of": None}
    assert validate(e, olds) == ([], []), validate(e, olds)
    t1 = insert(tuan3, e, "P-001")
    assert "|---|---|---|---|---|---|\n| [P-001](#p-001) | Mũ bảo hiểm" in t1, "dòng mới phải ngay dưới tiêu đề bảng trống"
    assert t1.rstrip().endswith("---") and t1.index("## P-001") > t1.index("**Trạng thái:** 🔴 Mở\n")
    for k in ("**Job/frame:** https://cvat.edufun.ai/tasks/622/jobs/2603?frame=9", "**Ảnh:** `week3/G02/G02_010.jpg`",
              "**Sai số cho phép:**", "**Câu hỏi:**\n  1. Căn cứ", "**Trạng thái:** 🔴 Mở"):
        assert k in t1, k
    e2 = dict(e, summary="Dây đeo khẩu trang che má: có gán `occluded` cho điểm má không?")
    assert next_id(t1) == "P-002"
    t2 = insert(t1, e2, "P-002")
    assert t2.index("| [P-001]") < t2.index("| [P-002]") < t2.index("**Loại**"), "dòng P-002 nằm sau P-001, trong bảng"
    assert t2.index("## P-001") < t2.index("## P-002"), "chi tiết tăng dần"
    assert next_id(t2) == "P-003"
    bad = dict(e, loai="Guideline mơ hồ", options=["một"], summary="a | b", reporter="a", date="2026-11-26")
    assert len(validate(bad, olds)[0]) == 4, validate(bad, olds)
    assert any("gần trùng P-012 (tuan-2)" in x for x in validate(dict(e, summary="Đeo kính trong suốt thì đánh occlued hay visible"), olds)[0])
    print("cvat_backlog selftest OK")


if __name__ == "__main__":
    selftest()
