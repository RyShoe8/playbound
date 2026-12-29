"use client";

import { useEffect, useState, type FormEvent } from "react";
import { previewImport, commandSchema, topics, kinds, subjectPath, type Command, type Evidence, type RecordState } from "@/lib/publicFacts/evidence";

type Row = RecordState & { issue?: string; changes?: { version: string; observed: string }[]; _id: string; history: { revision: number; action: string; reason: string; at: string }[] };
const api = "/api/admin/catalog-evidence";
const field = "mt-1 block w-full rounded-lg border border-border bg-background p-2 text-sm";
const button = "min-h-10 rounded-lg border border-border px-3 text-sm font-medium hover:border-primary disabled:opacity-40";

function Preview({ data }: { data: Evidence }) {
  return <div className="space-y-2 text-sm [overflow-wrap:anywhere]">
    <p>{data.answer}</p>
    {data.details.map((line, i) => <p key={i}>{line}</p>)}
    <p className="text-muted-foreground">{data.limitations}</p>
    <p>{kinds[data.kind]} · {data.version || "No build specified"} · {data.observed} to {data.expires}</p>
    {data.playSession && <strong>Gameplay session · {data.distribution}</strong>}
    <p>{data.sourceLabel} · {data.source}</p>
    {data.audience && <p>Intended for {data.audience}</p>}
    {data.archive && <p>File · {data.archive.name} · SHA-256 {data.archive.sha256}</p>}
    {data.releases?.map(r => <p key={r.version}>{r.date} · {r.version} · {r.source}</p>)}
    {data.restore && <p>Excluded · {data.restore.excluded}<br/>Recovery · {data.restore.result}</p>}
    {data.baseVersion && <p>Base build · {data.baseVersion}</p>}
    {data.requires?.length ? <p>Load first · {data.requires.join(" → ")}</p> : null}
    {data.conflicts?.length ? <p>Conflicts · {data.conflicts.join(", ")}</p> : null}
    {data.removal && <p>Removal · {data.removal}</p>}
    {data.recommendedEdition && <p>Recommendation · {data.recommendedEdition}</p>}
  </div>;
}

export function EvidenceDesk({ writable, user }: { writable: boolean; user: string }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [query, setQuery] = useState({ game: "", queue: "all", page: 0 });
  const [more, setMore] = useState(false);
  const [editing, setEditing] = useState<Row | null>(null);
  const [preview, setPreview] = useState<Extract<Command, { action: "submit" }> | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const data = editing?.draft ?? editing?.live;
  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ ...query, page: String(query.page) });
    fetch(api + "?" + params, { signal: controller.signal, cache: "no-store" })
      .then(async res => {
        if (!res.ok) throw new Error();
        const body = await res.json();
        if (!controller.signal.aborted) { setRows(body.rows); setMore(body.more); }
      })
      .catch(() => { if (!controller.signal.aborted) setMessage("Review queue unavailable. Check the database and admin session."); });
    return () => controller.abort();
  }, [query, refresh]);

  async function save(cmd: Command) {
    setBusy(true);
    try {
      const response = await fetch(api, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cmd) });
      const body = await response.json();
      if (!response.ok) { setMessage(body.error); return; }
      setMessage("Saved revision " + body.revision);
      setEditing(null); setPreview(null);
      setRefresh(n => n + 1);
    } catch { setMessage("Save status unknown. Refresh the queue before retrying."); }
    finally { setBusy(false); }
  }

  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const read = (name: string) => String(values.get(name) ?? "").trim();
    const result = commandSchema.safeParse({
      action: "submit", revision: editing?.revision ?? 0,
      scope: editing?.scope ?? {
        game: read("game"), entity: read("entity"), target: read("target") || read("game"),
        topic: read("topic"), platform: read("platform"),
      },
      input: {
        answer: read("answer"), limitations: read("limitations"), kind: read("kind"), source: read("source"),
        playSession: values.has("playSession") ? true : undefined,
        distribution: values.has("playSession") ? read("distribution") : undefined,
        sourceLabel: read("sourceLabel"), version: read("version"), observed: read("observed"), expires: read("expires"),
        guide: values.has("guide"), recommendedEdition: read("recommendedEdition") || undefined,
        audience: read("audience") || undefined, baseVersion: read("baseVersion") || undefined,
        removal: read("removal") || undefined,
        requires: read("requires") ? read("requires").split(/[,\s]+/) : undefined,
        conflicts: read("conflicts") ? read("conflicts").split(/[,\s]+/) : undefined,
        archive: read("file") || read("sha256") ? { name: read("file"), sha256: read("sha256") } : undefined,
        restore: read("excluded") || read("result") ? { excluded: read("excluded"), result: read("result") } : undefined,
        releases: read("releases") ? read("releases").split("\n").map(line => {
          const [version,date,source] = line.split("|").map(s => s.trim());
          return { version, date, source };
        }) : undefined,
        details: read("details").split("\n").map(s => s.trim()).filter(Boolean),
      },
    });
    if (!result.success) { setMessage(result.error.issues[0].message); return; }
    if (result.data.action === "submit") { setPreview(result.data); setMessage(""); }
  }

  return <div className="space-y-4">
    <div role="status" className="sticky top-14 z-10 rounded-lg bg-background text-sm font-medium text-primary">{message}</div>
    <div className="grid items-start gap-6 lg:grid-cols-2">
      {writable && <form key={editing?._id ?? refresh} id="editor" onSubmit={review} onChange={() => setPreview(null)}
        className="scroll-mt-24 space-y-3 rounded-2xl border border-border bg-card p-5">
        <h2 className="text-lg font-bold">{editing ? "Revise answer" : "New answer"}</h2>
        {!editing && <label className="block text-sm">Preview a new draft from JSON
          <input type="file" accept=".json" className={field} onChange={async event => {
            const file = event.currentTarget.files?.[0];
            if (!file) return;
            try {
              if (file.size > 100000) throw new Error();
              setPreview(previewImport(JSON.parse(await file.text()), new Date()));
              setMessage("Preview only. Submit below to create a draft.");
            } catch { setPreview(null); setMessage("Invalid draft. Check the scope, fields, evidence dates and file size."); }
          }}/>
        </label>}
        <fieldset disabled={!!editing} className="grid grid-cols-2 gap-3">
          <label>Game slug<input required name="game" className={field} defaultValue={editing?.scope.game}/></label>
          <label>Page<select name="entity" className={field} defaultValue={editing?.scope.entity}>{["game","edition","mod"].map(t => <option key={t}>{t}</option>)}</select></label>
          <label>Edition or mod slug<input name="target" className={field} defaultValue={editing?.scope.target}/></label>
          <label>Platform<select name="platform" className={field} defaultValue={editing?.scope.platform}>{["All","Windows","macOS","Linux","Android","iOS"].map(t => <option key={t}>{t}</option>)}</select></label>
          <label className="col-span-2">Topic<select name="topic" className={field} defaultValue={editing?.scope.topic}>{Object.entries(topics).map(([id, label]) => <option value={id} key={id}>{label}</option>)}</select></label>
        </fieldset>
        <label className="block">Answer<textarea name="answer" required className={field} defaultValue={data?.answer}/></label>
        <label className="block">Steps or supporting paragraphs, one per line<textarea name="details" rows={5} className={field} defaultValue={data?.details.join("\n")}/></label>
        <label className="block">Limitations or trade-offs<textarea required name="limitations" className={field} defaultValue={data?.limitations}/></label>
        <div className="grid grid-cols-2 gap-3">
          <label>Evidence<select name="kind" className={field} defaultValue={data?.kind ?? "documented"}>{Object.entries(kinds).map(([id, label]) => <option value={id} key={id}>{label}</option>)}</select></label>
          <label className="text-sm"><input name="playSession" type="checkbox" defaultChecked={data?.playSession === true} /> I played this build on the selected platform. Describe what you played in Details. A file check or menu launch alone does not qualify.</label>
          <label>Game source for playtest<input className={field} name="distribution" placeholder="GOG, Steam, publisher download…" maxLength={90} defaultValue={data?.distribution}/></label>
          {(["version","sourceLabel","source","observed","expires","recommendedEdition"] as const).map((key,i) =>
            <label key={key}>{["Build","Source name","Public HTTPS URL","Checked","Expires","Recommended edition slug"][i]}
              <input className={field} type={key === "source" ? "url" : key === "observed" || key === "expires" ? "date" : "text"}
                name={key} defaultValue={data?.[key]} required={key !== "version" && key !== "recommendedEdition"}/>
            </label>)}
        </div>
        <details className="space-y-2 text-sm" open={!!editing}>
          <summary className="cursor-pointer font-semibold">Recommendation, mod, recovery and release details</summary>
          {(["audience","baseVersion","requires","conflicts","removal"] as const).map((key,i) =>
            <label className="block" key={key}>{["Recommended audience","Required base or edition build","Required mod slugs in load order, comma separated","Conflicting mod slugs, comma separated","Safe removal instructions"][i]}
              <input name={key} className={field} defaultValue={String(data?.[key] ?? "")}/></label>)}
          <label className="block">Excluded from recovery<input name="excluded" className={field} defaultValue={data?.restore?.excluded}/></label>
          <label className="block">Tested restore result<input name="result" className={field} defaultValue={data?.restore?.result}/></label>
          <label className="block">Public archive filename<input name="file" className={field} defaultValue={data?.archive?.name}/></label>
          <label className="block">Reviewed SHA-256<input name="sha256" className={field} defaultValue={data?.archive?.sha256}/></label>
          <label className="block">Releases, one per line · version | YYYY-MM-DD | public HTTPS source
            <textarea name="releases" className={field} defaultValue={data?.releases?.map(r => [r.version,r.date,r.source].join(" | ")).join("\n")}/></label>
        </details>
        <label className="block text-sm"><input type="checkbox" name="guide" defaultChecked={data?.guide}/> Publish a separate game guide after approval</label>
        <button className={button}>Preview changes</button>
        {editing && <button type="button" className={button} onClick={() => { setEditing(null); setPreview(null); }}>Cancel edit</button>}
        {preview && <div className="space-y-3 border-t border-border pt-3">
          <p className="text-sm font-bold">{topics[preview.scope.topic]} · {preview.scope.platform} · {subjectPath(preview.scope)}{preview.input.guide && "/" + preview.scope.topic}</p>
          <Preview data={preview.input} />
          <button className={button} type="button" disabled={busy} onClick={() => save(preview)}>Submit for review</button>
        </div>}
      </form>}
      <section className="space-y-3">
        <h2 className="text-lg font-bold">Review queue</h2>
        <div className="flex flex-wrap gap-2">
          <input aria-label="Filter by game slug" placeholder="Exact game slug" className={field + " max-w-48"} value={query.game}
            onChange={e => setQuery({ ...query, game: e.target.value, page: 0 })}/>
          <select aria-label="Queue" className={field + " max-w-36"} value={query.queue} onChange={e => setQuery({ ...query, queue: e.target.value, page: 0 })}>
            <option value="all">All entries</option><option value="pending">Awaiting review</option><option value="attention">Check changed and broken sources</option><option value="expired">Expired</option>
          </select>
          <button className={button} onClick={() => setRefresh(n => n + 1)}>Refresh</button>
        </div>
        {query.queue === "attention" && <p className="text-sm">Checking 20 published answers per page. {rows.length} need attention on this page.</p>}
        {rows.map(r => <article key={r._id} className="space-y-3 rounded-xl border border-border p-4">
          <h3 className="font-semibold">{topics[r.scope.topic]} · {r.scope.platform}</h3>
          <p className="break-all text-xs">{subjectPath(r.scope)} · Revision {r.revision}</p>
          <div className="flex gap-3 text-sm text-primary">
            <a className="underline" href={subjectPath(r.scope)} target="_blank" rel="noopener noreferrer">Inspect page</a>
            {r.live?.guide && <a className="underline" href={subjectPath(r.scope) + "/" + r.scope.topic} target="_blank" rel="noopener noreferrer">Inspect guide</a>}
          </div>
          {r.issue && <p className="text-amber-500">{r.issue}</p>}
          {!!r.changes?.length && <details><summary>Observed source versions</summary>
            <p className="text-sm">First observed after a change. Confirm the release date and file independently before publication.</p>
            {r.changes.map(r => <p key={r.observed}>{r.observed.slice(0,10)} · {r.version}</p>)}
          </details>}
          {r.live && <details><summary>Approved version</summary><Preview data={r.live} /></details>}
          {r.draft && <><h4 className="text-sm font-bold">Pending {r.draft.guide && "guide"}</h4><Preview data={r.draft}/></>}
          <details><summary>Recent revisions</summary>{r.history.map(h => <p key={h.revision} className="text-sm">{h.at.slice(0,10)} · {h.action} · {h.reason}</p>)}</details>
          {writable && <div className="flex flex-wrap gap-2">
            <a className={button + " py-2"} href="#editor" onClick={() => { setEditing(r); setPreview(null); }}>Edit</a>
            {(["approve","reject","retract"] as const).map(action => (action === "retract" ? r.live : r.draft) &&
              <button key={action} disabled={busy || (action === "approve" && r.draft?.author === user)} className={button}
                onClick={() => {
                  const reason = window.prompt("Record the review decision for " + action);
                  if (reason?.trim()) save({ action, scope: r.scope, revision: r.revision, reason });
                }}>{action}</button>)}
          </div>}
        </article>)}
        <div className="flex gap-2">{[-1,1].map(delta => <button className={button} key={delta}
          disabled={delta === 1 ? !more : !query.page} onClick={() => setQuery({ ...query, page: query.page + delta })}>{delta === 1 ? "Next" : "Previous"}</button>)}</div>
      </section>
    </div>
  </div>;
}
