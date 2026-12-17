import { cache } from "react";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";

// React cache is scoped to this render. Never share a viewer across requests.
export const gamePageSession = cache(() => getServerSession(authOptions));
