import type { Metadata } from "next";
import { OrderHistory } from "@/components/order/order-history";
import { PageShell } from "@/components/page-shell";

export const metadata: Metadata = { title: "Orders" };

export default function OrdersPage() {
  return (
    <PageShell bare title="Your orders">
      <OrderHistory />
    </PageShell>
  );
}
