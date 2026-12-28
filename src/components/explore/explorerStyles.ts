// Scoped styles for the full-screen explorer. Inline styles can't express
// :hover / :focus-visible / media queries, so those live here under .ex-root.
export const EXPLORER_CSS = `
.ex-root {
  font-family: Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  color: #111827;
  background: #FAF8F5;
  -webkit-font-smoothing: antialiased;
}
.ex-root *, .ex-root *::before, .ex-root *::after { box-sizing: border-box; }
.ex-root button { font-family: inherit; }
.ex-mono { font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums; }

.ex-btn {
  cursor: pointer;
  transition: background-color 150ms ease, border-color 150ms ease, box-shadow 150ms ease, color 150ms ease, opacity 150ms ease;
}
.ex-btn:disabled { cursor: default; }
.ex-btn:focus-visible, .ex-root input:focus-visible {
  outline: 2px solid #2563EB;
  outline-offset: 2px;
}
.ex-lift:hover:not(:disabled) { box-shadow: 0 4px 14px rgba(0, 0, 0, 0.12); }
.ex-dark:hover:not(:disabled) { background: #000; }
.ex-pill:hover { border-color: #CBD5E1; background: #F9FAFB; }
.ex-seg:hover:not([data-active="true"]) { background: rgba(17, 24, 39, 0.06); }
.ex-text-btn:hover:not(:disabled) { color: #111827; }

.ex-pop { animation: ex-pop 380ms cubic-bezier(0.2, 1.4, 0.4, 1); }
@keyframes ex-pop { from { opacity: 0; transform: scale(0.7) translateY(-8px); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { .ex-pop { animation: none; } }

.ex-card-in { animation: ex-fade 150ms ease; }
@keyframes ex-fade { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { .ex-card-in { animation: none; } }

.ex-layout { display: flex; flex-direction: row; width: 100%; height: 100%; }
.ex-panel {
  width: 380px; flex-shrink: 0; min-height: 0;
  display: flex; flex-direction: column; gap: 20px;
  padding: 32px 24px 24px 32px;
}
.ex-scene {
  position: relative; flex: 1; min-width: 0; min-height: 0;
  margin: 16px 16px 16px 0;
  border-radius: 24px; overflow: hidden;
  background: #EAF3FF;
  border: 1px solid #E5E7EB;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.06);
}
@media (max-width: 899px) {
  /* column-reverse: the scene (last in the DOM) lands on top, the panel below. */
  .ex-layout { flex-direction: column-reverse; }
  .ex-panel { width: 100%; flex: 1 1 auto; padding: 20px 20px 20px; overflow-y: auto; }
  .ex-scene { flex: 0 0 52%; margin: 12px 12px 0 12px; }
}
`
