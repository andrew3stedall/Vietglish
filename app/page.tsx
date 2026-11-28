import { DEFAULT_LANGUAGE } from "@/lib/languages";
import { Translator } from "./translator";

// The home page is Vietglish; other languages live at /<name>, e.g. /hinglish.
export default function Page() {
  return <Translator key={DEFAULT_LANGUAGE.slug} slug={DEFAULT_LANGUAGE.slug} />;
}
