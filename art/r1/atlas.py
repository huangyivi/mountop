"""Pack named pixel paintings with transparent margins, pivots and boundaries."""

from PIL import Image

import paint as a

EMPTY = (0, 0, 0, 0)


class Atlas:
    def __init__(self, name, width=1024):
        self.name = name
        self.width = width
        self.entries = {}
        self.animations = {}

    def add(self, key, image, anchor=(0, 0), **metadata):
        assert key not in self.entries and image.getbbox(), key
        self.entries[key] = (image, {"anchor": anchor, **metadata})

    def object(self, key, paint, *args, foot=None, **metadata):
        # The artist's origin is retained even when trimming transparent space.
        x, y = 84, 180
        a.new(420, 302, EMPTY)
        paint(x, y, *args)
        crop = a.im.getbbox()
        assert crop and crop[0] > 0 and crop[1] > 0 and crop[2] < 420 and crop[3] < 302, key
        self.add(key, a.im.crop(crop), (x - crop[0], y - crop[1]), foot=foot, **metadata)

    def sequence(self, key, frames, ms, loop=True):
        assert len(frames) == len(ms)
        self.animations[key] = {"keys": frames, "ms": ms, "loop": loop}

    def save(self, out):
        result = {"image": self.name + ".png", "items": {}, "clips": self.animations}
        x = y = 2
        bottom = 0
        for key, (img, data) in sorted(self.entries.items(), key=lambda kv: -kv[1][0].height):
            if x + img.width + 2 > self.width:
                x = 2
                y = bottom + 4
            result["items"][key] = {"rect": [x, y, *img.size], **data}
            x += img.width + 4
            bottom = max(bottom, y + img.height)
        sheet = Image.new("RGBA", (self.width, bottom + 2))
        for key, (img, _) in self.entries.items():
            sheet.paste(img, result["items"][key]["rect"][:2])
        sheet.save(out / result["image"], optimize=True)
        return result
