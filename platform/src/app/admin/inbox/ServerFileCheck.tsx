"use client";

import { useState } from "react";
import { checkServerFiles, serverFileProfile } from "@/lib/integrations/localServerFiles";

type Report = Awaited<ReturnType<typeof checkServerFiles>>;
type DirectoryWindow = Window & {
  showDirectoryPicker?: (options: { mode: "read" }) => Promise<FileSystemDirectoryHandle>;
};

// Request only the listed files relative to a single selected folder. Never
// enumerate the drive, upload files, store handles or expose the real path.
async function fileAt(root: FileSystemDirectoryHandle, path: string) {
  const pieces = path.split("/");
  const name = pieces.pop()!;
  try {
    let dir = root;
    for (const piece of pieces) dir = await dir.getDirectoryHandle(piece);
    return await (await dir.getFileHandle(name)).getFile();
  } catch (error) {
    if (error instanceof DOMException && error.name === "NotFoundError") return null;
    throw error;
  }
}

export function ServerFileCheck({ slug }: { slug: string }) {
  const [os, setOs] = useState<"windows" | "linux">("linux");
  const profile = serverFileProfile(slug, os);
  const [report, setReport] = useState<Report | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!profile) return null;

  async function selectFolder() {
    const browser = window as DirectoryWindow;
    if (!profile || busy) return;
    setError("");
    setReport(null);
    if (!browser.showDirectoryPicker) {
      setError("Open this page in desktop Chrome or Edge to check a folder.");
      return;
    }
    setBusy(true);
    try {
      const root = await browser.showDirectoryPicker({ mode: "read" });
      setReport(await checkServerFiles(profile, path => fileAt(root, path)));
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) {
        setError("Could not read this folder. Check read access and choose the game folder again.");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="mt-2">
      <summary className="cursor-pointer text-xs font-medium text-primary">Check local game files</summary>
      <div className="mt-2 space-y-2 rounded-lg bg-secondary/60 p-3 text-xs leading-relaxed">
        <p>Select the {profile.folder}. PlayBound checks file names, sizes and headers on this device. Nothing is uploaded.</p>
        {profile.windowsServer && (
          <label className="mr-3 inline-flex items-center gap-2">
            Server build
            <select disabled={busy} value={os} className="rounded border bg-background p-1.5"
              onChange={e => {
                setOs(e.target.value === "linux" ? "linux" : "windows");
                setReport(null);
                setError("");
              }}>
              <option value="linux">Linux</option>
              <option value="windows">Windows</option>
            </select>
          </label>
        )}
        <button type="button" disabled={busy} onClick={selectFolder}
          className="rounded-md border border-border bg-background px-3 py-2 font-semibold hover:bg-card disabled:opacity-60">
          {busy ? "Checking…" : "Choose folder"}
        </button>
        <div role="status" className="space-y-1 break-words">
          {error && <p>{error}</p>}
          {report && <>
            {report.missing.length > 0 && <p><strong>Missing</strong> · {report.missing.join(", ")}</p>}
            {report.invalid.length > 0 && <p><strong>Empty or unexpected format</strong> · {report.invalid.join(", ")}</p>}
            {!report.missing.length && !report.invalid.length &&
              <p><strong>File checks passed.</strong> {profile.next}</p>}
            <p className="text-muted-foreground">Hosting status stays unchanged until verification is complete.</p>
          </>}
        </div>
      </div>
    </details>
  );
}
