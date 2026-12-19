"use client";

export function serverTokenName(slug: string) {
  if (slug === "unturned") return "Steam game server login token";
  if (slug === "dont-starve-together") return "Klei cluster token";
  return null;
}

export function ServerTokenField({slug,value,onChange}: {
  slug:string; value:string; onChange:(value:string)=>void;
}) {
  const steam = slug === "unturned";
  const label = serverTokenName(slug);
  if (!label) return null;
  return <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 text-sm">
    <label className="block font-medium">{label}
      <input type="password" autoComplete="off" spellCheck={false} value={value} required
        maxLength={steam ? 64 : 4096} onChange={e => onChange(e.target.value)}
        className="mt-2 w-full rounded-lg border border-border bg-background px-3 py-2"
        placeholder="Paste the token for this server" />
    </label>
    <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
      {steam ? "Use Unturned’s app ID 304930. Create a separate token for each server." :
        "Add a server in your Klei account and paste the contents of cluster_token.txt."}
      {" "}PlayBound encrypts the token before saving it. Never enter your account password.
    </p>
    <a className="mt-2 inline-flex font-semibold text-primary underline-offset-4 hover:underline"
      target="_blank" rel="noopener noreferrer" href={steam ? "https://steamcommunity.com/dev/managegameservers" : "https://accounts.klei.com/account/game/servers?game=DontStarveTogether"}>
      {steam ? "Get a token from Steam ↗" : "Get a token from Klei ↗"}
    </a>
  </div>;
}
