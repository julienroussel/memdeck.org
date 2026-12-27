import { useEffect, useRef } from "react";
import type { AppRoute } from "../constants";
import { SITE_URL } from "../constants";

interface JsonLdData {
  readonly "@context": "https://schema.org";
  readonly "@type": string;
}

// Rendered inside #root so scripts/prerender.ts captures it. The serialised
// JSON is the effect dependency, so callers need not memoise `data`.
export const JsonLd = ({ data }: { data: JsonLdData }) => {
  const ref = useRef<HTMLDivElement>(null);
  // Escape "<" so prerendered HTML (which embeds this via innerHTML) cannot
  // break out of the <script> element (e.g. a "</script>" inside a string).
  // \u003c is a valid JSON escape, so parsers are unaffected.
  const serialized = JSON.stringify(data).replaceAll("<", "\\u003c");

  useEffect(() => {
    const container = ref.current;
    if (!container) {
      return;
    }

    const script = document.createElement("script");
    script.type = "application/ld+json";
    script.textContent = serialized;
    container.appendChild(script);

    return () => {
      script.remove();
    };
  }, [serialized]);

  return <div hidden ref={ref} />;
};

interface BreadcrumbSchema {
  readonly "@context": "https://schema.org";
  readonly "@type": "BreadcrumbList";
  readonly itemListElement: readonly [
    {
      readonly "@type": "ListItem";
      readonly item: `${typeof SITE_URL}/`;
      readonly name: "Home";
      readonly position: 1;
    },
    {
      readonly "@type": "ListItem";
      readonly item: `${typeof SITE_URL}${AppRoute}`;
      readonly name: string;
      readonly position: 2;
    },
  ];
}

export const buildBreadcrumbSchema = (
  name: string,
  route: AppRoute
): BreadcrumbSchema =>
  ({
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        item: `${SITE_URL}/`,
        name: "Home",
        position: 1,
      },
      {
        "@type": "ListItem",
        item: `${SITE_URL}${route}`,
        name,
        position: 2,
      },
    ],
  }) as const;
