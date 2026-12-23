"""Draws the original PlayBound profile pictures.

Run `python3 platform/scripts/profile-pictures/draw.py` from the repository
root. It rewrites platform/public/avatars/*.svg and the shared list in
platform/public/library-owned/profilePictures.mjs. Never remove or rename an
entry: players' accounts store its id.

House style: ink outline, two flat tones per shape, one cream highlight.
"""
import json, math, pathlib

K = "#101b32"; Y = "#fff8df"
M, T = "#46f4da", "#119bae"
V, W = "#b39aff", "#7352df"
G, O = "#ffbd48", "#ff693b"
R, Q = "#ff7389", "#d93d5c"
B, N = "#69cbff", "#3777ee"
L, F = "#a5ec63", "#46a84a"      # leaf
S, Z = "#d5e1f2", "#93a8cb"      # steel
E, D = "#c98b5e", "#8c5638"      # wood / fur
A, AA = "#34507f", "#22365c"     # navy cloth
C, CC = "#fff8df", "#e3cfae"     # cream
SK1 = ("#ffd2a6", "#eda274"); SK2 = ("#c78a5c", "#9a6040"); SK3 = ("#8d5b40", "#67402d"); SK4 = ("#f3b98a", "#d58d62")

_n = 0
def circ(x, y, r): return ell(x, y, r, r)
def ell(x, y, a, b): return f"M{x-a} {y}a{a} {b} 0 1 0 {2*a} 0a{a} {b} 0 1 0 {-2*a} 0Z"
def rr(x, y, w, h, r): return f"M{x+r} {y}h{w-2*r}q{r} 0 {r} {r}v{h-2*r}q0 {r} {-r} {r}h{-(w-2*r)}q{-r} 0 {-r} {-r}v{-(h-2*r)}q0 {-r} {r} {-r}Z"
def poly(*p): return "M" + "L".join(f"{x} {y}" for x, y in p) + "Z"
def star(x, y, r, n=5, q=.45, a0=-90):
    return poly(*[(round(x+(r if i%2==0 else r*q)*math.cos(math.radians(a0+i*180/n)),2),
                   round(y+(r if i%2==0 else r*q)*math.sin(math.radians(a0+i*180/n)),2)) for i in range(2*n)])

def flat(d, f): return f'<path d="{d}" fill="{f}"/>'
def line(d, w=3.4, c=K): return f'<path d="{d}" fill="none" stroke="{c}" stroke-width="{w}"/>'
def cord(d, c, w=5): return line(d, w+6) + line(d, w, c)
def shape(d, f, s=None, dx=-6, dy=-4, w=3.4, inside=""):
    """A shape in its shadow tone, the light tone offset inside it, then ink."""
    global _n
    _n += 1
    light = f'<path d="{d}" fill="{f}" transform="translate({dx} {dy})"/>' if s else ""
    return (f'<clipPath id="c{_n}"><path d="{d}"/></clipPath><g clip-path="url(#c{_n})">'
            f'<path d="{d}" fill="{s or f}"/>{light}{inside}</g>' + (line(d, w) if w else ""))
def flip(x): return f'<g transform="matrix(-1 0 0 1 100 0)">{x}</g>'
def both(x): return x + flip(x)
def move(x, t): return f'<g transform="{t}">{x}</g>'
def shine(d, w=3): return line(d, w, Y)
def eye(x, y, r=4.2): return flat(circ(x, y, r), K) + flat(circ(round(x-r*.3,2), round(y-r*.35,2), round(r*.36,2)), Y)
def eyes(x=38, y=54, r=4.2): return eye(x, y, r) + eye(100-x, y, r)
def smile(y=66, w=7, d=5): return line(f"M{50-w} {y}q{w} {d*2} {2*w} 0")
def cheeks(x, y, c=R): return both(f'<ellipse cx="{x}" cy="{y}" rx="4.6" ry="2.8" fill="{c}" opacity=".75"/>')

def bg(a, b, kind="sun"):
    out = f'<path d="M0 0h100v100H0Z" fill="{a}"/>'
    if kind == "sun": out += flat(circ(50, 50, 37), b)
    if kind == "rays":
        for i in range(8):
            p = [(50+90*math.cos(math.radians(i*45+o)), 54+90*math.sin(math.radians(i*45+o))) for o in (-11, 11)]
            out += flat(f"M50 54L{p[0][0]:.1f} {p[0][1]:.1f}L{p[1][0]:.1f} {p[1][1]:.1f}Z", b)
    if kind == "stripes": out += "".join(flat(f"M{x} 0h13l-40 100h-13Z", b) for x in range(0, 150, 27))
    if kind == "dots": out += "".join(flat(circ(8+x*17+(y%2)*8.5, 8+y*14, 3), b) for x in range(-1, 7) for y in range(7))
    if kind == "hills": out += flat("M0 66q22-22 46-6 26-24 54-2v42H0Z", b)
    if kind == "grid": out += line("M0 72h100M0 84h100M50 60v40M34 60 14 100M66 60l20 40M20 60-16 100M80 60l36 40M0 61h100", 2, b)
    if kind == "stars": out += "".join(flat(star(x, y, r, 4, .3), b) for x, y, r in ((17,27,6),(82,20,7),(88,58,5),(12,62,5),(50,9,4),(28,86,4),(74,88,4)))
    if kind == "pixels": out += "".join(flat(f"M{x} {y}h10v10h-10Z", b) for x, y in ((10,20),(20,10),(80,10),(80,20),(90,30),(0,50),(10,60),(80,70),(90,60),(20,80),(60,0),(0,30),(70,90)))
    if kind == "waves": out += "".join(line(f"M-6 {y}q9-8 18 0t18 0 18 0 18 0 18 0 18 0", 4, b) for y in (14, 32, 50, 68, 86))
    return out

P = []
def add(group, id, name, art): P.append((group, id, name, art))
def shoulders(f, s, top=78): return shape(f"M14 106q0-{106-top} 36-{106-top}t36 {106-top}Z", f, s)
def headset(c=M, s=T):
    return line("M20 52Q20 17 50 17t30 35", 10) + line("M20 52Q20 17 50 17t30 35", 4, c) + cups(c, s)
def cups(c=M, s=T):
    return shape(rr(13, 45, 13, 22, 6), c, s, -4, -3) + shape(rr(74, 45, 13, 22, 6), c, s, -4, -3)

# ---- Critters
add("Critters", "fox", "Headset Fox", bg(W, V, "rays") +
  line("M20 52Q20 19 50 19t30 33", 10) + line("M20 52Q20 19 50 19t30 33", 4, M) +
  both(shape("M20 44 17 8q17 4 27 22Z", O, None, inside=flat("M25 36 23 17q9 4 14 13Z", K))) +
  shape("M50 27q30 0 32 27-5 20-32 34Q23 74 18 54q2-27 32-27Z", G, O, -5, -4, inside=flat("M14 52q22-2 36 22 14-24 36-22L50 100Z", C)) +
  eyes(36, 53) + flat("M44 74h12l-6 8Z", K) + cups())
add("Critters", "cat", "Cool Cat", bg(R, Q, "stripes") +
  both(shape("M22 48 21 17q15 4 23 14Z", A, None, inside=flat("M27 36l-1-12q7 2 11 7Z", R))) +
  shape("M50 27q32 0 32 30T50 86 18 57t32-30Z", A, AA) +
  shape("M20 45h60l-2 10q-2 9-12 9-9 0-12-9l-4-3-4 3q-3 9-12 9-10 0-12-9Z", G, O, -3, -4) + shine("M28 50l5 8M60 50l5 8", 3) +
  flat("M46 68h8l-4 4Z", R) + line("M50 72q-1 5-7 4M50 72q1 5 7 4", 2.6, C) + both(line("M28 68 13 65M28 73l-14 3", 2.2, C)))
add("Critters", "owl", "Night Owl", bg("#22365c", G, "stars") +
  shape("M17 12q7 11 18 9 15-4 30 0 11 2 18-9 5 18 1 42-2 36-34 36T16 54q-4-24 1-42Z", E, D, inside=flat("M30 78q20-14 40 0v20H30Z", C)) +
  both(shape(circ(35, 51, 15), C, CC, -3, -2) + shape(circ(36, 51, 8), G, None, w=0) + eye(36, 51, 5.4)) + shape("M43 60h14l-7 13Z", G, O, -3, -2) + line("M40 81l4 3 4-3M52 81l4 3 4-3", 2.6, D))
add("Critters", "frog", "Frog Prince", bg(M, T, "hills") +
  both(shape(circ(31, 39, 13), L, F, -3, -3)) + shape("M50 38q36 0 36 25T50 88 14 63t36-25Z", L, F) +
  both(flat(circ(31, 39, 7.6), C) + eye(32, 39, 5)) + line("M28 66q22 16 44 0") + cheeks(24, 63) + line("M46 57v.1M54 57v.1", 3.2) +
  shape("M36 33 33 13l10 7 7-11 7 11 10-7-3 20Z", G, O, -4, -3) + flat(circ(50, 25, 2.8), R))
add("Critters", "axolotl", "Axel the Axolotl", bg(N, B, "waves") +
  both("".join(cord(d, Q, 4.5) for d in ("M26 42Q15 38 11 26", "M22 53Q12 53 6 45", "M23 65Q14 68 7 66"))) +
  shape("M50 30q34 0 34 28T50 85 16 58t34-28Z", "#ffb3c4", R) + eyes(32, 55, 4.6) + line("M37 65q13 10 26 0") + cheeks(27, 65, Q) + shine("M31 40q5-4 11-4"))
add("Critters", "raccoon", "Loot Raccoon", bg(G, O, "dots") +
  both(shape(circ(26, 31, 11), Z, None, inside=flat(circ(27, 33, 6), K))) + shape("M50 24q34 0 35 32-8 18-35 31-27-13-35-31 1-32 35-32Z", S, Z) +
  both(shape("M46 48Q30 38 17 57q10 14 24 8 6-6 5-17Z", K, None, w=0) + flat(circ(34, 54, 6), C) + eye(35, 54, 4.2)) +
  flat(ell(50, 73, 12, 9), C) + flat(ell(50, 69, 5, 3.6), K) + line("M50 72v4q-4 3-7 0M50 76q4 3 7 0", 2.4) + line("M50 27v13M41 29l2 9M59 29l-2 9", 3, Z))
add("Critters", "shark", "Card Shark", bg(B, N, "waves") +
  shape("M50 9q9 8 11 21H39q2-13 11-21Z", Z, None) + shape("M50 24q33 6 33 38 0 28-33 28T17 62q0-32 33-38Z", S, Z, inside=flat("M10 66q40-18 80 0v40H10Z", C)) +
  eyes(33, 50) + shape("M27 65q23 8 46 0-3 19-23 19T27 65Z", Q, None, inside=flat("M27 64l6 9 6-7 5.500 9 5.500-8 5.500 8 5.500-9 6 7 6-9-10-5H35Z", C)) + both(line("M22 60l5 3M21 67l4 1", 2.4)))
add("Critters", "penguin", "Penguin Party", bg(M, B, "dots") +
  shape("M50 14q31 0 32 40v52H18V54q1-40 32-40Z", A, AA, inside=flat("M50 40q8-12 18-9 11 4 10 24T50 80 22 55t10-24q10-3 18 9Z", C)) +
  eyes(37, 49) + shape("M40 58q10-6 20 0-3 9-10 9t-10-9Z", G, O, -2, -2) + cheeks(30, 60) +
  shape("M17 74q33 13 66 0v13q-33 12-66 0Z", R, Q, -3, -4) + shape("M61 82h13v24H61Z", R, Q, -3, -3))
add("Critters", "bunny", "Speedrun Bunny", bg(V, W, "stripes") +
  shape("M30 42Q16 8 27 6t18 32Z", C, CC, -3, -2, inside=flat("M31 32Q23 14 28 13t10 20Z", R)) + move(shape("M30 42Q16 8 27 6t18 32Z", C, CC, -3, -2, inside=flat("M31 32Q23 14 28 13t10 20Z", R)), "matrix(-1 0 0 1 100 0)") +
  shape("M50 34q30 0 30 27T50 88 20 61t30-27Z", C, CC) + eyes(37, 60) + flat("M46 67h8l-4 5Z", R) + shape("M46 75h8v7h-8Z", "#ffffff", None, w=2.4) + line("M50 72v3M41 75q5 2 9 0 4 2 9 0", 2.6) + cheeks(29, 69) +
  shape("M20 48q30-14 60 0v8q-30-14-60 0Z", R, Q, -2, -3) )
add("Critters", "bear", "Snapback Bear", bg(L, F, "rays") +
  both(shape(circ(25, 34, 11), E, D, -2, -2)) + shape("M50 24q33 0 33 33T50 88 17 57t33-33Z", E, D) + eyes(35, 57) + flat(ell(50, 71, 15, 11), C) + flat(ell(50, 65, 6, 4), K) + line("M50 69v4q-4 4-8 1M50 73q4 4 8 1", 2.6) +
  shape("M21 42q2-26 29-26t29 26q-29-9-58 0Z", N, None, inside=flat("M50 0h40v50H50Z", B)) + shape("M20 42q30-13 60 0l3 7q-33-13-66 0Z", G, O, -2, -3) + flat(star(50, 26, 5.6), Y))
add("Critters", "duck", "Rubber Duck Debugger", bg(B, M, "dots") +
  shoulders(G, O, 74) + shape(circ(50, 45, 28), G, O) + eyes(39, 42, 4.6) + shape("M35 53q15-9 30 0 4 5-3 8-12 5-24 0-7-3-3-8Z", O, Q, -2, -3) + line("M38 56q12 4 24 0", 2.4) + line("M47 18q-2-9 4-11M53 18q2-6 7-6", 3.4) + shine("M29 34q3-6 9-9"))
add("Critters", "wolf", "Raid Wolf", bg(A, V, "stars") +
  both(shape("M22 52 18 12q15 5 25 21Z", Z, None, inside=flat("M26 40 24 22q8 4 12 11Z", K))) +
  shape("M50 26q14 0 24 12l12 12-8 4 5 10-10 2-23 25-23-25-10-2 5-10-8-4 12-12q10-12 24-12Z", S, Z, inside=flat("M30 66l20-14 20 14-20 26Z", C)) +
  both(line("M28 47l14 5", 3.4) + flat("M30 52l12 3q-3 6-8 5Z", G) + flat(circ(37, 56, 2), K)) + flat("M43 71h14l-7 7Z", K) + line("M50 77v4", 2.6))

# ---- Heroes
def head(sk, y=54, r=24): return shape(ell(50, y, r, r+1), *sk, -4, -3)
add("Heroes", "knight", "Sir Lagsalot", bg(R, O, "rays") + shoulders(Z, "#6d82a8", 80) +
  shape("M47 25Q44 6 62 5q19 0 23 19-9-6-15-1 0 6-6 8Z", Q, None) + shape("M50 21q29 0 29 32v20q-12 14-29 17-17-3-29-17V53q0-32 29-32Z", S, Z) +
  shape("M27 49h46v10H56v17H44V59H27Z", K, None, w=0) + eye(37, 54, 0.1) + flat(circ(37, 54, 2.8), M) + flat(circ(63, 54, 2.8), M) + shine("M29 41q3-9 11-12") + both(flat(circ(29, 70, 1.8), K) + flat(circ(36, 77, 1.8), K)))
add("Heroes", "wizard", "Patch Wizard", bg(W, G, "stars") + head(SK4, 60, 22) + eyes(41, 59, 3.8) +
  shape("M27 65q8 6 16 3 7-4 14 0 8 3 16-3 2 23-23 36-25-10-23-36Z", C, CC, -4, -3) + line("M45 74q5 3 10 0", 2.8) +
  shape("M55 4q3 20 17 39H28Q40 20 55 4Z", N, None, inside=flat("M55 0q3 24 24 48H54Z", A)) + shape("M12 47q38-15 76 0-6 9-38 5-32 4-38-5Z", N, A, -2, -4) + flat(star(47, 32, 6), G) + flat(star(57, 20, 3), G))
add("Heroes", "pirate", "Captain Respawn", bg(T, M, "waves") + shoulders(Q, "#a62a48", 82) + head(SK2, 57) + shape("M29 62q21 10 42 0 0 25-21 27-21-2-21-27Z", K, None, w=0) + line("M42 69q8 5 16 0", 3, C) +
  eye(60, 57) + line("M42 52 76 47", 3) + shape("M32 48h15q1 13-7 13t-8-13Z", K, None, w=0) +
  shape("M10 41q6-9 15-9 4-19 25-19t25 19q9 0 15 9-9 9-40 6-31 3-40-6Z", A, AA, -3, -4) + flat(circ(50, 28, 6), C) + flat("M46 31h8v5h-8Z", C) + flat(circ(47.700, 28, 1.6), K) + flat(circ(52.300, 28, 1.6), K) + line("M13 41q8 5 37 3 29 2 37-3", 2.8, G))
add("Heroes", "ninja", "Silent Ninja", bg(Q, R, "sun") + shape("M74 38l18-12-3 14 7 8-20 1Z", O, None) + shoulders(A, AA, 80) + shape(circ(50, 52, 31), A, AA) +
  shape("M22 47q28-9 56 0v11q-28 12-56 0Z", *SK1, -3, -4) + eyes(38, 54, 4) + line("M31 46l11 3M69 46l-11 3", 3.4) + shape("M20 35q30-10 60 0v9q-30-10-60 0Z", R, Q, -3, -3) + shape("M42 30h16v10H42Z", S, Z, -3, -2))
add("Heroes", "astronaut", "Space Cadet", bg("#22365c", V, "stars") + shoulders(C, CC, 78) + shape(circ(50, 48, 35), C, CC) + shape(rr(23, 28, 54, 42, 20), N, "#2355b8", -4, -4, inside=flat("M23 64q24-6 54-22v30H23Z", W)) + shine("M32 45q1-8 9-9", 4) + flat(circ(66, 56, 2.4), Y) + flat(star(57, 42, 5, 4, .3), G) + both(shape(rr(9, 40, 9, 18, 4), O, None)) + shape(circ(50, 87, 5), R, None))
add("Heroes", "viking", "Volume Viking", bg(B, N, "rays") + both(shape("M27 36Q8 34 9 9q7 14 22 14Z", C, CC, -2, -2)) + head(SK1, 55) + eyes(36.5, 56, 3.8) +
  shape("M25 60q12 6 25 2 13 4 25-2 3 18-9 26l-3 13-8-7-5 8-5-8-8 7-3-13q-12-8-9-26Z", O, Q, -4, -3) + shape("M42 68h16q-1 10-8 10t-8-10Z", K, None, w=0, inside=flat(ell(50, 78, 6, 4), R)) +
  shape("M22 46q0-30 28-30t28 30Z", S, Z) + shape("M20 41h60v9H20Z", G, O, -2, -3) + shape("M45 15h10v44l-5 5-5-5Z", G, O, -3, -2))
add("Heroes", "ranger", "Hooded Ranger", bg(F, L, "hills") + shoulders(F, "#2d7a45", 74) + shape("M50 9q34 14 34 48 0 22-12 32H28Q16 79 16 57 16 23 50 9Z", F, "#2d7a45") + shape("M50 27q23 8 23 32 0 24-23 26-23-2-23-26 0-24 23-32Z", "#1b3a35", None) +
  shape("M31 51q19-10 38 0-1 27-19 30-18-3-19-30Z", *SK3, -3, -3) + eyes(41, 57, 3.8) + line("M43 70q7 4 14 0", 3) + shape("M43 87h14l-7 9Z", G, O, -2, -2))
add("Heroes", "racer", "Pole Position", bg(G, Y, "stripes") + shoulders(N, "#2355b8", 82) + shape("M50 14q34 0 34 36v18q-8 18-34 18T16 68V50q0-36 34-36Z", R, Q, inside=flat("M43 0h14v44H43Z", C)) + shape("M20 44q30-9 60 0v17q-30 10-60 0Z", A, AA, -4, -5) + line("M29 50l10-3M31 57l22-5", 4, B) + both(line("M38 77h5", 3)))
add("Heroes", "samurai", "Polygon Samurai", bg(C, R, "sun") + shoulders(A, AA, 80) + both(shape("M22 62 10 54l3-16 14 4Z", A, AA, -2, -2)) + head(SK1, 58, 23) + eyes(40, 57, 3.6) + line("M34 50l10 3M66 50l-10 3", 3.4) + shape("M29 66q21-6 42 0-3 23-21 23T29 66Z", Q, "#a62a48", -4, -3) + line("M38 74h24M41 80h18", 3) +
  shape("M20 47q0-30 30-30t30 30q-30-10-60 0Z", A, AA) + shape("M50 32Q24 26 22 5q14 14 28 15Q64 19 78 5 76 26 50 32Z", G, O, -3, -3) + flat(circ(50, 26, 4), R))
add("Heroes", "healer", "Main Healer", bg(M, C, "rays") + shape("M50 16q36 0 33 40-1 24 5 34H12q6-10 5-34-3-40 33-40Z", R, Q) + shoulders(C, CC, 82) + head(SK3, 56, 23) + eyes(40, 57, 4) + smile(66, 7, 4) + cheeks(33, 66, Q) + shape("M25 53q3-26 25-27 22 1 25 27-10-3-16-13-10 12-34 13Z", R, Q, -3, -3) + shape("M22 36q28-24 56 0l-2 7q-26-20-52 0Z", C, CC, -2, -2) + flat("M50 35q-9-6-7-11 4-4 7 1 3-5 7-1 2 5-7 11Z", Q))
add("Heroes", "bard", "Bossfight Bard", bg(V, R, "dots") + shoulders(T, "#0b6f80", 80) + shape("M26 48q-8 30 6 36h36q14-6 6-36Z", G, O) + head(SK4, 56, 22) + eyes(41, 56, 3.8) + smile(65, 6, 4) + cheeks(35, 65) + shape("M58 25Q80 24 84 9 61 5 53 23Z", R, Q, -2, -2) + shape("M18 45q6-26 34-27 26 1 30 23-30-6-64 4Z", W, "#5637b5", -4, -3) + shape("M16 47q32-14 68-4l-2 7q-32-8-64 4Z", G, O, -2, -2))
add("Heroes", "gamer", "Player One", bg(N, W, "pixels") + shoulders(V, W, 80) + shape("M22 54q-6-36 28-37 34 1 28 37l-6 10H28Z", K, None) + head(SK2, 57, 23) + both(shape(rr(29, 49, 17, 14, 5), C, None, w=3)) + line("M46 55h8", 3) + eyes(38, 56, 3.4) + smile(69, 6, 4) + shape("M25 48q2-22 27-22 21 0 23 22-8-1-13-8-12 9-37 8Z", K, None) + headset(R, Q))

# ---- Monsters
add("Monsters", "dragon", "Pocket Dragon", bg(O, G, "rays") + both(shape("M30 32Q16 24 19 7q14 4 22 18Z", C, CC, -2, -2) + shape("M22 52 5 44l5 16-4 10 16 1Z", T, None)) +
  shape("M50 23q29 0 29 28 0 8 4 14-3 24-33 24T17 65q4-6 4-14 0-28 29-28Z", M, T) + both(shape(ell(36, 48, 8, 9), G, None) + line("M37 43v10", 4)) + line("M41 70v.1M59 70v.1", 5) + line("M27 76q23 11 46 0") + both(flat("M34 79l7 2-4 6Z", C)) + shape("M44 27l6-12 6 12-6 8Z", G, O, -2, -2))
add("Monsters", "ghost", "Friendly Ghost", bg(W, "#5637b5", "stars") + shape("M50 12q31 0 31 34v43l-10-7-10 8-11-8-11 8-10-8-10 7V46q0-34 31-34Z", C, "#c9c3f5") + eyes(39, 45, 5.4) + shape(ell(50, 63, 7, 8), K, None, w=0, inside=flat(ell(50, 70, 6, 5), R)) + cheeks(29, 56))
add("Monsters", "slime", "Level 1 Slime", bg(N, B, "hills") + shape("M50 17q7 14 21 26 15 13 15 27 0 18-36 18T14 70q0-14 15-27 14-12 21-26Z", L, F) + eyes(38, 62, 5) + line("M42 72q8 8 16 0") + cheeks(27, 71) + shine("M31 54q4-6 9-10", 4) + flat(circ(67, 51, 3), Y))
add("Monsters", "cyclops", "One-Eyed Jack", bg(G, O, "dots") + both(shape("M31 28Q22 20 24 8q10 3 17 15Z", C, CC, -2, -2)) + shape("M50 20q33 0 33 35T50 90 17 55t33-35Z", V, W) + shape(circ(50, 47, 17), C, CC, -3, -3) + flat(circ(51, 48, 9), T) + eye(51, 48, 6) + shape("M30 70q20 8 40 0-3 14-20 14T30 70Z", K, None, w=0, inside=flat("M35 70h8l-4 8ZM57 70h8l-4 8Z", C)))
add("Monsters", "skeleton", "Bone Idle", bg(A, M, "pixels") + shape("M50 13q34 0 34 33 0 15-10 21v18q-24 8-48 0V67q-10-6-10-21 0-33 34-33Z", C, CC) + both(flat(ell(35, 48, 9, 10), K) + flat(circ(36, 49, 3), M)) + flat("M50 57l5 8H45Z", K) + line("M37 74v12M46 74v14M54 74v14M63 74v12M32 74h36", 3) + shine("M29 28q5-6 12-7", 3))
add("Monsters", "mimic", "Totally a Chest", bg(T, G, "stars") + shape("M17 50v-9q0-23 33-23t33 23v9Z", E, D) + shape("M18 49h64v14H18Z", K, None) + flat("M22 49h9l-4 9ZM35 49h9l-4 9ZM56 49h9l-4 9ZM69 49h9l-4 9Z", C) + shape("M17 62h66v23q0 4-4 4H21q-4 0-4-4Z", E, D) + shape("M42 57q11-5 17 2 7 10-1 26-8 6-12-2 2-11-4-26Z", R, Q, -2, -2) + both(shape("M26 21l9-2v30h-9ZM26 62h9v27h-9Z", G, O, -3, -2)) + both(flat(circ(42, 38, 6), G) + eye(42, 38, 3.8)))
add("Monsters", "yeti", "Chill Yeti", bg(B, C, "dots") + shape("M50 10l7 6 9-3 3 9 9 3-1 10 7 8-4 9 4 10-7 7 1 10-10 3-5 8-10-3-3 3-3-3-10 3-5-8-10-3 1-10-7-7 4-10-4-9 7-8-1-10 9-3 3-9 9 3Z", C, "#b9d3f0") + shape("M50 34q23-4 23 18T50 76 27 52t23-18Z", B, N, -4, -3) + eyes(40, 50, 4) + line("M42 62q8 6 16 0") + flat("M44 64l5 1-3 5ZM56 64l-5 1 3 5Z", C) + both(line("M35 42l8 1", 3.2)))
add("Monsters", "kraken", "Kraken Jokes", bg(A, N, "waves") + both(cord("M34 74Q16 72 13 86", Q, 7) + cord("M42 78q-10 4-9 18", Q, 7) + cord("M27 66Q10 64 8 50", Q, 7)) + shape("M50 11q30 0 30 32 0 15-8 24 0 14-22 14T28 67q-8-9-8-24 0-32 30-32Z", R, Q) + eyes(38, 53, 5.4) + smile(65, 6, 4) + shine("M31 32q3-8 11-10", 4) + flat(circ(63, 27, 4), Q) + flat(circ(70, 37, 2.8), Q))
add("Monsters", "alien", "Visitor 51", bg("#22365c", L, "stars") + shape("M28 106q0-24 22-24t22 24Z", W, None) + both(line("M39 21 32 9", 3.4) + shape(circ(31, 9, 4.500), G, None, w=3)) + shape("M50 15q35 0 34 30-2 24-34 43Q18 69 16 45q-1-30 34-30Z", L, F) + both(shape("M25 45q16 0 20 17-19 2-20-17Z", K, None, w=0) + shine("M30 49l4 3", 3)) + line("M45 74q5 3 10 0", 3))
add("Monsters", "bat", "Vampire Bat", bg(Q, G, "sun") + both(shape("M27 60Q14 48 2 53 4 32 24 34Z", W, "#5637b5", -2, -2) + shape("M26 46 22 13q13 5 21 18Z", A, None, inside=flat("M29 36l-2-14q7 4 10 10Z", R))) + shape("M50 28q28 0 28 29T50 86 22 57t28-29Z", A, AA) + both(flat(circ(38, 53, 7), G) + eye(39, 53, 4.4)) + line("M38 68q12 7 24 0", 3, C) + flat("M41 69l6 2-3 7ZM59 69l-6 2 3 7Z", C) + flat("M47 61h6l-3 3Z", R))

# ---- Machines
add("Machines", "robot", "Beep Boop", bg(G, O, "grid") + line("M50 24V12", 4) + shape(circ(50, 11, 5), R, Q, -1, -1) + both(shape(rr(10, 46, 11, 20, 4), T, None)) + shape(rr(18, 24, 64, 58, 14), B, N) + shape(rr(26, 37, 48, 21, 9), K, None, w=0) + both(flat(circ(38, 47.500, 5), M)) + shape(rr(35, 65, 30, 10, 4), C, None, w=3) + line("M42.500 66v8M50 66v8M57.500 66v8", 2.4) + shine("M25 34q2-4 7-4"))
add("Machines", "arcade", "Cabinet Kid", bg(B, C, "rays") + shape("M27 12h46l5 14-6 6v18l8 10v32H20V60l8-10V32l-6-6Z", N, "#2355b8", -5, 0) + shape("M27 14h46l3 11H24Z", G, O, -3, -2) + shape(rr(32, 31, 36, 24, 4), K, None) + eyes(42, 41, .1) + both(flat("M39 37h5v7h-5Z", M)) + flat("M42 48h16v3H42Z", M) + shape("M24 60h52l3 11H21Z", R, Q, -3, -3) + line("M35 66v-6", 3.4) + flat(circ(35, 59, 3.8), Y) + flat(circ(57, 66, 2.800), G) + flat(circ(66, 66, 2.8), M) + shape("M41 77h18v9H41Z", K, None, w=0) + flat("M48 79h4v5h-4Z", G))
add("Machines", "tv", "Channel Surfer", bg(R, V, "stripes") + line("M50 26 36 9M50 26 65 8", 3.6) + flat(circ(36, 9, 3.6), K) + flat(circ(65, 8, 3.6), K) + both(line("M32 82l-4 9", 5)) + shape(rr(14, 25, 72, 57, 12), E, D) + shape(rr(21, 32, 46, 43, 11), M, T, -4, -4) + eye(36, 50, 4.4) + eye(53, 50, 4.4) + line("M38 61q6.500 6 13 0") + flat(circ(76, 42, 4), G) + flat(circ(76, 54, 4), K) + line("M73 65h6M73 71h6", 2.6))
add("Machines", "ufo", "Joyrider", bg("#22365c", W, "stars") + flat("M36 62h28l14 44H22Z", G) + shape("M29 45q0-28 21-28t21 28Z", B, N, -4, -3) + shape("M39 47V36q0-10 11-10t11 10v11Z", L, F, -3, -2, 3) + eyes(45, 37, 2.6) + shape("M8 56q8-15 42-15t42 15q-8 15-42 15T8 56Z", S, Z, -3, -5) + "".join(shape(circ(x, y, 4), c, None, w=2.8) for x, y, c in ((23,57,R),(41,60,G),(59,60,M),(77,57,V))))
add("Machines", "cassette", "Mixtape", bg(W, M, "grid") + move(shape(rr(11, 25, 78, 53, 7), O, Q) + shape(rr(18, 31, 64, 32, 5), C, None) + flat("M18 50h64v5H18ZM18 57h64v3H18Z", G) + shape(rr(26, 37, 48, 18, 9), K, None, w=0) + eye(36, 46, 0.1) + both(flat(circ(36, 46, 6.4), Y) + flat(circ(37, 46, 3), K)) + line("M46 48q4 3 8 0", 2.4, Y) + shape("M29 78l4-10h34l4 10Z", G, None), "rotate(-7 50 50)"))
add("Machines", "mech", "Mini Mech", bg(M, T, "rays") + both(shape("M24 40 8 30l1 28 15 6Z", O, Q, -2, -2)) + shape("M30 22h40l12 18v26L68 86H32L18 66V40Z", S, Z) + shape("M39 21l11-12 11 12-4 14H43Z", R, Q, -3, -2) + shape("M25 43h50l-6 15H31Z", K, None) + both(flat("M31 47l12 3-2 5h-7Z", G)) + shape("M40 66h20l-3 13H43Z", Z, None) + line("M46 68v9M50 68v9M54 68v9", 2.2))
add("Machines", "toaster", "Toast Lord", bg(C, G, "dots") + both(shape("M28 46V26q-4-11 9-11h4q12 0 7 11v20Z", E, None, inside=flat("M32 48V26q-2-7 5-7h4q6 0 4 7v22Z", G))) + shape(rr(13, 38, 74, 46, 15), R, Q) + eyes(36, 58, 4.4) + line("M42 66q8 7 16 0") + line("M24 46h52", 4) + shine("M21 56v8") + shape(rr(84, 52, 9, 8, 3), K, None, w=0) + both(line("M27 86v4", 6)))

# ---- Loot
add("Loot", "d20", "Natural Twenty", bg(Q, G, "rays") + shape("M50 11 84 30v40L50 89 16 70V30Z", V, W, -5, 0) + flat("M50 26 73 63H27Z", "#cbbaff") + line("M50 11v15M50 26 16 30M50 26l34 4M27 63 16 30M73 63l11-33M27 63 16 70M73 63l11 7M27 63l23 26 23-26M50 26 27 63h46Z", 2.8) +
  line("M41.500 46q0-4 4-4t4 4q0 3-8 9.500h8M54.500 46q0-4 3.500-4t3.500 4v5.500q0 4-3.500 4t-3.500-4Z", 3.4))
add("Loot", "potion", "Health Potion", bg(T, M, "sun") + shape("M41 26h18v15q22 9 22 28 0 20-31 20T19 69q0-19 22-28Z", C, "#c5dcec", inside=flat("M10 60q10-6 20 0t20 0 20 0 20 0v40H10Z", R)+flat("M60 57q12 3 30-2v45H40q24-10 20-43Z", Q)) + shape(rr(38, 18, 24, 10, 3), S, Z, -2, -2) + shape("M43 8h14v11H43Z", E, D, -2, -2) + flat("M50 82q-15-9-12-17 6-7 12 1 6-8 12-1 3 8-12 17Z", Y) + shine("M29 60q2-6 7-9", 3.6))
add("Loot", "sword", "Starter Sword", bg(N, B, "rays") + move(shape("M43 63V17l7-13 7 13v46Z", S, Z, -7, 0) + line("M50 18v38", 2.4) + shape(rr(29, 60, 42, 10, 4), G, O, -3, -3) + shape("M45 70h10v16H45Z", E, D, -3, 0) + shape(circ(50, 89, 6), R, Q, -2, -2), "rotate(38 50 50)"))
add("Loot", "trophy", "Participation King", bg(W, V, "stars") + both(cord("M30 28H17q0 21 17 24", G, 4.500)) + shape("M27 17h46q1 41-23 44-24-3-23-44Z", G, O) + eyes(42, 33, 3.8) + line("M44 43q6 5 12 0", 3) + shape("M45 60h10v14H45Z", O, None) + shape(rr(31, 73, 38, 14, 4), N, "#2355b8", -3, -3) + shine("M33 24v9"))
add("Loot", "controller", "Co-op Controller", bg(M, G, "pixels") + shape("M31 30h38q15 0 19 20 5 26-6 28-8 1-16-13H34Q26 79 18 78 7 76 12 50q4-20 19-20Z", V, W) + line("M34 41v14M27 48h14", 9) + line("M34 41v14M27 48h14", 4.4, Y) + "".join(shape(circ(x, y, 4), c, None, w=2.6) for x, y, c in ((67,40,G),(75,48,R),(67,56,M),(59,48,B))) + flat(circ(46, 38, 1.8), K) + flat(circ(52, 38, 1.8), K))
add("Loot", "pizza", "Raid Fuel", bg(F, L, "stripes") + move(shape("M19 32q31-22 62 0L50 91Z", G, "#f59a2f", inside=flat(circ(40, 45, 7.500), Q)+flat(circ(61, 42, 6.500), Q)+flat(circ(51, 64, 6.5), Q)) + shape("M14 29q36-29 72 0 3 7-4 9-32-19-64 0-7-2-4-9Z", E, D, -2, -3) + flat("M49 47l6 3-5 4ZM42 57l5 1-4 4Z", F), "rotate(9 50 50)"))
add("Loot", "rocket", "Launch Day", bg("#22365c", O, "stars") + move(shape("M41 75q-2 12 9 22 11-10 9-22Z", G, O, -2, -4) + both(shape("M36 52 21 68l2 15 15-9Z", R, Q, -2, -2)) + shape("M50 4q20 18 20 44 0 17-7 28H37q-7-11-7-28Q30 22 50 4Z", C, CC, -5, 0, inside=flat("M20 0h60v25H20Z", R)) + line("M34 25h32", 3.2) + shape(circ(50, 44, 10), B, N, -2, -2) + shine("M45 43q1-4 4-4", 2.6), "rotate(28 50 50)"))
add("Loot", "gem", "Legendary Drop", bg(A, V, "rays") + shape("M31 22h38l19 21-38 44L12 43Z", M, T, -8, 0) + flat("M31 22h38L64 43H36Z", "#b6fff2") + line("M12 43h76M31 22l5 21 14 44 14-44 5-21M36 43l14-21 14 21", 2.8) + line("M31 22h38l19 21-38 44L12 43Z") + shine("M22 38l7-8", 3.2))
add("Loot", "campfire", "Save Point", bg("#22365c", G, "stars") + shape("M50 9q3 14 14 24 13 11 13 26 0 23-27 23T23 59q0-12 9-20 2 6 6 7 0-22 12-37Z", O, Q, -5, -3) + flat("M51 38q2 8 8 13 7 6 7 13 0 14-16 14T34 64q0-7 6-12 1 4 4 4 0-10 7-18Z", G) + eyes(44, 65, 3) + line("M46 71q4 3 8 0", 2.6) + move(shape(rr(17, 78, 66, 11, 5), E, D, -2, -3), "rotate(9 50 83)") + move(shape(rr(17, 78, 66, 11, 5), E, D, -2, -3), "rotate(-9 50 83)"))

GROUPS = ["Critters", "Heroes", "Monsters", "Machines", "Loot"]

def main():
    root = pathlib.Path(__file__).resolve().parents[2] / "public"
    out = root / "avatars"
    out.mkdir(exist_ok=True)
    assert len({p[1] for p in P}) == len(P)
    for _, id, name, art in P:
        (out / f"{id}.svg").write_text(
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="320" height="320" stroke-linecap="round" stroke-linejoin="round">{art}</svg>\n')
    pictures = [{"id": i, "name": n, "group": g} for g, i, n, _ in P]
    rows = "".join(f"  {json.dumps(p)},\n" for p in pictures)
    (root / "library-owned" / "profilePictures.mjs").write_text(
        "// Written by platform/scripts/profile-pictures/draw.py. Shared by the site and the launcher.\n"
        f"export const PROFILE_PICTURES = [\n{rows}];\n")
    print(len(P), {g: sum(p[0] == g for p in P) for g in GROUPS})

if __name__ == "__main__":
    main()
