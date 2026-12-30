"""Draws the house, its trees and its lawn for the weather scene.

usage: python home.py     writes lambda/src/scene/data/home.ts

Needs numpy and opencv-python. The labels are those in lambda/src/scene/foreground.ts.
"""
import base64, os, zlib
import cv2, numpy as np

W, H = 800, 150
SKY, FAR, MID, NEAR, BLACK, WHITE, WINDOW, LATE_WINDOW, LEAF_ON_BLACK, LEAF_ON_WALL, EAVES, CROWN = range(12)
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../lambda/src/scene/data/home.ts")
G = 138                                                     # where the lawn starts
yy, xx = np.mgrid[0:H, 0:W]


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


def leafy(cx, cy, rx, ry, rng, leaf=5, holes=0.0):
    """A crown: an egg shape with a ragged edge of small leaf clumps, narrower at the top."""
    m = np.zeros((H, W), np.uint8)
    t = np.clip((yy - (cy - ry)) / (2 * ry), 0, 1)
    wide = rx * np.sqrt(np.clip(1 - (2 * t - 1) ** 2, 0, 1)) * (0.80 + 0.28 * t)
    m[(np.abs(xx - cx) < wide * 0.93) & (t > 0) & (t < 1)] = 255
    for a in np.linspace(0, 2 * np.pi, int((rx + ry) * 1.1)):
        ty = np.clip((1 + np.sin(a)) / 2, 0.02, 0.98)
        w = rx * np.sqrt(1 - (2 * ty - 1) ** 2) * (0.80 + 0.28 * ty)
        x = cx + np.sign(np.cos(a)) * w * rng.uniform(0.88, 1.07); y = cy - ry + 2 * ry * ty + rng.uniform(-2, 2)
        cv2.ellipse(m, (int(x), int(y)), (int(rng.uniform(2, leaf)), int(rng.uniform(2, leaf * 0.8))), 0, 0, 360, 255, -1)
    for _ in range(int(holes * rx)):                         # sky showing through near the edge
        a, q = rng.uniform(0, 2 * np.pi), rng.uniform(0.6, 0.9)
        cv2.ellipse(m, (int(cx + rx * q * np.cos(a)), int(cy + ry * q * np.sin(a))), (int(rng.uniform(1, 4)), int(rng.uniform(1, 3))), 0, 0, 360, 0, -1)
    return m > 0


def poly(lab, pts, ink): cv2.fillPoly(lab, [np.array(pts, np.int32)], int(ink))
def hip(lab, x0, x1, eave, r0, r1, ridge, ink): poly(lab, [(x0, eave), (r0, ridge), (r1, ridge), (x1, eave)], ink)


def shrub(lab, x, half, height, rng):
    """A round bush on the lawn, flecked with leaves that change with the seasons."""
    bush = leafy(x, G - height // 2 + 2, half, height // 2 + 2, rng, 4)
    grain = rng.uniform(size=(H // 2 + 1, W // 2 + 1)).repeat(2, 0).repeat(2, 1)[:H, :W]
    lab[bush] = BLACK
    lab[bush & (grain < 0.3) & (yy < G - 2)] = LEAF_ON_BLACK


def small_tree(lab, x, rng):
    """The little trees either side of the door: pale, airy crowns in front of the dark roof, on open stems."""
    for dx in (-8, -3, 4, 9): cv2.line(lab, (x, G - 1), (x + dx, G - 18), WHITE, 1)
    crown = leafy(x, G - 24, 18, 10, rng, 4)
    lab[crown & ((lab == BLACK) | (lab == EAVES))] = LEAF_ON_BLACK
    lab[crown & ((lab == NEAR) | (lab == WINDOW))] = LEAF_ON_WALL
    for dx, up in ((-13, 25), (-7, 32), (1, 34), (8, 31), (14, 24)):                      # twigs, bare in winter
        cv2.line(lab, (x + dx // 3, G - 15), (x + dx, G - up), WHITE, 1)


def branch(lab, x, y, angle, length, width, depth, rng):
    """A bare limb that forks into thinner ones, bending up a little as it goes."""
    bend = angle * 0.9 + rng.uniform(-0.12, 0.12)
    mx, my = x + np.sin(angle) * length / 2, y - np.cos(angle) * length / 2
    ex, ey = mx + np.sin(bend) * length / 2, my - np.cos(bend) * length / 2
    for a, b in (((x, y), (mx, my)), ((mx, my), (ex, ey))):
        cv2.line(lab, tuple(int(round(v)) for v in a), tuple(int(round(v)) for v in b), BLACK, max(1, int(round(width))))
    if depth == 0: return
    spread = rng.uniform(0.32, 0.5)
    forks = [-spread, spread * rng.uniform(0.7, 1.0)] + ([rng.uniform(-0.12, 0.12)] if rng.uniform() < 0.25 else [])
    for turn in forks:
        branch(lab, ex, ey, bend + turn, length * rng.uniform(0.7, 0.86), width * 0.64, depth - 1, rng)


def home(seed=5, bare=False):
    twigs = np.random.default_rng(23)
    rng = np.random.default_rng(seed)
    lab = np.zeros((H, W), np.uint8)
    treeline = 121 - 7 * np.abs(fbm(12, 30, 3)) - 3 * fbm(13, 160, 2)                      # far off, then a rise of open grass
    lab[yy >= treeline[None, :]] = FAR
    rise = 131 - 4 * np.sin(np.linspace(0.3, 3.4, W)) - 1.5 * fbm(14, 220, 2)
    lab[yy >= rise[None, :]] = MID

    # walls, then roofs: a tall hip in the middle and a lower wing either side
    cv2.rectangle(lab, (402, 114), (690, G), NEAR, -1)
    cv2.rectangle(lab, (496, 70), (507, 100), BLACK, -1); cv2.rectangle(lab, (494, 68), (509, 71), BLACK, -1)   # chimney
    hip(lab, 392, 700, 115, 430, 664, 100, BLACK)
    hip(lab, 440, 652, 112, 517, 577, 78, BLACK)
    cv2.line(lab, (441, 113), (651, 113), EAVES, 1)                                    # the gutter, and those of the wings
    cv2.line(lab, (408, 116), (440, 116), EAVES, 1); cv2.line(lab, (652, 116), (690, 116), EAVES, 1)
    cv2.rectangle(lab, (446, 114), (646, 115), BLACK, -1)
    for x0, x1 in ((484, 512), (580, 608), (418, 432), (662, 676)):                      # windows
        cv2.rectangle(lab, (x0, 119), (x1, 129), WINDOW, -1)
        cv2.line(lab, (x0 - 1, 130), (x1 + 1, 130), WHITE, 1)
        cv2.line(lab, ((x0 + x1) // 2, 119), ((x0 + x1) // 2, 129), BLACK, 1)
    # the arched entry: a pale brick arch, a dark porch, a lit sidelight
    for grow, ink in ((3, WHITE), (1, BLACK)):
        cv2.ellipse(lab, (547, 125), (9 + grow, 6 + grow), 0, 180, 360, ink, -1)
        cv2.rectangle(lab, (538 - grow, 125), (556 + grow, G), ink, -1)
    cv2.rectangle(lab, (551, 125), (553, G - 2), LATE_WINDOW, -1)

    for x in list(range(458, 534, 13)) + list(range(566, 650, 13)):                     # clipped shrubs
        cv2.ellipse(lab, (x, G), (8, int(rng.uniform(5, 8))), 0, 180, 360, BLACK, -1)
    small_tree(lab, 512, rng); small_tree(lab, 582, rng)
    for x0, x1 in ((346, 372), (724, 752)):                                    # hedges
        for x in range(x0, x1, 8): cv2.ellipse(lab, (x, G), (8, int(rng.uniform(7, 10))), 0, 180, 360, BLACK, -1)

    shrub(lab, 42, 26, 24, rng); shrub(lab, 72, 17, 15, rng); shrub(lab, 296, 15, 13, rng)

    # the big tree on the left
    poly(lab, [(390, G + 2), (394, 104), (400, 104), (405, G + 2)], BLACK)
    if bare:
        for start, angle, length, width in (((397, 112), -0.62, 20, 5), ((397, 106), 0.02, 19, 6), ((398, 110), 0.66, 20, 5)):
            branch(lab, *start, angle, length, width, 5, twigs)
    else:
        for tip in ((372, 96), (424, 94)): cv2.line(lab, (397, 116), tip, BLACK, 3)
    for cx, cy, rx, ry in ((397, 72, 40, 37), (372, 84, 32, 24), (422, 82, 34, 26), (384, 60, 26, 23), (412, 58, 24, 21)):
        crown = leafy(cx, cy, rx, ry, rng, 6)
        if not bare: lab[crown] = CROWN
    for x, y in ((356, 78), (366, 62), (428, 64), (440, 84), (404, 45), (378, 97), (418, 99)):    # sky between the leaves
        gap = int(rng.uniform(2, 4))
        if not bare: cv2.ellipse(lab, (x, y), (gap, 2), 0, 0, 360, SKY, -1)
    # the many-stemmed tree on the right
    for dx in (-22, -12, -3, 7, 20): 
        cv2.line(lab, (700 + dx // 5, G), (700 + dx, 104), BLACK, 2)
        if bare: branch(lab, 700 + dx, 104, dx / 32, 15, 2.2, 4 if abs(dx) > 10 else 3, twigs)
    for cx, cy, rx, ry in ((702, 80, 25, 34), (686, 90, 22, 22), (718, 88, 23, 24)):
        crown = leafy(cx, cy, rx, ry, rng, 5)
        if not bare: lab[crown] = CROWN
    for x, y in ((690, 72), (716, 74), (680, 92), (726, 96), (703, 52)):
        gap = int(rng.uniform(2, 4))
        if not bare: cv2.ellipse(lab, (x, y), (gap, 2), 0, 0, 360, SKY, -1)

    lab[G:] = BLACK
    for y in range(G, H):                                                               # curving to the left
        t = (y - G) / (H - G); mid = 547 - 9 * t * t
        lab[y, int(mid - 6 - 12 * t):int(mid + 7 + 10 * t)] = WHITE
    # the front walk, widening to the street
    mx = 612                                                                            # the mailbox by the street
    cv2.ellipse(lab, (mx + 5, 137), (5, 5), 0, 180, 360, WHITE, -1); cv2.rectangle(lab, (mx, 137), (mx + 10, 141), WHITE, -1)
    cv2.rectangle(lab, (mx + 4, 141), (mx + 6, H), WHITE, -1)
    return lab


if __name__ == "__main__":
    layers = {name: base64.b64encode(zlib.compress(home(bare=bare).tobytes(), 9)).decode()
              for name, bare in (("HOME_LAYER", False), ("HOME_BARE_LAYER", True))}
    with open(OUT, "w", newline="\n") as f:
        f.write("// Written by tools/scene-art/home.py. Do not edit by hand.\n")
        f.write("// 800 x 150 foreground layers, one label per pixel, deflated and base64 encoded.\n")
        for name, packed in layers.items():
            f.write(f"export const {name} =\n  '{packed}';\n")
    print(f"wrote {os.path.normpath(OUT)}, {sum(map(len, layers.values()))} characters")
