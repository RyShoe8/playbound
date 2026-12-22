// Import only the files needed by the server. Never copy saves, config, or user mods.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { downloadAsset } from "../githubReleaseAssets.js";

const installs = {
  "quake-ii-original": {
    folder: "Quake II",
    root: "",
    files: {
      "baseq2/pak0.pak": "1ce99eb11e7e251ccdf690858effba79836dbe5e32a4083ad00a13ecda491679",
      "baseq2/pak1.pak": "678210ecd1b27dde1c645660333a1a7b139d849425793859657f804d379b62ad",
      "baseq2/pak2.pak": "cb88d584ef939d08e24433a6cf86274737303fac2bbd94415927a75e6b269dd8"
    },
  },
  "soldier-of-fortune-platinum-edition": {
    folder: "Soldier of Fortune",
    root: "win107f",
    files: {
      "SoF.exe": "7bd75cf42d24fda34c32d4143c6fd33604e507516226e4407542ac036ba172ea",
      "A3Dsnd.dll": "173bffb452cd4cc7e0c38cb830f26da7a98116944006d2f518f611fd6355e535",
      "Defsnd.dll": "f413e33c40619ef2de2759317a0dd68e8d17ed537602de274a4a9e46f75a02e0",
      "EAXSnd.dll": "a5c2d156d45cb0b178a348008cce37d5b517b92840f713b7fa0f8dcc537891be",
      "EaxMan.dll": "8e9ed8dc3549177a2aa18bb674c6ab817e7c5f935cdee84c73ca3cb0e9a5703b",
      "FFC10.dll": "d4e88d9028e86894be5c61c62c7a0f648a032032d545a37834813389d61354a3",
      "FFC11.dll": "acefb5499edd8c4fe9685129de1e280627be7c72077bd4f26df2184420c1a24c",
      "a3dapi.dll": "a8200c24f98b447638543b8cabd7e3c0df28c8e7d08c7a943ba3ee2521e5c651",
      "eax.dll": "73c7073034641d9faee7cfe41ab8581d939639cb7ea45f6c72b07b4b4e2c3023",
      "ref_gl.dll": "613fdc1ebb85383f4cd21199ce396d26c8d4e367d54e26cdb48f814f1a3ca2c6",
      "GETINFO.DLL": "5717cf133e746de6b4117d2c34802d8a1d4ec6fdb0612d046e3dd4719a161e41",
      "kver.pub": "f7c6956084acebb7fb2b991eecfb3c2c394fa5ce63f8b4100042291fe6e045b0",
      "base/gs.pak": "cd86986026a994c7aeec5bae5a633880661c0abda3be35b61b2b1a4d060898ce",
      "base/pak0.pak": "14138a0d3d9bdefd507015b4a80d06e66de4b0f2f1c3ee7af49cae73f3e0ec05",
      "base/pak1.pak": "46a4027c830060f405833c3ee8e1c1ab6400449f817deb8dae6d577082645a5e",
      "base/pak2.pak": "418517b10ca275d3b21ab9aa7d2b20f8810a027058b6bf33bac9b5526acf134f",
      "base/pak3.pak": "d72940364fbf523dd7ea208d1a51a56e0b55fab65ab2342a102d6f02d43dc970",
      "base/gamex86.dll": "9e5390f05aa5eae0cab62b7a35f304078d3b395e7118a9c6b9535568ac575483",
      "base/player.dll": "8a4d9d99ff58b09fff35023cb01b8fa825c1130ff05d1645fd0d93bacf0283b5"
    },
  },
};

const yamagi = {
  browser_download_url: "https://archive.ubuntu.com/ubuntu/pool/multiverse/y/yquake2/yamagi-quake2-core_8.30+dfsg-1_amd64.deb",
  size: 1025292,
  digest: "sha256:b8bcd4c1113ea5da4fac33510f5d3be4962fd55403a5f8df27b7379756fc4f0d",
};

export function ownerInstall(directory) {
  if (!Object.hasOwn(installs, directory)) return null;
  return { folder: installs[directory].folder,
    engineArchive: directory==="quake-ii-original" ? "yamagi-quake2-core.deb" : null };
}

export function ownerSource(input, directory) {
  const spec = ownerInstall(directory);
  if (!spec) return null;
  const candidate = path.join(input, spec.folder);
  if (fs.lstatSync(candidate,{throwIfNoEntry:false})) return candidate;
  const marker = directory==="quake-ii-original" ? "baseq2" : "SoF.exe";
  return fs.lstatSync(path.join(input,marker),{throwIfNoEntry:false}) ? input : null;
}

async function copyVerified(file, dest, digest) {
  if (fs.realpathSync(file)!==file || !fs.lstatSync(file).isFile()) throw Error("Invalid game file");
  const hash = createHash("sha256");
  const out = fs.openSync(dest, "wx", 0o600);
  try {
    for await (const chunk of fs.createReadStream(file,{flags:fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW})) {
      hash.update(chunk);
      let offset = 0;
      while (offset < chunk.length) offset += fs.writeSync(out, chunk, offset, chunk.length-offset);
    }
    if (hash.digest("hex")!==digest) throw Error("Game version mismatch");
  } finally { fs.closeSync(out); }
}

export async function importOwnerGame(input, work, directory, offline, request=fetch) {
  const source = ownerSource(input,directory);
  if (!source || !fs.lstatSync(source).isDirectory()) throw Error("Missing game folder");
  const spec = installs[directory];
  const temp = fs.mkdtempSync(path.join(work, ".owner-"));
  try {
    const game = path.join(temp,"game");
    const dest = path.join(game, spec.root);
    fs.mkdirSync(path.join(dest,spec.root ? "base" : "baseq2"), {recursive:true,mode:0o700});
    for (const [name,digest] of Object.entries(spec.files)) {
      await copyVerified(path.join(source,name),path.join(dest,name),digest);
    }
    const {engineArchive} = ownerInstall(directory);
    if (engineArchive) {
      const file = path.join(input,engineArchive);
      const local = fs.lstatSync(file,{throwIfNoEntry:false});
      if (local && (!local.isFile() || local.size!==yamagi.size)) throw Error("Invalid local package");
      if (!local && offline) throw Error("Offline server package required");
      const deb = path.join(temp,"core.deb");
      await downloadAsset(yamagi,deb,{
        request: local ? async()=>({ok:true,status:200,body:fs.createReadStream(file,{flags:fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW})}) : request,
        hosts:new Set(["archive.ubuntu.com"]), signal:AbortSignal.timeout(90000),label:"Yamagi",
      });
      const unpacked=path.join(temp,"unpacked");
      execFileSync("/usr/bin/dpkg-deb",["--extract",deb,unpacked],{timeout:30000,stdio:"ignore"});
      for (const name of ["q2ded","baseq2/game.so"]) {
        fs.renameSync(path.join(unpacked,"usr/lib/yamagi-quake2",name),path.join(game,name));
      }
    }
    fs.renameSync(game,path.join(work,directory));
  } finally { fs.rmSync(temp,{recursive:true,force:true}); }
}
