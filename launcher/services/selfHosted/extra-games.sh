(
  set -euo pipefail
  export DEBIAN_FRONTEND=noninteractive
  prefix=/usr/local/lib/playbound
  install -d -m755 "$prefix"
  work=$(mktemp -d /tmp/playbound-extras.XXXXXXXX)
  trap 'rm -rf -- "$work"' EXIT
  cd "$work"
  apt-get -o Acquire::Retries=2 update
  apt-get -y --no-install-recommends install ca-certificates curl openjdk-21-jre-headless supertuxkart libboost-context1.83.0 libboost-filesystem1.83.0 libboost-iostreams1.83.0 libboost-locale1.83.0 libboost-random1.83.0
  fetch_package(){
    curl -qfLsS --proto '=https' --max-time 240 --retry 3 -o "$1" "$2"
    echo "$3  $1" | sha256sum -c -
  }
  # Mutable upstream URLs must never replace known-good files without an exact digest.
  # Keep the newer loader local to this game. Never upgrade the machine's libc.
  optional(){
    local result
    set +e
    ( set -e; "$@" )
    result=$?
    set -e
    if test "$result" != 0; then
      if test -n "${PB_FORGE_INSTALL_STATUS:-}"; then echo partial >"$PB_FORGE_INSTALL_STATUS"; fi
      echo "Could not install $1 ${2:-}. Check package availability and run maintenance." >&2
    fi
  }
  steam(){
    # Only the Steam downloader is installed here. A game downloads when its owner first starts it.
    if ! test -x /usr/games/steamcmd; then
      dpkg --add-architecture i386
      apt-get -o Acquire::Retries=2 update
      if ! apt-cache show steamcmd:i386 >/dev/null 2>&1; then
        cat >/etc/apt/sources.list.d/playbound-steam.sources <<'PB_STEAM_SOURCE'
Types: deb
URIs: http://archive.ubuntu.com/ubuntu/
Suites: noble
Components: multiverse
Architectures: i386
Signed-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg
PB_STEAM_SOURCE
        apt-get -o Acquire::Retries=2 update
      fi
      # The installer's consent text names the Steam Subscriber Agreement.
      echo 'steam steam/question select I AGREE' | debconf-set-selections
      echo "steam steam/license note ''" | debconf-set-selections
      apt-get -y --no-install-recommends install steamcmd:i386
    fi
    apt-get -y --no-install-recommends install libatomic1 libpulse0 libgdiplus libsqlite3-0
    test -x /usr/games/steamcmd
  }
  optional steam
  steam_libraries(){
    # Core Keeper needs a virtual display. Counter-Strike: Source and No More Room in Hell are 32-bit programs.
    apt-get -y --no-install-recommends install xvfb
    apt-get -y --no-install-recommends install libstdc++6:i386 libgcc-s1:i386 zlib1g:i386 libbz2-1.0:i386 libsdl2-2.0-0:i386
    apt-get -y --no-install-recommends install libcurl3t64-gnutls libcurl3t64-gnutls:i386
    if ! test -e /usr/lib/i386-linux-gnu/libtinfo.so.5 || ! test -e /usr/lib/i386-linux-gnu/libncurses.so.5; then
      # Ubuntu 24.04 dropped these two. Take only them from Ubuntu 22.04.
      printf '%s\n' 'Package: *' 'Pin: release a=jammy-security' 'Pin-Priority: 1' >/etc/apt/preferences.d/playbound-jammy
      cat >/etc/apt/sources.list.d/playbound-jammy.sources <<'PB_JAMMY_SOURCE'
Types: deb
URIs: http://security.ubuntu.com/ubuntu/
Suites: jammy-security
Components: universe
Architectures: amd64 i386
Signed-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg
PB_JAMMY_SOURCE
      apt-get -o Acquire::Retries=2 update
      apt-get -y --no-install-recommends install libtinfo5:amd64 libtinfo5:i386 libncurses5:amd64 libncurses5:i386
    fi
    test -x /usr/bin/Xvfb
    test -e /usr/lib/i386-linux-gnu/libtinfo.so.5
  }
  optional steam_libraries
  windows_games(){
    # Wine runs the servers that only exist for Windows. Totem Arts publishes its files compressed with xdelta3.
    dpkg --add-architecture i386
    apt-get -o Acquire::Retries=2 update
    apt-get -y --no-install-recommends install wine wine64 wine32:i386 xvfb xdelta3
    test -x /usr/lib/wine/wine64
    test -x /usr/bin/xdelta3
    test -e /usr/lib/i386-linux-gnu/wine/i386-unix/ntdll.so
  }
  optional windows_games
  openspades(){
    # Noble x64, CPython 3.12. No sdists, dependency resolution or system site packages.
    apt-get -y --no-install-recommends install python3-pip
    cat >pique.lock <<'PB_WHEELS'
Cython==0.29.37 --hash=sha256:e8af5975ecfae254d8c0051204fca995dda8f93cf9f0bbf7571e3cda2b0cef4d
aiohappyeyeballs==2.7.1 --hash=sha256:9243213661e29250eb41368e5daa826fc017156c3b8a11440826b2e3ed376472
aiohttp==3.11.18 --hash=sha256:40fbf91f6a0ac317c0a07eb328a1384941872f6761f2e6f7208b63c4cc0a7ff6
aiosignal==1.4.0 --hash=sha256:053243f8b92b990551949e63930a839ff0cf0b0ebbe0597b0f3fb19e1a0fe82e
attrs==26.1.0 --hash=sha256:c647aa4a12dfbad9333ca4e71fe62ddc36f4e63b2d260a37a8b83d2f043ac309
automat==25.4.16 --hash=sha256:04e9bce696a8d5671ee698005af6e5a9fa15354140a87f4870744604dcdd3ba1
constantly==23.10.4 --hash=sha256:3fd9b4d1c3dc1ec9757f3c52aef7e53ad9323dbe39f51dfd4c43853b68dfa3f9
frozenlist==1.8.0 --hash=sha256:494a5952b1c597ba44e0e78113a7266e656b9794eec897b19ead706bd7074383
hyperlink==21.0.0 --hash=sha256:e6b14c37ecb73e89c77d78cdb4c2cc8f3fb59a885c5b3f819ff4ed80f25af1b4
idna==3.22 --hash=sha256:31a31af1332d71003834bba75d6ace36b5c68932a27e803d745d3fb0e78988e4
incremental==24.11.0 --hash=sha256:a34450716b1c4341fe6676a0598e88a39e04189f4dce5dc96f656e040baa10b3
jinja2==3.1.6 --hash=sha256:85ece4451f492d0c13c5dd7c13a64681a86afae63a5f347908daf103ce6d2f67
markupsafe==3.0.4 --hash=sha256:8e124f974786f831d6043728e38296969d3579db8896fe004682f5758e613581
multidict==6.9.1 --hash=sha256:976fd7689d69ec78d67d31d38d396d8adb562f7e8368279f76aed4aa451fa06d
packaging==26.4 --hash=sha256:81383611a09c1bc0b08b76e0fd5829d7c6824c65b27a6aee339da133f4233ea2
pillow==10.4.0 --hash=sha256:86dcb5a1eb778d8b25659d5e4341269e8590ad6b4e8b44d9f4b07f8d136c414a
piqueserver==1.4.2 --hash=sha256:fd95af19510c5bf33a997442ae9cef206a4ea2ffe6fec9261fbae07ac272909a
propcache==0.5.4 --hash=sha256:2814ecd8e818f487bee4b0f921bc4d1c176cc5fc71ac0f072d0fa67eda4ac14b
pyenet==1.3.17 --hash=sha256:8e170c56d9c223c7ea23f56a237298ad4691cc6bdf6f0149728eb4989dec0fff
toml==0.10.2 --hash=sha256:806143ae5bfb6a3c6e736a764057db0e6a0e05e338b5630894a5f779cabb4f9b
twisted==26.10.0 --hash=sha256:3732f42af218925a0fe78d6668db55853f7fb532245a89a2669babe7d3000fa8
typing_extensions==4.16.0 --hash=sha256:481caa481374e813c1b176ada14e97f1f67a4539ce9cfeb3f350d78d6370c2e8
yarl==1.25.1 --hash=sha256:c6f117789d22dce188e5754e8bc65b7e6ebf8cb73963b9fa761f672a5883769d
zope_interface==8.7 --hash=sha256:90aef6e0a9924af18f60528895f2fc50cb634191939d65b10a96d9ced05030b5
PB_WHEELS
    local release="$prefix/releases/pique-$(sha256sum pique.lock | cut -d' ' -f1)"
    if ! test -d "$release"; then
      install -d -m755 "$prefix/releases"
      local stage
      stage=$(mktemp -d "$prefix/releases/.pique.XXXXXXXX")
      trap 'rm -rf -- "$stage"' EXIT
      /usr/bin/python3 -I -m pip --isolated install --no-cache-dir --only-binary=:all: --no-deps --require-hashes --target "$stage/lib" -r pique.lock
      PYTHONPATH="$stage/lib" /usr/bin/python3 -B -S -P -m piqueserver --help >/dev/null
      for name in classicgen random; do test -s "$stage/lib/piqueserver/config/maps/$name.txt"; done
      chmod -R a+rX "$stage/lib"
      mv -T "$stage/lib" "$release"
      rmdir "$stage"
      trap - EXIT
    fi
    ln -s "$release" current-pique
    mv -Tf current-pique "$prefix/openspades"
  }
  arena_shooter(){
    local game=$1 version=$2 target="$prefix/releases/$1-$2" stage
    if ! test -f "$target/.forge-ready"; then
      mkdir "$game"
      case "$game" in
        quake-ii-original)
          fetch_package q2.deb 'https://archive.ubuntu.com/ubuntu/pool/multiverse/y/yquake2/yamagi-quake2-core_8.30+dfsg-1_amd64.deb' b8bcd4c1113ea5da4fac33510f5d3be4962fd55403a5f8df27b7379756fc4f0d
          dpkg-deb -x q2.deb q2
          install -m755 q2/usr/lib/yamagi-quake2/q2ded "$game/"
          mkdir "$game/baseq2"
          install -m644 q2/usr/lib/yamagi-quake2/baseq2/game.so "$game/baseq2/"
          # Only copy the reviewed Original assets. Never import local binaries or configs.
          for pak in pak0.pak pak1.pak pak2.pak; do
            install -m644 "/opt/playbound-import/quake2/baseq2/$pak" "$game/baseq2/"
          done
          (cd "$game/baseq2"; sha256sum -c - <<'Q2_ASSETS'
1ce99eb11e7e251ccdf690858effba79836dbe5e32a4083ad00a13ecda491679  pak0.pak
678210ecd1b27dde1c645660333a1a7b139d849425793859657f804d379b62ad  pak1.pak
cb88d584ef939d08e24433a6cf86274737303fac2bbd94415927a75e6b269dd8  pak2.pak
Q2_ASSETS
          )
          ;;
        deus-ex-hx|sof-platinum)
          # Private retail assets only. Check the copied bytes against the
          # reviewed editions before allowing Wine to load any game libraries.
          test -x /usr/bin/wine
          test -e /usr/lib/i386-linux-gnu/wine/i386-unix/ntdll.so
          python3 -I - "$game" <<'PB_RETAIL'
from pathlib import Path
import hashlib, os, shutil, stat, sys
root = Path(sys.argv[1])
hx = root.name == 'deus-ex-hx'
source = Path('/opt/playbound-import') / ('Deus Ex' if hx else 'sof')
if source.resolve() != source:
    raise SystemExit('Expected a local game directory')
if hx:
    files = [p for name in ('Maps','Music','Textures','Sounds','System') for p in (source/name).iterdir()
             if p.suffix.lower() in ('.dat','.dll','.dx','.int','.u','.uax','.umx','.utx')
             and not p.name.lower().startswith('hx')]
    count, expected = 257, '9639daaa51cdd8bb4f234c4df174b6dcbb3a8f87a032369611285c6dcaddf90e'
else:
    files = [source/name for name in ('SoF.exe','A3Dsnd.dll','Defsnd.dll','EAXSnd.dll','EaxMan.dll','FFC10.dll',
             'FFC11.dll','a3dapi.dll','eax.dll','ref_gl.dll','base/gamex86.dll','base/player.dll',
             'base/gs.pak','base/pak0.pak','base/pak1.pak','base/pak2.pak','base/pak3.pak')]
    count, expected = 17, '0ab46063474bdaa9c177e24eca7df5d055eca4d7714f832faf767705c1b658bc'
digest = hashlib.sha256()
remaining = 1024**3
for file in sorted(files, key=str):
    if file.resolve() != file:
        raise SystemExit('Link in original game files')
    name = str(file.relative_to(source))
    dest = root/name
    dest.parent.mkdir(exist_ok=True)
    with os.fdopen(os.open(file, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), 'rb') as src, dest.open('xb') as out:
        info = os.fstat(src.fileno())
        remaining -= info.st_size
        if not stat.S_ISREG(info.st_mode) or remaining < 0:
            raise SystemExit('Invalid game file')
        shutil.copyfileobj(src, out)
    with dest.open('rb') as data:
        digest.update((name + '\0' + hashlib.file_digest(data, 'sha256').hexdigest() + '\n').encode())
if len(files) != count or digest.hexdigest() != expected:
    raise SystemExit('Verify the original files for ' + root.name)
PB_RETAIL
          if test "$game" = deus-ex-hx; then
            fetch_package hx.zip https://builds.hx.hanfling.de/testing/HX-0.9.89.4.zip 95fe3b1fcae3a834601b4fcdf5a6ca393aab1452f6165e82f345bd77769c3d5a
            python3 -I - "$game" <<'PB_HX'
import sys, zipfile
with zipfile.ZipFile('hx.zip') as archive:
    for name in ('HCC.exe','HCC.ini','HX.dll','HX.int','HX.u','HXDefault.ini','HXDefUser.ini'):
        archive.extract('System/'+name,sys.argv[1])
PB_HX
          fi
          ;;
        open-fortress|goldeneye-source|arma-3)
          local source="/opt/playbound-import/$game" archive build app
          if test "$game" = arma-3; then
            apt-get -y --no-install-recommends install net-tools
          elif test "$game" = goldeneye-source; then
            test -x /usr/bin/wine
            test -e /usr/lib/i386-linux-gnu/wine/i386-unix/ntdll.so
            archive=GoldenEye_Source_v5.0.6_full_server_windows.7z
            app=(+@sSteamCmdForcePlatformType windows)
          elif test "$game" = open-fortress; then
            archive=open_fortress.7z
            app=()
          fi
          # A pre-assembled, reviewed server can be imported offline. Otherwise
          # pair the owner's archive with Steam's SDK in an unprivileged staging tree.
          if test "$game" != arma-3 && ! test -d "$source"; then
            test -x /usr/games/steamcmd
            test -f "/opt/playbound-import/$archive"
            test "$(realpath -e "/opt/playbound-import/$archive")" = "/opt/playbound-import/$archive"
            apt-get -y --no-install-recommends install p7zip-full
            build="$work/.pb-update-$game-$(cat /proc/sys/kernel/random/uuid)"
            chmod 711 "$work"
            install -d -m700 "$build"
            install -m640 -g nogroup "/opt/playbound-import/$archive" "$build/mod.7z"
            chown nobody "$build"
            if test "$game" = open-fortress; then
              cat >"$work/assemble.py" <<'PB_ASSEMBLE_OF'
"""Assemble only the reviewed SDK/mod pair; never consume private server files."""
from pathlib import Path, PurePosixPath
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys

ARCHIVE_SHA = "4ac3451e099e8057af5e5ebe765c3b90fb5e6afdaeedaeb9d7a0ea47eb609b1e"
ARCHIVE_BYTES = 2617348367
SDK_BUILD = "6982827"
ALIASES = ["datacache", "dedicated", "engine", "materialsystem", "replay", "scenefilecache", "shaderapiempty", "soundemittersystem", "studiorender", "vphysics"]


def entries_from_listing(text):
    if len(text.encode()) > 16 * 1024**2 or "----------\n" not in text:
        raise ValueError("Open Fortress archive listing is invalid")
    entries, seen, total = [], set(), 0
    for block in text.split("----------\n", 1)[1].strip().split("\n\n"):
        fields = {}
        for line in block.splitlines():
            if " = " not in line:
                continue
            key, value = line.split(" = ", 1)
            if key in fields:
                raise ValueError("Duplicate archive metadata")
            fields[key] = value
        name = fields.get("Path", "")
        if (not name or "\\" in name or re.search(r"[\x00-\x1f\x7f]", name) or any(part in ("", ".", "..") for part in name.split("/"))
                or not (name == "open_fortress" or name.startswith("open_fortress/"))
                or name in seen or any(key in fields for key in ("Symbolic Link", "Hard Link"))
                or fields.get("Encrypted") != "-"):
            raise ValueError("Unsafe Open Fortress archive path")
        kind = fields.get("Attributes", "").split()[-1:]
        if not kind or not re.fullmatch(r"[d-][rwx-]{9}", kind[0]):
            raise ValueError("Unsupported Open Fortress archive member")
        size = int(fields.get("Size", "-1"))
        if not 0 <= size < 2 * 1024**3 or (kind[0][0] == "d" and size != 0):
            raise ValueError("Invalid Open Fortress archive size")
        seen.add(name)
        total += size
        entries.append((name, size, kind[0][0]))
        if len(entries) > 30000 or total > 10 * 1024**3:
            raise ValueError("Open Fortress archive exceeds review limits")
    if not entries:
        raise ValueError("Empty Open Fortress archive")
    # Reject file-as-parent collisions before extracting any member.
    files = {name for name, _, kind in entries if kind == "-"}
    for name, _, _ in entries:
        if any(str(parent) in files for parent in PurePosixPath(name).parents if str(parent) != "."):
            raise ValueError("Open Fortress archive has a file as a parent")
    return entries, total


def real_directory(folder):
    if folder.resolve() != folder or folder.is_symlink() or not folder.is_dir():
        raise ValueError("Open Fortress requires a real directory")


def verify_sdk_manifest(text):
    for key, value in [("appid", "244310"), ("buildid", SDK_BUILD), ("BetaKey", "previous2021"), ("StateFlags", "4")]:
        values = re.findall(r'"' + key + r'"\s+"([^"]*)"', text, re.I)
        # Steam repeats BetaKey in UserConfig and MountedConfig. Both must agree.
        if not values or any(found != value for found in values) or (key != "BetaKey" and len(values) != 1) or len(values) > 2:
            raise ValueError("Open Fortress requires its reviewed previous2021 SDK build")


def assemble(sdk, archive, output):
    if os.geteuid() == 0:
        raise ValueError("Open Fortress package assembly must be unprivileged")
    sdk, archive, output = Path(sdk), Path(archive), Path(output)
    real_directory(sdk)
    real_directory(output.parent)
    if (sdk.parent != output.parent or sdk.name != "source-sdk" or output.name != "runtime"
            or not re.fullmatch(r"(?:\.pb-update-open-fortress-|openfortress-build-review-)[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}", output.parent.name)):
        raise ValueError("Open Fortress requires an isolated package staging root")
    if output.exists() or output.is_symlink() or output == sdk or output.is_relative_to(sdk) or sdk.is_relative_to(output):
        raise ValueError("Open Fortress output must be a new isolated directory")
    if archive.resolve() != archive or archive.is_symlink() or not archive.is_file() or archive.stat().st_nlink != 1 or archive.stat().st_size != ARCHIVE_BYTES:
        raise ValueError("Open Fortress requires the reviewed publisher archive")
    with archive.open("rb") as source:
        if hashlib.file_digest(source, "sha256").hexdigest() != ARCHIVE_SHA:
            raise ValueError("Open Fortress publisher checksum differs from review")
    manifest = sdk / "steamapps/appmanifest_244310.acf"
    if manifest.is_symlink() or not manifest.is_file() or manifest.stat().st_size > 65536:
        raise ValueError("Open Fortress SDK manifest is unavailable")
    text = manifest.read_text()
    verify_sdk_manifest(text)
    listing = subprocess.run(["/usr/bin/7z", "l", "-slt", str(archive)], check=True, timeout=60, stdout=subprocess.PIPE).stdout.decode()
    entries, expanded = entries_from_listing(listing)
    disk = os.statvfs(output.parent)
    if disk.f_bavail * disk.f_frsize - expanded < max(8 * 1024**3, disk.f_blocks * disk.f_frsize // 10) + 512 * 1024**2:
        raise ValueError("Insufficient space for reviewed Open Fortress extraction")
    output.mkdir(mode=0o700)
    subprocess.run(["/usr/bin/7z", "x", "-mmt=1", "-y", "-bb0", str(archive), "-o" + str(output)], check=True, timeout=600, stdout=subprocess.DEVNULL)
    for name, size, kind in entries:
        member = output / name
        if member.is_symlink() or not member.resolve().is_relative_to(output):
            raise ValueError("Open Fortress extracted an unsafe member")
        if kind == "-" and (not member.is_file() or member.stat().st_nlink != 1 or member.stat().st_size != size):
            raise ValueError("Open Fortress extracted a changed member")
        if kind == "d" and not member.is_dir():
            raise ValueError("Open Fortress extracted a changed directory")
        member.chmod(0o755 if kind == "d" else 0o644)
    for name in ["bin", "hl2", "platform"]:
        source = sdk / name
        real_directory(source)
        for member in source.rglob("*"):
            if member.is_symlink() or (not member.is_file() and not member.is_dir()):
                raise ValueError("Unreviewed SDK link or special file")
        # Consume only this isolated SDK download; never a live installation.
        shutil.move(str(source), output / name)
    for name in ["srcds_linux", "thirdpartylegalnotices.txt"]:
        source = sdk / name
        if source.is_symlink() or not source.is_file() or source.stat().st_nlink != 1:
            raise ValueError("Unreviewed SDK launcher file")
        shutil.copyfile(source, output / name)
    mod = output / "open_fortress"
    defaults = output / "defaults"
    defaults.mkdir()
    shutil.move(str(mod / "cfg"), defaults / "cfg")
    for member in (defaults / "cfg").rglob("*"):
        if member.is_file() and (member.name in ["server.cfg", "config.cfg"] or member.name.endswith(".review-original")):
            member.unlink()
    (defaults / "cfg/server.cfg").write_text("// Private PlayBound server configuration.\n")
    for name in ["modelsounds.cache", "console.log", "console_prev.log", "download", "downloadlists", "custom", "logs", "replay", "cache"]:
        target = mod / name
        if target.is_dir():
            shutil.rmtree(target)
        elif target.exists():
            target.unlink()
    console = output / "bin/console.log"
    if console.exists():
        console.unlink()
    for name in ALIASES:
        source, target = output / f"bin/{name}_srv.so", output / f"bin/{name}.so"
        if not target.exists():
            shutil.copyfile(source, target)
    server = mod / "bin/server.so"
    if not (mod / "bin/server_srv.so").exists():
        shutil.copyfile(server, mod / "bin/server_srv.so")
    info = mod / "gameinfo.txt"
    lines = []
    for line in info.read_text().splitlines():
        marker = "|all_source_engine_paths|..\\Team Fortress 2\\"
        if marker in line:
            line = line.replace(marker, "/opt/playbound-host/games/team-fortress-2/").replace("\\", "/")
        elif "|all_source_engine_paths|hl2\\" in line:
            line = line.replace("\\", "/")
        lines.append(line)
    info.write_text("\n".join(lines) + "\n")
    (output / "sdk-build.json").write_text(json.dumps({"appId": 244310, "branch": "previous2021", "buildId": SDK_BUILD, "modArchiveSha256": ARCHIVE_SHA}))
    for member in output.rglob("*"):
        if member.is_symlink():
            raise ValueError("Package assembly produced a link")
        if member.is_dir():
            member.chmod(0o755)
        elif member.is_file() and member.stat().st_nlink == 1:
            with member.open("rb") as source:
                executable = source.read(4) == b"\x7fELF"
            member.chmod(0o755 if executable else 0o644)
        else:
            raise ValueError("Package assembly produced a special file")
    output.chmod(0o755)


if __name__ == "__main__":
    if len(sys.argv) != 4:
        raise SystemExit("Expected isolated SDK, reviewed archive and fresh output")
    assemble(*sys.argv[1:])
PB_ASSEMBLE_OF
              app+=(+force_install_dir "$build/source-sdk" +login anonymous +app_update 244310 -beta previous2021 validate +quit)
            else
              cat >"$work/assemble.py" <<'PB_ASSEMBLE_GE'
"""Assemble the reviewed Windows Source 2007 / GE:S package, unprivileged."""
from pathlib import Path, PurePosixPath
import hashlib,json,os,re,shutil,subprocess,sys

ARCHIVE_SHA='79643189e9d6549e13ed9545d2277cb34bac05fff645d44d9de1f0ab030610d3'
ARCHIVE_BYTES=2186852760
SDK_BUILD='195543'

def listing_entries(text):
    if len(text.encode())>16*1024**2 or '----------\n' not in text:
        raise ValueError('Invalid GoldenEye archive listing')
    entries,seen,total=[],set(),0
    for block in text.split('----------\n',1)[1].strip().split('\n\n'):
        fields={}
        for line in block.splitlines():
            if ' = ' not in line:continue
            key,value=line.split(' = ',1)
            if key in fields:raise ValueError('Duplicate archive metadata')
            fields[key]=value
        name=fields.get('Path','')
        if (not name or '\\' in name or re.search(r'[\x00-\x1f\x7f]',name)
            or any(part in ('','.','..') for part in name.split('/'))
            or not (name=='gesource' or name.startswith('gesource/')) or name in seen
            or any(key in fields for key in ('Symbolic Link','Hard Link')) or fields.get('Encrypted')!='-'):
            raise ValueError('Unsafe GoldenEye archive path')
        attributes=fields.get('Attributes','')
        directory=fields.get('Folder')=='+' or attributes.startswith('D') or 'drwx' in attributes
        if any(token.startswith(('l','b','c','p','s')) and len(token)==10 for token in attributes.split()):
            raise ValueError('Special archive member')
        size=int(fields.get('Size','-1'))
        if not 0<=size<2*1024**3 or (directory and size):raise ValueError('Invalid archive size')
        total+=size;seen.add(name);entries.append((name,size,directory))
        if len(entries)>40000 or total>8*1024**3:raise ValueError('Archive bounds exceeded')
    files={name for name,_,directory in entries if not directory}
    for name,_,_ in entries:
        if any(str(p) in files for p in PurePosixPath(name).parents if str(p)!='.'):
            raise ValueError('Archive file-as-parent collision')
    if not entries:raise ValueError('Empty archive')
    return entries,total

def assemble(sdk,archive,output):
    if os.geteuid()==0:raise ValueError('GoldenEye assembly must be unprivileged')
    sdk,archive,output=map(Path,(sdk,archive,output))
    parent=output.parent
    if (sdk.parent!=parent or sdk.name!='source-sdk' or output.name!='runtime'
        or not re.fullmatch(r'(?:\.pb-update-goldeneye-source-|goldeneye-build-review-)[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}',parent.name)):
        raise ValueError('GoldenEye requires isolated assembly paths')
    for directory in [sdk,parent]:
        if directory.resolve()!=directory or not directory.is_dir():raise ValueError('Unsafe assembly directory')
    if output.exists() or output.is_symlink():raise ValueError('Output must be new')
    if archive.resolve()!=archive or not archive.is_file() or archive.stat().st_nlink!=1 or archive.stat().st_size!=ARCHIVE_BYTES:
        raise ValueError('GoldenEye archive requires review')
    with archive.open('rb') as source:
        if hashlib.file_digest(source,'sha256').hexdigest()!=ARCHIVE_SHA:raise ValueError('GoldenEye checksum mismatch')
    manifest=sdk/'steamapps/appmanifest_310.acf'
    if manifest.is_symlink() or not manifest.is_file() or manifest.stat().st_size>65536:raise ValueError('Missing SDK manifest')
    text=manifest.read_text()
    for key,value in [('appid','310'),('buildid',SDK_BUILD),('StateFlags','4')]:
        if re.findall(r'"'+key+r'"\s+"([^"]*)"',text,re.I)!=[value]:raise ValueError('Unreviewed Source SDK build')
    if re.search(r'"BetaKey"\s+"[^"\s]+"',text,re.I):raise ValueError('Non-public SDK branch')
    listing=subprocess.check_output(['/usr/bin/7z','l','-slt',str(archive)],timeout=60).decode()
    entries,expanded=listing_entries(listing)
    disk=os.statvfs(parent)
    if disk.f_bavail*disk.f_frsize-expanded<max(8*1024**3,disk.f_blocks*disk.f_frsize//10)+512*1024**2:
        raise ValueError('Insufficient disk for GoldenEye extraction')
    output.mkdir(mode=0o700)
    subprocess.run(['/usr/bin/7z','x','-mmt=1','-y','-bb0',str(archive),'-o'+str(output)],check=True,timeout=600,stdout=subprocess.DEVNULL)
    for name,size,directory in entries:
        member=output/name
        if member.is_symlink() or not member.resolve().is_relative_to(output):raise ValueError('Unsafe extracted path')
        if directory:
            if not member.is_dir():raise ValueError('Changed extracted directory')
        elif not member.is_file() or member.stat().st_nlink!=1 or member.stat().st_size!=size:
            raise ValueError('Changed extracted member')
        member.chmod(0o755 if directory else 0o644)
    for name in ['bin','hl2','platform','sourcetest','srcds.exe','steamclient.dll','vstdlib_s.dll','steam.dll','tier0_s.dll']:
        source=sdk/name
        if not source.exists() or source.resolve()!=source:raise ValueError('Missing SDK member')
        for member in [source,*source.rglob('*')] if source.is_dir() else [source]:
            if member.is_symlink() or not(member.is_file() or member.is_dir()) or (member.is_file() and member.stat().st_nlink!=1):
                raise ValueError('Unsafe SDK member')
        shutil.move(str(source),output/name)
    mod=output/'gesource'
    defaults=output/'defaults';defaults.mkdir()
    shutil.move(str(mod/'cfg'),defaults/'cfg')
    (defaults/'cfg/server.cfg').write_text('// Private PlayBound configuration.\n')
    for name in ['logs','DownloadLists','download','downloads','custom','cache','modelsounds.cache','console.log','console_prev.log']:
        target=mod/name
        if target.is_dir():shutil.rmtree(target)
        elif target.exists():target.unlink()
    # Node graphs are generated during gameplay and belong to each server.
    graphs=mod/'maps/graphs'
    if graphs.exists():shutil.rmtree(graphs)
    for name in ['python/gphashes.txt','python/python.log']:
        target=mod/name
        if target.exists():target.unlink()
    (output/'sdk-build.json').write_text(json.dumps({'appId':310,'buildId':SDK_BUILD,'mod':'5.0.6'},sort_keys=True)+'\n')
    for member in output.rglob('*'):
        if member.is_symlink() or not(member.is_file() or member.is_dir()):raise ValueError('Unsafe assembled member')
        member.chmod(0o755 if member.is_dir() else 0o644)
    print(json.dumps({'assembled':True,'sdkBuild':SDK_BUILD,'mod':'5.0.6'}))

if __name__=='__main__':assemble(*sys.argv[1:])
PB_ASSEMBLE_GE
              app+=(+force_install_dir "$build/source-sdk" +login anonymous +app_update 310 validate +quit)
            fi
            chmod 644 "$work/assemble.py"
            ( cd "$build"
              runuser -u nobody -- env HOME="$build" timeout 1800 /usr/games/steamcmd "${app[@]}"
              runuser -u nobody -- python3 -I "$work/assemble.py" "$build/source-sdk" "$build/mod.7z" "$build/runtime"
            )
            source="$build/runtime"
          fi
          python3 -I - "$source" "$game" <<'PB_SERVER_IMPORT'
from pathlib import Path
import hashlib, os, shutil, stat, sys
source, dest = map(Path,sys.argv[1:])
# SHA-256 over the sorted relative path, NUL, file digest, newline.
# No credentials, existing configs, saves, Steam accounts or Workshop data.
count, expected, executable = {
    'arma-3': (991,'7a9744256ae9cf62b7940c6c8265a4832fd857f319fac392f89220d7988e8e8a','arma3server_x64'),
    'open-fortress': (27071,'61fed6958bbdd30e9ba6724dc642a177baa0ea7500a78e8c2e401df8d14c818e','srcds_linux'),
    'goldeneye-source': (54034,'ebf2ed63de75191d2d49c34f8c6c3071436e4b959e768bc769c776042b022cef',None)
}[dest.name]
if source.resolve(strict=True)!=source:
    raise ValueError('Expected a local server package')
arma_roots = set(('addons aow argo arma3server arma3server_readme.txt arma3server_x64 battleye curator dta enoch expansion '
                  'heli jets kart keys libsteam.so libsteam_api.so libtier0_s.so libvstdlib_s.so linux64 mark mpmissions '
                  'openssl_license.txt orange readme_jemalloc.txt steam_appid.txt steamclient.so tacops tank').split())
names = []
for base, dirs, files in os.walk(source, onerror=lambda e: sys.exit(str(e))):
    if dest.name=='arma-3' and Path(base)==source:
        dirs[:] = [d for d in dirs if d in arma_roots]
        files = [f for f in files if f in arma_roots]
    if any((Path(base)/d).is_symlink() for d in dirs):
        raise ValueError('Linked server folder')
    names.extend(str((Path(base)/name).relative_to(source)) for name in files)
    if len(names)>count:
        break
if len(names)!=count:
    raise ValueError('Use a clean server package of the reviewed version')
digest = hashlib.sha256()
remaining = 10*1024**3
for name in sorted(names):
    path = source/name
    if path.resolve(strict=True)!=path or '\n' in name:
        raise ValueError('Invalid server package path')
    out = dest/name
    out.parent.mkdir(parents=True, exist_ok=True)
    with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK),'rb') as f, out.open('xb') as target:
        info = os.fstat(f.fileno())
        remaining -= info.st_size
        if not stat.S_ISREG(info.st_mode) or remaining<0:
            raise ValueError('Invalid server file')
        shutil.copyfileobj(f,target)
    with out.open('rb') as f:
        digest.update((name+'\0'+hashlib.file_digest(f,'sha256').hexdigest()+'\n').encode())
if digest.hexdigest()!=expected:
    raise ValueError('Server version or package contents differ from review')
if executable:
    (dest/executable).chmod(0o755)
PB_SERVER_IMPORT
          ;;
        triplea)
          fetch_package triple.zip https://github.com/triplea-game/triplea/releases/download/2026-12.16.15940/game-headless.zip 8833e047e707fa0b962f9745cdde128d563373debe7dfa7acbd1a8151e3f8433
          fetch_package classic.zip https://codeload.github.com/triplea-maps/world_war_ii_classic/zip/ea60168b53509e86b3d9a4cd45e91832a4e7c187 c4f8785375519106d1e212dd588ca4261ef4e41c46bf9e17917696639dd39d5d
          fetch_package jre.tar.gz https://github.com/adoptium/temurin25-binaries/releases/download/jdk-25.0.5.1%2B2/OpenJDK25U-jre_x64_linux_hotspot_25.0.5.1_2.tar.gz 2edef9e4f81ec5ee426d023336d4cfbd7b4644e99884e7a73a6a867b70b17acf
          mkdir "$game/jre" "$game/maps"
          tar xzf jre.tar.gz --strip-components=1 -C "$game/jre" --no-same-owner
          # Replace the JRE's internal license links with copies before publishing.
          python3 -I - "$game" <<'PB_TRIPLEA'
import pathlib,sys,zipfile
root=pathlib.Path(sys.argv[1])
for link in (root/'jre/legal').rglob('*'):
    if link.is_symlink() and link.resolve().is_relative_to((root/'jre/legal').resolve()):
        content=link.read_bytes()
        link.unlink()
        link.write_bytes(content)
with zipfile.ZipFile('triple.zip') as z:
    for name in ['.triplea-root','bin/game-headless.jar']:
        z.extract(name,root)
with zipfile.ZipFile('classic.zip') as z:
    for member in z.infolist():
        if not member.is_dir():
            member.filename='world_war_ii_classic/'+member.filename.split('/',1)[1]
            z.extract(member,root/'maps')
PB_TRIPLEA
          test -x "$game/jre/bin/java"
          test -s "$game/maps/world_war_ii_classic/map/games/classic.xml"
          ;;
        trackmania)
          fetch_package tm.zip https://nadeo-download.cdn.ubi.com/trackmania/TrackmaniaServer_Latest.zip a4791ee1f8a86676459d8e126472e2372e9d4b9151dfc0c4aae364426c3bbe6f
          python3 -I - "$game" <<'PB_TM'
import sys,zipfile
with zipfile.ZipFile('tm.zip') as z:
    for name in ['TrackmaniaServer','Packs/resource.pak','Packs/dedicated.pak','Packs/dedicated_TMStadium.pak',
                 'Packs/Trackmania.Title.Pack.Gbx', *[f'UserData/Maps/Campaigns/Training/Training - {i:02}.Map.Gbx' for i in range(1,26)]]:
        z.extract(name,sys.argv[1])
PB_TM
          chmod 755 "$game/TrackmaniaServer"
          ;;
        re-volt-rvgl)
          apt-get -y --no-install-recommends install libsdl2-image-2.0-0 libenet7 libopenal1 libgl1-mesa-dri xvfb xdotool imagemagick-6.q16
          fetch_package rvgl.zip https://distribute.re-volt.io/releases/rvgl_full_linux_original.zip b50bb11e4de18589928cd1c3a4248205d3536077c347e55264f164dcc306ea07
          python3 -I - "$game" <<'PB_RVGL'
from pathlib import Path
import sys, zipfile
root = Path(sys.argv[1])
with zipfile.ZipFile('rvgl.zip') as archive:
    for name in archive.namelist():
        if name in ('rvgl.64','gamecontrollerdb.txt') or name.startswith(('cars/','levels/','cups/','models/','strings/',
                'shaders/','packs/','licenses/','wavs/','gfx/','gallery/')):
            archive.extract(name,root)
    (root/'lib').mkdir()
    (root/'lib/libunistring.so.2').write_bytes(archive.read('lib/lib64/libunistring.so.2.1.0'))
PB_RVGL
          chmod 755 "$game/rvgl.64"
          test -s "$game/levels/nhood2/nhood2.inf"
          test -s "$game/cars/rc/body.prm"
          ;;
        battlefield-1942-anthology)
          fetch_package bf1942.tar https://files.bf1942.online/server/linux/linux-bf1942-server.tar 6b6a2fc293385636881474dff37f248b67df299431797d43050725c2f0938b8e
          test -e /usr/lib/i386-linux-gnu/libncurses.so.5
          test -e /lib/ld-linux.so.2
          python3 -I - "$game" <<'PB_BF42'
import sys, tarfile
with tarfile.open('bf1942.tar') as archive:
    for item in archive:
        name = item.name.removeprefix('linux-bf1942-server/')
        if item.isfile() and (name == 'bf1942_lnxded.static' or name.startswith(('mods/bf1942/', 'readmes/'))):
            # The server checks for this exact filename before loading a map.
            item.name = 'bf1942_lnxded' if name == 'bf1942_lnxded.static' else name
            archive.extract(item, sys.argv[1], filter='data')
PB_BF42
          chmod 755 "$game/bf1942_lnxded"
          test -s "$game/mods/bf1942/archives/bf1942/levels/berlin.rfa"
          test -s "$game/mods/bf1942/settings/serversettings.con"
          ;;
        star-wars-jedi-knight-ii|medal-of-honor-allied-assault|openmerc)
          if test "$game" = star-wars-jedi-knight-ii; then
            fetch_package jk2mv.zip https://github.com/mvdevs/jk2mv/releases/download/1.4.1/jk2mv-v1.4.1-dedicated.zip e314e8bb1f46a42a19e133d6a317a43d5f59e71bf1606d70ad2c40be95c6abba
          elif test "$game" = openmerc; then
            fetch_package openmerc.tar.gz https://github.com/sidreshot/openMERC/releases/download/v0.2.2/openMERC-0.2.2-linux-x86_64.tar.gz 880e3186e25007d51934261b89e1204f18c082c70c4ea484f8a3156e0446c8da
          else
            fetch_package openmohaa.zip https://github.com/openmoh/openmohaa/releases/download/v0.82.1/openmohaa-v0.82.1-linux-amd64.zip 57692d057a684afb7f7e91a61fcd8c062b29ab1b639f27453830084a88cd653c
          fi
          # Only the publisher engine and verified stock data files belong in the runtime.
          python3 -I - "$game" <<'PB_PK3'
from pathlib import Path
import hashlib, os, shutil, stat, sys, tarfile, zipfile

root = Path(sys.argv[1])
jedi = root.name == 'star-wars-jedi-knight-ii'
openmerc = root.name == 'openmerc'
if openmerc:
    engine = 'openMerc-ded'
    with tarfile.open('openmerc.tar.gz') as archive:
        for item in archive:
            if item.isfile() and (item.name == engine or item.name.startswith('openmerc/')):
                archive.extract(item, root, filter='data')
else:
    archive, engine, extra = (
        ('jk2mv.zip', 'linux-amd64/jk2mvded', ['base/assetsmv.pk3', 'base/assetsmv2.pk3'])
        if jedi else ('openmohaa.zip', 'omohaaded', ['game.so']))
    with zipfile.ZipFile(archive) as z:
        for name in [engine, *extra]:
            z.extract(name, root)
(root / engine).chmod(0o755)
expected = {
    "sof/base/pak0.pak": "14138a0d3d9bdefd507015b4a80d06e66de4b0f2f1c3ee7af49cae73f3e0ec05",
    "sof/base/pak1.pak": "46a4027c830060f405833c3ee8e1c1ab6400449f817deb8dae6d577082645a5e",
    "sof/base/pak2.pak": "418517b10ca275d3b21ab9aa7d2b20f8810a027058b6bf33bac9b5526acf134f",
    "sof/base/pak3.pak": "d72940364fbf523dd7ea208d1a51a56e0b55fab65ab2342a102d6f02d43dc970",
    "sof/base/gs.pak": "cd86986026a994c7aeec5bae5a633880661c0abda3be35b61b2b1a4d060898ce",
    "jedi-outcast/base/assets0.pk3": "e8e466f219bb2faed536021bb0d10aa6b7f5cd687302aa43080da2debdae307c",
    "jedi-outcast/base/assets1.pk3": "c3a9aeaf09c93e57847290e7e5cd6c1a071a560045fa8c5e8c6df3688df841c1",
    "jedi-outcast/base/assets2.pk3": "aa5bf361f7623f0210473021d73fa1e6c6997f7a5cceb6af19fce951edd43368",
    "jedi-outcast/base/assets5.pk3": "7dc6bc7e599a32cc882fb2a9b741065f792ef39a129302fbd04d72ef77ee7a07",
    "openmohaa/main/Pak0.pk3": "6caf6d93cc996b6895d5015f1be153724e5369b8c063c73e1609578323261df6",
    "openmohaa/main/Pak1.pk3": "60ed94c185c4f81813aefaf1603b16734e65eb1b931737ae588df84c0a2a4b80",
    "openmohaa/main/Pak2.pk3": "00133b93d350b5d82ff2d59a7d87fe94dad18147d28b6fd59dd2b5a6c816acce",
    "openmohaa/main/Pak3.pk3": "1e0eed04b234bae260097813755325d2533bb6082c5fc9e98332aa66c4f4db92",
    "openmohaa/main/Pak4.pk3": "853cc70610933e83284db95e6144ed3c02d81190065b44aae94ba58ca09f3130",
    "openmohaa/main/Pak5.pk3": "b6035d8686bed133be76cdee322c37fd4a9814ba88bbce3e91f20571ea7b2a1d",
    "openmohaa/main/pak6.pk3": "619e6acfd37471f0c71194ef6546e592d01cd9f7c1a3ebf57064cf618cf503ae"
}
folder = 'sof/base' if openmerc else 'jedi-outcast/base' if jedi else 'openmohaa/main'
source = Path('/opt/playbound-import') / folder
if source.resolve() != source:
    raise SystemExit('Expected a local game data directory')
for item, digest in expected.items():
    if str(Path(item).parent) != folder:
        continue
    filename = Path(item).name
    matches = [p for p in source.iterdir() if p.name.lower() == filename.lower()]
    if len(matches) != 1 or not stat.S_ISREG(matches[0].lstat().st_mode):
        raise SystemExit(f'Provide a single original {filename} in {source}')
    target = root / source.name / filename
    target.parent.mkdir(exist_ok=True)
    with os.fdopen(os.open(matches[0], os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), 'rb') as src, target.open('xb') as out:
        if not stat.S_ISREG(os.fstat(src.fileno()).st_mode) or os.fstat(src.fileno()).st_size > 750_000_000:
            raise SystemExit(f'Invalid {filename}')
        shutil.copyfileobj(src, out)
    with target.open('rb') as copy:
        if hashlib.file_digest(copy, 'sha256').hexdigest() != digest:
            raise SystemExit(f'Unexpected {filename}. Verify the original game files.')
PB_PK3
          ;;
        arma-cold-war-assault-remastered)
          # Share only the verified, read-only 3.05 server assets between editions.
          python3 - "$game" <<'PB_CWR'
from pathlib import Path
import hashlib, os, shutil, stat, sys
source = Path('/opt/playbound-import/Remastered')
root = Path(sys.argv[1])
if source.resolve() != source:
    raise SystemExit('Expected a local Remastered directory')
digest = hashlib.sha256()
paths = [source/'PoseidonServer']
for name in ('AddOns', 'BIN', 'DTA', 'MPMissions', 'Worlds', 'fonts'):
    folder = source/name
    if folder.is_symlink():
        raise SystemExit('Expected original Arma folders')
    paths.extend(file for file in folder.rglob('*') if not file.is_dir())
if len(paths) != 445:
    raise SystemExit('Provide the original Remastered 3.05 server data including MPMissions')
remaining = 2 * 1024**3
for file in sorted(paths, key=str):
    name = str(file.relative_to(source))
    target = root/name
    target.parent.mkdir(parents=True, exist_ok=True)
    with os.fdopen(os.open(file, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), 'rb') as src, target.open('xb') as out:
        info = os.fstat(src.fileno())
        remaining -= info.st_size
        if not stat.S_ISREG(info.st_mode) or remaining < 0:
            raise SystemExit('Invalid Remastered data')
        shutil.copyfileobj(src, out)
    with target.open('rb') as copy:
        digest.update((name + '\0' + hashlib.file_digest(copy, 'sha256').hexdigest() + '\n').encode())
if digest.hexdigest() != '683b4ce1c96461e012deff8812a637c6b16ab5b0412997db1f1f8cb760891435':
    raise SystemExit('Verify the original Remastered 3.05 game files')
PB_CWR
          apt-get -y --no-install-recommends install libatomic1
          chmod 755 "$game/PoseidonServer"
          mkdir "$game/mods"
          ;;
        arma-cwr-csla|arma-cwr-fdf)
          local archive="$game.pbo.zst" mod_id mod_sha
          if test "$game" = arma-cwr-csla; then
            mod_id=csla-2.2
            mod_sha=dacba9a839086186481bf970d9bc843b6336d587c12151fa2eaec12d7136fb9e
          else
            mod_id=fdf-mod-1.3
            mod_sha=70482bc272ef5f8c0e01eb976a906f1bd3cf4170f3e2cf1111d87491b19be0c1
          fi
          apt-get -y --no-install-recommends install zstd
          fetch_package "$archive" "https://papa-bear.cz/v1/mods/$mod_id/revisions/2/download" "$mod_sha"
          # The two pinned workshop revisions are store-only PBOs. Import just
          # server data, never bundled setup utilities, DLLs or client profiles.
          python3 - "$game" "$archive" "$mod_id" "$mod_sha" <<'PB_CWR_MOD'
from pathlib import Path
import json, subprocess, sys
game, archive, mod_id, digest = sys.argv[1:]
folder, key, version = ('@CSLA','csla-ii','2.2') if game == 'arma-cwr-csla' else ('finmod','fdfmod','1.35')
root = Path(game)/'mods'/folder
with subprocess.Popen(['zstd','-dc',archive], stdout=subprocess.PIPE) as proc:
    stream = proc.stdout
    entries = []
    while True:
        name = bytearray()
        while (char := stream.read(1)) != b'\0':
            if not char or len(name) >= 4096:
                raise SystemExit('Unexpected workshop directory')
            name.extend(char)
        header = stream.read(20)
        if len(header) != 20 or any(header[:4]) or len(entries) > 10000:
            raise SystemExit('Unexpected workshop entry')
        size = int.from_bytes(header[16:], 'little')
        if not name:
            if size:
                raise SystemExit('Unexpected workshop terminator')
            break
        parts = name.decode().replace('\\','/').split('/')
        if any(p in ('','.','..') or ':' in p for p in parts):
            raise SystemExit('Invalid workshop path')
        entries.append((Path(*parts), size))
    for name, size in entries:
        keep = (name.parts[0].lower() in ('addons','bin','dta','mpmissions','anims','sounds','voice','worlds')
                and name.suffix.lower() in ('.pbo','.cfg','.bin','.html','.ogg','.txt','.jpg','.sqs','.sqm','.cpp','.csv','.wss','.lip','.wrp'))
        path = root/name
        if keep:
            path.parent.mkdir(exist_ok=True, parents=True)
        with (path.open('xb') if keep else open('/dev/null', 'wb')) as out:
            while size:
                chunk = stream.read(min(size, 1024 * 1024))
                if not chunk:
                    raise SystemExit('Truncated workshop package')
                out.write(chunk)
                size -= len(chunk)
    if len(stream.read(64)) >= 64 or proc.wait():
        raise SystemExit('Invalid workshop package')
(root/'mod.json').write_text(json.dumps(dict(modId=mod_id, name=key, version=version, folderName=folder,
    packageRevision=2, sha256=digest, downloadUrl=f'https://papa-bear.cz/v1/mods/{mod_id}/revisions/2/download'), indent=2))
PB_CWR_MOD
          if test "$game" = arma-cwr-csla; then
            test -s "$game/mods/@CSLA/Bin/config.bin"
          else
            test -s "$game/mods/finmod/bin/config.cpp"
          fi
          ;;
        unreal-tournament)
          fetch_package ut-server.tar.xz https://linuxgsm.download/UnrealTournament99/ut99-469b-linux-i386-linuxgsm-20261102.tar.xz 00505b879125ad10c5f1051f641be1dbf0f29523a7247d9c8a041f6e9d0eee65
          fetch_package ut-patch.tar.bz2 https://github.com/OldUnreal/UnrealTournamentPatches/releases/download/v469f-rc8/OldUnreal-UTPatch469f-Linux-amd64.tar.bz2 cda1ad9ca5f619d3724ab2b00b82394b05e5cd9d14e64839a2d383cfe8874362
          python3 - "$game" <<'PB_UT'
from pathlib import Path
import sys, tarfile, shutil
root = Path(sys.argv[1])
for filename in ('ut-server.tar.xz', 'ut-patch.tar.bz2'):
    with tarfile.open(filename, 'r|*') as archive:
        for item in archive:
            if item.isfile() and (item.name.startswith(('Maps/', 'Textures/', 'Sounds/', 'Music/', 'System/', 'Help/'))
                                  or item.name in ('LICENSE.md','ReleaseNotes.md')):
                archive.extract(item, root, filter='data')
system = root/'System'
# The amd64 server links the unversioned SDL3 soname. Keep the dependency private.
shutil.copyfile(system/'libSDL3-3.0.so.0', system/'libSDL3.so.0')
PB_UT
          chmod 755 "$game/System/ucc-bin-amd64"
          test -s "$game/Maps/DM-Deck16][.unr"
          test -s "$game/System/Botpack.u"
          ;;
        vintage-story)
          fetch_package vintage.tgz "https://cdn.vintagestory.at/gamefiles/stable/vs_server_linux-x64_${version}.tar.gz" a7d4a520604590a96de812ee6c6baf4404d43d86cf1ec4fbac1b3a580b52c847
          fetch_package vintage-dotnet.tgz https://builds.dotnet.microsoft.com/dotnet/Runtime/10.0.16/dotnet-runtime-10.0.16-linux-x64.tar.gz 44eba45968ab7c657bb4eed34de8833c0e682703ab86d0748bb837f0e349f123
          tar -xzf vintage.tgz --no-same-owner -C "$game"
          mkdir "$game/dotnet"
          tar -xzf vintage-dotnet.tgz --no-same-owner -C "$game/dotnet"
          test -x "$game/dotnet/dotnet"
          test -s "$game/dotnet/host/fxr/10.0.16/libhostfxr.so"
          test -s "$game/VintagestoryServer.dll"
          test -s "$game/Mods/VSSurvivalMod.dll"
          ;;
        bombsquad)
          fetch_package ball.tgz "https://files.ballistica.net/bombsquad/builds/BombSquad_Server_Linux_x86_64_${version}.tar.gz" 4bc3579c29a02e1b17ed71f663eb97146e2f2de83e41c56aba2fdf25667882b0
          fetch_package ball-python.tgz "https://github.com/astral-sh/python-build-standalone/releases/download/20260924/cpython-3.14.7%2B20260924-x86_64-unknown-linux-gnu-install_only.tar.gz" 5539eaf1de20bd9b5f43ea11c3c1f84cbac74fe927ac050318a9210c022618cb
          tar -xzf ball.tgz --strip-components=1 -C "$game"
          tar -xzf ball-python.tgz -C "$game" python/bin/python3.14 python/lib/libpython3.14.so.1.0 python/lib/python3.14
          test -x "$game/dist/bombsquad_headless"
          test -f "$game/bombsquad_server"
          test -x "$game/python/bin/python3.14"
          ;;
        wolfenstein-enemy-territory)
          fetch_package et.tar.gz https://www.etlegacy.com/download/file/785 7f0d5aa3f630cbe6574592d1f41b2feb5542c5e7decada30f84251b3f8908018
          fetch_package et.zip https://mirror.playbound.club/games/wolfenstein-enemy-territory/2.60b/ET-260b-Base-Data.zip 1235e51d8b31f39c45179d6d245ae9d3fe0ee5c9bd61f22bd082959691f8bfa6
          python3 - "$game" <<'PB_ET'
from pathlib import Path
import sys, tarfile, zipfile
root=Path(sys.argv[1])
with tarfile.open('et.tar.gz') as t:
    for item in t:
        name=item.name.removeprefix('etlegacy-v2.86.2-x86_64/')
        if item.isfile() and (name=='etlded.x86_64' or name.startswith(('legacy/','licenses/'))):
            item.name=name
            t.extract(item,root,filter='data')
with zipfile.ZipFile('et.zip') as z:
    for name in ('pak0.pk3','pak1.pk3','pak2.pk3'):
        z.extract(name,root/'etmain')
PB_ET
          chmod 755 "$game/etlded.x86_64"
          test -s "$game/legacy/qagame.mp.x86_64.so"
          ;;
        freedoom)
          apt-get -y --no-install-recommends install libsdl1.2debian
          fetch_package zan.deb https://debian.drdteam.org/pool/multiverse/z/zandronum-server/zandronum-server_3.2.1-1_amd64.deb 9877f51263f5fd5f9b8e41fae1c0d3cd2c43136ad04975857a7e5921a040445c
          fetch_package doom.zip https://github.com/freedoom/freedoom/releases/download/v0.13.0/freedoom-0.13.0.zip 3f9b264f3e3ce503b4fb7f6bdcb1f419d93c7b546f4df3e874dd878db9688f59
          fetch_package zan.tar.bz2 https://zandronum.com/downloads/zandronum3.2.1-linux-x86_64.tar.bz2 9f4b93ed99ab15d2406e697e2a06d956eb808c9ac2e53e62ae9f1affb53c86c0
          dpkg-deb -x zan.deb zan
          install -m755 zan/usr/games/zandronum/zandronum-server "$game/"
          python3 - "$game" <<'PB_WAD'
from pathlib import Path
import sys, tarfile, zipfile
root=Path(sys.argv[1])
with tarfile.open('zan.tar.bz2') as t:
    for name in ('zandronum.pk3','skulltag_actors.pk3'):
        t.extract(name,root,filter='data')
with zipfile.ZipFile('doom.zip') as z:
    (root/'freedoom2.wad').write_bytes(z.read('freedoom-0.13.0/freedoom2.wad'))
PB_WAD
          ;;
        *) return 1;;
      esac
      test -z "$(find "$game" ! -type f ! -type d -print -quit)"
      chmod -R a+rX,go-w "$game"
      touch "$game/.forge-ready"
      install -d -m755 "$prefix/releases"
      stage=$(mktemp -d "$prefix/releases/.staging.XXXXXXXX")
      mv "$game" "$stage/server"
      mv -T "$stage/server" "$target"
      rmdir "$stage"
    fi
    ln -s "$target" "$work/current-$game"
    mv -Tf "$work/current-$game" "$prefix/$game"
  }
  if test -d /opt/playbound-import/quake2/baseq2 || test -f "$prefix/releases/quake-ii-original-8.30/.forge-ready"; then
    optional arena_shooter quake-ii-original 8.30
  fi
  if test -d /opt/playbound-import/jedi-outcast/base || test -f "$prefix/releases/star-wars-jedi-knight-ii-1.4.1/.forge-ready"; then
    optional arena_shooter star-wars-jedi-knight-ii 1.4.1
  fi
  if test -d /opt/playbound-import/openmohaa/main || test -f "$prefix/releases/medal-of-honor-allied-assault-0.82.1/.forge-ready"; then
    optional arena_shooter medal-of-honor-allied-assault 0.82.1
  fi
  if test -d /opt/playbound-import/Remastered || test -f "$prefix/releases/arma-cold-war-assault-remastered-3.05/.forge-ready"; then
    optional arena_shooter arma-cold-war-assault-remastered 3.05
    if test -x "$prefix/arma-cold-war-assault-remastered/PoseidonServer"; then
      optional arena_shooter arma-cwr-csla 2.2-r2
      optional arena_shooter arma-cwr-fdf 1.35-r2
    fi
  fi
  if test -d /opt/playbound-import/sof/base || test -f "$prefix/releases/openmerc-0.2.2/.forge-ready"; then
    optional arena_shooter openmerc 0.2.2
  fi
  if test -d "/opt/playbound-import/Deus Ex" || test -f "$prefix/releases/deus-ex-hx-0.9.89.4/.forge-ready"; then
    optional arena_shooter deus-ex-hx 0.9.89.4
  fi
  if test -f /opt/playbound-import/sof/SoF.exe || test -f "$prefix/releases/sof-platinum-1.07f/.forge-ready"; then
    optional arena_shooter sof-platinum 1.07f
  fi
  if test -d /opt/playbound-import/arma-3 || test -d "$prefix/releases/arma-3-2a0397af"; then
    optional arena_shooter arma-3 2a0397af
  fi
  if test -f /opt/playbound-import/open_fortress.7z || test -d /opt/playbound-import/open-fortress || test -d "$prefix/releases/open-fortress-6982827"; then
    optional arena_shooter open-fortress 6982827
  fi
  if test -f /opt/playbound-import/GoldenEye_Source_v5.0.6_full_server_windows.7z || test -d /opt/playbound-import/goldeneye-source || test -d "$prefix/releases/goldeneye-source-5.0.6"; then
    optional arena_shooter goldeneye-source 5.0.6
  fi
  optional arena_shooter triplea 2026-12.16.15940
  optional arena_shooter trackmania a4791ee1
  optional arena_shooter re-volt-rvgl 23.1030a1
  optional arena_shooter battlefield-1942-anthology 1.61b
  optional arena_shooter unreal-tournament 469f-rc8
  optional arena_shooter vintage-story 1.22.7
  optional arena_shooter bombsquad 1.8.11
  optional arena_shooter freedoom 3.2.1-1
  optional arena_shooter wolfenstein-enemy-territory 2.86.2
  optional openspades
  optional apt-get -y --no-install-recommends install 0ad
  optional apt-get -y --no-install-recommends install warzone2100
  hurry_curry(){
    hc="$prefix/releases/hc-3.1.2-1c743514"
    if ! test -x "$hc/server"; then
      apt-get -y --no-install-recommends install upx-ucl
      fetch_package hc.bin https://hurrycurry-download.metamuffin.org/server-x86_64-unknown-linux-gnu 1c743514b791120e32fc09df5ec084718e90e502b070e3c1fa4a69bba6bfbe43
      fetch_package hc.zip https://hurrycurry-download.metamuffin.org/data.zip 2b6a01efeb84888793ab29c3edbb2dbd7caf5dbc78691d26409e805f07c20a95
      fetch_package hc.deb https://deb.debian.org/debian/pool/main/g/glibc/libc6_2.43-9_amd64.deb 3fc8ff537fff1ef5f01e2d4a8d1002f912c06f3e53ef959996422da554eb70b9
      dpkg-deb -x hc.deb hc-lib
      python3 -m zipfile -e hc.zip package
      test -s package/data/index.yaml
      mv hc-lib/usr/lib/x86_64-linux-gnu package/lib
      upx-ucl -d -o package/server hc.bin
      chmod 755 package/server
      install -d -m755 "$prefix/releases"
      stage=$(mktemp -d "$prefix/releases/.staging.XXXXXXXX")
      mv package "$stage/server"
      mv -T "$stage/server" "$hc"
      rmdir "$stage"
    fi
    ln -s "$hc" current-hc
    mv -Tf current-hc "$prefix/hc"
  }
  optional hurry_curry
  # Ubuntu's 1.16 daemon cannot host a 1.18 match. Extract only the reviewed binary.
  wesnoth(){
    fetch_package wes.deb https://deb.debian.org/debian/pool/main/w/wesnoth-1.18/wesnoth-1.18-server_1.18.5-1_amd64.deb 151d8d96505dee303f6039df89bbcf8fb95ef807e627627935347776a1294e0b
    dpkg-deb -x wes.deb wes
    install -m755 wes/usr/games/wesnothd-1.18 "$prefix/wesnothd.new"
    mv -f "$prefix/wesnothd.new" "$prefix/wesnothd"
  }
  optional wesnoth
  java_server(){
    local jar=$1
    if test -f "$prefix/$jar" && echo "$3  $prefix/$jar" | sha256sum -c -; then return; fi
    fetch_package "$@"
    install -m644 "$jar" "$prefix/$jar.new"
    mv -f "$prefix/$jar.new" "$prefix/$jar"
  }
  optional java_server mindustry.jar https://github.com/Anuken/Mindustry/releases/download/v160.8/server-release.jar faeaf247a8b622de940181a96cb21cb20692d3c3da4e8ac3f79cb4af5059aa6c
  optional java_server ysoccer.jar https://github.com/RyShoe8/playbound/releases/download/ysoccer-online-latest/ysoccer-server.jar 1d34d3a1c6ccd24bd587f8f8190505fcb889b0e466487ccc4b9d24e6f726ea61
  # Use the Ubuntu package's own data verification and avoid starting a desktop client.
  apt-get -y --no-install-recommends install assaultcube
  test -s /var/lib/assaultcube/gamedata/packages/maps/official/ac_africa.cgz
  apt-get -y --no-install-recommends install squashfs-tools libicu74 libssl3t64
  flightgear(){
    local revision=26e3dbd4124a10ea825806b77d32e046527cfe9d
    local dest="$prefix/flightgear"
    if test -x "$dest/fgms" && grep -qx "$revision" "$dest/.revision"; then return; fi
    apt-get -y --no-install-recommends install g++ make cmake zlib1g-dev
    fetch_package fgms.tgz "https://codeload.github.com/FlightGear/fgms/tar.gz/$revision" 3e16751b1394cdeaf297d727111ff72afae38a008b959275a933104a8cbea26a
    tar -xzf fgms.tgz --no-same-owner
    chmod 711 "$work"
    install -d -o nobody -m700 fgbuild
    runuser -u nobody -- cmake -S "fgms-$revision" -B fgbuild -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIB=OFF -DBUILD_SERVER2=OFF -DENABLE_DEBUG_SYMBOLS=OFF
    runuser -u nobody -- cmake --build fgbuild --parallel 2
    test -f fgbuild/fgms && test ! -L fgbuild/fgms || return 1
    install -d -m755 "$dest"
    install -m755 fgbuild/fgms "$dest/fgms.new"
    mv -f "$dest/fgms.new" "$dest/fgms"
    echo "$revision" > "$dest/.revision"
  }
  optional flightgear
  kart_server(){
    local dest="$prefix/releases/srb2kart-1.6-pb1"
    if ! test -x "$dest/srb2kart"; then
      apt-get -y --no-install-recommends install build-essential libsdl2-dev libsdl2-mixer-dev libcurl4-openssl-dev zlib1g-dev pkg-config
      fetch_package kart.tgz 'https://codeload.github.com/STJr/Kart-Public/tar.gz/refs/tags/v1.6' 924489e33ebb7e41bae3b84a65be2aae2ca01e2050938bff1e702b39848958d6
      fetch_package kart.zip 'https://github.com/STJr/Kart-Public/releases/download/v1.6/AssetsLinuxOnly.zip' 7a384fb99d42f0cf41d12e3ed873754f9a5ba2b993d5e54bde7962bea3accdd1
      chmod 711 "$work"
      install -d -o nobody -m700 kartbuild
      runuser -u nobody -- tar --no-same-owner -xz -C kartbuild <kart.tgz
      # Use the engine's single-process signal handler so the supervised PID owns the UDP socket.
      local src=kartbuild/Kart-Public-1.6
      runuser -u nobody -- sed -i '/^#define NEWSIGNALHANDLER$/d' "$src/src/sdl/i_system.c"
      runuser -u nobody -- make -C "$src/src" -j2 LINUX64=1 LINUX=1 NOUPX=1 NOHW=1 NOGME=1 NOPNG=1 NOASM=1
      local exe="$src/bin/Linux64/Release/lsdl2srb2kart"
      test -f "$exe" && test ! -L "$exe" || return 1
      install -d -m755 "$prefix/releases"
      local stage
      stage=$(mktemp -d "$prefix/releases/.kart.XXXXXXXX")
      python3 - "$stage" <<'PY'
import sys,zipfile
with zipfile.ZipFile('kart.zip') as archive:
    for name in ('srb2.srb','maps.kart','gfx.kart','chars.kart','bonuschars.kart',
                 'textures.kart','sounds.kart','music.kart','LICENSE.txt','LICENSE-3RD-PARTY.txt'):
        archive.extract(name,sys.argv[1])
PY
      install -m755 "$exe" "$stage/srb2kart"
      chmod 755 "$stage"
      mv -T "$stage" "$dest"
    fi
    ln -s "$dest" current-kart
    mv -Tf current-kart "$prefix/sonic-robo-blast-2-kart"
  }
  optional kart_server
  # Keep the two large transfers independent of the smaller packages.
  large_server(){
    local game=$1 hash=$2 url=$3 size=$4 target="$prefix/releases/$1-$2" source
    if ! test -d "$target"; then
      curl -qfLsS --proto '=https' --max-filesize "$size" --max-time 480 --retry 1 --retry-max-time 120 -o "$game.archive" "$url"
      case "$game" in
        battlefield-1943-reborn)
          echo "$hash  $game.archive" | sha256sum -c -
          source=BF1943-Reborn-Server-0.4.8.12-linux
          tar --no-same-owner -xzf "$game.archive" "$source"
          test -x "$source/bf1943-server" && test -x "$source/bin/bf1943" || return 1
          ;;
        space-station-14)
          echo "$hash  $game.archive" | sha256sum -c -
          apt-get -y --no-install-recommends install libicu74 libssl3t64 libgssapi-krb5-2 zlib1g libsqlite3-0
          source=station
          python3 -m zipfile -e "$game.archive" "$source"
          chmod 755 "$source/Robust.Server"
          test -s "$source/Resources/Assemblies/Content.Server.dll"
          test -s "$source/build.json"
          # Use the release's required .NET major without changing system packages.
          curl -qfLsS --proto '=https' --max-filesize 40000000 --max-time 240 --retry 1 -o station-runtime.tgz \
            'https://builds.dotnet.microsoft.com/dotnet/Runtime/10.0.16/dotnet-runtime-10.0.16-linux-x64.tar.gz'
          echo 'b4cd850a1a2e35254220372ee825feca202df3f51d869c14e7b98ea348ee125c3bbc4f6fa41270f73041d3a167cac2010f148aa2e3070c7791eeb75ad706265d  station-runtime.tgz' | sha512sum -c -
          mkdir "$source/dotnet"
          tar -xzf station-runtime.tgz -C "$source/dotnet" --no-same-owner
          test -s "$source/dotnet/host/fxr/10.0.16/libhostfxr.so"
          chmod -R a+rX "$source"
          ;;
        rimworld:rimworld-together)
          echo "$hash  $game.archive" | sha256sum -c -
          apt-get -y --no-install-recommends install libicu74 libssl3t64
          source=rtserver
          python3 - "$game.archive" <<'PY'
import sys,zipfile
with zipfile.ZipFile(sys.argv[1]) as archive:
    archive.extract('RTServer', 'rtserver')
PY
          echo "f77acf3c56875bd569b930956f736f0d0d14f64dfe5215e781def62fb111f48e  $source/RTServer" | sha256sum -c -
          chmod 755 "$source/RTServer"
          echo "$hash" >"$source/.verified"
          ;;
        rollercoaster-tycoon:openrct2)
          echo "$hash  $game.archive" | sha256sum -c -
          apt-get -y --no-install-recommends install libzip4t64 libicu74 libcurl4t64 libfontconfig1 libpng16-16t64 libssl3t64
          source=OpenRCT2
          python3 - "$game.archive" <<'PY'
import sys,tarfile,zipfile
from pathlib import Path
with tarfile.open(sys.argv[1], 'r|gz') as archive:
    for member in archive:
        if member.isfile() and member.name.startswith('OpenRCT2/'):
            archive.extract(member,filter='data')
# Keep the title sequence and its community credits intact.
with zipfile.ZipFile('OpenRCT2/data/sequence/openrct2.parkseq') as sequence:
    Path('OpenRCT2/start.park').write_bytes(sequence.read('Electric Fields by BIGAL.park'))
PY
          chmod 755 "$source/openrct2-cli"
          test -s "$source/libopenrct2.so"
          test -s "$source/start.park"
          ;;
        morrowind)
          echo "$hash  $game.archive" | sha256sum -c -
          apt-get -y --no-install-recommends install libluajit-5.1-2
          python3 - "$game.archive" <<'PY'
import sys,tarfile
with tarfile.open(sys.argv[1]) as archive:
    for item in archive:
        if item.name.startswith('TES3MP-server/') and (item.isfile() or item.isdir()):
            archive.extract(item,filter='data')
PY
          source=TES3MP-server
          chmod -R a+rX "$source"
          test -s "$source/server/scripts/serverCore.lua"
          test -s "$source/server/data/requiredDataFiles.json"
          chmod 755 "$source/tes3mp-server.x86_64"
          LD_LIBRARY_PATH="$PWD/$source/lib" ldd "$source/tes3mp-server.x86_64" >tes3mp.libs
          if grep -q 'not found' tes3mp.libs; then return 1; fi
          ;;
        veloren)
          echo "$hash  $game.archive" | sha256sum -c -
          python3 - "$game.archive" <<'PY'
import sys,zipfile
with zipfile.ZipFile(sys.argv[1]) as archive:
    for name in archive.namelist():
        if name.startswith('assets/') or name in ('veloren-server-cli','LICENSE'):
            archive.extract(name,'veloren')
PY
          source=veloren
          chmod 755 "$source/veloren-server-cli"
          test -s "$source/assets/common/abilities/ability_set_manifest.ron"
          ;;
        unvanquished)
          echo "$hash  $game.archive" | sha256sum -c -
          python3 - "$game.archive" <<'PY'
import sys,zipfile,io
with zipfile.ZipFile(sys.argv[1]) as archive:
    prefix='unvanquished_0.56.2/'
    for name in archive.namelist():
        if name.startswith(prefix+'pkg/') or name.startswith(prefix+'LICENSE'):
            archive.extract(name)
    with zipfile.ZipFile(io.BytesIO(archive.read(prefix+'linux-amd64.zip'))) as native:
        for name in ('daemonded','nacl_loader','nacl_helper_bootstrap','irt_core-amd64.nexe'):
            native.extract(name,prefix)
PY
          source=unvanquished_0.56.2
          chmod 755 "$source"/{daemonded,nacl_loader,nacl_helper_bootstrap}
          test -s "$source/pkg/map-plat23_1.14.dpk"
          ;;
        red-eclipse)
          echo "$hash  $game.archive" | sha256sum -c -
          python3 - "$game.archive" <<'PY'
import sys,tarfile
with tarfile.open(sys.argv[1],'r|bz2') as tar:
    for f in tar:
        if f.isfile() and f.name.startswith(('redeclipse-2.0.0/bin/amd64/', 'redeclipse-2.0.0/config/', 'redeclipse-2.0.0/data/')):
            tar.extract(f,filter='data')
PY
          source=redeclipse-2.0.0
          test -x "$source/bin/amd64/redeclipse_server_linux"
          test -s "$source/bin/amd64/libsteam_api.so"
          test -s "$source/data/maps/rift.mpz"
          ;;
        xonotic)
          echo "$hash  $game.archive" | sha512sum -c -
          python3 - "$game.archive" <<'PY'
import sys,zipfile
with zipfile.ZipFile(sys.argv[1]) as archive:
    for f in archive.namelist():
        if f.startswith('Xonotic/data/') or f == 'Xonotic/xonotic-linux64-dedicated':
            archive.extract(f)
PY
          source=Xonotic
          chmod 755 "$source/xonotic-linux64-dedicated"
          test -s "$source/data/xonotic-20230620-maps.pk3"
          ;;
        *) return 1;;
      esac
      rm -f -- "$game.archive"
      test -z "$(find "$source" ! -type f ! -type d -print -quit)"
      chmod -R go-w "$source"
      install -d -m755 "$prefix/releases"
      stage=$(mktemp -d "$prefix/releases/.staging.XXXXXXXX")
      mv "$source" "$stage/server"
      mv -T "$stage/server" "$target"
      rmdir "$stage"
    fi
    ln -s "$target" "$work/current-$game"
    mv -Tf "$work/current-$game" "$prefix/$game"
  }
  standalone(){
    local game=$1 digest=$2 url=$3 target="$prefix/releases/$1-$2" source
    if ! test -d "$target"; then
      fetch_package "$game.download" "$url" "$digest"
      case "$game" in
        factorio)
          tar -xJf "$game.download" --no-same-owner
          source=factorio
          test -x "$source/bin/x64/factorio"
          test -s "$source/data/server-settings.example.json"
          ;;
        terraria)
          python3 -m zipfile -e "$game.download" terraria
          source=terraria/1462/Linux
          chmod 755 "$source/TerrariaServer.bin.x86_64"
          test -s "$source/TerrariaServer.exe"
          ;;
        hypersomnia)
          unsquashfs -no-progress -processors 2 -offset 944632 -d hyper "$game.download" usr
          source=hyper/usr
          test -x "$source/bin/Hypersomnia"
          test -s "$source/share/hypersomnia/default_config.json"
          ;;
        *) return 1;;
      esac
      test -z "$(find "$source" ! -type f ! -type d -print -quit)"
      chown -R root:root "$source"
      chmod -R go-w "$source"
      install -d -m755 "$prefix/releases"
      stage=$(mktemp -d "$prefix/releases/.staging.XXXXXXXX")
      mv "$source" "$stage/server"
      mv -T "$stage/server" "$target"
      rmdir "$stage"
    fi
    ln -s "$target" "$work/current-$game"
    mv -Tf "$work/current-$game" "$prefix/$game"
  }
  optional standalone factorio 78da2f5aa99e9e0af7586d6bf82c04aae91165d53036720dabb26e855688f3ae https://factorio.com/get-download/2.1.25/headless/linux64
  optional standalone terraria 51a1f96c9f2c781cfaa28bd2467d4d11427fad3da90c3e6d21984ba6278deb80 https://terraria.org/api/download/pc-dedicated-server/terraria-server-1462.zip
  optional standalone hypersomnia e909731c3e6cfbb7996ba2ead2e8e503a3f06c0da4c47e8a953795157ae77892 https://hypersomnia.io/builds/latest/Hypersomnia-Headless.AppImage
  strategy(){
    local mod=$1 offset=$2 folder=$3 url=$4 hash=$5
    if test -x "$prefix/$mod/OpenRA.Server" && grep -qx "$hash" "$prefix/$mod/.playbound-version"; then return; fi
    fetch_package "$mod.image" "$url" "$hash"
    unsquashfs -no-progress -processors 2 -offset "$offset" -d "$mod-package" "$mod.image" "usr/lib/$folder"
    local source="$work/$mod-package/usr/lib/$folder"
    test -x "$source/OpenRA.Server"
    test -f "$source/mods/$mod/mod.yaml"
    test -z "$(find "$source" ! -type f ! -type d -print -quit)"
    chown -R root:root "$source"
    chmod -R go-w "$source"
    echo "$hash" > "$source/.playbound-version"
    install -d -m755 "$prefix/releases"
    local target="$prefix/releases/$mod-$hash"
    if ! test -d "$target"; then
      stage=$(mktemp -d "$prefix/releases/.staging.XXXXXXXX")
      mv "$source" "$stage/server"
      mv -T "$stage/server" "$target"
      rmdir "$stage"
    fi
    ln -s "$target" "$work/current-$mod"
    mv -Tf "$work/current-$mod" "$prefix/$mod"
    rm -f -- "$mod.image"
  }
  optional strategy ra 944632 openra 'https://github.com/OpenRA/OpenRA/releases/download/release-20250330/OpenRA-Red-Alert-x86_64.AppImage' 3cb71c7428188c8526dd8916993fc16fa17ba5f28a35968a8267f3db9f2186fe
  optional strategy hv 944632 openhv 'https://github.com/OpenHV/OpenHV/releases/download/20250725/OpenHV-20250725-x86_64.AppImage' 01b1bf1cf86500f61d833e22055a035e56d07b3ddbc83b91446d684b35921aa3
  optional strategy e2140 944632 openra 'https://github.com/OpenE2140/OpenE2140/releases/download/release-20261122/OpenE2140-release-20261122-x86_64.AppImage' 4aa82487376de3ac132c4531a26b5352a7fefd3a91010c44c4f7835074c4aa61
  optional strategy ca 944632 openra 'https://github.com/Inq8/CAmod/releases/download/1.09/CombinedArms-1.09-x86_64.AppImage' 09a56e835cdc22de896bd3731bf975442cbe31769cb04a54f9c444f28ed8049c
  optional strategy cnc 944632 openra 'https://github.com/OpenRA/TiberianDawnHD/releases/download/release-20250330-v4/TiberianDawnHD-release-20250330-x86_64.AppImage' 0703958c92dcd91ceb952a13d4e03f6eca77aa7cdb9ce1a86e69288bf73e1936
  optional strategy rv 193728 openra 'https://github.com/MustaphaTR/Romanovs-Vengeance/releases/download/playtest-20241215/Romanovs.Vengeance-playtest-20241215-x86_64.AppImage' f6f527fd3978ce15e89790ae2b3a165dc5d329e35a84fd90db29b8c4cedd4eed
  optional strategy cn 944632 openra 'https://github.com/DoGyAUT/crystallized-nexus/releases/download/playtest-20260820/CrystallizedNexus-playtest-20260820-x86_64.AppImage' c3db42ad7dd7c369763eb68db241d117a4bc46fe6a292e26db61d905175d2823
  # Only provision the public runtime when this host supplies its own game data.
  if test -f /var/lib/playbound/bf1943-data/game/default.xex || test -f /var/lib/playbound/bf1943-data/package; then
    optional large_server battlefield-1943-reborn 24b91c7b542d68e721a02132d7e7961413723b4ca7a0ebcf980bbc1354bb41ed https://github.com/TekRantGaming/Battlefield-1943-Reborn/releases/download/v0.4.8.12/BF1943-Reborn-Server-0.4.8.12-linux.tar.gz 89513108
    import_reborn(){
      local data=/var/lib/playbound/bf1943-data engine="$prefix/battlefield-1943-reborn"
      test -f "$data/package" && ! test -s "$data/game/default.xex" || return 0
      test -d "$data" && ! test -L "$data" && ! test -L "$data/package" || return 1
      cd "$engine"
      runuser -u pbhost -- env HOME="$data" LD_LIBRARY_PATH="$engine/bin:$engine/lib/desktop" SDL_AUDIO_DRIVER=dummy SDL_VIDEO_DRIVER=offscreen "$engine/bin/bf1943" --server --install_game="$data/package" --game_data_root="$data/game" --user_data_root="$data/import"
      test -s "$data/game/default.xex"
    }
    optional import_reborn
  fi
  optional large_server space-station-14 9d6469f22c624aacdb46bd5ef78931623732d323b23224f6f4d6684d77f2bd59 'https://github.com/space-wizards/space-station-14/releases/download/v2026.07.27.1/SS14.Server_linux-x64.zip' 44000000
  optional large_server rimworld:rimworld-together c42e2d9e7bb87db595a9eb1024cfbff8125076ab7644f2829eda9261a52ed800 'https://github.com/RimWorld-Together/Rimworld-Together/releases/download/26.8.31.1/Server-linux-x64.zip' 29092938
  optional large_server rollercoaster-tycoon:openrct2 70cf72fba07834b92ac0861ef1668ad2f0950839388c97d8a55bc8b750a566ae 'https://github.com/OpenRCT2/OpenRCT2/releases/download/v0.5.8/OpenRCT2-v0.5.8-Linux-noble-x86_64.tar.gz' 92560955
  optional large_server morrowind 106a56e32a00ff7a92b574fae0e25671e90a199f509b16d483a8d7da6fc3bcf0 'https://github.com/TES3MP/TES3MP/releases/download/tes3mp-0.8.1/tes3mp-server-GNU%2BLinux-x86_64-release-0.8.1-68954091c5-6da3fdea59.tar.gz' 11119060
  optional large_server veloren 5fdc9811885b8bba4b1cb4ed66afc71e2b52909a4f93f7823a0c94f33c3d00cb 'https://github.com/veloren/veloren/releases/download/weekly/weekly-linux-x86_64-2026-10-14T20_51.zip' 471239502
  optional large_server unvanquished 81a82712e774a9c11bbe4ad9e34fc6eca0ec92e69a72cb2a9f320fadf5db66ff 'https://github.com/Unvanquished/Unvanquished/releases/download/v0.56.2/unvanquished_0.56.2.zip' 626828717
  optional large_server red-eclipse b15c14214e4b86c232828b39d3531fa9217b41bc695892f10166aef746387190 https://github.com/redeclipse/base/releases/download/v2.0.0/redeclipse_2.0.0_nix.tar.bz2 948705751
  optional large_server xonotic cb39879e96f19abb2877588c2d50c5d3e64dd68153bec3dd1bebedf4d765e506afa419c28381d7005aed664cb1a042571c132b5b319e4308cab67745d996c2a6 https://download.evil-ant-colony.org/xonotic/xonotic-0.8.6.zip 1238439495
)
