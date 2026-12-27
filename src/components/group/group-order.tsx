"use client";

import { useState } from "react";
import { STATUS_LABELS, rulesText } from "@/lib/client/format";
import { useGroup } from "@/lib/client/use-group";
import type { GroupView } from "@/server/commerce/group";
import { Bill } from "../bill/bill";
import { BillTable } from "../bill/bill-table";
import { PageShell } from "../page-shell";
import { Button } from "../ui/button";
import { ErrorBox } from "../ui/error-box";
import { Section } from "../ui/section";
import { FriendForm } from "./friend-form";
import { FriendMenu } from "./friend-menu";

/** The page behind a group link: join, choose, and later follow the order. Works without an account. */
export function GroupOrder({ code }: { code: string }) {
  const { group, error, isSaving, saveDetails, setQuantity } = useGroup(code);
  const [isEditing, setEditing] = useState(false);

  if (!group) {
    return (
      <PageShell title="Group order">
        {error ? <ErrorBox>{error}</ErrorBox> : <p className="text-ink-soft">Loading the group order.</p>}
      </PageShell>
    );
  }
  const { host, restaurant, me } = group;
  if (group.status !== "open") return <Ended group={group} />;
  if (!me || isEditing) {
    return (
      <PageShell
        title={me ? "Your details" : `Order with ${host}`}
        intro={me ? undefined : `${host} is ordering from ${restaurant?.name} for everyone. Tell us what you eat, and we keep out what you cannot have.`}
      >
        <FriendForm me={me} onSave={saveDetails} onDone={() => setEditing(false)} />
      </PageShell>
    );
  }
  const chosen = new Map(me.items.map((item) => [item.dish_id, item.quantity]));
  return (
    <PageShell
      bare
      title={restaurant?.name ?? "Group order"}
      intro={`Hi ${me.name}. Add what you would like. ${host} sees it right away and places the order for everyone.`}
    >
      {error && <ErrorBox>{error}</ErrorBox>}
      {restaurant && !restaurant.is_open && <ErrorBox>{restaurant.name} is closed right now.</ErrorBox>}
      <p className="flex flex-wrap items-center gap-x-3">
        <span>Your rules: {rulesText(me)}</span>
        <Button look="plain" className="px-0!" onClick={() => setEditing(true)}>
          Change
        </Button>
      </p>
      {me.notes.map((note) => (
        <p key={note} className="font-semibold text-chilli">
          {note}
        </p>
      ))}
      <Bill copy="yellow" title="Your dishes">
        {me.items.length > 0 ? <BillTable items={me.items} total={me.total} /> : <p>Nothing yet. Pick something from the menu.</p>}
      </Bill>
      <FriendMenu menu={group.menu} chosen={chosen} locked={isSaving} onQuantity={setQuantity} />
      <Others others={group.others} />
    </PageShell>
  );
}

function Others({ others }: Pick<GroupView, "others">) {
  return (
    <Section title="What the others chose">
      <ul className="space-y-2">
        {others.map(({ name, items }) => (
          <li key={name}>
            <span className="font-semibold">{name}: </span>
            {items.length > 0 ? items.map((item) => `${item.quantity} x ${item.name}`).join(", ") : "still choosing"}
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Ended({ group: { host, restaurant, order, me } }: { group: GroupView }) {
  if (!order) return <PageShell title="This group order has ended" intro={`${host} stopped it before anything was ordered.`}>{null}</PageShell>;
  const cancelled = order.status === "CANCELLED";
  return (
    <PageShell
      bare
      title={cancelled ? "The order was cancelled" : `${host} placed the order`}
      intro={cancelled ? undefined : `${restaurant?.name} delivers everything to ${host}, in about ${order.eta_minutes} minutes from the time of the order.`}
    >
      <p role="status" className="text-lg">
        Status: <strong>{STATUS_LABELS[order.status]}</strong>
      </p>
      {me && me.items.length > 0 && (
        <Bill copy="white" title="Your dishes">
          <BillTable items={me.items} total={me.total} />
        </Bill>
      )}
    </PageShell>
  );
}
