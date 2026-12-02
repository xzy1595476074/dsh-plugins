"""Render the plugin's toast artwork (icon.png) from the same shapes as icon.svg."""
from PIL import Image, ImageDraw

SIZE = 256
SCALE = SIZE / 64.0
img = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
draw = ImageDraw.Draw(img)

# Rounded square with the same blue gradient stops as icon.svg.
radius = int(16 * SCALE)
draw.rounded_rectangle([0, 0, SIZE - 1, SIZE - 1], radius=radius, fill=(59, 130, 246, 255))
gradient = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
gdraw = ImageDraw.Draw(gradient)
for i in range(SIZE):
    t = i / (SIZE - 1)
    color = (
        int(59 + (29 - 59) * t),
        int(130 + (78 - 130) * t),
        int(246 + (216 - 246) * t),
        255,
    )
    gdraw.line([(0, i), (SIZE, i)], fill=color)
mask = Image.new("L", (SIZE, SIZE), 0)
ImageDraw.Draw(mask).rounded_rectangle([0, 0, SIZE - 1, SIZE - 1], radius=radius, fill=255)
img.paste(gradient, (0, 0), mask)
draw = ImageDraw.Draw(img)

s = lambda v: v * SCALE  # noqa: E731

# Bell body.
draw.pieslice([s(19.8), s(14), s(44.2), s(38)], 180, 360, fill=(255, 255, 255, 255))
draw.rectangle([s(19.8), s(24), s(44.2), s(38)], fill=(255, 255, 255, 255))
draw.polygon(
    [(s(19.8), s(36)), (s(13), s(46)), (s(51), s(46)), (s(44.2), s(36))],
    fill=(255, 255, 255, 255),
)
# Clapper.
draw.ellipse([s(27), s(44), s(37), s(52)], fill=(255, 255, 255, 255))
# Green completion dot.
draw.ellipse([s(37), s(11), s(53), s(27)], fill=(34, 197, 94, 255), outline=(255, 255, 255, 255), width=int(s(3)))

img.save(r"F:\Downloads\dsh-work\turn-finish-notifier\icon.png")
print("wrote icon.png", img.size)
