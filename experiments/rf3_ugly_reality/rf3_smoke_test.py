#!/usr/bin/env python3
"""Smoke test for rf3_tools.py — throwaway fixtures in a temp dir, never any real folder.

Builds a deliberately small ugly tree (Chinese names, OOXML, crafted JPEG with
EXIF, PDF, zip, binary), then exercises: manifest, peek, integrity (ZERO and
NONZERO detection), shadow-init, shadow-apply (valid + extension-change skip +
reserved-name skip + rename-chain), shadow-verify, receipt.
Prints SMOKE PASS / SMOKE FAIL and cleans up.
"""

import json
import struct
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

TOOLS = Path(__file__).resolve().parent / "rf3_tools.py"
FAILURES = []


def check(name, cond, detail=""):
    if cond:
        print(f"  ok  {name}")
    else:
        FAILURES.append(name)
        print(f"  FAIL {name} {detail}")


def run(*argv, expect_rc=0):
    r = subprocess.run([sys.executable, str(TOOLS), *argv],
                       capture_output=True, text=True, encoding="utf-8")
    if r.returncode != expect_rc:
        print(f"  rc={r.returncode} (want {expect_rc}) for: {argv}\n  stdout={r.stdout}\n  stderr={r.stderr}")
    return r


def make_exif_jpeg():
    make = b"TestCam\x00"
    dto = b"2026:01:05 10:20:30\x00"
    ifd0_off = 8
    exif_off = ifd0_off + 2 + 12 + 4
    data_off = exif_off + 2 + 12 + 4
    tiff = (b"II" + struct.pack("<H", 42) + struct.pack("<I", ifd0_off)
            + struct.pack("<H", 1)
            + struct.pack("<HHII", 0x8769, 4, 1, exif_off)
            + struct.pack("<I", 0)
            + struct.pack("<H", 1)
            + struct.pack("<HHII", 0x9003, 2, len(dto), data_off + len(make))
            + struct.pack("<I", 0)
            + make + dto)
    exif_seg = b"Exif\x00\x00" + tiff
    app1 = b"\xff\xe1" + struct.pack(">H", len(exif_seg) + 2) + exif_seg
    sof = (b"\xff\xc0" + struct.pack(">H", 2 + 1 + 2 + 2 + 1) + b"\x08"
           + struct.pack(">HH", 480, 640) + b"\x01" + b"\x01\x11\x00")
    return b"\xff\xd8" + app1 + sof + b"\xff\xd9"


def build_tree(src: Path):
    src.mkdir(parents=True)
    (src / "新文档 (4).txt").write_text(
        "会议纪要\n日期：2026-01-05\n参与：华东钢厂、我方\n事项：对账口径确认\n", encoding="utf-8")
    (src / "copy.txt").write_text("same-ish note\n", encoding="utf-8")
    (src / "sub").mkdir()
    (src / "sub" / "notes.md").write_text("# notes\nnothing much\n", encoding="utf-8")

    def oxml(path, content_xml, content_type, extra=None):
        with zipfile.ZipFile(path, "w") as z:
            z.writestr("[Content_Types].xml", content_type)
            z.writestr("_rels/.rels",
                       '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                       '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="/word/document.xml"/></Relationships>')
            z.writestr("docProps/core.xml",
                       '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                       '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties"'
                       ' xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/">'
                       '<dc:title>对账说明</dc:title><dc:creator>甲</dc:creator>'
                       '<dcterms:created>2026-01-06T09:00:00Z</dcterms:created></cp:coreProperties>')
            z.writestr("word/document.xml", content_xml)
            for name, data in (extra or {}).items():
                z.writestr(name, data)

    oxml(src / "对账说明最终版v2(3).docx",
         '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
         '<w:body><w:p><w:r><w:t>对账说明</w:t></w:r></w:p>'
         '<w:p><w:r><w:t>2026年1月6日 华东钢厂</w:t></w:r></w:p></w:body></w:document>',
         '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
         '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
         '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
         '<Default Extension="xml" ContentType="application/xml"/></Types>')

    (src / "IMG_0001.JPG").write_bytes(make_exif_jpeg())
    (src / "scan.pdf").write_bytes(
        b"%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n"
        b"2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n"
        b"3 0 obj<</Type/Page/Parent 2 0 R>>endobj\n"
        b"4 0 obj<</Title(Quarterly statement)>>endobj\n%%EOF\n")
    with zipfile.ZipFile(src / "archive.zip", "w") as z:
        z.writestr("a.txt", "x")
        z.writestr("b/c.txt", "y")
    (src / "unknown.bin").write_bytes(bytes(range(32)) * 8)
    (src / "corrupt.txt").write_bytes(b"starts fine\xff\xfe\x00then binary")


def main():
    tmp = Path(tempfile.mkdtemp(prefix="rf3_smoke_"))
    src = tmp / "src"
    out = tmp / "out"
    out.mkdir()
    build_tree(src)
    print(f"fixture tree at {tmp}")

    run("manifest", str(src), "--out", str(out / "m1.json"))
    m1 = json.loads((out / "m1.json").read_text(encoding="utf-8"))
    ids = {e["rel"]: e["id"] for e in m1["files"]}
    check("manifest counted 9 files", m1["file_count"] == 9, str(m1["file_count"]))
    check("ids assigned", len(set(ids.values())) == 9)

    run("peek", str(src), "--manifest", str(out / "m1.json"), "--out", str(out / "peek.json"))
    peek = json.loads((out / "peek.json").read_text(encoding="utf-8"))
    pk = {r["rel"]: r for r in peek["files"]}
    check("txt peeked with Chinese head",
          "会议纪要" in pk["新文档 (4).txt"]["peek"]["head"])
    check("docx peeked with core title", pk["对账说明最终版v2(3).docx"]["peek"]["core_props"]["title"] == "对账说明")
    check("jpeg dims parsed", pk["IMG_0001.JPG"]["peek"].get("width") == 640)
    check("jpeg EXIF DateTimeOriginal parsed",
          pk["IMG_0001.JPG"]["peek"].get("datetime_original") == "2026:01:05 10:20:30",
          str(pk["IMG_0001.JPG"]["peek"]))
    check("pdf crude page count", pk["scan.pdf"]["peek"]["page_objects_approx"] == 1)
    check("pdf embedded title", pk["scan.pdf"]["peek"]["embedded_title"] == "Quarterly statement")
    check("zip listing", pk["archive.zip"]["peek"]["entries"] == 2)
    check("binary ext stays opaque with magic",
          pk["unknown.bin"]["kind"] == "opaque" and "magic_hex" in pk["unknown.bin"]["peek"])
    check("corrupt text detected as binary", pk["corrupt.txt"]["kind"] == "binary",
          str(pk["corrupt.txt"]))
    check("md peeked", pk["sub" + "/notes.md"]["kind"] == "text")

    # integrity: unchanged -> ZERO ; mutated -> NONZERO (exit 1)
    run("manifest", str(src), "--out", str(out / "m2.json"))
    r = run("integrity", str(out / "m1.json"), str(out / "m2.json"),
            "--out", str(out / "int_zero.json"))
    zero = json.loads((out / "int_zero.json").read_text(encoding="utf-8"))
    check("SOURCE_MUTATION = ZERO", zero["SOURCE_MUTATION"] == "ZERO")
    with open(src / "copy.txt", "a", encoding="utf-8") as f:
        f.write("mutated\n")
    run("manifest", str(src), "--out", str(out / "m3.json"))
    run("integrity", str(out / "m2.json"), str(out / "m3.json"),
        "--out", str(out / "int_nonzero.json"), expect_rc=1)
    nonzero = json.loads((out / "int_nonzero.json").read_text(encoding="utf-8"))
    check("SOURCE_MUTATION = NONZERO detected",
          nonzero["SOURCE_MUTATION"] == "NONZERO"
          and any(p["issue"] == "changed" and "size" in p.get("fields", []) for p in nonzero["problems"]))
    with open(src / "copy.txt", "w", encoding="utf-8") as f:
        f.write("same-ish note\n")
    # restore mutates mtime too — rebuild baseline manifests for the shadow phase
    run("manifest", str(src), "--out", str(out / "m4.json"))
    m4 = json.loads((out / "m4.json").read_text(encoding="utf-8"))
    ids = {e["rel"]: e["id"] for e in m4["files"]}

    # shadow phase
    sample_ids = ",".join(ids[r] for r in
                          ("新文档 (4).txt", "copy.txt", "对账说明最终版v2(3).docx", "IMG_0001.JPG", "unknown.bin"))
    run("shadow-init", str(src), "--manifest", str(out / "m4.json"), "--ids", sample_ids,
        "--shadow-dir", str(tmp / "shadow"), "--out", str(out / "plan.json"))
    plan = json.loads((out / "plan.json").read_text(encoding="utf-8"))
    check("shadow copy verified", plan["verified_copy"] is True and len(plan["sample"]) == 5)

    names = [
        {"id": ids["新文档 (4).txt"], "proposed": "2026-01-05_会议纪要.txt"},
        {"id": ids["对账说明最终版v2(3).docx"], "proposed": "2026-01-06_华东钢厂_对账说明.docx"},
        {"id": ids["IMG_0001.JPG"], "proposed": "IMG_0001.jpg"},          # ext change -> skip
        {"id": ids["unknown.bin"], "proposed": "CON.bin"},                 # reserved -> skip
        {"id": ids["copy.txt"], "proposed": "新文档 (4).txt"},              # chain onto freed name
    ]
    (out / "names.json").write_text(json.dumps(names, ensure_ascii=False, indent=2), encoding="utf-8")
    run("shadow-apply", "--plan", str(out / "plan.json"), "--names", str(out / "names.json"),
        "--out", str(out / "exec.json"))
    exe = json.loads((out / "exec.json").read_text(encoding="utf-8"))
    by_id = {o["id"]: o for o in exe["operations"]}
    check("3 executed / 2 skipped", exe["executed_count"] == 3 and exe["skipped_count"] == 2,
          f"{exe['executed_count']}/{exe['skipped_count']}")
    check("ext-change skipped", by_id[ids["IMG_0001.JPG"]]["status"] == "SKIPPED")
    check("reserved-name skipped", "reserved" in by_id[ids["unknown.bin"]]["reason"])
    check("chain rename executed", by_id[ids["copy.txt"]]["status"] == "EXECUTED")

    run("shadow-verify", "--plan", str(out / "plan.json"), "--names", str(out / "names.json"),
        "--execute-log", str(out / "exec.json"), "--out", str(out / "verify.json"))
    ver = json.loads((out / "verify.json").read_text(encoding="utf-8"))
    check("3 VERIFIED", ver["verified_count"] == 3, str(ver["verified_count"]))
    check("census match", ver["census"]["match"] is True)
    check("mapping matches preview", ver["mapping_matches_preview"] is True)

    run("receipt", "--plan", str(out / "plan.json"), "--names", str(out / "names.json"),
        "--execute-log", str(out / "exec.json"), "--verify", str(out / "verify.json"),
        "--integrity", str(out / "int_zero.json"),
        "--out", str(out / "receipt.json"), "--md", str(out / "receipt.md"))
    rec = json.loads((out / "receipt.json").read_text(encoding="utf-8"))
    check("receipt headline verified=3 skipped=2",
          rec["headline"]["verified"] == 3 and rec["headline"]["skipped"] == 2)
    check("receipt source mutation ZERO", rec["headline"]["SOURCE_MUTATION"] == "ZERO")
    md = (out / "receipt.md").read_text(encoding="utf-8")
    check("receipt md keeps residue visible", "Not touched" in md and "Skipped" in md)

    # source untouched by the whole shadow phase
    run("manifest", str(src), "--out", str(out / "m5.json"))
    run("integrity", str(out / "m4.json"), str(out / "m5.json"),
        "--out", str(out / "int_final.json"))
    final = json.loads((out / "int_final.json").read_text(encoding="utf-8"))
    check("source untouched after shadow run", final["SOURCE_MUTATION"] == "ZERO")

    import shutil
    if FAILURES:
        print(f"SMOKE FAIL: {FAILURES} (fixtures kept at {tmp})")
        sys.exit(1)
    shutil.rmtree(tmp, ignore_errors=True)
    print("SMOKE PASS")


if __name__ == "__main__":
    main()
