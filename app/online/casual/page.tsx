import type { Metadata } from "next";
import { QueueScreen } from "@/components/online/queue-screen";

export const metadata: Metadata = { title: "Casual match" };

export default function Page() {
  return <QueueScreen ranked={false} />;
}
