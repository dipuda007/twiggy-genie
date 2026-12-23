import type { signInGuides } from "@/lib/client/mcp-config";
import { CopyBlock } from "./copy-block";

export function GuideList({ guides }: { guides: ReturnType<typeof signInGuides> }) {
  return guides.map(({ client, steps, code }) => (
    <div key={client}>
      <h3 className="text-lg font-semibold">{client}</h3>
      <ol className="mt-1 mb-3 list-decimal space-y-1 pl-5">
        {steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <CopyBlock label={`${client} setup`} text={code} />
    </div>
  ));
}
