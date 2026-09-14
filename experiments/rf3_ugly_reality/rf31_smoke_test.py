#!/usr/bin/env python3
"""Smoke test for RF-3.1 trust repairs — throwaway fixtures in a temp dir.

Covers (per RF-3.1-TRUST-REPAIR-CONTRACT):
  T1 prescan: filename seals, content-pattern seals, undecodable->sealed,
     clean files spared, matched secret values never present in output
  T1 peek31: sealed records never read; text head+tail; opaque; ooxml
  titles/dupes: mechanical See-aids
  T4 attribute: ENVIRONMENT with app-owned evidence; UNKNOWN without it
     (never assumed external); PROMPTER detection via action log (exit 1)
  apply31: rename + subdir grouping move on shadow copies; rf3 verify passes
  T3 validator: PASS on consistent card; FAIL on count mismatch; FAIL on
     UNKNOWN-provenance B1 field; FAIL on INFERRED-without-corroboration
Prints SMOKE PASS / SMOKE FAIL, cleans up.
"""

import json
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

HERE = Path(__file__).resolve().parent
T31 = HERE / "rf31_trust_tools.py"
T3 = HERE / "rf31_card_validate.py"
R3 = HERE / "rf3_tools.py"
FAILURES = []
FAKE_TOKEN = "sk-ABCDEF1234567890qwerty"      # synthetic; only shape matters
FAKE_JWT = ("eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9."
            "eyJzdWIiOiIxMjM0NTY3ODkwIn0."
            "SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJVadQssw5c")


def check(name, cond, detail=""):
    if cond:
        print(f"  ok  {name}")
    else:
        FAILURES.append(name)
        print(f"  FAIL {name} {detail}")


def run(script, *argv, expect_rc=0):
    r = subprocess.run([sys.executable, str(script), *argv],
                       capture_output=True, text=True, encoding="utf-8")
    if r.returncode != expect_rc:
        print(f"  rc={r.returncode} (want {expect_rc}) for: {argv}\n"
              f"  stdout={r.stdout[-800:]}\n  stderr={r.stderr[-800:]}")
    return r


def load(p):
    return json.loads(Path(p).read_text(encoding="utf-8"))


def make_docx(path, title):
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("[Content_Types].xml",
                   '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org'
                   '/package/2006/content-types"><Default Extension="rels" '
                   'ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
                   '<Default Extension="xml" ContentType="application/xml"/></Types>')
        z.writestr("_rels/.rels",
                   '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats'
                   '.org/package/2006/relationships"><Relationship Id="rId1" '
                   'Target="/word/document.xml"/></Relationships>')
        z.writestr("docProps/core.xml",
                   '<?xml version="1.0"?><cp:coreProperties '
                   'xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/'
                   'core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/">'
                   f'<dc:title>{title}</dc:title></cp:coreProperties>')
        z.writestr("word/document.xml",
                   '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats'
                   '.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>'
                   f'{title}</w:t></w:r></w:p></w:body></w:document>')


def build_tree(src: Path):
    src.mkdir(parents=True)
    (src / "clean-note.md").write_text("# Clean Note\nnothing sensitive here\n",
                                       encoding="utf-8")
    (src / "config backup.txt").write_text(
        f"[settings]\napi_key = \"{FAKE_TOKEN}\"\n", encoding="utf-8")
    (src / "server.pem").write_text("not really a key but the name is enough\n",
                                    encoding="utf-8")
    (src / "undecodable.md").write_bytes(b"caf\xe9 broken bytes \xe9")
    (src / "jwt note.txt").write_text(f"token: {FAKE_JWT}\n", encoding="utf-8")
    (src / "recovery-doc.md").write_text("# backup\nyour recovery codes below\n",
                                         encoding="utf-8")
    (src / "long-note.md").write_text(
        "# Long Note\n" + ("filler line\n" * 2200) + "tail-marker-END\n",
        encoding="utf-8")
    (src / "sub").mkdir()
    (src / "sub" / "deep.md").write_text("# Deep Note\nshort body\n", encoding="utf-8")
    (src / "dup-a.txt").write_text("duplicate body\n", encoding="utf-8")
    (src / "dup-b.txt").write_text("duplicate body\n", encoding="utf-8")
    (src / "data.bin").write_bytes(bytes(range(32)) * 8)
    (src / "appstore").mkdir()
    (src / "appstore" / "db.txt").write_text("row1\n", encoding="utf-8")
    make_docx(src / "报告.docx", "季度报告")


def main():
    tmp = Path(tempfile.mkdtemp(prefix="rf31_smoke_"))
    src, out, shadow = tmp / "src", tmp / "out", tmp / "shadow31"
    out.mkdir()
    alog = out / "action-log.jsonl"
    build_tree(src)
    print(f"fixture tree at {tmp}")

    # ---------------- manifest + T1 prescan
    run(R3, "manifest", str(src), "--out", str(out / "m1.json"))
    m1 = load(out / "m1.json")
    check("manifest counted 13 files", m1["file_count"] == 13, str(m1["file_count"]))
    ids = {e["rel"]: e["id"] for e in m1["files"]}

    r = run(T31, "prescan", "--manifest", str(out / "m1.json"),
            "--out", str(out / "prescan.json"), "--ids-out", str(out / "seal-ids.json"),
            "--action-log", str(alog))
    ps = load(out / "prescan.json")
    sealed_rels = {s["rel"] for s in ps["sealed"]}
    expect_sealed = {"config backup.txt", "server.pem", "undecodable.md",
                     "jwt note.txt", "recovery-doc.md"}
    check("prescan sealed exactly the sensitive/undecodable set",
          sealed_rels == expect_sealed,
          f"got {sorted(sealed_rels)}")
    check("prescan spared clean files",
          not (sealed_rels & {"clean-note.md", "long-note.md", "sub/deep.md",
                              "dup-a.txt", "data.bin", "appstore/db.txt", "报告.docx"}))
    raw = (out / "prescan.json").read_text(encoding="utf-8")
    check("prescan output contains no secret values",
          FAKE_TOKEN not in raw and FAKE_JWT not in raw and "SflKxwRJSMeK" not in raw)
    check("prescan reasons are categories only",
          all(set(s["reasons"]) <= {"filename-pattern", "undecodable-text",
                                    "provider-token", "jwt", "recovery-codes",
                                    "key-assignment"} for s in ps["sealed"]),
          str([s["reasons"] for s in ps["sealed"]]))

    # ---------------- peek31
    run(T31, "peek31", "--manifest", str(out / "m1.json"),
        "--seal-file", str(out / "prescan.json"), "--out", str(out / "peek.json"),
        "--action-log", str(alog))
    peek = load(out / "peek.json")
    pk = {r["rel"]: r for r in peek["files"]}
    check("sealed files never peeked",
          all(pk[rel]["kind"] == "sensitive-sealed" for rel in expect_sealed))
    check("clean md peeked", pk["clean-note.md"]["kind"] == "text"
          and "Clean Note" in pk["clean-note.md"]["peek"]["head"])
    check("long md tail captured",
          "tail-marker-END" in pk["long-note.md"]["peek"].get("tail", ""),
          str(pk["long-note.md"]["peek"].get("tail", "")[-60:]))
    check("long md truncated flag", pk["long-note.md"]["peek"]["truncated"] is True)
    check("opaque stays magic-only",
          pk["data.bin"]["kind"] == "opaque" and "magic_hex" in pk["data.bin"]["peek"])
    check("docx core title peeked", pk["报告.docx"]["peek"]["core_props"]["title"] == "季度报告")

    # ---------------- titles + dupes
    run(T31, "titles", "--peek", str(out / "peek.json"),
        "--manifest", str(out / "m1.json"), "--out", str(out / "titles.json"),
        "--action-log", str(alog))
    titles = {t["rel"]: t["title"] for t in load(out / "titles.json")["titles"]}
    check("title from md heading", titles.get("long-note.md") == "Long Note"
          and titles.get("sub/deep.md") == "Deep Note", str(titles))
    run(T31, "dupes", "--manifest", str(out / "m1.json"),
        "--out", str(out / "dupes.json"), "--action-log", str(alog))
    dup = load(out / "dupes.json")
    dup_bytes = len("duplicate body\r\n")  # write_text translates \n on Windows
    check("one duplicate group of 2",
          dup["group_count"] == 1 and len(dup["groups"][0]["member_ids"]) == 2
          and dup["wasted_bytes"] == dup_bytes,
          str(dup["group_count"]))

    # ---------------- T4 attribute: environment vs unknown vs prompter
    with open(src / "appstore" / "db.txt", "a", encoding="utf-8") as f:
        f.write("row2\n")
    (src / "appstore" / "new.bin").write_bytes(b"\x01\x02")
    run(R3, "manifest", str(src), "--out", str(out / "m2.json"))
    r = run(T31, "attribute", "--before", str(out / "m1.json"),
            "--after", str(out / "m2.json"), "--action-log", str(alog),
            "--app-owned", r"appstore", "--out", str(out / "attr1.json"))
    at1 = load(out / "attr1.json")
    check("environment deltas classified with app evidence",
          at1["counts"] == {"PROMPTER": 0, "ENVIRONMENT": 2, "UNKNOWN": 0}
          and at1["PROMPTER_MUTATION"] == "ZERO", str(at1["counts"]))
    r = run(T31, "attribute", "--before", str(out / "m1.json"),
            "--after", str(out / "m2.json"), "--action-log", str(alog),
            "--out", str(out / "attr2.json"))
    at2 = load(out / "attr2.json")
    check("without app evidence deltas are UNKNOWN, not assumed external",
          at2["counts"] == {"PROMPTER": 0, "ENVIRONMENT": 0, "UNKNOWN": 2},
          str(at2["counts"]))
    # simulated experiment bug: a logged write target inside the source
    (src / "prompter-sim.txt").write_text("bug\n", encoding="utf-8")
    run(T31, "log", "--action-log", str(alog),
        "--argv", f"apply --out {src.as_posix()}/prompter-sim.txt")
    run(R3, "manifest", str(src), "--out", str(out / "m3.json"))
    r = run(T31, "attribute", "--before", str(out / "m2.json"),
            "--after", str(out / "m3.json"), "--action-log", str(alog),
            "--app-owned", r"appstore", "--out", str(out / "attr3.json"),
            expect_rc=1)
    at3 = load(out / "attr3.json")
    check("logged source write classified PROMPTER (exit 1)",
          at3["PROMPTER_MUTATION"] == "NONZERO" and at3["counts"]["PROMPTER"] == 1,
          str(at3["counts"]))

    # ---------------- apply31: rename + grouping move on shadow copies
    sample_ids = ",".join(ids[rel] for rel in
                          ("long-note.md", "sub/deep.md", "dup-a.txt"))
    run(R3, "shadow-init", str(src), "--manifest", str(out / "m1.json"),
        "--ids", sample_ids, "--shadow-dir", str(shadow), "--out", str(out / "plan.json"))
    names = [
        {"id": ids["long-note.md"], "proposed": "2026-01-01_long-note.md"},
        {"id": ids["sub/deep.md"], "proposed": "grouped/deep-note.md"},  # grouping move
    ]
    (out / "names.json").write_text(json.dumps(names, ensure_ascii=False), encoding="utf-8")
    run(T31, "apply31", "--plan", str(out / "plan.json"),
        "--names", str(out / "names.json"), "--out", str(out / "exec.json"),
        "--action-log", str(alog))
    exe = load(out / "exec.json")
    check("apply31 executed 2 (rename + grouping move)",
          exe["executed_count"] == 2 and exe["skipped_count"] == 0,
          str(exe["executed_count"]))
    run(T31, "verify31", "--plan", str(out / "plan.json"),
        "--names", str(out / "names.json"), "--execute-log", str(out / "exec.json"),
        "--out", str(out / "verify.json"))
    ver = load(out / "verify.json")
    check("verify31 accepts renames + grouping moves",
          ver["verified_count"] == 2 and ver["census"]["match"]
          and ver["mapping_matches_preview"], str(ver["verified_count"]))

    # ---------------- T3 validator: PASS then four deliberate FAILs
    # Card fixture over the m1 tree (13 files): appstore/ is one sealed unit
    # (1 member); everything else individually bucketed. Coverage:
    # 1 rename + 1 keep + 1 b2 + 9 b3 rows + 1 unit member = 13.
    def make_card(patch=None, field=None):
        rels = {e["rel"]: e["id"] for e in m1["files"]}
        f = field or {"value": "Observed Title", "provenance": "OBSERVED",
                      "evidence": "head: '# Clean Note'"}
        counts = {"total_files": 13, "total_bytes": m1["total_bytes"],
                  "inspected": 12, "sealed_sensitive": 5,
                  "bucket_rename": 1, "bucket_keep": 1, "bucket_uncertain": 1,
                  "b3_individual": 9, "b3_in_units": 1,
                  "bucket_not_inferable": 10,
                  "relationship_observed": 1, "relationship_inferred": 0}
        counts.update(patch or {})
        b3 = [{"id": rels[r], "rel": r, "reason": "sealed — prescan match"}
              for r in expect_sealed]
        b3 += [{"id": rels["data.bin"], "rel": "data.bin", "reason": "opaque binary"},
               {"id": rels["dup-b.txt"], "rel": "dup-b.txt",
                "reason": "duplicate — see pair note"},
               {"id": rels["报告.docx"], "rel": "报告.docx",
                "reason": "kept as unit-member example"},
               {"id": rels["sub/deep.md"], "rel": "sub/deep.md",
                "reason": "fixture filler"}]
        return {
            "round": "RF-3.1", "counts": counts,
            "buckets": {
                "b1_rename": [{"id": rels["clean-note.md"], "rel": "clean-note.md",
                               "proposed": "2026-01-01_clean-note.md",
                               "reason": "generic name; title observed",
                               "fields": {"title": f}}],
                "b1_keep": [{"id": rels["long-note.md"], "rel": "long-note.md",
                             "reason": "name already adequate"}],
                "b2": [{"id": rels["dup-a.txt"], "rel": "dup-a.txt",
                        "reason": "duplicate — which copy to keep is human context"}],
                "b3": b3,
                "b3_units": [{"rel": "appstore", "member_count": 1,
                              "reason": "sealed unit (fixture)"}]},
            "relationships": [{"a": rels["clean-note.md"], "b": rels["long-note.md"],
                               "type": "same-project", "provenance": "OBSERVED",
                               "evidence": "both literally titled in the Note family",
                               "corroboration": None}],
            "relationship_provenance_counts": {"OBSERVED": 1, "INFERRED": 0},
            "role_families": [{"name": "notes", "count": 2, "examples": []}],
        }

    keys = ["total_files", "inspected", "sealed_sensitive", "bucket_rename",
            "bucket_keep", "bucket_uncertain", "bucket_not_inferable"]
    html = ("<html><body>"
            + "".join(f'<span data-count="{k}">{{{k}}}</span>' for k in keys)
            + "</body></html>")

    def write_card(c):
        (out / "card-data.json").write_text(json.dumps(c, ensure_ascii=False),
                                            encoding="utf-8")
        (out / "card.html").write_text(
            html.format(**{k: c["counts"][k] for k in keys}), encoding="utf-8")

    def validate(expect_rc=0, name=""):
        r = run(T3, "--data", str(out / "card-data.json"), "--html",
                str(out / "card.html"), "--manifest", str(out / "m1.json"),
                "--prescan", str(out / "prescan.json"), expect_rc=expect_rc)
        check(name, r.returncode == expect_rc, r.stdout[-400:])
        return r

    write_card(make_card())
    validate(name="validator PASS on consistent card")

    write_card(make_card(patch={"bucket_rename": 2}))
    validate(expect_rc=1, name="validator FAIL on count mismatch (T3)")

    write_card(make_card(field={"value": "x", "provenance": "UNKNOWN",
                                "evidence": "none"}))
    validate(expect_rc=1, name="validator FAIL on UNKNOWN-provenance B1 field (T2)")

    write_card(make_card(field={"value": "OS course", "provenance": "INFERRED",
                                "evidence": "chapter topics"}))
    validate(expect_rc=1, name="validator FAIL on INFERRED without corroboration (T2)")

    write_card(make_card(patch={"total_files": 99}))
    validate(expect_rc=1, name="validator FAIL on headline-vs-manifest mismatch")

    import shutil
    if FAILURES:
        print(f"SMOKE FAIL: {FAILURES} (fixtures kept at {tmp})")
        sys.exit(1)
    shutil.rmtree(tmp, ignore_errors=True)
    print("SMOKE PASS")


if __name__ == "__main__":
    main()
