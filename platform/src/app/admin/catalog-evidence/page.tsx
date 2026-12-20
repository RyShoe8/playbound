import { SearchReport } from "./SearchReport";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { canWriteAdmin } from "@/lib/adminAccess";
import { requireAdminViewSession } from "@/lib/requireAdmin";
import { EvidenceDesk } from "./EvidenceDesk";
import { DiscoveryReport } from "./DiscoveryReport";

export default async function EvidencePage() {
  await connection();
  const { session, error } = await requireAdminViewSession();
  if (error || !session?.user?.id) redirect("/");
  return <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
    <h1 className="text-3xl font-bold">Catalog evidence</h1>
    <p className="max-w-3xl text-muted-foreground">Review public answers before publication. A second administrator checks each revision. Expired answers disappear from public pages automatically.</p>
    <EvidenceDesk writable={canWriteAdmin(session.user.role)} user={session.user.id} />
    <SearchReport />
    <DiscoveryReport />
  </main>;
}
