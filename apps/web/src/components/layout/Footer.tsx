import Link from "next/link";
import { CompareTray } from "@/components/widgets/CompareTray";

export function Footer() {
  return (
    <footer className="mt-10 bg-[#172337] text-xs text-gray-300">
      <div className="mx-auto grid max-w-7xl grid-cols-2 gap-8 px-6 py-10 md:grid-cols-4">
        <div>
          <h3 className="mb-3 font-semibold uppercase tracking-wider text-gray-400">About</h3>
          <ul className="space-y-1.5">
            <li>Contact Us</li>
            <li>About Kart</li>
            <li>Careers</li>
            <li>Engineering Blog</li>
          </ul>
        </div>
        <div>
          <h3 className="mb-3 font-semibold uppercase tracking-wider text-gray-400">Help</h3>
          <ul className="space-y-1.5">
            <li>Payments</li>
            <li>Shipping</li>
            <li>Cancellation &amp; Returns</li>
            <li>FAQ</li>
          </ul>
        </div>
        <div>
          <h3 className="mb-3 font-semibold uppercase tracking-wider text-gray-400">
            Consumer Policy
          </h3>
          <ul className="space-y-1.5">
            <li>Terms Of Use</li>
            <li>Security</li>
            <li>Privacy</li>
            <li>Sitemap</li>
          </ul>
        </div>
        <div>
          <h3 className="mb-3 font-semibold uppercase tracking-wider text-gray-400">
            Developer Tools
          </h3>
          <ul className="space-y-1.5">
            <li>
              <a
                href="http://localhost:4001/health"
                target="_blank"
                rel="noreferrer"
                className="hover:underline"
              >
                API Health Status
              </a>
            </li>
            <li>
              <a
                href="http://localhost:8025"
                target="_blank"
                rel="noreferrer"
                className="hover:underline"
              >
                Mailpit OTP Inbox
              </a>
            </li>
            <li>
              <Link href="/orders" className="hover:underline">
                My Orders
              </Link>
            </li>
            <li>
              <Link href="/wishlist" className="hover:underline">
                Wishlist
              </Link>
            </li>
            <li>
              <Link href="/account" className="hover:underline">
                My Account &amp; Coupons
              </Link>
            </li>
          </ul>
        </div>
      </div>

      <div className="border-t border-gray-700">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-4 text-[11px] text-gray-400">
          <span>Become a Seller • Gift Cards • Help Center</span>
          <span>© 2026 Kart (Open-Source Flipkart Architecture Clone)</span>
        </div>
      </div>

      <CompareTray />
    </footer>
  );
}
