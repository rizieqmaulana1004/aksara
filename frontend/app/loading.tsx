// Route-level loading skeleton (App Router): hero + cover rail shimmer
// while a page segment streams in.
export default function Loading() {
  return (
    <div className="py-8" aria-busy="true" aria-label="Loading">
      <div aria-hidden="true" className="aks-skeleton h-72 rounded-3xl sm:h-96" />
      <div aria-hidden="true" className="aks-skeleton mt-12 h-9 w-56" />
      <div className="mt-6 flex gap-6 overflow-hidden">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} aria-hidden="true" className="w-40 shrink-0 sm:w-48">
            <div className="aks-skeleton aspect-[3/4] w-full" />
            <div className="aks-skeleton mt-3 h-4 w-4/5" />
            <div className="aks-skeleton mt-2 h-3 w-3/5" />
          </div>
        ))}
      </div>
    </div>
  );
}
