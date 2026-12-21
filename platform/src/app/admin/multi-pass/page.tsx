import { requireAdminSession } from "@/lib/requireAdmin";
import { notFound } from "next/navigation";
import { PassAdmin } from "./PassAdmin";
export default async function Page() {
  if ((await requireAdminSession()).error) notFound();
  return <PassAdmin />;
}
