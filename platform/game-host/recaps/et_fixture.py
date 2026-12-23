"""Dead Letter camera proof for isolated, locally generated bot fixtures only.
Never accept a demo from a player. sv_84 can contain console commands and userinfo.
"""
from dataclasses import dataclass, field
import argparse
import json
import os
from pathlib import Path
import re
import shutil
import signal
import socket
import subprocess
import tempfile
import time
from render import assemble, verify, probe

FPS = 50
STEP_MS = 1000 // FPS


@dataclass
class View:
    start: int
    end: int
    slot: int
    label: str
    stride: int = 1
    seat: int | None = None
    moments: list = field(default_factory=list)
    caption: str | None = None

    def frames(self):
        return round((self.end-self.start)/STEP_MS)


def direct(log, slots=None):
    """Read only engine-stamped events and game-assigned callsigns. Times in server ms."""
    names = {}
    live = None
    events = []
    moments = []
    end = None
    for line in log:
        line = re.sub(r"\x1b\[[\d;]*m", "", line)
        stamp = re.match(r"^\s*(\d+) (.*)", line)
        if not stamp:
            continue
        t, text = int(stamp[1]), stamp[2]
        name = re.match(r"ClientUserinfoChanged: ([0-7]) n\\(Morse|Hawk|Sparrow|Duke|Piper|Flint)\\", text)
        if name:
            names[int(name[1])] = name[2]
        if text.startswith("DEMO: Recording server-side demo "):
            live = t
        if live is None:
            continue
        if text.startswith("DEMO: Stopped recording"):
            end = t
            break
        kill = re.match(r"Kill: ([0-7]) ([0-7]) (\d+):", text)
        objective = re.match(r"(Repair|Dynamite_Plant|Dynamite_Diffuse|Objective_Destroyed): ([0-7])\b", text)
        if objective:
            label = {"Repair":"Engineers","Dynamite_Plant":"Charge set","Dynamite_Diffuse":"Defused",
                     "Objective_Destroyed":"Breach"}[objective[1]]
            events.append((t, int(objective[2]), label, True))
        if kill and kill[1]!=kill[2] and "MOD_LANDMINE" not in text:
            slot,victim=int(kill[1]),int(kill[2])
            if slots and slot in slots and victim in slots:
                events.append((t,slot,"First person",False))
                moments.append((t+1250,slot,slots[victim]))
            elif not slots and slot in names:
                events.append((t,slot,names[slot],False))
    if end is None or not events or end-live > 180000:
        raise ValueError("Need one closed short, active bot demo")
    # Engineers often face a wall throughout construction. Favor a nearby
    # firefight and let the objective set context instead of staring at tools.
    shots, remaining = [], 41000
    for t, slot, label, objective in events:
        if remaining < 4000:
            break
        if t>end-5000 or objective and any(abs(t-k)<2000 for k,_,_,o in events if not o):
            continue
        # In the Oasis server demo, client events appear ~1.25s later on the
        # spectator clock. Hold through the hit before switching players.
        start = max(live+6000,t-(1900 if objective else 5000),shots[-1].end if shots else 0)
        # Leave room for the objective announcement after the spectator delay.
        stop = min(end-3500,t+(3350 if objective else 2150),start+remaining)
        if t <= start or stop-start < 2750:
            continue
        if shots and shots[-1].slot == slot and shots[-1].label == label and shots[-1].end == start:
            shots[-1].end = stop
        else:
            shots.append(View(start,stop,slot,label,seat=slots[slot] if slots else None))
        remaining -= stop-start
    if not shots:
        raise ValueError("No camera targets")
    for shot in shots:
        shot.moments=[(tick-shot.start,seat) for tick,slot,seat in moments
                      if slot==shot.slot and shot.start<=tick<shot.end]
    return shots


def commands(views, tick):
    """ET Legacy 2.86.2 runs the command buffer twice per client frame.
    Let ET write each frame before advancing the next 20ms of the demo.
    """
    script = []
    for i, v in enumerate(views):
        if not 0 <= v.slot < 8 or v.end <= v.start or v.start < tick - STEP_MS:
            raise ValueError("Invalid replay segment")
        gap = v.start - tick
        if gap > 0:
            # Skip only off-camera time, then settle the interpolating spectator.
            fast = max(0, (gap - 700) // 100)
            if fast:
                script += ["fixedtime 100", f"wait {2*fast}"]
                tick += 100*fast
        if not i or v.slot != views[i-1].slot:
            script.append(f"follow {v.slot}")
        script.append(f"fixedtime {STEP_MS}")
        settle = round((v.start - tick) / STEP_MS)
        if settle > 0:
            script.append(f"wait {2*settle}")
            tick += STEP_MS*settle
        script += ["cl_forceavidemo 1", f"cl_avidemo {FPS}",
                   f"wait {2*v.frames()}", "stopvideo", "cl_forceavidemo 0"]
        tick += STEP_MS*v.frames()
    return script + ["wait 6", "quit"]


def capture(root, demo, tmp, views):
    if socket.if_nameindex()!=[(1,"lo")] or os.environ.get("DISPLAY"):
        raise ValueError("Use an isolated network namespace, no display or desktop")
    home=tmp/"home"
    path=home/"legacy/svdemos"
    path.mkdir(parents=True)
    shutil.copyfile(demo,path/"pbmission.sv_84")
    env=dict(HOME=str(home),PATH="/usr/bin:/bin",LIBGL_ALWAYS_SOFTWARE="1",GALLIUM_DRIVER="llvmpipe",
             LP_NUM_THREADS="4",SDL_AUDIODRIVER="dummy")
    args=["xvfb-run","-a","-s","-screen 0 1280x720x24","./etl.x86_64"]
    for k,v in dict(fs_basepath=root,fs_game="legacy",fs_homepath=home,net_ip="127.0.0.1",net_port=29711,
                    com_hunkMegs=512,com_introplayed=1,cl_autoupdate=0,cl_allowdownload=0,cg_draw2D=0,
                    cg_drawGun=1,sv_pure=0,r_mode=-1,r_customwidth=1280,r_customheight=720,r_fullscreen=0,
                    s_initsound=1,s_musicvolume=0,s_volume=0.8,s_useOpenAL=0,
                    com_maxfps=100,cl_timeNudge=30,cl_aviFrameRate=FPS,cl_avimotionjpeg=1,
                    cl_avidemotype=2).items():
        args+=["+set",k,str(v)]
    log=tmp/"playback.log"
    with log.open("wb") as output:
        client=subprocess.Popen(args+["+demo_play","pbmission"],cwd=root,env=env,stdin=subprocess.PIPE,
                                stdout=output,stderr=subprocess.STDOUT,start_new_session=True)
        def send(line):
            client.stdin.write((line+"\n").encode())
            client.stdin.flush()

        try:
            deadline=time.monotonic()+45
            locked=False
            while time.monotonic()<deadline and client.poll() is None:
                data=log.read_bytes()
                if not locked:
                    if re.search(rb"(?m)^\s*[1-9]\d+\s+8\s+\d+\s+0 ETLegacyPlayer",data):
                        send("fixedtime 1;wait 8;fixedtime")
                        locked=True
                    else:
                        send("status")
                hit=re.search(rb'(?m)^[ \t]*([1-9]\d+) "fixedtime" is: "1\b',data)
                if hit:
                    tick=int(hit[1])
                    print("Starting fixed-step demo capture at",tick,flush=True)
                    # Do not send large buffers through the engine console.
                    script=home/"legacy/pb-capture.cfg"
                    script.write_text("\n".join(commands(views,tick))+"\n",encoding="ascii")
                    send("exec pb-capture.cfg")
                    break
                time.sleep(.15)
            else:
                raise ValueError("Could not lock the local spectator clock")
            if client.wait(900):
                raise ValueError("ET replay failed")
        finally:
            if client.poll() is None:
                os.killpg(client.pid,signal.SIGKILL)
                client.wait()
            client.stdin.close()
    return encode(tmp,views)


def encode(tmp,views):
    data=(tmp/"playback.log").read_bytes()
    files=sorted((tmp/"home/legacy/videos").glob("*.avi"))
    if len(files)!=len(views):
        raise ValueError("Missing native camera take")
    for view,file in zip(views,files):
        # The engine prints the recording filename and final frame count with
        # its own server timestamps. Never use wall time to retime a camera.
        name=re.escape(b"videos/"+file.name.encode())
        opened=re.search(rb"(?m)^[ \t]*(\d+) "+name,data)
        closed=re.search(rb"(?m)^[ \t]*(\d+) Wrote (\d+):(\d+) \(v:a\) frames to: "+name,data)
        if (not opened or not closed or abs(int(opened[1])-view.start)>100 or
                abs(int(closed[1])-view.end)>100 or int(closed[2])!=view.frames()):
            raise ValueError("Camera drifted from server time")
        streams=probe(file)["streams"]
        stream=streams[0]
        if stream["avg_frame_rate"]!=f"{FPS}/1" or int(stream["nb_frames"])!=view.frames():
            raise ValueError("Dropped engine frames")
        if int(closed[3])!=view.frames() or len(streams)!=2 or streams[1]["codec_type"]!="audio":
            raise ValueError("Missing game audio")
        # ET's AVI muxer counts samples per channel, separately from the
        # audio blocks in the console log. A partial last block can still count.
        audio=streams[1]
        if (audio["codec_name"]!="pcm_s16le" or audio["channels"]!=2 or
                int(audio["nb_frames"])*FPS!=view.frames()*int(audio["sample_rate"])):
            raise ValueError("Game audio drifted from camera")
    with (tmp/"takes.txt").open("w") as out:
        for file in files:
            if not re.fullmatch(r"_\d{4}\.avi",file.name):
                raise ValueError("Unexpected camera filename")
            out.write("file home/legacy/videos/"+file.name+"\n")
    subprocess.run(["ffmpeg","-nostdin","-v","error","-xerror","-f","concat","-safe","1",
                    "-i",tmp/"takes.txt","-c:a","alac","-vf","scale=in_range=full:out_range=tv,format=yuv420p",
                    "-c:v","libx264","-preset","veryfast","-crf","16","-threads","3",tmp/"action.mp4"],
                   check=True,timeout=180)
    video,audio=probe(tmp/"action.mp4")["streams"]
    frames=sum(v.frames() for v in views)
    if int(video["nb_frames"])!=frames:
        raise ValueError("Lost video frames in edit")
    if abs(float(audio["duration"])*FPS-frames)>=1:
        raise ValueError("Game audio drifted in edit")
    # Check the complete bus before adding music. An individual shot can be quiet.
    pcm=subprocess.check_output(["ffmpeg","-nostdin","-v","error","-xerror","-i",tmp/"action.mp4",
                                 "-map","0:a:0","-f","s16le","-"],timeout=60)
    if not any(pcm):
        raise ValueError("Silent game audio")


def check_motion(video, frames, lead=0):
    """Measure gameplay alone. Exclude all title and report frames."""
    progress=subprocess.check_output([
        "ffmpeg","-nostdin","-v","error","-xerror","-threads","2","-ss",str(lead/FPS),"-t",str(frames/FPS),"-i",video,
        "-vf","mpdecimate","-an","-fps_mode","passthrough","-progress","pipe:1","-nostats","-f","null","-"
    ],text=True,timeout=120)
    counts=re.findall(r"(?m)^frame=[ \t]*(\d+)$",progress)
    # Allow short pauses for objectives, but reject a nominal 50 fps stream
    # with fewer than 30 visibly different frames per second across the edit.
    if not counts or int(counts[-1])*FPS < frames*30:
        raise ValueError("Too many repeated gameplay frames in ET replay")
    return int(counts[-1])


def fixture_story(folder):
    """In --pair the two lowest bot slots stand in for the human seats.
    Only this offline fixture can use that convention. Never match human
    accounts using a nickname, bot label or connection order.
    """
    report=(folder/"legacy/pb-final.txt").read_text().splitlines()
    _,map_id,winner,seconds=report[0].split()
    if len(report)!=7 or map_id!="oasis" or winner not in ("0","1"):
        raise ValueError("Use an Oasis fixture with a complete scoreboard")
    log=(folder/"log").read_text(errors="replace").splitlines()
    labels={}
    for raw in log:
        line=re.sub(r"\x1b\[[\d;]*m", "", raw)
        if "DEMO: Recording server-side demo " in line:
            break
        name=re.search(r"ClientUserinfoChanged: ([0-7]) n\\(?:\[BOT\])?([A-Za-z0-9_-]{1,24})\\t\\[12]\\",line)
        if name:
            labels[int(name[1])]=name[2]
    if len(labels)!=6:
        raise ValueError("Unclear fixture lineup")
    calls=json.loads((Path(__file__).resolve().parent.parent/"campaignSquads.json").read_text())
    seats={slot:i if i<2 else calls.index(labels[slot]) for i,slot in enumerate(sorted(labels))}
    if set(seats.values())!=set(range(6)):
        raise ValueError("Bot callsigns changed")
    roster=[]
    for i,line in enumerate(report[1:]):
        seat,side,bot,k,d,a,xp=map(int,line.split())
        if seat!=i or side!=2-seat%2 or bot!=int(i>=2) or min(k,d,a,xp)<0:
            raise ValueError("Unexpected fixture result")
        slot=next(n for n in seats if seats[n]==seat)
        roster.append(dict(seat=seat,name=labels[slot],team="Axis" if side==1 else "Allies",bot=True,
                           outcome="Won" if side==1+int(winner) else "Lost",kills=k,deaths=d,assists=a,xp=xp))
    return direct(log,seats),dict(theme="dead-letter",mission=1,chapter="Oasis",seconds=int(seconds),
                                  nextMap="Battery",roster=roster)


def oasis_captions(views, playback):
    # Use spectator time, just like the camera takes. Never print raw log text,
    # player chat or a change of control during an omitted stretch of play.
    messages = {
        "Allies have built the Oasis Water Pump!": ("Field engineer", "The Allies bring the water pump online."),
        "Allies capture the Old City!": ("Control point", "The Allies capture the Old City."),
        "Axis reclaim the Old City!": ("Control point", "Axis retakes the Old City."),
    }
    events = []
    for raw in playback.splitlines():
        line = re.sub(r"\x1b\[[\d;]*m", "", raw)
        match = re.fullmatch(r"\s*(\d+) (.+)", line)
        if match and match[2] in messages:
            events.append((int(match[1]), *messages[match[2]]))
    for shot in views:
        seen = [(label, text) for tick,label,text in events if shot.start <= tick < shot.end]
        changes = [text for label,text in seen if label=="Control point"]
        if len(changes)>1:
            shot.label = "Control point"
            shot.caption = f"The Old City changes hands {len(changes)} times."
        elif seen:
            shot.label,shot.caption = seen[0]


def finish(tmp,views,story):
    oasis_captions(views,(tmp/"playback.log").read_text(errors="replace"))
    duration=assemble(tmp,views,STEP_MS,1280,720,story,fps=FPS)
    digest=verify(tmp,duration,fps=FPS)
    check_motion(tmp/"recap.mp4",sum(v.frames() for v in views),lead=9*FPS)
    return digest


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("root",type=Path)
    parser.add_argument("fixture",type=Path)
    parser.add_argument("--output",type=Path,required=True)
    args=parser.parse_args()
    folder=args.fixture
    views,story=fixture_story(folder)
    with tempfile.TemporaryDirectory() as scratch:
        tmp=Path(scratch)
        capture(args.root.resolve(),folder/"legacy/svdemos/pbmission.sv_84",tmp,views)
        print(finish(tmp,views,story))
        args.output.mkdir(mode=0o700)
        for name in ["recap.mp4","poster.jpg","edit.json","action.mp4"]:
            shutil.copyfile(tmp/name,args.output/name)
