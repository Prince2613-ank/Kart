"use client";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body className="flex min-h-screen items-center justify-center bg-[#F1F3F6] p-6">
        <div className="max-w-md rounded-sm border border-gray-200 bg-white p-8 text-center shadow-sm">
          <h2 className="text-lg font-bold text-gray-900">Something went wrong</h2>
          <p className="mt-2 text-sm text-gray-600">
            {error.message || "An unexpected error occurred while rendering this page."}
          </p>
          <button
            type="button"
            onClick={() => reset()}
            className="mt-5 rounded-sm bg-[#2874F0] px-6 py-2 text-sm font-semibold text-white"
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
