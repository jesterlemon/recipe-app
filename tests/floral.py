# Draws the wallpaper, light and dark: python3 tests/floral.py
import pathlib
def rose(x, y, s, r, c): # petals, then a curled middle
    p = "".join(f'<circle cx="0" cy="-7.5" r="7.2" transform="rotate({a})"/>' for a in range(0, 360, 72))
    return f'<g transform="translate({x} {y}) scale({s}) rotate({r})"><g fill="{c[0]}">{p}</g><circle r="7.5" fill="{c[1]}"/><path d="M-4 1a4 4 0 1 1 5 3.600a2.600 2.600 0 1 1-1-4" fill="none" stroke="{c[2]}" stroke-width="1.500" stroke-linecap="round"/></g>'
def daisy(x, y, s, c):
    return f'<g transform="translate({x} {y}) scale({s})"><g fill="{c[3]}">' + "".join(f'<ellipse cy="-6" rx="2.600" ry="4.800" transform="rotate({a})"/>' for a in range(0, 360, 45)) + f'</g><circle r="3" fill="{c[4]}"/></g>'
def sprig(x, y, r, c, n=3):
    l = "".join(f'<path d="M0 {-7*i-5}q{k*3} -8 {k*11} -7q{-k*2} 8 {-k*11} 7z"/>' for i in range(n) for k in (1, -1))
    return f'<g transform="translate({x} {y}) rotate({r})" fill="{c[5]}"><path d="M0 0v{-7*n-5}" stroke="{c[5]}" stroke-width="1.500" fill="none"/>{l}<path d="M0 {-7*n-3}q-4 -5 0 -11q4 6 0 11z"/></g>'
def tile(c):
    b = sprig(44, 42, 62, c) + sprig(34, 50, 205, c) + sprig(36, 34, -50, c, 2) + rose(40, 42, 1.15, 10, c)
    b += sprig(126, 122, -62, c) + sprig(138, 130, 150, c) + sprig(136, 114, 35, c, 2) + rose(132, 122, 1, 40, c)
    b += sprig(118, 50, 15, c, 2) + daisy(118, 52, 1.1, c) + sprig(50, 128, -20, c, 2) + daisy(50, 130, 1.1, c)
    return b + daisy(86, 88, .75, c) + daisy(150, 78, .6, c) + daisy(12, 100, .6, c) + daisy(84, 14, .7, c) + "".join(f'<circle cx="{x}" cy="{y}" r="2" fill="{c[0]}"/>' for x, y in ((74, 60), (100, 108), (16, 74), (150, 20), (92, 150), (16, 148)))
LIGHT = ("#f0bcc6", "#e9a3b1", "#d4808f", "#ffffff", "#ecc766", "#b3cba3"); DARK = ("#5b3d45", "#6b4650", "#8a5d68", "#51665a", "#77693a", "#2b4534")
if __name__ == "__main__":
    for n, c in (("floral", LIGHT), ("floral-dark", DARK)):
        pathlib.Path(f"icons/{n}.svg").write_text(f'<svg xmlns="http://www.w3.org/2000/svg" width="168" height="168" viewBox="0 0 168 168">{tile(c)}</svg>\n')
