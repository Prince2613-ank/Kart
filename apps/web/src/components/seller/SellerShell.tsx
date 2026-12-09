"use client";

import { Boxes, ClipboardList, LayoutDashboard, ShieldAlert, Store } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSelector } from "react-redux";
import { Footer } from "@/components/layout/Footer";
import { StorefrontHeader } from "@/components/layout/StorefrontHeader";
import type { RootState } from "@/store/store";

const NAV_ITEMS = [
  { href: "/seller", label: "Overview", icon: LayoutDashboard },
  { href: "/seller/products", label: "Products & Media", icon: Boxes },
  { href: "/seller/orders", label: "Orders & Fulfillment", icon: ClipboardList },
] as const;

export function SellerShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const { user, accessToken, hydrated } = useSelector((state: RootState) => state.auth);
  const isSellerAuthorized = user && (user.role === "SELLER" || user.role === "ADMIN");

  return (
    <div className="flex min-h-screen flex-col bg-kart-bg">
      <StorefrontHeader />

      <div className="border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-sm bg-kart-blue text-white">
              <Store className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-gray-900 sm:text-lg">Kart Seller Hub</h1>
              <p className="text-xs text-gray-500">
                Direct SeaweedFS Uploads, imgproxy WebP &amp; Instant Search Sync
              </p>
            </div>
          </div>

          <nav className="flex flex-wrap items-center gap-2">
            {NAV_ITEMS.map((item) => {
              const active = pathname === item.href;
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "bg-kart-blue text-white shadow-xs"
                      : "border border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>
      </div>

      <main className="mx-auto w-full max-w-7xl flex-1 px-3 py-5 sm:px-4">
        {!hydrated ? (
          <div className="rounded-sm bg-white p-8 text-center text-sm text-gray-500 shadow-xs">
            Checking seller session...
          </div>
        ) : !accessToken || !user ? (
          <div className="rounded-sm border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900 shadow-xs">
            <div className="flex items-center gap-2 font-bold">
              <ShieldAlert className="h-5 w-5 text-amber-700" />
              Seller Login Required
            </div>
            <p className="mt-1.5 text-xs text-amber-800">
              Click <strong>Login</strong> in the header and sign in via Mailpit OTP using one of
              the seeded seller accounts: <code>seller@kart.local</code> (RetailNet India) or{" "}
              <code>supercomnet@kart.local</code> (SuperComNet).
            </p>
          </div>
        ) : !isSellerAuthorized ? (
          <div className="rounded-sm border border-red-200 bg-red-50 p-6 text-sm text-red-900 shadow-xs">
            <div className="flex items-center gap-2 font-bold">
              <ShieldAlert className="h-5 w-5 text-red-700" />
              Access Denied (Role: {user.role})
            </div>
            <p className="mt-1.5 text-xs text-red-800">
              Seller Hub routes require <code>SELLER</code> or <code>ADMIN</code> role. Please
              logout and login with <code>seller@kart.local</code> or{" "}
              <code>supercomnet@kart.local</code> (OTP visible at{" "}
              <a
                href="http://localhost:8025"
                target="_blank"
                rel="noreferrer"
                className="font-semibold underline"
              >
                localhost:8025
              </a>
              ).
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-gray-900">{title}</h2>
                <p className="text-xs text-gray-500">{subtitle}</p>
              </div>
              <span className="rounded-sm bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-kart-blue">
                Signed in as {user.email} ({user.role})
              </span>
            </div>
            {children}
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
}
