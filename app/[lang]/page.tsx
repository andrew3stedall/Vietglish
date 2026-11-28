import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LANGUAGES, getLanguage } from "@/lib/languages";
import { Translator } from "../translator";

type Props = { params: Promise<{ lang: string }> };

// One screen per language: /vietglish, /hinglish...
export const dynamicParams = false;

export function generateStaticParams() {
  return LANGUAGES.map((l) => ({ lang: l.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const lang = getLanguage((await params).lang);
  if (!lang) return {};
  return {
    title: lang.brand.join(""),
    description: `Live ${lang.name} ↔ English interpreter that speaks in your own voice`,
  };
}

export default async function LanguagePage({ params }: Props) {
  const lang = getLanguage((await params).lang);
  if (!lang) notFound();
  // Keyed so switching language starts a fresh screen: new mic session, empty conversation.
  return <Translator key={lang.slug} slug={lang.slug} />;
}
