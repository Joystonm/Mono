/**
 * Marks a row that came from the bundled sample dataset.
 *
 * Sample rows exist so a fresh clone has something to render; they are never
 * research output, so every surface that shows one labels it.
 */
export function SampleBadge({ title }: { title?: string }) {
  return (
    <span
      className="badge badge-sample"
      title={title ?? "Sample data — not the result of a live research run"}
    >
      Sample
    </span>
  );
}
