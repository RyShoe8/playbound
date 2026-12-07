// CommonJS counterpart of next-cache-hooks.mjs: tsx compiles scripts to
// CommonJS, so `require("next/cache")` needs redirecting as well.
const Module = require("node:module");
const path = require("node:path");
const stubs = {
  "next/cache": path.join(__dirname, "next-cache-stub.cjs"),
  "server-only": path.join(__dirname, "empty.cjs"),
};
const original = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  if (Object.prototype.hasOwnProperty.call(stubs, request)) return stubs[request];
  return original.call(this, request, ...rest);
};
