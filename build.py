"""Build index.html: inlines the libraries and src/logic.js into src/template.html.

Run:  python3 build.py
Edit src/logic.js (the slide/section logic) or src/template.html (the page), then rebuild.
"""
from pathlib import Path

root = Path(__file__).parent
read = lambda p: (root / p).read_text(encoding="utf-8")

zip_js = read("vendor/jszip.min.js")
pptx_js = (
    "(function(){var module={exports:{}};var exports=module.exports;"
    "var require=function(n){return n==='jszip'?window.JSZip:null;};\n"
    + read("vendor/pptxgen.cjs.js")
    + "\nwindow.PptxGenJS=module.exports;})();"
)
logic_js = read("src/logic.js")

for name, code in (("jszip", zip_js), ("pptxgenjs", pptx_js), ("logic", logic_js)):
    assert "</script" not in code.lower(), name + " contains </script"

page = read("src/template.html")
page = page.replace("/*JSZIP*/", zip_js).replace("/*PPTX*/", pptx_js).replace("/*LOGIC*/", logic_js)
(root / "index.html").write_text(page, encoding="utf-8")
print("Wrote index.html (%d bytes)" % len(page))
