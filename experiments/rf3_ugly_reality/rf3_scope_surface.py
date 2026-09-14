#!/usr/bin/env python3
"""RF-3 mechanical surface scoping (Addendum 1). No semantics.

Splits a source manifest into:
  --surface-out  manifest of depth-0 loose files (for full SEE peeking)
  --dirs-out     one aggregate record per top-level directory unit:
                 rel, file_count, total_bytes, mtime (max), top extensions
"""

import argparse
import json
from collections import Counter
from pathlib import Path


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--manifest", required=True)
    ap.add_argument("--surface-out", required=True)
    ap.add_argument("--dirs-out", required=True)
    a = ap.parse_args()

    man = json.loads(Path(a.manifest).read_text(encoding="utf-8"))
    surface, dirs = [], {}
    for e in man["files"]:
        rel = e["rel"]
        if "/" not in rel:
            surface.append(e)
            continue
        top = rel.split("/", 1)[0]
        d = dirs.setdefault(top, {"rel": top, "file_count": 0, "total_bytes": 0,
                                  "mtime_ns": 0, "exts": Counter()})
        d["file_count"] += 1
        d["total_bytes"] += e["size"]
        d["mtime_ns"] = max(d["mtime_ns"], e["mtime_ns"])
        d["exts"][Path(rel).suffix.lower() or "(none)"] += 1

    surface.sort(key=lambda e: e["rel"].lower())
    sdoc = dict(man)
    sdoc["files"] = surface
    sdoc["file_count"] = len(surface)
    sdoc["total_bytes"] = sum(e["size"] for e in surface)
    sdoc["scope"] = "depth-0 loose files only (Addendum 1 unit model)"
    Path(a.surface_out).write_text(json.dumps(sdoc, ensure_ascii=False, indent=2),
                                   encoding="utf-8")

    dlist = []
    for d in dirs.values():
        exts = d.pop("exts")
        d["mtime"] = __import__("datetime").datetime.fromtimestamp(
            d.pop("mtime_ns") / 1e9).isoformat(timespec="seconds")
        d["top_exts"] = ", ".join(f"{k}×{v}" for k, v in exts.most_common(6))
        dlist.append(d)
    dlist.sort(key=lambda d: d["rel"].lower())
    ddoc = {"tool": "rf3_scope_surface/1.0", "dir_count": len(dlist),
            "dirs": dlist}
    Path(a.dirs_out).write_text(json.dumps(ddoc, ensure_ascii=False, indent=2),
                                encoding="utf-8")
    print(f"scope: {len(surface)} loose files, {len(dlist)} directory units")


if __name__ == "__main__":
    main()
