"use client";

import { useRef, useState } from "react";

// Renders untrusted email HTML in a sandboxed iframe:
// - no `allow-scripts`, so nothing in the email can execute
// - a CSP meta tag as a second layer
// - links open in a new tab
// `allow-same-origin` is only there so we can measure the content height; it is
// safe because scripts are disabled.
export function EmailFrame({ html }: { html: string }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(240);

  const doc = `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: data: cid:; style-src 'unsafe-inline' https:; font-src https: data:;">
<base target="_blank">
<style>
  html,body{margin:0;padding:0;background:#fff;color:#1b1a18;font:14px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;word-wrap:break-word}
  body{padding:20px}
  img{max-width:100%;height:auto}
  table{max-width:100%}
  a{color:#0f7a62}
  blockquote{margin:0 0 0 .5em;padding-left:.75em;border-left:2px solid #e5e3df;color:#6d6a65}
</style></head><body>${html}</body></html>`;

  return (
    <iframe
      ref={ref}
      title="Email content"
      sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
      srcDoc={doc}
      onLoad={() => {
        const body = ref.current?.contentDocument?.body;
        if (body) setHeight(Math.min(Math.max(body.scrollHeight + 8, 120), 20000));
      }}
      style={{ height }}
      className="w-full rounded-lg border border-border bg-white"
    />
  );
}

const URL_RE = /(https?:\/\/[^\s<>()]+[^\s<>().,!?;:'"])/g;

export function PlainBody({ text }: { text: string }) {
  const parts = text.split(URL_RE);
  return (
    <div className="whitespace-pre-wrap break-words rounded-lg border border-border bg-surface p-5 text-sm leading-relaxed">
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <a key={i} href={p} target="_blank" rel="noreferrer" className="text-brand underline underline-offset-2">{p}</a>
        ) : (
          p
        )
      )}
    </div>
  );
}
