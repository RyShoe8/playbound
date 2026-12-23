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
  /** The id of a crafted picture to start on, ready to save. */
  suggest?: string;
  closeLabel?: string;
  onClose?: (saved: boolean) => void;
  /** Put the chooser in this element instead of opening a dialog. */
  into?: Element;
}): HTMLElement;
