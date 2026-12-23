/** Computer names shown across an account's devices. Mirrors the site's renameDeviceSchema. */
function cleanDeviceName(value) {
  const name = typeof value === "string" ? value.trim() : "";
  return !name || name.length > 120 || /[\x00-\x1f\x7f]/.test(name) ? null : name;
}

/** The account's name for this PC when it should replace the local one, else null. */
function adoptedDeviceName(accountName, reportedName, currentName) {
  const name = cleanDeviceName(accountName);
  return name && name !== reportedName && currentName === reportedName ? name : null;
}

module.exports = { cleanDeviceName, adoptedDeviceName };
