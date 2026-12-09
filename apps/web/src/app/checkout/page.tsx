"use client";

import type { AddressDto, CartResponse, PaymentMethod } from "@kart/shared";
import { Check, Plus, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { LoginModal } from "@/components/auth/LoginModal";
import { Footer } from "@/components/layout/Footer";
import { StorefrontHeader } from "@/components/layout/StorefrontHeader";
import { clearGuestCart, fetchCart, getGuestCart, mergeGuestCartApi } from "@/lib/cartClient";
import { createAddress, fetchAddresses, placeOrder } from "@/lib/checkoutClient";
import {
  getSelectedCouponDraft,
  setSelectedCouponDraft,
  validateCouponApi,
} from "@/lib/commerceClient";
import { formatPaiseToInr } from "@/lib/formatPrice";
import { setSession } from "@/store/slices/authSlice";
import { setCartCount } from "@/store/slices/cartSlice";
import type { RootState } from "@/store/store";

const PAYMENT_OPTIONS: Array<{ id: PaymentMethod; title: string; subtitle: string }> = [
  {
    id: "MOCK_UPI",
    title: "UPI (PhonePe / GPay / BHIM Simulator)",
    subtitle: "Instant & Zero Fees",
  },
  { id: "MOCK_CARD", title: "Credit / Debit / ATM Card", subtitle: "Local Mock Card Gateway" },
  { id: "MOCK_NETBANKING", title: "Net Banking", subtitle: "All Major Indian Banks (Mock)" },
  { id: "COD", title: "Cash on Delivery", subtitle: "Pay when your package arrives" },
];

export default function CheckoutPage() {
  const router = useRouter();
  const dispatch = useDispatch();
  const { user, accessToken, hydrated } = useSelector((state: RootState) => state.auth);

  const [step, setStep] = useState<1 | 2 | 3 | 4>(2);
  const [loginOpen, setLoginOpen] = useState(false);
  const [cart, setCart] = useState<CartResponse | null>(null);
  const [addresses, setAddresses] = useState<AddressDto[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string>("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("MOCK_UPI");
  const [showAddAddress, setShowAddAddress] = useState(false);

  // New Address Form
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [pincode, setPincode] = useState("560001");
  const [line1, setLine1] = useState("");
  const [city, setCity] = useState("Bengaluru");
  const [stateName, setStateName] = useState("Karnataka");

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [couponCode, setCouponCode] = useState("");
  const [couponDiscountPaise, setCouponDiscountPaise] = useState(0);
  const [couponMsg, setCouponMsg] = useState<string | null>(null);
  const [useGstInvoice, setUseGstInvoice] = useState(false);
  const [buyerGstin, setBuyerGstin] = useState("");

  // Stable Idempotency-Key per checkout attempt prevents double orders on retry/double-click
  const idempotencyKeyRef = useRef<string>("");
  if (!idempotencyKeyRef.current && typeof crypto !== "undefined") {
    idempotencyKeyRef.current = crypto.randomUUID();
  }

  const loadCheckoutData = useCallback(async () => {
    if (!accessToken) {
      setStep(1);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const guestItems = getGuestCart();
      const cartPromise =
        guestItems.length > 0
          ? mergeGuestCartApi(accessToken, guestItems).then((merged) => {
              clearGuestCart();
              return merged;
            })
          : fetchCart(accessToken);

      const [cartData, addressList] = await Promise.all([cartPromise, fetchAddresses(accessToken)]);
      setCart(cartData);
      dispatch(setCartCount(cartData.summary.itemCount));

      const draft = getSelectedCouponDraft();
      const sellingSubtotal = cartData.summary.totalMrpPaise - cartData.summary.totalDiscountPaise;
      if (draft && sellingSubtotal > 0) {
        const res = await validateCouponApi(draft, sellingSubtotal).catch(() => null);
        if (res?.valid) {
          setCouponCode(res.code);
          setCouponDiscountPaise(res.discountPaise);
          setCouponMsg(res.message);
        }
      }
      setAddresses(addressList);
      const def = addressList.find((a) => a.isDefault) ?? addressList[0];
      if (def) setSelectedAddressId(def.id);
      else setShowAddAddress(true);
      setStep(2);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load checkout");
    } finally {
      setLoading(false);
    }
  }, [accessToken, dispatch]);

  useEffect(() => {
    if (!hydrated) return;
    void loadCheckoutData();
  }, [hydrated, loadCheckoutData]);

  async function handleSaveAddress(e: React.FormEvent) {
    e.preventDefault();
    if (!accessToken) return;
    setError(null);
    try {
      const created = await createAddress(accessToken, {
        fullName,
        phone,
        pincode,
        line1,
        city,
        state: stateName,
        addressType: "HOME",
        isDefault: true,
      });
      setAddresses((prev) => [created, ...prev]);
      setSelectedAddressId(created.id);
      setShowAddAddress(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save address");
    }
  }

  async function handlePlaceOrder() {
    if (!accessToken || !selectedAddressId) return;
    setSubmitting(true);
    setError(null);
    try {
      const key = idempotencyKeyRef.current || crypto.randomUUID();
      const res = await placeOrder(accessToken, key, {
        addressId: selectedAddressId,
        paymentMethod,
        ...(couponDiscountPaise > 0 && couponCode ? { couponCode } : {}),
        ...(useGstInvoice && buyerGstin.trim() ? { buyerGstin: buyerGstin.trim() } : {}),
      });

      setSelectedCouponDraft(null);
      dispatch(setCartCount(0));
      if (res.paymentUrl) {
        router.push(res.paymentUrl);
      } else {
        router.push(`/orders/${res.orderId}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Checkout failed");
      // Generate fresh key if server rejected for a retryable business reason like stock
      if (typeof crypto !== "undefined") {
        idempotencyKeyRef.current = crypto.randomUUID();
      }
    } finally {
      setSubmitting(false);
    }
  }

  const selectedAddress = addresses.find((a) => a.id === selectedAddressId);

  return (
    <div className="flex min-h-screen flex-col bg-kart-bg">
      <StorefrontHeader />

      <main className="mx-auto w-full max-w-6xl flex-1 px-3 py-6 sm:px-4">
        {error && (
          <div className="mb-4 rounded-sm border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className="rounded-sm bg-white p-12 text-center text-sm text-gray-500 shadow-sm">
            Preparing secure checkout...
          </div>
        ) : accessToken && cart && cart.items.length === 0 ? (
          <div className="rounded-sm border border-gray-200 bg-white p-12 text-center shadow-sm">
            <h1 className="text-lg font-bold text-gray-900">No items to checkout</h1>
            <p className="mt-1 text-sm text-gray-500">Add a product to your cart first.</p>
            <Link
              href="/search"
              className="mt-4 inline-block rounded-sm bg-kart-blue px-6 py-2 text-sm font-semibold text-white"
            >
              Browse Products
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Left 4-Step Accordion */}
            <div className="space-y-3 lg:col-span-8">
              {/* STEP 1: LOGIN */}
              <div className="rounded-sm border border-gray-200 bg-white shadow-sm">
                <div
                  className={`flex items-center justify-between px-5 py-3.5 ${
                    step === 1 ? "bg-kart-blue text-white" : "bg-white text-gray-800"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`rounded-sm px-2 py-0.5 text-xs font-bold ${
                        step === 1 ? "bg-white text-kart-blue" : "bg-gray-100 text-kart-blue"
                      }`}
                    >
                      1
                    </span>
                    <span className="text-sm font-bold uppercase">Login</span>
                    {user && <Check className="h-4 w-4 text-kart-blue" />}
                  </div>
                  {user && (
                    <span className="text-xs font-medium text-gray-600">
                      {user.name ?? user.email}
                    </span>
                  )}
                </div>

                {step === 1 && (
                  <div className="p-5">
                    <p className="text-sm text-gray-700">
                      Sign in with OTP to access saved addresses and place your order.
                    </p>
                    <button
                      type="button"
                      onClick={() => setLoginOpen(true)}
                      className="mt-3 rounded-sm bg-kart-orange px-8 py-2.5 text-sm font-bold uppercase text-white"
                    >
                      Continue with OTP Login
                    </button>
                  </div>
                )}
              </div>

              {/* STEP 2: DELIVERY ADDRESS */}
              <div className="rounded-sm border border-gray-200 bg-white shadow-sm">
                <div
                  className={`flex items-center justify-between px-5 py-3.5 ${
                    step === 2 ? "bg-kart-blue text-white" : "bg-white text-gray-800"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`rounded-sm px-2 py-0.5 text-xs font-bold ${
                        step === 2 ? "bg-white text-kart-blue" : "bg-gray-100 text-kart-blue"
                      }`}
                    >
                      2
                    </span>
                    <span className="text-sm font-bold uppercase">Delivery Address</span>
                    {step > 2 && selectedAddress && <Check className="h-4 w-4 text-kart-blue" />}
                  </div>
                  {step > 2 && (
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      className="rounded-sm border border-gray-300 px-3 py-1 text-xs font-bold uppercase text-kart-blue"
                    >
                      Change
                    </button>
                  )}
                </div>

                {step > 2 && selectedAddress && (
                  <div className="px-5 py-3 text-xs text-gray-700">
                    <strong>{selectedAddress.fullName}</strong> — {selectedAddress.line1},{" "}
                    {selectedAddress.city}, {selectedAddress.state} -{" "}
                    <strong>{selectedAddress.pincode}</strong>
                  </div>
                )}

                {step === 2 && accessToken && (
                  <div className="space-y-4 p-5">
                    {addresses.map((addr) => (
                      <label
                        key={addr.id}
                        className={`flex cursor-pointer items-start gap-3 rounded-sm border p-3.5 ${
                          selectedAddressId === addr.id
                            ? "border-kart-blue bg-blue-50/40"
                            : "border-gray-200"
                        }`}
                      >
                        <input
                          type="radio"
                          name="address"
                          checked={selectedAddressId === addr.id}
                          onChange={() => setSelectedAddressId(addr.id)}
                          className="mt-1 accent-kart-blue"
                        />
                        <div className="flex-1 text-sm">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-gray-900">{addr.fullName}</span>
                            <span className="rounded-sm bg-gray-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-gray-600">
                              {addr.addressType}
                            </span>
                            <span className="font-semibold text-gray-700">{addr.phone}</span>
                          </div>
                          <p className="mt-1 text-xs text-gray-700">
                            {addr.line1}, {addr.city}, {addr.state} -{" "}
                            <strong className="text-gray-900">{addr.pincode}</strong>
                          </p>
                          {selectedAddressId === addr.id && (
                            <button
                              type="button"
                              onClick={() => setStep(3)}
                              className="mt-3 rounded-sm bg-kart-orange px-6 py-2 text-xs font-bold uppercase text-white"
                            >
                              Deliver Here
                            </button>
                          )}
                        </div>
                      </label>
                    ))}

                    <button
                      type="button"
                      onClick={() => setShowAddAddress((v) => !v)}
                      className="flex items-center gap-1.5 text-xs font-bold uppercase text-kart-blue hover:underline"
                    >
                      <Plus className="h-4 w-4" />
                      {showAddAddress ? "Cancel New Address" : "Add a New Address"}
                    </button>

                    {showAddAddress && (
                      <form
                        onSubmit={handleSaveAddress}
                        className="grid grid-cols-1 gap-3 rounded-sm border border-gray-200 bg-gray-50 p-4 sm:grid-cols-2"
                      >
                        <input
                          required
                          placeholder="Full Name"
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          className="rounded-sm border border-gray-300 bg-white px-3 py-2 text-sm"
                        />
                        <input
                          required
                          placeholder="10-digit Mobile (e.g. 9876543210)"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          className="rounded-sm border border-gray-300 bg-white px-3 py-2 text-sm"
                        />
                        <input
                          required
                          placeholder="Pincode (6 digits)"
                          value={pincode}
                          onChange={(e) => setPincode(e.target.value)}
                          className="rounded-sm border border-gray-300 bg-white px-3 py-2 text-sm"
                        />
                        <input
                          required
                          placeholder="City"
                          value={city}
                          onChange={(e) => setCity(e.target.value)}
                          className="rounded-sm border border-gray-300 bg-white px-3 py-2 text-sm"
                        />
                        <input
                          required
                          placeholder="House No, Building, Street"
                          value={line1}
                          onChange={(e) => setLine1(e.target.value)}
                          className="rounded-sm border border-gray-300 bg-white px-3 py-2 text-sm sm:col-span-2"
                        />
                        <input
                          required
                          placeholder="State"
                          value={stateName}
                          onChange={(e) => setStateName(e.target.value)}
                          className="rounded-sm border border-gray-300 bg-white px-3 py-2 text-sm"
                        />
                        <button
                          type="submit"
                          className="rounded-sm bg-kart-blue px-4 py-2 text-xs font-bold uppercase text-white"
                        >
                          Save Address
                        </button>
                      </form>
                    )}
                  </div>
                )}
              </div>

              {/* STEP 3: ORDER SUMMARY */}
              <div className="rounded-sm border border-gray-200 bg-white shadow-sm">
                <div
                  className={`flex items-center justify-between px-5 py-3.5 ${
                    step === 3 ? "bg-kart-blue text-white" : "bg-white text-gray-800"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`rounded-sm px-2 py-0.5 text-xs font-bold ${
                        step === 3 ? "bg-white text-kart-blue" : "bg-gray-100 text-kart-blue"
                      }`}
                    >
                      3
                    </span>
                    <span className="text-sm font-bold uppercase">Order Summary</span>
                    {step > 3 && <Check className="h-4 w-4 text-kart-blue" />}
                  </div>
                  {step > 3 && (
                    <button
                      type="button"
                      onClick={() => setStep(3)}
                      className="rounded-sm border border-gray-300 px-3 py-1 text-xs font-bold uppercase text-kart-blue"
                    >
                      Change
                    </button>
                  )}
                </div>

                {step === 3 && cart && (
                  <div className="divide-y divide-gray-100 p-5">
                    {cart.items.map((item) => (
                      <div key={item.id} className="flex items-center justify-between gap-4 py-3">
                        <div className="flex items-center gap-3">
                          <img
                            src={item.imageUrl}
                            alt={item.title}
                            className="h-14 w-14 rounded-sm object-contain"
                          />
                          <div>
                            <div className="text-sm font-medium text-gray-900">{item.title}</div>
                            <div className="text-xs text-gray-500">
                              Qty: {item.quantity} • Seller: {item.sellerName}
                            </div>
                          </div>
                        </div>
                        <span className="text-sm font-bold text-gray-900">
                          {formatPaiseToInr(item.sellingPricePaise * item.quantity)}
                        </span>
                      </div>
                    ))}
                    <div className="flex justify-end pt-4">
                      <button
                        type="button"
                        onClick={() => setStep(4)}
                        className="rounded-sm bg-kart-orange px-8 py-2.5 text-xs font-bold uppercase text-white"
                      >
                        Continue to Payment
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* STEP 4: PAYMENT OPTIONS */}
              <div className="rounded-sm border border-gray-200 bg-white shadow-sm">
                <div
                  className={`flex items-center gap-3 px-5 py-3.5 ${
                    step === 4 ? "bg-kart-blue text-white" : "bg-white text-gray-800"
                  }`}
                >
                  <span
                    className={`rounded-sm px-2 py-0.5 text-xs font-bold ${
                      step === 4 ? "bg-white text-kart-blue" : "bg-gray-100 text-kart-blue"
                    }`}
                  >
                    4
                  </span>
                  <span className="text-sm font-bold uppercase">Payment Options</span>
                </div>

                {step === 4 && (
                  <div className="space-y-3 p-5">
                    {PAYMENT_OPTIONS.map((opt) => (
                      <label
                        key={opt.id}
                        className={`flex cursor-pointer items-start gap-3 rounded-sm border p-3.5 ${
                          paymentMethod === opt.id
                            ? "border-kart-blue bg-blue-50/40"
                            : "border-gray-200"
                        }`}
                      >
                        <input
                          type="radio"
                          name="paymentMethod"
                          checked={paymentMethod === opt.id}
                          onChange={() => setPaymentMethod(opt.id)}
                          className="mt-1 accent-kart-blue"
                        />
                        <div>
                          <div className="text-sm font-semibold text-gray-900">{opt.title}</div>
                          <div className="text-xs text-gray-500">{opt.subtitle}</div>
                        </div>
                      </label>
                    ))}

                    {/* GST Business Invoice + Promo Coupon */}
                    <div className="space-y-3 rounded-sm border border-gray-200 bg-gray-50 p-3.5 text-xs">
                      <label className="flex cursor-pointer items-center gap-2 font-semibold text-gray-800">
                        <input
                          type="checkbox"
                          checked={useGstInvoice}
                          onChange={(e) => setUseGstInvoice(e.target.checked)}
                          className="h-3.5 w-3.5 accent-kart-blue"
                        />
                        <span>Use GST Invoice for Business Claim</span>
                      </label>
                      {useGstInvoice && (
                        <input
                          type="text"
                          maxLength={15}
                          value={buyerGstin}
                          onChange={(e) => setBuyerGstin(e.target.value.toUpperCase())}
                          placeholder="15-character GSTIN (e.g. 29AAACR5055K1Z8)"
                          className="w-full rounded-sm border border-gray-300 bg-white px-3 py-1.5 font-mono text-xs uppercase"
                        />
                      )}

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <input
                          type="text"
                          value={couponCode}
                          onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                          placeholder="Promo coupon (KART10 / FESTIVE500)"
                          className="flex-1 rounded-sm border border-gray-300 bg-white px-3 py-1.5 font-mono text-xs uppercase"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            if (!cart || !couponCode.trim()) return;
                            const v = await validateCouponApi(
                              couponCode,
                              cart.summary.totalMrpPaise - cart.summary.totalDiscountPaise
                            );
                            setCouponMsg(v.message);
                            if (v.valid) {
                              setCouponDiscountPaise(v.discountPaise);
                              setSelectedCouponDraft(v.code);
                            } else {
                              setCouponDiscountPaise(0);
                            }
                          }}
                          className="rounded-sm bg-kart-blue px-3 py-1.5 text-xs font-bold uppercase text-white"
                        >
                          Apply
                        </button>
                      </div>
                      {couponMsg && (
                        <p
                          className={`font-semibold ${
                            couponDiscountPaise > 0 ? "text-kart-green" : "text-red-600"
                          }`}
                        >
                          {couponMsg}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-3">
                      <span className="text-[11px] text-gray-400">
                        Idempotency-Key: <code>{idempotencyKeyRef.current.slice(0, 13)}...</code>
                      </span>
                      <button
                        type="button"
                        disabled={submitting || !selectedAddressId}
                        onClick={() => void handlePlaceOrder()}
                        className="rounded-sm bg-kart-orange px-10 py-3 text-sm font-bold uppercase text-white shadow-sm hover:opacity-95 disabled:opacity-60"
                      >
                        {submitting
                          ? "Locking Stock..."
                          : paymentMethod === "COD"
                            ? "Confirm Order"
                            : `Pay ${
                                cart
                                  ? formatPaiseToInr(
                                      Math.max(
                                        0,
                                        cart.summary.totalPayablePaise - couponDiscountPaise
                                      )
                                    )
                                  : ""
                              }`}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Right Sticky Price Details */}
            {cart && (
              <aside className="lg:col-span-4">
                <div className="sticky top-16 rounded-sm border border-gray-200 bg-white shadow-sm">
                  <div className="border-b border-gray-200 px-5 py-3">
                    <h2 className="text-sm font-bold uppercase text-gray-500">Price Details</h2>
                  </div>
                  <div className="space-y-3 p-5 text-sm">
                    <div className="flex justify-between">
                      <span>Price ({cart.summary.itemCount} items)</span>
                      <span>{formatPaiseToInr(cart.summary.totalMrpPaise)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Discount</span>
                      <span className="text-kart-green">
                        − {formatPaiseToInr(cart.summary.totalDiscountPaise)}
                      </span>
                    </div>
                    {couponDiscountPaise > 0 && (
                      <div className="flex justify-between font-semibold text-kart-green">
                        <span>Coupon ({couponCode})</span>
                        <span>− {formatPaiseToInr(couponDiscountPaise)}</span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span>Delivery Charges</span>
                      <span className="text-kart-green">
                        {cart.summary.deliveryFeePaise === 0
                          ? "FREE"
                          : formatPaiseToInr(cart.summary.deliveryFeePaise)}
                      </span>
                    </div>
                    <div className="flex justify-between border-y border-dashed border-gray-300 py-3.5 text-base font-bold text-gray-900">
                      <span>Total Payable</span>
                      <span>
                        {formatPaiseToInr(
                          Math.max(0, cart.summary.totalPayablePaise - couponDiscountPaise)
                        )}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 border-t border-gray-100 px-5 py-3 text-xs text-gray-500">
                    <ShieldCheck className="h-5 w-5 shrink-0 text-gray-400" />
                    <span>Protected by Valkey Locks, Postgres FOR UPDATE &amp; HMAC Webhooks</span>
                  </div>
                </div>
              </aside>
            )}
          </div>
        )}
      </main>

      <Footer />

      <LoginModal
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onSuccess={(s) => {
          dispatch(setSession(s));
          setLoginOpen(false);
        }}
      />
    </div>
  );
}
