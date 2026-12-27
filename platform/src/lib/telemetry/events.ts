/**
 * Typed event catalog for Playbound telemetry.
 *
 * `telemetry.track("game_started", { gameId, ... })` autocompletes props.
 * Unknown extra keys are still allowed via index signature on each props bag
 * so providers can receive auto-attached metadata without fighting the type.
 */

type Extra = { [key: string]: unknown };

/**
 * Identity carried by every edition-scoped event.
 *
 * Kept as one alias so adding a dimension later (edition type, certification
 * level) reaches all edition events at once instead of drifting per event.
 */
type EditionProps = {
  gameId?: string;
  gameSlug?: string;
  gameTitle?: string;
  editionId?: string;
  editionSlug?: string;
  editionName?: string;
  editionType?: string;
};

type CatalogInteraction = {
  gameSlug: string;
  surface: "game" | "edition" | "mod";
  entitySlug?: string;
  section: string;
  cohort: string;
  assignmentVersion: string;
};

export type TelemetryEventMap = {
  catalog_detail_selected: CatalogInteraction & Extra;
  catalog_detail_viewed: CatalogInteraction & Extra;
  page_view: { path?: string; title?: string } & Extra;
  signup: { method?: string } & Extra;
  login: { method?: string } & Extra;
  logout: Extra;
  game_viewed: { gameId?: string; gameSlug?: string; gameTitle?: string } & Extra;
  game_started: {
    gameId?: string;
    gameSlug?: string;
    gameTitle?: string;
    installMethod?: string;
    platform?: string;
  } & Extra;
  game_finished: { gameId?: string; gameSlug?: string; durationMs?: number } & Extra;
  game_installed: {
    gameId?: string;
    gameSlug?: string;
    gameTitle?: string;
    installMethod?: string;
    platform?: string;
    source?: string;
    surface?: string;
  } & Extra;
  /** First-time PlayBound launcher account link (not reconnects). */
  launcher_connected: { firstConnect?: boolean } & Extra;
  /** First successful telemetry contact from one launcher installation. */
  launcher_install: { firstSeen?: boolean } & Extra;
  mod_installed: {
    modSlug?: string;
    baseGameSlug?: string;
    installMethod?: string;
    version?: string;
    installationId?: string;
  } & Extra;
  /** Manual mod link selected; the off-site installation cannot be verified. */
  mod_download_clicked: {
    modSlug: string;
    baseGameSlug?: string;
    url?: string;
    source?: string;
  } & Extra;
  install_clicked: {
    gameId?: string;
    gameSlug?: string;
    source?: string;
  } & Extra;
  steam_clicked: { gameId?: string; gameSlug?: string; steamAppId?: string } & Extra;
  official_download_clicked: {
    gameId?: string;
    gameSlug?: string;
    url?: string;
  } & Extra;
  /** Manual game-file link selected; completion is not observable off-site. */
  game_download_clicked: {
    gameSlug: string;
    gameTitle?: string;
    url?: string;
    platform?: string;
    source?: string;
    surface?: string;
    deliverySource?: "playbound_vps" | "r2" | "public";
  } & Extra;
  /** A share button on a game, edition, mod or event page. */
  content_shared: { kind: string; slug: string; network: string } & Extra;
  favorite_added: { gameId?: string; gameSlug?: string } & Extra;
  favorite_removed: { gameId?: string; gameSlug?: string } & Extra;
  review_created: { gameId?: string; gameSlug?: string; rating?: number } & Extra;
  review_updated: { gameId?: string; gameSlug?: string; rating?: number } & Extra;
  discussion_created: { gameId?: string; topicId?: string } & Extra;
  discussion_reply: { topicId?: string; gameId?: string } & Extra;
  discussion_upvote: { topicId?: string; targetType?: string } & Extra;
  discussion_report: { topicId?: string; reason?: string } & Extra;
  guide_viewed: { guideId?: string; gameSlug?: string } & Extra;
  server_viewed: { serverId?: string; gameSlug?: string } & Extra;
  server_join_clicked: { serverId?: string; gameSlug?: string } & Extra;
  discord_clicked: { source?: string } & Extra;
  newsletter_signup: { source?: string } & Extra;
  newsletter_unsubscribe: Extra;
  achievement_earned: { achievementId?: string; gameSlug?: string } & Extra;
  /**
   * ── Editions ────────────────────────────────────────────────────────────
   * Every edition event carries both gameId/gameSlug and editionId/editionSlug
   * so funnels can be read at either level: "how many installs did World of
   * Warcraft get" and "how many of those were Turtle WoW".
   *
   * `editionId` is the database id, or `virtual:<gameSlug>` for the synthesized
   * Official edition of a game that has none stored — so games predating
   * editions still report cleanly instead of dropping out of the funnel.
   *
   * Edition events identify launcher actions; browser game events remain
   * separate because the browser has no native edition install lifecycle.
   */
  edition_view: EditionProps & Extra;
  edition_installed: EditionProps & { installMethod?: string; version?: string } & Extra;
  edition_launched: EditionProps & { installMethod?: string } & Extra;
  edition_updated: EditionProps & { fromVersion?: string; toVersion?: string } & Extra;
  edition_uninstalled: EditionProps & Extra;
  edition_install_clicked: EditionProps & { installMethod?: string; source?: string } & Extra;
  edition_community_clicked: EditionProps & { destination?: string } & Extra;

  /**
   * Play sessions, reported by the launcher.
   *
   * `game_ended` is the edition-aware launcher completion event. Browser
   * sessions use `game_finished`.
   */
  game_ended: EditionProps & { durationMs?: number } & Extra;
  session_started: EditionProps & { sessionKind?: string } & Extra;
  session_ended: EditionProps & { durationMs?: number; sessionKind?: string } & Extra;

  search: { query?: string; resultsCount?: number } & Extra;
  filter_changed: { surface?: string; filters?: Record<string, unknown> } & Extra;
  error: { message?: string; code?: string; source?: string; phase?: string } & Extra;

  friend_invite_sent: { mode?: string } & Extra;
  friend_request_sent: { targetUserId?: string } & Extra;
  friend_request_accepted: { friendshipId?: string; via?: string } & Extra;
  friend_request_declined: { friendshipId?: string } & Extra;
  friend_removed: { friendId?: string } & Extra;
  user_blocked: { targetUserId?: string } & Extra;
  friends_page_viewed: Extra;
  friend_profile_viewed: { username?: string } & Extra;
  friend_view_game_clicked: { gameSlug?: string; friendId?: string } & Extra;
  friend_discord_clicked: { source?: string } & Extra;
  appear_offline_toggled: { enabled?: boolean } & Extra;

  friends_playing_viewed: { count?: number; surface?: string } & Extra;
  friend_activity_clicked: { friendId?: string; gameSlug?: string; surface?: string } & Extra;
  join_game_clicked: {
    friendId?: string;
    gameSlug?: string;
    capability?: string;
    surface?: string;
  } & Extra;
  join_attempted: EditionProps & {
    host?: string;
    port?: number;
    connectArgsApplied?: boolean;
    manualConnect?: boolean;
  } & Extra;
  exe_located: { gameSlug?: string } & Extra;
  exe_locate_failed: { gameSlug?: string } & Extra;
  party_created: { partyId?: string; gameSlug?: string; visibility?: string } & Extra;
  party_joined: { partyId?: string; gameSlug?: string; via?: string } & Extra;
  party_left: { partyId?: string; gameSlug?: string; ended?: boolean } & Extra;
  party_ended: { partyId?: string; gameSlug?: string; reason?: string } & Extra;
  party_member_dropped_offline: { partyId?: string; gameSlug?: string; reason?: string } & Extra;
  party_game_set: { partyId?: string; gameSlug?: string } & Extra;
  party_edition_set: { partyId?: string; gameSlug?: string; editionSlug?: string } & Extra;
  party_join_game: {
    partyId?: string;
    gameSlug?: string;
    firstLaunch?: boolean;
    hostedStatus?: string;
    host?: string;
    port?: number;
  } & Extra;
  party_hosted_ready: { partyId?: string; gameSlug?: string; host?: string; port?: number } & Extra;
  party_hosted_failed: { partyId?: string; gameSlug?: string; message?: string } & Extra;
  party_config_sync: { partyId?: string; gameSlug?: string; allReady?: boolean } & Extra;
  party_chat_failed: { partyId?: string; gameSlug?: string; message?: string } & Extra;
  party_config_sync_viewed: { partyId?: string; gameSlug?: string } & Extra;
  party_config_sync_install_clicked: {
    partyId?: string;
    gameSlug?: string;
    editionSlug?: string;
    modCount?: number;
  } & Extra;
  play_together_viewed: { count?: number; surface?: string } & Extra;
  shared_game_clicked: { gameSlug?: string; surface?: string } & Extra;
  invite_friends_clicked: { gameSlug?: string; surface?: string } & Extra;
  play_invite_sent: { recipientId?: string; gameSlug?: string } & Extra;
  play_invite_accepted: { inviteId?: string; gameSlug?: string } & Extra;
  play_invite_declined: { inviteId?: string; gameSlug?: string } & Extra;
  lfg_enabled: { gameSlug?: string } & Extra;
  lfg_disabled: Extra;
  lfg_join_clicked: { friendId?: string; gameSlug?: string } & Extra;
  play_notification_clicked: { type?: string; gameSlug?: string } & Extra;

  hardware_profile_created: {
    os?: string;
    arch?: string;
    cpuTier?: string;
    gpuTier?: string;
    ramMB?: number | null;
    gpuCount?: number;
  } & Extra;
  hardware_profile_updated: {
    os?: string;
    arch?: string;
    cpuTier?: string;
    gpuTier?: string;
    ramMB?: number | null;
    gpuCount?: number;
  } & Extra;
  hardware_profile_deleted: Extra;
  compatibility_checked: { gameSlug?: string; verdict?: string; hasProfile?: boolean } & Extra;
  game_compatibility_viewed: { gameSlug?: string; verdict?: string } & Extra;
  hardware_details_expanded: Extra;
  runs_great_filter_used: { filter?: string } & Extra;
  check_compatibility_cta_clicked: { gameSlug?: string; surface?: string } & Extra;

  /** Reserved for future opt-in anonymized FPS samples — not emitted yet. */
  // performance_sample_recorded: { gameSlug?: string; hardwareClass?: string } & Extra;

  /** User clicked Play / launcher started a launch attempt. */
  launch_attempted: EditionProps & {
    platform?: string;
    launcherVersion?: string;
    /** e.g. browser-play, mobile-store-launch */
    phase?: string;
    source?: string;
    surface?: string;
  } & Extra;

  /** Launch did not reach a tracked play session (Java missing, spawn fail, etc.). */
  launch_failed: EditionProps & {
    code?: string;
    message?: string;
    platform?: string;
    launcherVersion?: string;
    phase?: string;
    osVersion?: string;
    architecture?: string;
    exitCode?: number | null;
    signal?: string;
    stderrTail?: string;
    exeBasename?: string;
    morrowindDataFound?: boolean;
    openmwCfgWritten?: boolean;
  } & Extra;

  /**
   * Play retargeted a stored DOS-era exe to a Windows PE in the same folder
   * (TES: Arena Arena106.exe → otesa.exe) without a reinstall.
   */
  launch_exe_repaired: EditionProps & {
    from?: string;
    to?: string;
    reason?: string;
    platform?: string;
    launcherVersion?: string;
  } & Extra;

  /** Game/mod install failed before completion (download blocked, extract, etc.). */
  install_failed: EditionProps & {
    code?: string;
    message?: string;
    platform?: string;
    launcherVersion?: string;
    phase?: string;
    osVersion?: string;
    architecture?: string;
    version?: string;
    versionLabel?: string;
    repo?: string;
    assetPattern?: string;
    httpStatus?: number;
    exitCode?: number | null;
    signal?: string;
    stderrTail?: string;
    exeBasename?: string;
  } & Extra;

  java_runtime_install_started: { version?: string; surface?: string } & Extra;
  java_runtime_install_succeeded: { version?: string; surface?: string } & Extra;
  java_runtime_install_failed: { message?: string; surface?: string } & Extra;

  events_page_viewed: Extra;
  event_viewed: { eventId?: string; eventType?: string; gameSlug?: string } & Extra;
  event_clicked_from_game: { eventId?: string; gameSlug?: string } & Extra;
  event_clicked_from_friends: { eventId?: string } & Extra;
  event_rsvp_going: { eventId?: string; gameSlug?: string } & Extra;
  event_rsvp_maybe: { eventId?: string; gameSlug?: string } & Extra;
  event_rsvp_cancelled: { eventId?: string; gameSlug?: string } & Extra;
  event_discord_clicked: { eventId?: string; gameSlug?: string } & Extra;
  event_play_clicked: { eventId?: string; gameSlug?: string } & Extra;
  event_checked_in: { eventId?: string } & Extra;
  tournament_registered: { eventId?: string; tournamentId?: string } & Extra;
  tournament_checked_in: { eventId?: string; tournamentId?: string } & Extra;
  tournament_match_completed: {
    eventId?: string;
    tournamentId?: string;
    matchId?: string;
  } & Extra;
  free_game_impression: {
    gameId?: string;
    gameSlug?: string;
    store?: string;
    offerId?: string;
    offerType?: string;
    position?: number;
  } & Extra;
  free_game_click: {
    gameId?: string;
    gameSlug?: string;
    store?: string;
    offerId?: string;
    offerType?: string;
    position?: number;
  } & Extra;
  free_game_claim_click: {
    gameId?: string;
    gameSlug?: string;
    store?: string;
    offerId?: string;
    offerType?: string;
    position?: number;
  } & Extra;
  free_game_store_click: {
    gameId?: string;
    gameSlug?: string;
    store?: string;
    offerId?: string;
    offerType?: string;
  } & Extra;
  /** Outbound click to buy a VALUE game from a listed store. */
  purchase_clicked: {
    gameSlug?: string;
    retailer?: string;
    affiliate?: boolean;
    priceCents?: number;
    surface?: string;
  } & Extra;
};

export type TelemetryEventName = keyof TelemetryEventMap;

export type TelemetryEventProps<E extends TelemetryEventName> = TelemetryEventMap[E];
