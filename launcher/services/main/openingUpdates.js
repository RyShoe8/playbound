"use strict";

// A tray reopen should discover updates too. Never use it as permission to
// restart an existing session. Cold launches get one short, cancellable window.
function openingUpdates({ now = Date.now, schedule = setTimeout, check, busy, mayInstall, install, onError }) {
  const started = now();
  let lastCheck = -Infinity, checking = false, downloading = false;
  let offered = null, verified = null, interrupted = false, restarting = false;
  function canRestart() {
    return !interrupted && !restarting && now()-started < 120000 && !busy();
  }
  async function checkOnOpen(retry = false) {
    if (checking || downloading || verified || restarting || now()-lastCheck < (retry ? 30000 : 300000)) return;
    checking = true;
    lastCheck = now();
    try {
      await check();
    } catch (error) {
      onError(error);
      if (!retry) schedule(() => void checkOnOpen(true), 31000);
    } finally { checking = false; }
  }
  return {
    start() { schedule(() => void checkOnOpen(), 1500); },
    reopen() { interrupted = true; return checkOnOpen(); },
    interrupt() { interrupted = true; },
    offered(version,channel) { downloading=true; offered={version,channel}; verified=null; },
    reset() { downloading=false; offered=null; verified=null; },
    verified(version,channel) {
      downloading=false;
      if (!offered || offered.channel!==channel || offered.version!==version) return false;
      verified=offered;
      return channel==="latest" && canRestart() && mayInstall(version);
    },
    apply(version,channel,automatic) {
      if (restarting || !verified || verified.channel!==channel || verified.version!==version) return false;
      if (automatic && (channel!=="latest" || !canRestart() || !mayInstall(version))) return false;
      restarting=true;
      try {
        install(version,automatic);
        return true;
      } catch (err) {
        restarting=false;
        interrupted=true;
        throw err;
      }
    },
  };
}
function macManualUpdate(platform,info) {
  if (platform!=="darwin" || !info?.version ||
      info.files?.some(file => /\.zip(?:$|[?#])/i.test(String(file.url)))) return null;
  return {
    downloadUrl:"https://playbound.club/api/launcher/download?os=macos",
    message:"Version "+info.version+" is available as a Mac installer. Check for updates in Settings to download it.",
  };
}
module.exports={openingUpdates,macManualUpdate};
