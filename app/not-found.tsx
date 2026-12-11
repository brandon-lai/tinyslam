import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-6">
      <p className="pixel text-[16px] leading-none text-primary">OUT</p>
      <h1 className="text-3xl">That page landed wide.</h1>
      <p className="text-muted-foreground">There&apos;s nothing at this address. The courts are back at the clubhouse.</p>
      <Button className="h-11 self-start" render={<Link href="/" />}>
        Back to the clubhouse
      </Button>
    </main>
  );
}
