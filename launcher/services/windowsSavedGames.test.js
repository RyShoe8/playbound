"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { windowsSavedGames } = require("./windowsSavedGames");
const guid = "{4C5C32FF-BB9D-43B0-B5B4-2D72E54EAAA4}";
const row = (value, type = "REG_EXPAND_SZ") => `HKEY_CURRENT_USER\\fixture\r\n    ${guid}    ${type}    ${value}\r\n`;
const resolve = (output, env = {}) => windowsSavedGames({ platform: "win32", env, execFileSync: () => output });

test("uses the redirected value and expands Windows environment names case-insensitively", () => {
  assert.equal(resolve(row("D:\\Redirected\\Saved Games", "REG_SZ")), "D:\\Redirected\\Saved Games");
  assert.equal(resolve(row("%userprofile%\\Saved Games"), { USERPROFILE: "C:\\Users\\fixture" }), "C:\\Users\\fixture\\Saved Games");
  assert.equal(resolve(row("%OneDrive%\\Saved Games"), { OneDrive: "E:\\Cloud" }), "E:\\Cloud\\Saved Games");
  assert.equal(resolve(row("\\\\server\\share\\Saved Games", "REG_SZ")), "\\\\server\\share\\Saved Games");
});

test("malformed, ambiguous and unresolved locations never become fallback roots", () => {
  for (const value of ["", "relative", "\\rooted", "C:relative", "C:\\", "%UNKNOWN%\\Saved Games", "C:\\a\\..\\b",
    "C:\\a\\.\\b", "C:\\a\\\\b", "C:\\a:stream", "C:\\a.", "C:\\a ", "C:\\a?", "\\\\?\\C:\\Saved Games", "C:\\a\0b",
    "\\\\server:80\\share\\Saved Games", "\\\\server\\..\\Saved Games"]) {
    assert.throws(() => resolve(row(value)), /Cannot resolve/);
  }
  assert.throws(() => resolve(row("C:\\A") + row("D:\\B")), /Cannot resolve/);
  assert.throws(() => resolve(row("C:\\A", "REG_BINARY")), /Cannot resolve/);
  assert.throws(() => resolve(row("%HOME%\\Saved Games", "REG_SZ"), { HOME: "C:\\fixture" }), /Cannot resolve/);
  assert.throws(() => resolve(row("%HOME%\\Saved Games"), { HOME: "C:\\one", home: "C:\\two" }), /Cannot resolve/);
});

test("status 1 access denied or missing value, timeouts and process failures fail closed", () => {
  for (const detail of [{ status: 1, stderr: "Access denied private-account" }, { status: 1, stderr: "Value not found" },
    { code: "ETIMEDOUT" }, { code: "ENOENT" }, { status: 5 }]) {
    assert.throws(() => windowsSavedGames({ platform: "win32", execFileSync: () => { throw Object.assign(new Error("private-account"), detail); } }),
      error => error.message === "Cannot resolve Windows Saved Games folder");
  }
});

test("redirection is reread, query is bounded and non-Windows never invokes registry", () => {
  let calls = 0;
  const options = { platform: "win32", execFileSync: (command, args, config) => {
    assert.equal(command, "reg.exe"); assert.equal(args.at(-1), guid);
    assert.equal(config.windowsHide, true); assert.ok(config.timeout <= 2500); assert.ok(config.maxBuffer <= 65536);
    return row(++calls === 1 ? "D:\\Before" : "E:\\After");
  } };
  assert.equal(windowsSavedGames(options), "D:\\Before");
  assert.equal(windowsSavedGames(options), "E:\\After");
  assert.equal(calls, 2);
  assert.equal(windowsSavedGames({ ...options, platform: "linux" }), null);
  assert.equal(calls, 2);
});
