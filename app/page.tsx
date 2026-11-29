import { connection } from "next/server";
import { getSettings, listActs, listScenes } from "@/lib/db";
import { Home } from "./home";

// The first screen: every scene, filtered by act. Read from the local database on each request.
export default async function Page() {
  await connection();
  return <Home acts={listActs()} scenes={listScenes()} settings={getSettings()} />;
}
