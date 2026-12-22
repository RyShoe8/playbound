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
    if ! test -e /usr/lib/i386-linux-gnu/libtinfo.so.5; then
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
