# 보고서 PDF 도우미: 쪽마다 글 꺼내기, 쪽 번호 겹치기, 합치기
# 사용: python pdf_tools.py text <in.pdf> <out.json>
#       python pdf_tools.py stamp <in.pdf> <overlay.pdf> <out.pdf>
#       python pdf_tools.py merge <out.pdf> <a.pdf> <b.pdf> ...
import json, sys
from pypdf import PdfReader, PdfWriter

cmd = sys.argv[1]
if cmd == "text":
    r = PdfReader(sys.argv[2])
    json.dump([p.extract_text() or "" for p in r.pages], open(sys.argv[3], "w", encoding="utf-8"), ensure_ascii=False)
elif cmd == "stamp":
    base, over = PdfReader(sys.argv[2]), PdfReader(sys.argv[3])
    w = PdfWriter()
    for i, page in enumerate(base.pages):
        page.merge_page(over.pages[i])
        w.add_page(page)
    w.write(sys.argv[4])
elif cmd == "merge":
    w = PdfWriter()
    for f in sys.argv[3:]:
        for p in PdfReader(f).pages:
            w.add_page(p)
    w.write(sys.argv[2])
