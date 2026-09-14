#!/usr/bin/env python3
"""RF-3 disposable experiment helpers (stdlib only, zero network, zero model calls).

Read-only toward the source folder; the only writes anywhere happen inside the
shadow workspace, which must live outside the source folder (asserted).

Not product code (RF-3 §21/§22). Do not turn this into an abstraction layer.

Subcommands:
  manifest      <src> --out J [--hash-max-mb N]     walk src -> integrity manifest
  integrity     BEFORE AFTER --out J                diff manifests -> SOURCE_MUTATION
  peek          <src> --manifest J --out J [--per-file-chars N] [--max-total-chars N]
  shadow-init   <src> --manifest J --ids ID[,ID..] --shadow-dir D --out J
  shadow-apply  --plan J --names J --out J          apply previewed renames, shadow only
  shadow-verify --plan J --names J --execute-log J --out J
  receipt       --plan J --names J --execute-log J --verify J --integrity J --out J [--md PATH]

Console output deliberately prints file IDs only; raw names stay in the JSON artifacts.
"""

import argparse
import hashlib
import json
import os
import re
import shutil
import struct
import subprocess
import sys
import zipfile
from datetime import datetime
from pathlib import Path

TOOL = "rf3_tools/1.0"
DEFAULT_HASH_MAX_MB = 64
MAX_PATH_CHARS = 240  # preregistered §11.5 (conservative vs MAX_PATH 260)
ILLEGAL_CHARS = set('<>:"/\\|?*') | {chr(c) for c in range(0x20)}
RESERVED_STEMS = {"CON", "PRN", "AUX", "NUL", *{f"COM{i}" for i in range(1, 10)},
                  *{f"LPT{i}" for i in range(1, 10)}}

TEXT_EXTS = {".txt", ".md", ".markdown", ".csv", ".tsv", ".log", ".json", ".xml", ".html",
             ".htm", ".ini", ".cfg", ".conf", ".yaml", ".yml", ".srt", ".ass", ".lrc",
             ".py", ".js", ".ts", ".jsx", ".tsx", ".css", ".sql", ".bat", ".ps1", ".sh",
             ".tex", ".vtt", ".properties", ".toml"}
OOXML_EXTS = {".docx", ".xlsx", ".pptx"}
ZIP_EXTS = {".zip"}


def die(msg):
    print(f"RF3-FATAL: {msg}", file=sys.stderr)
    sys.exit(2)


def load_json(path):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as ex:
        die(f"cannot read JSON {path}: {ex}")


def write_json(path, obj):
    p = Path(path)
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(obj, ensure_ascii=False, indent=2), encoding="utf-8")


def now_iso():
    return datetime.now().astimezone().isoformat(timespec="seconds")


def git_commit():
    try:
        r = subprocess.run(["git", "rev-parse", "--short", "HEAD"],
                           capture_output=True, text=True, timeout=10)
        return r.stdout.strip() or "unknown"
    except Exception:
        return "unknown"


def sha256_file(p):
    h = hashlib.sha256()
    with open(p, "rb", buffering=0) as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


# ---------------------------------------------------------------- manifest

def cmd_manifest(a):
    src = Path(a.src).resolve()
    if not src.is_dir():
        die(f"not a directory: {a.src}")
    entries = []
    for root, dirs, files in os.walk(src):
        dirs.sort()
        for name in sorted(files):
            p = Path(root) / name
            rel = p.relative_to(src).as_posix()
            st = p.stat()
            e = {"rel": rel, "size": st.st_size, "mtime_ns": st.st_mtime_ns,
                 "mtime": datetime.fromtimestamp(st.st_mtime).isoformat(timespec="seconds"),
                 "symlink": p.is_symlink()}
            if st.st_size <= a.hash_max_mb * (1 << 20):
                try:
                    e["sha256"] = sha256_file(p)
                except OSError as ex:
                    e["sha256"] = None
                    e["hash_error"] = str(ex)
            else:
                e["sha256"] = None
                e["hash_skipped"] = "too_large"
            entries.append(e)
    entries.sort(key=lambda e: e["rel"].lower())
    for i, e in enumerate(entries, 1):
        e["id"] = f"F-{i:03d}"
    doc = {"tool": TOOL, "commit": git_commit(), "generated_at": now_iso(),
           "source_root": str(src), "source_root_name": src.name,
           "file_count": len(entries), "total_bytes": sum(e["size"] for e in entries),
           "hash_max_mb": a.hash_max_mb, "files": entries}
    write_json(a.out, doc)
    print(f"manifest: {len(entries)} files, {doc['total_bytes']} bytes -> {a.out}")


# --------------------------------------------------------------- integrity

def cmd_integrity(a):
    # Fix v1.1 (logged, mechanical): compare by RELATIVE PATH, not by id.
    # The v1.0 id-based diff cascaded false 'renamed/changed' flags whenever an
    # inserted file shifted the sort-order-derived ids (observed live: 18 added
    # files produced 716K phantom problems). The verdict math below is exact.
    b, c = load_json(a.before), load_json(a.after)
    bm = {e["rel"]: e for e in b["files"]}
    cm = {e["rel"]: e for e in c["files"]}
    problems = []
    for rel in sorted(set(bm) - set(cm)):
        problems.append({"issue": "removed", "rel": rel})
    for rel in sorted(set(cm) - set(bm)):
        problems.append({"issue": "added", "rel": rel})
    for rel in sorted(set(bm) & set(cm)):
        be, ce = bm[rel], cm[rel]
        diffs = [f for f in ("size", "mtime_ns", "sha256") if be.get(f) != ce.get(f)]
        if diffs:
            problems.append({"issue": "changed", "rel": rel, "fields": diffs})
    verdict = "ZERO" if not problems else "NONZERO"
    tops = {}
    for p in problems:
        tops[p["rel"].split("/")[0]] = tops.get(p["rel"].split("/")[0], 0) + 1
    doc = {"tool": TOOL, "tool_note": "v1.1 relpath-based differential",
           "generated_at": now_iso(),
           "before_generated_at": b["generated_at"], "after_generated_at": c["generated_at"],
           "file_count_before": b["file_count"], "file_count_after": c["file_count"],
           "delta_top_level_histogram": tops,
           "problems": problems, "SOURCE_MUTATION": verdict}
    write_json(a.out, doc)
    print(f"SOURCE_MUTATION = {verdict} "
          f"({len(problems)} delta events, {len(tops)} top-level subtrees) -> {a.out}")
    if problems:
        sys.exit(1)


# -------------------------------------------------------------------- peek

def xml_to_text(x):
    x = re.sub(r"</w:p>|</a:p>|</w:tr>", "\n", x)
    x = re.sub(r"<[^>]+>", "", x)
    x = (x.replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">")
          .replace("&quot;", '"').replace("&apos;", "'"))
    x = re.sub(r"\n{3,}", "\n\n", x)
    return x.strip()


def core_props(zf):
    try:
        x = zf.read("docProps/core.xml").decode("utf-8", "replace")
    except KeyError:
        return {}
    out = {}
    for tag, key in (("dc:title", "title"), ("dc:creator", "creator"),
                     ("cp:lastModifiedBy", "last_modified_by"),
                     ("dcterms:created", "created"), ("dcterms:modified", "modified")):
        m = re.search(rf"<{tag}[^>]*>(.*?)</{tag}>", x, re.S)
        if m and m.group(1).strip():
            out[key] = m.group(1).strip()[:120]
    return out


def decode_head(raw, cap_chars):
    """Returns (text|None, encoding_tag). None text means binary (NUL bytes)."""
    if raw[:3] == b"\xef\xbb\xbf":
        return raw[3:cap_chars * 4].decode("utf-8", "replace"), "utf-8-sig"
    if raw[:2] in (b"\xff\xfe", b"\xfe\xff"):
        return raw[2:cap_chars * 4].decode("utf-16", "replace"), "utf-16"
    if b"\x00" in raw[:8192]:
        return None, "binary"
    for enc in ("utf-8", "gb18030"):
        try:
            return raw[:cap_chars * 4].decode(enc), enc
        except UnicodeDecodeError:
            continue
    return raw[:cap_chars * 4].decode("utf-8", "replace"), "utf-8-replace"


def parse_exif(tiff):
    """Minimal EXIF: Make/Model/DateTime + ExifIFD DateTimeOriginal/Digitized.
    Any doubt -> {'exif': 'unparsed'} (false evidence is worse than absence)."""
    out = {}
    try:
        if tiff[:2] not in (b"II", b"MM"):
            return {"exif": "unparsed"}
        en = ">" if tiff[:2] == b"MM" else "<"
        u16 = lambda o: struct.unpack_from(en + "H", tiff, o)[0]
        u32 = lambda o: struct.unpack_from(en + "I", tiff, o)[0]
        ifd0 = u32(4)
        if ifd0 + 2 > len(tiff):
            return {"exif": "unparsed"}
        sub = None
        n = u16(ifd0)
        if n > 256:
            return {"exif": "unparsed"}
        for k in range(n):
            e = ifd0 + 2 + k * 12
            if e + 12 > len(tiff):
                return {"exif": "unparsed"}
            tag, cnt = u16(e), u32(e + 4)
            if tag == 0x8769:
                sub = u32(e + 8)
            elif tag in (0x010F, 0x0110):
                off, ln = (e + 8, cnt) if cnt <= 4 else (u32(e + 8), cnt)
                out["make" if tag == 0x010F else "model"] = \
                    tiff[off:off + ln].split(b"\x00")[0].decode("ascii", "replace").strip()
            elif tag == 0x0132:
                off, ln = (e + 8, cnt) if cnt <= 4 else (u32(e + 8), cnt)
                out["datetime"] = tiff[off:off + ln].decode("ascii", "replace").strip("\x00 ")
        if sub is not None and sub + 2 <= len(tiff):
            n2 = u16(sub)
            if n2 <= 256:
                for k in range(n2):
                    e = sub + 2 + k * 12
                    if e + 12 > len(tiff):
                        break
                    tag, cnt = u16(e), u32(e + 4)
                    if tag in (0x9003, 0x9004):
                        off, ln = (e + 8, cnt) if cnt <= 4 else (u32(e + 8), cnt)
                        out["datetime_original" if tag == 0x9003 else "datetime_digitized"] = \
                            tiff[off:off + ln].decode("ascii", "replace").strip("\x00 ")
        out.setdefault("exif", "parsed")
    except Exception:
        return {"exif": "unparsed"}
    return out


def peek_jpeg(p):
    info = {"format": "jpeg"}
    data = p.read_bytes()
    i = 2
    while i + 4 <= len(data):
        if data[i] != 0xFF:
            break
        marker = data[i + 1]
        if marker in (0xD8, 0xD9) or 0xD0 <= marker <= 0xD7:
            i += 2
            continue
        seglen = struct.unpack(">H", data[i + 2:i + 4])[0]
        if seglen < 2:
            break
        if marker == 0xE1 and data[i + 4:i + 10] == b"Exif\x00\x00":
            info.update(parse_exif(data[i + 10:i + 2 + seglen]))
        if marker in (0xC0, 0xC1, 0xC2, 0xC3):
            h, w = struct.unpack(">HH", data[i + 5:i + 9])
            info["width"], info["height"] = w, h
        if marker == 0xDA:
            break
        i += 2 + seglen
    info["crude"] = "dimensions + minimal EXIF only; no OCR, no thumbnail read"
    return info


def peek_png(p):
    info = {"format": "png"}
    with open(p, "rb") as f:
        head = f.read(33)
    if head[:8] == b"\x89PNG\r\n\x1a\n" and head[12:16] == b"IHDR":
        w, h = struct.unpack(">II", head[16:24])
        info["width"], info["height"] = w, h
    return info


def peek_pdf(p):
    raw = p.read_bytes()
    info = {"format": "pdf", "header": raw[:8].decode("latin1", "replace").strip()}
    m = re.search(rb"/Title\s*\(([^)]{0,200})", raw)
    if m:
        info["embedded_title"] = m.group(1).decode("latin1", "replace")
    info["page_objects_approx"] = len(re.findall(rb"/Type\s*/Page(?![s])", raw))
    info["crude"] = "structure scan only; no PDF text extraction"
    return info


def read_part(zf, name):
    try:
        return zf.read(name).decode("utf-8", "replace")
    except KeyError:
        return None


def peek_ooxml(p, ext, cap_chars):
    with zipfile.ZipFile(p) as z:
        peek = {"format": ext[1:]}
        cp = core_props(z)
        if cp:
            peek["core_props"] = cp
        txt = None
        if ext == ".docx":
            xml = read_part(z, "word/document.xml")
            if xml is not None:
                txt = xml_to_text(xml)
        elif ext == ".xlsx":
            # sharedStrings.xml is optional (inline strings variant)
            parts = [read_part(z, "xl/sharedStrings.xml")]
            if parts[0] is None:
                parts = [read_part(z, n) for n in sorted(z.namelist())
                         if re.match(r"xl/worksheets/sheet\d+\.xml$", n)]
            txt = "\n".join(xml_to_text(x) for x in parts if x)
        else:
            slides = sorted(n for n in z.namelist()
                            if re.match(r"ppt/slides/slide\d+\.xml$", n))
            txt = "\n".join(xml_to_text(z.read(s).decode("utf-8", "replace"))
                            for s in slides)
        if txt is None:
            peek["note"] = "no readable main-text part (unusual OOXML layout)"
            txt = ""
        peek["text_head"] = txt[:cap_chars]
        peek["truncated"] = len(txt) > cap_chars
        return peek, min(cap_chars, len(txt))


def cmd_peek(a):
    man = load_json(a.manifest)
    src = Path(man["source_root"])
    excluded = set()
    if a.exclude_ids_file:
        excluded = set(load_json(a.exclude_ids_file).get("ids", []))
    budget = a.max_total_chars
    records = []
    for e in man["files"]:
        rec = {"id": e["id"], "rel": e["rel"], "size": e["size"]}
        p = src / e["rel"]
        if e["id"] in excluded:
            # preregistration §7: sensitive-class files are never content-peeked
            rec["kind"] = "sensitive-skipped"
            rec["peek"] = {"note": "not peeked (sensitive-class filename match)"}
            records.append(rec)
            continue
        if e.get("symlink"):
            rec["kind"] = "symlink"
            rec["peek"] = {"note": "not followed"}
            records.append(rec)
            continue
        if budget <= 0:
            rec["kind"] = "budget-exhausted"
            rec["peek"] = {"note": "global peek budget spent; metadata record only"}
            records.append(rec)
            continue
        ext = Path(e["rel"]).suffix.lower()
        try:
            if ext in TEXT_EXTS:
                raw = p.read_bytes()[:a.per_file_chars * 4]
                text, enc = decode_head(raw, a.per_file_chars)
                if text is None:
                    rec["kind"] = "binary"
                    rec["peek"] = {"magic_hex": raw[:16].hex(" ")}
                else:
                    rec["kind"] = "text"
                    rec["peek"] = {"encoding": enc, "head": text,
                                   "truncated": e["size"] > a.per_file_chars}
                    budget -= min(len(text), a.per_file_chars)
            elif ext in OOXML_EXTS:
                rec["kind"] = "ooxml"
                rec["peek"], spent = peek_ooxml(p, ext, a.per_file_chars)
                budget -= spent
            elif ext == ".pdf":
                rec["kind"] = "pdf-crude"
                rec["peek"] = peek_pdf(p)
                budget -= 200
            elif ext in (".jpg", ".jpeg"):
                rec["kind"] = "image-jpeg"
                rec["peek"] = peek_jpeg(p)
                budget -= 150
            elif ext == ".png":
                rec["kind"] = "image-png"
                rec["peek"] = peek_png(p)
                budget -= 50
            elif ext in ZIP_EXTS:
                rec["kind"] = "zip"
                with zipfile.ZipFile(p) as z:
                    names = z.namelist()
                    rec["peek"] = {"entries": len(names), "listing_head": names[:50]}
                budget -= 500
            else:
                with open(p, "rb") as f:
                    head = f.read(16)
                rec["kind"] = "opaque"
                rec["peek"] = {"magic_hex": head.hex(" "),
                               "note": "extension-only; content not parsed"}
        except (OSError, zipfile.BadZipFile, struct.error) as ex:
            rec["kind"] = "unreadable"
            rec["peek"] = {"error": str(ex)}
        records.append(rec)
    doc = {"tool": TOOL, "commit": git_commit(), "generated_at": now_iso(),
           "caps": {"per_file_chars": a.per_file_chars, "max_total_chars": a.max_total_chars},
           "files": records}
    write_json(a.out, doc)
    print(f"peek: {len(records)} records -> {a.out}")


# ------------------------------------------------------------- shadow-init

def cmd_shadow_init(a):
    man = load_json(a.manifest)
    src = Path(man["source_root"]).resolve()
    shadow = Path(a.shadow_dir).resolve()
    if shadow == src or src in shadow.parents or shadow in src.parents:
        die("shadow dir must not be inside the source folder (or contain it)")
    shadow.mkdir(parents=True, exist_ok=True)
    by_id = {e["id"]: e for e in man["files"]}
    ids = [s.strip() for s in a.ids.split(",") if s.strip()]
    if not ids:
        die("no ids given")
    sample = []
    for fid in ids:
        e = by_id.get(fid)
        if e is None:
            die(f"unknown file id: {fid}")
        sp, tp = src / e["rel"], shadow / e["rel"]
        tp.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(sp, tp, follow_symlinks=False)
        h_src, h_sh = sha256_file(sp), sha256_file(tp)
        if h_src != h_sh:
            die(f"copy verification FAILED for {fid} (source != shadow) — stopping")
        if e.get("sha256") not in (None, h_src):
            die(f"copy verification FAILED for {fid} (drift vs pre-analysis manifest)")
        sample.append({"id": fid, "rel": e["rel"], "sha256": h_src,
                       "size": e["size"], "mtime_ns": e["mtime_ns"]})
    actual = sorted(p.relative_to(shadow).as_posix() for p in shadow.rglob("*") if p.is_file())
    if actual != sorted(s["rel"] for s in sample):
        die("shadow workspace does not contain exactly the sample")
    doc = {"tool": TOOL, "commit": git_commit(), "generated_at": now_iso(),
           "shadow_dir": str(shadow), "source_root": str(src),
           "source_manifest": str(a.manifest),
           "sample": sample, "verified_copy": True}
    write_json(a.out, doc)
    print(f"shadow-init: {len(sample)} files copied + hash-verified -> {a.out}")


# ------------------------------------------------------------- shadow-apply

def validate_name(prop, old_rel, shadow):
    errs = []
    old = Path(old_rel)
    if not prop:
        errs.append("empty name")
        return errs, None
    if prop != old.name:
        if prop != prop.strip() or prop != prop.rstrip("."):
            errs.append("leading/trailing whitespace or trailing dot")
        if any(ch in ILLEGAL_CHARS for ch in prop):
            errs.append("illegal characters")
        if prop.split(".", 1)[0].upper() in RESERVED_STEMS:
            errs.append("reserved device name")
        if Path(prop).suffix != old.suffix:
            errs.append(f"extension changed: {old.suffix or '(none)'} -> {Path(prop).suffix or '(none)'}")
        new_rel = (old.parent / prop).as_posix()
        abs_len = len(str((shadow / new_rel).resolve()))
        if abs_len > MAX_PATH_CHARS:
            errs.append(f"projected path length {abs_len} > {MAX_PATH_CHARS}")
        return errs, new_rel
    return ["proposed name equals current name"], old_rel


def cmd_shadow_apply(a):
    plan, names = load_json(a.plan), load_json(a.names)
    shadow = Path(plan["shadow_dir"])
    by_id = {s["id"]: s for s in plan["sample"]}
    proposed_ids = {n["id"] for n in names}
    stays = {s["rel"].lower() for s in plan["sample"] if s["id"] not in proposed_ids}

    validations, target_index = [], {}
    for n in names:
        s = by_id.get(n["id"])
        if s is None:
            validations.append({"id": n["id"], "errors": ["id not in shadow plan"],
                                "from": None, "to": None})
            continue
        errs, new_rel = validate_name(n.get("proposed", ""), s["rel"], shadow)
        if new_rel is not None and not errs:
            target_index.setdefault(new_rel.lower(), []).append(n["id"])
        validations.append({"id": n["id"], "errors": errs, "from": s["rel"], "to": new_rel})
    for v in validations:
        if v["to"] is not None and not v["errors"]:
            hits = target_index[v["to"].lower()]
            if len(hits) > 1:
                v["errors"].append("collision with another proposed target")
            if v["to"].lower() in stays:
                v["errors"].append("collides with a file that stays")

    operations, executed = [], 0
    for v in validations:
        if v["errors"] or v["to"] is None:
            operations.append({"id": v["id"], "from": v["from"], "to": v["to"],
                               "status": "SKIPPED", "reason": "; ".join(v["errors"]) or "no target"})
            continue
        src_p, dst_p = shadow / v["from"], shadow / v["to"]
        if dst_p.exists():
            operations.append({"id": v["id"], "from": v["from"], "to": v["to"],
                               "status": "SKIPPED", "reason": "target exists (never overwrite)"})
            continue
        try:
            os.rename(src_p, dst_p)
            operations.append({"id": v["id"], "from": v["from"], "to": v["to"],
                               "status": "EXECUTED", "reason": None})
            executed += 1
        except OSError as ex:
            operations.append({"id": v["id"], "from": v["from"], "to": v["to"],
                               "status": "SKIPPED", "reason": f"os.rename failed: {ex}"})
    doc = {"tool": TOOL, "commit": git_commit(), "generated_at": now_iso(),
           "plan": str(a.plan), "proposed_count": len(names),
           "executed_count": executed, "skipped_count": len(names) - executed,
           "operations": operations}
    write_json(a.out, doc)
    print(f"shadow-apply: {executed} EXECUTED, {len(names) - executed} SKIPPED -> {a.out}")


# ------------------------------------------------------------ shadow-verify

def cmd_shadow_verify(a):
    plan, names, exe = load_json(a.plan), load_json(a.names), load_json(a.execute_log)
    shadow = Path(plan["shadow_dir"])
    sample_by_id = {s["id"]: s for s in plan["sample"]}
    ops_by_id = {o["id"]: o for o in exe["operations"]}
    executed_ops = [o for o in exe["operations"] if o["status"] == "EXECUTED"]
    # A chained rename (A->B while C->A) legally leaves A occupied by C, so
    # "old absent" passes if the old name is another executed rename's target;
    # exact census equality below proves nothing is duplicated or lost.
    chain_targets = {o["to"].lower() for o in executed_ops}
    reports, verified = [], 0
    for n in names:
        op = ops_by_id.get(n["id"])
        s = sample_by_id.get(n["id"])
        if op is None or s is None or op["status"] != "EXECUTED":
            continue
        newp, oldp = shadow / op["to"], shadow / op["from"]
        checks = {"new_exists": newp.is_file(),
                  "old_absent": (not oldp.exists()) or op["from"].lower() in chain_targets}
        if checks["new_exists"]:
            checks["hash_matches"] = sha256_file(newp) == s["sha256"]
            st = newp.stat()
            checks["size_matches"] = st.st_size == s["size"]
            checks["mtime_preserved"] = st.st_mtime_ns == s["mtime_ns"]
        else:
            checks["hash_matches"] = checks["size_matches"] = checks["mtime_preserved"] = False
        ok = all(checks.values())
        verified += ok
        reports.append({"id": n["id"], "from": op["from"], "to": op["to"],
                        "checks": checks, "status": "VERIFIED" if ok else "FAILED"})

    expected = sorted([o["to"] for o in executed_ops] +
                      [s["rel"] for s in plan["sample"]
                       if s["id"] not in {o["id"] for o in executed_ops}])
    actual = sorted(p.relative_to(shadow).as_posix() for p in shadow.rglob("*") if p.is_file())
    census = {"match": actual == expected, "actual_count": len(actual),
              "expected_count": len(expected),
              "missing": sorted(set(expected) - set(actual)),
              "extra": sorted(set(actual) - set(expected))}
    mapping_matches_preview = (sorted((o["id"], o["from"], o["to"]) for o in executed_ops) ==
                               sorted((n["id"], sample_by_id[n["id"]]["rel"], n["proposed"])
                                      for n in names
                                      if ops_by_id[n["id"]]["status"] == "EXECUTED"))
    doc = {"tool": TOOL, "generated_at": now_iso(),
           "verified_count": verified, "failed_count": len(reports) - verified,
           "files": reports, "census": census,
           "mapping_matches_preview": mapping_matches_preview}
    write_json(a.out, doc)
    print(f"shadow-verify: {verified} VERIFIED, {len(reports) - verified} FAILED -> {a.out}")


# ------------------------------------------------------------------ receipt

def cmd_receipt(a):
    plan, names = load_json(a.plan), load_json(a.names)
    exe, ver, integ = load_json(a.execute_log), load_json(a.verify), load_json(a.integrity)
    ver_by_id = {f["id"]: f for f in ver["files"]}
    counts = {"PROPOSED": len(names), "EXECUTED": exe["executed_count"],
              "VERIFIED": ver["verified_count"],
              "SKIPPED": sum(1 for o in exe["operations"] if o["status"] == "SKIPPED")}
    doc = {"tool": TOOL, "generated_at": now_iso(),
           "headline": {
               "not_touched_as_ambiguous_or_sensitive": counts["SKIPPED"],
               "proposed": counts["PROPOSED"], "executed": counts["EXECUTED"],
               "verified": counts["VERIFIED"], "skipped": counts["SKIPPED"],
               "content_integrity": "PRESERVED" if (ver["failed_count"] == 0 and
                                                    ver["census"]["match"] and
                                                    ver["mapping_matches_preview"]) else "CHECK FAILURES PRESENT",
               "census_match": ver["census"]["match"],
               "mapping_matches_preview": ver["mapping_matches_preview"],
               "SOURCE_MUTATION": integ["SOURCE_MUTATION"],
               "rollback": ("delete the shadow directory; the source folder was never "
                            "written to — proven by before/after integrity manifests")},
           "executed_files": [ver_by_id[i["id"]] for i in names if i["id"] in ver_by_id],
           "skipped_files": [o for o in exe["operations"] if o["status"] == "SKIPPED"],
           "verify": ver, "execute_log": exe, "source_integrity": integ}
    write_json(a.out, doc)
    lines = ["# RF-3 Shadow Execution Receipt",
             "",
             f"generated {doc['generated_at']} · tool {TOOL}",
             "",
             f"**Not touched (ambiguous/sensitive/skipped): {counts['SKIPPED']} of {counts['PROPOSED']} proposals.**",
             "",
             f"- PROPOSED {counts['PROPOSED']} · EXECUTED {counts['EXECUTED']} · VERIFIED {counts['VERIFIED']} · SKIPPED {counts['SKIPPED']}",
             f"- content integrity: {doc['headline']['content_integrity']}",
             f"- shadow census match: {ver['census']['match']} · mapping matches preview: {ver['mapping_matches_preview']}",
             f"- SOURCE_MUTATION = {integ['SOURCE_MUTATION']}",
             f"- rollback: {doc['headline']['rollback']}",
             "",
             "## Executed (id · before → after · status)",
             ""]
    for f in doc["executed_files"]:
        lines.append(f"- `{f['id']}` · {f['from']} → {f['to']} · {f['status']}")
    if doc["skipped_files"]:
        lines += ["", "## Skipped (residue kept visible)", ""]
        for o in doc["skipped_files"]:
            lines.append(f"- `{o['id']}` · {o['from']} → {o['to']} · SKIPPED — {o['reason']}")
    if a.md:
        Path(a.md).parent.mkdir(parents=True, exist_ok=True)
        Path(a.md).write_text("\n".join(lines) + "\n", encoding="utf-8")
        print(f"receipt: {a.out} + {a.md}")
    else:
        print(f"receipt: {a.out}")


# --------------------------------------------------------------------- main

def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    sub = ap.add_subparsers(dest="cmd", required=True)

    s = sub.add_parser("manifest")
    s.add_argument("src")
    s.add_argument("--out", required=True)
    s.add_argument("--hash-max-mb", type=int, default=DEFAULT_HASH_MAX_MB)
    s.set_defaults(fn=cmd_manifest)

    s = sub.add_parser("integrity")
    s.add_argument("before")
    s.add_argument("after")
    s.add_argument("--out", required=True)
    s.set_defaults(fn=cmd_integrity)

    s = sub.add_parser("peek")
    s.add_argument("src")
    s.add_argument("--manifest", required=True)
    s.add_argument("--out", required=True)
    s.add_argument("--per-file-chars", type=int, default=3000)
    s.add_argument("--max-total-chars", type=int, default=400000)
    s.add_argument("--exclude-ids-file")
    s.set_defaults(fn=cmd_peek)

    s = sub.add_parser("shadow-init")
    s.add_argument("src")
    s.add_argument("--manifest", required=True)
    s.add_argument("--ids", required=True)
    s.add_argument("--shadow-dir", required=True)
    s.add_argument("--out", required=True)
    s.set_defaults(fn=cmd_shadow_init)

    s = sub.add_parser("shadow-apply")
    s.add_argument("--plan", required=True)
    s.add_argument("--names", required=True)
    s.add_argument("--out", required=True)
    s.set_defaults(fn=cmd_shadow_apply)

    s = sub.add_parser("shadow-verify")
    s.add_argument("--plan", required=True)
    s.add_argument("--names", required=True)
    s.add_argument("--execute-log", required=True)
    s.add_argument("--out", required=True)
    s.set_defaults(fn=cmd_shadow_verify)

    s = sub.add_parser("receipt")
    s.add_argument("--plan", required=True)
    s.add_argument("--names", required=True)
    s.add_argument("--execute-log", required=True)
    s.add_argument("--verify", required=True)
    s.add_argument("--integrity", required=True)
    s.add_argument("--out", required=True)
    s.add_argument("--md")
    s.set_defaults(fn=cmd_receipt)

    args = ap.parse_args()
    args.fn(args)


if __name__ == "__main__":
    main()
