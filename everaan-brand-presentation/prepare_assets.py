import os
import shutil
from PIL import Image

BASE_DIR = r"c:\Users\Benny\Desktop\the property project\everaan-brand-presentation"
ASSETS_DIR = os.path.join(BASE_DIR, "assets")
UPLOADED_LOGO = r"C:/Users/Benny/.gemini/antigravity/brain/eee6795a-0454-4d1f-8d5e-9d6baf1d7891/.user_uploaded/media_1795585394654_95a4567e.png"
CREATIVE_IMAGES_DIR = r"c:\Users\Benny\Desktop\the property project\everaan-creative-concepts\images"

os.makedirs(ASSETS_DIR, exist_ok=True)


def make_transparent_and_variants():
    orig = Image.open(UPLOADED_LOGO).convert("RGBA")
    orig_out = os.path.join(ASSETS_DIR, "everaan-logo-original.png")
    orig.save(orig_out, "PNG")

    w, h = orig.size
    px = orig.load()

    # Smooth alpha matting for pure-white background removal
    # Keep all maroon (#6c0024) and gold (#c88d1e) pixels at 100% opacity,
    # fade near-white anti-aliased edge pixels smoothly to 0, and un-premultiply white.
    trans = Image.new("RGBA", (w, h))
    tpx = trans.load()

    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            # Distance from pure white (255, 255, 255)
            min_ch = min(r, g, b)
            # In this logo on white bg, background is (255,255,255).
            # Anti-aliased pixels are linear blends of foreground color + white.
            # If min_ch >= 252, treat as pure white background -> alpha 0
            if min_ch >= 252:
                tpx[x, y] = (r, g, b, 0)
            elif min_ch >= 215:
                # Smooth transition for very light anti-aliased edge pixels
                # Estimate alpha from how far from 255 the darkest channel is
                est_a = int(min(255, max(0, (255 - min_ch) * (255.0 / 40.0))))
                # Un-blend white slightly to avoid white halo
                if est_a > 0:
                    f = est_a / 255.0
                    nr = int(max(0, min(255, (r - 255 * (1 - f)) / f)))
                    ng = int(max(0, min(255, (g - 255 * (1 - f)) / f)))
                    nb = int(max(0, min(255, (b - 255 * (1 - f)) / f)))
                    tpx[x, y] = (nr, ng, nb, int(est_a * (a / 255.0)))
                else:
                    tpx[x, y] = (r, g, b, 0)
            else:
                tpx[x, y] = (r, g, b, a)

    # Tightly crop to artwork bounding box with 16px uniform padding
    bbox = trans.getbbox()
    if bbox:
        pad = 16
        left = max(0, bbox[0] - pad)
        top = max(0, bbox[1] - pad)
        right = min(w, bbox[2] + pad)
        bottom = min(h, bbox[3] + pad)
        trans = trans.crop((left, top, right, bottom))

    trans_out = os.path.join(ASSETS_DIR, "everaan-logo-transparent.png")
    trans.save(trans_out, "PNG")

    # Monochrome white & champagne-gold variants using exact alpha channel
    tw, th = trans.size
    alpha = trans.split()[3]

    white_img = Image.new("RGBA", (tw, th), (255, 255, 255, 255))
    white_img.putalpha(alpha)
    white_img.save(os.path.join(ASSETS_DIR, "everaan-logo-white.png"), "PNG")

    gold_img = Image.new("RGBA", (tw, th), (229, 193, 117, 255))
    gold_img.putalpha(alpha)
    gold_img.save(os.path.join(ASSETS_DIR, "everaan-logo-gold.png"), "PNG")

    print(f"Saved logo variants in {ASSETS_DIR} (cropped size: {tw}x{th})")


def copy_reference_photos():
    for fname in ["card-stone.jpg", "c1-hero.jpg", "c2-hero.jpg", "c3-hero.jpg"]:
        src = os.path.join(CREATIVE_IMAGES_DIR, fname)
        dst = os.path.join(ASSETS_DIR, fname)
        if os.path.exists(src):
            shutil.copy2(src, dst)
            print(f"Copied {fname}")
        else:
            print(f"WARNING: missing {src}")


if __name__ == "__main__":
    make_transparent_and_variants()
    copy_reference_photos()
