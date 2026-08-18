import "server-only";

import type { ZodType } from "zod";
import { createClient } from "@supabase/supabase-js";

import { ApiError, bad, errorResponse, unauthorized } from "./http";

export type AuthedUser = { id: string; email: string };

export type Ctx<TBody, TParams> = {
  user: AuthedUser;
  body: TBody;
  params: TParams;
  req: Request;
};

/**
 * Har write route ka single entry point.
 *
 *   JWT verify → zod validate → handler
 *
 * The token is verified with the anon-key client (not service-role) —
 * getUser(token) makes Supabase check the signature, so a hand-rolled JWT
 * can't get past this point.
 */
export function withAuth<TBody, TParams = Record<string, string>>(
  schema: ZodType<TBody> | null,
  handler: (ctx: Ctx<TBody, TParams>) => Promise<Response>,
) {
  return async (
    req: Request,
    routeCtx?: { params?: Promise<TParams> },
  ): Promise<Response> => {
    try {
      const authHeader = req.headers.get("authorization") ?? "";
      const token = authHeader.startsWith("Bearer ")
        ? authHeader.slice(7).trim()
        : "";
      if (!token) throw unauthorized();

      const anon = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        { auth: { persistSession: false, autoRefreshToken: false } },
      );
      const { data, error } = await anon.auth.getUser(token);
      if (error || !data.user) throw unauthorized("Your session expired");

      let body = undefined as TBody;
      if (schema) {
        let raw: unknown;
        try {
          raw = await req.json();
        } catch {
          throw bad("invalid_json", "Invalid request body");
        }
        const parsed = schema.safeParse(raw);
        if (!parsed.success) {
          throw bad("invalid_body", parsed.error.issues[0]?.message ?? "Galat input");
        }
        body = parsed.data;
      }

      const params = ((await routeCtx?.params) ?? {}) as TParams;

      return await handler({
        user: { id: data.user.id, email: data.user.email ?? "" },
        body,
        params,
        req,
      });
    } catch (e) {
      if (e instanceof ApiError) return errorResponse(e);
      return errorResponse(e);
    }
  };
}
