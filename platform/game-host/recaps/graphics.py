"""PlayBound campaign broadcast graphics, composed in source-frame time."""
import ctypes
from functools import lru_cache
from math import cos, sin, pi, tau
from pathlib import Path
import subprocess
import cairo
import gi
gi.require_version("Pango","1.0")
gi.require_version("PangoCairo","1.0")
from gi.repository import Pango, PangoCairo

HERE = Path(__file__).resolve().parent
BRAND = HERE/"brand" if (HERE/"brand").is_dir() else HERE.parents[1]/"public/brand"
fc = ctypes.CDLL("libfontconfig.so.1")
fc.FcConfigAppFontAddDir.argtypes = (ctypes.c_void_p, ctypes.c_char_p)
if not fc.FcConfigAppFontAddDir(None, bytes(BRAND/"warm-fonts")):
    raise RuntimeError("PlayBound fonts unavailable")
LOGO = cairo.ImageSurface.create_from_png(str(BRAND/"playbound-arcade-on-dark-1200.png"))
WHITE, INK, MUTED, BLUE = "fffaf1", "08121d", "b6c9d8", "57d2ff"


def ramp(t, start=0, span=1):
    u = min(1,max(0,(t-start)/span))
    return u*u*(3-2*u)


@lru_cache(None)
def rgb(hexcode):
    return tuple(v/255 for v in bytes.fromhex(hexcode))


def ink(c, color, a=1):
    c.set_source_rgba(*rgb(color), a)


def box(c,x,y,w,h,color,a=1):
    ink(c,color,a)
    c.rectangle(x,y,w,h)
    c.fill()


def line(c,x,y,x1,y1,color,width=1,a=1):
    ink(c,color,a)
    c.set_line_width(width)
    c.move_to(x,y)
    c.line_to(x1,y1)
    c.stroke()


def poly(c,points,color,a=1):
    ink(c,color,a)
    c.move_to(*points[0])
    for p in points[1:]:
        c.line_to(*p)
    c.close_path()
    c.fill()


def circle(c,x,y,r,color,width=0,a=1,start=0,end=tau):
    ink(c,color,a)
    c.new_sub_path()  # Never connect an outlined circle to the previous text cursor.
    c.arc(x,y,r,start,end)
    if width:
        c.set_line_width(width)
        c.stroke()
    else:
        c.fill()


def word(c, text, x, y, size, color=WHITE, face="DM Sans Bold", room=1200, align=0, a=1):
    """Single line, centered by ink height. Never evaluate text as markup."""
    font=Pango.FontDescription()
    font.set_family(face.removesuffix(" Bold"))
    font.set_weight(Pango.Weight.BOLD)
    font.set_absolute_size(size*Pango.SCALE)
    layout=PangoCairo.create_layout(c)
    layout.set_font_description(font)
    layout.set_single_paragraph_mode(True)
    layout.set_text(str(text),-1)
    rect=layout.get_pixel_extents()[0]
    scale=max(.70,min(1,room/max(1,rect.width)))
    if rect.width*scale>room:
        layout.set_width(int(room*Pango.SCALE/scale))
        layout.set_ellipsize(Pango.EllipsizeMode.END)
        rect=layout.get_pixel_extents()[0]
    c.save()
    c.translate(x-align*rect.width*scale,y)
    c.scale(scale,scale)
    c.move_to(-rect.x,-rect.y-rect.height/2)
    ink(c,color,a)
    PangoCairo.show_layout(c,layout)
    c.restore()


def display(c,text,x,y,size,*args,**kw):
    word(c,text,x,y,size,*args,face="Barlow Condensed Bold",**kw)


@lru_cache(maxsize=4)
def scaled_logo(width):
    scale=width/LOGO.get_width()
    img=cairo.ImageSurface(cairo.FORMAT_ARGB32,width,int(scale*LOGO.get_height())+1)
    c=cairo.Context(img)
    c.scale(scale,scale)
    c.set_source_surface(LOGO)
    c.get_source().set_filter(cairo.FILTER_BEST)
    c.paint()
    return img


def logo(c,x,y,w):
    scale=c.get_matrix().xx
    c.save()
    c.translate(x,y)
    c.scale(1/scale,1/scale)
    c.set_source_surface(scaled_logo(round(w*scale)))
    c.paint()
    c.restore()


def palm(c,x,y,s):
    c.save()
    c.translate(x,y)
    c.scale(s,s)
    poly(c,[(-10,0),(-4,-44),(-6,-93),(-24,-151),(-19,-154),(3,-95),(10,-44),(9,0)],INK)
    c.translate(-21,-151)
    for i,angle in enumerate([.42,-.14,-.64,-1.26,-1.96,-2.54,-3.03,-3.59,-4.12]):
        c.save()
        c.rotate(angle)
        length=72+17*sin(i*3.5)
        c.scale(length/80,1 if i<4 else -1)
        c.move_to(0,0)
        c.curve_to(20,-35,67,-24,82,12)
        for j in range(8,0,-1):
            t=j/8
            c.line_to(80*t,14-92*t*(1-t))
            c.line_to(80*t-9,6-92*t*(1-t))
        ink(c,INK)
        c.fill()
        c.restore()
    c.restore()


def emblem(c,et,t,accent):
    """A moving cut-paper silhouette behind a surveying reticle."""
    c.save()
    c.translate(945,355)
    k=.86+.14*ramp(t,.08,.62)
    c.scale(k,k)
    c.save()
    c.arc(0,0,207,0,tau)
    c.clip()
    sky=cairo.LinearGradient(0,-206,0,130)
    sky.add_color_stop_rgb(0,*rgb("c95137" if et else "1253a6"))
    sky.add_color_stop_rgb(1,*rgb("ffcf75" if et else "78f4ea"))
    c.set_source(sky)
    c.paint()
    sun=-36-6*t
    circle(c,53,sun,87,"ffdc80" if et else "8cffff",a=.38)
    circle(c,53,sun,75,"fff5c1" if et else "d6fff6")
    for y in range(-200,200,6):
        line(c,-215,y,215,y,INK,1,.085)
    for j,color in enumerate(("bf643b","984032","532832") if et else ("2e81ae","135286","162e50")):
        pts=[(-230,216)]
        for i in range(-23,24):
            x=i*10
            p=x+8*t*(j+1)
            y=10+j*34+sin(p*.021+j*2)*27+cos(p*.046+j*3)*7
            if not et:
                y+=18*sin(i*5+j*2)+9*sin(i*4+j*5)-48
            pts.append((x,y))
        poly(c,pts+[(230,216)],color)
    if et:
        for x,y,w,h in [(79,22,30,61),(115,35,28,46),(45,48,42,52),(140,56,44,40)]:
            box(c,x,y,w,h,"532832")
            for i in range(0,w,9):
                box(c,x+i,y-4,5,5,"532832")
            box(c,x+9,y+12,4,9,"ffb466")
        palm(c,-93,118,1.2)
        palm(c,-155,115,.71)
        for i in range(3):
            x=9+i*37+7*t
            y=-107-24*sin(i*5)
            line(c,x,y,x-8,y-4,INK,2)
            line(c,x,y,x+8,y-5,INK,2)
    else:
        # Field radar mast, stays legible even at phone size.
        for dx in (-1,1):
            line(c,-68+dx*43,132,-68+dx*9,-34,INK,9)
            for y in range(0,105,35):
                line(c,-68+dx*(16+y*.2),y,-68-dx*(23+y*.2),y+35,INK,4)
        c.save()
        c.translate(-68,-44)
        c.rotate(-.58)
        c.scale(1,.48)
        circle(c,0,0,82,INK,start=0,end=pi)
        c.restore()
        for x,y in [(-131,0),(-2,-87)]:
            line(c,x,y,-105,-110,INK,3)
        circle(c,-105,-110,6,INK)
        for i in range(3):
            circle(c,-105,-110,16+12*i,WHITE,3,.8,3.64,4.68)
        for x,h in [(54,61),(90,91),(134,57),(159,106)]:
            for i in range(4):
                y=114-h+i*h*.16
                d=h*(.16+.04*i)
                poly(c,[(x,y),(x-d,y+h*.57),(x+d,y+h*.57)],INK)
    poly(c,[(-225,99),(-140,84),(-85,95),(-30,124),(20,114),(72,92),(174,86),(225,103),(225,225),(-225,225)],INK)
    c.restore()
    circle(c,0,0,213,accent,1,.8)
    for j in range(120):
        a=j*tau/120+t*.036
        r=235 if not j%10 else 225 if not j%2 else 222
        line(c,218*cos(a),218*sin(a),r*cos(a),r*sin(a),accent,2 if j%10==0 else 1,.75)
    for i in range(4):
        a=i*pi/2
        circle(c,0,0,246,accent,4,.92,a+.05,a+.05+1.17*ramp(t,.15,.84))
        line(c,239*cos(a),239*sin(a),260*cos(a),260*sin(a),WHITE,2)
    a=t*.62
    circle(c,246*cos(a),246*sin(a),6,WHITE)
    c.restore()


@lru_cache(maxsize=2)
def terrain(et):
    layer=cairo.ImageSurface(cairo.FORMAT_ARGB32,1280,720)
    c=cairo.Context(layer)
    c.set_source_rgb(*rgb("111824" if et else "071728"))
    c.paint()
    accent="ffac5e" if et else "46ddff"
    grad=cairo.RadialGradient(940,340,120,940,340,820)
    grad.add_color_stop_rgba(0,*rgb(accent),.20)
    grad.add_color_stop_rgba(1,*rgb(INK),0)
    c.set_source(grad)
    c.paint()
    for x in range(0,1280,48):
        line(c,x,0,x,720,MUTED,1,.07)
    for y in range(0,720,48):
        line(c,0,y,1280,y,MUTED,1,.07)
    for x,y in [(995,319),(-74,822)]:
        for j in range(18,62):
            r=j*10
            for i in range(301):
                a=tau*i/300
                l=r*(1+.12*cos(a*3+j*.025)+.045*sin(a*8+j*.1)+.023*cos(a*14+j*.08))
                px=x+l*cos(a)
                py=y+.76*l*sin(a)
                (c.line_to if i else c.move_to)(px,py)
            ink(c,accent,.18 if j%5==0 else .085)
            c.set_line_width(1)
            c.stroke()
    return layer


def banner(c, data, accent):
    logo(c,59,43,166)
    line(c,254,47,254,87,MUTED,1,.55)
    word(c,"CAMPAIGNS",282,68,18,MUTED)
    if data.get("illustrated"):
        word(c,"ILLUSTRATED EXHIBITION",1215,68,18,WHITE,align=1)
    elif all(p["bot"] for p in data["roster"]):
        word(c,"BOT EXHIBITION",1159,68,16,WHITE,align=1)
        for j in range(3):
            x=1179+j*13
            poly(c,[(x,77),(x+6,59),(x+14,59),(x+8,77)],accent,.4+.3*j)


def intro(c,d,t,accent):
    c.set_source_surface(terrain(d["et"]))
    c.paint()
    banner(c,d,accent)
    if d.get("illustrated"):
        d["art"](c,t,accent)
    else:
        emblem(c,d["et"],t,accent)
    et=d["et"]
    fade=ramp(t,0,.3)
    game="WOLFENSTEIN  /  ENEMY TERRITORY" if et else "OPENRA  /  RED ALERT"
    word(c,d.get("game",game),65,181,22,MUTED,a=fade)
    box(c,65,215,6,46,accent,fade)
    display(c,d["title"].upper(),86,237,55,accent,room=545,a=fade)
    stage=ramp(t,.14,.42)
    display(c,d["chapter"].upper(),59,354+18*(1-stage),182,room=586,a=stage)
    line(c,65,467,615,467,accent,2,.75*stage)
    teams=list(dict.fromkeys(p["team"] for p in d["roster"]))
    for idx,team in enumerate(teams):
        players=[p["name"] for p in d["roster"] if p["team"]==team]
        y=507+idx*52
        appear=ramp(t,.48+idx*.12,.32)
        display(c,team.upper(),65,y,27,team_color(team,et,accent),room=100,a=appear)
        word(c,"   /   ".join(players),186,y,26 if et else 29,room=485,a=appear)
    line(c,65,630,1215,630,WHITE,1,.22)
    word(c,f'STAGE   {d["mission"]:02}     /     {d.get("stages",5):02}',65,660,20,MUTED)
    word(c,d.get("mode","3  vs  3     /     OBJECTIVE" if et else "1  vs  1     /     DUEL"),1215,660,20,WHITE,align=1)


def team_color(team,et,accent):
    if et:
        return accent if team=="Axis" else BLUE
    return accent if team=="North" else "ffa377"


def stats(c,d,t,accent):
    c.set_source_surface(terrain(d["et"]))
    c.paint()
    banner(c,d,accent)
    et=d["et"]
    label=f'{d["title"].upper()}    /    {d["chapter"].upper()}    /    FINAL REPORT'
    word(c,label,65,137,19,accent,room=900)
    if d["seconds"]:
        minute,second=divmod(d["seconds"],60)
        word(c,f"MATCH   {minute:02}:{second:02}",1214,137,19,MUTED,align=1)
    display(c,d["winner"],62,206,90,room=753)
    if et and d["chapter"]=="Oasis":
        ending = "The convoy breaks through." if d["winner"]=="Allies" else "The convoy stalls at Oasis."
        word(c,ending,640,211,28,WHITE,room=530,align=.5)
    display(c,"VICTORY",1216,206,64,accent,align=1)
    line(c,65,272,1215,272,accent,2,.8)
    cols=[("KILLS","kills"),("DEATHS","deaths"),("ASSISTS","assists"),("XP","xp")] if et else [
          ("FINAL HITS","hits"),("LOSSES","losses"),("MAPS WON","wins")]
    offset=734 if et else 758
    dx=(1165-offset)/(len(cols)-1)
    word(c,"SQUAD" if et else "SIDE",85,307,17,MUTED)
    word(c,"PLAYER" if et else "COMMANDER",246,307,17,MUTED)
    for i,(text,_) in enumerate(cols):
        word(c,text,offset+dx*i,307,20,MUTED,align=.5)
    for i,p in enumerate(sorted(d["roster"],key=lambda p:(p["outcome"]!="Won",-p.get("kills",0)))):
        won=p["outcome"]=="Won"
        side=team_color(p["team"],et,accent)
        h=47 if et else 99
        y=(330 if et else 337)+h*i+(9 if et and i>=3 else 0)
        enter=ramp(t,.08+i*.055,.29)
        if not enter:
            continue
        c.save()
        c.rectangle(62,y,1155,h)
        c.clip()
        c.push_group()
        box(c,64,y,1152,h-3,"122536",.98)
        box(c,64,y,1152,h-3,side,.07 if won else .01)
        box(c,64,y,5,h-3,side)
        mid=y+h/2-2
        display(c,p["team"].upper(),85,mid,24 if et else 31,side,room=135)
        word(c,p["name"],246,mid,26 if et else 35,room=336 if p["bot"] else 395)
        if p["bot"]:
            box(c,597,mid-11,50,22,MUTED,.16)
            word(c,"BOT",622,mid,14,MUTED,align=.5)
        for col,(_,key) in enumerate(cols):
            display(c,str(p[key]),offset+dx*col,mid,36 if et else 49,
                    side if col==len(cols)-1 else WHITE,align=.5,room=110)
        c.pop_group_to_source()
        c.paint_with_alpha(enter)
        c.restore()
    if not et:
        word(c,"Final hits include enemy units and structures.",65,573,20,MUTED)
    word(c,"NEXT MISSION    /    "+d["nextMap"].upper() if d["nextMap"] else "CAMPAIGN COMPLETE",
         65,670,19,accent,room=970,a=ramp(t,.4,.28))
    for i in range(3):
        x=1150+i*21
        poly(c,[(x,661),(x+8,661),(x+16,670),(x+8,679),(x,679),(x+8,670)],accent,.4+.6*sin(t*4-i)**2)


def ident(c,t):
    box(c,0,0,1280,720,INK)
    for i in range(3):
        u=ramp(t,i*.09,.87)
        circle(c,640,360,110+390*u,BLUE,2,.22*(1-u))
    c.save()
    size=round(570+30*ramp(t,0,.55))
    logo(c,640-size/2,360-size*.155,size)
    c.restore()


def stripe(c,d,t,accent):
    # Only display the lower third once per camera. Keep the sight line clear.
    shot=next((s for s in d["clips"] if s["start"]<=t<s["end"]),None)
    if not shot:
        return
    began=shot["start"]
    span=min(4,shot["end"]-began-.06)
    u=t-began
    amount=ramp(u,0,.18)*(1-ramp(u,span-.24,.24))
    if amount<=0:
        return
    p=next((p for p in d["roster"] if p["seat"]==shot["seat"]),None)
    if p:
        accent=team_color(p["team"],d["et"],accent)
    c.save()
    c.rectangle(45,546,510,131)
    c.clip()
    c.push_group()
    poly(c,[(50,557),(541,557),(520,652),(50,652)],INK,.94)
    box(c,50,557,6,95,accent)
    word(c,p["name"] if p else shot["label"],78,590,32,room=353 if p and p["bot"] else 419)
    if p and p["bot"]:
        box(c,454,577,54,25,WHITE,.14)
        word(c,"BOT",481,590,15,align=.5)
    sub=(p["team"]+"    /    "+shot["label"]) if p else d["chapter"]
    display(c,sub.upper(),78,628,23,accent,room=420)
    c.pop_group_to_source()
    c.paint_with_alpha(amount)
    c.restore()


def feed(c,d,time):
    active=[(shot["seat"],hit["opponent"],time-hit["time"]) for shot in d["clips"]
            for hit in shot["moments"] if 0 <= time-hit["time"] < 2.15]
    if not active:
        return
    shooter,target,age=active[-1]
    roster={p["seat"]:p for p in d["roster"]}
    a,b=roster[shooter],roster[target]
    if a["team"]==b["team"]:
        return
    c.save()
    amount=ramp(age,0,.11)*(1-ramp(age,1.95,.2))
    c.rectangle(722,48,500,58)
    c.clip()
    c.push_group()
    box(c,722,48,500,58,INK,.9)
    for person,x,align in [(a,941,1),(b,1003,0)]:
        word(c,person["name"],x,77,23,team_color(person["team"],True,"ffb760"),room=200,align=align)
    circle(c,972,77,11,WHITE,2)
    for i in range(4):
        x,y=cos(i*pi/2),sin(i*pi/2)
        line(c,972+6*x,77+6*y,972+16*x,77+16*y,WHITE,2)
    c.pop_group_to_source()
    c.paint_with_alpha(amount)
    c.restore()


# The brief establishes the stakes. Match claims below use observed events only.
ORDERS = {
    "Blitz": ("The first train leaves at dawn.", "Two commanders race to control the line."),
    "Sidestep": ("A gap opens in the patrols.", "Who will risk sending armor through?"),
    "Ore Lord": ("The rail line is hungry.", "Every tank depends on the ore trucks."),
    "Behind the Veil": ("A column moves beyond the tracks.", "Find it before it finds the rail yard."),
    "Pitfight": ("One train left. Two commanders.", "The last stretch of track is at stake."),
    "Oasis": ("Two guns block the convoy.", "The Allies must destroy both. Axis must defend one."),
}


def briefing(c,d,t,accent):
    c.set_source_surface(terrain(d["et"]))
    c.paint()
    a,b = d.get("orders") or ORDERS[d["chapter"]]
    banner(c,d,accent)
    word(c,f'STAGE  {d["mission"]:02}     /     {d["chapter"].upper()}',67,231,28,accent)
    display(c,a,62,338,91,room=1150,a=ramp(t,0,.18))
    word(c,b,67,444,39,WHITE,room=1140,a=ramp(t,.12,.26))


def story_beat(c,d,play,accent):
    for idx,shot in enumerate(d["clips"]):
        age=play-shot["start"]
        hold=min(4.2,shot["end"]-shot["start"])
        if not 0 <= age < hold or not shot.get("caption"):
            continue
        reveal=ramp(age,0,.16)*(1-ramp(age,hold-.23,.23))
        c.save()
        c.rectangle(49,41,662,100)
        c.clip()
        c.push_group()
        box(c,50,44,652,90,INK,.92)
        box(c,50,44,6,90,accent)
        word(c,f'{idx+1:02}    /    '+shot["label"].upper(),76,68,18,accent,room=595)
        word(c,shot["caption"],76,105,29,room=599)
        c.pop_group_to_source()
        c.paint_with_alpha(reveal)
        c.restore()
        break


def scene(c,d,frame):
    fps=d["fps"]
    t=frame/fps
    play=(frame-d["lead"])/fps
    report=(frame-d["lead"]-d["gameplay"])/fps
    remaining=(d["frames"]-frame)/fps
    accent=d.get("accent","ffb760" if d["et"] else "59e2eb")
    if t < 1.25:
        ident(c,t)
    elif t < 5.6:
        intro(c,d,t-1.25,accent)
    elif play < 0:
        briefing(c,d,t-5.6,accent)
    elif report < 0:
        if d.get("illustrated"):
            d["draw"](c,d,play,accent)
        else:
            story_beat(c,d,play,accent)
            if not d.get("burnedCredits"):
                stripe(c,d,play,accent)
                if d["et"]:
                    feed(c,d,play)
    elif remaining < 1.65:
        ident(c,1.65-remaining)
    else:
        if d.get("illustrated"):
            d["closing"](c,d,report,accent)
        else:
            stats(c,d,report,accent)
        box(c,0,0,1280,720,INK,1-ramp(remaining,1.65,.24))
    # Keep the cut into play on the downbeat. Only the brand fades to dark.
    if 1.06<t<1.25:
        box(c,0,0,1280,720,INK,ramp(t,1.06,.19))
    elif 1.25<=t<1.45:
        box(c,0,0,1280,720,INK,1-ramp(t,1.25,.2))
    if -.32<report<0:
        box(c,0,0,1280,720,INK,ramp(report,-.32,.32))
    if min(t,remaining)<.14:
        box(c,0,0,1280,720,INK,1-ramp(min(t,remaining),0,.14))


def encode(folder,d,width,height):
    from soundtrack import compose
    fps=d["fps"]
    compose(folder/"sting.wav",d)
    source=["ffmpeg","-nostdin","-v","error","-xerror","-threads","2","-i","action.mp4",
            "-vf",f"fps={fps}","-an","-pix_fmt","bgra","-f","rawvideo","pipe:1"]
    if d.get("illustrated"):
        source=["ffmpeg","-v","error","-f","lavfi","-i",f"color=s={width}x{height}:r={fps}",
                "-frames:v",str(d["gameplay"]),"-pix_fmt","bgra","-f","rawvideo","pipe:1"]
    sink=["ffmpeg","-nostdin","-v","error","-f","rawvideo","-pix_fmt","bgra","-r",str(fps),
          "-s",f"{width}x{height}","-i","pipe:0","-i","sting.wav","-c:v","libx264","-crf","17",
          "-pix_fmt","yuv420p","-threads","4","-preset","fast","-maxrate","7800k","-bufsize","7800k","-c:a","aac","-b:a","224k",
          "-movflags","+faststart","recap.mp4"]
    stride=width*4
    with subprocess.Popen(source,cwd=folder,stdout=subprocess.PIPE) as decoder, \
            subprocess.Popen(sink,cwd=folder,stdin=subprocess.PIPE) as encoder:
        try:
            raw=bytearray(stride*height)
            opening=decoder.stdout.read(len(raw))
            if len(opening)!=len(raw):
                raise ValueError("No gameplay")
            for i in range(d["frames"]):
                if i<=d["lead"]:
                    raw[:]=opening
                elif i<d["lead"]+d["gameplay"]:
                    if decoder.stdout.readinto(raw)!=len(raw):
                        raise ValueError("Short action stream")
                surface=cairo.ImageSurface.create_for_data(raw,cairo.FORMAT_RGB24,width,height,stride)
                ctx=cairo.Context(surface)
                ctx.scale(width/1280,height/720)
                scene(ctx,d,i)
                surface.flush()
                encoder.stdin.write(raw)
                surface.finish()
            encoder.stdin.close()
            if decoder.stdout.read(1) or decoder.wait(30) or encoder.wait(90):
                raise ValueError("Recap transcode failed")
        finally:
            for proc in (decoder,encoder):
                if proc.poll() is None:
                    proc.kill()
