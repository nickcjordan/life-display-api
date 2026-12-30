"""Draws the neighborhood foreground of the weather scene and writes it as a layer the Lambda can use.

    python tools/scene-art/neighborhood.py

Needs numpy and opencv-python. Writes lambda/src/scene/data/neighborhood.ts. Run it again only to change
the drawing; the output is committed.

A layer is a grid of 800 x 150 labels, one byte each, row by row from the top, saying what covers the sky
at that pixel. See lambda/src/scene/foreground.ts for what the scene does with each label.
"""
import base64, os, zlib
import cv2, numpy as np

W, H = 800, 150
SKY, FAR, MID, NEAR, BLACK, WHITE = range(6)
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "lambda", "src", "scene", "data", "neighborhood.ts")


def fbm(seed, scale, octaves, width=W):
    """One row of smooth fractal noise, roughly in [-1, 1]."""
    rng = np.random.default_rng(seed)
    out, amp, total = np.zeros((1, width)), 1.0, 0.0
    for o in range(octaves):
        cells = max(2, int(np.ceil(width / scale * 2 ** o)) + 3)
        grid = rng.standard_normal((cells, cells)).astype("float32")
        size = int(cells * scale / 2 ** o)
        out += amp * cv2.resize(grid, (size, size), interpolation=cv2.INTER_CUBIC)[:1, :width]
        total += amp; amp *= 0.5
    return (out / total)[0]


def oak(m, x, base, w, h, rng):
    """A live oak: short trunk, forked limbs, a canopy wider than it is tall."""
    th = max(2, w // 13)
    fork = base - int(h * 0.36)
    cv2.fillPoly(m, [np.array([(x - th, base), (x + th, base), (x + th // 2 + 1, fork), (x - th // 2 - 1, fork)], np.int32)], 255)
    for side in (-1, 1):
        cv2.line(m, (x, fork + 2), (x + side * w // 4, base - int(h * 0.58)), 255, max(1, w // 20))
    for n, spread, lift, rx, ry in ((7, 0.80, 0.52, 0.17, 0.19), (5, 0.52, 0.70, 0.19, 0.21), (3, 0.24, 0.82, 0.17, 0.16)):
        for i in range(n):                                       # three tiers of leaves make a rounded dome
            t = i / (n - 1) - 0.5
            ex = x + int(t * w * spread + rng.uniform(-2, 2))
            ey = base - int(h * lift) + int(rng.uniform(-h * 0.04, h * 0.04))
            cv2.ellipse(m, (ex, ey), (max(3, int(w * rx)), max(3, int(h * ry))), 0, 0, 360, 255, -1)


def myrtle(m, x, base, h):
    """A crepe myrtle: several thin stems fanning into a small rounded top."""
    for dx in (-5, -2, 2, 5):
        cv2.line(m, (x + dx // 3, base), (x + dx, base - int(h * 0.6)), 255, 1)
    cv2.ellipse(m, (x, base - int(h * 0.74)), (int(h * 0.36), int(h * 0.28)), 0, 0, 360, 255, -1)


def neighborhood(seed=6):
    labels = np.zeros((H, W), np.uint8)
    yy = np.arange(H)[:, None]
    blank = lambda: np.zeros((H, W), np.uint8)
    rng = np.random.default_rng(seed)
    ground = 141
    canopy = 126 - 9 * np.abs(fbm(seed + 1, 34, 3)) - 3 * fbm(seed + 2, 160, 2)
    labels[np.broadcast_to(yy >= canopy[None, :], labels.shape)] = MID                 # trees a street or two back
    m = blank()                                                                        # the water tower
    cv2.ellipse(m, (486, 80), (22, 13), 0, 0, 360, 255, -1)
    cv2.fillPoly(m, [np.array([(480, 90), (492, 90), (494, 118), (498, 140), (474, 140), (478, 118)], np.int32)], 255)
    labels[m > 127] = NEAR
    m, windows = blank(), blank()
    x = -30
    while x < W + 20:
        w = int(rng.uniform(84, 124)); body = int(rng.uniform(19, 25)); roof = int(rng.uniform(15, 21))
        top = ground - body
        cv2.rectangle(m, (x, top), (x + w, ground), 255, -1)
        cv2.fillPoly(m, [np.array([(x - 6, top), (x + int(w * 0.24), top - roof), (x + int(w * 0.76), top - roof), (x + w + 6, top)], np.int32)], 255)
        if rng.uniform() < 0.7:                                                        # a front gable
            gx = x + int(w * rng.uniform(0.08, 0.5)); gw = int(w * 0.36)
            cv2.fillPoly(m, [np.array([(gx - 4, top), (gx + gw // 2, top - int(roof * 0.95)), (gx + gw + 4, top)], np.int32)], 255)
        cx = x + int(w * rng.uniform(0.3, 0.7))
        cv2.rectangle(m, (cx, top - roof - 6), (cx + 6, top - roof + 4), 255, -1)       # chimney
        for wx in range(x + 10, x + w - 12, 19):
            if rng.uniform() < 0.62:
                cv2.rectangle(windows, (wx, top + 6), (wx + 7, top + 13), 255, -1)
        x += w + 12
        gap = int(rng.uniform(26, 58))
        if rng.uniform() < 0.72: oak(m, x + gap // 2, ground + 1, int(rng.uniform(44, 62)), int(rng.uniform(40, 50)), rng)
        else: myrtle(m, x + gap // 2, ground + 1, int(rng.uniform(22, 30)))
        x += gap
    cv2.rectangle(m, (0, ground), (W, H), 255, -1)
    labels[m > 127] = BLACK
    labels[windows > 127] = WHITE
    return labels


if __name__ == "__main__":
    packed = base64.b64encode(zlib.compress(neighborhood().tobytes(), 9)).decode()
    with open(OUT, "w", newline="\n") as f:
        f.write("// Written by tools/scene-art/neighborhood.py. Do not edit by hand.\n")
        f.write("// An 800 x 150 foreground layer, one label per pixel, deflated and base64 encoded.\n")
        f.write("export const NEIGHBORHOOD_LAYER =\n  '" + packed + "';\n")
    print(f"wrote {os.path.normpath(OUT)}, {len(packed)} characters")
