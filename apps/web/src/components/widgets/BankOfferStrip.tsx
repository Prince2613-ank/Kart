import { CreditCard } from "lucide-react";

export function BankOfferStrip({ text, badge }: { text: string; badge?: string }) {
  return (
    <section className="flex flex-wrap items-center justify-center gap-3 rounded-sm border border-blue-200 bg-blue-50 px-5 py-3 text-center text-sm text-gray-800 shadow-sm">
      <span className="inline-flex items-center gap-1.5 rounded-sm bg-kart-blue px-2 py-0.5 text-[11px] font-bold uppercase text-white">
        <CreditCard className="h-3.5 w-3.5" />
        {badge ?? "BANK OFFER"}
      </span>
      <span className="font-medium">{text}</span>
    </section>
  );
}
