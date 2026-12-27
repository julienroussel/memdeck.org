import { useEffect } from "react";
import { useLocation } from "react-router";
import { SITE_NAME, SITE_URL } from "../constants";

interface DocumentMeta {
  description: string;
  title: string;
}

interface MetaValues {
  canonicalUrl: string;
  description: string;
  fullTitle: string;
}

interface MetaEntry {
  kind: "meta" | "link";
  resolve: (values: MetaValues) => string;
  selector: string;
}

const META_ENTRIES: readonly MetaEntry[] = [
  {
    kind: "meta",
    resolve: (v) => v.description,
    selector: 'meta[name="description"]',
  },
  {
    kind: "meta",
    resolve: (v) => v.fullTitle,
    selector: 'meta[name="title"]',
  },
  {
    kind: "meta",
    resolve: (v) => v.fullTitle,
    selector: 'meta[property="og:title"]',
  },
  {
    kind: "meta",
    resolve: (v) => v.description,
    selector: 'meta[property="og:description"]',
  },
  {
    kind: "meta",
    resolve: (v) => v.canonicalUrl,
    selector: 'meta[property="og:url"]',
  },
  {
    kind: "meta",
    resolve: (v) => v.canonicalUrl,
    selector: 'meta[name="twitter:url"]',
  },
  {
    kind: "meta",
    resolve: (v) => v.fullTitle,
    selector: 'meta[name="twitter:title"]',
  },
  {
    kind: "meta",
    resolve: (v) => v.description,
    selector: 'meta[name="twitter:description"]',
  },
  {
    kind: "link",
    resolve: (v) => v.canonicalUrl,
    selector: 'link[rel="canonical"]',
  },
];

const setMetaContent = (selector: string, content: string) => {
  const element = document.querySelector<HTMLMetaElement>(selector);
  if (element) {
    element.content = content;
  }
};

const setCanonicalHref = (href: string) => {
  const element = document.querySelector<HTMLLinkElement>(
    'link[rel="canonical"]'
  );
  if (element) {
    element.href = href;
  }
};

const savePrevious = (entry: MetaEntry): string => {
  if (entry.kind === "link") {
    const el = document.querySelector<HTMLLinkElement>(entry.selector);
    return el?.href ?? "";
  }
  const el = document.querySelector<HTMLMetaElement>(entry.selector);
  return el?.content ?? "";
};

const applyEntry = (entry: MetaEntry, value: string) => {
  if (entry.kind === "link") {
    setCanonicalHref(value);
  } else {
    setMetaContent(entry.selector, value);
  }
};

export const formatTitle = (title: string): string =>
  title.includes(SITE_NAME) ? title : `${title} | ${SITE_NAME}`;

export const buildCanonicalUrl = (pathname: string): string => {
  const trailingSlash = pathname.endsWith("/") ? "" : "/";
  return `${SITE_URL}${pathname}${trailingSlash}`;
};

export const useDocumentMeta = ({ title, description }: DocumentMeta): void => {
  const { pathname } = useLocation();

  useEffect(() => {
    const values: MetaValues = {
      canonicalUrl: buildCanonicalUrl(pathname),
      description,
      fullTitle: formatTitle(title),
    };

    const prevTitle = document.title;
    const savedEntries = META_ENTRIES.map((entry) => ({
      entry,
      prev: savePrevious(entry),
    }));

    document.title = values.fullTitle;
    for (const { entry } of savedEntries) {
      applyEntry(entry, entry.resolve(values));
    }

    return () => {
      document.title = prevTitle;
      for (const { entry, prev } of savedEntries) {
        applyEntry(entry, prev);
      }
    };
  }, [title, description, pathname]);
};
