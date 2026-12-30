"""MountTop • R1 original pixel masters, in native pixels. Offline tooling only."""

import math
from functools import lru_cache
from random import Random

from PIL import Image, ImageColor, ImageDraw

navy = "18324A"
dark = "102439"
ink = "21394F"
tea = "087C7C"
mint = "74DFCB"
orange = "FF994A"
paper = "FFFCF1"
muted = "526C7F"
sep = "CFDCD9"
pale = "E0F2EB"
wood = "865039"


def new(w=640, h=400, col=paper):
    global im, d, R
    R = Random(405)
    im = Image.new("RGBA", (w, h), col if isinstance(col, tuple) else c(col))
    d = ImageDraw.Draw(im, "RGBA")


@lru_cache(None)
def c(v):
    return "#" + v if type(v) == str and v[0] != "#" else v


def r(x, y, w, h, f):
    if w > 0 and h > 0:
        d.rectangle((x, y, x + w - 1, y + h - 1), fill=c(f))


def l(f, *pts, w=1):
    d.line(pts, fill=c(f), width=w)


def p(f, *pts, o=None):
    d.polygon(pts, fill=c(f), outline=c(o) if o else None)


def dot(x, y, f):
    d.point((x, y), fill=c(f))


def box(x, y, w, h, f, b=ink, a=1):
    def cut(x, y, w, h, a, f):
        u = x + w - 1
        v = y + h - 1
        p(f, x + a, y, u - a, y, u, y + a, u, v - a, u - a, v, x + a, v, x, v - a, x, y + a)

    if b:
        cut(x, y, w, h, a, b)
        x += 1
        y += 1
        w -= 2
        h -= 2
        a = max(0, a - 1)
    cut(x, y, w, h, a, f)


def oval(x, y, w, h, f):
    d.ellipse((x - w, y - h, x + w, y + h), fill=c(f))


def sh(x, y, w, h, alpha=55):
    layer = Image.new("RGBA", (2 * w + 1, 2 * h + 1))
    ImageDraw.Draw(layer).ellipse((0, 0, 2 * w, 2 * h), (53, 38, 62, alpha))
    im.alpha_composite(layer, (x - w, y - h))


def tint(pts, f, alpha):
    lay = Image.new("RGBA", im.size)
    ImageDraw.Draw(lay).polygon(pts, fill=(*ImageColor.getrgb(c(f)), alpha))
    im.alpha_composite(lay)


def tile(x, y, data, pal, flip=False):
    for j, row in enumerate(data.strip("\n").split("\n")):
        for i, h in enumerate(row[::-1] if flip else row):
            if h in pal:
                dot(x + i, y + j, pal[h])


def paste(src, x, y, s=1):
    im.alpha_composite(src.resize((src.width * s, src.height * s), 0), (x, y))


def mark(x, y, s=1, light=False):
    data = """..............oo..
.............oooo.
......aa.....oooo.
.....aaaa.....oo..
....aaaaaa..bb....
...aa..aaaabbbb...
..aa....aabb.bbb..
.aa......bb...bbb.
aa......bb.....bbb"""
    for j, row in enumerate(data.split("\n")):
        for i, q in enumerate(row):
            if q != ".":
                r(
                    x + i * s,
                    y + j * s,
                    s,
                    s,
                    {"a": paper if light else navy, "b": mint if light else tea, "o": orange}[q],
                )


skins = [
    ("FFE3B6", "F5B78A", "D88167"),
    ("FFD4A3", "EFA479", "C1735C"),
    ("BF7553", "9D533E", "7A4137"),
    ("F6B88A", "DA8962", "A85644"),
    ("FFEBD1", "FBC5A2", "D6856B"),
    ("DB9767", "B96C46", "884434"),
    ("9D5E47", "754032", "542D30"),
    ("804B3D", "60332E", "45242B"),
]
hairs = [
    ("212338", "343952", "596077", "808B9B"),
    ("1D2742", "293954", "3C5572", "607997"),
    ("662D31", "A84430", "DE6633", "FA9C50"),
    ("3A2634", "57303B", "794336", "A45E43"),
    ("2E2542", "443854", "615174", "89779D"),
    ("6E4034", "B66C39", "E69F55", "FFD783"),
    ("2C2936", "42374A", "62536C", "8B7993"),
    ("241C32", "3F273A", "5D3540", "8C4A41"),
    ("352736", "57353D", "814639", "9E5F47"),
]
cloth = [
    ("FFFFFF", "FFF8DF", "A8C0CD"),
    ("75E4C7", "189B96", "136970"),
    ("FFC7A4", "F88263", "BD4948"),
    ("FFE387", "EFAC42", "B96536"),
    ("EED9FF", "AA8ED4", "69548F"),
    ("C7F6D6", "77C9AE", "408888"),
    ("C0E6FF", "68ADDF", "3978AC"),
    ("FFF7D1", "F5D6A5", "B37F5B"),
    ("FFBC83", "E86745", "AB443D"),
]
skin_index = [1, 0, 4, 2, 4, 0, 1, 2, 3]
# The original R1 faces had these details baked into the head. Preserve them on migration.
legacy_details = [1, 0, 0, 0, 0, 0, 1, 3, 2]


def detail_layer(style, shift, back, profile, blink):
    """Independent face accents, using the same anchor as the eyes. No gender input."""
    o = "25263D"
    y = 15 + shift
    if style == 3:
        for x in [18] if profile else [9, 29]:
            box(x, y + (5 if profile else 3), 3, 4, "FFCC64", wood)
            dot(x + 1, y + (6 if profile else 4), paper)
    if back:
        return
    if style in (1, 2):
        if profile:
            r(20, y, 7, 2, o)
        for x in [24] if profile else [12, 22]:
            w = 7 if profile else 8
            r(x + 1, y - 1, w - 2, 1, o)
            r(x + 1, y + 4, w - 2, 1, o)
            r(x, y, 1, 4, o)
            r(x + w - 1, y, 1, 4, o)
            dot(x + 1, y, "FFFFFF")
            dot(x + 2, y, "FFFFFF")
        if not profile:
            r(19, y, 4, 1, o)
        if style == 2:
            if profile:
                l("55363A", 21, y + 4, 24, y + 7, 27, y + 7, 28, y + 6, w=2)
            else:
                l("55363A", 13, y + 3, 15, y + 6, 18, y + 7, 24, y + 7, 27, y + 4)
                r(18, y + 6, 6, 1, "723F39")
    if style == 4:
        for x in [24] if profile else [14, 22]:
            for dx, dy in [(0, 3), (2, 4), (3, 3)]:
                dot(x + dx, y + dy, "8F4843")
    if style == 5 and not blink:
        for x in [27] if profile else [16, 24]:
            r(x - 1, y, 4, 1, o)
            dot(x - 2 if x < 20 else x + 3, y - 1, o)
            dot(x, y + 1, paper)
    if style == 6:
        for x in [26] if profile else [15, 23]:
            r(x, y - 3, 4, 2, "392B36")
            dot(x + 3 if x < 20 else x, y - 1, o)


def character_layers(i, pose, *, outfit, trousers, phase, direction):
    """Separate transparent plates. Composite in depth order, never slice by screen height."""
    layers = {}

    def finish(name):
        layers[name] = im.transpose(Image.Transpose.FLIP_LEFT_RIGHT) if direction == "west" else im
        new(40, 44, (0, 0, 0, 0))

    new(40, 44, (0, 0, 0, 0))
    o = "25263D"
    a, b, h, k = hairs[i]
    # A common skin ramp lets arms, head and foreground hands be dressed independently.
    S, T, U = skins[0]
    A, B, C = cloth[outfit]
    seated = pose in ["sit", "work", "coffee", "tired", "phone", "blocked", "seated"]
    back = direction == "north"
    profile = direction in ("east", "west")
    step = (0, 1, 0, -1)[phase] if pose == "walk" else 0
    cheer = pose == "celebrate" and phase != 0
    waving = pose == "talk" and phase in [1, 2]
    yo = 3 if seated else 0
    if step or cheer:
        yo -= 1
    if pose == "sit":
        yo = [0, 1, 2, 3][phase]
    shift = yo + int(
        (pose in ("think", "tired", "phone", "blocked", "work", "talk", "happy") and phase in [1, 2])
        or (pose in ("idle", "seated") and phase == 1)
    )
    # Pixel silhouettes: heads and individual locks are painted on a 40 x 44 review grid.
    if i in (2, 7):
        ox, oy = (1, 8 + abs(step)) if i == 2 else (6, 0)
        tile(
            ox,
            max(oy + shift, 0),
            """...######....
..#khhhhb#...
.#khhbhhhb#..
#khhbbbhhbb#.
#hhbbbbbhbb#.
#bhbbbabbbb#.
#bbbbbaaba#..
.#bbbaaaa#...
.#bbaaaa#....
.#bbaaa#.....
#hbaaa#......
#baaa#.......
.##a#........
...#.........""",
            {"#": o, "k": k, "h": h, "b": b, "a": a},
        )
        if i == 2:
            l("F6BA45", 12, 9 + shift, 12, 15 + shift, w=2)
    if i == 4:
        box(8, 9 + shift, 24, 19, a, o, 4)
        r(10, 15 + shift, 4, 10, b)
        r(10, 22 + shift, 1, 4, h)
    finish("hairBack")
    # Trouser ID controls the silhouette, seams, cuffs and shoes independently of the top.
    base, lit, seam, shoe = [
        ("384668", "50617B", "2C3551", orange),
        ("384668", "50617B", "2C3551", "32445E"),
        ("384668", "50617B", "2C3551", "F5EBDC"),
        ("516342", "86935A", "344639", "A86838"),
        ("403959", "645875", "29243E", "553949"),
        ("CC8956", "F4C486", "915939", "743D31"),
        ("485974", "7B99AF", "303A59", "F07A51"),
    ][trousers]
    Y = yo
    if not seated or pose == "sit" and phase < 2:
        for side in [-1, 1]:
            stride = step * side
            xx = 17 + side * 4 + side * abs(step)
            yy = 32 - (3 if stride < 0 else 0)
            if profile:
                xx = 17 + side * 2 + stride * 5
                yy = 32 - (
                    2
                    if stride < 0 or (step == 0 and side == (-1 if phase == 0 else 1) and pose == "walk")
                    else 0
                )
            if cheer and phase == 2:
                yy -= 2
            box(xx, yy, 7, 8, base, o, 1)
            r(xx + 1, yy + 1, 3, 4, lit)
            r(xx + 1, yy + 4, 5, 1, seam)
            if trousers == 2:
                r(xx + 1, yy + 4, 5, 1, "91A9C5")
                dot(xx + 1, yy + 3, "B9C7DB")
            elif trousers == 3:
                pocket = xx - 1 if side < 0 else xx + 3
                box(pocket, yy + 1, 5, 5, base, o)
                r(pocket + 1, yy + 2, 3, 1, lit)
                dot(pocket + 2, yy + 3, seam)
            elif trousers == 4:
                r(xx + 3, yy, 1, 6, seam)
                r(xx + 4, yy + 1, 1, 5, lit)
                r(xx, yy + 4, 7, 2, base)
            elif trousers == 5:
                r(xx, yy + 4, 7, 2, lit)
                r(xx, yy + 4, 7, 1, seam)
            elif trousers == 6:
                r(xx + (1 if side < 0 else 5), yy + 1, 1, 4, "B2E5E0")
                r(xx + 1, yy + 4, 5, 2, seam)
            box(
                xx - 1,
                yy + 5,
                9,
                5,
                shoe,
                o,
                1,
            )
            r(xx, yy + 8, 7, 1, "EAF6E8")
            r(xx + 1, yy + 6, 3, 1, "FFFFFF" if trousers == 0 else "8197AC" if trousers <= 2 else lit)
    else:
        box(13, 32, 17, 8, base, o, 2)
        r(15, 34, 11, 2, lit)
        r(17, 37, 9, 1, seam)
        box(23, 37, 8, 6, shoe, o)
        r(24, 41, 6, 1, "EDE9CF")
    finish("pants")
    tile(
        10,
        21 + Y,
        """.....##########.....
...##hhhhhhhhhh##...
..#hhhdddddshhhhD#..
.#hhhhhdssdhhhdDD#..
.#hdhhhhddhhhdDDDD#.
#hhddhhhhhhhddDDDD#.
#hddDdhhhhhdddDddd#.
#dddDdddddddddDDDD#.
#DDD#ddddddddd#DDD#.
.###DdddddddddD###..
...#DdddddddddD#....
...#DDdddddddDD#....
...#DDDDDDDDDDD#....
....###########.....""",
        {"#": o, "h": A, "d": B, "D": C, "s": T},
    )
    if outfit == 1 and not back:
        p(navy, 17, 24 + Y, 24, 24 + Y, 23, 33 + Y, 19, 33 + Y)
        l(A, 16, 24 + Y, 18, 27 + Y, 17, 28 + Y)
        r(14, 29 + Y, 3, 1, tea)
        r(23, 26 + Y, 1, 6, tea)
    if outfit in (2, 5, 6, 7) and not back:
        l(navy, 17, 24 + Y, 21, 30 + Y, 24, 24 + Y)
        r(20, 30 + Y, 4, 4, navy)
        r(21, 31 + Y, 2, 2, "F8FAE5")
    if outfit in (3, 8) and not back:
        l(C, 16, 24 + Y, 19, 27 + Y, 23, 27 + Y, 25, 24 + Y)
        r(18, 27 + Y, 1, 3, paper)
        r(23, 27 + Y, 1, 3, paper)
        r(17, 32 + Y, 7, 1, C)
    if outfit == 0 and not back:
        p("F37A37", 18, 30 + Y, 21, 26 + Y, 24, 30 + Y)
        dot(21, 28 + Y, paper)
    if back:
        p(C, 14, 24 + Y, 25, 24 + Y, 23, 27 + Y, 16, 27 + Y)
        r(15, 26 + Y, 9, 1, B)
    if profile:
        r(12, 24 + Y, 12, 9, B)
        r(13, 24 + Y, 2, 9, C)
    # Garment construction: varsity trim, pocket, ribbed knit, button shirt and vest.
    if outfit == 2:
        r(14, 31 + Y, 12, 1, A)
        r(14, 32 + Y, 12, 1, C)
    if outfit == 3:
        r(15, 30 + Y, 3, 2, C)
        r(23, 30 + Y, 3, 2, C)
    if outfit == 4:
        for u in (25, 28, 31):
            r(14, u + Y, 12, 1, A)
    if outfit == 5:
        r(14, 26 + Y, 4, 4, C)
        r(14, 26 + Y, 4, 1, A)
        dot(16, 27 + Y, paper)
    if outfit == 6 and not back:
        r(21, 25 + Y, 1, 8, C)
        l(paper, 16, 24 + Y, 17, 27 + Y, 20, 24 + Y, 23, 27 + Y, 25, 24 + Y)
    if outfit == 7:
        r(14, 24 + Y, 2, 9, C)
        r(24, 24 + Y, 2, 9, C)
        r(16, 32 + Y, 8, 1, C)
    if outfit == 8:
        r(20, 25 + Y, 1, 8, A)
        r(21, 25 + Y, 1, 8, C)
        dot(21, 26 + Y, paper)
    for side in [-1, 1]:
        x = 18 + side * 8
        y = 29 + Y
        if pose == "walk":
            x += step * 2
            y += side * step * 2
            if phase == 2:
                y -= 1
            if not profile and step:
                # Connect the swing to the shoulder even on the longest stride.
                shoulder = 20 + 7 * side
                l(o, shoulder, 25 + Y, x + 2, y + 1, w=5)
                l(B, shoulder, 25 + Y, x + 2, y + 1, w=3)
                r(x + 1, y - 1, 3, 1, C)
        if profile:
            if side == 1:
                continue
            x = 16 - step * 6
            y = 30 - abs(step) * 2
            l(o, 18, 25 + Y, x + 2, 28 + Y, w=6)
            l(B, 18, 25 + Y, x + 2, 28 + Y, w=4)
            box(x, 25 + Y, 6, 7, B, o, 2)
            r(x + 1, 26 + Y, 3, 2, A)
        if cheer or (side == 1 and (waving or pose == "happy" and phase > 0)):
            x += side * (4 + int(phase == 2))
            y -= 10 + int(phase == 2) * 3
            box(x - 1, y + 3, 7, 9, B, o, 2)
            r(x, y + 5, 3, 4, A)
        if pose == "work":
            x += 4
            y -= int(phase % 2 == (side > 0))
            box(x - 5, y - 2, 9, 6, B, o, 1)
        box(x, y, 5, 5, T, o, 1)
        r(x + 1, y + 1, 3, 2, S)
        dot(x + 3, y + 3, U)
    if outfit == 1 and not back and pose in ("idle", "walk", "talk"):
        box(12, 26 + Y, 8, 10, "99462C", o)
        r(13, 27 + Y, 6, 1, "FFE1A4")
        r(13, 28 + Y, 6, 6, "CB7344")
        r(14, 28 + Y, 1, 6, "A85534")
        r(16, 29 + Y, 2, 1, paper)
        box(11, 30 + Y, 5, 4, S, o)
    finish("top")
    # Face
    tile(
        8,
        5 + shift,
        """.......##########.......
.....##bbbbbbbbbb##.....
....#bbbbbbbbbbbbbb#....
...#bbbbbbbbbbbbbbbb#...
..#bbbbbbbbbbbbbbbbbb#..
..#bbbbbTTTTTTTTTTbbb#..
..#bbbTTTTSSSSSSSTTbb#..
..#bbTTSSSSSSSSSSSSTb#..
..#bbTSSSSSSSSSSSSSTb#..
.##bbTSSSSSSSSSSSSSTb##.
#TT#bTSSSSSSSSSSSSST#TT#
#ST#bTSSSSSSSSSSSSST#ST#
#TU#TTSSSSSSSSSSSSST#UT#
.###TTSSSSSSSSSSSSST###.
....#TTSSSSSSSSSSST#....
....#UTTSSSSSSSSSTT#....
.....#UTTTSSSSSTTU#.....
......##UTTTTTTU##......
........########........""",
        {"#": o, "b": b, "S": S, "T": T, "U": U},
    )
    y = 15 + shift
    for x in (16, 24):
        l(a, x - 1, y - 2, x + 1, y - 2)
        r(x - 2, y + 3, 3, 1, U)
        if pose in ("happy", "tired", "phone") or cheer:
            l(o, x - 1, y + 1, x, y + (0 if pose == "happy" else 1), x + 1, y + 1)
        else:
            r(x, y, 2, 3, o)
            dot(x, y, "FAFFFF")
    if pose in ("happy", "talk", "celebrate") and phase % 2:
        box(19, y + 4, 4, 3, "C45A57", o)
        r(20, y + 4, 2, 1, paper)
    else:
        r(20, y + 5, 2, 1, "773F41")
        dot(22, y + 4, "773F41")
    if pose in ("idle", "sit", "seated", "tired", "blocked", "think", "happy", "celebrate") and phase == 2:
        for x in (16, 24):
            r(x - 1, y, 4, 3, S)
            l(o, x - 1, y + 1, x + 2, y + 1)
    finish("face")
    # Custom hairlines
    fringes = [
        "",
        """..........####...##.....
.....#####hhhh###hb#....
....#hhkkhhhhhhbhhh##...
..##hhhhhhbbbbbbbhhhb#..
.#hhkkhhbbbbbbabbhhbb#..
.#hhhhhbbbbbbbaabbbbb##.
#bhhhbbbbbbbbaaaabbbbb#.
#bhbbbbbbbbbaTTaabbbbb#.
#bbbbbbbaabaTTTTaabbbb#.
.#bbbbaaTaTTTTTTTaabba#.
.#bbaaTTTT.......TTaba#.
.#ba.T.............Tab#.
..#a................a#..""",
        """.........######.........
......###kkkkhh###......
....##khhhkhhhhhhh##....
...#khhhhhhhhhhhhhhh#...
..#khhhhhhbhhhbhhhhhb#..
..#hhkkhhbbhhbbbhhkkb#..
.#hhhhhbbbhhbbbabhhbbb#.
.#hhbbbbbhbbbbaabbbbbb#.
.#hbbbbbabbbaaTTaabbbb#.
.#bbaabaabaaTT..TTaabb#.
.#baTT..TT.........Tab#.
.#ba................ab#.""",
        """.....###..####.###......
...##hhh##khhh#hhh##....
..#hhkkhhbhhhhhhkhhh#...
.##hhhbhhhbhhbbhhhhhb##.
#hhhbkhhbhhhbkbhhhbbbhh#
#hkhbhhbbbhhhbbbhbhhbhh#
#bhhbbbabbbaabbahbhhbb#.
.##baaaTTaaTTaaTabbbba#.
.#bbTT TT...T..T..Taab#.
.#ba................ab#.""",
        """.........######.........
......###hhhhhh###......
....##hhhhhbhhhhhh##....
...#hhhhhhhhbhhhhhhh#...
..#hhhkhhhhhbhhhkkhhb#..
.#hhkkkhhhhhbhhhhhhhbb#.
.#hhhhhbhbhhbbhbhhbbbb#.
.#bhhbbbbbbbbbbaabbbba#.
.#bbbbbbbbabbbbaaabbba#.
.#bbaabaabTaaaaTTaabba#.
.#bbaTT.TT.TTTT..TTaba#.
.#ba................aa#.""",
        """........##...#..###.....
.....###hj###k##hk#.....
...##hhhkkkhhhhhhh###...
..#khhkhhhhhhhbhhkhhh#..
###hhhbhhhkhhhbhhhhhb##.
.#hbhbhhhhhhhbbbbbbbhhh#
#hbbbbbhhbbhbbabbbbbbb#.
.#bbbaabhbbhabTabbbbaaa#
#bbbaaTabbaaT..Tabaabb#.
.#bba..TbaT.....TatTba#.
.#ba....a...........ab#.""",
        """.........######.........
......###hhhhhh###......
....##hhhhhhkkhhhh##....
...#hhkbhhhhhhhhhhhb#...
..#hhkkbhhhhhbbbhhhhb#..
..#hhbbahhhbbbbbbbhhb#..
.#bhbbbTaaahhhhhhhbbb#..
.#bbbaTT..Taaaabbbbbb#..
.#bba.........Taaabbb#..
.#ba.............Tabb#..
..#a................a#..""",
    ]
    fringe = fringes[(i or 3) if i < 7 else (6 if i == 7 else 1)]
    tile(
        8,
        2 + shift,
        fringe,
        {"#": o, "a": a, "b": b, "h": h, "k": k, "T": T, "j": k, "t": T},
        i in (7, 8),
    )
    if i == 4:
        r(10, 12 + shift, 4, 1, "FFD673")
        r(10, 14 + shift, 3, 1, orange)
    if back or profile:
        turn(i, shift, back, S, T, U, a, b, h, k)
        if pose == "idle" and phase == 2 and profile:
            r(26, y + 1, 4, 3, S)
            r(26, y + 2, 4, 1, o)
    # Hair and matching facial details stay separate from the neck, shirt and props.
    finish("hair")
    detail_layer(i, shift, back, profile, phase == 2 or pose in ("phone", "tired", "happy") or cheer)
    finish("detail")
    if pose in ("think", "coffee", "phone", "tired", "blocked"):
        lift = [4, 2, 0, 1][phase]
        dy = Y + lift
        box(23, 23 + dy, 7, 7, C, o, 2)
        box(22, 21 + dy, 6, 6, S, o, 2)
        r(23, 25 + dy, 3, 1, T)
        if pose == "coffee":
            box(18, 21 + dy, 7, 6, paper, o)
            r(19, 22 + dy, 5, 1, wood)
            r(23, 23 + dy, 1, 3, "C9D6D9")
        if pose == "phone":
            box(21, 20 + dy, 6, 8, navy, o)
            r(22, 21 + dy, 4, 5, "73D9F1")
            r(22, 22 + dy, 2, 1, paper)
        if pose == "blocked":
            r(19, y + 4, 4, 2, T)
            r(19, y + 5, 3, 1, o)
            dot(18, y + 6, o)
            dot(22, y + 6, o)
            if phase:
                box(31, 10 + phase * 2, 4, 6, "54BFEC", navy, 2)
                dot(32, 12 + phase * 2, paper)
    finish("gesture")
    return layers


def turn(i, s, back, S, T, U, a, b, h, k):
    # New nape, ear and profile pixels; retain the hair silhouette and accessories.
    o = "25263D"
    pal = {"#": o, "a": a, "b": b, "h": h, "k": k, "S": S, "T": T, "U": U, "w": paper}
    if back:
        tile(
            8,
            8 + s,
            """....bbbbbbbbbbbbbbbb....
...bbbbhhbbhbhhhhhbbb...
..bbbhhbbbbbbbhhbbbbba..
..bhhbbbbbbhbbbbbbbbaa..
..bbbbbbbbbbbbbbbabbaa..
..bbbabbbbabbbbbabbbaa..
..bbabbabbabbbbabbabaa..
..bbabaabbababbaabbaaa..
..bbaaaabaababaabaabaa..
..abaaabaaabaaabaaabaa..
..#aaaaaaaaaaaaaaaaaa#..
...#aaaaaaaaaaaaaaaa#...
....#aaaaaaaaaaaaaa#....
....##aa##aaaa##aa##....
.....###TT####TT###.....
.......##UTTTTU##.......
.........######.........""",
            pal,
        )
        if i == 2:
            box(12, 12 + s, 8, 9, b, a, 3)
            r(12, 14 + s, 5, 2, orange)
        if i == 4:
            box(9, 14 + s, 22, 12, b, None, 2)
            r(11, 21 + s, 18, 3, a)
            r(13, 18 + s, 2, 4, h)
            for dx in (10, 14, 19, 22, 28):
                r(dx, 17 + s, 1, 6, a)
                r(dx + 1, 15 + s, 1, 4, h)
    else:
        tile(
            8,
            10 + s,
            """...bbbbhbbbbbbhbbba.....
..bhhhbbbbbbbhbbabaa....
..hhbbbbhbbbbbbbaTTTa...
.#bbbbbbbbbbbaaaTTTTa...
.##bbbbbbbaaTTTSSaaST#..
.aabbbbbbbaaSSSSSSSST#..
.aabbbbaaTTT#SSSSS##T#..
.aaaaaba#SSTTSSSSS##TT#.
.aaaaaaa#SUTTSSSSS##SS#.
..#aaaaaa#T#TSSSSSUUT#..
...aaaaaa###TTSSSSSSS#..
....#aaaaaTTTTSSSSS#a#..
.....#aaa#UTTTTTTTTT#...
......#######UTTTT##....
.............######.....""",
            pal,
        )


def plant(x, y):
    sh(x + 3, y, 9, 3)
    tile(
        x - 8,
        y - 12,
        """..###########..
.#wwwwwwwwwwC#.
#wweeeeeeeeCCC#
.#wweeeeeeeCC#.
..#weeeeeCCC#..
..#wwwweeeCC#..
..#wwwwweeCC#..
..#wwwwweeCC#..
...#wwweeCC#...
...#wwweeCC#...
...#eeeeCCC#...
....#######....""",
        {"#": "4D4950", "w": paper, "e": "EAD4B2", "C": "AD9482"},
    )
    l("24585A", x, y - 10, x - 1, y - 27, w=2)
    pal = {"#": "234F4A", "a": "217561", "b": "43A064", "c": "83C665", "d": "C4DB66"}
    for xx, yy, flip in [
        (-4, -34, False),
        (0, -30, True),
        (-11, -28, False),
        (2, -23, True),
        (-10, -21, False),
        (-3, -18, True),
    ]:
        tile(
            x + xx,
            y + yy,
            """....##.......
..##dd####...
.##dcccbba#..
.#dcccbbbaa#.
#dccbbabbaa#.
#cbbbbaa#aaa#
#bbaa#aaa##a#
#baa#.##a#.##
#aa#....##...
.##..........""",
            pal,
            flip,
        )


def pot(x, y):
    tile(
        x - 6,
        y - 13,
        """...##...##...
..#ll#.#lg#..
..#lg#.#gg#..
##.gg##gg#.##
#lg##gggg##g#
.#llggggggg#.
..#gg#g#g##..
..#########..
..#wwwwwwb#..
..#aaaaabb#..
...#wwwab#...
...#wwaab#...
....#####....""",
        {"#": "374653", "l": "AED45C", "g": "369263", "w": paper, "a": "F9BF73", "b": "A1614D"},
    )


def mug(x, y, f=orange):
    tile(
        x,
        y,
        """..#####...
.#wwwww#..
#wbbbbw##.
#swwwwssc#
#swwssc#s#
#ssssscc#.
.#ssssc#..
..#####...""",
        {"#": "58434C", "w": "FFF1D5", "b": wood, "s": f, "c": "B3745E"},
    )


def chair(x, y, f="386780"):
    sh(x + 3, y, 15, 4)
    r(x - 2, y - 13, 5, 12, navy)
    r(x, y - 8, 1, 5, "88B6C0")
    l(navy, x - 10, y, x, y - 4, x + 9, y, w=2)
    for dx in [-10, 0, 9]:
        box(x + dx - 2, y - 1, 5, 4, "3E5267", dark)
    box(x - 13, y - 39, 27, 28, navy, dark, 5)
    box(x - 12, y - 38, 24, 25, f, ink, 4)
    l("83A5AC", x - 10, y - 33, x - 8, y - 36, x + 7, y - 36)
    r(x - 9, y - 23, 18, 1, navy)
    box(x - 14, y - 17, 29, 7, f, dark, 2)
    r(x - 11, y - 16, 22, 1, "8BBABF")
    for dx in [-16, 12]:
        box(x + dx, y - 21, 5, 8, "527084", dark)
        r(x + dx + 1, y - 20, 3, 1, "97C6BC")


def slab(x, y, w, depth, h, mat=0):
    # back edge +0.5,-1; y is front top lip
    top, light, edge, side, low = [
        ("F2BD80", "FFE6AF", "CC8956", "9F6244", "64403B"),
        ("E7F3E9", "FFFEF3", "9ABAC2", "59758A", "324459"),
        ("BD7C53", "F9BD78", "935338", "724034", "4F3233"),
        ("51AFAB", "9ADBBD", "338787", "23646B", "224654"),
    ][mat]
    u = x + w - 1
    v = depth // 2
    p(side, u, y, u + v, y - depth, u + v, y + h - depth, u, y + h, o=low)
    p(top, x, y, x + v, y - depth, u + v, y - depth, u, y, o=low)
    if mat in (0, 2):
        for offset in range(4, depth, 5):
            for j in range(w // 20):
                length = R.randrange(3, 11)
                r(
                    x + offset // 2 + R.randrange(1, w - length - 1),
                    y - offset,
                    length,
                    1,
                    R.choice([light, edge, light]),
                )
    r(x, y, w, h + 1, low)
    r(x + 1, y + 1, w - 2, h - 1, edge)
    r(x + 1, y, w - 2, 1, light)
    l(light, x + 1, y, x + v, y - depth + 1, u + v - 2, y - depth + 1)


def book(x, y, f=tea):
    p("B49A79", x, y, x + 4, y - 8, x + 15, y - 8, x + 11, y)
    p("FFF7D2", x, y - 1, x + 4, y - 10, x + 15, y - 10, x + 11, y - 1, o=ink)
    p(f, x, y - 3, x + 4, y - 12, x + 15, y - 12, x + 11, y - 3, o=ink)
    r(x + 6, y - 10, 6, 2, paper)
    l(ink, x + 2, y - 4, x + 5, y - 11)


def monitor(x, y, kind=0):
    box(x - 9, y - 3, 19, 4, "7895AC", navy)
    r(x - 3, y - 8, 7, 7, navy)
    r(x - 2, y - 6, 3, 5, "628294")
    box(x - 15, y - 25, 32, 21, "405976", dark, 2)
    r(x - 14, y - 24, 28, 1, "617B90")
    r(x - 13, y - 23, 27, 16, "1A304D")
    r(x - 12, y - 22, 25, 2, "475E7D")
    r(x + 11, y - 6, 2, 1, mint)
    for j in range(3):
        dot(x - 11 + j * 2, y - 22, [orange, mint, "FEE89A"][j])
    if kind == 1:
        r(x - 12, y - 19, 25, 12, "DBF0ED")
        r(x - 11, y - 18, 7, 10, "6384CE")
        r(x - 3, y - 18, 14, 4, "F68B72")
        r(x - 3, y - 13, 6, 5, "3CB8B1")
        r(x + 4, y - 13, 7, 5, "89AEC9")
    elif kind == 2:
        for j in range(3):
            r(x - 11 + j * 8, y - 19, 6, 11, "3E5873")
            r(x - 11 + j * 8, y - 19, 6, 2, [orange, mint, "6CBCE7"][j])
            r(x - 10 + j * 8, y - 16, 4, 2, paper)
            r(x - 10 + j * 8, y - 13, 4, 1, "94CCCE")
    elif kind == 3:
        for j in range(4):
            r(x - 11, y - 19 + j * 3, 2, 2, mint)
            r(x - 7, y - 19 + j * 3, 10 + j * 2, 1, "8CBAD5")
    elif kind == 4:
        for u in range(22):
            r(x - 11 + u, y - 10 - R.randrange(0, 8), 1, 2, "71D0B7")
        r(x - 11, y - 9, 21, 1, "396187")
    else:
        for k0 in range(6):
            j = x - 11 + (k0 % 3) * 2
            r(j, y - 19 + 2 * k0, 5, 1, ["F89972", mint, "BB97DB"][k0 % 3])
            r(j + 6, y - 19 + k0 * 2, R.randrange(4, 12), 1, "89CADA")


def drawers(x, y, w=19):
    box(x, y, w, 17, "D2A379", "5F4340")
    r(x + 1, y + 1, w - 2, 2, "91634B")
    for k0 in (3, 10):
        r(x + 1, y + k0, w - 2, 6, "FFE7B9")
        r(x + 2, y + k0 + 1, w - 3, 5, "E6B47D")
        r(x + w // 2 - 3, y + k0 + 1, 6, 2, "624948")
        r(x + w // 2 - 2, y + k0 + 1, 4, 1, "BE8B62")


def desk(x, y, kind=0, boss=False, green=False):
    w = 82 if boss else 71
    left = x - w // 2
    u = left + w
    yy = y - 16
    tint([left - 1, y - 2, left + 7, y - 19, u + 15, y - 19, u + 6, y + 3, left + 1, y + 3], "49394E", 53)
    for v in (left + 2, u - 5):
        r(v, yy, 4, 17, ink)
        r(v, yy + 3, 1, 12, "698798")
    drawers(left + 6, yy)
    box(u - 18, yy, 12, 16, "475970", dark)
    r(u - 16, yy + 4, 7, 1, "8EADBC")
    r(u - 16, yy + 6, 7, 1, dark)
    r(u - 15, yy + 10, 2, 1, mint)
    r(u - 13, yy + 10, 2, 1, "94ADC4")
    slab(left, yy, w, 16, 3, 2 if boss else 0)
    # mat, keyboard, trackpad and loose objects
    p("557788" if boss else "B18D71", x - 13, yy - 2, x - 8, yy - 13, x + 19, yy - 13, x + 14, yy - 2)
    p("CEDADB", x - 11, yy - 4, x - 9, yy - 10, x + 9, yy - 10, x + 7, yy - 4, o=ink)
    for j in range(2):
        for col in range(7):
            r(x - 8 + col * 2 - j, yy - 9 + j * 2, 1, 1, "5C778B")
    r(x - 6, yy - 6, 9, 1, "7B9CA2")
    box(x + 10, yy - 9, 4, 5, "EFF2DA", navy)
    monitor(x + 16, yy - 10, kind)
    if kind == 3:
        book(left + 5, yy - 4, "F8F2E2")
        r(left + 12, yy - 13, 4, 1, tea)
        r(left + 11, yy - 11, 5, 1, tea)
    elif kind == 4:
        for xo in (6, 14):
            box(left + xo, yy - 16, 7, 12, "3EB9AF" if xo == 6 else "77B7EC", navy)
            r(left + xo + 1, yy - 14, 4, 1, paper)
    else:
        book(left + 6, yy - 5, ["C55642", tea, "DF713F"][kind % 3])
    if green:
        pot(u - 4, yy - 5)
    else:
        mug(u - 10, yy - 11, paper if boss else "72C4B2" if kind == 3 else orange)
    if boss:
        box(x - 4, yy + 3, 18, 6, "F9D27B", wood)
        r(x - 2, yy + 5, 14, 1, "AE7133")


def shelf(x, y, w, h):
    sh(x + w // 2 + 3, y, w // 2 + 4, 4)
    slab(x, y - h, w, 10, h, 2)
    r(x + 2, y - h + 3, w - 4, h - 6, "74483D")
    for yy in range(y - 4, y - h + 9, -14):
        r(x + 1, yy, w - 2, 2, "B17350")
        r(x + 1, yy, w - 2, 1, "EAB479")
        xx = x + 4
        while xx < x + w - 6:
            bw = R.randint(3, 5)
            bh = R.randint(8, 12)
            cc = R.choice(["699492", "D17A4D", "DCA954", "667C91", "EBD9AF", "315F6C", "EA9165"])
            r(xx, yy - bh, bw - 1, bh, cc)
            r(xx, yy - bh, 1, bh, "FFF3CE" if cc == "EBD9AF" else "B79476")
            r(xx, yy - 3, bw - 1, 1, "FDEBD0")
            xx += bw


def whiteboard(x, y, w=70):
    box(x + 2, y + 3, w, 35, "9C9686", None, 2)
    box(x, y, w, 35, "A1BACC", navy, 2)
    r(x + 2, y + 2, w - 4, 30, "FAFDF2")
    r(x + 3, y + 3, w - 6, 1, "D9E7E2")
    r(x + 5, y + 6, 25, 2, tea)
    r(x + 5, y + 9, 18, 1, "5C8597")
    r(x + 1, y + 33, w - 2, 2, "637B8C")
    r(x + 7, y + 32, 10, 1, "ED7150")
    r(x + 19, y + 32, 9, 1, navy)
    for j in (0, 1, 2):
        r(x + 6 + j * 10, y + 14, 8, 6, "E7DBBF")
        r(x + 5 + j * 10, y + 13, 8, 6, ["F7BD52", "FFA18D", "72D3BA"][j])
        r(x + 6 + j * 10, y + 15, 5, 1, "A17F73")
        r(x + 6 + j * 10, y + 17, 3, 1, "A17F73")
        r(x + 5 + j * 10, y + 23, 6, 1, "729292")
        r(x + 5 + j * 10, y + 25, 4, 1, "729292")
    l("B6C8C6", x + 38, y + 6, x + 38, y + 28, x + w - 6, y + 28)
    for j in range(5):
        h = [4, 8, 6, 13, 17][j]
        r(x + 41 + j * 4, y + 27 - h, 3, h, "67B4B2" if j < 4 else "F69954")


def meet(x, y):
    for k0 in (-33, 0, 33):
        chair(x + k0 + 6, y - 26)
    tint([x - 55, y + 2, x - 34, y - 35, x + 65, y - 35, x + 49, y + 4], "6E5362", 60)
    for dx in (-39, 36):
        r(x + dx, y - 22, 6, 20, navy)
        r(x + dx + 1, y - 21, 2, 16, "698798")
    slab(x - 50, y - 18, 94, 29, 5)
    box(x - 3, y - 36, 13, 6, "47677E", navy, 2)
    r(x, y - 34, 6, 1, mint)
    book(x - 27, y - 28, tea)
    mug(x - 32, y - 41)
    mug(x + 24, y - 30, "83D3C5")
    book(x + 27, y - 35, "EDE7DE")
    for xx in (x - 32, x + 4, x + 34):
        chair(xx, y + 12)
        box(xx - 12, y - 22, 25, 20, "2D747B", navy, 4)
        l("72B6AF", xx - 10, y - 18, xx - 8, y - 20, xx + 7, y - 20)
        r(xx - 2, y - 11, 5, 10, navy)
        r(xx - 1, y - 10, 1, 8, "5B818F")


def sofa(x, y):
    sh(x + 46, y - 1, 52, 6)
    box(x + 5, y - 38, 94, 33, "215363", "1E4556", 6)
    for i in range(3):
        xx = x + 9 + i * 28
        box(xx, y - 37, 29, 22, "429B98", "265866", 4)
        r(xx + 3, y - 36, 22, 2, "88D8BB")
        r(xx + 3, y - 33, 21, 2, "62B9A3")
        r(xx + 12, y - 27, 2, 2, "317579")
        dot(xx + 14, y - 25, "86CBB3")
        slab(xx - 5, y - 10, 28, 10, 7, 3)
    for xx in (x, x + 89):
        box(xx, y - 21, 10, 19, "358684", "224155", 3)
        box(xx + 2, y - 24, 10, 15, "68C6AD", "214B59", 3)
        r(xx + 4, y - 23, 6, 2, "B8E6B9")
        r(xx + 2, y - 3, 6, 4, wood)
    for xx, col, edge in [(x + 13, "FFB953", "C47441"), (x + 68, "FFF3CF", "C5BBA8")]:
        p(col, xx, y - 26, xx + 14, y - 29, xx + 18, y - 16, xx + 3, y - 12, o=wood)
        l(edge, xx + 14, y - 28, xx + 16, y - 17, xx + 4, y - 14, w=2)
        l("FFF2BF", xx + 2, y - 24, xx + 12, y - 26)


def aqua(x, y):
    sh(x + 10, y, 13, 4)
    slab(x, y - 33, 18, 7, 33, 1)
    box(x + 2, y - 53, 17, 19, "A0E4ED", "476378", 4)
    r(x + 3, y - 42, 15, 6, "49A3C6")
    r(x + 4, y - 49, 3, 9, "DCFAED")
    r(x + 3, y - 46, 15, 1, "58ABCA")
    r(x + 5, y - 35, 11, 2, "506C8D")
    box(x + 3, y - 29, 12, 14, "526A86", ink)
    r(x + 4, y - 28, 4, 3, "ED7051")
    r(x + 10, y - 28, 4, 3, "88CDE9")
    r(x + 6, y - 21, 5, 5, paper)
    r(x + 2, y - 14, 14, 1, muted)
    r(x + 4, y - 8, 10, 1, muted)
    r(x + 4, y - 6, 10, 1, muted)


def cafe(x, y):
    sh(x + 46, y, 49, 5)
    slab(x, y - 23, 86, 14, 23, 0)
    r(x + 1, y - 19, 84, 18, "B77954")
    for k0 in range(4):
        xx = x + 2 + 21 * k0
        r(xx, y - 18, 20, 16, "E5A772")
        r(xx + 1, y - 17, 18, 14, "EAB580")
        r(xx + 7, y - 17, 6, 2, wood)
    box(x + 8, y - 54, 28, 26, "466079", navy, 2)
    slab(x + 8, y - 52, 28, 6, 5, 1)
    r(x + 10, y - 45, 24, 14, navy)
    box(x + 11, y - 50, 10, 3, tea, None)
    r(x + 13, y - 49, 6, 1, mint)
    r(x + 26, y - 49, 3, 2, orange)
    r(x + 19, y - 45, 6, 5, "BBC8CA")
    mug(x + 18, y - 39, paper)
    r(x + 10, y - 31, 24, 2, "B3C3D1")
    for dx in (47, 55, 63):
        box(x + dx, y - 42, 7, 12, "A86A4C", wood)
        r(x + dx + 1, y - 39, 5, 6, "FFE7BD")
        r(x + dx + 1, y - 43, 5, 2, navy)
    mug(x + 46, y - 33, "61ADAE")
    mug(x + 58, y - 33)
    pot(x + 78, y - 27)


def skyline(x, y, w, h):
    r(x, y, w, h, "8FD5EE")
    r(x, y + h // 4, w, h * 3 // 4, "AFE5EE")
    r(x, y + h // 2, w, h // 2, "E2F7F4")
    for _ in range(6):
        u = x + R.randrange(2, w - 30)
        v = y + R.randint(2, 12)
        r(u, v, 23, 2, paper)
        r(u + 6, v - 2, 12, 2, paper)
        r(u + 20, v + 3, 8, 1, paper)
    for offset, co in [(0, "82BFD1"), (6, "5DA6BB")]:
        for i in range(w):
            z = y + h // 2 + int(4 * math.cos(i / 6 + offset) + 5 * math.sin(i / 18) + offset)
            r(x + i, z, 1, y + h - z, co)
    for i in range(0, w - 11, 9):
        f = R.randint(7, 21)
        col = R.choice(["7BA1B4", "88B7C6", "B5D4D6", "ABCFD4"])
        r(x + i, y + h - f, 10, f, col)
        r(x + i, y + h - f, 8, 1, "F2F6DB")
        r(x + i + 1, y + h - f + 1, 3, f - 1, "DDE7DC")
        for j in range(2, f - 1, 4):
            r(x + i + 1, y + h - f + j, 6, 2, "5896B5")
    for i in range(4, w - 6, 4):
        u = y + h - 4 - R.randrange(0, 4)
        oval(x + i, u, 4, 3, "408B87")
        oval(x + i - 1, u - 2, 3, 2, "7EBA87")
        r(x + i - 2, u - 4, 3, 1, "B1DA89")


def window(x, y, w, h):
    r(x - 3, y - 2, w + 6, h + 8, "D8BD93")
    box(x - 2, y - 2, w + 4, h + 4, muted, navy)
    skyline(x, y, w, h)
    for xx in range(x + 21, x + w - 23, 56):
        tint([xx, y, xx + 12, y, xx - 9, y + h, xx - 21, y + h], paper, 74)
        tint([xx + 15, y, xx + 18, y, xx - 3, y + h, xx - 6, y + h], paper, 70)
    for xx in range(x + 44, x + w - 10, 47):
        r(xx, y, 4, h, "426078")
        r(xx + 1, y, 1, h, "8CAFB9")
    r(x, y + h - 10, w, 2, "53718A")
    r(x - 4, y + h, w + 8, 5, "85583E")
    r(x - 4, y + h, w + 8, 2, "FFCF8C")
    r(x - 2, y + h + 5, w + 6, 2, "AA896C")
    for j in (0, 3, 6):
        r(x - 2, y + j, w + 4, 3, "9F7154")
        r(x - 2, y + j, w + 4, 2, "ECD394")
        r(x - 2, y + j, w + 4, 1, "FFE9BE")
    l("84644C", x + w - 6, y + 1, x + w - 6, y + 16)
    r(x + w - 7, y + 16, 3, 4, wood)


def clock(x, y):
    oval(x + 1, y + 2, 10, 10, "BA9474")
    oval(x, y, 10, 10, navy)
    oval(x, y, 8, 8, paper)
    for i in range(12):
        dot(x + round(7 * math.cos(i * math.pi / 6)), y + round(7 * math.sin(i * math.pi / 6)), muted)
    l(ink, x - 4, y - 3, x, y, x + 5, y - 4)
    r(x - 1, y - 1, 3, 3, orange)


def panel(x, y, w):
    box(x, y, w, 26, "875A41", "46343A", 2)
    r(x + 1, y + 1, w - 2, 1, "FFDD95")
    r(x + 2, y + 3, w - 4, 21, navy)
    mark(x + (w - 18) // 2, y + 9, 1, True)


def partition(x, y, b):
    u = x + (y - b) // 2
    for j in range(0, y - b, 2):
        a = x + j // 2
        v = y - j
        r(a, v - 2, 4, 4, navy)
        r(a, v - 4, 4, 2, "648D99")
    tint([x, y - 4, x, y - 49, u, b - 49, u, b - 4], "96EBF1", 65)
    for j in range(0, y - b, 30):
        a = x + j // 2
        v = y - j
        r(a, v - 49, 3, 49, "345A70")
        r(a, v - 48, 1, 46, "ACE4E1")
        l("DBF6EB", a + 4, v - 21, a + 11, v - 36)
        l("C4EDE8", a + 4, v - 18, a + 9, v - 28)
    l(navy, x, y - 49, u, b - 49, w=4)
    l("7797A7", x - 1, y - 50, u - 1, b - 50, w=2)
    r(u, b - 50, 3, 50, navy)


def rug(x, y, w, h, col, edge, dash):
    v = h // 2
    for a, co in [(0, edge), (1, col), (4, dash), (5, col)]:
        p(
            co,
            x + v + a // 2,
            y + a,
            x + w + v - a - a // 2,
            y + a,
            x + w - a // 2,
            y + h - a,
            x + a + a // 2,
            y + h - a,
        )
    for j in range(8, h - 6, 4):
        for i in range(9, w - 11, 7):
            if R.random() > 0.6:
                r(x + i + v - j // 2, y + j, 2, 1, edge)


def lilies(x, y, n):
    slab(x, y - 11, n, 9, 11, 1)
    r(x + 1, y - 9, n - 2, 1, "BED8CB")
    r(x + 3, y - 11, n - 4, 1, wood)
    for k0 in range(6, n - 4, 6):
        for v in range(5):
            xx = x + k0 + R.randint(-4, 4)
            yy = y - R.randint(11, 20)
            oval(xx, yy, 4, 3, "236355")
            oval(xx - 1, yy - 1, 3, 2, R.choice(["64AF63", "86C45D", "409865"]))
            r(xx - 2, yy - 3, 2, 1, "BDE479")


def copier(x, y):
    sh(x + 15, y, 20, 4)
    slab(x, y - 29, 28, 10, 28, 1)
    box(x + 2, y - 25, 24, 10, ink, navy)
    r(x + 5, y - 19, 16, 2, "D3E3E0")
    r(x + 3, y - 26, 11, 3, muted)
    r(x + 4, y - 25, 5, 1, mint)
    dot(x + 11, y - 25, orange)
    for i in [7, 14]:
        r(x + 1, y - i, 26, 1, "578097")
        r(x + 11, y - i + 1, 6, 2, "7394A0")
    slab(x, y - 33, 29, 10, 4, 1)
    slab(x + 6, y - 38, 21, 6, 4, 1)
    r(x + 9, y - 42, 15, 2, "9FB7C6")


def door(x, y):
    tint([x, y, x, y - 44, x - 14, y - 16, x - 14, y + 28], "8EBAC8", 108)
    for u in [0, -14]:
        r(x + u, y - 44 - 2 * u, 2, 45, navy)
        r(x + u, y - 43 - 2 * u, 1, 43, "4F7482")
    for v in [0, -44]:
        l(ink, x, y + v, x - 14, y + 28 + v, w=2)
    l("FFFFEF", x - 11, y + 7, x - 4, y - 13)
    r(x - 12, y + 2, 3, 9, navy)
    r(x - 12, y + 3, 1, 7, orange)


def icon(x, y, kind, s=1):
    global im, d
    old = im
    new(24, 24, (0, 0, 0, 0))
    if kind == "team":
        for i, (xx, yy) in enumerate([(10, 4), (1, 6)]):
            box(xx, yy + 8, 13, 8, "EF9755" if not i else "45BBA6", navy, 3)
            box(xx + 2, yy, 9, 10, "FFCF95", navy, 3)
            box(xx + 2, yy, 9, 5, "80574F" if not i else "3D5C75", navy, 2)
            r(xx + 4, yy + 5, 1, 2, ink)
            r(xx + 8, yy + 5, 1, 2, ink)
    if kind == "hire":
        box(2, 4, 19, 18, "FFFBEF", navy, 2)
        r(4, 6, 15, 2, "79C4C5")
        box(8, 1, 7, 5, "90B1BF", navy)
        box(5, 14, 9, 5, tea, navy, 2)
        box(6, 9, 7, 7, "FFBE80", navy, 2)
        r(7, 10, 5, 2, navy)
        r(14, 10, 4, 1, muted)
        r(14, 12, 3, 1, muted)
        box(14, 14, 10, 10, orange, navy, 2)
        r(18, 16, 2, 6, navy)
        r(16, 18, 6, 2, navy)
    if kind == "folder":
        box(1, 4, 10, 8, "FBC257", navy, 2)
        box(1, 7, 20, 14, "EF8C44", navy, 2)
        r(3, 7, 6, 1, "FFC659")
        box(4, 8, 15, 10, paper, navy)
        p("FFC968", 1, 20, 5, 10, 23, 10, 20, 20, o=navy)
        r(6, 11, 16, 1, "FFF0AB")
        r(6, 17, 7, 1, "BF7141")
    if kind == "send":
        p("FFFBDD", 1, 10, 22, 2, 18, 21, 12, 16, 8, 21, 8, 14, o=navy)
        p("6AC6BD", 8, 14, 20, 4, 11, 16, 8, 20, o=navy)
        l(navy, 11, 16, 18, 20)
        r(2, 16, 3, 1, navy)
        r(1, 19, 3, 1, navy)
    if kind == "height":
        mark(3, 6, 1, True)
    a = im
    im = old
    d = ImageDraw.Draw(im, "RGBA")
    paste(a, x, y, s)
