#!/usr/bin/env python3
"""檢查課程資料格式。用法：python3 tools/validate.py（在 repo 根目錄執行）"""
import json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TOPICS = {"restaurant", "hotel", "transit", "konbini", "sight", "shopping", "onsen", "souvenir", "other"}
SLUG = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)*$")
TAGS = {"word", "menu", "phrase", "place"}
DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
MAP = re.compile(r"^https://(www\.google\.com/maps/|maps\.app\.goo\.gl/)")
FURI = re.compile(r"\{([^|{}]+)\|([^|{}]+)\}")
errors = []

def err(where, msg):
    errors.append(f"{where}: {msg}")

def check_furi(where, s):
    if not isinstance(s, str):
        err(where, "必須是字串"); return
    stripped = FURI.sub("", s)
    if "{" in stripped or "}" in stripped or "|" in stripped:
        err(where, f"振假名格式錯誤（要寫成 {{漢字|かな}}）：{s}")

idx_path = ROOT / "data/lessons/index.json"
idx = json.loads(idx_path.read_text(encoding="utf-8"))
seen = set()
for i, meta in enumerate(idx.get("lessons", [])):
    w = f"index.json lessons[{i}]"
    for k in ("id", "topic", "title", "file"):
        if not meta.get(k):
            err(w, f"缺少 {k}")
    if "date" in meta:
        err(w, "課程不排日期了，不要放 date；學完後在 completed 填完成日期")
    if not SLUG.match(str(meta.get("id", ""))):
        err(w, "id 要是英文小寫和連字號，例如 restaurant-hoto-fudo")
    if meta.get("file") != f"data/lessons/{meta.get('id')}.json":
        err(w, f"file 要是 data/lessons/{meta.get('id')}.json")
    if "completed" not in meta:
        err(w, "缺少 completed（還沒學完寫 null，學完寫 YYYY-MM-DD）")
    elif meta["completed"] is not None and not DATE.match(str(meta["completed"])):
        err(w, "completed 要是 null 或 YYYY-MM-DD")
    if meta.get("id") in seen:
        err(w, f"id 重複：{meta.get('id')}")
    seen.add(meta.get("id"))
    area = meta.get("area")
    if not isinstance(area, str) or not area.strip():
        err(w, "缺少 area（地區，東京寫到區或車站，例如 新宿；東京以外寫地名，例如 河口湖）")
    elif area.strip() in ("東京", "東京都"):
        err(w, "area 不要寫「東京」，請寫到區或車站一級（例如 新宿、淺草、澀谷）")
    if meta.get("topic") not in TOPICS:
        err(w, f"topic 不在清單裡：{meta.get('topic')}")
    f = ROOT / str(meta.get("file", ""))
    if not f.exists():
        err(w, f"找不到檔案 {meta.get('file')}"); continue
    try:
        L = json.loads(f.read_text(encoding="utf-8"))
    except Exception as e:
        err(str(f), f"JSON 解析失敗：{e}"); continue
    lw = meta["file"]
    if "date" in L or "completed" in L:
        err(lw, "課程檔裡不要放 date 或 completed，完成日期只記在 index.json")
    for k in ("id", "topic", "area", "title"):
        if L.get(k) != meta.get(k):
            err(lw, f"{k} 跟 index.json 不一致")
    for j, s in enumerate(L.get("intro", [])):
        check_furi(f"{lw} intro[{j}].ja", s.get("ja"))
    for j, it in enumerate((L.get("menu") or {}).get("items", [])):
        check_furi(f"{lw} menu.items[{j}].ja", it.get("ja"))
        if not it.get("zh"): err(lw, f"menu.items[{j}] 缺少 zh")
    for d, dl in enumerate(L.get("dialogues", [])):
        if not dl.get("lines"): err(lw, f"dialogues[{d}] 沒有台詞")
        for j, ln in enumerate(dl.get("lines", [])):
            if ln.get("who") not in ("me", "staff"):
                err(lw, f"dialogues[{d}].lines[{j}].who 要是 me 或 staff")
            check_furi(f"{lw} dialogues[{d}].lines[{j}].ja", ln.get("ja"))
            if not ln.get("zh"): err(lw, f"dialogues[{d}].lines[{j}] 缺少 zh")
    for j, pl in enumerate(L.get("places", [])):
        for k in ("ja", "kana", "tip"):
            if not pl.get(k): err(lw, f"places[{j}] 缺少 {k}")
        if not MAP.match(str(pl.get("map", ""))):
            err(lw, f"places[{j}] 要有 map（Google 地圖連結 https://www.google.com/maps/…）")
    if (L.get("place") or {}).get("name") and not MAP.match(str(L["place"].get("map", ""))):
        err(lw, "place 要有 map（Google 地圖連結 https://www.google.com/maps/…）")
    G = L.get("grammar") or {}
    if not G.get("items"):
        err(lw, "grammar.items 至少要有一筆（這課用到的文法、成對易混的字）")
    for j, g in enumerate(G.get("items", [])):
        if not g.get("title"): err(lw, f"grammar.items[{j}] 缺少 title")
        for k in ("title", "point", "tip"):
            if g.get(k): check_furi(f"{lw} grammar.items[{j}].{k}", g[k])
        for t in (g.get("explain") or []) if isinstance(g.get("explain"), list) else ([g["explain"]] if g.get("explain") else []):
            check_furi(f"{lw} grammar.items[{j}].explain", t)
        for r in g.get("rows", []) + g.get("examples", []):
            check_furi(f"{lw} grammar.items[{j}]", r.get("ja"))
            if not r.get("zh"): err(lw, f"grammar.items[{j}] 有一列缺少 zh")
    K = G.get("keigo") or {}
    for grp in ("sonkei", "kenjo", "teinei"):
        for j, k in enumerate(K.get(grp, [])):
            check_furi(f"{lw} grammar.keigo.{grp}[{j}].ja", k.get("ja"))
            if k.get("plain"): check_furi(f"{lw} grammar.keigo.{grp}[{j}].plain", k["plain"])
            for f2 in ("zh", "who"):
                if not k.get(f2): err(lw, f"grammar.keigo.{grp}[{j}] 缺少 {f2}")
    ids = set()
    for j, v in enumerate(L.get("vocab", [])):
        for k in ("id", "ja", "kana", "zh", "tag"):
            if not v.get(k): err(lw, f"vocab[{j}] 缺少 {k}")
        if v.get("tag") not in TAGS: err(lw, f"vocab[{j}].tag 不在清單裡：{v.get('tag')}")
        if v.get("tag") == "word":
            if not v.get("ex") or not v.get("exZh"):
                err(lw, f"vocab[{j}]（{v.get('id')}）單字要附例句 ex 和 exZh")
            else:
                check_furi(f"{lw} vocab[{j}].ex", v["ex"])
        if v.get("id") in ids: err(lw, f"vocab id 重複：{v.get('id')}")
        ids.add(v.get("id"))
        if "{" in str(v.get("ja", "")): err(lw, f"vocab[{j}].ja 不要加振假名，讀音放 kana")
        if v.get("ex"): check_furi(f"{lw} vocab[{j}].ex", v["ex"])
    if not any(v.get("tag") == "place" for v in L.get("vocab", [])) and L.get("places"):
        err(lw, "places 裡的地名也要加進 vocab（tag: place）")
    for j, q in enumerate(L.get("practice", [])):
        ch = q.get("choices", [])
        if len(ch) < 2: err(lw, f"practice[{j}] 至少要兩個選項")
        if not isinstance(q.get("answer"), int) or not (0 <= q["answer"] < len(ch)):
            err(lw, f"practice[{j}].answer 要是選項的索引（從 0 開始）")
    for j, fct in enumerate((L.get("place") or {}).get("facts", [])):
        if not DATE.match(str(fct.get("checked", ""))):
            err(lw, f"place.facts[{j}] 要有 checked（查證日期 YYYY-MM-DD）")

if errors:
    print("\n".join(errors)); sys.exit(1)
print(f"OK：{len(seen)} 課")
