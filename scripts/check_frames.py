"""Find single broken frames in a rendered video: a frame that differs a lot
from both neighbours while the neighbours match each other (a flash).

Usage: python3 scripts/check_frames.py video.mp4  (needs ffmpeg and Pillow)
Exits 1 and lists the times when it finds any.
"""
import glob, os, subprocess, sys, tempfile
from PIL import Image, ImageChops, ImageStat

video = sys.argv[1]
tmp = tempfile.mkdtemp()
subprocess.run(["ffmpeg", "-loglevel", "error", "-i", video, "-vf", "scale=160:-1", f"{tmp}/f%06d.png"], check=True)
files = sorted(glob.glob(f"{tmp}/*.png"))
diff = lambda a, b: ImageStat.Stat(ImageChops.difference(a, b)).mean[0]
prev2 = prev = None
blips = []
for k, f in enumerate(files):
    cur = Image.open(f).convert("L")
    if prev2 is not None:
        a, b, c = diff(prev2, prev), diff(prev, cur), diff(prev2, cur)
        if a > 15 and b > 15 and c < a / 3:
            blips.append(k - 1)
    prev2, prev = prev, cur
    if k > 1:
        os.remove(files[k - 2])
print(f"{len(files)} frames checked, {len(blips)} flash frame(s)")
for k in blips:
    print(f"  frame {k} at {k / 30:.2f}s")
sys.exit(1 if blips else 0)
