export const GUIDE_LIMIT = 60000;
export const GUIDE_ACCEPT = ".md,.markdown,.txt,.docx,.pdf";

// Keep file processing local. Only the text the author publishes is sent.
export async function importGuide(file: File) {
  if (file.size > 8 * 1024 * 1024) throw Error("Choose a file under 8 MB.");
  const type = file.name.split(".").pop()?.toLowerCase();
  let text = "";
  if (type === "docx") {
    const { unzipSync } = await import("fflate");
    const path = "word/document.xml";
    const archive = unzipSync(new Uint8Array(await file.arrayBuffer()), {
      filter: entry => entry.name === path && entry.originalSize <= 4 * 1024 * 1024,
    });
    if (!archive[path]) throw Error("Couldn’t read this Word document. Try saving it as plain text.");
    const xml = new DOMParser().parseFromString(new TextDecoder().decode(archive[path]), "application/xml");
    if (xml.querySelector("parsererror")) throw Error("This Word document is damaged.");
    const ns = xml.documentElement.namespaceURI;
    text = Array.from(xml.getElementsByTagNameNS(ns, "p"), p => {
      const style = p.getElementsByTagNameNS(ns, "pStyle")[0]?.getAttributeNS(ns, "val") || "";
      const prefix = /^(title|heading1)$/i.test(style) ? "# " : /^heading2$/i.test(style) ? "## "
        : /^heading/i.test(style) ? "### " : p.getElementsByTagNameNS(ns, "numPr").length ? "- " : "";
      return prefix + Array.from(p.getElementsByTagNameNS(ns, "t"), el => el.textContent).join("");
    }).join("\n\n");
  } else if (type === "pdf") {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(await file.arrayBuffer()));
    try {
      if (pdf.numPages > 100) throw Error("Choose a PDF of up to 100 pages.");
      text = (await extractText(pdf, { mergePages: false })).text.join("\n\n");
    } finally {
      await pdf.loadingTask.destroy();
    }
  } else if (type && ["txt","md","markdown"].includes(type)) {
    text = await file.text();
  } else throw Error("Choose a Word (.docx), PDF, Markdown or plain text file.");
  text = text.replace(/\r\n?/g, "\n").trim();
  if (!text || text.includes("\0")) throw Error("No readable text found. Scans need text recognition first.");
  const heading = text.match(/^#\s+([^\n]{3,150})\n+/);
  const title = heading?.[1] || file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g," ").slice(0,150);
  if (heading && text.slice(heading[0].length).trim()) text = text.slice(heading[0].length);
  if (text.length > GUIDE_LIMIT) throw Error("This guide exceeds 60,000 characters. Split it into shorter guides.");
  return { title, text, format: type };
}
