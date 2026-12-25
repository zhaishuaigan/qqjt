# -*- coding: utf-8 -*-
"""生成千千静听复刻版的应用图标、七彩主题图标及音乐文件关联图标。"""
import os
import math
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "build", "assets")
BUILD = os.path.join(ROOT, "build")
os.makedirs(ASSETS, exist_ok=True)

SS = 4  # 超采样倍数
SZ = 256
S = SZ * SS

THEMES = {
    "red":    ((255, 138, 138), (196, 28, 42),   (255, 92, 92)),
    "orange": ((255, 186, 108), (222, 104, 18),  (255, 158, 66)),
    "yellow": ((255, 230, 122), (198, 152, 16),  (255, 208, 64)),
    "green":  ((140, 226, 150), (26, 148, 66),   (84, 212, 112)),
    "cyan":   ((128, 232, 238), (14, 142, 162),  (64, 214, 224)),
    "blue":   ((146, 198, 255), (24, 88, 184),   (72, 152, 246)),
    "purple": ((204, 160, 255), (112, 48, 186),  (168, 104, 244)),
}

FILE_TYPES = {
    "mp3":  ("MP3", (44, 122, 214)),
    "flac": ("FLAC", (34, 156, 140)),
    "wav":  ("WAV", (92, 118, 190)),
    "m4a":  ("M4A", (176, 86, 166)),
    "ogg":  ("OGG", (182, 128, 48)),
    "ape":  ("APE", (142, 92, 188)),
    "lrc":  ("LRC", (48, 142, 172)),
}


def lerp(a, b, t):
    return int(a + (b - a) * t)


def gradient_rounded_bg(size, top, bottom, radius, border_dark):
    """金属渐变圆角底板 + 顶部高光 + 内描边。"""
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        [radius // 3, radius // 3, size - radius // 3, size - radius // 3],
        radius=radius, fill=255
    )
    grad = Image.new("RGBA", (size, size))
    px = grad.load()
    for y in range(size):
        t = y / max(1, size - 1)
        # 金属质感：上亮 -> 中暗 -> 下略亮 -> 底深
        if t < 0.48:
            k = t / 0.48
            c = tuple(lerp(top[i], bottom[i], k * 0.72) for i in range(3))
        else:
            k = (t - 0.48) / 0.52
            c = tuple(lerp(lerp(top[i], bottom[i], 0.72), bottom[i], k) for i in range(3))
        for x in range(size):
            px[x, y] = (c[0], c[1], c[2], 255)
    img.paste(grad, (0, 0), mask)

    d = ImageDraw.Draw(img)
    m = radius // 3
    # 外描边
    d.rounded_rectangle([m, m, size - m, size - m], radius=radius,
                        outline=border_dark + (255,), width=max(2, SS * 2))
    # 内高光描边
    d.rounded_rectangle([m + SS * 3, m + SS * 3, size - m - SS * 3, size - m - SS * 3],
                        radius=max(1, radius - SS * 3),
                        outline=(255, 255, 255, 140), width=max(1, SS))
    # 上半部玻璃高光
    gloss = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    gd = ImageDraw.Draw(gloss)
    gd.rounded_rectangle([m + SS * 4, m + SS * 4, size - m - SS * 4, int(size * 0.49)],
                         radius=max(1, radius - SS * 4), fill=(255, 255, 255, 62))
    gloss = gloss.filter(ImageFilter.GaussianBlur(SS * 1.5))
    gloss.putalpha(Image.composite(gloss.getchannel("A"), Image.new("L", (size, size), 0), mask))
    img.alpha_composite(gloss)
    return img


def draw_note(img, cx, cy, scale=1.0, color=(255, 255, 255, 255)):
    """绘制双八分音符（千千静听标志性音符造型）。"""
    s = SS * scale
    shadow = Image.new("RGBA", img.size, (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)

    def note_shape(draw, dx, dy, fill):
        # 符头（倾斜椭圆）
        for ox, oy in [(0, 0), (58, -14)]:
            x = cx + ox * s + dx
            y = cy + oy * s + dy
            draw.ellipse([x - 19 * s, y - 13 * s, x + 19 * s, y + 13 * s], fill=fill)
        # 符干
        for ox, oy in [(16, -2), (74, -16)]:
            x = cx + ox * s + dx
            y = cy + oy * s + dy
            draw.rectangle([x - 4 * s, y - 92 * s, x + 4.5 * s, y], fill=fill)
        # 符杠
        p = [(cx + 16 * s + dx, cy - 92 * s + dy),
             (cx + 74 * s + dx, cy - 106 * s + dy),
             (cx + 74 * s + dx, cy - 88 * s + dy),
             (cx + 16 * s + dx, cy - 74 * s + dy)]
        draw.polygon(p, fill=fill)

    note_shape(sd, SS * 2, SS * 3, (0, 0, 0, 95))
    shadow = shadow.filter(ImageFilter.GaussianBlur(SS * 2))
    img.alpha_composite(shadow)
    note_shape(d, 0, 0, color)
    img.alpha_composite(layer)


def draw_bars(img, ox, oy, accent):
    d = ImageDraw.Draw(img)
    heights = [14, 26, 38, 22]
    for i, h in enumerate(heights):
        x = ox + i * 12 * SS
        y = oy - h * SS
        d.rounded_rectangle([x, y, x + 7 * SS, oy], radius=2 * SS,
                            fill=accent + (225,), outline=(255, 255, 255, 160), width=SS)


def make_app_icon(top, bottom, accent, size=SZ):
    img = gradient_rounded_bg(S, top, bottom, radius=44 * SS,
                              border_dark=tuple(max(0, c - 90) for c in bottom))
    draw_note(img, cx=int(S * 0.30), cy=int(S * 0.66), scale=1.22)
    draw_bars(img, int(S * 0.68), int(S * 0.68), accent)
    return img.resize((size, size), Image.LANCZOS)


def load_font(px):
    for path in [r"C:\Windows\Fonts\arialbd.ttf", r"C:\Windows\Fonts\segoeuib.ttf",
                 r"C:\Windows\Fonts\arial.ttf"]:
        if os.path.exists(path):
            return ImageFont.truetype(path, px)
    return ImageFont.load_default()


def make_file_icon(tag, color, size=SZ):
    """文档页 + 音符 + 格式色带，用于 Windows 文件类型关联。"""
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    m = 22 * SS
    fold = 46 * SS
    # 纸张阴影
    sh = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(sh).rounded_rectangle(
        [m + 4 * SS, m + 5 * SS, S - m + 4 * SS, S - m + 5 * SS],
        radius=10 * SS, fill=(0, 0, 0, 70))
    img.alpha_composite(sh.filter(ImageFilter.GaussianBlur(3 * SS)))

    # 纸张主体（带折角）
    page = [(m, m), (S - m - fold, m), (S - m, m + fold),
            (S - m, S - m), (m, S - m)]
    d.polygon(page, fill=(248, 250, 254, 255), outline=(118, 136, 160, 255))
    d.polygon([(S - m - fold, m), (S - m - fold, m + fold), (S - m, m + fold)],
              fill=(202, 216, 236, 255), outline=(118, 136, 160, 255))
    d.line([(S - m - fold, m), (S - m - fold, m + fold), (S - m, m + fold)],
           fill=(118, 136, 160, 255), width=2 * SS)

    # 顶部细蓝条
    d.rectangle([m + 2 * SS, m + 2 * SS, S - m - fold - 2 * SS, m + 9 * SS],
                fill=color + (255,))
    # 音符
    draw_note(img, cx=int(S * 0.27), cy=int(S * 0.62), scale=0.70,
              color=color + (255,))
    # 底部格式色带
    band_y = int(S * 0.70)
    d.rounded_rectangle([m + 8 * SS, band_y, S - m - 8 * SS, S - m - 10 * SS],
                        radius=6 * SS, fill=color + (255,))
    font = load_font(44 * SS)
    text = tag
    bbox = d.textbbox((0, 0), text, font=font)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    d.text(((S - tw) / 2, band_y + (S - m - 10 * SS - band_y - th) / 2 - bbox[1]),
           text, font=font, fill=(255, 255, 255, 255))
    return img.resize((size, size), Image.LANCZOS)


def save_ico(img, path, sizes=(16, 24, 32, 48, 64, 128, 256)):
    base = img.resize((256, 256), Image.LANCZOS)
    base.save(path, format="ICO", sizes=[(s, s) for s in sizes])
    print("  ->", os.path.basename(path))


def main():
    print("生成主题图标...")
    for name, (top, bottom, accent) in THEMES.items():
        icon = make_app_icon(top, bottom, accent)
        save_ico(icon, os.path.join(ASSETS, f"theme-{name}.ico"))
        icon.save(os.path.join(ASSETS, f"theme-{name}.png"))
    # 默认主图标为经典蓝
    blue = THEMES["blue"]
    main_icon = make_app_icon(*blue)
    save_ico(main_icon, os.path.join(BUILD, "icon.ico"))
    main_icon.save(os.path.join(BUILD, "icon.png"))

    print("生成音乐文件关联图标...")
    for ext, (tag, color) in FILE_TYPES.items():
        save_ico(make_file_icon(tag, color), os.path.join(ASSETS, f"file-{ext}.ico"),
                 sizes=(16, 32, 48))
    print("完成。")


if __name__ == "__main__":
    main()
