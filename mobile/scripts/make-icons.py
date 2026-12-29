"""Make the phone app's icons from the desktop's (`src-tauri/icons/icon.png`).

    python mobile/scripts/make-icons.py        # needs Pillow

Android crops a launcher icon to the phone's own shape, so it wants the mark and its
background apart. The artwork is white on blue: how white a pixel is, against the blue
of its row, is how much of the mark covers it.
"""

from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
RES = ROOT / "mobile/src-tauri/gen/android/app/src/main/res"
DENSITIES = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}
# Of the artwork's 512px, the mark reaches 220px from its middle; a launcher icon keeps
# a 33dp circle of its 108dp clear of any crop.
MIDDLE = (248, 261)
REACH = 220


def mark(art: Image.Image) -> Image.Image:
    """The artwork's white, as transparency."""
    alpha = Image.new("L", art.size)
    for y in range(art.height):
        blue = art.getpixel((30, min(max(y, 110), 400)))[0]
        for x in range(art.width):
            r, _, _, a = art.getpixel((x, y))
            inside = a == 255 and 24 < x < 488 and 24 < y < 488
            cover = (r - blue - 14) / (241 - blue) if inside else 0
            alpha.putpixel((x, y), round(255 * min(max(cover, 0), 1)))
    white = Image.new("RGBA", art.size, (255, 255, 255, 0))
    white.putalpha(alpha)
    return white


def placed(image: Image.Image, size: int, radius: float) -> Image.Image:
    """`image` in a `size` square, its mark filling a circle of `radius`."""
    k = REACH / radius
    left, top = MIDDLE[0] - size * k / 2, MIDDLE[1] - size * k / 2
    big = Image.new("RGBA", (round(size * k),) * 2, (255, 255, 255, 0))
    big.paste(image, (round(-left), round(-top)))
    return big.resize((size, size), Image.Resampling.LANCZOS)


def main() -> None:
    white = mark(Image.open(ROOT / "src-tauri/icons/icon.png").convert("RGBA"))
    for name, scale in DENSITIES.items():
        for folder, file, dp, radius in (
            ("mipmap", "ic_launcher_foreground", 108, 33),
            ("drawable", "ic_stat_trace", 24, 12),
        ):
            out = RES / f"{folder}-{name}"
            out.mkdir(exist_ok=True)
            placed(white, round(dp * scale), radius * scale).save(out / f"{file}.png")


main()
