"""Assembles docs/media/demo.gif from the frames scripts/record-demo.mjs wrote.

Usage: python scripts/demo_gif.py <frames-dir> <out.gif> [#rrggbb ...]
Colours named after the output always get a palette slot (a scene's red and green text, for example).
One shared palette for every frame (no flicker), no dithering (flat UI colours stay flat), loops forever.
Fails if the GIF is 5 MB or more, the most GitHub shows inline comfortably.
"""
import json
import sys
from pathlib import Path

from PIL import Image

MAX_BYTES = 5 * 1024 * 1024


def main(frames_dir: str, out: str, keep: list[str]) -> int:
    d = Path(frames_dir)
    durations = json.loads((d / "durations.json").read_text(encoding="utf-8"))
    paths = sorted(d.glob("*.png"))
    if len(paths) != len(durations):
        print(f"frames ({len(paths)}) and durations ({len(durations)}) differ", file=sys.stderr)
        return 1
    frames = [Image.open(p).convert("RGB") for p in paths]

    # The palette comes from a strip of every frame, so all frames share it.
    w, h = frames[0].size
    strip = Image.new("RGB", (w // 4, (h // 4) * len(frames)))
    for i, f in enumerate(frames):
        strip.paste(f.resize((w // 4, h // 4)), (0, i * (h // 4)))
    palette = strip.quantize(colors=128 - len(keep), method=Image.Quantize.MEDIANCUT)
    if keep:
        # Small areas (red and green terminal text) lose to the median cut; these colours always get a slot.
        rgb = palette.getpalette()[: (128 - len(keep)) * 3]
        for hex_colour in keep:
            rgb += [int(hex_colour[i : i + 2], 16) for i in (1, 3, 5)]
        palette = Image.new("P", (1, 1))
        palette.putpalette(rgb)
    quantized = [f.quantize(palette=palette, dither=Image.Dither.NONE) for f in frames]

    out_path = Path(out)
    quantized[0].save(out_path, save_all=True, append_images=quantized[1:], duration=durations, loop=0, optimize=True, disposal=1)
    size = out_path.stat().st_size
    print(f"wrote {out_path} ({len(frames)} frames, {sum(durations) / 1000:.1f} s, {size / 1024 / 1024:.2f} MB)")
    if size >= MAX_BYTES:
        print("the GIF is 5 MB or more; shorten the scene or shrink it", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1], sys.argv[2], sys.argv[3:]))
