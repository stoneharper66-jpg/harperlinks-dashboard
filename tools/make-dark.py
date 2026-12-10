#!/usr/bin/env python3
"""Builds public/dark.css from public/app.css: every rule that paints a
light surface or dark text gets a dark-mode twin under html.dark. Re-run
after changing app.css:  python3 tools/make-dark.py"""
import re, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src = open(os.path.join(ROOT, "public/app.css")).read()
src = re.sub(r"/\*.*?\*/", "", src, flags=re.S)

BG, CARD, RAISE, LINE, TEXT, MUTE = "#121212", "#1B1B1B", "#242424", "#2A2A2A", "#EDEDED", "#9B9B9B"

def rgb(c):
    c = c.strip().lower()
    if c in ("white",): return (255, 255, 255, 1)
    if c in ("black",): return (0, 0, 0, 1)
    m = re.fullmatch(r"#([0-9a-f]{3,8})", c)
    if m:
        h = m.group(1)
        if len(h) in (3, 4): h = "".join(x * 2 for x in h)
        a = int(h[6:8], 16) / 255 if len(h) == 8 else 1
        return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)
    m = re.fullmatch(r"rgba?\(([^)]*)\)", c)
    if m:
        p = [x.strip() for x in re.split(r"[ ,/]+", m.group(1)) if x.strip()]
        try:
            a = float(p[3]) if len(p) > 3 else 1
            return (float(p[0]), float(p[1]), float(p[2]), a)
        except Exception: return None
    return None

def lum(c):
    r, g, b, a = c
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255

COL = r"(#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|\bwhite\b|\bblack\b)"

def colours(v): return [rgb(x) for x in re.findall(COL, v)]

def saturated(c):
    r, g, b, a = c
    return max(r, g, b) - min(r, g, b) > 60

def convert(decls):
    out = []
    props = {}
    for d in decls.split(";"):
        if ":" not in d: continue
        k, v = d.split(":", 1); props[k.strip().lower()] = v.strip()
    bgv = props.get("background") or props.get("background-color") or ""
    bgcs = [c for c in colours(bgv) if c]
    darkbg = False
    if bgcs and not re.search(r"url\(", bgv):
        light = [c for c in bgcs if lum(c) > 0.7 and not saturated(c)]
        dark = [c for c in bgcs if lum(c) < 0.16 and c[3] > 0.6]
        if light and len(light) == len(bgcs) or ("gradient" in bgv and light and not any(saturated(c) for c in bgcs)):
            a = min(c[3] for c in light)
            if a < 0.35:
                out.append("background:rgba(255,255,255,%.2f)" % min(0.08, a))
            else:
                L = max(lum(c) for c in light)
                out.append("background:%s" % (CARD if L > 0.93 else RAISE))
        elif dark and len(dark) == len(bgcs) and "gradient" not in bgv:
            out.append("background:#F2F2F2"); darkbg = True
            out.append("color:#111")
        elif "gradient" in bgv and light:
            out.append("background-image:none")
    for k in ("color",):
        v = props.get(k)
        if v:
            c = rgb(v.replace("!important", ""))
            if c and not saturated(c):
                if darkbg: pass
                elif lum(c) < 0.25: out.append("color:" + TEXT)
                elif lum(c) < 0.6: out.append("color:" + MUTE)
            elif darkbg and v.startswith("var(--on-accent"): out.append("color:#111")
    for k, v in props.items():
        if k.startswith("border") and "radius" not in k and "width" not in k and "style" not in k:
            for c in colours(v):
                if c and not saturated(c) and lum(c) > 0.6:
                    out.append(k + ":" + re.sub(COL, LINE, v.replace("!important", "")).strip()); break
        if k in ("fill", "stroke"):
            c = rgb(v.replace("!important", ""))
            if c and not saturated(c) and lum(c) < 0.2: out.append(k + ":" + TEXT)
    return [o + "!important" for o in out]

def prefix(sel):
    parts = []
    for s in sel.split(","):
        s = s.strip()
        if not s or s.startswith(":root"): continue
        if s.startswith("html"): s = "html.dark" + s[4:]
        else: s = "html.dark " + s
        parts.append(s)
    return ",".join(parts)

def walk(css):
    res, i, n = [], 0, len(css)
    while i < n:
        j = css.find("{", i)
        if j < 0: break
        head = css[i:j].strip()
        depth, k = 1, j + 1
        while k < n and depth:
            if css[k] == "{": depth += 1
            elif css[k] == "}": depth -= 1
            k += 1
        body = css[j + 1:k - 1]
        if head.startswith("@media") or head.startswith("@supports"):
            inner = walk(body)
            if inner: res.append(head + "{" + inner + "}")
        elif head.startswith("@"):
            pass
        else:
            out = convert(body)
            p = prefix(head)
            if out and p: res.append(p + "{" + ";".join(out) + "}")
        i = k
    return "\n".join(res)

VARS = """html.dark{color-scheme:dark;--bg:%(BG)s;--panel:%(CARD)s;--card:%(CARD)s;--text:%(TEXT)s;--muted:%(MUTE)s;--dim:%(MUTE)s;
--border:%(LINE)s;--border-soft:%(LINE)s;--white-line:%(LINE)s;--line:%(LINE)s;--field-bg:#1F1F1F;--glass:%(BG)s;--glass-top:%(BG)s;
--modal-bg:%(CARD)s;--off-bg:%(RAISE)s;--off-ink:%(MUTE)s;--ink-soft:%(RAISE)s;--accent:#F2F2F2;--accent2:#CFCFCF;--on-accent:#111;
--accent-ink:%(TEXT)s;--accent-border:rgba(255,255,255,.22);--accent-tint:rgba(255,255,255,.06);--ok:%(TEXT)s;--ok-ink:%(TEXT)s;
--warn:#CFCFCF;--warn-ink:%(TEXT)s;--bad:#FF6B6B;--bad-ink:#FF8A8A;--spark:%(TEXT)s;--spark-ink:%(TEXT)s;
--surface:%(CARD)s;--surface-line:%(LINE)s;--surface-line-strong:#333;--pc:#EDEDED;--pw:%(CARD)s}
html.dark body,html.dark .os-main{background:%(BG)s!important;color:%(TEXT)s}
""" % dict(BG=BG, CARD=CARD, RAISE=RAISE, LINE=LINE, TEXT=TEXT, MUTE=MUTE)

open(os.path.join(ROOT, "public/dark.css"), "w").write(
    "/* GENERATED by tools/make-dark.py from app.css — do not edit by hand; put fixes in dark-fix.css */\n" + VARS + walk(src) + "\n")
print("ok", os.path.getsize(os.path.join(ROOT, "public/dark.css")))
