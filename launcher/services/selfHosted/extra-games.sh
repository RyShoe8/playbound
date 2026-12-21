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
      echo "Could not install $1 ${2:-}. Check package availability and run maintenance." >&2
    fi
  }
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
  optional large_server red-eclipse b15c14214e4b86c232828b39d3531fa9217b41bc695892f10166aef746387190 https://github.com/redeclipse/base/releases/download/v2.0.0/redeclipse_2.0.0_nix.tar.bz2 948705751
  optional large_server xonotic cb39879e96f19abb2877588c2d50c5d3e64dd68153bec3dd1bebedf4d765e506afa419c28381d7005aed664cb1a042571c132b5b319e4308cab67745d996c2a6 https://download.evil-ant-colony.org/xonotic/xonotic-0.8.6.zip 1238439495
)
