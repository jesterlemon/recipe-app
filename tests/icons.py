# Draws the app icon: python3 tests/icons.py
from playwright.sync_api import sync_playwright
def art(k):
    sq="".join(f'<rect x="{x*64}" y="{y*64}" width="64" height="64" fill="#fff" opacity=".13"/>' for x in range(8) for y in range(8) if (x+y)%2)
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="100%" height="100%" style="display:block"><rect width="512" height="512" fill="#2447c6"/>{sq}
<g transform="translate(256 256) scale({k})"><circle r="186" fill="#ffcb30"/><circle r="156" fill="#fff"/><circle r="122" fill="none" stroke="#dfe5f5" stroke-width="7"/>
<path d="M-58-34a58 58 0 1 1 82 53c-24 11-24 22-24 40" fill="none" stroke="#17203d" stroke-width="38" stroke-linecap="round"/><circle cy="103" r="24" fill="#17203d"/></g></svg>'''
with sync_playwright() as p:
    b=p.chromium.launch()
    for n,s,k in(("icon-192",192,1.12),("icon-512",512,1.12),("maskable-512",512,.88)):
        g=b.new_page(viewport={"width":s,"height":s}); g.set_content(f'<body style="margin:0">{art(k)}</body>'); g.screenshot(path=f"icons/{n}.png")
    b.close()
