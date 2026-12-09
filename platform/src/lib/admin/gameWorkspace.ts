/**
 * The per-game admin workspace: one tab per concern, each its own route so the
 * nav can light the current one. Details, Editorial and Install & launch are
 * the same editor form showing one group of sections; every field stays in the
 * form and is saved together.
 */
export const GAME_EDITOR_FOCUS = ["details", "editorial", "install"] as const;
export type GameEditorFocus = (typeof GAME_EDITOR_FOCUS)[number];

export const GAME_WORKSPACE_TABS = [
  { key: "status", label: "Status", path: "status" },
  { key: "details", label: "Details", path: "edit" },
  { key: "editorial", label: "Editorial", path: "editorial" },
  { key: "install", label: "Install & launch", path: "install" },
  { key: "multiplayer", label: "Multiplayer", path: "multiplayer" },
  { key: "editions", label: "Editions", path: "editions" },
  { key: "mods", label: "Mods", path: "mods" },
] as const;
