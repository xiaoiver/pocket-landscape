"""Rebuild the Pink Angel engraving guide from its photographic atlas (Python + Pillow)."""
from pathlib import Path
from io import BytesIO
from math import sqrt
import json
import struct
from PIL import Image, ImageFilter

assets = Path(__file__).parent / 'assets/specimens'
glb = (assets / 'plants.glb').read_bytes()
end = 20 + struct.unpack_from('<I', glb, 12)[0]
model = json.loads(glb[20:end])
plant = next(mesh for mesh in model['meshes'] if mesh['name'].startswith('Pink Angel'))
material = model['materials'][plant['primitives'][0]['material']]
texture = model['textures'][material['pbrMetallicRoughness']['baseColorTexture']['index']]
view = model['bufferViews'][model['images'][texture['source']]['bufferView']]
offset = end + 8 + view.get('byteOffset', 0)
atlas = Image.open(BytesIO(glb[offset:offset + view['byteLength']])).convert('RGB')
atlas.thumbnail((1024, 1024), Image.Resampling.LANCZOS)
w, h = atlas.size

# Both the pink pigment and the pale midribs in local relief can guide a cut.
# Dark undersides and atlas padding receive the saturated (unguided) value.
radius = 16
field = []
for (r,g,b), (local_r,_,_) in zip(atlas.getdata(), atlas.filter(ImageFilter.GaussianBlur(3)).getdata()):
    pink = r > 85 and r-g > 11 and b-g > -6
    ivory = r > 108 and r-local_r > 13 and r > .94*g and b > .68*g
    field.append(0 if pink or ivory else radius)

# Two chamfer sweeps measure distance in atlas texels; the cap leaves space
# for a separate object-space cut on veinless areas of the scan.
diagonal = sqrt(2)
for step in (1, -1):
    rows = range(h) if step == 1 else reversed(range(h))
    for y in rows:
        columns = range(w) if step == 1 else reversed(range(w))
        for x in columns:
            i = y*w+x
            if 0 <= x-step < w:
                field[i] = min(field[i], field[i-step]+1)
            if 0 <= y-step < h:
                prev = i-step*w
                field[i] = min(field[i], field[prev]+1)
                if x:
                    field[i] = min(field[i], field[prev-1]+diagonal)
                if x+1 < w:
                    field[i] = min(field[i], field[prev+1]+diagonal)

guide = Image.frombytes('L', (w,h), bytes(round(d*255/radius) for d in field))
guide.save(assets / 'pink-angel-veins.png', optimize=True)
