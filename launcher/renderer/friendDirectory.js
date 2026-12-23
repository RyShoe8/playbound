let module;
export function friendDirectory() {
  return module ??= import("./library-owned/friendDirectory.mjs")
    .catch(() => import("../../platform/public/library-owned/friendDirectory.mjs"))
    .then(directory => {
      const sheet = document.createElement("link");
      sheet.rel = "stylesheet";
      sheet.href = new URL("./library-owned/friendDirectory.css", import.meta.url).href;
      sheet.onerror = () => {
        sheet.onerror = null;
        sheet.href = new URL("../../platform/public/library-owned/friendDirectory.css", import.meta.url).href;
      };
      document.head.append(sheet);
      return directory;
    });
}
