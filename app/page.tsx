import { Clubhouse } from "@/components/clubhouse";

export default function Page() {
  return <Clubhouse online={Boolean(process.env.NEXT_PUBLIC_SERVER_URL)} />;
}
