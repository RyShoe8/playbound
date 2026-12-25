export default function GuideLoading() {
  return (
    <div role="status" className="mx-auto max-w-6xl p-6">
      <span className="sr-only">Loading guide</span>
      <div className="mb-6 h-8 w-2/3 rounded bg-card" />
      <div className="aspect-video rounded-2xl bg-card motion-safe:animate-pulse" />
    </div>
  );
}
