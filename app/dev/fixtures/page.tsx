import { notFound } from "next/navigation";
import { FixtureGallery } from "./FixtureGallery";

export default function FixturesPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <FixtureGallery />;
}
