"""Pack the Blender meshes into a pair of draw-call-efficient web LODs.

The HTML uses actual rig poses rather than moving a playhead. The two endpoints
of each independent transform are sampled in the armature's local coordinates.
"""

from pathlib import Path
import json
import struct
import gzip
import numpy as np

root = Path(__file__).resolve().parents[1]
out = root / "build/fly"


class GLB:
    def __init__(self, path):
        src = path.read_bytes()
        n = struct.unpack_from("<I", src, 12)[0]
        self.g = json.loads(src[20 : 20 + n])
        self.bin = memoryview(src)[28 + n :]

    def read(self, idx):
        a = self.g["accessors"][idx]
        v = self.g["bufferViews"][a["bufferView"]]
        assert not v.get("byteStride")
        cols = {"VEC3": 3, "VEC4": 4, "SCALAR": 1}[a["type"]]
        dtype = {5121: "u1", 5123: "<u2", 5125: "<u4", 5126: "<f4"}[a["componentType"]]
        return np.frombuffer(
            self.bin,
            dtype,
            a["count"] * cols,
            offset=v.get("byteOffset", 0) + a.get("byteOffset", 0),
        ).reshape(-1, cols)

    def endpoints(self):
        anim = self.g["animations"][0]
        x = {}
        for c in anim["channels"]:
            n = self.g["nodes"][c["target"]["node"]]["name"]
            if n == "ATREIDES | Flight path":
                continue
            track = self.read(anim["samplers"][c["sampler"]]["output"])
            assert len(track) == 961
            attr = c["target"]["path"]
            param = x.setdefault(n, {})
            if attr == "translation":
                param["offset"] = (track[840] - track[768]).tolist()
                param["retract"] = (track[408] - track[312]).tolist()
            elif attr == "rotation" and n.startswith(("14", "15", "16", "17")):
                param["raised"] = track[408].tolist()
            elif attr == "rotation" and n.startswith("05"):
                param["open"] = track[0].tolist()
        return x


def pack(raw, path, poses):
    g = raw.g
    doc = {
        "asset": {"version": "2.0", "generator": "Ornithopter / web LOD"},
        "scene": 0,
        "scenes": g["scenes"],
        "nodes": g["nodes"],
        "meshes": [],
        "accessors": [],
        "bufferViews": [],
        "materials": [
            {"name": "Airframe", "doubleSided": False},
            next(m for m in g["materials"] if m.get("alphaMode") == "BLEND"),
        ],
    }
    for n in doc["nodes"]:
        spec = poses.get(n["name"])
        if spec:
            n["extras"] = spec
    data = bytearray()

    def add(a, kind):
        a = np.ascontiguousarray(a)
        raw = a.tobytes()
        views = doc["bufferViews"]
        acc = doc["accessors"]
        ix = len(views)
        views.append({"buffer": 0, "byteOffset": len(data), "byteLength": len(raw)})
        data.extend(raw)
        data.extend(b"\x00" * (-len(data) % 4))
        x = {
            "bufferView": ix,
            "componentType": {"f": 5126, "H": 5123, "I": 5125, "B": 5121}[a.dtype.char],
            "count": len(a),
            "type": "SCALAR" if a.ndim == 1 else f"VEC{a.shape[1]}",
        }
        if a.dtype.char == "B":
            x["normalized"] = True
        if kind == "p":
            x.update(min=a.min(axis=0).tolist(), max=a.max(axis=0).tolist())
        acc.append(x)
        return len(acc) - 1

    total = 0
    for m in g["meshes"]:
        pos = []
        nor = []
        idx = []
        colors = []
        surface = []
        offset = 0
        is_glass = False
        for p in m["primitives"]:
            mat = g["materials"][p["material"]]
            is_glass = mat.get("alphaMode") == "BLEND"
            if is_glass:
                assert len(m["primitives"]) == 1
            pts = raw.read(p["attributes"]["POSITION"])
            n = len(pts)
            pos.append(pts)
            nor.append(raw.read(p["attributes"]["NORMAL"]))
            idx.append(raw.read(p["indices"]).ravel().astype(np.uint32) + offset)
            offset += n
            prop = mat["pbrMetallicRoughness"]
            colors.append(
                np.broadcast_to(
                    np.asarray(prop["baseColorFactor"][:3], dtype="f"), (n, 3)
                )
            )
            emission = (
                mat.get("extensions", {})
                .get("KHR_materials_emissive_strength", {})
                .get("emissiveStrength", 1 if "emissiveFactor" in mat else 0)
            )
            finish = np.rint(
                np.clip(
                    [
                        prop.get("metallicFactor", 1),
                        prop.get("roughnessFactor", 1),
                        emission / 8,
                        0,
                    ],
                    0,
                    1,
                )
                * 255
            ).astype(np.uint8)
            surface.append(np.broadcast_to(finish, (n, 4)))
        inds = np.concatenate(idx).astype(np.uint16 if offset < 65535 else np.uint32)
        attrs = {
            "POSITION": add(np.vstack(pos), "p"),
            "NORMAL": add(np.vstack(nor), "n"),
        }
        if not is_glass:
            attrs.update(
                COLOR_0=add(np.vstack(colors), "c"),
                _SURFACE=add(np.vstack(surface), "s"),
            )
        doc["meshes"].append(
            {
                "name": m["name"],
                "primitives": [
                    {
                        "attributes": attrs,
                        "material": int(is_glass),
                        "indices": add(inds, "i"),
                    }
                ],
            }
        )
        total += len(inds) // 3
    doc["buffers"] = [{"byteLength": len(data)}]
    meta = json.dumps(doc, separators=(",", ":"), ensure_ascii=False).encode()
    meta += b" " * (-len(meta) % 4)
    packed = (
        struct.pack(
            "<4sIIII", b"glTF", 2, len(meta) + len(data) + 28, len(meta), 0x4E4F534A
        )
        + meta
        + struct.pack("<I4s", len(data), b"BIN\x00")
        + data
    )
    path.write_bytes(gzip.compress(packed, compresslevel=5, mtime=0))
    print(
        path.name,
        "draws",
        len(doc["meshes"]),
        "triangles",
        total,
        "compressed",
        path.stat().st_size,
    )
    return doc


if __name__ == "__main__":
    high = GLB(root / "model/Atreides.glb")
    low = GLB(out / "raw.glb")
    poses = high.endpoints()
    lit = pack(low, out / "lite.glb.gz", poses)
    detail = pack(high, out / "detail.glb.gz", poses)
    assert {n["name"] for n in lit["nodes"]} == {n["name"] for n in detail["nodes"]}
