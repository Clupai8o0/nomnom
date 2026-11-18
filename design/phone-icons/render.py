import subprocess, sys
from PIL import Image
LEAF, PITH, LEMON = "#3B7529", "#FAFBF3", "#F2C63D"
FRAME = ('<g fill="none" stroke="{c}" stroke-width="34" stroke-linecap="round" stroke-linejoin="round">'
  '<path d="M112 192 V152 Q112 112 152 112 H192"/><path d="M320 112 H360 Q400 112 400 152 V192"/>'
  '<path d="M400 320 V360 Q400 400 360 400 H320"/><path d="M192 400 H152 Q112 400 112 360 V320"/></g>')
def mark(frame=PITH, lemon=LEMON, bite=LEAF):
    return FRAME.format(c=frame) + f'<circle cx="256" cy="256" r="100" fill="{lemon}"/><circle cx="334" cy="178" r="42" fill="{bite}"/>'
MONO = ('<mask id="b"><rect width="512" height="512" fill="#fff"/><circle cx="334" cy="178" r="42" fill="#000"/></mask>'
  + FRAME.format(c="#fff") + '<circle cx="256" cy="256" r="100" fill="#fff" mask="url(#b)"/>')
def scaled(inner, s):  # Android adaptive layers: keep everything inside the 66% safe circle
    return f'<g transform="translate(256 256) scale({s}) translate(-256 -256)">{inner}</g>'
V = {
  "full":  f'<rect width="512" height="512" fill="{LEAF}"/>' + mark(),
  "tile":  f'<rect width="512" height="512" rx="115" fill="{LEAF}"/>' + mark(),
  "fg":    scaled(mark(), 0.70),
  "bg":    f'<rect width="512" height="512" fill="{LEAF}"/>',
  "mono":  scaled(MONO, 0.70),
}
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
for name, inner in V.items():
    open(f"{name}.html", "w").write(f'<html><body style="margin:0;background:transparent"><svg width="1024" height="1024" viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg">{inner}</svg></body></html>')
    subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--default-background-color=00000000",
        "--window-size=1024,1024", "--user-data-dir=/tmp/nomnom-logo-chrome", f"--screenshot={name}-1024.png", f"file:///tmp/nn-icons/{name}.html"],
        check=True, capture_output=True)
def out(src, size, dst, rgb=False):
    im = Image.open(f"{src}-1024.png").convert("RGBA")
    if size != 1024: im = im.resize((size, size), Image.LANCZOS)
    if rgb: im = im.convert("RGB")
    im.save(dst)
import os; os.makedirs("out/expo", exist_ok=True); os.makedirs("out/ios", exist_ok=True)
out("full", 1024, "out/expo/icon.png"); out("full", 48, "out/expo/favicon.png")
out("tile", 1024, "out/expo/splash-icon.png")
out("bg", 512, "out/expo/android-icon-background.png"); out("fg", 512, "out/expo/android-icon-foreground.png")
out("mono", 432, "out/expo/android-icon-monochrome.png")
out("full", 1024, "out/ios/icon.png", rgb=True)
for s, n in ((120, "launch-icon.png"), (240, "launch-icon@2x.png"), (360, "launch-icon@3x.png")): out("tile", s, f"out/ios/{n}")
print("ok")
