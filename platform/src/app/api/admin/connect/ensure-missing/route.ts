import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { requireAdminSession } from "@/lib/requireAdmin";
import { ensureMissingHostGames } from "@/lib/gameHost/client";

export async function POST() {
  const { error } = await requireAdminSession();
  if (error) return error;

  const result = await ensureMissingHostGames();
  revalidateTag("hosting-inventory", {expire: 0});
  revalidateTag("hosting-tier", {expire: 0});
  return NextResponse.json(result, { status: result.ok ? 200 : 502 });
}
