// Styles for the panel, scoped by the shadow root.

export const PANEL_WIDTH = 360

export const CSS_TEXT = `
:host { all: initial; }
* { box-sizing: border-box; }
.root {
  --fg: #1f2328; --muted: #59636e; --bg: #ffffff; --card: #f6f8fa; --border: #d1d9e0;
  --accent: #0969da; --accent-fg: #ffffff; --danger: #cf222e;
  --del-fg: #82071e; --del-bg: #ffebe9; --ins-fg: #116329; --ins-bg: #dafbe1;
  --quote: #9a6700;
  font: 14px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
  color: var(--fg);
}
@media (prefers-color-scheme: dark) {
  .root:not(.light) { --fg: #e6edf3; --muted: #9198a1; --bg: #0d1117; --card: #151b23; --border: #3d444d;
    --accent: #4493f8; --accent-fg: #ffffff; --danger: #f85149;
    --del-fg: #ffa198; --del-bg: rgba(248, 81, 73, 0.15); --ins-fg: #7ee787; --ins-bg: rgba(46, 160, 67, 0.15);
    --quote: #d29922; }
}
.root.dark { --fg: #e6edf3; --muted: #9198a1; --bg: #0d1117; --card: #151b23; --border: #3d444d;
    --accent: #4493f8; --accent-fg: #ffffff; --danger: #f85149;
    --del-fg: #ffa198; --del-bg: rgba(248, 81, 73, 0.15); --ins-fg: #7ee787; --ins-bg: rgba(46, 160, 67, 0.15);
    --quote: #d29922; }
button { font: inherit; color: inherit; cursor: pointer; }
.btn { padding: 4px 10px; border-radius: 6px; border: 1px solid var(--border); background: var(--bg); font-size: 13px; }
.btn:hover { border-color: var(--muted); }
.btn.primary { background: var(--accent); border-color: var(--accent); color: var(--accent-fg); font-weight: 600; }
.btn:disabled { opacity: 0.6; cursor: progress; }
.link { border: 0; background: none; padding: 0; color: var(--accent); }

.launcher {
  position: fixed; right: 16px; bottom: 16px; z-index: 2147483000;
  display: flex; align-items: center; gap: 6px; padding: 8px 14px;
  border-radius: 999px; border: 1px solid var(--border); background: var(--bg);
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.18); font-weight: 600;
}
.badge { min-width: 20px; padding: 0 6px; border-radius: 999px; background: var(--accent); color: var(--accent-fg); font-size: 12px; text-align: center; }

.panel {
  position: fixed; top: 0; right: 0; bottom: 0; z-index: 2147483000;
  width: ${PANEL_WIDTH}px; display: flex; flex-direction: column;
  background: var(--bg); border-left: 1px solid var(--border);
  box-shadow: -4px 0 14px rgba(0, 0, 0, 0.08);
}
/* On phones the panel is a bottom sheet, leaving the page above it to read and select. */
@media (max-width: 767px) {
  .panel { top: auto; width: 100vw; height: 55vh; border-left: 0; border-top: 1px solid var(--border); border-radius: 12px 12px 0 0; box-shadow: 0 -4px 14px rgba(0, 0, 0, 0.12); }
}
.header { display: flex; align-items: center; gap: 8px; padding: 10px 12px; border-bottom: 1px solid var(--border); }
.header .title { font-weight: 600; }
.header .project { color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.header .close { margin-left: auto; border: 0; background: none; font-size: 20px; line-height: 1; padding: 2px 6px; color: var(--muted); }
.body { flex: 1; overflow-y: auto; padding: 12px; }
.footer { padding: 8px 12px; border-top: 1px solid var(--border); color: var(--muted); font-size: 12px; display: flex; gap: 6px; flex-wrap: wrap; }
.hint, .empty { color: var(--muted); margin: 0 0 12px; }
.error { color: var(--danger); margin: 0 0 12px; }
.section { margin: 16px 0 8px; font-size: 11px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: var(--muted); }

.card { border: 1px solid var(--border); border-radius: 10px; background: var(--card); padding: 10px 12px; margin-bottom: 10px; cursor: pointer; }
.card.active { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent); cursor: default; }
.card.resolved { opacity: 0.7; }
.card.orphan { border-style: dashed; }
.quote { margin: 0 0 6px; padding-left: 8px; border-left: 3px solid var(--quote); color: var(--muted); font-style: italic; overflow-wrap: anywhere; }
.diff { margin: 0 0 6px; padding: 6px 8px; border-radius: 6px; background: var(--bg); overflow-wrap: anywhere; }
del { color: var(--del-fg); background: var(--del-bg); }
ins { color: var(--ins-fg); background: var(--ins-bg); text-decoration: none; }
.message + .message { margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--border); }
.meta { display: flex; align-items: baseline; gap: 6px; font-size: 12px; color: var(--muted); }
.meta b { color: var(--fg); font-size: 13px; }
.meta .delete { margin-left: auto; border: 0; background: none; color: var(--muted); padding: 0 2px; }
.text { white-space: pre-wrap; overflow-wrap: anywhere; }
.text a { color: var(--accent); }
.muted { color: var(--muted); font-style: italic; }
.actions { display: flex; gap: 6px; margin-top: 8px; flex-wrap: wrap; }
.status { font-size: 11px; padding: 0 6px; border-radius: 999px; border: 1px solid var(--border); color: var(--muted); }

textarea, .field { display: block; width: 100%; margin: 6px 0 0; padding: 6px 8px; border-radius: 6px; border: 1px solid var(--border); background: var(--bg); color: var(--fg); font: inherit; resize: vertical; }
label { display: block; margin-top: 8px; font-size: 12px; font-weight: 600; color: var(--muted); }
.composer { border: 1px solid var(--accent); border-radius: 10px; padding: 10px 12px; margin-bottom: 12px; }

.popover {
  position: fixed; z-index: 2147483001; display: flex; gap: 4px; padding: 4px;
  border-radius: 8px; border: 1px solid var(--border); background: var(--bg);
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.2);
}
.popover button { border: 0; background: none; padding: 4px 10px; border-radius: 5px; font-size: 13px; }
.popover button:hover { background: var(--card); }
`
