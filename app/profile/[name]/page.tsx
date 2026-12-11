import type { Metadata } from "next";
import { Profile } from "@/components/ranked/profile";

export async function generateMetadata({ params }: { params: Promise<{ name: string }> }): Promise<Metadata> {
  return { title: decodeURIComponent((await params).name) };
}

export default async function Page({ params }: { params: Promise<{ name: string }> }) {
  return <Profile name={decodeURIComponent((await params).name)} />;
}
