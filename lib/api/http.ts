export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export const bad = (code: string, msg: string) => new ApiError(400, code, msg);
export const unauthorized = (msg = "Please log in") =>
  new ApiError(401, "unauthorized", msg);
export const forbidden = (code: string, msg: string) =>
  new ApiError(403, code, msg);
export const notFound = (msg = "Nahi mila") =>
  new ApiError(404, "not_found", msg);
export const tooMany = (msg: string) =>
  new ApiError(429, "rate_limited", msg);

export function json(data: unknown, status = 200) {
  return Response.json(data as Record<string, unknown>, { status });
}

export function errorResponse(e: unknown) {
  if (e instanceof ApiError) {
    return Response.json({ error: e.code, message: e.message }, { status: e.status });
  }
  console.error("[api] unhandled", e);
  return Response.json(
    { error: "internal", message: "Something went wrong" },
    { status: 500 },
  );
}
