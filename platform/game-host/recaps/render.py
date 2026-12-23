"""Offline job. Run under a low-priority, networkless sandbox with no credentials."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
import time
from brief import plan
from director import load_shots

ENGINE = Path(os.environ.get("OPENRA_ENGINE", "/opt/recap/engine")).resolve()


def simulate(folder, name, width, height):
    log = folder / (name + ".log")
    env = dict(os.environ, PB_CAPTURE_DIR=str(folder), ALSOFT_DRIVERS="null",
               LIBGL_ALWAYS_SOFTWARE="1", GALLIUM_DRIVER="llvmpipe", LP_NUM_THREADS="4")
    with log.open("w") as out:
        subprocess.run(["timeout", "900", "xvfb-run", "-a", "-s", f"-screen 0 {width}x{height}x24",
                        "dotnet", "bin/OpenRA.dll", "Engine.EngineDir=..", "Engine.SupportDir="+str(folder),
                        "Game.Mod=ra", "Launch.Replay="+str(folder/"input.orarep"), "Graphics.Mode=Windowed",
                        f"Graphics.WindowedSize={width},{height}", "Graphics.VSync=False",
                        "Game.SendSystemInformation=False", "Game.CheckVersion=False"],
                       cwd=ENGINE, env=env, stdout=out, stderr=subprocess.STDOUT, check=True)
    if "opengl renderer: llvmpipe" not in log.read_text().lower() or not (folder/name).is_file():
        raise ValueError("Unverified software capture")


def capture(folder, ms, width, height, frames):
    fifo = folder/"frames.bgra"
    os.mkfifo(fifo, mode=0o600)
    # Accept pipe output only. Avoid multi-gigabyte raw frame files.
    sink = subprocess.Popen(["timeout", "930", "ffmpeg", "-nostdin", "-v", "error", "-f", "rawvideo",
                             "-framerate", f"1000/{ms}", "-pixel_format", "bgra", "-video_size",
                             f"{width}x{height}", "-i", "frames.bgra", "-an", "-pix_fmt", "yuv420p",
                             "-c:v", "libx264", "-preset", "veryfast", "-threads", "3", "-crf", "17",
                             "action.mp4"], cwd=folder)
    try:
        simulate(folder, "captured", width, height)
        if sink.wait(timeout=35):
            raise ValueError("Frame encoding failed")
    finally:
        if sink.poll() is None:
            sink.terminate()
            sink.wait(timeout=10)
        fifo.unlink(missing_ok=True)
    if int(probe(folder/"action.mp4")["streams"][0]["nb_frames"]) != frames:
        raise ValueError("Unexpected frame count")


def probe(file):
    return json.loads(subprocess.check_output(["ffprobe", "-v", "error", "-show_streams", "-show_format",
                                               "-of", "json", file]))


def assemble(folder, shots, ms, width, height, story, *, fps=30):
    from graphics import encode
    cut = plan(folder, shots, ms, story, fps)
    encode(folder, cut, width, height)
    length = cut["frames"]/fps
    offset = cut["lead"]/fps
    report = length - cut["tail"]/fps
    names = {p["seat"]:p["name"] for p in cut["roster"]}
    labels = [(0, offset, f'{cut["title"]} / {cut["chapter"]} / ' + " vs ".join(names.values()))]
    for clip in cut["clips"]:
        start = clip["start"]+offset
        stop = min(clip["end"]+offset, start+4)
        if stop > start:
            label = " / ".join(filter(None, (names.get(clip["seat"]), clip["label"])))
            labels.append((start,stop,label))
    labels.append((report,length,cut["winner"]+" / Victory"))
    (folder/"edit.json").write_text(json.dumps(dict(
        version=3,clips=cut["clips"],labels=labels,source="action.mp4",frameMs=ms,
        crop="full",audio={"score":cut["score"],"gameLUFS":-26,"voice":False},width=width,height=height,
        duration=length,leadSeconds=offset,reportAt=report,roster=cut["roster"],
        theme=story["theme"],mission=cut["mission"],fps=fps),indent=2))
    return length


def verify(folder, seconds, *, fps=30):
    video = folder/"recap.mp4"
    meta = probe(video)
    v, a = meta["streams"]
    if (v["codec_name"] != "h264" or a["codec_name"] != "aac" or
            a["channels"] != 2 or int(a["sample_rate"]) != 48000 or
            abs(float(v["duration"])-seconds) > .1 or abs(float(v["duration"])-float(a["duration"])) > .1
            or v["avg_frame_rate"] != f"{fps}/1" or video.stat().st_size > 64*1024**2):
        raise ValueError(f"Invalid delivery format or duration: {v['duration']} video {a['duration']} audio, "
                         f"{v['avg_frame_rate']} fps, {video.stat().st_size} bytes")
    subprocess.run(["ffmpeg", "-nostdin", "-xerror", "-v", "error", "-i", video, "-f", "null", "-"],
                   check=True, timeout=100)
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-ss", "3.5", "-i", video,
                    "-frames:v", "1", "-vf", "scale=640:360", folder/"poster.jpg"], check=True, timeout=20)
    return hashlib.sha256(video.read_bytes()).hexdigest()


def run(folder, height, reuse=False):
    import resource
    began = time.monotonic()
    if not reuse and any((folder/name).exists() for name in ("shots.csv","captured","analyzed","action.mp4")):
        raise ValueError("Use a fresh job folder")
    story = json.loads((folder/"story.json").read_text())
    if not reuse:
        simulate(folder, "analyzed", height*16//9, height)
    analysis = time.monotonic()
    shots, ms, width, height = load_shots(folder)
    capture(folder, ms, width, height, sum(s.frames() for s in shots))
    captured = time.monotonic()
    length = assemble(folder, shots, ms, width, height, story)
    digest = verify(folder, length)
    use = resource.getrusage(resource.RUSAGE_CHILDREN)
    metrics = dict(analysis=analysis-began, capture=captured-analysis, assembly=time.monotonic()-captured,
                   cpu=use.ru_utime+use.ru_stime, peakProcessKiB=use.ru_maxrss, seconds=length,
                   bytes=(folder/"recap.mp4").stat().st_size, sha256=digest)
    (folder/"verified.json").write_text(json.dumps(metrics))
    print(json.dumps(metrics))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("folder", type=Path)
    parser.add_argument("--height", type=int, choices=(720,1080), default=1080)
    parser.add_argument("--reuse-analysis", action="store_true")
    args = parser.parse_args()
    run(args.folder.resolve(), args.height, args.reuse_analysis)
