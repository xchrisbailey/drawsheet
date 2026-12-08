export type PublicPlayerListItem = {
  id: string;
  name: string;
  skillLabel: string | null;
};

export function PublicPlayerGroup({
  title,
  players,
  emptyText,
}: {
  title: string;
  players: ReadonlyArray<PublicPlayerListItem>;
  emptyText: string;
}) {
  return (
    <div className="min-w-0 flex flex-col gap-2">
      <h3 className="text-callout font-medium text-text-muted">
        {title} (<span className="font-mono tabular-nums">{players.length}</span>)
      </h3>
      {players.length === 0 ? (
        <p className="rounded-md border border-border bg-bg px-3 py-2.5 text-callout text-text-muted">
          {emptyText}
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-border rounded-md border border-border bg-bg">
          {players.map((p) => (
            <li
              key={p.id}
              className="flex min-w-0 items-center justify-between gap-2 px-3 py-2 text-callout"
            >
              <span className="min-w-0 wrap-anywhere font-medium text-text">{p.name}</span>
              {p.skillLabel ? (
                <span className="shrink-0 rounded-full bg-bg-subtle px-2 py-0.5 text-caption text-text-muted">
                  {p.skillLabel}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
