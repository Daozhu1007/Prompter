#!/usr/bin/env python3
"""RF-3 mechanical See-aids. No semantics: two pure-transform utilities.

1) screen  — apply the preregistered sensitive-class filename patterns
   (RF-3-PREREGISTRATION §7: credentials/keys/wallets, identity documents,
   medical, tax) to a manifest; prints the ids to exclude from peeking, and
   optionally writes the id list as JSON. A matched file is recorded, never
   content-peeked.
2) digest  — flatten peek.json into one line per file for bounded reading:
   id | rel | kind | size | extracted head (escaped, truncated).

Not product code. Disposable (RF-3 §21/§22).
"""

import argparse
import json
import re
import sys
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

# Preregistered classes only: credentials/keys/wallets, identity documents,
# medical, tax. Deliberately NOT matching invoices/statements (银行流水/发票) —
# those are ordinary B1 candidates the owner offered for inspection.
SENSITIVE_PATTERNS = [
    r"passwo?rd", r"passwd", r"secret", r"credential", r"api[_-]?key",
    r"private[_-]?key", r"keystore", r"\bwallet\b", r"seed[_ -]?phrase",
    r"助记词", r"密钥", r"密码", r"账号密码",
    r"身份证", r"id[_ -]?card", r"\bssn\b", r"户口", r"结婚证", r"毕业证", r"学位证",
    r"病历", r"处方", r"体检报告", r"诊断证明", r"medical[_ -]?record", r"prescription",
    r"报税", r"个税", r"纳税", r"税单", r"tax[_ -]?return", r"\bw2\b", r"\b1099\b",
]
SENSITIVE_RE = re.compile("|".join(SENSITIVE_PATTERNS), re.IGNORECASE)


def cmd_screen(a):
    man = json.loads(Path(a.manifest).read_text(encoding="utf-8"))
    hits = []
    for e in man["files"]:
        if SENSITIVE_RE.search(e["rel"]):
            hits.append(e)
    doc = {"tool": "rf3_see_aids/1.0", "patterns": SENSITIVE_PATTERNS,
           "matched_count": len(hits),
           "ids": [e["id"] for e in hits],
           "matched_rels": [e["rel"] for e in hits]}
    if a.out:
        Path(a.out).parent.mkdir(parents=True, exist_ok=True)
        Path(a.out).write_text(json.dumps(doc, ensure_ascii=False, indent=2),
                               encoding="utf-8")
    print(f"screen: {len(hits)} sensitive-class files (ids only):")
    for e in hits:
        print(f"  {e['id']}  ({Path(e['rel']).suffix.lower() or '(none)'}, {e['size']} bytes)")


def flat(s, cap):
    if s is None:
        return ""
    s = re.sub(r"\s+", " ", str(s)).strip()
    s = s.replace("\\", "\\\\").replace("\t", "\\t").replace("|", "\\|")
    return s[:cap]


def cmd_digest(a):
    peek = json.loads(Path(a.peek).read_text(encoding="utf-8"))
    for r in peek["files"]:
        p, kind = r.get("peek", {}), r.get("kind", "?")
        head = ""
        if kind == "text":
            head = flat(p.get("head"), a.cap)
        elif kind == "ooxml":
            bits = [flat(p.get("core_props", {}).get(k), 60)
                    for k in ("title", "creator", "created")]
            bits = [b for b in bits if b]
            head = "PROPS[" + " | ".join(bits) + "] " + flat(p.get("text_head"), a.cap)
        elif kind == "pdf-crude":
            head = f"pages~{p.get('page_objects_approx')} title={flat(p.get('embedded_title'), 60)}"
        elif kind == "image-jpeg":
            ex = " ".join(f"{k}={flat(p.get(k), 40)}" for k in
                          ("datetime_original", "datetime", "make", "model") if p.get(k))
            head = f"{p.get('width', '?')}x{p.get('height', '?')} {ex} {flat(p.get('crude'), 40)}"
        elif kind == "image-png":
            head = f"{p.get('width', '?')}x{p.get('height', '?')}"
        elif kind == "zip":
            head = f"entries={p.get('entries')} " + flat(", ".join(p.get("listing_head", [])), a.cap // 2)
        elif kind in ("binary", "opaque"):
            head = f"magic={p.get('magic_hex', '')}"
        elif kind == "sensitive-skipped":
            head = "not peeked (sensitive-class)"
        elif kind in ("unreadable", "symlink", "budget-exhausted"):
            head = flat(p.get("note") or p.get("error"), 80)
        t = "T" if p.get("truncated") else ""
        print(f"{r['id']}\t{kind}{t}\t{r['size']}\t{r['rel']}\t{head}")


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    sub = ap.add_subparsers(dest="cmd", required=True)

    s = sub.add_parser("screen")
    s.add_argument("--manifest", required=True)
    s.add_argument("--out")
    s.set_defaults(fn=cmd_screen)

    s = sub.add_parser("digest")
    s.add_argument("--peek", required=True)
    s.add_argument("--cap", type=int, default=220)
    s.set_defaults(fn=cmd_digest)

    a = ap.parse_args()
    a.fn(a)


if __name__ == "__main__":
    main()
