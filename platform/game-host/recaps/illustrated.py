"""Rebuild the three fictional public previews from PlayBound campaign art."""
import argparse
from pathlib import Path
import subprocess
import cairo
from graphics import (HERE, INK, WHITE, MUTED, banner, box, circle, display,
                      encode, line, ramp, rgb, terrain, word)
from render import verify

STORIES = {
    "mindustry": dict(title="Keep the core alive", chapter="Fork", accent="71eed3",
        orders=("Five knocks on the copper line.", "The crew has five waves to keep the core alive."),
        beats=[
            ("WAVE  01", "First contact", "Ace feeds copper to both turrets.", "The eastern wall holds."),
            ("WAVE  04", "Supply cut", "A broken belt starves the west gun.", "Skye races to reconnect the line."),
            ("WAVE  05", "One last push", "Copper reaches the gun in time.", "Ace seals the breach.")],
        result="Core intact", metric="5 / 5", unit="WAVES CLEARED", nextMap="Maze",
        teaser="The cable runs deeper. Ten waves await."),
    "factorio": dict(title="Launch window", chapter="Copper line", accent="ffc277",
        orders=("A parcel crashes through the roof.", "Inside is an order for 100 electronic circuits."),
        beats=[
            ("12 CIRCUITS", "Cold start", "Ace fires up the iron furnaces.", "Skye feeds cable into the assembler."),
            ("48 CIRCUITS", "Short on iron", "Copper coils pile up on the belt.", "The assembler runs out of iron."),
            ("100 CIRCUITS", "Back on track", "A second furnace fills the gap.", "The last circuit drops into the chest.")],
        result="Order filled", metric="100 / 100", unit="CIRCUITS PRODUCED", nextMap="Night shift",
        teaser="The lab across the tracks just lit up."),
    "valorant": dict(title="After the buy round", chapter="Ascent", accent="ff92a1",
        orders=("A recording arrives a minute early.", "Footsteps in mid. A door slams. Who takes the opener?"),
        beats=[
            ("ROUND  01", "Opening read", "Red sends two players through mid.", "Blue rotates. Red slips onto A."),
            ("10  –  10", "Even again", "Blue shuts the door on the flank.", "A clean retake ties the score."),
            ("13  –  11", "An open site", "The rotation comes too late.", "Red takes B and closes out Ascent.")],
        result="Red wins", metric="13 – 11", unit="ROUNDS", nextMap="Bind",
        teaser="Red leads by one map. Next stop, the teleporters."),
}


def draw(c,d,t,color):
    index = int(t//5)
    age = t - index*5
    marker,headline,first,second = d["beats"][index]
    c.set_source_surface(terrain(False))
    c.paint()
    banner(c,d,color)
    # A moving view of this stage, with no art from subsequent chapters.
    c.save()
    c.rectangle(0,119,1280,454)
    c.clip()
    c.translate(940,346)
    scale = 1.33 + .12*index + .09*t/15
    c.scale(scale,scale)
    c.set_source_surface(d["image"],-808+35*age/5,-180)
    c.paint()
    c.restore()
    shade = cairo.LinearGradient(0,0,1000,0)
    for x,alpha in [(0,.97),(.52,.87),(.93,0)]:
        shade.add_color_stop_rgba(x,*rgb(INK),alpha)
    c.set_source(shade)
    c.rectangle(0,119,1280,454)
    c.fill()
    word(c,d["chapter"].upper()+"     /     "+marker,66,205,24,color)
    display(c,headline.upper(),62,302+22*(1-ramp(age,0,.32)),91,room=628)
    for i,s in enumerate([first,second]):
        word(c,s,67,411+51*i,33,room=630,a=ramp(age,.08+i*.36,.28))
    for j,beat in enumerate(d["beats"]):
        x=65+j*390
        active=j==index
        circle(c,x+7,644,6,color if active else MUTED,0 if active else 2)
        word(c,beat[0],x+29,644,21,color if active else MUTED)
    box(c,0,119,1280,454,INK,.75*(1-ramp(age,0,.18)))


def result(c,d,t,color):
    c.set_source_surface(terrain(False))
    c.paint()
    banner(c,d,color)
    word(c,d["title"].upper()+"     /     "+d["chapter"].upper(),65,191,25,color)
    display(c,d["result"].upper(),60,312,112,room=664)
    display(c,d["metric"],1215,291,106,color,align=1,room=423)
    word(c,d["unit"],1215,380,21,MUTED,align=1)
    line(c,65,448,1215,448,color,2,.65)
    word(c,"NEXT STAGE     /     "+d["nextMap"].upper(),65,526,25,color)
    word(c,d["teaser"],65,593,36,room=1150)


def build(game,folder):
    folder.mkdir(parents=True,exist_ok=True)
    art=HERE.parents[1]/"public/library-owned"/(game+".svg")
    subprocess.run(["ffmpeg","-v","error","-y","-i",art,"-vf","crop=1200:360:0:0",
                    "-frames:v","1",folder/"stage.png"],check=True)
    image=cairo.ImageSurface.create_from_png(str(folder/"stage.png"))

    def medallion(c,t,color):
        c.save()
        c.arc(942,355,215,0,6.284)
        c.clip()
        c.translate(942,355)
        c.scale(1.32,1.32)
        c.set_source_surface(image,-819+5*t,-180)
        c.paint()
        c.restore()
        circle(c,942,355,220,color,2)
        circle(c,942,355,235,WHITE,5,.85,t*.5,t*.5+1.25)

    teams = {"Red":["Ace","Nova","Pax","Remy","Rio"],"Blue":["Sky","Lux","Kite","Oak","Pip"]} if game=="valorant" else {"Crew":["Ace","Skye"]}
    roster=[dict(name=n,team=team) for team,names in teams.items() for n in names]
    fps=30
    cut=dict(STORIES[game],score="series-"+game,illustrated=True,game=game.upper(),et=False,mission=1,stages=3,
             mode="5  vs  5" if game=="valorant" else "CO-OP",roster=roster,art=medallion,
             image=image,draw=draw,closing=result,fps=fps,lead=9*fps,gameplay=15*fps,
             tail=7*fps,frames=31*fps)
    encode(folder,cut,1920,1080)
    print(game,verify(folder,31),flush=True)


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("folder",type=Path)
    args=parser.parse_args()
    for key in STORIES:
        build(key,args.folder/("series-"+key))
