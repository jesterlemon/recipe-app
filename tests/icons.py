# Draws the app icon: python3 tests/icons.py
from playwright.sync_api import sync_playwright
def art(k):
    sq="".join(f'<rect x="{x*64}" y="{y*64}" width="64" height="64" fill="#fff" opacity=".13"/>' for x in range(8) for y in range(8) if (x+y)%2)
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="100%" height="100%" style="display:block"><rect width="512" height="512" fill="#2447c6"/>{sq}
<g transform="translate(256 {256+30*k}) scale({k})">
<g stroke="#17203d" stroke-width="13" stroke-linecap="round" stroke-linejoin="round">
<path d="M14-150c-22-16-40-29-40-47 0-13 10-21 21-21 9 0 15 5 19 12 4-7 10-12 19-12 11 0 21 8 21 21 0 18-18 31-40 47z" fill="#ff8fb3" transform="translate(-14 -4)"/>
<path d="M118-10c66-34 84 6 72 42-10 32-44 52-84 50" fill="none" stroke-width="48"/><path d="M118-10c66-34 84 6 72 42-10 32-44 52-84 50" fill="none" stroke="#ffcb30" stroke-width="22"/>
<path d="M-112 74c-44-6-56-42-62-78-3-18-14-24-26-28-9-4-6-18 5-18h38c14 0 21 9 24 22 5 22 14 34 36 40z" fill="#ffcb30"/>
<path d="M-78 146h34M44 146h34" stroke-width="30"/>
<path d="M0-86c88 0 136 54 136 124 0 68-54 108-136 108S-136 106-136 38C-136-32-88-86 0-86z" fill="#ffcb30"/>
<path d="M-82-72c6-28 40-42 82-42s76 14 82 42c-20 14-48 18-82 18s-62-4-82-18z" fill="#fff"/>
<circle cy="-124" r="15" fill="#ff8fb3"/></g>
<path d="M-112 20c5-30 20-50 40-60" fill="none" stroke="#fff" stroke-width="13" stroke-linecap="round" opacity=".85"/>
<g fill="#17203d"><ellipse cx="-50" cy="28" rx="15" ry="19"/><ellipse cx="50" cy="28" rx="15" ry="19"/></g><g fill="#fff"><circle cx="-45" cy="20" r="6.500"/><circle cx="55" cy="20" r="6.500"/></g>
<ellipse cx="-86" cy="62" rx="20" ry="13" fill="#ff8fb3"/><ellipse cx="86" cy="62" rx="20" ry="13" fill="#ff8fb3"/>
<path d="M-20 54c4 24 36 24 40 0z" fill="#e2476f" stroke="#17203d" stroke-width="9" stroke-linejoin="round"/></g></svg>'''
with sync_playwright() as p:
    b=p.chromium.launch()
    for n,s,k in(("teapot-192",192,1.02),("teapot-512",512,1.02),("teapot-maskable-512",512,.74)):
        g=b.new_page(viewport={"width":s,"height":s}); g.set_content(f'<body style="margin:0">{art(k)}</body>'); g.screenshot(path=f"icons/{n}.png")
    b.close()
