"""Generate every PWA / app-store icon from one logo image.

Usage:
  python3 scripts/make-icons.py LOGO [--center X Y] [--side S] [--fav-side S] [--bg "#rrggbb"]

  LOGO         square-ish logo (png/jpg/webp); copied to public/brand/logo-source.<ext>
  --center     center of the icon crop, as fractions of width/height (default 0.5 0.5)
  --side       crop side as a fraction of the shorter edge (default 1.0 = whole image).
               Crop to the symbol, not the wordmark: text is unreadable at 48px.
  --fav-side   tighter crop for 32/48px favicons (default: same as --side * 0.75)
  --fav-center favicon crop center (default: same as --center)
  --bg         maskable background; default is sampled from the top-left pixel

Writes public/icons/{icon-192,icon-512,maskable-192,maskable-512,apple-touch-icon,favicon-32,favicon-48}.png
and public/brand/logo-full-1024.webp. Requires Pillow (pip install pillow).
Worked example (Conductor, 1254px Grahmoverse logo), reproduces the shipped icons exactly:
  --center 0.5 0.4346 --side 0.654 --fav-center 0.5024 0.4306 --fav-side 0.4785 --bg "#010811"
"""
import argparse, shutil
from pathlib import Path
from PIL import Image

ap = argparse.ArgumentParser()
ap.add_argument("logo")
ap.add_argument("--center", nargs=2, type=float, default=(0.5, 0.5))
ap.add_argument("--side", type=float, default=1.0)
ap.add_argument("--fav-side", type=float)
ap.add_argument("--fav-center", nargs=2, type=float)
ap.add_argument("--bg")
ap.add_argument("--root", default=".")
a = ap.parse_args()

root = Path(a.root)
src = Path(a.logo)
(root / "public/brand").mkdir(parents=True, exist_ok=True)
dest = root / f"public/brand/logo-source{src.suffix.lower()}"
if src.resolve() != dest.resolve():
    shutil.copy(src, dest)

im = Image.open(src).convert("RGB")
w, h = im.size
short = min(w, h)
bg = tuple(int(a.bg.lstrip("#")[i:i + 2], 16) for i in (0, 2, 4)) if a.bg else im.getpixel((2, 2))


def crop(side_frac, center):
    x, y = center[0] * w, center[1] * h
    s = side_frac * short
    return im.crop(tuple(round(v) for v in (x - s / 2, y - s / 2, x + s / 2, y + s / 2)))


icon = crop(a.side, a.center)
fav = crop(a.fav_side or a.side * 0.75, a.fav_center or a.center)
out = root / "public/icons"
out.mkdir(parents=True, exist_ok=True)
for size in (512, 192):
    icon.resize((size, size), Image.LANCZOS).save(out / f"icon-{size}.png", optimize=True)
    # Maskable: artwork inside the central 80% safe zone on the brand background.
    canvas = Image.new("RGB", (size, size), bg)
    inner = round(size * 0.8)
    canvas.paste(icon.resize((inner, inner), Image.LANCZOS), ((size - inner) // 2,) * 2)
    canvas.save(out / f"maskable-{size}.png", optimize=True)
icon.resize((180, 180), Image.LANCZOS).save(out / "apple-touch-icon.png", optimize=True)
for size in (32, 48):
    fav.resize((size, size), Image.LANCZOS).save(out / f"favicon-{size}.png", optimize=True)
im.resize((1024, round(1024 * h / w)), Image.LANCZOS).save(root / "public/brand/logo-full-1024.webp", quality=85)
print(f"icons written to {out}; maskable bg #{bg[0]:02x}{bg[1]:02x}{bg[2]:02x}")
print("Look at icon-192.png and favicon-32.png before committing: the symbol must read at small sizes.")
