"""Standalone checks for image and visibility helpers without a running HA."""
import base64
from io import BytesIO
from pathlib import Path
import ast
from PIL import Image

src = Path(__file__).resolve().parents[1] / "custom_components/panel_frame/__init__.py"
tree = ast.parse(src.read_text())
tree.body = [f for f in tree.body if isinstance(f, ast.FunctionDef) and f.name in {"validate_image", "public"}]
exec(compile(tree, str(src), "exec"))
for fmt in ["WEBP", "JPEG", "PNG"]:
    for size in [(480, 300), (960, 600)]:
        f = BytesIO()
        Image.new("RGB", size).save(f, fmt)
        try:
            validate_image(base64.b64encode(f.getvalue()).decode())
            ok = True
        except (ValueError, OSError):
            ok = False
        assert ok == (fmt != "PNG" and size == (480, 300))
d = dict(files={"secret": 1}, items=[dict(enabled=True), dict(enabled=False)])
assert len(public(d, False)["items"]) == 1 and "files" not in public(d, True)
print("PASS: image checks & visibility")
