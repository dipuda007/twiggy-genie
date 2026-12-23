import { allowCors, oauthJson } from "@/server/oauth/http";
import { originOf, resourceMetadata } from "@/server/oauth/metadata";

export const GET = (req: Request) => oauthJson(resourceMetadata(originOf(req.headers, req.url)));
export const OPTIONS = allowCors;
