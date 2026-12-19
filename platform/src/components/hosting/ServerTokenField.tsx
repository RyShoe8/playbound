"use client";

export function serverTokenName(slug: string) {
  if (slug === "satisfactory") return "Factory administrator password";
  if (["valheim","7-days-to-die", "project-zomboid", "satisfactory", "palworld", "ark-survival-evolved", "ark-survival-ascended", "enshrouded"].includes(slug)) return "World password";
  if (slug === "aneurism-iv") return "SteamID64 and game server login token";
  if (slug === "unfortunate-spacemen" || slug === "unturned") return "Steam game server login token";
  if (slug === "dont-starve-together") return "Klei cluster token";
  return null;
}

export function ServerTokenField({slug,value,onChange}: {
  slug:string; value:string; onChange:(value:string)=>void;
}) {
  const spacemen = slug === "unfortunate-spacemen";
  const steam = spacemen || slug === "unturned";
  const label = serverTokenName(slug);
  if (!label) return null;
  if (slug === "aneurism-iv") return (
    <label className="block rounded-xl border border-primary/30 bg-primary/5 p-4 text-sm font-medium">
      {label}
      <input type="password" autoComplete="new-password" spellCheck={false} value={value} required
        pattern="76561[0-9]{12}:[a-fA-F0-9]{32}" maxLength={50} onChange={e => onChange(e.target.value)}
        className="mt-2 w-full rounded-lg border border-border bg-background px-3 py-2" placeholder="SteamID64:GSLT" />
      <span className="mt-2 block text-xs text-muted-foreground">Enter your 17-digit SteamID64, a colon and a unique Steam game server login token for app 2773280. Never enter your Steam password.</span>
    </label>
  );
  if (!steam && slug !== "dont-starve-together") return <label className="block rounded-xl border border-primary/30 bg-primary/5 p-4 text-sm font-medium">
    {label}
    <input type="password" autoComplete="new-password" spellCheck={false} value={value} required
      pattern="[A-Za-z0-9_\-]{8,32}" minLength={8} maxLength={32} onChange={e => onChange(e.target.value)}
      className="mt-2 w-full rounded-lg border border-border bg-background px-3 py-2"
      placeholder={slug === "satisfactory" ? "Keep this admin password private" : "Set a password for joining this world"} />
    <span className="mt-2 block text-xs font-normal leading-relaxed text-muted-foreground">
      Use 8–32 letters, numbers, underscores or hyphens. {slug === "satisfactory" ? "Keep this administrator password private." : "Share it only with players you invite."}
      PlayBound encrypts this password. Keep a copy for yourself.
    </span>
  </label>;
  return <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 text-sm">
    <label className="block font-medium">{label}
      <input type="password" autoComplete="off" spellCheck={false} value={value} required
        maxLength={spacemen ? 32 : steam ? 64 : 4096} pattern={spacemen ? "[a-fA-F0-9]{32}" : undefined} onChange={e => onChange(e.target.value)}
        className="mt-2 w-full rounded-lg border border-border bg-background px-3 py-2"
        placeholder="Paste the token for this server" />
    </label>
    <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
      {spacemen ? "Use Steam app ID 408900 for Unfortunate Spacemen. Each server needs its own token. Never enter your Steam password." : steam ? "Use Unturned’s app ID 304930. Create a separate token for each server." :
        "Add a server in your Klei account and paste the contents of cluster_token.txt."}
      {" "}PlayBound encrypts the token before saving it. Never enter your account password.
    </p>
    <a className="mt-2 inline-flex font-semibold text-primary underline-offset-4 hover:underline"
      target="_blank" rel="noopener noreferrer" href={steam ? "https://steamcommunity.com/dev/managegameservers" : "https://accounts.klei.com/account/game/servers?game=DontStarveTogether"}>
      {steam ? "Get a token from Steam ↗" : "Get a token from Klei ↗"}
    </a>
  </div>;
}
