import {MultiPassBadge} from "@/components/MultiPassBadge";
import type { ConfigSyncMember } from "@/lib/playTogether/types";

export function PartyVersionWarnings({ members, currentUserId, gameSlug, editionSlug }: {
  members: ConfigSyncMember[];
  currentUserId?: string | null;
  gameSlug: string;
  editionSlug?: string | null;
}) {
  const mismatched = members.filter(m => !m.isHost && m.versionGaps?.length);
  if (!mismatched.length) return null;
  return (
    <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs">
      <p className="font-bold">Different versions</p>
      <p>Some games cannot connect across versions. Compare with the host before joining.</p>
      <ul className="mt-2 space-y-2">
        {mismatched.map(member => (
          <li key={member.userId}>
            <span className="font-semibold">{member.userId === currentUserId ? "You" : <>{member.username}<MultiPassBadge name={member.username}/></>}</span>
            <ul>
              {member.versionGaps?.map((gap, index) => (
                <li key={`${gap.kind}:${gap.slug}:${index}`}>
                  {gap.kind === "mod" ? gap.slug : "Game"}: {gap.theirs} (host {gap.host}).{" "}
                  {member.userId === currentUserId && (
                    gap.behind === true ? (
                      <a className="font-semibold underline" href={gap.kind === "mod"
                        ? `playbound://install-mod/${encodeURIComponent(gap.slug || "")}`
                        : editionSlug ? `/games/${encodeURIComponent(gameSlug)}/editions/${encodeURIComponent(editionSlug)}` : `/games/${encodeURIComponent(gameSlug)}`}>
                        {gap.kind === "mod" ? "Update mod in launcher" : "Open game page"}
                      </a>
                    ) : gap.behind === false ? "The host may need to update." : "Compare builds with the host."
                  )}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </div>
  );
}
