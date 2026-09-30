import { notFound } from "next/navigation";
import { WithFakeApi, type FakePage } from "./WithFakeApi";

const PAGES: readonly FakePage[] = ["dashboard", "graph", "review", "settings"];

export default async function FakeApiPage({ params }: PageProps<"/dev/fixtures/pages/[page]">) {
  const { page } = await params;
  if (process.env.NODE_ENV === "production" || !PAGES.includes(page as FakePage)) notFound();
  return <WithFakeApi page={page as FakePage} />;
}
