import { NextResponse } from "next/server";
import { requireAdminViewSession } from "@/lib/requireAdmin";
import { getConnectSettings } from "@/lib/connect/connectSettings";
import { ensureCouchStore } from "@/lib/couch/ensureStore";
import { COUCH_ADMIN_LIVE_MS, purgeStaleCouchSessions } from "@/lib/couch/sessionManager";
import RemotePlaySession from "@/lib/models/RemotePlaySession";
import CouchSessionModel from "@/lib/models/CouchSession";

/**
 * GET /api/admin/connect/streaming — live Couch sessions + latest metrics.
 */
export async function GET() {
  const { error } = await requireAdminViewSession();
  if (error) return error;

  try {
    const settings = await getConnectSettings();
    if (!settings.streamingMetricsEnabled) {
      return NextResponse.json({
        settings,
        sessions: [],
        message: "Streaming metrics collection is off.",
      });
    }

    await ensureCouchStore();
    await purgeStaleCouchSessions();
    const now = Date.now();
    const heartbeatCutoff = now - COUCH_ADMIN_LIVE_MS;
    const rows = await CouchSessionModel.find({
      status: "open",
      lastHeartbeat: { $gte: heartbeatCutoff },
    })
      .sort({ lastHeartbeat: -1 })
      .limit(20)
      .lean();

    const sessions = rows.map((s) => ({
      sessionId: s.sessionId,
      joinCode: s.joinCode,
      hostLabel: s.hostLabel,
      maxPlayers: s.maxPlayers,
      reserveHostSlot: Boolean(s.reserveHostSlot),
      createdAt: s.createdAt,
      lastHeartbeat: s.lastHeartbeat,
      ageSec: Math.max(0, Math.round((now - Number(s.createdAt || 0)) / 1000)),
      heartbeatAgeSec: Math.max(0, Math.round((now - Number(s.lastHeartbeat || 0)) / 1000)),
      controllers: (s.controllers || [])
        .filter((c: { status?: string }) => c.status !== "kicked")
        .map((c: { controllerId?: string; label?: string; status?: string; playerSlot?: number | null }) => ({
          controllerId: c.controllerId,
          label: c.label,
          status: c.status,
          playerSlot: c.playerSlot ?? null,
        })),
      runtimeMetrics: s.runtimeMetrics || null,
    }));

    const streams = await RemotePlaySession.find({
      provider: "nightjar",
      reserved: true,
      expiresAt: { $gt: new Date(now) },
    })
      .select(
        "gameSlug editionSlug phase startedAt claimedAt connectedAt launchedAt firstFrameAt lastHeartbeat video reconnects",
      )
      .sort({ lastHeartbeat: -1 })
      .limit(20)
      .lean();
    return NextResponse.json({
      settings,
      sessions,
      streams: streams.map((row) => ({
        id: String(row._id),
        game: row.gameSlug,
        edition: row.editionSlug,
        phase: row.phase,
        claimMs: row.claimedAt ? Math.max(0, +row.claimedAt - Number(row.startedAt)) : null,
        connectMs: row.connectedAt ? Math.max(0, +row.connectedAt - Number(row.startedAt)) : null,
        launchMs: row.launchedAt ? Math.max(0, +row.launchedAt - Number(row.startedAt)) : null,
        reconnects: row.reconnects || 0,
        firstPictureMs: row.firstFrameAt ? Math.max(0, +row.firstFrameAt - Number(row.startedAt)) : null,
        video: row.video ?? null,
      })),
    });
  } catch (err) {
    console.error("GET /api/admin/connect/streaming failed:", err);
    return NextResponse.json({ error: "Failed to load streaming sessions" }, { status: 500 });
  }
}
