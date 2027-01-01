const { contextBridge, ipcRenderer } = require("electron");

let importRequest = 0;
contextBridge.exposeInMainWorld("playbound", {
  preview: process.argv.includes("--pb-preview"),
  redesign: process.argv.includes("--pb-redesign"),
  experience: (action, data) => ipcRenderer.invoke("play-experience", action, data),
  onExperience: cb => ipcRenderer.on("play-experience", (_e,data)=>cb(data)),
  platform: {
    getOS: () => (process.platform === "win32" ? "windows" : process.platform === "darwin" ? "macos" : "linux"),
    getOSVersion: () => process.getSystemVersion(),
    getArchitecture: () => process.arch,
    supportsDesktopShortcuts: () => process.platform === "win32",
    supportsDock: () => process.platform === "darwin",
    /** Short UI noun for the thing users pick when locating an install. */
    executableLabel: () =>
      process.platform === "darwin" ? "app" : process.platform === "win32" ? ".exe" : "binary",
    selectExecutableLabel: () =>
      process.platform === "darwin" ? "Select App" : "Select .exe",
  },
  // Existing
  getBootstrapState: () => ipcRenderer.invoke("get-bootstrap-state"),
  getContext: () => ipcRenderer.invoke("get-context"),
  chooseDirectory: (defaultPath) => ipcRenderer.invoke("choose-directory", defaultPath),
  install: (slug, targetDir, editionSlug, addons) =>
    ipcRenderer.invoke("install", slug, targetDir, editionSlug || null, addons),
  onDaggerfallBaseChoice: (cb) => ipcRenderer.on("daggerfall-base-choice", (_event, data) => cb(data)),
  replyDaggerfallBaseChoice: (requestId, choice) => ipcRenderer.invoke("daggerfall-base-choice-reply", requestId, choice),
  installMod: (slug, baseDir, edition) => ipcRenderer.invoke("install-mod", slug, baseDir || null, edition || null),
  locateExe: (slug, opts) => ipcRenderer.invoke("locate-exe", slug, opts || {}),
  getLibraryElevation: () => ipcRenderer.invoke("get-library-elevation"),
  localLibrary: () => ipcRenderer.invoke("local-library"),
  scanLibraryCandidates: async (folder, onProgress) => {
    if (!onProgress) return ipcRenderer.invoke("scan-library-candidates", folder === true);
    const requestId = ++importRequest;
    const listener = (_event, id, progress) => { if (id === requestId) onProgress(progress); };
    ipcRenderer.on("library-scan-progress", listener);
    try {
      return await ipcRenderer.invoke("scan-library-candidates", folder === true, requestId);
    } finally {
      ipcRenderer.removeListener("library-scan-progress", listener);
    }
  },
  manageLibraryImport: (action, slugs) => ipcRenderer.invoke("manage-library-import", action, slugs),
  steamLibraryArt: id => ipcRenderer.invoke("steam-library-art", id),
  addScannedGames: async (slugs, onProgress, scan, auto) => {
    const requestId = ++importRequest;
    const listener = (_event, id, checked, total) => {
      if (id === requestId) onProgress?.(checked, total);
    };
    ipcRenderer.on("library-import-progress", listener);
    try {
      return await ipcRenderer.invoke("add-scanned-games", slugs || [], requestId, scan, auto === true);
    } finally {
      ipcRenderer.removeListener("library-import-progress", listener);
    }
  },
  addCustomGame: (customTitle) => ipcRenderer.invoke("add-custom-game", customTitle || null),
  dismissPendingInstall: (slug) => ipcRenderer.invoke("dismiss-pending-install", slug),
  play: (slug, join, editionSlug, opts) => {
    try {
      const pads = Array.from(navigator.getGamepads?.() || [])
        .filter(Boolean)
        .map((p) => ({ id: p.id, mapping: p.mapping, connected: p.connected }));
      void ipcRenderer.invoke("report-gamepads", pads);
    } catch {
      /* ignore */
    }
    return ipcRenderer.invoke("play", slug, join || null, editionSlug || null, opts || null);
  },
  preferEdition: (slug, edition) => ipcRenderer.invoke("prefer-edition", slug, edition),
  setOpenMwPack: (game, edition, mod, enabled) => ipcRenderer.invoke("set-openmw-pack", game, edition, mod, enabled),
  setPackEnabled: (slug, enabled) => ipcRenderer.invoke("set-pack-enabled", slug, enabled),
  playMod: (slug, opts) => ipcRenderer.invoke("play-mod", slug, opts || null),
  /**
   * Per-game "always run as administrator".
   *
   * Settable before anything goes wrong, so a game known to need elevation
   * does not have to fail once to be configured — which is the only route a
   * custom-added game has, since it has no catalog row to carry the flag.
   */
  getRunAsAdmin: (slug) => ipcRenderer.invoke("get-run-as-admin", slug),
  setRunAsAdmin: (slug, on) => ipcRenderer.invoke("set-run-as-admin", slug, Boolean(on)),
  searchSite: (query) => ipcRenderer.invoke("search-site", query),
  findBestServer: (slug, editionSlug, options) => ipcRenderer.invoke("find-best-server", slug, editionSlug, options),
  pulsePings: (candidates, budget) => ipcRenderer.invoke("pulse-pings", candidates, budget),
  postTelemetry: (payload) => ipcRenderer.invoke("post-telemetry", payload),
  uninstall: (slug, editionSlug) => ipcRenderer.invoke("uninstall", slug, editionSlug || null),
  getInstalled: () => ipcRenderer.invoke("get-installed"),
  linkInstalledMod: slug => ipcRenderer.invoke("link-installed-mod", slug),
  unlinkInstalledMod: slug => ipcRenderer.invoke("unlink-installed-mod", slug),
  getInstalledMods: () => ipcRenderer.invoke("get-installed-mods"),
  legendaryLibrary: () => ipcRenderer.invoke("legendary-library"),
  galaxyProgress: () => ipcRenderer.invoke("galaxy-progress"),
  gogAwards: () => ipcRenderer.invoke("gog-awards"),
  storeDevices: () => ipcRenderer.invoke("store-devices"),
  disableStoreDevice: () => ipcRenderer.invoke("store-disable"),
  enableStoreDevice: () => ipcRenderer.invoke("store-enable"),
  onStoreLibraryChanged: callback => ipcRenderer.on("store-library-changed",()=>callback()),
  importOwnedStore: (store, signIn = false) => ipcRenderer.invoke("import-owned-store", store, signIn === true),
  localStoreLibraries: () => ipcRenderer.invoke("local-store-libraries"),
  libraryShelf: (body) => ipcRenderer.invoke("library-shelf",body),
  addStoreCopy: url => ipcRenderer.invoke("add-store-copy",url),
  openStoreCopy: url => ipcRenderer.invoke("open-store-copy",url),
  ownedStoreLibrary: (body) => ipcRenderer.invoke("owned-store-library", body),
  getCloudLibrary: (scope) => ipcRenderer.invoke("get-cloud-library", scope === "editions" ? "editions" : "account"),
  setLibrarySaved: (payload) => ipcRenderer.invoke("library-set-saved", payload),
  uninstallMod: (slug) => ipcRenderer.invoke("uninstall-mod", slug),
  getModRollbackStatus: (slug) => ipcRenderer.invoke("get-mod-rollback-status", slug),
  rollbackMod: (slug) => ipcRenderer.invoke("rollback-mod", slug),
  openModRollbackBackup: (slug) => ipcRenderer.invoke("open-mod-rollback-backup", slug),
  createShortcut: (slug) => ipcRenderer.invoke("create-shortcut", slug),
  // Save backups. Local and versioned; see services/SaveData.js.
  savesChooseWorld: (slug, editionSlug, action) => ipcRenderer.invoke("saves-choose-world", slug, editionSlug || null, action),
  savesList: (slug, editionSlug) => ipcRenderer.invoke("saves-list", slug, editionSlug || null),
  savesSnapshot: (slug, editionSlug) => ipcRenderer.invoke("saves-snapshot", slug, editionSlug || null),
  savesRestore: (slug, editionSlug, snapshotId) =>
    ipcRenderer.invoke("saves-restore", slug, editionSlug || null, snapshotId),
  savesOpenFolder: (slug, editionSlug) =>
    ipcRenderer.invoke("saves-open-folder", slug, editionSlug || null),
  savesSetEnabled: (slug,edition,enabled) => ipcRenderer.invoke("saves-set-enabled",slug,edition||null,enabled),
  savesSyncStatus: (slug, editionSlug) =>
    ipcRenderer.invoke("saves-sync-status", slug, editionSlug || null),
  savesUpload: (slug, editionSlug) => ipcRenderer.invoke("saves-upload", slug, editionSlug || null),
  savesDownload: (slug, editionSlug, snapshotId) =>
    ipcRenderer.invoke("saves-download", slug, editionSlug || null, snapshotId || null),
  openFolder: (dir) => ipcRenderer.invoke("open-folder", dir),
  clearContext: () => ipcRenderer.invoke("clear-context"),
  openExternal: (url, opts) => ipcRenderer.invoke("open-external", url, opts || null),
  nativeStreaming:(action,params)=>ipcRenderer.invoke("native-streaming",action,params),
  remotePlayCancel:()=>ipcRenderer.invoke("remote-play-cancel"),
  onRemotePlayProgress:(cb)=>{
    const listener=(_event,text)=>cb(text);
    ipcRenderer.on("remote-play-progress",listener);
    return ()=>ipcRenderer.removeListener("remote-play-progress",listener);
  },
  remotePlayRequest: (opts) => ipcRenderer.invoke("remote-play-request", opts),
  linkedAccessories: (change) => ipcRenderer.invoke("linked-accessories",change),
  remotePlayRenameDevice: (deviceId, name) => ipcRenderer.invoke("remote-play-rename-device", deviceId, name),
  remotePlayListDevices: () => ipcRenderer.invoke("remote-play-list-devices"),
  openDeepLink: (url) => ipcRenderer.invoke("open-deep-link", url),
  closeWindow: () => ipcRenderer.invoke("close-window"),
  setFriendSize: compact => ipcRenderer.invoke("friend-size", compact),
  openFriendsPopout: () => ipcRenderer.invoke("open-friends-popout"),
  closeFriendsPopout: () => ipcRenderer.invoke("close-friends-popout"),
  showMainWindow: (opts) => ipcRenderer.invoke("show-main-window", opts || {}),
  clipboardWrite: (text) => ipcRenderer.invoke("clipboard-write", text),
  /** Report connected gamepads so games can be auto-configured at launch. */
  reportGamepads: (pads) => ipcRenderer.invoke("report-gamepads", pads),
  getFsoHotasDevices: () => ipcRenderer.invoke("get-fso-hotas-devices"),
  saveFlightCalibration: (profile) => ipcRenderer.invoke("save-flight-calibration", profile),
  saveFsoHotasDevices: (devices) => ipcRenderer.invoke("save-fso-hotas-devices", devices),
  startGamepadBridge: (profile) => ipcRenderer.invoke("gamepad-bridge-start", profile || {}),
  stopGamepadBridge: () => ipcRenderer.invoke("gamepad-bridge-stop"),
  gamepadBridgeSendFrame: (frame) => ipcRenderer.send("gamepad-bridge-frame", frame),
  /** PlayBound Controls: main tells the renderer when to run the frame-polling loop for keyboard/mouse synthesis (never creates a virtual pad). */
  onPlayBoundControlsActivate: (cb) => ipcRenderer.on("playbound-controls-activate", () => cb()),
  onPlayBoundControlsDeactivate: (cb) => ipcRenderer.on("playbound-controls-deactivate", () => cb()),
  getMultiPass: () => ipcRenderer.invoke("get-multi-pass"),
  getAccount: () => ipcRenderer.invoke("get-account"),
  setLauncherToken: (token) => ipcRenderer.invoke("set-launcher-token", token),
  clearLauncherToken: () => ipcRenderer.invoke("clear-launcher-token"),
  signIn: (intent) => ipcRenderer.invoke("sign-in", intent),
  syncLibraryNow: (opts) => ipcRenderer.invoke("sync-library-now", opts || {}),
  reportBug: (payload) => ipcRenderer.invoke("report-bug", payload || {}),

  // Friends API
  getFriends: () => ipcRenderer.invoke("get-friends"),
  findGroupGames: friends=>ipcRenderer.invoke("find-group-games",friends),
  getPlayAvailability: () => ipcRenderer.invoke("get-play-availability"),
  savePlayAvailability: (availability) => ipcRenderer.invoke("save-play-availability", availability),
  patchPlayAvailability: (patch) => ipcRenderer.invoke("patch-play-availability", patch),
  sendFriendMessage: (payload) => ipcRenderer.invoke("send-friend-message", payload),
  getFriendRequests: () => ipcRenderer.invoke("get-friend-requests"),
  acceptFriendRequest: (requestId) => ipcRenderer.invoke("accept-friend-request", requestId),
  declineFriendRequest: (requestId) => ipcRenderer.invoke("decline-friend-request", requestId),
  cancelFriendRequest: (requestId) => ipcRenderer.invoke("cancel-friend-request", requestId),
  blockUser: (targetUserId) => ipcRenderer.invoke("block-user", targetUserId),
  getAppearOffline: () => ipcRenderer.invoke("get-appear-offline"),
  setAppearOffline: (appearOffline) => ipcRenderer.invoke("set-appear-offline", appearOffline),
  /** Reads the hourly cache unless { force: true } — see main.js. */
  getHardwareProfile: (opts) => ipcRenderer.invoke("get-hardware-profile", opts || {}),
  syncHardwareProfile: () => ipcRenderer.invoke("sync-hardware-profile"),
  getCatalogRatings: (mode) => ipcRenderer.invoke("get-catalog-ratings", mode),
  getHardwareCompatibility: (gameSlug, opts) =>
    ipcRenderer.invoke("get-hardware-compatibility", gameSlug, opts || {}),
  getGameControls: (slug) => ipcRenderer.invoke("get-game-controls", slug),
  getServerControlInfo: (slug) => ipcRenderer.invoke("get-server-control-info", slug),
  ensureManagedJava: (opts) => ipcRenderer.invoke("ensure-managed-java", opts || {}),
  getJavaStatus: () => ipcRenderer.invoke("get-java-status"),
  /** Third-party programs PlayBound uses: what is here, and check/install/reinstall/uninstall. */
  listBundledSoftware: () => ipcRenderer.invoke("bundled-software-list"),
  bundledSoftwareAction: (id, action) => ipcRenderer.invoke("bundled-software-action", id, action),
  getNetBirdStatus: () => ipcRenderer.invoke("get-netbird-status"),
  installNetBird: () => ipcRenderer.invoke("install-netbird"),
  getVigemStatus: () => ipcRenderer.invoke("get-vigem-status"),
  installVigem: (opts) => ipcRenderer.invoke("install-vigem", opts && opts.confirmed ? { confirmed: true } : null),
  /** First-run setup screen: optional programs explained, with official links. */
  getFirstRunSetup: (opts) => ipcRenderer.invoke("get-first-run-setup", { force: Boolean(opts && opts.force) }),
  completeFirstRunSetup: (outcome, exclusions) => ipcRenderer.invoke("complete-first-run-setup", String(outcome || ""), exclusions),
  /** PlayBound-styled install/setup prompts asked by the main process. */
  onBrandedPrompt: (cb) => ipcRenderer.on("branded-prompt", (_event, spec) => cb(spec)),
  replyBrandedPrompt: (requestId, result) => ipcRenderer.invoke("branded-prompt-reply", requestId, {
    response: Number(result && result.response),
    checkboxChecked: Boolean(result && result.checkboxChecked),
  }),
  removeFriend: (friendId) => ipcRenderer.invoke("remove-friend", friendId),
  presenceHeartbeat: (payload) => ipcRenderer.invoke("presence-heartbeat", payload || {}),
  getPlayingGame: () => ipcRenderer.invoke("get-playing-game"),
  searchUsers: (query) => ipcRenderer.invoke("search-users", query),
  discoverPlayers: (params) => ipcRenderer.invoke("discover-players", params),
  sendFriendRequest: (targetUserId, shareStats) => ipcRenderer.invoke("send-friend-request", targetUserId, shareStats),
  inviteFriendByEmail: (email) => ipcRenderer.invoke("invite-friend-by-email", email),
  getFriendsUpcomingEvents: () => ipcRenderer.invoke("get-friends-upcoming-events"),
  getNotifications: () => ipcRenderer.invoke("get-notifications"),
  markNotificationsRead: (opts) => ipcRenderer.invoke("mark-notifications-read", opts || {}),
  showDesktopNotification: (opts) => ipcRenderer.invoke("show-desktop-notification", opts || {}),
  listPlayInvites: () => ipcRenderer.invoke("list-play-invites"),
  playInviteAction: (inviteId, action) =>
    ipcRenderer.invoke("play-invite-action", inviteId, action),
  getParties: (opts) => ipcRenderer.invoke("get-parties", opts),
  createParty: (opts) => ipcRenderer.invoke("create-party", opts || {}),
  joinParty: (partyId, password) => ipcRenderer.invoke("join-party", partyId, password),
  leaveParty: (partyId) => ipcRenderer.invoke("leave-party", partyId),
  inviteToParty: (partyId, friendIds, selection) => ipcRenderer.invoke("invite-to-party", partyId, friendIds || [], selection),
  setPartyGame: (partyId, gameSlug, streamFromHost) => ipcRenderer.invoke("update-party", partyId, { gameSlug, streamFromHost }),
  setPartyEdition: (partyId, editionSlug) =>
    ipcRenderer.invoke("update-party", partyId, { editionSlug: editionSlug || null }),
  getPartyContent: (slug) => ipcRenderer.invoke("get-party-content", slug),
  setPartyContent: (partyId, cwrContent) => ipcRenderer.invoke("update-party", partyId, { cwrContent }),
  setPartyOpenRaMod: (partyId, openRaMod) =>
    ipcRenderer.invoke("update-party", partyId, { openRaMod: openRaMod || null }),
  setPartyHostMode: (partyId, hostMode) => ipcRenderer.invoke("update-party", partyId, { hostMode }),
  setPartySavedWorld: (partyId, savedWorldId) =>
    ipcRenderer.invoke("update-party", partyId, { savedWorldId: savedWorldId || null }),
  getSavedWorlds: (gameSlug) => ipcRenderer.invoke("get-saved-worlds", gameSlug),
  // Publishes the leader's couch join code to the party; null clears it.
  setPartyCouchSession: (partyId, session) =>
    ipcRenderer.invoke("update-party", partyId, { couchSession: session ?? null }),
  setPartyPublicServer: (partyId, publicServer) =>
    ipcRenderer.invoke("update-party", partyId, { publicServer }),
  prepareSelfHost: (input) => ipcRenderer.invoke("prepare-self-host", input || {}),
  releaseSelfHost: (input) => ipcRenderer.invoke("release-self-host", input || {}),
  startHedgewarsLocalServer: (input) => ipcRenderer.invoke("start-hedgewars-local-server", input || {}),
  stopHedgewarsLocalServer: () => ipcRenderer.invoke("stop-hedgewars-local-server"),
  enablePartyVoice: (partyId) => ipcRenderer.invoke("update-party", partyId, { voiceEnabled: true }),
  setPartyName: (partyId, name) => ipcRenderer.invoke("update-party", partyId, { name }),
  setPartyVisibility: (partyId, visibility) =>
    ipcRenderer.invoke("update-party", partyId, { visibility }),
  setPartyReady: (partyId, ready, selection) => ipcRenderer.invoke("set-party-ready", partyId, ready, selection),
  getPartyVersion: (partyId) => ipcRenderer.invoke("get-party-version", partyId),
  partyPulse: (partyId, body) => ipcRenderer.invoke("party-pulse", partyId, body),
  partyJoinGame: (partyId, selection) => ipcRenderer.invoke("party-join-game", partyId, selection),
  markSelfHostReady: (partyId,attempt) => ipcRenderer.invoke("mark-self-host-ready", partyId,attempt),
  probeLocalServer: (port) => ipcRenderer.invoke("probe-local-server", port),
  exitPartyGame: (partyId) => ipcRenderer.invoke("exit-party-game", partyId),
  endParty: (partyId) => ipcRenderer.invoke("end-party", partyId),
  removePartyMember: (partyId, userId) =>
    ipcRenderer.invoke("remove-party-member", partyId, userId),
  transferPartyLeadership: (partyId, userId) =>
    ipcRenderer.invoke("transfer-party-leadership", partyId, userId),
  reconcilePartyMedia: id => ipcRenderer.send("party-media-membership", id),
  openPartyMedia: (partyId) => ipcRenderer.invoke("open-party-media", partyId),
  provisionPartyDiscord: (partyId) => ipcRenderer.invoke("provision-party-discord", partyId),
  // Join the party's overlay segment and point the game's saved-adapter file at it.
  prepareVirtualLan: (opts) => ipcRenderer.invoke("prepare-virtual-lan", opts),
  releaseVirtualLan: (partyId) => ipcRenderer.invoke("release-virtual-lan", partyId),
  onVirtualLanProgress: (cb) => {
    const listener = (_event, msg) => cb(msg);
    ipcRenderer.on("virtual-lan-progress", listener);
    return () => ipcRenderer.removeListener("virtual-lan-progress", listener);
  },
  getPartyChat: (partyId, after) => ipcRenderer.invoke("get-party-chat", partyId, after || null),
  sendPartyChat: (partyId, content) => ipcRenderer.invoke("send-party-chat", partyId, content),
  /** Prefers the Discord desktop app, falls back to the browser. */
  openDiscordInvite: (inviteUrl) => ipcRenderer.invoke("open-discord-invite", inviteUrl),
  setPresenceVisibility: (patch) => ipcRenderer.invoke("set-presence-visibility", patch || {}),
  getLfg: () => ipcRenderer.invoke("get-lfg"),
  requestFriendParty: (recipientId, gameSlug) => ipcRenderer.invoke("request-friend-party", recipientId, gameSlug),
  getLookingToPartyCount: () => ipcRenderer.invoke("get-looking-to-party-count"),
  setLfg: (enabled, gameSlug) => ipcRenderer.invoke("set-lfg", enabled, gameSlug || null),
  getDiscordStatus: () => ipcRenderer.invoke("get-discord-status"),
  linkDiscord: () => ipcRenderer.invoke("link-discord"),
  setDiscordPings: (on) => ipcRenderer.invoke("set-discord-pings", on === true),
  // Catalog / servers / mods
  getCatalog: (opts) => ipcRenderer.invoke("get-catalog", opts || {}),
  getHomeFeed: () => ipcRenderer.invoke("get-home-feed"),
  orbitGuestRequest: (party, accessId, share) => ipcRenderer.invoke("orbit-guest-request",party,accessId,share),
  hostingOrbit: input=>ipcRenderer.invoke("hosting-orbit",input),
  connectTrustedHost: (id,remove=false) => ipcRenderer.invoke('connect-trusted-host',id,remove),
  disconnectHostMachine: (id) => ipcRenderer.invoke('disconnect-host-machine',id),
  selectMachineOverlay: (input) => ipcRenderer.invoke('select-machine-overlay',input),
  localHostRequest: (input) => ipcRenderer.invoke('local-host-request',input),
  workspaceRequest: (input) => ipcRenderer.invoke("workspace-request", input),
  refreshCatalog: () => ipcRenderer.invoke("get-catalog", { refresh: true }),
  getServers: (slug, partyEdition) => ipcRenderer.invoke("get-servers", slug, partyEdition),
  getCommunityServers: () => ipcRenderer.invoke("get-community-servers"),
  getServerIndex: () => ipcRenderer.invoke("get-server-index"),
  roomWatch: (slug, method) => ipcRenderer.invoke("room-watch", slug, method),
  getRoomDirectory: (cursor) => ipcRenderer.invoke("get-room-directory", cursor),
  getMultiplayerActivity: (opts) => ipcRenderer.invoke("get-multiplayer-activity", opts || {}),
  getPartySync: (opts) => ipcRenderer.invoke("get-party-sync", opts || {}),

  // In-game overlay. See docs/server-control.md.
  startSelfHostServer: (partyId, slug, opts) =>
    ipcRenderer.invoke("start-self-host-server", partyId, slug, opts),
  stopSelfHostServer: (partyId) => ipcRenderer.invoke("stop-self-host-server", partyId),
  toggleOverlay: () => ipcRenderer.invoke("toggle-overlay"),
  hideOverlay: () => ipcRenderer.invoke("hide-overlay"),
  getLocalOverlayContext: () => ipcRenderer.invoke("overlay-local-context"),
  getOverlayContext: () => ipcRenderer.invoke("overlay-context"),
  setOverlayGuide: (guide) => ipcRenderer.invoke("set-overlay-guide", guide),
  getOverlayShortcut: () => ipcRenderer.invoke("get-overlay-shortcut"),
  setOverlayShortcut: (accelerator) => ipcRenderer.invoke("set-overlay-shortcut", accelerator),
  onOverlayOpened: (cb) => ipcRenderer.on("overlay-opened", (_event, tab) => cb(tab)),
  onOverlayHidden: (cb) => ipcRenderer.on("overlay-hidden", () => cb()),
  getServerSettings: (partyId) => ipcRenderer.invoke("get-server-settings", partyId),
  getLocalServerDiagnostics: (partyId) => ipcRenderer.invoke("local-server-diagnostics", partyId),
  restartLocalPartyServer: (partyId) => ipcRenderer.invoke("restart-local-party-server", partyId),
  getServerMaps: (target) => ipcRenderer.invoke("get-server-maps", target),
  serverMapAction: (target, action) => ipcRenderer.invoke("server-map-action", target, action),
  getHostedServerPlayers: (target) => ipcRenderer.invoke("hosted-server-players", target),
  hostedServerAction: (target, action, player) => ipcRenderer.invoke("hosted-server-action", target, action, player),
  hostedServerConsole: (target, command) => ipcRenderer.invoke("hosted-server-console", target, command),
  getRvglLobby: (partyId) => ipcRenderer.invoke("get-rvgl-lobby", partyId),
  sendRvglLobbyInput: (partyId, input) => ipcRenderer.invoke("send-rvgl-lobby-input", partyId, input),
  updatePlayBoundControlsSettings: (partial) =>
    ipcRenderer.invoke("update-playbound-controls-settings", partial || {}),
  applyServerSettings: (partyId, settings) =>
    ipcRenderer.invoke("apply-server-settings", partyId, settings),
  getTes3mpClaimAdmin: (partyId) => ipcRenderer.invoke("get-tes3mp-claim-admin", partyId),
  claimTes3mpAdmin: (partyId, accountName) =>
    ipcRenderer.invoke("claim-tes3mp-admin", partyId, accountName),
  setTes3mpHour: (partyId, hour) => ipcRenderer.invoke("set-tes3mp-hour", partyId, hour),
  runTes3mpCommand: (partyId, command, targetPid) =>
    ipcRenderer.invoke("run-tes3mp-command", partyId, command, targetPid ?? null),
  getConnectMeta: (slug) => ipcRenderer.invoke("get-connect-meta", slug),
  pingServers: (servers) => ipcRenderer.invoke("ping-servers", servers),
  getAllServers: () => ipcRenderer.invoke("get-all-servers"),
  getModsCatalog: () => ipcRenderer.invoke("get-mods-catalog"),
  getHostingPromo: () => ipcRenderer.invoke("get-hosting-promo"),
  getGearCatalog: () => ipcRenderer.invoke("get-gear-catalog"),
  getEvents: (opts) => ipcRenderer.invoke("get-events", opts || {}),
  campaigns: (input) => ipcRenderer.invoke("campaign-mission",input),
  saveCampaignStory: (id, edit) => ipcRenderer.invoke("save-campaign-story", id, edit),
  getEventDetail: (id) => ipcRenderer.invoke("get-event-detail", id),
  createEvent: (data) => ipcRenderer.invoke("create-event", data),
  uploadEventCover: (fileBuffer, fileName, mimeType) =>
    ipcRenderer.invoke("upload-event-cover", fileBuffer, fileName, mimeType),
  rsvpEvent: (id, status) => ipcRenderer.invoke("rsvp-event", id, status),
  cancelEvent: (id) => ipcRenderer.invoke("cancel-event", id),
  deleteEvent: (id) => ipcRenderer.invoke("delete-event", id),
  tournamentAction: (id, action, data) =>
    ipcRenderer.invoke("tournament-action", id, action, data || {}),
  getFreeOffers: () => ipcRenderer.invoke("get-free-offers"),
  getDeals: () => ipcRenderer.invoke("get-deals"),
  pingHosts: (hosts) => ipcRenderer.invoke("ping-hosts", hosts),
  getSettings: () => ipcRenderer.invoke("get-settings"),
  getGraphicsEnhancement: (slug, editionSlug) => ipcRenderer.invoke("get-graphics-enhancement", slug, editionSlug),
  getHardwareDefaults: (slug, editionSlug) => ipcRenderer.invoke("get-hardware-defaults", slug, editionSlug),
  setGraphicsEnhancement: (slug, editionSlug, enabled) => ipcRenderer.invoke("set-graphics-enhancement", slug, editionSlug, enabled),
  getLaunchOptions: (slug, editionSlug) => ipcRenderer.invoke("get-launch-options", slug, editionSlug),
  setLaunchOption: (slug, editionSlug, id, on) => ipcRenderer.invoke("set-launch-option", slug, editionSlug, id, on),
  saveSettings: (patch) => ipcRenderer.invoke("save-settings", patch),
  getRecentlyPlayed: () => ipcRenderer.invoke("get-recently-played"),
  gameCircle: (slug, edition, action, value) => ipcRenderer.invoke("game-circle", slug, edition, action, value),
  getGameDetail: (slug) => ipcRenderer.invoke("get-game-detail", slug),
  getModDetail: (slug) => ipcRenderer.invoke("get-mod-detail", slug),
  getGearDetail: (slug) => ipcRenderer.invoke("get-gear-detail", slug),
  gamingProfile: (change) => ipcRenderer.invoke("gaming-profile", change),
  setProfilePicture: (change) => ipcRenderer.invoke("profile-picture", change),
  getGameActivity: (slug) => ipcRenderer.invoke("get-game-activity", slug),
  getLiveStats: (opts) => ipcRenderer.invoke("get-live-stats", opts || {}),
  getEditions: (gameSlug) => ipcRenderer.invoke("get-editions", gameSlug || null),
  getGameGuides: (slug, edition) => ipcRenderer.invoke("get-game-guides", slug, edition),
  getModGuides: (slug) => ipcRenderer.invoke("get-mod-guides", slug),
  getGameReleases: (slug, edition) => ipcRenderer.invoke("get-game-releases", slug, edition),
  getGameReviews: (slug, edition) => ipcRenderer.invoke("get-game-reviews", slug, edition),
  getGameRatings: (slug, editionSlug) => ipcRenderer.invoke("get-game-ratings", slug, editionSlug || null),
  getGameDiscussions: (slug, edition) => ipcRenderer.invoke("get-game-discussions", slug, edition),
  getAppVersion: () => ipcRenderer.invoke("get-app-version"),
  checkForUpdates: () => ipcRenderer.invoke("check-for-updates"),
  installUpdate: () => ipcRenderer.invoke("install-update"),
  installOpeningUpdate: version => ipcRenderer.invoke("install-update",version),
  getCompatibilityRunners: () => ipcRenderer.invoke("get-compatibility-runners"),
  getOpenCiv3Display: () => ipcRenderer.invoke("get-openciv3-display"),
  setOpenCiv3Display: (payload) => ipcRenderer.invoke("set-openciv3-display", payload || {}),

  // Couch Mode — phone as controller
  couchStart: (opts) => ipcRenderer.invoke("couch-start", opts || {}),
  couchStop: () => ipcRenderer.invoke("couch-stop"),
  couchState: () => ipcRenderer.invoke("couch-state"),
  couchRefresh: () => ipcRenderer.invoke("couch-refresh"),
  couchControllerAction: (action, controllerId, playerSlot) =>
    ipcRenderer.invoke("couch-controller-action", action, controllerId, playerSlot),
  couchProbeDriver: () => ipcRenderer.invoke("couch-probe-driver"),
  /*
   * Input packets are fire-and-forget: invoke() would round-trip main for every
   * 60Hz pad frame. Control/transport still use invoke when a reply matters.
   */
  couchRendererMessage: (payload) => {
    const body = payload || {};
    if (body.type === "input") {
      ipcRenderer.send("couch-renderer-input", body);
      return Promise.resolve({ ok: true });
    }
    return ipcRenderer.invoke("couch-renderer-message", body);
  },
  couchSignalPost: (body) => ipcRenderer.invoke("couch-signal-post", body || {}),
  couchReportOps: (status, fields) => ipcRenderer.invoke("couch-report-ops", status, fields || {}),
  couchSignalPoll: (since) => ipcRenderer.invoke("couch-signal-poll", since || 0),
  onCouchState: (cb) => {
    const listener = (_event, data) => cb(data || {});
    ipcRenderer.on("couch-state", listener);
    return () => ipcRenderer.removeListener("couch-state", listener);
  },
  onCouchStatus: (cb) => ipcRenderer.on("couch-status", (_event, data) => cb(data || {})),
  onCouchPeerSend: (cb) =>
    ipcRenderer.on("couch-peer-send", (_event, data) => cb(data || {})),
  getControllerSupport: (slug, editionSlug = null) => ipcRenderer.invoke("get-controller-support", slug, editionSlug),
  getPlayBoundControlsAvailability: (slug, editionSlug) =>
    ipcRenderer.invoke("get-playbound-controls-availability", slug, editionSlug || null),

  getInstallQueue: () => ipcRenderer.invoke("get-install-queue"),
  cancelInstallQueueItem: (slug, editionSlug) =>
    ipcRenderer.invoke("cancel-install-queue-item", slug, editionSlug || null),
  // Events
  onCatalogUpdated: (cb) => ipcRenderer.on("catalog-updated", (_event, data) => cb(data || [])),
  onLiveStatsUpdated: (cb) => ipcRenderer.on("live-stats-updated", (_event, data) => cb(data || {})),
  onContext: (cb) => ipcRenderer.on("context", (_event, data) => cb(data)),
  onProgress: (cb) => ipcRenderer.on("progress", (_event, data) => cb(data)),
  onInstallQueueUpdated: (cb) =>
    ipcRenderer.on("install-queue-updated", (_event, data) => cb(data || {})),
  onAccount: (cb) => ipcRenderer.on("account", (_event, data) => cb(data || {})),
  onInstallDetected: (cb) => ipcRenderer.on("install-detected", (_event, data) => cb(data || {})),
  onInstallDetectFailed: (cb) =>
    ipcRenderer.on("install-detect-failed", (_event, data) => cb(data || {})),
  onInstallScan: (cb) => ipcRenderer.on("install-scan", (_event, data) => cb(data || {})),
  onModInstallFinished: (cb) =>
    ipcRenderer.on("mod-install-finished", (_event, data) => cb(data || {})),
  onUpdateStatus: (cb) => ipcRenderer.on("update-status", (_event, data) => cb(data || {})),
  onGameExited: (cb) => ipcRenderer.on("game-exited", (_event, data) => cb(data || {})),
  onGameStarted: (cb) => ipcRenderer.on("game-started", (_event, data) => cb(data || {})),
  hidePartyNotification: () => ipcRenderer.invoke("hide-party-notification"),
  pausePartyNotificationTimer: () => ipcRenderer.invoke("pause-party-notification-timer"),
  resumePartyNotificationTimer: () => ipcRenderer.invoke("resume-party-notification-timer"),
  testPartyNotification: (opts) => ipcRenderer.invoke("test-party-notification", opts || {}),
  /*
   * The machine has been left alone, or picked back up. Consumed by pollGate
   * so an unattended launcher stops asking the server for updates nobody is
   * there to read.
   */
  onSystemIdle: (cb) => ipcRenderer.on("system-idle", (_event, data) => cb(Boolean(data?.idle))),
  installOnDevice: (action, data) => ipcRenderer.invoke("install-on-device", action, data),
  onTransfer: cb => ipcRenderer.on("pc-transfer", (_event, id) => cb(id)),
  respondTransfer: (id, action) => ipcRenderer.invoke("pc-transfer-response", id, action),
  onWebPage: (cb) => ipcRenderer.on("web-page", (_event, message) => cb(message)),
  browserGame: (action, value) => ipcRenderer.invoke("browser-game", action, value),
  onBrowserGame: cb => ipcRenderer.on("browser-game-state", (_event, state) => cb(state)),
  onNavigate: (cb) => ipcRenderer.on("navigate", (_event, data) => cb(data || {})),
  onOpenNotification: (cb) => {
    const listener = (_event, data) => cb(data || {});
    ipcRenderer.on("open-notification", listener);
    return () => ipcRenderer.removeListener("open-notification", listener);
  },
  onPartyInvite: (cb) => {
    const listener = (_event, data) => cb(data || {});
    ipcRenderer.on("party-invite", listener);
    return () => ipcRenderer.removeListener("party-invite", listener);
  },
});

ipcRenderer.on("party-call-active", (_event,active)=>{
  document.documentElement.toggleAttribute("data-party-voice",!!active);
  window.dispatchEvent(new Event("pb-voice-change"));
});
