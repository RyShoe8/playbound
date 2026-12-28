import { readArtwork } from "@/lib/artwork/storage";

export async function GET(_request: Request, { params }: { params: Promise<{ filename: string }> }) {
  return readArtwork((await params).filename);
}
