#!/usr/bin/env bash
# Build the private x64 FlightGear trial with the Debian 13 MinGW POSIX toolchain.
# Accept an optional directory of pinned downloads for offline reproduction.
set -euo pipefail
export LC_ALL=C SOURCE_DATE_EPOCH=1704067200
out=$(realpath -m "${1:?Specify a new destination ZIP}")
test ! -e "$out"
cache=${2:-}
if [[ -n "$cache" ]]; then cache=$(realpath "$cache"); fi
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cp "$0" "$work/build-fgms-windows.sh"
cd "$work"
fetch() {
    local url=$1 hash=$2 file=$3
    if [[ -n "$cache" ]]; then
        cp "$cache/$file" "$file"
    else
        curl -q -fsSL --max-time 300 --proto '=https' "$url" -o "$file"
    fi
    echo "$hash  $file" | sha256sum -c -
}
revision=26e3dbd4124a10ea825806b77d32e046527cfe9d
fetch "https://codeload.github.com/FlightGear/fgms/tar.gz/$revision" 3e16751b1394cdeaf297d727111ff72afae38a008b959275a933104a8cbea26a fgms.tgz
while read -r package sha; do
    file=${package##*/}
    fetch "https://deb.debian.org/debian/$package" "$sha" "$file"
    dpkg-deb -x "$file" toolchain
done <<'PACKAGES'
pool/main/b/binutils-mingw-w64/binutils-mingw-w64-x86-64_2.44-3+12+b1_amd64.deb b53f4a091b16a0d0952b8e3bd6027931641386258f96b37db1f0c62c787221d3
pool/main/g/gcc-mingw-w64/g++-mingw-w64-x86-64-posix_14.2.0-19+27+b1_amd64.deb cfa1773c2d0184819050138e587a81606d04a5f92e278b521b72b776d2c256c1
pool/main/g/gcc-mingw-w64/gcc-mingw-w64-base_14.2.0-19+27+b1_amd64.deb 8d2c64b886ab4a435a78ddc4cd3b510f149b65fbd6be8472e8f460627562718a
pool/main/g/gcc-mingw-w64/gcc-mingw-w64-x86-64-posix-runtime_14.2.0-19+27+b1_amd64.deb c898d96177574a8a7238564a1e799d8ddfed5a3d2ea005510305f9ad466a6f59
pool/main/g/gcc-mingw-w64/gcc-mingw-w64-x86-64-posix_14.2.0-19+27+b1_amd64.deb e32d24cfd1482394f16d9a84c1d0a9f5aa08ee826a79acc383c70cc8c23c4fe5
pool/main/m/mingw-w64/mingw-w64-common_12.0.0-5_all.deb 97dce5d0d8aff1cade4786ad4ef5078345477a598829afcac2e7f2fbc5399990
pool/main/m/mingw-w64/mingw-w64-x86-64-dev_12.0.0-5_all.deb 0bf89cf7454cccb49cd2a46a6f7b33896f6ae3a1a2fe33e02c40be6155bbb385
PACKAGES
export PATH="$PWD/toolchain/usr/bin:$PATH"
tar -xzf fgms.tgz --no-same-owner
cd "fgms-$revision"
# Select the Windows networking paths with MinGW's headers and pthread types.
find src -type f \( -name '*.h' -o -name '*.cxx' -o -name '*.hxx' \) -exec sed -i 's/_MSC_VER/__MINGW32__/g' {} +
sed -i 's/__MINGW32__/_MSC_VER/g' src/simgear/compiler.h
sed -i '/typedef.*ssize_t;/d' src/simgear/misc/stdint.hxx
sed -i '/typedef.*pid_t;/d' src/server/fg_server.cxx
sed -i 's/MyThreadID\.p$/MyThreadID/' src/server/fg_tracker.cxx
sed -i '118s/__MINGW32__/_MSC_VER/' src/server/main.cxx
sed -i 's/srandom (/srand (/;s/random (/rand (/;s/srandom(/srand(/;s/random(/rand(/' src/libcli/libcli.cxx
sed -i '/^cli::pass_matches$/,/^} \/\/ cli::pass_matches ()/ { /^\s*int des;/,/^\s*return !pass.compare/c\	return false; // No remote administration on the PlayBound relay.
}' src/libcli/libcli.cxx
# Command-line settings only. Never load overrides from the service user's
# home or server state. Disable the non-game listeners even on reconfiguration.
sed -i '/^ReadConfigs ( bool ReInit = false )$/,/^} \/\/ ReadConfigs/ { /string Path;/,/return 0;/c\	return 0;
}' src/server/main.cxx
sed -i 's/m_AdminPort  *=[^;]*;/m_AdminPort = 0;/;s/m_TelnetPort  *=[^;]*;/m_TelnetPort = 0;/' src/server/fg_server.cxx
cp config.h.msvc config.h
export VERSION="$(tr -d '\r\n' <version)"
build(){
x86_64-w64-mingw32-g++-posix -std=gnu++14 -O1 -ffile-prefix-map="$PWD"=. -static -DUL_WIN32 -DHAVE_CONFIG_H -DVERSION="\"$VERSION\"" -I. -Isrc -Isrc/flightgear/MultiPlayer -Isrc/plib -Isrc/simgear/debug -Isrc/server -Isrc/libcli -c "$1" -o "$(basename "$1").o"
}
export -f build
printf '%s\n' src/server/{fg_server,fg_tracker,fg_config,fg_list,fg_cli,fg_util,daemon,fg_geometry,main}.cxx src/flightgear/MultiPlayer/tiny_xdr.cxx src/plib/netSocket.cxx src/libmsc/msc_unistd.cxx src/libcli/{connection,command,debug,editor,filter,libcli}.cxx src/simgear/{debug/logstream,math/SGEuler}.cxx | xargs -P4 -n1 bash -c 'build "$1"' _
x86_64-w64-mingw32-g++-posix -static -s -Wl,--no-insert-timestamp *.o -lws2_32 -lwinmm -o fgms.exe
# Ship the source and build procedure with the executable. Fixed metadata
# and stored entries make the archive reproducible across build directories.
python3 - "$out" <<'PY'
import hashlib, pathlib, sys, zipfile
with zipfile.ZipFile(sys.argv[1], "x") as z:
    for name in ("fgms.exe", "COPYING", "AUTHORS", "../fgms.tgz", "../build-fgms-windows.sh"):
        source = pathlib.Path(name)
        z.writestr(zipfile.ZipInfo(source.name), source.read_bytes())
    z.writestr(zipfile.ZipInfo("CHANGES.txt"), "PlayBound Windows relay. MinGW build, command-line settings only, admin and telnet disabled. See build-fgms-windows.sh for modifications.\n")
print(hashlib.sha256(pathlib.Path(sys.argv[1]).read_bytes()).hexdigest())
PY
