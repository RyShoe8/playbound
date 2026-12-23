"""Single-purpose spool uploader or render service. Only this process has network access."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import ssl
import stat
import subprocess
from framing import footer
import tempfile
import time
import urllib.request
from urllib.parse import urlsplit


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        raise ValueError("Unexpected redirect")


def request(url, data=None, headers=None, method=None):
    req = urllib.request.Request(url, data, headers or {}, method=method)
    opener = urllib.request.build_opener(NoRedirect, urllib.request.HTTPSHandler(context=ssl.create_default_context()))
    with opener.open(req, timeout=90) as res:
        content = res.read(64*1024**2+1)
        if len(content) > 64*1024**2:
            raise ValueError("Oversized object")
        return content


def api(action, **fields):
    base = os.environ["RECAP_SITE"]
    if not re.fullmatch(r"https://[a-z0-9.-]+", base):
        raise ValueError("Expected HTTPS origin")
    return json.loads(request(base+"/api/internal/campaign-recaps", json.dumps(dict(action=action, **fields)).encode(),
                              {"Authorization": "Bearer "+os.environ["RECAP_TOKEN"], "Content-Type": "application/json"}))


def object_url(url):
    cfg = urlsplit(url)
    if (cfg.scheme != "https" or cfg.netloc != os.environ.get("RECAP_ARCHIVE_HOST", "s3.rogly.net")
            or not re.match(r"^/[a-z0-9.-]+/campaign-recaps/v1/", cfg.path)):
        raise ValueError("Unexpected archive")
    return url


def put(url, body, mime):
    request(object_url(url), body, {"Content-Type": mime, "If-None-Match": "*",
                                   "Cache-Control": "private, no-store"}, "PUT")


def digest(data):
    return dict(sha=hashlib.sha256(data).hexdigest(), bytes=len(data))



def read_file(path, limit):
    # Treat files left by the sandbox as untrusted. Never follow a link out
    # of the job or block the credentialed process on a pipe/device.
    with os.fdopen(os.open(path, os.O_RDONLY | os.O_NONBLOCK | os.O_NOFOLLOW), "rb") as src:
        info = os.fstat(src.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or not 0 < info.st_size <= limit:
            raise ValueError("Unsafe transfer file")
        data = src.read(limit+1)
        if len(data) != info.st_size:
            raise ValueError("Changed transfer file")
        return data


def ingest():
    spool = Path(os.environ["PLAYBOUND_RECAP_SPOOL"])
    if not spool.is_absolute() or spool.resolve(strict=True)!=spool or spool.stat().st_mode & 0o077:
        raise ValueError("Spool must be a private canonical directory")
    for file in spool.glob("*.orarep"):
        hit = re.fullmatch(r"([a-f0-9]{24})-([a-f0-9]{32})\.orarep", file.name)
        if not hit or file.is_symlink() or not file.is_file():
            continue
        stat = file.stat()
        if time.time()-stat.st_mtime > 86400:
            file.unlink()
            continue
        if stat.st_nlink != 1 or not 20 < stat.st_size <= 64*1024**2:
            continue
        try:
            data = read_file(file, 64*1024**2)
            match = digest(footer(data))["sha"]
            job = api("offer", event=hit[1], attempt=hit[2], match=match, source=digest(data))
            if job.get("done"):
                file.unlink()
            elif job.get("put"):
                try:
                    put(job["put"], data, "application/octet-stream")
                except urllib.error.HTTPError as err:
                    if err.code != 412:
                        raise
                if api("stored", id=job["id"]).get("done"):
                    file.unlink()
        except Exception as exc:
            print("Spool transfer deferred", type(exc).__name__, flush=True)


def render():
    job = api("claim")
    if not job.get("lease"):
        return
    run = dict(id=job["id"], lease=job["lease"])
    try:
        with tempfile.TemporaryDirectory(prefix="pb-recap-") as temp:
            folder = Path(temp)
            data = request(object_url(job["download"]))
            metadata = footer(data)
            if digest(data) != job["source"] or digest(metadata)["sha"] != job["match"]:
                raise ValueError("Wrong replay")
            root = metadata.decode("utf8").split("Player@0:", 1)[0].splitlines()
            if any("\t"+k+": "+v not in root for k,v in (("Mod","ra"),("Version","release-20250330"),
                                                         ("MapUid",job["map"]))):
                raise ValueError("Wrong build or map")
            (folder/"input.orarep").write_bytes(data)
            (folder/"story.json").write_text(json.dumps(job["story"]))
            content = Path(os.environ["RECAP_RA_CONTENT"]).resolve(strict=True)
            (folder/"Content/ra").mkdir(parents=True)
            # Rootless Podman. The game sees one job, read-only game content and no secrets.
            subprocess.run(["podman","run","--rm","--pull=never","--network=none","--cap-drop=all",
                            "--security-opt=no-new-privileges","--read-only","--userns=keep-id",
                            "--tmpfs=/tmp:rw,size=256m","--pids-limit=256","--memory=4g","--cpus=4",
                            "--ulimit=fsize=268435456:268435456",
                            "--timeout=2100","-v",str(folder)+":/job:rw","-v",str(content)+":/job/Content/ra:ro",
                            "localhost/playbound-recaps:20250330","/job","--height",os.environ.get("RECAP_HEIGHT","1080")],
                           check=True, timeout=2150)
            verified = json.loads(read_file(folder/"verified.json", 2048))
            video = read_file(folder/"recap.mp4", 64*1024**2)
            poster = read_file(folder/"poster.jpg", 1024**2)
            if verified.pop("sha256") != digest(video)["sha"]:
                raise ValueError("Render changed")
            spec = dict(video=digest(video), poster=digest(poster), **run)
            links = api("export", **spec)
            put(links["video"], video, "video/mp4")
            put(links["poster"], poster, "image/jpeg")
            seconds = verified.pop("seconds")
            verified["queueMs"] = job["queueMs"]
            api("finish", seconds=seconds, metrics=verified, **spec)
            print("Verified recap delivered", seconds, "seconds", len(video), "bytes", flush=True)
    except Exception:
        api("fail", **run)
        raise


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("mode", choices=("ingest", "render"))
    parser.add_argument("--once", action="store_true")
    args = parser.parse_args()
    while True:
        try:
            (ingest if args.mode == "ingest" else render)()
        except Exception as e:
            print("Job deferred", type(e).__name__, flush=True)
            if args.once:
                raise SystemExit(1)
        if args.once:
            break
        time.sleep(30)
