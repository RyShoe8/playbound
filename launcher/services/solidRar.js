"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");
const { Worker } = require("node:worker_threads");

// Classic RAR main header, not RAR5 or a self-extracting program.
async function isSolidRar(file) {
  const fd = await fs.open(file, "r");
  try {
    const header = Buffer.alloc(13);
    const { bytesRead } = await fd.read(header, 0, header.length, 0);
    return bytesRead === header.length && header.toString("hex", 0, 7) === "526172211a0700" &&
      header[9] === 0x73 && (header.readUInt16LE(10) & 8) !== 0;
  } finally {
    await fd.close();
  }
}

// The WASM decoder uses synchronous file IO. One worker per archive keeps
// progress and cancellation responsive and isolates its singleton filesystem.
function extract(file, target, progress) {
  return new Promise((resolve, reject) => {
    const script = path.join(__dirname, "rarWorker.js").replace(/([\\/])app\.asar([\\/])/, "$1app.asar.unpacked$2");
    const worker = new Worker(script, { workerData: { file: path.resolve(file), target: path.resolve(target) } });
    let done = false;
    worker.on("message", message => {
      if (message === "complete") done = true;
      else if (typeof message === "number") progress?.(message);
    });
    worker.once("error", reject);
    worker.once("exit", code => {
      if (code === 0 && done) resolve();
      else reject(new Error("Could not finish unpacking the solid RAR archive."));
    });
  });
}

module.exports = { isSolidRar, extract };
