import { CORS_HEADERS, handleMcpPost } from "@/server/mcp/http";

export const maxDuration = 30;

export const POST = handleMcpPost;

// Stateless server: there is no stream to resume and no session to delete.
function notAllowed() {
  return new Response(null, { status: 405, headers: { ...CORS_HEADERS, Allow: "POST, OPTIONS" } });
}
export const GET = notAllowed;
export const DELETE = notAllowed;

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}
