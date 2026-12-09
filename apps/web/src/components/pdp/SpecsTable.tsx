export function SpecsTable({ specs }: { specs: Record<string, Record<string, string>> }) {
  const groups = Object.entries(specs);
  if (groups.length === 0) return null;

  return (
    <section className="rounded-sm border border-gray-200 bg-white">
      <div className="border-b border-gray-200 px-5 py-3.5">
        <h2 className="text-lg font-bold text-gray-900">Specifications</h2>
      </div>

      {groups.map(([groupName, entries]) => (
        <div key={groupName} className="border-b border-gray-100 px-5 py-4 last:border-b-0">
          <h3 className="mb-3 text-sm font-semibold text-gray-800">{groupName}</h3>
          <dl className="space-y-2.5 text-sm">
            {Object.entries(entries).map(([k, v]) => (
              <div key={k} className="flex flex-col gap-1 sm:flex-row">
                <dt className="w-48 shrink-0 text-gray-500">{k}</dt>
                <dd className="text-gray-900">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </section>
  );
}
