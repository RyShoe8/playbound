export type PictureChange =
  | { preset: string }
  | { file: File; position: number }
  | { remove: true };
export function openPicturePicker(options: {
  username: string;
  /** The picture in use now, or null while the player shows their initial. */
  current: string | null;
  /** Where the artwork is served from. Empty on the site itself. */
  base?: string;
  save: (change: PictureChange) => Promise<{ error?: string } | void>;
}): HTMLDialogElement;
