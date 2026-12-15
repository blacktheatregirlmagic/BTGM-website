#!/usr/bin/env python3
"""Midnight Static picture telegrams: renders the post-show messages as PNGs a guest taps open.

The words come from the approved drafts in netlify/functions/_msgame.mjs (COPY), read through node, so the
pictures always match the drafts they ship with. When the gamemaker changes a message's wording in the console,
that message goes out without its picture (see pictureUrl in _msgame.mjs) until it is rendered again.

These are stand-ins drawn in code. A designer's versions can replace them: keep the file names and the size
(1080 px wide) and the site picks them up.

Run from the repo root:  python3 tools/render-telegrams.py
Needs Pillow and node, and the Liberation and FreeFont families (Ubuntu: fonts-liberation fonts-freefont-ttf).
"""
import json, os, random, subprocess, textwrap
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "site", "assets", "midnight-static")
W = 1080
FONTS = ["/usr/share/fonts/truetype/liberation/", "/usr/share/fonts/truetype/freefont/", "/usr/share/fonts/truetype/dejavu/"]


def font(name, size):
    for d in [os.path.join(ROOT, "site", "fonts")] + FONTS:
        p = os.path.join(d, name)
        if os.path.exists(p):
            return ImageFont.truetype(p, size)
    raise SystemExit(f"Missing font {name}")


def copy():
    js = "import('./netlify/functions/_msgame.mjs').then(m=>process.stdout.write(JSON.stringify(m.COPY)))"
    return json.loads(subprocess.check_output(["node", "--input-type=module", "-e", js], cwd=ROOT))


def paper(h, base=(236, 226, 200), seed=1, grain=10):
    rnd = random.Random(seed)
    im = Image.new("RGB", (W, h), base)
    px = im.load()
    for _ in range(W * h // 6):
        x, y = rnd.randrange(W), rnd.randrange(h)
        d = rnd.randint(-grain, grain)
        r, g, b = px[x, y]
        px[x, y] = (max(0, r + d), max(0, g + d), max(0, b + d - 2))
    # darker edges, like old stock
    edge = Image.new("L", (W, h), 0)
    ImageDraw.Draw(edge).rectangle([18, 18, W - 18, h - 18], fill=255)
    edge = edge.filter(ImageFilter.GaussianBlur(40))
    dark = Image.new("RGB", (W, h), tuple(int(c * 0.78) for c in base))
    return Image.composite(im, dark, edge)


def wrap(draw, text, f, width):
    lines, cur = [], ""
    for word in text.split():
        t = (cur + " " + word).strip()
        if draw.textlength(t, font=f) <= width:
            cur = t
        else:
            lines.append(cur)
            cur = word
    if cur:
        lines.append(cur)
    return lines


def block(draw, x, y, text, f, width, fill, lh=1.45, align="left"):
    for line in wrap(draw, text, f, width):
        lx = x if align == "left" else x + (width - draw.textlength(line, font=f)) / 2
        draw.text((lx, y), line, font=f, fill=fill)
        y += int(f.size * lh)
    return y


NOTICE = "\u00a9 Midnight Static, not for reuse"  # Mandi Jo, Dec 15


def save(im, name):
    os.makedirs(OUT, exist_ok=True)
    # Footer strip with the reuse notice, in the picture's own bottom colour
    w, h = im.size
    base = im.getpixel((w // 2, h - 4))
    out = Image.new("RGB", (w, h + 54), base)
    out.paste(im, (0, 0))
    lum = 0.3 * base[0] + 0.59 * base[1] + 0.11 * base[2]
    ImageDraw.Draw(out).text((w // 2, h + 22), NOTICE, font=font("LiberationSerif-Italic.ttf", 24),
                             fill=(200, 196, 186) if lum < 110 else (90, 80, 66), anchor="mm")
    im = out
    # A small palette keeps each picture well under the size phones and carriers handle easily for MMS.
    im.quantize(colors=48, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).save(os.path.join(OUT, name), optimize=True)
    print("wrote", os.path.join("site/assets/midnight-static", name), im.size)


def measure(fn):
    """Render once on a tall canvas to find the height, then again at that height."""
    probe = Image.new("RGB", (W, 4000))
    h = fn(ImageDraw.Draw(probe), probe)
    return h


# ---- the state letter: a government notice --------------------------------------------------
def state_letter(c):
    body = c["state_letter"].split("Department.", 1)[-1].strip()
    ink = (28, 30, 34)
    serif, bold = font("LiberationSerif-Regular.ttf", 38), font("LiberationSerif-Bold.ttf", 46)
    small = font("LiberationSerif-Italic.ttf", 30)

    def draw(d, im):
        y = 90
        # seal: a plain ring, no real emblem
        cx = W // 2
        d.ellipse([cx - 70, y, cx + 70, y + 140], outline=ink, width=5)
        d.ellipse([cx - 56, y + 14, cx + 56, y + 126], outline=ink, width=2)
        d.text((cx, y + 70), "O.P.D.", font=font("LiberationSerif-Bold.ttf", 34), fill=ink, anchor="mm")
        y += 170
        y = block(d, 80, y, "OFFICE OF PUBLIC DECENCY", bold, W - 160, ink, 1.2, "center")
        y = block(d, 80, y + 4, "in cooperation with the Orange County Sheriff's Department", small, W - 160, ink, 1.3, "center")
        d.line([120, y + 24, W - 120, y + 24], fill=ink, width=3)
        d.line([120, y + 32, W - 120, y + 32], fill=ink, width=1)
        y += 80
        y = block(d, 110, y, body, serif, W - 220, ink, 1.55)
        y += 40
        y = block(d, 110, y, "FILE NO. ____________", font("LiberationMono-Regular.ttf", 30), W - 220, ink)
        return y + 90

    h = measure(draw)
    im = paper(h, (238, 234, 222), seed=3, grain=6)
    draw(ImageDraw.Draw(im), im)
    save(im, "state-letter.png")


# ---- a telegram form with pasted tape (Marcel, and Santos once her words are in) -------------
def telegram(text, name, seed):
    words = text.replace("TELEGRAM.", "").strip()
    ink, tape = (40, 34, 28), (246, 240, 222)
    mono = font("LiberationMono-Bold.ttf", 36)
    head = font("archivo-latin-125-900.woff2", 64)
    small = font("LiberationSerif-Italic.ttf", 26)

    def draw(d, im):
        y = 70
        d.text((W // 2, y + 30), "TELEGRAM", font=head, fill=(120, 30, 24), anchor="mm")
        y += 90
        d.line([70, y, W - 70, y], fill=ink, width=3)
        block(d, 70, y + 12, "Received at La Grande Facade, Orlando, Fla.", small, W - 140, ink)
        y += 80
        for line in wrap(d, words.upper(), mono, W - 220):
            d.rectangle([90, y - 8, 90 + d.textlength(line, font=mono) + 40, y + 48], fill=tape)
            d.text((110, y), line, font=mono, fill=ink)
            y += 72
        return y + 90

    h = measure(draw)
    im = paper(h, (226, 206, 158), seed=seed, grain=9)
    draw(ImageDraw.Draw(im), im)
    save(im, name)


# ---- Conrad's letter: typed, plain, no count (the count stays in the words) ------------------
def conrad_letter(c):
    text = c["conrad_letter"]
    text = text.split("Relays down since we started")[0].strip() + " " + text.split("{count}.", 1)[-1].strip()
    sign = text.rsplit(" ", 1)
    body, initial = (sign[0], sign[1]) if sign[1] in ("C.",) else (text, "")
    ink = (30, 30, 36)
    mono = font("LiberationMono-Regular.ttf", 36)

    def draw(d, im):
        y = 110
        for i, para in enumerate([p.strip() + "." for p in body.split(". ") if p.strip()]):
            para = para[:-1] if para.endswith("..") else para
            y = block(d, 110, y, para, mono, W - 220, ink, 1.5) + 10
        y += 30
        d.text((W - 260, y), initial or "C.", font=font("LiberationMono-Bold.ttf", 48), fill=ink)
        return y + 150

    h = measure(draw)
    im = paper(h, (232, 230, 224), seed=7, grain=5)
    draw(ImageDraw.Draw(im), im)
    save(im, "conrad-letter.png")


# ---- Harry's clipping: a newspaper column, torn out --------------------------------------------
def harry_clipping(c):
    text = c["harry_clipping"]
    story = text.split("This is what it printed.", 1)[-1].strip()
    headline, rest = story.split(".", 1)
    ink = (22, 22, 22)
    hfont = font("archivo-latin-125-900.woff2", 70)
    body = font("LiberationSerif-Regular.ttf", 36)

    def draw(d, im):
        y = 90
        y = block(d, 90, y, headline.strip(), hfont, W - 180, ink, 1.15, "center")
        d.line([200, y + 20, W - 200, y + 20], fill=ink, width=2)
        y += 60
        rest_ = rest.strip()
        y = block(d, 90, y, "ORLANDO, Fla. " + rest_, body, W - 180, ink, 1.5)
        return y + 110

    h = measure(draw)
    im = paper(h, (222, 214, 192), seed=11, grain=12)
    draw(ImageDraw.Draw(im), im)
    # torn bottom and top edges
    mask = Image.new("L", im.size, 255)
    md = ImageDraw.Draw(mask)
    rnd = random.Random(5)
    for edge_y, sign in ((0, 1), (h, -1)):
        pts = [(0, edge_y)]
        for x in range(0, W + 20, 18):
            pts.append((x, edge_y + sign * rnd.randint(4, 26)))
        pts.append((W, edge_y))
        md.polygon(pts, fill=0)
    bg = Image.new("RGB", im.size, (18, 18, 18))
    save(Image.composite(im, bg, mask), "harry-clipping.png")


if __name__ == "__main__":
    c = copy()
    state_letter(c)
    telegram(c["marcel_invite"], "marcel-invite.png", seed=2)
    conrad_letter(c)
    harry_clipping(c)
    for k in ("santos_success", "santos_partial", "santos_failure"):
        if "[DRAFT" in c[k]:  # placeholders never get a picture
            print(f"skipped {k}: its words aren't in yet")
        else:
            telegram(c[k], k.replace("_", "-") + ".png", seed=4)
