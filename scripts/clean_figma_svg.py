#!/usr/bin/env python3
"""Figma MCP로 내보낸 SVG에서 그림 밖 배경만 걷어 낸다.

Figma에서 하위 노드를 SVG로 내보내면 캔버스 회색(#F5F5F5), 섹션 흰 바탕·그림자,
상위 프레임 종이색(390x844 #F5F0E6) 사각형이 같이 딸려 온다. 그 줄만 지우고
나머지 경로는 건드리지 않는다.

실행: python3 scripts/clean_figma_svg.py <입력.svg> <출력.svg>
"""
import re
import sys

PATTERNS = [
    ("캔버스 회색", re.compile(r'^<rect width="[\d.]+" height="[\d.]+" fill="#F5F5F5"/>$')),
    ("섹션 흰 바탕", re.compile(r'^<path d="[^"]*" fill="white"/>$')),
    ("섹션 그림자", re.compile(r'^<path d="[^"]*" fill="black" fill-opacity="0.1"/>$')),
    ("프레임 종이색", re.compile(r'^<rect width="390" height="844" transform="translate\([^)]*\)" fill="#F5F0E6"/>$')),
    ("내보낸 프레임 자체 종이색", re.compile(r'^<rect width="[\d.]+" height="[\d.]+" fill="#F5F0E6"/>$')),
]


def clean(src: str):
    kept, removed = [], []
    for line in src.splitlines():
        hit = next((name for name, p in PATTERNS if p.match(line.strip())), None)
        if hit:
            removed.append(hit)
        else:
            kept.append(line)
    return "\n".join(kept) + "\n", removed


if __name__ == "__main__":
    src_path, out_path = sys.argv[1], sys.argv[2]
    with open(src_path, encoding="utf-8") as f:
        out, removed = clean(f.read())
    with open(out_path, "w", encoding="utf-8") as f:
        f.write(out)
    print(f"{out_path}: 지운 줄 {len(removed)}개 ({', '.join(removed) or '없음'})")
