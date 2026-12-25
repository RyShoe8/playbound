import { NextResponse } from "next/server";
import { z } from "zod";
import dbConnect from "@/lib/db";
import { sendSignInCode } from "@/lib/account/emailCode";
import { checkRateLimit } from "@/lib/discussion/rateLimit";
import { clientIpFrom, recaptchaErrorMessage, verifyRecaptcha } from "@/lib/recaptcha";

const bodySchema = z.object({
  email: z.string().trim().toLowerCase().max(254).email("Enter a valid email address"),
  recaptchaToken: z.string().max(4096).optional(),
}).strict();

const failure = (error: string, status: number, headers?: HeadersInit) => NextResponse.json({ error }, { status, headers });

/** Email a one-time sign-in code. The answer is the same whether or not the account exists. */
export async function POST(req: Request) {
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return failure(parsed.error.issues[0].message, 400);
  const { email, recaptchaToken } = parsed.data;
  try {
    const ip = clientIpFrom(req) || "unknown";
    await dbConnect();
    const windowMs = 60 * 60 * 1000;
    for (const [key, max] of [["sign-in-code:ip:" + ip, 20], ["sign-in-code:email:" + email, 5]] as const) {
      const limit = await checkRateLimit(key, { max, windowMs });
      if (!limit.ok) return failure("Too many codes requested. Try again later.", 429, { "Retry-After": String(limit.retryAfterSec) });
    }
    const captcha = await verifyRecaptcha(recaptchaToken, "login", { remoteIp: ip === "unknown" ? null : ip });
    if (!captcha.ok) return failure(recaptchaErrorMessage(captcha.reason), 400);
    await sendSignInCode(email).catch((err) => console.error("Failed to send sign-in code:", err));
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Sign-in code error:", error);
    return failure("Something went wrong. Please try again.", 500);
  }
}
