"""Rebuild the silent PlayBound trial reels, maps and posters on Linux.
Run python3 trials.py with node, ffmpeg, pycairo and DejaVu Sans installed.
The board uses the same illustrative scores that both clients display.
"""
import json
import math
from pathlib import Path
import subprocess

import cairo

ROOT = Path(__file__).resolve().parents[2] / "public/library-owned"
REELS = ROOT / "recaps"
WIDTH, HEIGHT, FPS = 1280, 720, 24
GAMES, PINS = json.loads(subprocess.check_output([
    "node", "--input-type=module", "-e",
    """import {trialGames,trialStory,trialPins} from './campaignTrials.mjs';
    console.log(JSON.stringify([Object.entries(trialGames).map(([slug,d])=>
      ({...d,...trialStory(slug),slug})),trialPins]));"""
], cwd=ROOT))
STOPS = [(x*12.8, y*7.2) for x, y in PINS]


def ink(c, color, alpha=1):
    c.set_source_rgba(*(int(color[i:i+2], 16)/255 for i in (0, 2, 4)), alpha)


def box(c, x, y, w, h, color, opacity=1):
    ink(c, color, opacity)
    c.rectangle(x, y, w, h)
    c.fill()


def line(c, points, color, width, opacity=1, fill=False):
    ink(c, color, opacity)
    c.move_to(*points[0])
    for pt in points[1:]:
        c.line_to(*pt)
    if fill:
        c.close_path()
        c.fill()
    else:
        c.set_line_width(width)
        c.stroke()


def ring(c, x, y, r, color, w, opacity=1):
    c.arc(x, y, r, 0, 2*math.pi)
    ink(c, color, opacity)
    if not w:
        c.fill()
    else:
        c.set_line_width(w)
        c.stroke()


def text(c, s, x, y, size, color="eef5ff", limit=1130, alpha=1):
    c.select_font_face("DejaVu Sans", cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_BOLD)
    c.set_font_size(size)
    w = c.text_extents(s).width
    if w > limit:
        c.set_font_size(size*limit/w)
    ink(c, color, alpha)
    c.move_to(x, y)
    c.show_text(s)


def emblem(c, kind, x, y, color, size=1):
    c.save()
    c.translate(x, y)
    c.scale(size, size)
    if kind == "radio":
        for sign in (-1, 1):
            for r in (47, 76, 106):
                line(c, [(sign*r*math.cos(t/20), -28+r*math.sin(t/20)) for t in range(-15,16)], color, 8)
        line(c, [(-43, 100), (0,-22), (43,100),(-24,40),(24,40),(-43,100)], color, 7)
        ring(c,0,-28,16,color,0)
    elif kind == "vault":
        ring(c,0,0,105,color,8)
        ring(c,0,0,78,color,3)
        for i in range(6):
            c.rotate(math.pi/3)
            line(c,[(0,20),(0,67)],color,8)
            ring(c,0,65,8,color,0)
        ring(c,0,0,22,color,8)
    elif kind == "track":
        c.transform(cairo.Matrix(1, -.12, -.23, 1, 0, 0))
        for i in range(6):
            for j in range(4):
                if (i+j)%2 == 0:
                    box(c,-96+i*32,-64+j*32,32,32,color)
        line(c,[(-98,-66),(-98,112)],color,7)
    elif kind == "flags":
        for sign in (-1, 1):
            x = sign*14
            line(c,[(x,97),(x,-100)],color,8)
            line(c,[(x,-94),(sign*114,-61),(x,-14)],color,4,1,True)
    elif kind == "doors":
        line(c,[(-78,95),(-78,-92),(78,-92),(78,95)],color,8)
        line(c,[(-62,89),(-62,-76),(21,-45),(21,119)],color,3,.65,True)
        ring(c,7,23,6,"091827",0)
        for y in (-33, 12, 57):
            line(c,[(39,y),(64,y)],color,5)
    elif kind == "temple":
        for top in range(-96,45,50):
            line(c,[(-94,top+60),(0,top),(94,top+60)],color,9)
        line(c,[(-90,102),(90,102)],color,7)
    elif kind == "base":
        for i in range(6):
            c.rotate(math.pi/3)
            line(c,[(-45,84),(0,110),(45,84),(0,51)],color,3,.9,True)
        ring(c,0,0,36,color,8)
        ring(c,0,0,12,color,0)
    elif kind == "mine":
        for pts, opacity in [([(0,-106),(97,-50),(0,5),(-97,-50)],1),
                             ([(-97,-40),(-5,13),(-5,116),(-97,61)],.55),
                             ([(97,-40),(5,13),(5,116),(97,61)],.8)]:
            line(c,pts,color,1,opacity,True)
    c.restore()


def artwork(c, game, route):
    tone = game["accent"]
    box(c,0,0,1280,720,"081322")
    for x in range(0,1281,64):
        line(c,[(x,0),(x,720)],tone,1,.09)
    for y in range(0,721,64):
        line(c,[(0,y),(1280,y)],tone,1,.09)
    k=GAMES.index(game)+1
    for i in range(-3,17):
        pts=[(x,190+i*37+89*math.cos(x/170+k*.6)+38*math.sin(x/68+i/6)) for x in range(-20,1320,16)]
        line(c,pts,tone,1.7,.13)
    if route:
        for x,y in STOPS:
            for r in [55,100,155]:
                ring(c,x,y,r,tone,2,.21)
        line(c,STOPS,"050d17",16)
        line(c,STOPS,tone,4)
        for x,y in STOPS:
            ring(c,x,y,26,"0b1926",0)
            ring(c,x,y,26,tone,4)
        emblem(c,game["style"],1085,134,tone,.57)
    else:
        for r in (210,240,320,390):
            ring(c,984,356,r,tone,2,.32)
        ring(c,984,356,183,"081322",0,.9)
        emblem(c,game["style"],984,356,tone,1.25)


def svg(game, route):
    path = ROOT/("trial-"+game["slug"]+("-route" if route else "")+".svg")
    with cairo.SVGSurface(str(path),WIDTH,HEIGHT) as svg:
        artwork(cairo.Context(svg),game,route)


def ease(t):
    p=max(0,min(t,1))
    return p*p*(3-2*p)


def render(game):
    svg(game,True)
    svg(game,False)
    tone=game["accent"]
    key="series-"+game["slug"]
    bgs=[]
    for route in [False,True]:
        bg=cairo.ImageSurface(cairo.FORMAT_RGB24,WIDTH,HEIGHT)
        artwork(cairo.Context(bg),game,route)
        bgs.append(bg)
    out=cairo.ImageSurface(cairo.FORMAT_RGB24,WIDTH,HEIGHT)
    c=cairo.Context(out)
    proc=subprocess.Popen(["ffmpeg","-loglevel","error","-y","-f","rawvideo","-pixel_format","bgra",
        "-video_size","1280x720","-framerate",str(FPS),"-i","pipe:0","-an","-c:v","libx264",
        "-preset","veryfast","-threads","3","-crf","20","-pix_fmt","yuv420p","-movflags","+faststart",
        str(REELS/(key+".mp4"))],stdin=subprocess.PIPE)
    names=("Ace","Skye") if not game.get("versus") or game.get("race") or game["style"]=="base" else ("Red","Blue")
    winners=[(a>b if game.get("race") else b>a) for a,b in game["scores"]]
    try:
        for frame in range(23*FPS):
            t=frame/FPS
            live=4<=t<19
            c.set_source_surface(bgs[int(live)])
            c.paint()
            box(c,0,0,1280,74,"06101a",.95)
            text(c,"PLAYBOUND    /    AFTER ACTION",56,48,21,tone)
            text(c,game["game"].upper(),820,48,20,limit=400)
            if t<4:
                text(c,game["mode"].upper()+"    /    03 STAGES",62,239,24,tone)
                text(c,game["title"],58,331,72,limit=698)
                box(c,62,367,604*ease(t/1.3),5,tone)
                text(c,game["chapters"][0]["name"],62,439,30)
                text(c,"ACE    +    SKYE" if not game.get("versus") else names[0].upper()+"    VS    "+names[1].upper(),62,507,19,"a8bac8")
            elif live:
                i=int((t-4)//5)
                dt=(t-4)%5
                x,y=STOPS[i]
                a,b=STOPS[max(i-1,0)] if i else (45,367)
                f=ease(dt/1.2)
                x,y=a+(x-a)*f,b+(y-b)*f
                ring(c,x,y,32+(dt%1)*50,tone,5,1-(dt%1))
                ring(c,x,y,18,tone,0)
                box(c,0,475,1280,245,"06111e",.99)
                text(c,"0"+str(i+1)+"    /    "+game["sender"].upper(),55,523,19,tone)
                text(c,game["chapters"][i]["name"],52,591,48,limit=700)
                text(c,game["steps"][i],55,651,24,limit=698)
                text(c,game["metric"].upper(),795,522,17,tone,390)
                vals=game["scores"][i]
                for j,v in enumerate(vals):
                    baseline=573+64*j
                    text(c,names[j],795,baseline,22)
                    box(c,887,baseline-16,222,14,"193247")
                    box(c,887,baseline-16,222*v/max(vals)*ease((dt-1-j*.25)/.75),14,tone if not j else "f5f9ff")
                    text(c,str(v),1138,baseline,26,alpha=ease(dt-1.3))
                if dt>3:
                    caption=names[winners[i]].upper()+" WINS" if game.get("versus") else "CLEARED"
                    box(c,40,100,273,51,"071421")
                    text(c,caption,60,135,22,tone)
            else:
                text(c,"CAMPAIGN TOTALS",60,189,23,tone)
                final=names[0 if sum(winners)<2 else 1]+" wins  2 – 1" if game.get("versus") else "3 of 3 cleared"
                text(c,final,58,280,63,limit=713)
                for i,ch in enumerate(game["chapters"]):
                    y=370+i*77
                    alpha=ease((t-19-i*.25)*2.5)
                    text(c,"0"+str(i+1),62,y,20,tone,alpha=alpha)
                    text(c,ch["name"],127,y,25,limit=469,alpha=alpha)
                    text(c,names[winners[i]] if game.get("versus") else "Done",644,y,22,tone,alpha=alpha)
                    box(c,62,y+20,658*alpha,1,tone,.37)
            box(c,0,713,1280*t/23,7,tone)
            out.flush()
            proc.stdin.write(out.get_data())
    finally:
        proc.stdin.close()
        if proc.wait():
            raise RuntimeError(key)
    subprocess.run(["ffmpeg","-loglevel","error","-y","-ss","2","-i",str(REELS/(key+".mp4")),
                    "-frames:v","1","-q:v","2",str(REELS/(key+".jpg"))],check=True)
    print(key,flush=True)


if __name__=="__main__":
    for game in GAMES:
        render(game)
