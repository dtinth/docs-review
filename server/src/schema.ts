// The Grist document layout. `setup-grist.ts` creates these tables; the
// type doubles as the grist-kit schema so reads and writes are type-checked.

export const SCHEMA = {
  Projects: {
    Project: { type: 'Text' },
    // Origins allowed to embed the widget, one per line, e.g. https://docs.dt.in.th
    Origins: { type: 'Text' },
  },
  Members: {
    // A project id, or * for every project.
    Project: { type: 'Text' },
    Email: { type: 'Text' },
  },
  Threads: {
    Project: { type: 'Text' },
    Page: { type: 'Text' },
    // Where the thread was started: e.g. "prod" or "pr-8".
    Context: { type: 'Text' },
    Commit: { type: 'Text' },
    Url: { type: 'Text' },
    Status: { type: 'Choice', choices: ['open', 'resolved'] },
    // Replacement text when the thread is a suggested edit.
    Suggestion: { type: 'Text' },
    CreatedBy: { type: 'Text' },
    CreatedAt: { type: 'DateTime' },
  },
  // Where a thread points. The first anchor is the original; agents add one
  // per context when they reword the text.
  Anchors: {
    Thread: { type: 'Ref', table: 'Threads' },
    Context: { type: 'Text' },
    Quote: { type: 'Text' },
    Prefix: { type: 'Text' },
    Suffix: { type: 'Text' },
    Commit: { type: 'Text' },
    CreatedBy: { type: 'Text' },
    CreatedAt: { type: 'DateTime' },
  },
  Messages: {
    Thread: { type: 'Ref', table: 'Threads' },
    // An email address for people; agents use e.g. "agent:claude".
    Author: { type: 'Text' },
    AuthorName: { type: 'Text' },
    Body: { type: 'Text' },
    CreatedAt: { type: 'DateTime' },
  },
} as const

export type Schema = typeof SCHEMA

type ColumnSpec = { type: string; table?: string; choices?: readonly string[] }

/** Column definitions in the shape Grist's POST /tables endpoint expects. */
export function gristTableDefinitions() {
  return Object.entries(SCHEMA).map(([id, columns]) => ({
    id,
    columns: Object.entries(columns as Record<string, ColumnSpec>).map(([colId, spec]) => ({
      id: colId,
      fields: {
        label: colId,
        type:
          spec.type === 'Ref'
            ? `Ref:${spec.table}`
            : spec.type === 'DateTime'
              ? 'DateTime:UTC'
              : spec.type,
        ...(spec.choices ? { widgetOptions: JSON.stringify({ choices: spec.choices }) } : {}),
      },
    })),
  }))
}
