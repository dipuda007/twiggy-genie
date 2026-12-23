import { allowCors, oauthJson } from "@/server/oauth/http";
import { originOf, serverMetadata } from "@/server/oauth/metadata";

export const GET = (req: Request) => oauthJson(serverMetadata(originOf(req.headers, req.url)));
export const OPTIONS = allowCors;
