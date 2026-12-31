"""Collects the pictures taken while working, so that the owner can follow the progress.

    python3 tools/pictures.py <where to> <folder> [<folder> ...]     once
    EVERY=20 python3 tools/pictures.py <where to> <folder> ...       again every 20 s, until stopped

Copies each new .png and .jpg (also one written again under its old name; not `v-…`, small copies for looking at) into <where to>/<day>/<time>-<folder>-<name>.png and
writes <where to>/index.html, newest first. Never changes or deletes a picture. If the disk is gone it waits for it.
"""
import html, os, shutil, subprocess, sys, time
from pathlib import Path

to, folders = Path(sys.argv[1]), [Path(f) for f in sys.argv[2:]]


def found():
    for f in folders:
        for p in [q for k in ('*.png', '*.jpg', '*/*.png', '*/*.jpg') for q in f.glob(k) if not q.name.startswith('v-')]:
            try: s = p.stat()
            except FileNotFoundError: continue
            # Whatever is still being written waits for the next round; tiny ones are no views of the world.
            if s.st_size > 30_000 and time.time() - s.st_mtime > 4: yield s.st_mtime, f.name, p


def page():
    days = sorted((d for d in to.iterdir() if d.is_dir() and d.name[:2] == '20'), reverse=True)
    out = ['<!doctype html><meta charset=utf-8><title>Helsinki Ride: pictures</title><style>body{font:15px system-ui;margin:24px;background:#16181b;color:#ddd}'
           'figure{margin:0 0 28px}img{max-width:100%;border-radius:4px}figcaption{padding:6px 0;color:#aaa}</style><h1>Helsinki Ride: pictures</h1>']
    for d in days:
        out.append(f'<h2>{d.name}</h2>')
        for p in sorted((q for q in d.iterdir() if q.suffix in ('.png', '.jpg')), reverse=True):
            small = d / 'small' / (p.stem + '.jpg')
            show = small if small.exists() else p
            t = p.stem.split('-', 1)
            out.append(f'<figure><a href="{html.escape(str(p.relative_to(to)))}"><img loading=lazy src="{html.escape(str(show.relative_to(to)))}"></a><figcaption>{t[0].replace(".", ":")} · {html.escape(t[1])}</figcaption></figure>')
    new = to / 'index.new'; new.write_text('\n'.join(out)); new.replace(to / 'index.html')


def once():
    fresh = 0
    for when, name, p in sorted(found()):
        t = time.localtime(when); d = to / time.strftime('%Y-%m-%d', t); q = d / f"{time.strftime('%H.%M.%S', t)}-{name}-{p.name}"
        if q.exists(): continue
        (d / 'small').mkdir(parents=True, exist_ok=True)
        half = q.with_suffix('.part'); shutil.copy2(p, half); half.replace(q); fresh += 1
        subprocess.run(['sips', '-s', 'format', 'jpeg', '-Z', '1800', str(q), '--out', str(d / 'small' / (q.stem + '.jpg'))], capture_output=True)
    if fresh: page(); print(time.strftime('%H:%M:%S'), fresh, 'new', flush=True)


while True:
    # Without the disk its folder is missing: making it would fill the computer's own disk in its place.
    if to.parent.is_dir():
        try: once()
        except OSError as e: print('waits:', e, flush=True)
    if not os.environ.get('EVERY'): break
    time.sleep(float(os.environ['EVERY']))
