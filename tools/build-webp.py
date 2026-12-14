"""WebP twins of the photos the pages use (tools/build-pages.cjs serves them
to browsers that take WebP; the JPEG stays for the rest). Run when a photo
is added or replaced:  python3 tools/build-webp.py"""
import re, pathlib
from PIL import Image

root = pathlib.Path(__file__).resolve().parent.parent
used = set()
for page in (root / 'src').rglob('*.html'):
    used |= set(re.findall(r'/assets/(?:img|tour)/[\w.-]+\.jpg', page.read_text()))
before = after = 0
for rel in sorted(used):
    jpg = root / rel.lstrip('/')
    if not jpg.exists():
        continue
    webp = jpg.with_suffix('.webp')
    if not webp.exists() or webp.stat().st_mtime < jpg.stat().st_mtime:
        Image.open(jpg).save(webp, 'WEBP', quality=80, method=6)
    before += jpg.stat().st_size
    after += webp.stat().st_size
    print(f'{rel}: {jpg.stat().st_size // 1024} KB -> {webp.stat().st_size // 1024} KB')
print(f'total {before // 1024} KB -> {after // 1024} KB')
