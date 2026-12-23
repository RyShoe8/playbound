"""Edit the original stereo score to picture. Only mix the isolated game bus."""
from pathlib import Path
import subprocess

# The mastering lengths include the bumper and report. Names are fixed here,
# never resolved from a player, a replay filename or free-form title text.
# Values are (seconds, beats per minute after mastering).
SCORES = {
    "dead-letter": (56.48, 132*.89),
    "northline": (51.8, 144*.95),
    "series-mindustry": (31, 168*.954),
    "series-factorio": (31, 112*.957),
    "series-valorant": (31, 150*.956),
}


def score_edit(key, duration):
    length, bpm = SCORES[key]
    if abs(length-duration) < .001:
        return "[0:a]anull[music];"
    # Live games vary in length. Remove or repeat whole bars in the middle,
    # then adjust tempo slightly to land the original ending on the logo.
    bar = 240 / bpm
    skip = round((length-duration)/bar) * bar
    edited = length - skip
    tempo = f"atempo={edited/duration:.8f}[music];"
    if not skip:
        return "[0:a]" + tempo
    outgoing = edited/2
    incoming = outgoing + skip
    if incoming < 0 or outgoing+.18 > length:
        raise ValueError("Score too short for edit")
    return (f"[0:a]asplit=2[a][b];[a]atrim=end={outgoing+.18:.6f}[head];"
            f"[b]atrim=start={incoming:.6f},asetpts=PTS-STARTPTS[tail];"
            "[head][tail]acrossfade=d=0.18:c1=tri:c2=tri," + tempo)


def compose(path, cut):
    fps = cut["fps"]
    duration = cut["frames"] / fps
    lead = cut["lead"] / fps
    action = cut["gameplay"] / fps
    if not 11 <= duration <= 60:
        raise ValueError("Outside score duration")
    key = cut["score"]
    graph = score_edit(key, duration)
    inputs = ["-i", Path(__file__).with_name("scores") / (key+".flac")]
    if not cut.get("illustrated"):
        # ET exports sound with its camera takes. OpenRA writes a mono bus
        # clocked by selected simulation ticks, independent of display speed.
        raw = path.parent/"effects.s16"
        if cut["et"] and not raw.exists():
            inputs += ["-i", path.parent/"action.mp4"]
        else:
            if abs(raw.stat().st_size / 44100 - action) > .05:
                raise ValueError("Effects drifted from picture")
            inputs += ["-f","s16le","-ar","22050","-ac","1","-i",raw]
        # Soften hard perspective changes without moving a single sound.
        # After a repair, duck the next radio call as the camera leaves.
        transitions = ""
        if cut["et"]:
            for clip in cut["clips"][:-1]:
                end = clip["end"]
                fade = .85 if clip["label"] == "Field engineer" else .12
                transitions += (f"volume='if(lt(t,{end}),clip(({end}-t)/{fade},0,1)^2,"
                                f"clip((t-{end})/0.08,0,1))':eval=frame,")
        graph += (f"[1:a]atrim=duration={action},asetpts=PTS-STARTPTS,highpass=f=65,"
                  "aformat=channel_layouts=stereo,loudnorm=I=-26:TP=-9:LRA=8,aresample=48000,"
                  f"{transitions}afade=in:d=0.04,afade=out:st={action-.15}:d=0.15,adelay={round(lead*1000)}:all=1[game];"
                  "[music][game]amix=inputs=2:duration=first:normalize=0,")
    else:
        graph += "[music]"
    graph += (f"alimiter=limit=0.84:level=false:latency=true,apad,atrim=duration={duration},"
              f"afade=out:st={duration-.25}:d=0.25[out]")
    subprocess.run(["ffmpeg","-nostdin","-v","error",*inputs,"-filter_complex",graph,
                    "-map","[out]","-ar","48000","-ac","2","-y",path],check=True,timeout=60)
