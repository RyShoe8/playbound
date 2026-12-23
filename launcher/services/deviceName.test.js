const assert = require("node:assert");
const { cleanDeviceName, adoptedDeviceName } = require("./deviceName");

assert.equal(cleanDeviceName("  Laptop "), "Laptop");
for (const bad of ["", "  ", null, 5, "a\nb", "x".repeat(121)]) assert.equal(cleanDeviceName(bad), null);

assert.equal(adoptedDeviceName("Laptop", "DESKTOP-1", "DESKTOP-1"), "Laptop");
// Nothing to change, an older site with no name in its reply, and a rename made here meanwhile.
assert.equal(adoptedDeviceName("Laptop", "Laptop", "Laptop"), null);
assert.equal(adoptedDeviceName(undefined, "DESKTOP-1", "DESKTOP-1"), null);
assert.equal(adoptedDeviceName("Laptop", "DESKTOP-1", "Den PC"), null);
console.log("deviceName tests passed");
