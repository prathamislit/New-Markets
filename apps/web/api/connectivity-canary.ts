import {runConnectivityCanary, type CanaryResult} from "../../../scripts/connectivity-canary.ts";

type CanaryRunner = typeof runConnectivityCanary;

/** This route is for the SSO-protected preview project only. */
export async function handleCanaryRequest(
  request: Request,
  environment: Record<string, string | undefined>,
  run: CanaryRunner = runConnectivityCanary,
): Promise<Response> {
  const headers = {"Cache-Control": "no-store", "Content-Type": "application/json; charset=utf-8"};
  if (environment.VERCEL_ENV !== "preview" || environment.CANARY_ENABLED !== "1") {
    return Response.json({status: "disabled"}, {status: 404, headers});
  }
  if (request.method !== "GET" || new URL(request.url).pathname !== "/api/connectivity-canary") {
    return Response.json({status: "not_found"}, {status: 404, headers});
  }
  let result: CanaryResult;
  try {
    result = await run({runtime: "vercel-preview", revision: environment.VERCEL_GIT_COMMIT_SHA ?? "unknown", timeoutMs: 2500});
  } catch {
    return Response.json({status: "canary_error"}, {status: 503, headers});
  }
  return Response.json(result, {status: result.endpoints.every(endpoint => endpoint.discovery.status === "available") ? 200 : 503, headers});
}

export default {
  fetch(request: Request): Promise<Response> {
    return handleCanaryRequest(request, process.env);
  },
};
