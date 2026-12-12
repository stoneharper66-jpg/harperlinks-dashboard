#!/usr/bin/env python3
"""Builds public/light.css: the light-mode twin of the stylesheets that were
written dark-only (fixed #161616 panels, #EDEDED text and so on).

Every rule in those files that paints a neutral grey gets a copy under
html:not(.dark) with the grey swapped for its light counterpart: dark
surfaces become white or a soft Apple grey, dark lines become light lines,
pale text becomes near-black. Coloured values (blue, red, brand colours) and
shadows are left exactly as they are. Nothing about size, spacing or layout is
touched, and dark mode never sees this file's rules.

Re-run after changing any of the SOURCES:  python3 tools/make-light.py
"""
import re, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# Dark mode's own rules first: mirrored whole (sizes, spacing, fonts kept
# exactly; only greys flipped), so light and dark share one layout.
MIRROR = []  # dark mode removed Dec 12
SOURCES = ["clean.css", "teamwin.css", "call.css", "hq.css", "apanel.css", "home.css", "aichat.css", "create.css"]
NEVER = {"filter", "-webkit-filter"}      # e.g. dark's inverted logo
SCOPE = "html:not(.dark)"

# Apple's light greys
PAGE, CARD, RAISE, HOVER, LINE, LINE2 = "#F5F5F7", "#FFFFFF", "#F2F2F4", "#EBEBEE", "#E5E5EA", "#D2D2D7"
TEXT, TEXT2, MUTE, DIM = "#1D1D1F", "#3A3A3C", "#6E6E73", "#8E8E93"

COL = r"(#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\))"


def parse(c):
    c = c.strip().lower()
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
            return (float(p[0]), float(p[1]), float(p[2]), float(p[3]) if len(p) > 3 else 1)
        except Exception:
            return None
    return None


def neutral(c):
    r, g, b, _ = c
    return max(r, g, b) - min(r, g, b) <= 14


def L(c):
    r, g, b, _ = c
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255


def light_for(c, role):
    """role: bg | line | text | auto"""
    if not neutral(c):
        return None
    if role == "auto":
        l = L(c)
        if c[3] == 1 and 0.2 <= l <= 0.7:
            return None                    # a mid grey means the same in both modes
        role = "bg"
    r, g, b, a = c
    l = L(c)
    if a < 1:
        # translucent white on dark (hover tints, hairlines) -> same in black
        if l > 0.9:
            return f"rgba(0,0,0,{round(min(a * 0.9, 0.9), 3)})"
        if l < 0.1 and role != "bg":
            return None
        if l < 0.1 and role == "bg":
            # dark glass panels -> white glass
            return f"rgba(255,255,255,{round(min(a + 0.1, 0.96), 3)})"
        return None
    if role == "bg":
        if l < 0.075: return CARD          # #000-#131313: panels / page
        if l < 0.105: return CARD          # #141414-#1A1A1A: cards
        if l < 0.13: return RAISE          # #1B1B1B-#212121: raised / inputs
        if l < 0.2: return HOVER           # #222-#333: hover, chips
        if l < 0.45: return LINE           # mid greys used as fills
        if l > 0.85: return "#1D1D1F"      # near-white fills (inverted chips) -> ink
        return None
    if role == "line":
        if l < 0.13: return LINE
        if l < 0.3: return LINE2
        if l > 0.85: return TEXT
        return None
    # text / fill / stroke
    if l > 0.85: return TEXT
    if l > 0.7: return TEXT2
    if l > 0.5: return MUTE
    if l > 0.35: return DIM
    if l < 0.12: return "#FFFFFF"          # dark text on a (formerly) light chip
    return None


PROPS = {
    "background": "bg", "background-color": "bg", "background-image": "bg",
    "border": "line", "border-color": "line", "border-top": "line", "border-bottom": "line",
    "border-left": "line", "border-right": "line", "outline": "line", "outline-color": "line",
    "border-top-color": "line", "border-bottom-color": "line", "border-left-color": "line",
    "border-right-color": "line", "border-block-end": "line", "border-block-start": "line",
    "color": "text", "fill": "text", "stroke": "text", "caret-color": "text",
    "-webkit-text-fill-color": "text", "text-decoration-color": "text",
}


def convert(prop, val):
    role = PROPS.get(prop)
    if not role:
        if prop.startswith("--"):
            # custom properties: guess the role from the name
            n = prop.lower()
            if any(w in n for w in ("soft", "bg", "tint", "fill", "wash", "hover", "panel", "card", "surface")):
                role = "bg"
            elif "line" in n or "border" in n:
                role = "line"
            elif any(w in n for w in ("ink", "text", "fg", "muted", "dim")):
                role = "text"
            else:
                role = "auto"              # unknown: flip only clearly dark / clearly light greys
        else:
            return None
    changed = False

    def rep(m):
        nonlocal changed
        c = parse(m.group(0))
        if not c: return m.group(0)
        out = light_for(c, role)
        if out is None: return m.group(0)
        changed = True
        return out
    nv = re.sub(COL, rep, val)
    if prop in ("background", "background-color", "background-image") and not changed:
        # named colours
        nv2 = re.sub(r"\bblack\b", CARD, val)
        if nv2 != val: changed, nv = True, nv2
    return nv if changed else None


def scope_sel(sel, mirror=False):
    out = []
    for s in sel.split(","):
        s = s.strip()
        if not s: continue
        if s.startswith("html.dark"):
            if not mirror:
                return None                # already dark-specific, leave to dark
            out.append(SCOPE + s[len("html.dark"):])
            continue
        if mirror:
            continue                       # dark files only style html.dark
        if s.startswith("html"):
            s = SCOPE + s[4:]
        elif s.startswith(":root"):
            s = SCOPE + s[5:]
        elif s.startswith("body"):
            s = SCOPE + " " + s
        else:
            s = SCOPE + " " + s
        out.append(s)
    return ",".join(out)


def blocks(css):
    """Yield (prelude, body) for top-level rules; @media bodies are recursed."""
    i, n = 0, len(css)
    while i < n:
        j = css.find("{", i)
        if j < 0: return
        prelude = css[i:j].strip()
        depth, k = 1, j + 1
        while k < n and depth:
            if css[k] == "{": depth += 1
            elif css[k] == "}": depth -= 1
            k += 1
        body = css[j + 1:k - 1]
        yield prelude, body
        i = k


def process(css, out, media=None, mirror=False):
    for prelude, body in blocks(css):
        if prelude.startswith("@media") or prelude.startswith("@supports"):
            inner = []
            process(body, inner, prelude, mirror)
            if inner:
                out.append(prelude + "{" + "".join(inner) + "}")
            continue
        if prelude.startswith("@"):
            continue                       # keyframes, font-face
        if not mirror:
            # a plain stylesheet can still hold html.dark rules: mirror those
            # whole (so both modes share their sizes), colour-swap the rest
            sels = [x.strip() for x in prelude.split(",") if x.strip()]
            dk = [x for x in sels if x.startswith("html.dark")]
            if dk:
                process(",".join(dk) + "{" + body + "}", out, media, True)
                rest = [x for x in sels if not x.startswith("html.dark")]
                if not rest: continue
                prelude = ",".join(rest)
        sel = scope_sel(prelude, mirror)
        if not sel: continue
        decls = []
        for d in body.split(";"):
            if ":" not in d: continue
            p, v = d.split(":", 1)
            p, v = p.strip().lower(), v.strip()
            imp = "!important" in v
            v = v.replace("!important", "").strip()
            nv = convert(p, v)
            if nv:
                decls.append(f"{p}:{nv}!important")
            elif mirror and p not in NEVER:
                if p == "color-scheme": v = "light"
                # sizes, spacing, fonts, coloured values: exactly as dark has them
                decls.append(f"{p}:{v}" + ("!important" if imp else ""))
        if decls:
            out.append(sel + "{" + ";".join(decls) + "}")


parts = ["/* GENERATED by tools/make-light.py — do not edit by hand; put fixes in light-fix.css */"]
for f in MIRROR:
    css = open(os.path.join(ROOT, "public", f)).read()
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    out = []
    process(css, out, mirror=True)
    if out:
        parts.append(f"/* mirrored from {f} */")
        parts.extend(out)
for f in SOURCES:
    css = open(os.path.join(ROOT, "public", f)).read()
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    out = []
    process(css, out)
    if out:
        parts.append(f"/* from {f} */")
        parts.extend(out)
open(os.path.join(ROOT, "public/light.css"), "w").write("\n".join(parts) + "\n")
print("light.css:", sum(1 for p in parts if not p.startswith("/*")), "rules")
