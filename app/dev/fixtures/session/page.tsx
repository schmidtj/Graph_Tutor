import { notFound } from "next/navigation";
import { FixtureSession } from "./FixtureSession";

export default function FixtureSessionPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <FixtureSession />;
}
