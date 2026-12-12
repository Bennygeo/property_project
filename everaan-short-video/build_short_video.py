"""Build a polished 9:16 vertical promotional reel for Everaan — Embroidery & Stiches."""

import math
import os
import subprocess
import wave
import cv2
import imageio_ffmpeg
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

# Paths
SOURCE_VIDEO = (
    "C:/Users/Benny/.gemini/antigravity/brain/"
    "5071c916-a757-41e3-a0d3-5f0430e3e63a/.user_uploaded/media_1796223262235_6ec9ae28.mp4"
)
SOURCE_LOGO = (
    "C:/Users/Benny/.gemini/antigravity/brain/"
    "5071c916-a757-41e3-a0d3-5f0430e3e63a/.user_uploaded/media_1796223280844_7e10a49b.png"
)
OUT_DIR = r"c:\Users\Benny\Desktop\the property project\everaan-short-video"
OUT_VIDEO = os.path.join(OUT_DIR, "Everaan_Embroidery_Short_Reel.mp4")
TEMP_WAV = os.path.join(OUT_DIR, "music.wav")

# Video specs
W, H = 720, 1280
FPS = 30
FOOTAGE_END = 11.4
CROSSFADE_END = 12.1
TOTAL_DURATION = 14.2
TOTAL_FRAMES = int(round(TOTAL_DURATION * FPS))  # 426 frames
SRC_START_SEC = 0.2

# Brand palette
MAROON = (91, 8, 37)        # #5B0825
MAROON_DEEP = (43, 4, 18)   # #2B0412
GOLD = (200, 154, 62)       # #C89A3E
GOLD_LIGHT = (223, 190, 116)  # #DFBE74
IVORY = (252, 249, 245)     # #FCF9F5

# Fonts
FONT_SERIF_ITALIC = r"C:\Windows\Fonts\palai.ttf"
FONT_SERIF_BOLD = r"C:\Windows\Fonts\palab.ttf"
FONT_SERIF_REG = r"C:\Windows\Fonts\pala.ttf"
FONT_SANS_BOLD = r"C:\Windows\Fonts\calibrib.ttf"
FONT_SANS_REG = r"C:\Windows\Fonts\calibri.ttf"

PREVIEW_TARGETS = {
    int(round(1.8 * FPS)): "preview_01_intro.png",
    int(round(5.8 * FPS)): "preview_02_closeup.png",
    int(round(9.5 * FPS)): "preview_03_services.png",
    int(round(13.2 * FPS)): "preview_04_outro.png",
}


def ease_out_cubic(x: float) -> float:
    x = max(0.0, min(1.0, x))
    return 1.0 - (1.0 - x) ** 3


def ease_in_out_sine(x: float) -> float:
    x = max(0.0, min(1.0, x))
    return 0.5 * (1.0 - math.cos(math.pi * x))


def load_cropped_logo() -> Image.Image:
    """Composite RGBA logo onto ivory, remove white matte, and tightly crop."""
    raw = Image.open(SOURCE_LOGO).convert("RGBA")
    # Original has semi-transparent white matte; flatten onto white first then remap white->ivory
    bg = Image.new("RGBA", raw.size, (255, 255, 255, 255))
    comp = Image.alpha_composite(bg, raw).convert("RGB")

    arr = np.asarray(comp, dtype=np.float32)
    # Remap pure white (255,255,255) smoothly to IVORY (252,249,245) via multiply
    arr[:, :, 0] *= IVORY[0] / 255.0
    arr[:, :, 1] *= IVORY[1] / 255.0
    arr[:, :, 2] *= IVORY[2] / 255.0
    comp = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGB")

    arr_i = np.asarray(comp, dtype=np.int16)
    ivory_arr = np.array(IVORY, dtype=np.int16)
    diff = np.max(np.abs(arr_i - ivory_arr), axis=2)
    ys, xs = np.where(diff > 25)

    pad = 18
    x0 = max(0, int(xs.min()) - pad)
    y0 = max(0, int(ys.min()) - pad)
    x1 = min(comp.width, int(xs.max()) + pad + 1)
    y1 = min(comp.height, int(ys.max()) + pad + 1)
    return comp.crop((x0, y0, x1, y1))


def load_source_frames() -> tuple[list[np.ndarray], float]:
    """Decode all source video frames in RGB format."""
    cap = cv2.VideoCapture(SOURCE_VIDEO)
    if not cap.isOpened():
        raise RuntimeError(f"Failed to open source video: {SOURCE_VIDEO}")
    src_fps = cap.get(cv2.CAP_PROP_FPS) or 29.90
    frames = []
    while True:
        ok, frame_bgr = cap.read()
        if not ok:
            break
        frames.append(cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2RGB))
    cap.release()
    if not frames:
        raise RuntimeError("No frames decoded from source video.")
    return frames, src_fps


def build_vignette_mask() -> np.ndarray:
    """Soft radial vignette multiplier (H, W, 1) in [0.80, 1.0]."""
    yy, xx = np.mgrid[0:H, 0:W]
    nx = (xx - W * 0.5) / (W * 0.55)
    ny = (yy - H * 0.45) / (H * 0.55)
    r2 = nx * nx + ny * ny
    vig = np.clip(1.0 - 0.16 * np.maximum(0.0, r2 - 0.35), 0.78, 1.0)
    return vig[:, :, None].astype(np.float32)


def enhance_footage_frame(frame_rgb: np.ndarray, vignette: np.ndarray) -> np.ndarray:
    """Upscale to 720x1280 and apply warm editorial grade + subtle sharpening."""
    # Center-crop/scale to exact 9:16
    sh, sw = frame_rgb.shape[:2]
    target_ratio = W / H
    src_ratio = sw / sh
    if src_ratio > target_ratio:
        new_w = int(round(sh * target_ratio))
        x0 = (sw - new_w) // 2
        cropped = frame_rgb[:, x0 : x0 + new_w]
    else:
        new_h = int(round(sw / target_ratio))
        y0 = (sh - new_h) // 2
        cropped = frame_rgb[y0 : y0 + new_h, :]

    upscaled = cv2.resize(cropped, (W, H), interpolation=cv2.INTER_LANCZOS4)

    # Subtle unsharp mask to make gold embroidery pop
    blur = cv2.GaussianBlur(upscaled, (0, 0), sigmaX=1.3)
    sharp = cv2.addWeighted(upscaled, 1.22, blur, -0.22, 0)

    # Mild S-curve contrast + warm gold highlight boost + vignette
    f = sharp.astype(np.float32) / 255.0
    f = np.clip(f * 1.04 - 0.02, 0.0, 1.0)
    f = f * f * (3.0 - 2.0 * f) * 0.25 + f * 0.75  # gentle S-curve blend
    f[:, :, 0] = np.clip(f[:, :, 0] * 1.03, 0.0, 1.0)  # warm red
    f[:, :, 1] = np.clip(f[:, :, 1] * 1.01, 0.0, 1.0)  # warm green
    f[:, :, 2] = np.clip(f[:, :, 2] * 0.96, 0.0, 1.0)  # slightly softer blue
    f *= vignette

    return np.clip(f * 255.0, 0, 255).astype(np.uint8)


def draw_dashed_line(draw: ImageDraw.ImageDraw, p1, p2, fill, width=2, dash=8, gap=6):
    x1, y1 = p1
    x2, y2 = p2
    dx, dy = x2 - x1, y2 - y1
    dist = math.hypot(dx, dy)
    if dist == 0:
        return
    ux, uy = dx / dist, dy / dist
    pos = 0.0
    while pos < dist:
        end = min(pos + dash, dist)
        draw.line(
            [(x1 + ux * pos, y1 + uy * pos), (x1 + ux * end, y1 + uy * end)],
            fill=fill,
            width=width,
        )
        pos += dash + gap


def create_border_overlay() -> Image.Image:
    """Create RGBA overlay with fine gold border and dashed stitch corners."""
    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(ov)

    # Fine gold inner border
    inset = 24
    draw.rectangle(
        [inset, inset, W - inset, H - inset],
        outline=(*GOLD_LIGHT, 128),
        width=2,
    )

    # Dashed stitch corner accents
    ci = 15
    arm = 32
    col = (*GOLD_LIGHT, 200)
    corners = [
        ((ci, ci + arm), (ci, ci), (ci + arm, ci)),
        ((W - ci - arm, ci), (W - ci, ci), (W - ci, ci + arm)),
        ((ci, H - ci - arm), (ci, H - ci), (ci + arm, H - ci)),
        ((W - ci - arm, H - ci), (W - ci, H - ci), (W - ci, H - ci - arm)),
    ]
    for a, b, c in corners:
        draw_dashed_line(draw, a, b, col, width=2, dash=6, gap=5)
        draw_dashed_line(draw, b, c, col, width=2, dash=6, gap=5)

    return ov


def create_bottom_scrim() -> Image.Image:
    """Smooth bottom maroon gradient scrim fading out by ~42% up."""
    arr = np.zeros((H, W, 4), dtype=np.uint8)
    start_y = int(H * 0.56)
    for y in range(start_y, H):
        t = (y - start_y) / (H - start_y)
        # Smooth ease-in curve
        alpha = int(round(235 * (t ** 1.45)))
        arr[y, :, 0] = MAROON_DEEP[0]
        arr[y, :, 1] = MAROON_DEEP[1]
        arr[y, :, 2] = MAROON_DEEP[2]
        arr[y, :, 3] = alpha
    return Image.fromarray(arr, mode="RGBA")


def create_top_badge(logo_rgb: Image.Image) -> Image.Image:
    """Top-center ivory brand badge with rounded bottom corners and soft shadow."""
    logo_w = 200
    logo_h = int(round(logo_rgb.height * (logo_w / logo_rgb.width)))
    logo_resized = logo_rgb.resize((logo_w, logo_h), Image.Resampling.LANCZOS)

    pad_x, pad_top, pad_bot = 34, 14, 16
    badge_w = logo_w + pad_x * 2
    badge_h = logo_h + pad_top + pad_bot

    # Full-width transparent canvas for shadow + badge
    canvas = Image.new("RGBA", (badge_w + 40, badge_h + 30), (0, 0, 0, 0))
    shadow = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    s_draw = ImageDraw.Draw(shadow)
    s_draw.rounded_rectangle(
        [20, -20, 20 + badge_w, badge_h + 6],
        radius=20,
        fill=(18, 2, 8, 120),
    )
    shadow = shadow.filter(ImageFilter.GaussianBlur(10))
    canvas = Image.alpha_composite(canvas, shadow)

    badge_layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    b_draw = ImageDraw.Draw(badge_layer)
    b_draw.rounded_rectangle(
        [20, -20, 20 + badge_w, badge_h],
        radius=20,
        fill=(*IVORY, 246),
        outline=(*GOLD_LIGHT, 255),
        width=2,
    )
    badge_layer.paste(logo_resized, (20 + pad_x, pad_top))
    return Image.alpha_composite(canvas, badge_layer)


def draw_tracked_text(
    draw: ImageDraw.ImageDraw,
    center_x: int,
    y: int,
    text: str,
    font: ImageFont.FreeTypeFont,
    fill,
    tracking: int = 4,
):
    """Draw horizontally centered text with custom letter tracking."""
    widths = [draw.textbbox((0, 0), ch, font=font)[2] for ch in text]
    total_w = sum(widths) + tracking * max(0, len(text) - 1)
    x = center_x - total_w / 2
    for ch, cw in zip(text, widths):
        draw.text((x, y), ch, font=font, fill=fill)
        x += cw + tracking


def wrap_text_lines(draw: ImageDraw.ImageDraw, text: str, font, max_w: int) -> list[str]:
    words = text.split(" ")
    lines = []
    cur = ""
    for w in words:
        cand = f"{cur} {w}".strip()
        bbox = draw.textbbox((0, 0), cand, font=font)
        if bbox[2] - bbox[0] <= max_w or not cur:
            cur = cand
        else:
            lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


def draw_stitch_rule(draw: ImageDraw.ImageDraw, cx: int, y: int, half_w: int, alpha: int):
    col = (*GOLD_LIGHT, alpha)
    draw_dashed_line(draw, (cx - half_w, y), (cx - 14, y), col, width=2, dash=7, gap=5)
    draw.polygon([(cx, y - 5), (cx + 5, y), (cx, y + 5), (cx - 5, y)], fill=col)
    draw_dashed_line(draw, (cx + 14, y), (cx + half_w, y), col, width=2, dash=7, gap=5)


def render_caption_overlay(
    t: float,
    fonts: dict,
) -> Image.Image | None:
    """Render lower-third animated editorial caption for time t."""
    captions = [
        (0.4, 3.6, "CRAFTED WITH PRECISION", "Every Stitch Tells a Story"),
        (4.0, 7.8, "FINEST DETAILING", "Intricate Gold Trim & Finishing"),
        (8.2, 11.2, "EVERAAN ATELIER", "Bridal Blouses  •  Sarees  •  Custom Wear"),
    ]
    active = None
    for t_in, t_out, eyebrow, headline in captions:
        if t_in <= t <= t_out:
            active = (t_in, t_out, eyebrow, headline)
            break
    if not active:
        return None

    t_in, t_out, eyebrow, headline = active
    fade_in = ease_out_cubic((t - t_in) / 0.45)
    fade_out = ease_out_cubic((t_out - t) / 0.45)
    alpha_f = min(fade_in, fade_out)
    if alpha_f <= 0.01:
        return None

    alpha = int(round(255 * alpha_f))
    slide_y = int(round((1.0 - fade_in) * 22))

    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(ov)

    base_y = 975 + slide_y
    draw_tracked_text(
        draw,
        W // 2,
        base_y,
        eyebrow,
        fonts["eyebrow"],
        (*GOLD_LIGHT, alpha),
        tracking=5,
    )

    # Use slightly smaller serif font for longer 3-item service line so it stays on one line
    hl_font = fonts["headline_sm"] if len(headline) > 32 else fonts["headline"]
    lines = wrap_text_lines(draw, headline, hl_font, W - 96)
    y_cursor = base_y + 40
    for line in lines:
        bbox = draw.textbbox((0, 0), line, font=hl_font)
        lw = bbox[2] - bbox[0]
        lh = bbox[3] - bbox[1]
        draw.text(
            ((W - lw) // 2 + 1, y_cursor + 2),
            line,
            font=hl_font,
            fill=(18, 2, 8, int(alpha * 0.7)),
        )
        draw.text(
            ((W - lw) // 2, y_cursor),
            line,
            font=hl_font,
            fill=(*IVORY, alpha),
        )
        y_cursor += lh + 14

    draw_stitch_rule(draw, W // 2, y_cursor + 14, 150, int(alpha * 0.85))
    return ov


def create_outro_background() -> Image.Image:
    """Deep maroon radial gradient background."""
    yy, xx = np.mgrid[0:H, 0:W]
    nx = (xx - W * 0.5) / (W * 0.65)
    ny = (yy - H * 0.44) / (H * 0.52)
    dist = np.clip(np.sqrt(nx * nx + ny * ny), 0.0, 1.0)
    # Center: MAROON (#5B0825), Edge: MAROON_DEEP (#2B0412)
    r = MAROON[0] * (1.0 - dist) + MAROON_DEEP[0] * dist
    g = MAROON[1] * (1.0 - dist) + MAROON_DEEP[1] * dist
    b = MAROON[2] * (1.0 - dist) + MAROON_DEEP[2] * dist
    rgb = np.stack([r, g, b], axis=-1).astype(np.uint8)
    return Image.fromarray(rgb, mode="RGB").convert("RGBA")


def render_outro_frame(
    t_since_outro_start: float,
    outro_bg: Image.Image,
    border_ov: Image.Image,
    logo_rgb: Image.Image,
    fonts: dict,
) -> Image.Image:
    """Render branded Everaan logo outro card with gentle entrance animation."""
    frame = outro_bg.copy()
    frame = Image.alpha_composite(frame, border_ov)

    # Entrance progress over 0.9s
    p_card = ease_out_cubic(t_since_outro_start / 0.85)
    p_text = ease_out_cubic((t_since_outro_start - 0.20) / 0.75)

    scale = 0.94 + 0.06 * p_card
    card_alpha = int(round(255 * p_card))
    text_alpha = int(round(255 * p_text))

    # Emblem card
    base_logo_w = 450
    logo_w = int(round(base_logo_w * scale))
    logo_h = int(round(logo_rgb.height * (logo_w / logo_rgb.width)))
    logo_scaled = logo_rgb.resize((logo_w, logo_h), Image.Resampling.LANCZOS)

    pad_x = int(round(46 * scale))
    pad_y = int(round(38 * scale))
    card_w = logo_w + pad_x * 2
    card_h = logo_h + pad_y * 2
    cx, cy = W // 2, 495
    x0, y0 = cx - card_w // 2, cy - card_h // 2

    card_layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    # Soft glow/shadow behind card
    shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    s_draw = ImageDraw.Draw(shadow)
    s_draw.rounded_rectangle(
        [x0 - 4, y0 + 8, x0 + card_w + 4, y0 + card_h + 14],
        radius=28,
        fill=(14, 1, 6, int(150 * p_card)),
    )
    shadow = shadow.filter(ImageFilter.GaussianBlur(18))
    card_layer = Image.alpha_composite(card_layer, shadow)

    c_draw = ImageDraw.Draw(card_layer)
    c_draw.rounded_rectangle(
        [x0, y0, x0 + card_w, y0 + card_h],
        radius=26,
        fill=(*IVORY, card_alpha),
        outline=(*GOLD_LIGHT, card_alpha),
        width=2,
    )
    logo_rgba = logo_scaled.convert("RGBA")
    logo_rgba.putalpha(card_alpha)
    card_layer.paste(logo_rgba, (x0 + pad_x, y0 + pad_y), logo_rgba)
    frame = Image.alpha_composite(frame, card_layer)

    # Divider, tagline & contact strip
    text_layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    t_draw = ImageDraw.Draw(text_layer)

    rule_y = cy + card_h // 2 + 54
    draw_stitch_rule(t_draw, W // 2, rule_y, 175, text_alpha)

    tag = "Handcrafted Embroidery & Bridal Stitching"
    bbox = t_draw.textbbox((0, 0), tag, font=fonts["outro_sub"])
    tw = bbox[2] - bbox[0]
    t_draw.text(
        ((W - tw) // 2, rule_y + 34),
        tag,
        font=fonts["outro_sub"],
        fill=(*IVORY, text_alpha),
    )

    contact = "+91 9498400967   •   Marthandam   •   www.everaan.in"
    cbbox = t_draw.textbbox((0, 0), contact, font=fonts["contact"])
    cw = cbbox[2] - cbbox[0]
    t_draw.text(
        ((W - cw) // 2, rule_y + 106),
        contact,
        font=fonts["contact"],
        fill=(*GOLD_LIGHT, text_alpha),
    )

    return Image.alpha_composite(frame, text_layer)


def synthesize_music(wav_path: str, duration: float):
    """Synthesize a warm, gentle D-major ambient pad + harp arpeggio."""
    sr = 44100
    n = int(round(duration * sr))
    t = np.linspace(0.0, duration, n, endpoint=False)

    # Warm pad chords in D major: Dmaj7 -> Bm7 -> Gmaj7 -> A6 (3.55s each)
    chords = [
        (146.83, 220.00, 277.18, 369.99),  # D3, A3, C#4, F#4
        (123.47, 185.00, 220.00, 293.66),  # B2, F#3, A3, D4
        (98.00, 196.00, 246.94, 369.99),   # G2, G3, B3, F#4
        (110.00, 220.00, 277.18, 329.63),  # A2, A3, C#4, E4
    ]
    pad_l = np.zeros(n, dtype=np.float64)
    pad_r = np.zeros(n, dtype=np.float64)
    arp_l = np.zeros(n, dtype=np.float64)
    arp_r = np.zeros(n, dtype=np.float64)

    chord_len = duration / len(chords)
    for idx, freqs in enumerate(chords):
        c_start = idx * chord_len
        c_end = (idx + 1) * chord_len
        mask = (t >= c_start) & (t < c_end)
        lt = t[mask] - c_start
        # Smooth chord envelope
        env = np.sin(np.pi * np.clip(lt / chord_len, 0.0, 1.0)) ** 0.55

        for j, f in enumerate(freqs):
            detune = 1.0 + (j - 1.5) * 0.0018
            wave_l = np.sin(2.0 * np.pi * f * detune * lt) + 0.25 * np.sin(4.0 * np.pi * f * lt)
            wave_r = np.sin(2.0 * np.pi * f / detune * lt) + 0.25 * np.sin(4.0 * np.pi * f * lt)
            pad_l[mask] += 0.14 * env * wave_l
            pad_r[mask] += 0.14 * env * wave_r

        # Soft harp-like arpeggio notes inside each chord
        step = chord_len / 6.0
        arp_notes = [freqs[1] * 2, freqs[2] * 2, freqs[3] * 2, freqs[2] * 2, freqs[3] * 2, freqs[1] * 2]
        for k, nf in enumerate(arp_notes):
            nt0 = c_start + k * step
            nmask = (t >= nt0) & (t < nt0 + 1.4)
            nlt = t[nmask] - nt0
            nenv = (1.0 - np.exp(-nlt / 0.02)) * np.exp(-nlt / 0.55)
            plucked = np.sin(2.0 * np.pi * nf * nlt) + 0.3 * np.sin(4.0 * np.pi * nf * nlt)
            pan = 0.35 if (k % 2 == 0) else 0.65
            arp_l[nmask] += 0.12 * (1.0 - pan) * nenv * plucked
            arp_r[nmask] += 0.12 * pan * nenv * plucked

    mix_l = pad_l + arp_l
    mix_r = pad_r + arp_r

    # Master fade-in (0.8s) and fade-out (1.2s)
    fade_in = np.clip(t / 0.8, 0.0, 1.0)
    fade_out = np.clip((duration - t) / 1.2, 0.0, 1.0)
    master_env = fade_in * fade_out
    mix_l *= master_env
    mix_r *= master_env

    # Normalize to comfortable -16 dB peak (~0.16)
    peak = max(np.max(np.abs(mix_l)), np.max(np.abs(mix_r)), 1e-6)
    gain = 0.22 / peak
    stereo = np.stack([mix_l * gain, mix_r * gain], axis=-1)
    pcm = np.clip(stereo * 32767.0, -32768, 32767).astype(np.int16)

    with wave.open(wav_path, "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    print("Loading logo and source video...")
    logo_rgb = load_cropped_logo()
    src_frames, src_fps = load_source_frames()
    vignette = build_vignette_mask()

    fonts = {
        "eyebrow": ImageFont.truetype(FONT_SANS_BOLD, 20),
        "headline": ImageFont.truetype(FONT_SERIF_ITALIC, 44),
        "headline_sm": ImageFont.truetype(FONT_SERIF_ITALIC, 34),
        "outro_sub": ImageFont.truetype(FONT_SERIF_ITALIC, 30),
        "contact": ImageFont.truetype(FONT_SANS_BOLD, 21),
    }

    border_ov = create_border_overlay()
    bottom_scrim = create_bottom_scrim()
    top_badge = create_top_badge(logo_rgb)
    outro_bg = create_outro_background()

    print("Synthesizing ambient soundtrack...")
    synthesize_music(TEMP_WAV, TOTAL_DURATION)

    ffmpeg_exe = imageio_ffmpeg.get_ffmpeg_exe()
    cmd = [
        ffmpeg_exe,
        "-y",
        "-f", "rawvideo",
        "-vcodec", "rawvideo",
        "-s", f"{W}x{H}",
        "-pix_fmt", "rgb24",
        "-r", str(FPS),
        "-i", "-",
        "-i", TEMP_WAV,
        "-c:v", "libx264",
        "-pix_fmt", "yuv420p",
        "-crf", "18",
        "-preset", "medium",
        "-c:a", "aac",
        "-b:a", "128k",
        "-movflags", "+faststart",
        "-shortest",
        OUT_VIDEO,
    ]

    print(f"Rendering {TOTAL_FRAMES} frames to {OUT_VIDEO}...")
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stderr=subprocess.PIPE)

    try:
        for idx in range(TOTAL_FRAMES):
            t = idx / FPS

            if t < CROSSFADE_END:
                src_time = SRC_START_SEC + t
                src_idx = min(int(round(src_time * src_fps)), len(src_frames) - 1)
                enhanced = enhance_footage_frame(src_frames[src_idx], vignette)
                base_rgba = Image.fromarray(enhanced, mode="RGB").convert("RGBA")
                base_rgba = Image.alpha_composite(base_rgba, bottom_scrim)
                base_rgba = Image.alpha_composite(base_rgba, border_ov)

                # Top badge animation: slide/fade in 0.0-0.5s, fade out 11.2-11.6s
                badge_in = ease_out_cubic(t / 0.5)
                badge_out = ease_out_cubic((11.6 - t) / 0.4) if t > 11.2 else 1.0
                badge_alpha = min(badge_in, badge_out)
                if badge_alpha > 0.01:
                    badge = top_badge.copy()
                    if badge_alpha < 1.0:
                        r, g, b, a = badge.split()
                        a = a.point(lambda v: int(v * badge_alpha))
                        badge = Image.merge("RGBA", (r, g, b, a))
                    bx = (W - badge.width) // 2
                    by = int(round(24 - (1.0 - badge_in) * 24))
                    base_rgba.paste(badge, (bx, by), badge)

                cap_ov = render_caption_overlay(t, fonts)
                if cap_ov is not None:
                    base_rgba = Image.alpha_composite(base_rgba, cap_ov)

                if t >= FOOTAGE_END:
                    mix = ease_in_out_sine((t - FOOTAGE_END) / (CROSSFADE_END - FOOTAGE_END))
                    outro_rgba = render_outro_frame(t - FOOTAGE_END, outro_bg, border_ov, logo_rgb, fonts)
                    final_rgba = Image.blend(base_rgba, outro_rgba, mix)
                else:
                    final_rgba = base_rgba
            else:
                final_rgba = render_outro_frame(t - FOOTAGE_END, outro_bg, border_ov, logo_rgb, fonts)

            frame_rgb = final_rgba.convert("RGB")
            if idx in PREVIEW_TARGETS:
                preview_path = os.path.join(OUT_DIR, PREVIEW_TARGETS[idx])
                frame_rgb.save(preview_path)
                print(f"Saved preview: {preview_path}")

            proc.stdin.write(frame_rgb.tobytes())

        proc.stdin.close()
        stderr_out = proc.stderr.read().decode("utf-8", errors="replace")
        ret = proc.wait()
        if ret != 0:
            raise RuntimeError(f"ffmpeg failed with code {ret}:\n{stderr_out}")
    finally:
        if os.path.exists(TEMP_WAV):
            os.remove(TEMP_WAV)

    size_mb = os.path.getsize(OUT_VIDEO) / (1024 * 1024)
    print(f"Done! Created {OUT_VIDEO} ({size_mb:.2f} MB)")


if __name__ == "__main__":
    main()
