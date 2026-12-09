import type { Metadata } from "next";
import { GameEditorPage } from "../GameEditorPage";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return { title: `Admin · Edit ${slug}` } satisfies Metadata;
}

export default async function AdminEditGamePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <GameEditorPage slug={slug} focus="details" />;
}
