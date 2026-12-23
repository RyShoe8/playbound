import { getServerSession } from "next-auth/next";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import dbConnect from "@/lib/db";
import { requestDeletion } from "@/lib/account/deletion";

const body = z.discriminatedUnion("action", [
  z.object({action:z.literal("send")}).strict(),
  z.object({action:z.literal("delete"),code:z.string().trim().regex(/^[a-f0-9]{12}$/i),confirmed:z.literal(true)}).strict(),
]);

export async function POST(req: Request) {
  if (req.headers.get("origin") !== new URL(req.url).origin ||
      req.headers.get("content-type")?.split(";")[0] !== "application/json") {
    return Response.json({error:"Use your PlayBound account settings to do this."},{status:403});
  }
  const session = await getServerSession(authOptions);
  const id = session?.user?.id;
  if (!id || !/^[a-f0-9]{24}$/.test(id)) return Response.json({error:"Please sign in again."},{status:401});
  const input = body.safeParse(await req.json().catch(()=>null));
  if (!input.success) return Response.json({error:"Enter the 12 characters from your email and confirm deletion."},{status:400});
  try {
    await dbConnect();
    const {status,...result} = await requestDeletion(id,input.data.action==="delete"?input.data.code.toUpperCase():undefined);
    return Response.json(result,{status,headers:{"Cache-Control":"no-store"}});
  } catch {
    return Response.json({error:"We couldn’t process your request. Please try again."},{status:500});
  }
}
