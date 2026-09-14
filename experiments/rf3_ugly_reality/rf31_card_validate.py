#!/usr/bin/env python3
"""RF-3.1 Evidence Card validator (T3 arithmetic + T2 provenance gates).

Mechanically enforces RF-3.1-TRUST-REPAIR-CONTRACT §5/§6 against card-data.json
(+ the rendered HTML). Any failed invariant -> exit 1: the card is NOT published
until the data is fixed and this passes. Deterministic; zero model calls.

Usage:
  rf31_card_validate.py --data card-data.json --html evidence-card.html
                        --manifest manifest.json --prescan prescan.json
                        [--plan plan.json --names names.json
                         --exec exec.json --verify verify.json] [--audit audit.json]

card-data.json schema (frozen, contract §6):
  counts: {total_files, total_bytes, inspected, sealed_sensitive, bucket_rename,
           bucket_keep, bucket_uncertain, b3_individual, b3_in_units,
           bucket_not_inferable[, proposed, executed, verified, skipped]}
  buckets: {b1_rename: [{id, rel, proposed, reason, fields{k:{value,provenance,
           evidence,corroboration?}}}], b1_keep/b2/b3: [{id, rel, reason}],
           b3_units: [{rel, member_count, reason}]}
  relationships: [{a, b, type, provenance, evidence, corroboration}]
"""

import argparse
import json
import re
import sys
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
PROVENANCES = {"OBSERVED", "INFERRED", "UNKNOWN"}
REQUIRED_COUNT_KEYS = ["total_files", "inspected", "sealed_sensitive",
                       "bucket_rename", "bucket_keep", "bucket_uncertain",
                       "bucket_not_inferable"]
MOVE_COUNT_KEYS = ["proposed", "executed", "verified", "skipped"]


def load(p):
    return json.loads(Path(p).read_text(encoding="utf-8"))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", required=True)
    ap.add_argument("--html", required=True)
    ap.add_argument("--manifest", required=True)
    ap.add_argument("--prescan", required=True)
    ap.add_argument("--plan")
    ap.add_argument("--names")
    ap.add_argument("--exec")
    ap.add_argument("--verify")
    ap.add_argument("--audit")
    a = ap.parse_args()
    errors = []

    def err(msg):
        errors.append(msg)

    data, man, ps = load(a.data), load(a.manifest), load(a.prescan)
    counts, buckets = data["counts"], data["buckets"]
    man_ids = {e["id"] for e in man["files"]}
    B = buckets

    # 1. totals vs manifest
    if counts["total_files"] != man["file_count"]:
        err(f"total_files {counts['total_files']} != manifest {man['file_count']}")
    if counts.get("total_bytes") not in (None, man["total_bytes"]):
        err(f"total_bytes {counts.get('total_bytes')} != manifest {man['total_bytes']}")

    # 2. exclusive coverage of every manifest file
    rows = [("b1_rename", B["b1_rename"]), ("b1_keep", B["b1_keep"]),
            ("b2", B["b2"]), ("b3", B["b3"])]
    seen = {}
    for name, arr in rows:
        for r in arr:
            if r["id"] in seen:
                err(f"id {r['id']} in both {seen[r['id']]} and {name}")
            seen[r["id"]] = name
    missing = man_ids - set(seen)
    unit_member_ids = set()
    unit_prefixes = [(u, u["rel"].rstrip("/") + "/") for u in B["b3_units"]]
    for e in man["files"]:
        for u, pref in unit_prefixes:
            if e["rel"].startswith(pref):
                unit_member_ids.add(e["id"])
                break
    overlap = set(seen) & unit_member_ids
    if overlap:
        err(f"{len(overlap)} ids both individually bucketed and inside a sealed unit "
            f"(e.g. {sorted(overlap)[:5]})")
    missing -= unit_member_ids
    if missing:
        err(f"{len(missing)} manifest ids not covered by any bucket "
            f"(e.g. {sorted(missing)[:5]})")
    unknown_ids = set(seen) - man_ids
    if unknown_ids:
        err(f"{len(unknown_ids)} bucket ids not in manifest (e.g. {sorted(unknown_ids)[:5]})")
    for u, _ in unit_prefixes:
        members = sum(1 for e in man["files"]
                      if e["rel"].startswith(u["rel"].rstrip("/") + "/"))
        if u["member_count"] != members:
            err(f"unit '{u['rel']}' member_count={u['member_count']} != manifest {members}")
    if len(seen) + len(unit_member_ids) != man["file_count"]:
        err(f"coverage {len(seen)} rows + {len(unit_member_ids)} unit members != "
            f"{man['file_count']} manifest files")

    # 3. counts equal rows; derived counts consistent
    for key, name, arr in [("bucket_rename", "b1_rename", B["b1_rename"]),
                           ("bucket_keep", "b1_keep", B["b1_keep"]),
                           ("bucket_uncertain", "b2", B["b2"]),
                           ("b3_individual", "b3", B["b3"])]:
        if counts[key] != len(arr):
            err(f"counts.{key}={counts[key]} != {len(arr)} {name} rows")
    if counts["b3_in_units"] != len(unit_member_ids):
        err(f"counts.b3_in_units={counts['b3_in_units']} != unit members {len(unit_member_ids)}")
    if counts["bucket_not_inferable"] != counts["b3_individual"] + counts["b3_in_units"]:
        err("bucket_not_inferable != b3_individual + b3_in_units")
    if counts["inspected"] != counts["total_files"] - counts["b3_in_units"]:
        err("inspected != total_files - b3_in_units")

    # 4. sealed ids from prescan must be bucketed B3 and counted
    sealed_ids = {s["id"] for s in ps["sealed"]}
    if counts["sealed_sensitive"] != len(sealed_ids):
        err(f"counts.sealed_sensitive={counts['sealed_sensitive']} != "
            f"prescan sealed {len(sealed_ids)}")
    b3_ids = {r["id"] for r in B["b3"]}
    if not sealed_ids <= b3_ids:
        err(f"{len(sealed_ids - b3_ids)} sealed ids not in b3 "
            f"(e.g. {sorted(sealed_ids - b3_ids)[:5]})")
    for name, arr in rows:
        for r in arr:
            if not (r.get("reason") or "").strip():
                err(f"{name} row {r['id']} has empty reason")

    # 5. T2 gate on every B1 rename field
    for r in B["b1_rename"]:
        fields = r.get("fields") or {}
        if not fields:
            err(f"b1_rename {r['id']}: no semantic fields")
        for k, f in fields.items():
            prov = f.get("provenance")
            if prov not in PROVENANCES:
                err(f"b1_rename {r['id']} field '{k}': bad provenance {prov!r}")
                continue
            if prov == "UNKNOWN":
                err(f"b1_rename {r['id']} field '{k}': UNKNOWN cannot support B1 (-> B2)")
            if not (f.get("evidence") or "").strip():
                err(f"b1_rename {r['id']} field '{k}': empty evidence")
            if prov == "INFERRED" and not (f.get("corroboration") or "").strip():
                err(f"b1_rename {r['id']} field '{k}': INFERRED without corroboration")
        prop, old = r.get("proposed") or "", Path(r["rel"])
        if not prop:
            err(f"b1_rename {r['id']}: empty proposed name")
        elif Path(prop).suffix != old.suffix:
            err(f"b1_rename {r['id']}: extension changed "
                f"{old.suffix} -> {Path(prop).suffix}")

    # 6. relationship claims
    for rel in data.get("relationships", []):
        for side in ("a", "b"):
            if rel[side] not in man_ids:
                err(f"relationship {rel.get('type')}: id {rel[side]} not in manifest")
        prov = rel.get("provenance")
        if prov not in ("OBSERVED", "INFERRED"):
            err(f"relationship {rel.get('a')}->{rel.get('b')}: bad provenance {prov!r}")
        if not (rel.get("evidence") or "").strip():
            err(f"relationship {rel.get('a')}->{rel.get('b')}: empty evidence")
        if prov == "INFERRED" and not (rel.get("corroboration") or "").strip():
            err(f"relationship {rel.get('a')}->{rel.get('b')}: INFERRED without corroboration")
    rel_prov = data.get("relationship_provenance_counts") or {}
    if rel_prov:
        obs = sum(1 for r in data.get("relationships", []) if r["provenance"] == "OBSERVED")
        inf = sum(1 for r in data.get("relationships", []) if r["provenance"] == "INFERRED")
        if rel_prov.get("OBSERVED", obs) != obs or rel_prov.get("INFERRED", inf) != inf:
            err(f"relationship_provenance_counts {rel_prov} != actual OBSERVED {obs}/INFERRED {inf}")
        if counts.get("relationship_observed", obs) != obs:
            err(f"counts.relationship_observed != actual {obs}")
        if counts.get("relationship_inferred", inf) != inf:
            err(f"counts.relationship_inferred != actual {inf}")

    # 7. move phase consistency
    move_ran = bool(a.plan or a.names or a.exec or a.verify)
    if move_ran:
        plan, names, exe, ver = (load(a.plan), load(a.names), load(a.exec), load(a.verify))
        name_ids = [n["id"] for n in names]
        sample_ids = {s["id"] for s in plan["sample"]}
        b1_ids = {r["id"] for r in B["b1_rename"]}
        for k in MOVE_COUNT_KEYS:
            if k not in counts:
                err(f"move ran but counts.{k} missing")
        if counts.get("proposed") != len(names):
            err(f"counts.proposed={counts.get('proposed')} != {len(names)} proposal rows")
        if counts.get("executed") != exe["executed_count"]:
            err("counts.executed != execute log")
        if counts.get("verified") != ver["verified_count"]:
            err("counts.verified != verify result")
        if counts.get("skipped") != exe["skipped_count"]:
            err("counts.skipped != execute log")
        if not (counts.get("verified", 0) <= counts.get("executed", 0)
                <= counts.get("proposed", 0)):
            err("monotonicity violated: verified <= executed <= proposed")
        bad = [i for i in name_ids if i not in sample_ids]
        if bad:
            err(f"{len(bad)} proposal ids not in shadow plan: {bad[:5]}")
        outside_b1 = [i for i in name_ids if i not in b1_ids]
        if outside_b1:
            err(f"{len(outside_b1)} proposal ids not in b1_rename (B2/B3/sealed "
                f"never move): {outside_b1[:5]}")
        exec_ids = {o["id"] for o in exe["operations"] if o["status"] == "EXECUTED"}
        if not exec_ids <= set(name_ids):
            err("executed ids not a subset of proposals")

    # 8. audit ids (optional)
    if a.audit:
        audit = load(a.audit)
        entries = audit["entries"] if isinstance(audit, dict) else audit
        for e in entries:
            if e.get("id") not in man_ids:
                err(f"audit references unknown id {e.get('id')}")
            if "original" not in e or "post_audit" not in e:
                err(f"audit entry {e.get('id')} missing original/post_audit")

    # 9. HTML data-count spans equal the JSON
    html = Path(a.html).read_text(encoding="utf-8")
    keys = REQUIRED_COUNT_KEYS + (MOVE_COUNT_KEYS if move_ran else [])
    for k in keys:
        want = str(counts[k])
        span = re.search(rf'<span[^>]*data-count="{k}"[^>]*>\s*([^<]*?)\s*</span>', html)
        if span is None:
            err(f"html missing data-count span for '{k}'")
        elif span.group(1) != want:
            err(f"html data-count '{k}' shows '{span.group(1)}', data says '{want}'")

    if errors:
        print(f"CARD VALIDATION FAILED ({len(errors)} invariants):")
        for e in errors:
            print(f"  - {e}")
        sys.exit(1)
    print(f"CARD VALIDATION PASS ({len(keys)} count spans, "
          f"{len(seen)} bucket rows + {len(unit_member_ids)} unit members, "
          f"{len(data.get('relationships', []))} relationships)")


if __name__ == "__main__":
    main()
