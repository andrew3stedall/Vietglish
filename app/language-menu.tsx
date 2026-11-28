"use client";

import { useRouter } from "next/navigation";
import {
  Menu,
  MenuContent,
  MenuGroup,
  MenuGroupLabel,
  MenuItemIndicator,
  MenuRadioGroup,
  MenuRadioItem,
  MenuTrigger,
} from "@ui-sdk/react/menu";
import { LANGUAGES, type Language } from "@/lib/languages";

/** The screen name in the header. Tapping it switches to another language's screen. */
export function LanguageMenu({ current }: { current: Language }) {
  const router = useRouter();
  return (
    <Menu>
      <h1>
        <MenuTrigger className="lang-trigger" aria-label={`${current.brand.join("")}: change language`}>
          {current.brand[0]}
          <span>{current.brand[1]}</span>
          <svg className="chevron" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </MenuTrigger>
      </h1>
      <MenuContent align="start">
        <MenuGroup>
          <MenuGroupLabel>Talk to someone in</MenuGroupLabel>
          <MenuRadioGroup
            value={current.slug}
            onValueChange={(slug) => {
              if (slug !== current.slug) router.push(`/${slug}`);
            }}
          >
            {LANGUAGES.map((l) => (
              <MenuRadioItem key={l.slug} value={l.slug} className="lang-item">
                <MenuItemIndicator />
                {l.name}
                <small>{l.brand.join("")}</small>
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        </MenuGroup>
      </MenuContent>
    </Menu>
  );
}
