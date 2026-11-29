"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { ArrowLeft, Search } from "lucide-react";
import { Input } from "@ui-sdk/react/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  HIT_END,
  HIT_START,
  clockTime,
  fullTime,
  languageByCode,
  listTime,
  sceneActivity,
  sceneTitle,
  type Act,
  type SearchResult,
} from "@/lib/history";
import { ActBadge, LangCode } from "./act-badge";

/** A snippet with its matched words marked. */
function Snippet({ text }: { text: string }) {
  const parts = text.split(HIT_START);
  return (
    <>
      {parts.map((p, i) => {
        if (i === 0) return <Fragment key={i}>{p}</Fragment>;
        const [hit, rest = ""] = p.split(HIT_END);
        return (
          <Fragment key={i}>
            <mark>{hit}</mark>
            {rest}
          </Fragment>
        );
      })}
    </>
  );
}

/**
 * Search every scene: what was said and its translation, in either language, accents ignored.
 * Each matching line opens its scene at that line.
 */
export function SceneSearch({
  acts,
  now,
  sceneHref,
  search,
  onClose,
  initialQuery = "",
}: {
  acts: Act[];
  now: number;
  sceneHref: (id: string) => string;
  search: (q: string) => Promise<SearchResult[]>;
  onClose: () => void;
  initialQuery?: string;
}) {
  const [q, setQ] = useState(initialQuery);
  const [results, setResults] = useState<SearchResult[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const actById = new Map(acts.map((a) => [a.id, a]));
  const languages = [...new Set(acts.map((a) => languageByCode(a.language)?.name).filter(Boolean))].join(" or ");

  useEffect(() => inputRef.current?.focus(), []);
  // Search as you type, a moment after the last key.
  useEffect(() => {
    const query = q.trim();
    if (query.length < 2) {
      setResults(null);
      return;
    }
    let live = true;
    const t = setTimeout(() => {
      search(query).then(
        (r) => {
          if (!live) return;
          setResults(r);
          setError(null);
        },
        (err: Error) => live && setError(err.message),
      );
    }, 200);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q, search]);

  const count = results?.reduce((n, r) => n + Math.max(r.hits.length, 1), 0) ?? 0;

  return (
    <main className="app home">
      <header className="top home-top search-top">
        <Button variant="ghost" size="icon" aria-label="Close search" onClick={onClose}>
          <ArrowLeft aria-hidden />
        </Button>
        <form
          role="search"
          className="search-field"
          onSubmit={(e) => {
            e.preventDefault();
            inputRef.current?.blur(); // closes the phone keyboard so the results show
          }}
        >
          <Search aria-hidden className="search-icon" />
          <Input
            ref={inputRef}
            type="search"
            value={q}
            onValueChange={setQ}
            onKeyDown={(e) => {
              if (e.key === "Escape" && !q) onClose();
            }}
            placeholder="Search what was said"
            aria-label="Search scenes"
            autoComplete="off"
            enterKeyHint="search"
          />
        </form>
      </header>

      <div className="scene-scroll" aria-live="polite">
        {error ? (
          <p className="search-note" role="alert">
            Couldn&apos;t search: {error}
          </p>
        ) : results === null ? (
          <p className="search-note">
            Find a line in any scene, in English{languages ? ` or ${languages}` : ""}. Accents don&apos;t matter: “com” finds “cơm”.
          </p>
        ) : results.length === 0 ? (
          <div className="empty list-empty">
            <span className="empty-icon" aria-hidden>
              <Search />
            </span>
            <strong>Nothing matches “{q.trim()}”</strong>
            <p className="m-0">Every word has to be in the same line. Try fewer words, or the start of a word.</p>
          </div>
        ) : (
          <>
            <p className="search-note">
              {count === 1 ? "1 match" : `${count} matches`} in {results.length === 1 ? "1 scene" : `${results.length} scenes`}
            </p>
            <ul className="scene-list">
              {results.map(({ scene, hits }) => {
                const act = actById.get(scene.actId);
                if (!act) return null;
                const t = sceneActivity(scene);
                return (
                  <li key={scene.id} className={cn("search-result", (scene.archivedAt !== null || act.archivedAt !== null) && "dim")}>
                    <a href={sceneHref(scene.id)} className="scene-link">
                      <ActBadge act={act} />
                      <span className="scene-text">
                        <span className="scene-meta-row">
                          <span className="scene-act">
                            {act.name}
                            <LangCode code={act.language} className="ml-1.5" />
                          </span>
                          <time className="scene-time" dateTime={new Date(t).toISOString()} title={fullTime(t)}>
                            {listTime(t, now)}
                          </time>
                        </span>
                        <span className={cn("scene-title", !scene.title && "untitled")}>{sceneTitle(scene)}</span>
                      </span>
                    </a>
                    {hits.length > 0 && (
                      <ul className="search-hits">
                        {hits.map((h) => (
                          <li key={h.lineId}>
                            <a href={`${sceneHref(scene.id)}#line-${h.seq}`} className="search-hit">
                              <span className="search-hit-who">
                                {h.who === "me" ? "You" : (h.speakerName ?? "Them")} ·{" "}
                                <time dateTime={new Date(h.heardAt).toISOString()} title={fullTime(h.heardAt)}>
                                  {clockTime(h.heardAt)}
                                </time>
                              </span>
                              <span className="search-hit-text">
                                <Snippet text={h.snippet} />
                              </span>
                            </a>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    </main>
  );
}
