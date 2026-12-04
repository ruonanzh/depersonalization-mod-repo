"""Read named sprites from the installed game's resources.assets using optional UnityPy."""
import hashlib
import json
import os
from pathlib import Path
import sys
import tempfile

import UnityPy
from PIL import Image


def main():
    source = Path(sys.argv[1])
    keys = set(json.load(sys.stdin))
    env = UnityPy.load(str(source))
    matches = {}
    for obj in env.objects:
        if obj.type.name == "Sprite":
            name = obj.peek_name()
            if name in keys:
                matches.setdefault(name, []).append(obj)
    output = {}
    cache = Path(tempfile.gettempdir()) / "depersonalization-asset-previews"
    cache.mkdir(exist_ok=True)
    for key, objects in matches.items():
        if len(objects) != 1:
            continue
        try:
            image = objects[0].read().image.convert("RGBA")
        except (OSError, ValueError, NotImplementedError):
            continue
        # Preserve pixel edges when displaying small inventory icons and idle frames.
        scale = max(1, min(6, 192 // max(image.size)))
        if scale > 1:
            image = image.resize((image.width * scale, image.height * scale), Image.Resampling.NEAREST)
        digest = hashlib.sha256(str(image.size).encode() + image.tobytes()).hexdigest()
        file = cache / (digest + ".png")
        if not file.exists():
            with tempfile.NamedTemporaryFile(dir=cache, suffix=".png", delete=False) as tmp:
                temporary = Path(tmp.name)
            try:
                image.save(temporary)
                os.replace(temporary, file)
            finally:
                temporary.unlink(missing_ok=True)
        output[key] = {"image": str(file), "source": str(source), "sprite": key}
    print(json.dumps(output))


if __name__ == "__main__":
    main()
