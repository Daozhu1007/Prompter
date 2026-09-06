"use client";

import type { ResearchReceipt as ReceiptData } from "@/lib/activity";
import { AlertIcon, ChevronIcon, GlobeIcon } from "./icons";

function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

/** "search" pluralizes irregularly — searches, not searchs. */
function searchCountLabel(count: number): string {
  return count === 1 ? "1 search" : `${count} searches`;
}

/**
 * v0.9 web research receipt — the persistent, expandable record of what the
 * research pass actually did. Web-search provenance only: the sources are
 * never rendered as user-supplied material, and a failed pass stays visible
 * as the non-fatal outcome it is.
 */
export function ResearchReceiptCard({ receipt }: { receipt: ReceiptData }) {
  if (receipt.kind === "ok") {
    const providers = receipt.providers.join(" + ");
    return (
      <details className="research-card">
        <summary title="Show the search queries and sources">
          <span className="wb-entry-icon ok" aria-hidden="true">
            <GlobeIcon />
          </span>
          <span className="research-summary-body">
            <span className="wb-entry-title">Web research</span>
            <span className="wb-entry-meta">
              {searchCountLabel(receipt.queries.length)} · {plural(receipt.sourceCount, "source")}
              {providers ? ` · ${providers}` : ""}
            </span>
          </span>
          <ChevronIcon className="research-caret" />
        </summary>
        <div className="research-detail">
          <p className="wb-entry-meta">
            External evidence updated the working understanding. Search results inform
            Prompter&apos;s interpretation only — they are never treated as your requirements.
          </p>
          <div className="research-queries">
            {receipt.queries.map((query) => (
              <p className="research-query" key={query}>
                {query}
              </p>
            ))}
          </div>
          <div className="research-sources">
            {receipt.sources.map((source, index) => (
              <a
                className="research-source"
                key={`${source.url}-${index}`}
                href={source.url}
                target="_blank"
                rel="noreferrer"
                title={source.url}
              >
                <span className="research-source-head">
                  <span className="research-source-title">{source.title ?? domainOf(source.url)}</span>
                  <span className="research-source-domain">{domainOf(source.url)}</span>
                </span>
                {source.snippet && <span className="research-source-snippet">{source.snippet}</span>}
              </a>
            ))}
          </div>
        </div>
      </details>
    );
  }

  if (receipt.kind === "failed") {
    return (
      <div className="research-card failed">
        <div className="wb-entry">
          <span className="wb-entry-icon" aria-hidden="true">
            <AlertIcon />
          </span>
          <div className="wb-entry-body">
            <span className="wb-entry-title">Web research unavailable</span>
            <span className="wb-entry-meta">
              Prompter continued with the initial understanding.
              {receipt.reason ? ` (${receipt.reason})` : null}
            </span>
          </div>
        </div>
      </div>
    );
  }
  return null;
}
