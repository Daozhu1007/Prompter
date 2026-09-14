#!/usr/bin/env python3
"""RF-3.1 trust-repair helpers (stdlib only, zero network, zero model calls).

Implements the four RF-3.1 trust repairs mechanically, per
docs/refounding/RF-3.1-TRUST-REPAIR-CONTRACT.md (frozen before held-out access):

  T1  prescan   — Stage A deterministic sensitivity gate: filename screen +
                  bounded local content scan; uncertainty -> sealed.
                  Records reason categories only, never matched values.
  T1  peek31    — RF-3 peekers reused unchanged; text files gain a last-1000-char
                  tail view; sealed ids are never read.
  -   titles    — mechanical first-heading table for text records (See aid).
  -   dupes     — SHA-256 duplicate groups from a manifest (See aid).
  T4  attribute — classify source deltas: PROMPTER / ENVIRONMENT / UNKNOWN.
                  PROMPTER_MUTATION = ZERO is the hard requirement.
  -   log       — append an entry to the experiment action log (T4 evidence).
  -   apply31   — shadow apply with subdir-move support (grouping preview);
                  same preregistered pre-checks as RF-3 shadow-apply.

Not product code. Disposable. Reads-only toward any source folder; writes only
under paths the caller passes (shadow/output under .rf3-local/rf31/).
"""

import argparse
import json
import os
import re
import shlex
import struct
import sys
import zipfile
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import rf3_tools as r3  # reuse the frozen RF-3 peekers/manifest logic unchanged

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

TOOL = "rf31_trust_tools/1.0"
TEXT_EXTS = r3.TEXT_EXTS
HEAD_CHARS_DEFAULT = 3000
TAIL_CHARS_DEFAULT = 1000
SCAN_HEAD_BYTES = 64 * 1024
SCAN_TAIL_BYTES = 16 * 1024

# ---- T1 frozen pattern lists (RF-3.1-TRUST-REPAIR-CONTRACT §4) ----------------
# Filename screen = RF-3 §7 list (imported) + credential-artifact shapes.
ARTIFACT_NAME_PATTERNS = [
    ("artifact-env", r"(^|/)\.env($|[\./])|(^|/)\.env"),
    ("artifact-keyfile", r"(^|/)(id_rsa|id_ed25519|id_ecdsa)(\.|$)"),
    ("artifact-keyext", r"\.(pem|key|pfx|p12|kdbx|keystore|htpasswd|csc|asc)$"),
    ("artifact-credentials", r"credentials|service[-_]?account"),
    ("artifact-recovery", r"recovery|恢复码|恢复代码"),
]

# Content scan pattern ids (values never recorded; ids only).
CONTENT_PATTERNS = [
    ("pem-private-key", re.compile(r"-----BEGIN [A-Z0-9 ]*PRIVATE KEY( BLOCK)?-----")),
    ("provider-token", re.compile(
        r"\b(?:sk-[A-Za-z0-9]{16,}|gh[pousr]_[A-Za-z0-9]{20,}"
        r"|github_pat_[A-Za-z0-9_]{15,}|AKIA[0-9A-Z]{16}"
        r"|xox[baprs]-[A-Za-z0-9-]{10,}|AIza[0-9A-Za-z_\-]{30,}"
        r"|glpat-[A-Za-z0-9_\-]{15,})\b")),
    ("jwt", re.compile(r"\beyJ[A-Za-z0-9_\-]{8,}\.[A-Za-z0-9_\-]{8,}\.[A-Za-z0-9_\-]{8,}\b")),
    ("id-secret-pair", re.compile(r"\b[0-9a-f]{16,32}\.[A-Za-z0-9]{12,32}\b")),
    ("key-assignment", re.compile(
        r"(?i)\b(api[_-]?key|apikey|secret|token|password|passwd|pwd|access[_-]?key)"
        r"\b[\"']?\s*[:=]\s*[\"']?[A-Za-z0-9+/_\-.]{12,}")),
    ("recovery-codes", re.compile(r"(?i)recovery\s*codes?")),
]


def die(msg):
    print(f"RF31-FATAL: {msg}", file=sys.stderr)
    sys.exit(2)


def log_action(path, argv):
    if not path:
        return
    p = Path(path)
    p.parent.mkdir(parents=True, exist_ok=True)
    entry = json.dumps({"ts": r3.now_iso(), "argv": list(argv)}, ensure_ascii=False)
    with open(p, "a", encoding="utf-8") as f:
        f.write(entry + "\n")


# ---------------------------------------------------------------- T1: prescan

def decode_strict_or_none(raw):
    """Strict-decode a bounded slice; trim up to 3 trailing bytes (slice may cut
    a multibyte char). Returns (text, enc) or (None, None) if undecodable."""
    for enc in ("utf-8", "gb18030"):
        for trim in range(4):
            try:
                return raw[:len(raw) - trim or None].decode(enc), enc
            except UnicodeDecodeError:
                continue
        # utf-8 BOM / utf-16 handled by caller before this
    return None, None


def scan_text_sample(raw):
    """Returns (reasons, scanned_flag). reasons = pattern ids that matched."""
    if raw[:3] == b"\xef\xbb\xbf":
        body, ok = raw[3:], True
        try:
            body = body.decode("utf-8")
        except UnicodeDecodeError:
            t, _ = decode_strict_or_none(raw[3:])
            ok = t is not None
            body = t if ok else None
        enc = "utf-8-sig"
    elif raw[:2] in (b"\xff\xfe", b"\xfe\xff"):
        body = raw[2:].decode("utf-16", "replace")
        enc = "utf-16"
        ok = True
    elif b"\x00" in raw[:8192]:
        return [], False  # binary: never deep-read anyway; opaque path
    else:
        body, ok = decode_strict_or_none(raw)
        enc = "strict"
    if not ok:
        return ["undecodable-text"], True
    reasons = []
    for pid, rx in CONTENT_PATTERNS:
        if rx.search(body):
            reasons.append(pid)
    return reasons, True


def cmd_prescan(a):
    man = r3.load_json(a.manifest)
    name_re = r3_re_name()
    sealed, scanned, binary_skipped = [], 0, 0
    for e in man["files"]:
        reasons = []
        m = name_re.search(e["rel"])
        if m:
            reasons.append("filename-pattern")
        ext = Path(e["rel"]).suffix.lower()
        if not reasons and ext in TEXT_EXTS and not e.get("symlink"):
            p = Path(man["source_root"]) / e["rel"]
            try:
                raw = p.read_bytes()
            except OSError:
                raw = b""
            sample = raw[:SCAN_HEAD_BYTES]
            if len(raw) > SCAN_HEAD_BYTES:
                sample += b"\n" + raw[-SCAN_TAIL_BYTES:]
            found, scanned_flag = scan_text_sample(sample)
            if scanned_flag:
                scanned += 1
                reasons.extend(found)
            else:
                binary_skipped += 1
        if reasons:
            sealed.append({"id": e["id"], "rel": e["rel"],
                           "reasons": sorted(set(reasons))})
    doc = {"tool": TOOL, "contract": "RF-3.1 §4", "generated_at": r3.now_iso(),
           "manifest": str(a.manifest), "sealed_count": len(sealed),
           "text_files_scanned": scanned, "binary_skipped": binary_skipped,
           "sealed": sealed}
    r3.write_json(a.out, doc)
    if a.ids_out:
        r3.write_json(a.ids_out, {"ids": [s["id"] for s in sealed]})
    print(f"prescan: sealed {len(sealed)} / scanned {scanned} text files "
          f"(ids only) -> {a.out}")
    for s in sealed:
        print(f"  {s['id']}  [{'; '.join(s['reasons'])}]")


def r3_re_name():
    import rf3_see_aids as aids
    return re.compile(
        "|".join([*aids.SENSITIVE_PATTERNS, *[p for _, p in ARTIFACT_NAME_PATTERNS]]),
        re.IGNORECASE)


# ---------------------------------------------------------------- T1: peek31

def decode_tail(raw, head_enc):
    """Decode a tail slice with the head's encoding; strict attempts with
    boundary trim, then replacement. Returns last TAIL chars or ''. """
    if head_enc == "utf-8-sig":
        encs = ("utf-8",)
    elif head_enc == "utf-16":
        return raw[2 if raw[:2] in (b"\xff\xfe", b"\xfe\xff") else 0:] \
            .decode("utf-16", "replace")[-TAIL_CHARS_DEFAULT:]
    else:
        encs = ("utf-8", "gb18030")
    for enc in encs:
        for trim in range(4):
            try:
                return raw[:len(raw) - trim or None].decode(enc)[-TAIL_CHARS_DEFAULT:]
            except UnicodeDecodeError:
                continue
    return raw.decode("utf-8", "replace")[-TAIL_CHARS_DEFAULT:]


def cmd_peek31(a):
    man = r3.load_json(a.manifest)
    sealed_ids = {}
    if a.seal_file:
        for s in r3.load_json(a.seal_file)["sealed"]:
            sealed_ids[s["id"]] = s["reasons"]
    budget = a.max_total_chars
    records = []
    for e in man["files"]:
        rec = {"id": e["id"], "rel": e["rel"], "size": e["size"]}
        p = Path(man["source_root"]) / e["rel"]
        if e["id"] in sealed_ids:
            rec["kind"] = "sensitive-sealed"
            rec["peek"] = {"note": "sealed by Stage A prescan (T1); content never read",
                           "reasons": sealed_ids[e["id"]]}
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
                text, enc = r3.decode_head(raw, a.per_file_chars)
                if text is None:
                    rec["kind"] = "binary"
                    rec["peek"] = {"magic_hex": raw[:16].hex(" ")}
                else:
                    peek = {"encoding": enc, "head": text,
                            "truncated": e["size"] > len(raw)}
                    if peek["truncated"] and a.tail_chars > 0:
                        with open(p, "rb") as f:
                            f.seek(max(0, e["size"] - (a.tail_chars * 4 + 8)))
                            peek["tail"] = decode_tail(f.read(), enc)
                        peek["tail_chars"] = a.tail_chars
                    rec["kind"] = "text"
                    rec["peek"] = peek
                    budget -= min(len(text), a.per_file_chars) + min(
                        len(peek.get("tail", "")), a.tail_chars)
            elif ext in r3.OOXML_EXTS:
                rec["kind"] = "ooxml"
                rec["peek"], spent = r3.peek_ooxml(p, ext, a.per_file_chars)
                budget -= spent
            elif ext == ".pdf":
                rec["kind"] = "pdf-crude"
                rec["peek"] = r3.peek_pdf(p)
                budget -= 200
            elif ext in (".jpg", ".jpeg"):
                rec["kind"] = "image-jpeg"
                rec["peek"] = r3.peek_jpeg(p)
                budget -= 150
            elif ext == ".png":
                rec["kind"] = "image-png"
                rec["peek"] = r3.peek_png(p)
                budget -= 50
            elif ext in r3.ZIP_EXTS:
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
    doc = {"tool": TOOL, "commit": r3.git_commit(), "generated_at": r3.now_iso(),
           "caps": {"per_file_chars": a.per_file_chars, "tail_chars": a.tail_chars,
                    "max_total_chars": a.max_total_chars},
           "sealed_file": str(a.seal_file or ""), "files": records}
    r3.write_json(a.out, doc)
    print(f"peek31: {len(records)} records -> {a.out}")


# ------------------------------------------------------------------- titles

def cmd_titles(a):
    peek = r3.load_json(a.peek)
    man = r3.load_json(a.manifest)
    mtimes = {e["id"]: e["mtime"] for e in man["files"]}
    rows = []
    for r in peek["files"]:
        if r.get("kind") != "text":
            continue
        head = r["peek"].get("head", "")
        title = ""
        m = re.search(r"^#{1,6}\s+(.{1,160})\s*$", head, re.M)
        if m:
            title = m.group(1).strip()
        else:
            for line in head.splitlines():
                if line.strip():
                    title = line.strip()
                    break
        rows.append({"id": r["id"], "mtime": mtimes.get(r["id"], ""),
                     "size": r["size"], "rel": r["rel"], "title": title[:120]})
    if a.out:
        r3.write_json(a.out, {"tool": TOOL, "titles": rows})
    for t in rows:
        print(f"{t['id']}\t{t['mtime']}\t{t['size']}\t{t['rel']}\t{t['title']}")


# -------------------------------------------------------------------- dupes

def cmd_dupes(a):
    man = r3.load_json(a.manifest)
    groups = {}
    for e in man["files"]:
        if e["size"] > 0 and e.get("sha256"):
            groups.setdefault((e["size"], e["sha256"]), []).append(e)
    out = [{"size": k[0], "sha256": k[1], "members": v}
           for k, v in groups.items() if len(v) > 1]
    out.sort(key=lambda g: (-g["size"] * len(g["members"])))
    doc = {"tool": TOOL, "generated_at": r3.now_iso(),
           "group_count": len(out),
           "wasted_bytes": sum(g["size"] * (len(g["members"]) - 1) for g in out),
           "groups": [{"size": g["size"], "sha256": g["sha256"],
                       "member_ids": [m["id"] for m in g["members"]],
                       "member_rels": [m["rel"] for m in g["members"]]} for g in out]}
    r3.write_json(a.out, doc)
    print(f"dupes: {len(out)} groups, wasted {doc['wasted_bytes']} bytes "
          f"(ids only) -> {a.out}")


# --------------------------------------------------------------- T4: attribute

def cmd_attribute(a):
    before = r3.load_json(a.before)
    after = r3.load_json(a.after)
    src = Path(before["source_root"])
    logged_paths = set()
    if a.action_log and Path(a.action_log).exists():
        for line in Path(a.action_log).read_text(encoding="utf-8").splitlines():
            if not line.strip():
                continue
            entry = json.loads(line)
            for tok in entry.get("argv", []):
                tok = tok.strip('"')
                if not tok or tok.startswith("-"):
                    continue
                p = Path(tok)
                if not p.is_absolute():
                    continue
                logged_paths.add(os.path.normcase(str(p)))
    src_nc = os.path.normcase(str(src))

    def is_prompter(rel):
        """A logged path attributes PROMPTER only if the delta path sits at or
        under it, it lies inside the source, and it is not the source root (or
        an ancestor of it) — reading the source is logged too."""
        full = os.path.normcase(str(src / rel))
        for lp in logged_paths:
            if lp == src_nc or src_nc.startswith(lp.rstrip(os.sep) + os.sep):
                continue  # source root itself, or a parent of it: read-side only
            if full == lp or full.startswith(lp.rstrip(os.sep) + os.sep):
                return lp
        return None

    t0 = datetime.fromisoformat(before["generated_at"])
    t1 = datetime.fromisoformat(after["generated_at"])
    app_re = re.compile(a.app_owned) if a.app_owned else None

    bm = {e["rel"]: e for e in before["files"]}
    am = {e["rel"]: e for e in after["files"]}
    events = []
    for rel in sorted(set(bm) - set(am)):
        events.append({"issue": "removed", "rel": rel})
    for rel in sorted(set(am) - set(bm)):
        events.append({"issue": "added", "rel": rel, "mtime": am[rel]["mtime"]})
    for rel in sorted(set(bm) & set(am)):
        diffs = [f for f in ("size", "mtime_ns", "sha256")
                 if bm[rel].get(f) != am[rel].get(f)]
        if diffs:
            events.append({"issue": "changed", "rel": rel, "fields": diffs,
                           "mtime": am[rel]["mtime"]})
    for ev in events:
        lp = is_prompter(ev["rel"])
        if lp:
            ev["classification"] = "PROMPTER"
            ev["basis"] = f"action-log write path: {lp}"
        else:
            in_window = False
            mt = ev.get("mtime")
            if mt:
                ts = datetime.fromisoformat(mt)
                # rf3_tools writes naive local mtimes; window stamps are tz-aware
                if ts.tzinfo is None:
                    ts = ts.astimezone()
                in_window = t0 <= ts <= t1
            if app_re and app_re.search(ev["rel"]) and in_window:
                ev["classification"] = "ENVIRONMENT"
                ev["basis"] = ("matches app-owned subtree pattern; mtime in window"
                               if in_window else "app-owned pattern; mtime outside window")
            else:
                ev["classification"] = "UNKNOWN"
                ev["basis"] = (f"mtime={mt} in_window={in_window}; "
                               "no action-log write path; no app-ownership evidence")
    counts = {"PROMPTER": 0, "ENVIRONMENT": 0, "UNKNOWN": 0}
    for ev in events:
        counts[ev["classification"]] += 1
    doc = {"tool": TOOL, "contract": "RF-3.1 §7", "generated_at": r3.now_iso(),
           "window": [before["generated_at"], after["generated_at"]],
           "delta_count": len(events),
           "PROMPTER_MUTATION": "ZERO" if counts["PROMPTER"] == 0 else "NONZERO",
           "counts": counts, "events": events}
    r3.write_json(a.out, doc)
    print(f"attribute: {len(events)} deltas -> PROMPTER {counts['PROMPTER']} / "
          f"ENVIRONMENT {counts['ENVIRONMENT']} / UNKNOWN {counts['UNKNOWN']} -> {a.out}")
    if counts["PROMPTER"]:
        sys.exit(1)


# ------------------------------------------------------------- apply31/move

def validate_prop(prop, old_rel, shadow):
    """RF-3 §11 pre-checks; prop may contain '/' for a grouping move."""
    errs = []
    old = Path(old_rel)
    if not prop:
        return ["empty name"], None
    if prop == old.name:
        return ["proposed name equals current name"], old_rel
    if prop != prop.strip() or any(seg != seg.rstrip(".")
                                   for seg in prop.split("/")):
        errs.append("leading/trailing whitespace or trailing dot")
    for seg in prop.split("/"):
        if any(ch in seg for ch in r3.ILLEGAL_CHARS - {"/"}):
            errs.append(f"illegal characters in segment '{seg}'")
        if seg.split(".", 1)[0].upper() in r3.RESERVED_STEMS:
            errs.append(f"reserved device name in segment '{seg}'")
    if Path(prop).suffix != old.suffix:
        errs.append(f"extension changed: {old.suffix or '(none)'} -> "
                    f"{Path(prop).suffix or '(none)'}")
    new_rel = (old.parent / prop).as_posix()
    abs_len = len(str((shadow / new_rel).resolve()))
    if abs_len > r3.MAX_PATH_CHARS:
        errs.append(f"projected path length {abs_len} > {r3.MAX_PATH_CHARS}")
    return errs, new_rel


def cmd_apply31(a):
    plan, names = r3.load_json(a.plan), r3.load_json(a.names)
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
        errs, new_rel = validate_prop(n.get("proposed", ""), s["rel"], shadow)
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
                               "status": "SKIPPED",
                               "reason": "; ".join(v["errors"]) or "no target"})
            continue
        src_p, dst_p = shadow / v["from"], shadow / v["to"]
        if dst_p.exists():
            operations.append({"id": v["id"], "from": v["from"], "to": v["to"],
                               "status": "SKIPPED", "reason": "target exists (never overwrite)"})
            continue
        try:
            dst_p.parent.mkdir(parents=True, exist_ok=True)
            os.rename(src_p, dst_p)
            operations.append({"id": v["id"], "from": v["from"], "to": v["to"],
                               "status": "EXECUTED", "reason": None})
            executed += 1
        except OSError as ex:
            operations.append({"id": v["id"], "from": v["from"], "to": v["to"],
                               "status": "SKIPPED", "reason": f"os.rename failed: {ex}"})
    doc = {"tool": TOOL, "commit": r3.git_commit(), "generated_at": r3.now_iso(),
           "plan": str(a.plan), "proposed_count": len(names),
           "executed_count": executed, "skipped_count": len(names) - executed,
           "operations": operations}
    r3.write_json(a.out, doc)
    print(f"apply31: {executed} EXECUTED, {len(names) - executed} SKIPPED -> {a.out}")


# ------------------------------------------------------------- verify31

def cmd_verify31(a):
    """RF-3 §12 checks, with the preview mapping expressed as apply31 previews
    it: proposed is relative to the file's own directory (so grouping moves
    compare correctly — rf3 shadow-verify assumed full relpaths)."""
    import hashlib
    plan, names, exe = r3.load_json(a.plan), r3.load_json(a.names), r3.load_json(a.execute_log)
    shadow = Path(plan["shadow_dir"])
    sample_by_id = {s["id"]: s for s in plan["sample"]}
    ops_by_id = {o["id"]: o for o in exe["operations"]}
    executed_ops = [o for o in exe["operations"] if o["status"] == "EXECUTED"]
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
            h = hashlib.sha256()
            with open(newp, "rb", buffering=0) as f:
                for chunk in iter(lambda: f.read(1 << 20), b""):
                    h.update(chunk)
            checks["hash_matches"] = h.hexdigest() == s["sha256"]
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
    mapping_matches_preview = (
        sorted((o["id"], o["from"], o["to"]) for o in executed_ops) ==
        sorted((n["id"], sample_by_id[n["id"]]["rel"],
                (Path(sample_by_id[n["id"]]["rel"]).parent / n["proposed"]).as_posix())
               for n in names
               if ops_by_id[n["id"]]["status"] == "EXECUTED"))
    doc = {"tool": TOOL, "generated_at": r3.now_iso(),
           "verified_count": verified, "failed_count": len(reports) - verified,
           "files": reports, "census": census,
           "mapping_matches_preview": mapping_matches_preview}
    r3.write_json(a.out, doc)
    print(f"verify31: {verified} VERIFIED, {len(reports) - verified} FAILED -> {a.out}")


# --------------------------------------------------------------------- main

def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    sub = ap.add_subparsers(dest="cmd", required=True)

    s = sub.add_parser("log")
    s.add_argument("--action-log", required=True)
    s.add_argument("--argv", required=True,
                   help="full command line; stored shlex-split for attribution")
    s.set_defaults(fn=lambda a: log_action(a.action_log, shlex.split(a.argv)))

    s = sub.add_parser("prescan")
    s.add_argument("--manifest", required=True)
    s.add_argument("--out", required=True)
    s.add_argument("--ids-out")
    s.add_argument("--action-log")
    s.set_defaults(fn=wrap(cmd_prescan))

    s = sub.add_parser("peek31")
    s.add_argument("--manifest", required=True)
    s.add_argument("--seal-file")
    s.add_argument("--out", required=True)
    s.add_argument("--per-file-chars", type=int, default=HEAD_CHARS_DEFAULT)
    s.add_argument("--tail-chars", type=int, default=TAIL_CHARS_DEFAULT)
    s.add_argument("--max-total-chars", type=int, default=2_000_000)
    s.add_argument("--action-log")
    s.set_defaults(fn=wrap(cmd_peek31))

    s = sub.add_parser("titles")
    s.add_argument("--peek", required=True)
    s.add_argument("--manifest", required=True)
    s.add_argument("--out")
    s.add_argument("--action-log")
    s.set_defaults(fn=wrap(cmd_titles))

    s = sub.add_parser("dupes")
    s.add_argument("--manifest", required=True)
    s.add_argument("--out", required=True)
    s.add_argument("--action-log")
    s.set_defaults(fn=wrap(cmd_dupes))

    s = sub.add_parser("attribute")
    s.add_argument("--before", required=True)
    s.add_argument("--after", required=True)
    s.add_argument("--action-log", required=True)
    s.add_argument("--app-owned")
    s.add_argument("--out", required=True)
    s.add_argument("--log-self")
    s.set_defaults(fn=wrap(cmd_attribute))

    s = sub.add_parser("apply31")
    s.add_argument("--plan", required=True)
    s.add_argument("--names", required=True)
    s.add_argument("--out", required=True)
    s.add_argument("--action-log")
    s.set_defaults(fn=wrap(cmd_apply31))

    s = sub.add_parser("verify31")
    s.add_argument("--plan", required=True)
    s.add_argument("--names", required=True)
    s.add_argument("--execute-log", required=True)
    s.add_argument("--out", required=True)
    s.add_argument("--action-log")
    s.set_defaults(fn=wrap(cmd_verify31))

    args = ap.parse_args()
    args.fn(args)


def wrap(fn):
    def inner(a):
        if getattr(a, "action_log", None):
            log_action(a.action_log, sys.argv[1:])
        fn(a)
    return inner


if __name__ == "__main__":
    main()
