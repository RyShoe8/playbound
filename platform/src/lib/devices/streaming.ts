type Host = {
  streamingAllowed?: boolean;
  capabilities?: { remotePlayHost?: boolean };
};

// Older devices have no account override. A local opt-out always takes priority.
export function canHost(host: Host) {
  return host.streamingAllowed !== false && host.capabilities?.remotePlayHost === true;
}

export function streamingState(device: Host) {
  return {
    streamingAllowed: device.streamingAllowed !== false,
    launcherHosting: device.capabilities?.remotePlayHost === true,
    // Existing launcher pickers already filter on this flag.
    capabilities: { ...device.capabilities, remotePlayHost: canHost(device) },
  };
}
