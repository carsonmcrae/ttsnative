# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Check normal Pillow operations in the installed backport wheel.

Scope: Local version metadata, image encode/decode, and ImageMath arithmetic.
Does NOT belong: Upstream vulnerability reproductions or application installation tests.
"""

from io import BytesIO

from PIL import Image, ImageMath, __version__

assert __version__ == "13.0.0+ttsnative.1"
for format_name in ("PNG", "JPEG", "AVIF"):
    with BytesIO() as buffer:
        Image.new("RGB", (16, 12), "blue").save(buffer, format=format_name)
        buffer.seek(0)
        with Image.open(buffer) as decoded:
            decoded.load()
            assert decoded.size == (16, 12)

image = Image.new("I", (2, 2), 12)
result = ImageMath.lambda_eval(lambda images: images["image"] / 3, image=image)
assert result.getpixel((0, 0)) == 4
