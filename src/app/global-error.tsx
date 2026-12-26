"use client";

/**
 * Shown when the root layout itself fails. It replaces the whole document, so
 * it has no stylesheet: inline styles and the system colours, which follow the
 * OS theme on their own.
 */
export default function GlobalError({ error, reset, retry }: { error: Error & { digest?: string }; reset: () => void; retry?: () => void }) {
  return (
    <html lang="en" style={{ colorScheme: "light dark" }}>
      <head>
        <title>Job Hunt</title>
      </head>
      <body style={{ margin: 0, minHeight: "100dvh", display: "grid", placeItems: "center", padding: 16, fontFamily: "system-ui, sans-serif", textAlign: "center", background: "Canvas", color: "CanvasText" }}>
        <main>
          <h1 style={{ fontSize: "1.25rem" }}>Job Hunt couldn&apos;t load</h1>
          <p>Something went wrong. Try again.</p>
          <button type="button" onClick={() => (retry ?? reset)()} style={{ font: "inherit", minHeight: 44, padding: "0 16px", cursor: "pointer" }}>
            Try again
          </button>
          {error.digest && <p style={{ fontSize: "0.8125rem", opacity: 0.7 }}>Error code: {error.digest}</p>}
        </main>
      </body>
    </html>
  );
}
