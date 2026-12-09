"use client";

import type { ActiveSessionDto, AddressDto, CouponDto, PasskeyDto } from "@kart/shared";
import {
  Check,
  Fingerprint,
  Laptop,
  MapPin,
  Plus,
  ShieldCheck,
  Tag,
  Trash2,
  User,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Footer } from "@/components/layout/Footer";
import { StorefrontHeader } from "@/components/layout/StorefrontHeader";
import {
  deletePasskeyApi,
  fetchPasskeys,
  fetchSessions,
  registerPasskey,
  revokeAllSessionsApi,
  revokeSessionApi,
} from "@/lib/authClient";
import { createAddress, fetchAddresses } from "@/lib/checkoutClient";
import {
  deleteAddressApi,
  fetchCouponsApi,
  setDefaultAddressApi,
  updateProfileApi,
} from "@/lib/commerceClient";
import { formatPaiseToInr } from "@/lib/formatPrice";
import { clearSession, setSession } from "@/store/slices/authSlice";
import type { RootState } from "@/store/store";

export default function AccountPage() {
  const dispatch = useDispatch();
  const { user, accessToken, hydrated } = useSelector((state: RootState) => state.auth);

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [addresses, setAddresses] = useState<AddressDto[]>([]);
  const [coupons, setCoupons] = useState<CouponDto[]>([]);
  const [sessions, setSessions] = useState<ActiveSessionDto[]>([]);
  const [passkeys, setPasskeys] = useState<PasskeyDto[]>([]);
  const [passkeyName, setPasskeyName] = useState("My Laptop Passkey");
  const [showAdd, setShowAdd] = useState(false);

  const [addrFullName, setAddrFullName] = useState("");
  const [addrPhone, setAddrPhone] = useState("");
  const [addrPin, setAddrPin] = useState("560001");
  const [addrLine1, setAddrLine1] = useState("");
  const [addrCity, setAddrCity] = useState("Bengaluru");
  const [addrState, setAddrState] = useState("Karnataka");

  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadAccount = useCallback(async () => {
    try {
      const couponList = await fetchCouponsApi();
      setCoupons(couponList);
      if (accessToken) {
        const [addrList, sessionList, passkeyList] = await Promise.all([
          fetchAddresses(accessToken),
          fetchSessions(accessToken),
          fetchPasskeys(accessToken),
        ]);
        setAddresses(addrList);
        setSessions(sessionList);
        setPasskeys(passkeyList);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load account data");
    }
  }, [accessToken]);

  useEffect(() => {
    if (user) {
      setName(user.name ?? "");
      setPhone(user.phone ?? "");
    }
    if (hydrated) {
      void loadAccount();
    }
  }, [hydrated, loadAccount, user]);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!accessToken) return;
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const updatedUser = await updateProfileApi(accessToken, { name, phone });
      dispatch(setSession({ accessToken, user: updatedUser }));
      setMessage("Profile updated successfully.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update profile");
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateAddress(e: React.FormEvent) {
    e.preventDefault();
    if (!accessToken) return;
    setError(null);
    try {
      await createAddress(accessToken, {
        fullName: addrFullName,
        phone: addrPhone,
        pincode: addrPin,
        line1: addrLine1,
        city: addrCity,
        state: addrState,
        addressType: "HOME",
        isDefault: addresses.length === 0,
      });
      setShowAdd(false);
      setAddrFullName("");
      setAddrLine1("");
      await loadAccount();
      setMessage("Delivery address saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save address");
    }
  }

  async function handleSetDefault(addressId: string) {
    if (!accessToken) return;
    try {
      await setDefaultAddressApi(accessToken, addressId);
      await loadAccount();
      setMessage("Default delivery address updated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to set default address");
    }
  }

  async function handleDeleteAddress(addressId: string) {
    if (!accessToken) return;
    try {
      await deleteAddressApi(accessToken, addressId);
      setAddresses((prev) => prev.filter((a) => a.id !== addressId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete address");
    }
  }

  async function handleAddPasskey() {
    if (!accessToken) return;
    setError(null);
    setMessage(null);
    try {
      const created = await registerPasskey(accessToken, passkeyName);
      setPasskeys((prev) => [created, ...prev]);
      setMessage(`Passkey "${created.friendlyName}" registered for biometric sign-in.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Passkey registration cancelled");
    }
  }

  async function handleRemovePasskey(passkeyId: string) {
    if (!accessToken) return;
    try {
      await deletePasskeyApi(accessToken, passkeyId);
      setPasskeys((prev) => prev.filter((p) => p.id !== passkeyId));
      setMessage("Passkey removed.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove passkey");
    }
  }

  async function handleRevokeSession(sessionId: string, isCurrent: boolean) {
    if (!accessToken) return;
    try {
      await revokeSessionApi(accessToken, sessionId);
      if (isCurrent) {
        dispatch(clearSession());
        return;
      }
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      setMessage("Device session signed out remotely.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to revoke session");
    }
  }

  async function handleRevokeAllSessions() {
    if (!accessToken) return;
    try {
      await revokeAllSessionsApi(accessToken);
      dispatch(clearSession());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to sign out all devices");
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-kart-bg">
      <StorefrontHeader />

      <main className="mx-auto w-full max-w-5xl flex-1 space-y-5 px-3 py-6 sm:px-4">
        {message && (
          <div className="rounded-sm border border-green-200 bg-green-50 px-4 py-2.5 text-xs font-semibold text-green-800">
            {message}
          </div>
        )}
        {error && (
          <div className="rounded-sm border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-700">
            {error}
          </div>
        )}

        {!hydrated ? (
          <div className="rounded-sm bg-white p-8 text-center text-sm text-gray-500">
            Loading account...
          </div>
        ) : !accessToken || !user ? (
          <div className="rounded-sm bg-white p-8 text-center text-sm text-gray-600 shadow-sm">
            Please <strong>Login</strong> from the header to manage your profile &amp; addresses.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <section className="space-y-5 lg:col-span-7">
              {/* Personal Info */}
              <form
                onSubmit={(e) => void handleSaveProfile(e)}
                className="rounded-sm border border-gray-200 bg-white p-5 shadow-sm"
              >
                <h1 className="mb-4 flex items-center gap-2 text-base font-bold text-gray-900">
                  <User className="h-4 w-4 text-kart-blue" />
                  Personal Information
                </h1>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-gray-600">
                      Full Name
                    </label>
                    <input
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full rounded-sm border border-gray-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-gray-600">
                      Mobile Number
                    </label>
                    <input
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+919876543210"
                      className="w-full rounded-sm border border-gray-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-gray-600">
                      Registered Email
                    </label>
                    <input
                      disabled
                      value={user.email}
                      className="w-full rounded-sm border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-500"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={saving}
                  className="mt-4 rounded-sm bg-kart-blue px-5 py-2 text-xs font-bold uppercase text-white disabled:opacity-60"
                >
                  {saving ? "Saving..." : "Save Profile"}
                </button>
              </form>

              {/* Saved Addresses */}
              <div className="rounded-sm border border-gray-200 bg-white p-5 shadow-sm">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="flex items-center gap-2 text-base font-bold text-gray-900">
                    <MapPin className="h-4 w-4 text-kart-blue" />
                    Manage Addresses ({addresses.length})
                  </h2>
                  <button
                    type="button"
                    onClick={() => setShowAdd((v) => !v)}
                    className="flex items-center gap-1 text-xs font-bold text-kart-blue hover:underline"
                  >
                    <Plus className="h-4 w-4" />
                    {showAdd ? "Cancel" : "Add New Address"}
                  </button>
                </div>

                {showAdd && (
                  <form
                    onSubmit={(e) => void handleCreateAddress(e)}
                    className="mb-4 grid grid-cols-1 gap-2.5 rounded-sm border border-gray-200 bg-gray-50 p-3.5 sm:grid-cols-2"
                  >
                    <input
                      required
                      placeholder="Full Name"
                      value={addrFullName}
                      onChange={(e) => setAddrFullName(e.target.value)}
                      className="rounded-sm border border-gray-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <input
                      required
                      placeholder="10-digit Mobile"
                      value={addrPhone}
                      onChange={(e) => setAddrPhone(e.target.value)}
                      className="rounded-sm border border-gray-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <input
                      required
                      placeholder="Pincode"
                      value={addrPin}
                      onChange={(e) => setAddrPin(e.target.value)}
                      className="rounded-sm border border-gray-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <input
                      required
                      placeholder="City"
                      value={addrCity}
                      onChange={(e) => setAddrCity(e.target.value)}
                      className="rounded-sm border border-gray-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <input
                      required
                      placeholder="Address Line 1"
                      value={addrLine1}
                      onChange={(e) => setAddrLine1(e.target.value)}
                      className="rounded-sm border border-gray-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-2"
                    />
                    <input
                      required
                      placeholder="State"
                      value={addrState}
                      onChange={(e) => setAddrState(e.target.value)}
                      className="rounded-sm border border-gray-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="submit"
                      className="rounded-sm bg-kart-blue px-4 py-1.5 text-xs font-bold uppercase text-white"
                    >
                      Save Address
                    </button>
                  </form>
                )}

                <div className="space-y-2.5">
                  {addresses.map((addr) => (
                    <div
                      key={addr.id}
                      className="flex flex-wrap items-start justify-between gap-3 rounded-sm border border-gray-200 p-3 text-xs"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-gray-900">{addr.fullName}</span>
                          <span className="rounded-sm bg-gray-100 px-1.5 py-0.5 text-[10px] font-bold">
                            {addr.addressType}
                          </span>
                          {addr.isDefault && (
                            <span className="inline-flex items-center gap-0.5 rounded-sm bg-green-100 px-1.5 py-0.5 text-[10px] font-bold text-kart-green">
                              <Check className="h-3 w-3" /> Default
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-gray-600">
                          {addr.line1}, {addr.city}, {addr.state} -{" "}
                          <strong className="text-gray-900">{addr.pincode}</strong>
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        {!addr.isDefault && (
                          <button
                            type="button"
                            onClick={() => void handleSetDefault(addr.id)}
                            className="font-semibold text-kart-blue hover:underline"
                          >
                            Set Default
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleDeleteAddress(addr.id)}
                          className="text-gray-400 hover:text-red-600"
                          title="Delete Address"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* Security, Passkeys, Devices & Available Coupons */}
            <aside className="space-y-5 lg:col-span-5">
              {/* Passkeys */}
              <div className="rounded-sm border border-gray-200 bg-white p-5 shadow-sm">
                <h2 className="mb-2 flex items-center gap-2 text-base font-bold text-gray-900">
                  <Fingerprint className="h-4 w-4 text-kart-blue" />
                  Passkeys &amp; Biometric Login ({passkeys.length})
                </h2>
                <p className="mb-3 text-[11px] text-gray-500">
                  Sign in instantly using Windows Hello, Touch ID, or Security Keys without waiting
                  for OTP emails.
                </p>
                <div className="mb-3 flex gap-2">
                  <input
                    value={passkeyName}
                    onChange={(e) => setPasskeyName(e.target.value)}
                    placeholder="Device nickname"
                    className="flex-1 rounded-sm border border-gray-300 px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => void handleAddPasskey()}
                    className="shrink-0 rounded-sm bg-kart-blue px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-700"
                  >
                    + Add Passkey
                  </button>
                </div>
                <div className="space-y-2">
                  {passkeys.map((pk) => (
                    <div
                      key={pk.id}
                      className="flex items-center justify-between rounded-sm border border-gray-200 px-3 py-2 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-gray-900">{pk.friendlyName}</p>
                        <p className="text-[11px] text-gray-500">
                          {pk.deviceType} {pk.backedUp ? "• Synced" : ""}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleRemovePasskey(pk.id)}
                        className="text-gray-400 hover:text-red-600"
                        title="Remove Passkey"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Active Devices & Sessions */}
              <div className="rounded-sm border border-gray-200 bg-white p-5 shadow-sm">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 text-base font-bold text-gray-900">
                    <ShieldCheck className="h-4 w-4 text-kart-green" />
                    Active Devices ({sessions.length})
                  </h2>
                  {sessions.length > 0 && (
                    <button
                      type="button"
                      onClick={() => void handleRevokeAllSessions()}
                      className="text-[11px] font-bold text-red-600 hover:underline"
                    >
                      Sign Out All
                    </button>
                  )}
                </div>
                <div className="space-y-2">
                  {sessions.map((s) => (
                    <div
                      key={s.id}
                      className="flex items-center justify-between gap-2 rounded-sm border border-gray-200 px-3 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2.5">
                        <Laptop className="h-4 w-4 shrink-0 text-gray-500" />
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-gray-900">{s.deviceLabel}</span>
                            {s.isCurrent && (
                              <span className="rounded-sm bg-green-100 px-1.5 py-0.5 text-[10px] font-bold text-kart-green">
                                This Device
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-gray-500">
                            IP: {s.ipAddress ?? "unknown"} • Active{" "}
                            {new Date(s.lastSeenAt).toLocaleString()}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleRevokeSession(s.id, s.isCurrent)}
                        className="shrink-0 text-[11px] font-bold text-red-600 hover:underline"
                      >
                        Revoke
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-sm border border-gray-200 bg-white p-5 shadow-sm">
                <h2 className="mb-3 flex items-center gap-2 text-base font-bold text-gray-900">
                  <Tag className="h-4 w-4 text-kart-green" />
                  My Coupons &amp; Offers ({coupons.length})
                </h2>
                <div className="space-y-3">
                  {coupons.map((c) => (
                    <div
                      key={c.code}
                      className="rounded-sm border border-dashed border-green-400 bg-green-50/40 p-3 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-kart-green">{c.title}</span>
                        <code className="rounded-sm bg-white px-2 py-0.5 font-mono font-bold text-gray-900 shadow-2xs">
                          {c.code}
                        </code>
                      </div>
                      <p className="mt-1 text-gray-600">{c.description}</p>
                      <p className="mt-1 text-[11px] text-gray-500">
                        Min order: {formatPaiseToInr(c.minOrderPaise)}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </aside>
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
}
