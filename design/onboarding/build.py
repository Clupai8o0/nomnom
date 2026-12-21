"""Build the onboarding preview from the risograph clips.

The stills (riso/*.png) were made with `media-gen image` against
riso/reference.png, and each clip (riso/*.mp4) with `media-gen video --ref` on
its still. This crops every clip to a 4:5 card around what moves, shrinks it,
and inlines clip and poster into one self-contained page, so the preview opens
anywhere, phone included.

    python3 design/onboarding/build.py   # writes design/onboarding.html
"""

import base64
import json
import pathlib
import subprocess
import tempfile

import numpy as np
from PIL import Image

HERE = pathlib.Path(__file__).parent
RISO = HERE / "riso"
NAMES = ["bowl", "snap", "ask", "weigh", "stack"]
W, H = 480, 600  # 4:5 card


def content_box(clip, tmp):
    """Union of ink across sampled frames, so steam and drops stay in frame."""
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", str(clip),
                    "-vf", "select='not(mod(n\\,8))'", "-vsync", "vfr", f"{tmp}/f%03d.png"], check=True)
    ys, height, width = [], 0, 0
    for frame in sorted(pathlib.Path(tmp).glob("f*.png")):
        px = np.asarray(Image.open(frame).convert("RGB"), dtype=np.int32)
        height, width = px.shape[:2]
        paper = px[8:40, 8:40].reshape(-1, 3).mean(0)
        ink = np.abs(px - paper).sum(-1) > 60
        rows = np.nonzero(ink.mean(1) > 0.004)[0]
        if len(rows):
            ys += [rows.min(), rows.max()]
        frame.unlink()
    return min(ys), max(ys), width, height


def crop(clip):
    with tempfile.TemporaryDirectory() as tmp:
        top, bottom, width, height = content_box(clip, tmp)
    ch = round(width * H / W)
    mid = (top + bottom) / 2
    y = int(min(max(mid - ch / 2, 0), height - ch))
    return f"crop={width}:{ch}:0:{y},scale={W}:{H}:flags=lanczos"


def data_uri(path, mime):
    return f"data:{mime};base64," + base64.b64encode(path.read_bytes()).decode()


def main():
    media = {}
    with tempfile.TemporaryDirectory() as tmp:
        for name in NAMES:
            clip = RISO / f"{name}.mp4"
            vf = crop(clip)
            mp4 = pathlib.Path(tmp) / f"{name}.mp4"
            subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", str(clip), "-vf", vf, "-an",
                            "-c:v", "libx264", "-crf", "23", "-preset", "slow", "-pix_fmt", "yuv420p",
                            "-movflags", "+faststart", str(mp4)], check=True)
            poster = pathlib.Path(tmp) / f"{name}.jpg"
            subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", str(clip), "-vf", vf,
                            "-frames:v", "1", "-q:v", "4", str(poster)], check=True)
            media[name] = {"video": data_uri(mp4, "video/mp4"), "poster": data_uri(poster, "image/jpeg")}
            print(name, f"{mp4.stat().st_size // 1024} KB", vf)
    page = (HERE / "src.html").read_text().replace("/*MEDIA*/", json.dumps(media))
    out = HERE.parent / "onboarding.html"
    out.write_text(page)
    print(f"wrote {out.relative_to(HERE.parent.parent)} ({out.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
