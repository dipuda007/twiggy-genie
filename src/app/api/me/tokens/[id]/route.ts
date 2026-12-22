import { revokeMcpToken } from "@/server/auth/tokens";
import { DomainError } from "@/server/errors";
import { respondAs } from "@/server/route";

export function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return respondAs(req, async (db, user) => {
    const { id } = await ctx.params;
    if (!(await revokeMcpToken(db, user.id, id))) throw new DomainError("NOT_FOUND", "There is no such token.");
    return { ok: true };
  });
}
