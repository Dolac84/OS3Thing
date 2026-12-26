"""Builds the OS3Thing mascot comparison sheets from existing screenshots:

  tests/screenshots/mascot_vs_reference.png   reference GIF frame 0, the new
      default, every accessory state and the OS3 corner states
  tests/screenshots/mascot_face_closeup.png   large default face next to the
      reference sticker's face (the measured proportion fix, side by side)
  tests/screenshots/mascot_hats_closeup.png   each hat / head-wear state (cold,
      rainy, snowy, sunny, windy) rendered large next to its matching reference
      sticker - proves the ears now stop at the hat crown (portrait.23)

Usage: python tests/make_mascot_sheet.py [--ref <dir>] [--chrome <exe>]
Needs Pillow. Headless only: reads existing PNGs and the reference GIF; the
close-up sheets render the page's own #mascot-tpl markup in headless Chromium 69
(same 600x720 stage) via --chrome (default: the harness's Chromium 69 path).
"""
from PIL import Image, ImageDraw, ImageFont
import os, re, argparse, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
PROJECT = os.path.dirname(HERE)
SHOTS = os.path.join(HERE, "screenshots")
REF_DIR = r"C:\Users\nonmi\OS3\reference\rabbit-tech-mascot"
DEFAULT_CHROME = r"C:\Users\nonmi\.os3\sandbox\agent_1e310c25c33e49169eda2baf64ba81b6\chromium69\chrome-win32\chrome.exe"

ap = argparse.ArgumentParser()
ap.add_argument("--ref", default=REF_DIR)
ap.add_argument("--chrome", default=os.environ.get("CHROME69", DEFAULT_CHROME))
args = ap.parse_args()

BG = (11, 15, 36)
CARD = (17, 22, 50)
EDGE = (40, 48, 90)
CREAM = (235, 232, 226)
ACCENT = (255, 207, 138)
DIM = (150, 158, 190)


def font(sz):
    for p in (r"C:\Windows\Fonts\segoeui.ttf", r"C:\Windows\Fonts\arial.ttf"):
        try:
            return ImageFont.truetype(p, sz)
        except Exception:
            pass
    return ImageFont.load_default()


def fit(im, box_w, box_h):
    r = min(box_w / im.width, box_h / im.height)
    return im.resize((max(1, int(im.width * r)), max(1, int(im.height * r))), Image.LANCZOS)


def ref_sticker():
    gif = Image.open(os.path.join(args.ref, "rabbit_r1_playful_animated.gif"))
    gif.seek(0)
    return gif.convert("RGB").crop((194, 182, 312, 332))


def crop_shot(name, box):
    im = Image.open(os.path.join(SHOTS, name + ".png")).convert("RGB")
    return im.crop(box)


f_title = font(22); f_cap = font(15); f_small = font(13)

# ---------------------------------------------------------------------------
# sheet 1: mascot_vs_reference.png  -  reference frame beside every state
# ---------------------------------------------------------------------------
W, H = 1260, 1010
sheet = Image.new("RGB", (W, H), BG)
d = ImageDraw.Draw(sheet)

d.text((24, 14), "OS3Thing mascot (portrait.23) vs reference GIF frame 0", font=f_title, fill=CREAM)
d.text((24, 44), "Rim-less rabbit-tech drawing: flat cream fill + black ink line, no white keyline. Traced from frame 0 of rabbit_r1_playful_animated.gif (middle sticker); face sized from the measured reference. Unofficial rabbit-styled work; the character is rabbit inc.'s.", font=f_small, fill=DIM)

# --- top row: reference | new default | measured notes ----------------------
top_y, top_h = 72, 360
ref = fit(ref_sticker(), 222, 290)
new = fit(crop_shot("mascot_default", (96, 336, 384, 652)), 280, 300)

x = 24
d.rounded_rectangle((x, top_y, x + 272, top_y + top_h), radius=14, fill=CARD, outline=EDGE)
d.text((x + 12, top_y + 8), "REFERENCE - GIF frame 0", font=f_cap, fill=ACCENT)
sheet.paste(ref, (x + (272 - ref.width) // 2, top_y + 40 + (top_h - 48 - ref.height) // 2))

x = 312
d.rounded_rectangle((x, top_y, x + 340, top_y + top_h), radius=14, fill=CARD, outline=EDGE)
d.text((x + 12, top_y + 8), "NEW - portrait.23 default (home, 480x800)", font=f_cap, fill=ACCENT)
sheet.paste(new, (x + (340 - new.width) // 2, top_y + 40 + (top_h - 48 - new.height) // 2))

x = 670
d.rounded_rectangle((x, top_y, x + 566, top_y + top_h), radius=14, fill=CARD, outline=EDGE)
d.text((x + 14, top_y + 8), "Measured: silhouette + face proportions", font=f_cap, fill=ACCENT)
notes = [
    "Silhouette IoU 0.959 against the traced frame 0 (gate >= 0.93)",
    "body aspect 0.763 (reference 0.763); ears unchanged from the trace",
    "Face measured from the sticker face (ink box / head box):",
    "  slash/hook  x 0.045..0.134, y 0.526..0.607  stroke 0.040 of head W",
    "  X eye       x 0.146..0.256, y 0.651..0.782  stroke 0.040",
    "  arc eye     x 0.333..0.487, y 0.661..0.780  stroke 0.044 (heavier)",
    "Reference (same sticker): 0.044..0.134 / 0.524..0.607",
    "                          0.154..0.254 / 0.649..0.785",
    "                          0.334..0.484 / 0.660..0.764",
    "Rim-less: cream #EBE8E2 fill + black line, no white keyline",
    "Hats/head gear painted over the ears; ear tips poke out above",
    "Beanie/rain hat clip the ears at the crown line: no ear base below",
    "Headphones: band in front of ears, behind head; left cup behind",
    "State machine unchanged: query > music > weather > default",
]
yy = top_y + 40
for n in notes:
    d.text((x + 14, yy), ("- " if not n.startswith(" ") else "   ") + n.strip(), font=f_small, fill=CREAM if not n.startswith(" ") else DIM)
    yy += 23

# --- accessory state strip (8 states) ---------------------------------------
strip_y = 450
d.text((24, strip_y), "All mascot states (headless Chromium 69, 480x800, tests/screenshots/):", font=f_cap, fill=ACCENT)
states = [
    ("mascot_default", "default", "plain"),
    ("mascot_sunny", "sunny", "sunglasses"),
    ("mascot_rainy", "rainy", "rain hat"),
    ("mascot_cold", "cold", "knit beanie"),
    ("mascot_snowy", "snowy", "ski goggles"),
    ("mascot_windy", "windy", "scarf"),
    ("mascot_music_playing", "music", "headphones + dance"),
    ("mascot_music_paused", "music-paused", "headphones, idle float"),
    ("mascot_os3_query", "query", "AR one-eye display"),
]
cell_w = (W - 48 - 8 * 6) // 9
card_y, card_h = 480, 230
for i, (shot, name, desc) in enumerate(states):
    x = 24 + i * (cell_w + 6)
    img = fit(crop_shot(shot, (96, 336, 384, 652)), cell_w - 8, card_h - 50)
    d.rounded_rectangle((x, card_y, x + cell_w, card_y + card_h), radius=12, fill=CARD, outline=EDGE)
    sheet.paste(img, (x + (cell_w - img.width) // 2, card_y + 6 + (card_h - 46 - img.height) // 2))
    d.text((x + 7, card_y + card_h - 38), name, font=f_small, fill=ACCENT)
    d.text((x + 7, card_y + card_h - 22), desc, font=f_small, fill=CREAM)

# --- OS3 card corner strip (4 shots) ---------------------------------------
os3_y = 726
d.text((24, os3_y), "OS3 card corner - second instance of the same drawing (104 px box, 4 chips, ears fully inside; pulses behind):", font=f_cap, fill=ACCENT)
os3s = [("os3_mascot", "plain"), ("os3_mascot_query", "query -> AR visor"),
        ("os3_mascot_listening", "listening -> pulses behind"), ("os3_mascot_long_log", "long log, scrolled")]
for i, (shot, cap) in enumerate(os3s):
    im = fit(crop_shot(shot, (290, 580, 470, 748)), 150, 130)
    x = 24 + (i % 2) * 610
    y = os3_y + 24 + (i // 2) * 118
    d.rounded_rectangle((x, y, x + 596, y + 108), radius=12, fill=CARD, outline=EDGE)
    sheet.paste(im, (x + 10, y + 4))
    d.text((x + 176, y + 30), cap, font=f_cap, fill=CREAM)
    d.text((x + 176, y + 56), shot + ".png", font=f_small, fill=DIM)

out = os.path.join(SHOTS, "mascot_vs_reference.png")
sheet.save(out)
print("wrote", out, sheet.size)

# ---------------------------------------------------------------------------
# sheet 2: mascot_face_closeup.png  -  reference face beside the drawn face
# ---------------------------------------------------------------------------
def render_state(state="default"):
    """Render ui/index.html's own #mascot-tpl in one data-mascot state in
    Chromium 69 at 600x720 on the viewBox 44 -28 268 322 -> head box
    (99.1, 269.8)-(528.2, 679.1). All clipPaths come from the page's own defs
    (ear clip, scarf clip, portrait.23 hat crown ear clips)."""
    idx = open(os.path.join(PROJECT, "ui", "index.html"), encoding="utf-8").read()
    css = open(os.path.join(PROJECT, "ui", "style.css"), encoding="utf-8").read()
    a = css.find(".bunny-hop {")
    b = css.find(".card-os3 .os3-prompts,")
    css = css[a:b]
    m = re.search(r'<svg id="mascot-tpl".*?</svg>', idx, re.S)
    body = re.sub(r'^<svg[^>]*>|</svg>$', '', m.group(0), flags=re.S)
    defs = re.search(r'<defs>.*?</defs>', idx, re.S).group(0)
    html = ("<!doctype html><html><head><meta charset=\"utf-8\"><style>\n"
            "html,body{margin:0;background:#0b0f24;}\n" + css +
            "\n.stage{width:600px;height:720px;}\n.stage svg{display:block;width:600px;height:720px;}\n"
            "</style></head><body><div class=\"stage mascot-root\" data-mascot=\"" + state + "\">"
            "<svg viewBox=\"44 -28 268 322\">" + body + "</svg></div>"
            "<svg width=\"0\" height=\"0\" style=\"position:absolute\">" + defs + "</svg>"
            "</body></html>")
    tmp = tempfile.mkdtemp(prefix="mascot-face-")
    page = os.path.join(tmp, "closeup.html")
    out = os.path.join(tmp, "closeup.png")
    open(page, "w", encoding="utf-8").write(html)
    cmd = [args.chrome, "--headless", "--disable-gpu", "--hide-scrollbars",
           "--screenshot=" + out, "--window-size=600,720", "file:///" + page.replace("\\", "/")]
    r = subprocess.run(cmd, capture_output=True, text=True)
    if not os.path.isfile(out):
        print("closeup render failed (" + state + "):", r.stderr[-300:])
        return None
    return Image.open(out).convert("RGB")


def render_big_face():
    return render_state("default")


# reference sticker face (sprout sticker, frame 0): head box 10.6..110.7 x 48..143.5
ref_full = Image.open(os.path.join(args.ref, "rabbit_r1_playful_animated.gif"))
ref_full.seek(0)
ref_full = ref_full.convert("RGB").crop((194, 183, 314, 333))          # 120x150
s_ref = 430.0 / 100.1
ref_big = ref_full.resize((int(ref_full.width * s_ref), int(ref_full.height * s_ref)), Image.LANCZOS)
new_big = render_big_face()
# head box on the 600x720 stage: viewBox 44 -28 268 322, body translate(75.59 8.19) scale(2.0272)
def sx(x): return (75.59 + x * 2.0272 - 44) * (600.0 / 268.0)
def sy(y): return (8.19 + y * 2.0272 + 28) * (720.0 / 322.0)
head_box = (sx(6.26), sy(41.6), sx(100.79), sy(131.78))   # 99.1, 269.8 .. 528.2, 679.1

CW, CH = 1180, 690
cu = Image.new("RGB", (CW, CH), BG)
dc = ImageDraw.Draw(cu)
dc.text((24, 14), "Face proportions: reference sticker (left) vs portrait.23 default (right), head box matched at 430 px", font=f_title, fill=CREAM)
dc.text((24, 44), "Drawn face: headless Chromium 69 render of ui/index.html #mascot-tpl at 600x720 (same markup + CSS), scaled 1.0x. Reference: frame 0, rabbit_r1_playful_animated.gif (middle sticker), 4.3x.", font=f_small, fill=DIM)

# reference: head-box left at x=60, top at y=100
cu.paste(ref_big, (int(round(60 - 10.6 * s_ref)), int(round(100 - 48 * s_ref))))
if new_big is not None:
    mx = int(round(640 - head_box[0]))
    my = int(round(100 - head_box[1]))
    # crop the bottom rows above the caption line (negative paste y clips cleanly)
    crop_h = 548 - my
    cu.paste(new_big.crop((0, 0, new_big.width, min(new_big.height, crop_h))), (mx, my))

dc.text((60, 548), "REFERENCE - ink box / head box:", font=f_cap, fill=ACCENT)
dc.text((640, 548), "DRAWN - harness measurement (test: mascot face proportions):", font=f_cap, fill=ACCENT)
left_lines = [
    "slash    0.044..0.134  x  0.524..0.607",
    "X eye    0.154..0.254  x  0.649..0.785",
    "arc eye  0.334..0.484  x  0.660..0.764",
]
right_lines = [
    "slash    0.045..0.134  x  0.526..0.607",
    "X eye    0.146..0.256  x  0.651..0.782",
    "arc eye  0.333..0.487  x  0.661..0.780",
]
for i in range(3):
    dc.text((60, 574 + i * 22), left_lines[i], font=f_small, fill=CREAM)
    dc.text((640, 574 + i * 22), right_lines[i], font=f_small, fill=CREAM)
dc.text((60, 648), "stroke width / head width:  slash 0.040,  X 0.040,  arc 0.044  (reference 0.040 / 0.040 / 0.044; the arc is the heavier stroke)", font=f_small, fill=DIM)
dc.text((60, 666), "tolerance 0.02 of the head box on every edge; the old goofy face had the arc at 0.24 of head width (reference 0.15).", font=f_small, fill=DIM)

out2 = os.path.join(SHOTS, "mascot_face_closeup.png")
cu.save(out2)
print("wrote", out2, cu.size)

# ---------------------------------------------------------------------------
# sheet 3: mascot_hats_closeup.png  -  each hat/head-wear state next to the
# matching reference sticker (portrait.23: ears stop at the hat crown line)
# ---------------------------------------------------------------------------
def ref_cell(gif_name, row, col):
    gif = Image.open(os.path.join(args.ref, gif_name))
    gif.seek(0)
    im = gif.convert("RGB")
    x0 = int(round(col * im.width / 3.0)); x1 = int(round((col + 1) * im.width / 3.0))
    y0 = int(round(row * im.height / 3.0)); y1 = int(round((row + 1) * im.height / 3.0))
    return im.crop((x0, y0, x1, y1))


HATS = [
    ("cold",  "cold - knit beanie",    "rabbit_r1_pack1_animated.gif",   0, 1,
     "crown + cuff span the head; ears clip at the crown curve"),
    ("rainy", "rainy - bucket hat",    "rabbit_r1_playful_animated.gif", 1, 2,
     "crown spans the head; ears clip at the crown curve; brim over the brow"),
    ("snowy", "snowy - ski goggles",   "rabbit_r1_pack1_animated.gif",   2, 0,
     "goggles sit on the eye band, clear of the ears (not clipped)"),
    ("sunny", "sunny - sunglasses",    "rabbit_r1_playful_animated.gif", 2, 2,
     "glasses sit on the eye band, clear of the ears (not clipped)"),
    ("windy", "windy - scarf",         "rabbit_r1_pack1_animated.gif",   2, 2,
     "scarf wraps the neck, clear of the ears (not clipped)"),
]
TW, TH = 600, 400                      # tile size
cols_n = 2
rows_n = (len(HATS) + 1) // 2
SW, SH = 24 + cols_n * (TW + 16) + 8, 98 + rows_n * (TH + 16)
hs = Image.new("RGB", (SW, SH), BG)
dh = ImageDraw.Draw(hs)
dh.text((24, 14), "Hat / head-wear close-ups (portrait.23): drawn state vs matching reference sticker", font=f_title, fill=CREAM)
dh.text((24, 44), "Drawn: headless Chromium 69 render of ui/index.html #mascot-tpl at 600x720 (own CSS + defs), cropped to the mascot. "
                 "Reference: frame 0 of the named GIF.", font=f_small, fill=DIM)
dh.text((24, 62), "Portrait.23: the beanie and rain hat clip the ears at the crown curve - ear tips poke out above the crown, no ear base below the crown line.", font=f_small, fill=DIM)
for i, (st, title, gif_name, r, c, note) in enumerate(HATS):
    tx = 24 + (i % cols_n) * (TW + 16)
    ty = 90 + (i // cols_n) * (TH + 16)
    dh.rounded_rectangle((tx, ty, tx + TW, ty + TH), radius=14, fill=CARD, outline=EDGE)
    dh.text((tx + 12, ty + 8), title, font=f_cap, fill=ACCENT)
    dh.text((tx + 12, ty + TH - 22), note, font=f_small, fill=DIM)
    ref = ref_cell(gif_name, r, c)
    rf = fit(ref, 232, 300)
    hs.paste(rf, (tx + 12 + (232 - rf.width) // 2, ty + 46 + (300 - rf.height) // 2))
    big = render_state(st)
    if big is not None:
        drawn = big.crop((40, 60, 580, 712))
        df = fit(drawn, 300, 306)
        hs.paste(df, (tx + 264 + (300 - df.width) // 2, ty + 44 + (306 - df.height) // 2))
    dh.text((tx + 16, ty + 30), "REFERENCE", font=f_small, fill=DIM)
    dh.text((tx + 268, ty + 30), "DRAWN " + st, font=f_small, fill=DIM)

out3 = os.path.join(SHOTS, "mascot_hats_closeup.png")
hs.save(out3)
print("wrote", out3, hs.size)
