import { notFound } from "next/navigation";
import { DesignGallery } from "./gallery";

// Development only: previews of the acts-and-scenes screens with sample data (see gallery.tsx).
export default async function DesignPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  if (process.env.NODE_ENV !== "development") notFound();
  const { screen = "home", act, scene } = await searchParams;
  return <DesignGallery screen={screen} act={act} scene={scene} />;
}
