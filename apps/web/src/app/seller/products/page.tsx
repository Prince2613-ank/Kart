"use client";

import type { SellerCategoryOption, SellerVariantItemDto } from "@kart/shared";
import { ExternalLink, ImagePlus, Plus, RefreshCw, Save, Trash2, UploadCloud } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useSelector } from "react-redux";
import { SellerShell } from "@/components/seller/SellerShell";
import { formatPaiseToInr } from "@/lib/formatPrice";
import {
  createSellerProduct,
  fetchSellerDashboard,
  fetchSellerProducts,
  updateSellerVariant,
  uploadSellerImageDirect,
} from "@/lib/sellerClient";
import type { RootState } from "@/store/store";

interface UploadedMediaItem {
  objectKey: string;
  previewUrl: string;
}

interface VariantDraft {
  mrpRupees: string;
  sellingRupees: string;
  availableQty: string;
  isActive: boolean;
}

function parseAttributesInput(raw: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || !trimmed.includes(":")) continue;
    const [k, ...rest] = trimmed.split(":");
    const key = k?.trim();
    const val = rest.join(":").trim();
    if (key && val) result[key] = val;
  }
  return result;
}

function parseSpecsInput(raw: string): Record<string, Record<string, string>> {
  const result: Record<string, Record<string, string>> = {};
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    // Expected format: "Group | Key : Value" (falls back to General group if "|" omitted)
    const [groupPart, kvPart] = trimmed.includes("|")
      ? trimmed.split("|", 2)
      : ["General", trimmed];
    if (!kvPart || !kvPart.includes(":")) continue;
    const [key, ...valParts] = kvPart.split(":");
    const group = groupPart.trim() || "General";
    const cleanKey = key?.trim();
    const cleanVal = valParts.join(":").trim();
    if (cleanKey && cleanVal) {
      result[group] = result[group] ?? {};
      result[group]![cleanKey] = cleanVal;
    }
  }
  return result;
}

export default function SellerProductsPage() {
  const { accessToken, user } = useSelector((state: RootState) => state.auth);
  const [variants, setVariants] = useState<SellerVariantItemDto[]>([]);
  const [categories, setCategories] = useState<SellerCategoryOption[]>([]);
  const [drafts, setDrafts] = useState<Record<string, VariantDraft>>({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // New Product Form State
  const [categoryId, setCategoryId] = useState("");
  const [brand, setBrand] = useState("");
  const [title, setTitle] = useState("");
  const [variantTitle, setVariantTitle] = useState("");
  const [sku, setSku] = useState("");
  const [description, setDescription] = useState("");
  const [highlightsText, setHighlightsText] = useState(
    "100% Original Product\n1 Year Manufacturer Warranty"
  );
  const [attributesText, setAttributesText] = useState("Color: Midnight Black\nEdition: Standard");
  const [specsText, setSpecsText] = useState(
    "General | Model Year: 2026\nWarranty | Coverage: 1 Year"
  );
  const [mrpRupees, setMrpRupees] = useState("1999");
  const [sellingRupees, setSellingRupees] = useState("1499");
  const [availableQty, setAvailableQty] = useState("25");
  const [warehousePincode, setWarehousePincode] = useState("560001");
  const [uploadedMedia, setUploadedMedia] = useState<UploadedMediaItem[]>([]);

  const loadData = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    try {
      const [dashboard, productList] = await Promise.all([
        fetchSellerDashboard(accessToken),
        fetchSellerProducts(accessToken),
      ]);
      setCategories(dashboard.categories);
      if (dashboard.categories[0] && !categoryId) {
        setCategoryId(dashboard.categories[0].id);
      }
      setWarehousePincode(dashboard.seller.warehousePincode);
      setVariants(productList);

      const nextDrafts: Record<string, VariantDraft> = {};
      for (const v of productList) {
        nextDrafts[v.variantId] = {
          mrpRupees: String(Math.round(v.mrpPaise / 100)),
          sellingRupees: String(Math.round(v.sellingPricePaise / 100)),
          availableQty: String(v.availableQty),
          isActive: v.isActive,
        };
      }
      setDrafts(nextDrafts);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load seller catalog");
    } finally {
      setLoading(false);
    }
  }, [accessToken, categoryId]);

  useEffect(() => {
    if (!accessToken || !user || (user.role !== "SELLER" && user.role !== "ADMIN")) return;
    void loadData();
  }, [accessToken, loadData, user]);

  async function handleFileSelection(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (!accessToken || files.length === 0) return;

    setUploading(true);
    setError(null);
    setMessage(null);

    try {
      const nextItems: UploadedMediaItem[] = [];
      for (const file of files.slice(0, 6)) {
        const uploaded = await uploadSellerImageDirect(accessToken, file);
        nextItems.push(uploaded);
      }
      setUploadedMedia((prev) => [...prev, ...nextItems].slice(0, 8));
      setMessage(
        `Uploaded ${nextItems.length} image(s) directly to SeaweedFS. Optimized WebP previews loaded via imgproxy.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Image upload failed");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  async function handleCreateProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!accessToken) return;

    const mrpVal = Math.round(Number(mrpRupees) * 100);
    const sellVal = Math.round(Number(sellingRupees) * 100);
    const qtyVal = Math.round(Number(availableQty));

    setCreating(true);
    setError(null);
    setMessage(null);
    try {
      const created = await createSellerProduct(accessToken, {
        categoryId,
        brand,
        title,
        variantTitle: variantTitle.trim() || title,
        sku,
        description,
        highlights: highlightsText
          .split("\n")
          .map((l) => l.trim())
          .filter(Boolean),
        attributes: parseAttributesInput(attributesText),
        specs: parseSpecsInput(specsText),
        isAssured: true,
        mrpPaise: mrpVal,
        sellingPricePaise: sellVal,
        availableQty: qtyVal,
        warehousePincode,
        images: uploadedMedia.map((m) => m.objectKey),
      });

      setMessage(
        `Created SKU ${created.sku} and queued Meilisearch indexing! Live PDP: /p/${created.variantSlug}`
      );
      setTitle("");
      setVariantTitle("");
      setSku("");
      setBrand("");
      setDescription("");
      setUploadedMedia([]);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Product creation failed");
    } finally {
      setCreating(false);
    }
  }

  async function handleSaveVariant(variantId: string) {
    if (!accessToken) return;
    const draft = drafts[variantId];
    if (!draft) return;

    setSavingId(variantId);
    setError(null);
    setMessage(null);
    try {
      const updated = await updateSellerVariant(accessToken, variantId, {
        mrpPaise: Math.round(Number(draft.mrpRupees) * 100),
        sellingPricePaise: Math.round(Number(draft.sellingRupees) * 100),
        availableQty: Math.round(Number(draft.availableQty)),
        isActive: draft.isActive,
      });
      setMessage(
        `Updated SKU ${updated.sku} — Valkey PDP cache invalidated & Meilisearch sync queued!`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save SKU");
    } finally {
      setSavingId(null);
    }
  }

  return (
    <SellerShell
      title="Products, SKUs & Direct Media Pipeline"
      subtitle="Upload images straight to SeaweedFS via 60s presigned PUT URLs, serve WebP via imgproxy, and sync Meilisearch on save"
    >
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

      {/* Create Product + Direct Media Upload Form */}
      <form
        onSubmit={(e) => void handleCreateProduct(e)}
        className="rounded-sm border border-gray-200 bg-white p-4 shadow-xs sm:p-5"
      >
        <div className="mb-4 flex items-center justify-between border-b border-gray-100 pb-3">
          <div>
            <h3 className="text-sm font-bold text-gray-900">
              Create New Product &amp; Initial SKU
            </h3>
            <p className="text-[11px] text-gray-500">
              Images upload directly from browser to SeaweedFS (`localhost:8333`) and convert to
              WebP via `imgproxy` (`localhost:8080`).
            </p>
          </div>
          <Plus className="h-5 w-5 text-kart-blue" />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-gray-600">Category</label>
            <select
              required
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full rounded-sm border border-gray-300 px-2.5 py-1.5 text-xs"
            >
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-gray-600">Brand</label>
            <input
              required
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              placeholder="e.g. Sony / Noise / Apple"
              className="w-full rounded-sm border border-gray-300 px-2.5 py-1.5 text-xs"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-gray-600">
              Unique SKU Code
            </label>
            <input
              required
              value={sku}
              onChange={(e) => setSku(e.target.value.toUpperCase())}
              placeholder="e.g. SONY-WH1000XM5-BLK"
              className="w-full rounded-sm border border-gray-300 px-2.5 py-1.5 font-mono text-xs"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1 block text-[11px] font-semibold text-gray-600">
              Product Title
            </label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Sony WH-1000XM5 Wireless Noise Cancelling Headphones"
              className="w-full rounded-sm border border-gray-300 px-2.5 py-1.5 text-xs"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-gray-600">
              Variant Title (optional)
            </label>
            <input
              value={variantTitle}
              onChange={(e) => setVariantTitle(e.target.value)}
              placeholder="Defaults to Product Title"
              className="w-full rounded-sm border border-gray-300 px-2.5 py-1.5 text-xs"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-gray-600">MRP (₹)</label>
            <input
              required
              type="number"
              min={1}
              value={mrpRupees}
              onChange={(e) => setMrpRupees(e.target.value)}
              className="w-full rounded-sm border border-gray-300 px-2.5 py-1.5 text-xs"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-gray-600">
              Selling Price (₹)
            </label>
            <input
              required
              type="number"
              min={1}
              value={sellingRupees}
              onChange={(e) => setSellingRupees(e.target.value)}
              className="w-full rounded-sm border border-gray-300 px-2.5 py-1.5 text-xs"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-gray-600">
                Initial Stock
              </label>
              <input
                required
                type="number"
                min={0}
                value={availableQty}
                onChange={(e) => setAvailableQty(e.target.value)}
                className="w-full rounded-sm border border-gray-300 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-gray-600">
                Warehouse Pin
              </label>
              <input
                required
                pattern="\d{6}"
                value={warehousePincode}
                onChange={(e) => setWarehousePincode(e.target.value)}
                className="w-full rounded-sm border border-gray-300 px-2.5 py-1.5 text-xs"
              />
            </div>
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <label className="mb-1 block text-[11px] font-semibold text-gray-600">
              Product Description
            </label>
            <textarea
              required
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe product features, warranty, and box contents (min 10 chars)"
              className="w-full rounded-sm border border-gray-300 px-2.5 py-1.5 text-xs"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-gray-600">
              Highlights (one per line)
            </label>
            <textarea
              rows={3}
              value={highlightsText}
              onChange={(e) => setHighlightsText(e.target.value)}
              className="w-full rounded-sm border border-gray-300 px-2.5 py-1.5 text-xs"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-gray-600">
              Variant Attributes (JSONB `Key: Value`)
            </label>
            <textarea
              rows={3}
              value={attributesText}
              onChange={(e) => setAttributesText(e.target.value)}
              className="w-full rounded-sm border border-gray-300 px-2.5 py-1.5 font-mono text-[11px]"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-gray-600">
              Dynamic Specs (JSONB `Group | Key: Value`)
            </label>
            <textarea
              rows={3}
              value={specsText}
              onChange={(e) => setSpecsText(e.target.value)}
              className="w-full rounded-sm border border-gray-300 px-2.5 py-1.5 font-mono text-[11px]"
            />
          </div>
        </div>

        {/* Direct SeaweedFS Uploader */}
        <div className="mt-4 rounded-sm border border-dashed border-blue-300 bg-blue-50/40 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-gray-700">
              <ImagePlus className="h-4 w-4 text-kart-blue" />
              <span className="font-semibold">Product Images (JPEG / PNG / WebP, max 5 MB)</span>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-sm bg-kart-blue px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700">
              <UploadCloud className="h-3.5 w-3.5" />
              {uploading ? "Uploading to SeaweedFS..." : "Select & Upload Images"}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                disabled={uploading}
                onChange={(e) => void handleFileSelection(e)}
                className="hidden"
              />
            </label>
          </div>

          {uploadedMedia.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-3">
              {uploadedMedia.map((media) => (
                <div
                  key={media.objectKey}
                  className="relative flex flex-col items-center rounded-sm border border-gray-200 bg-white p-1.5"
                >
                  <img
                    src={media.previewUrl}
                    alt={media.objectKey}
                    className="h-16 w-16 rounded-xs object-contain"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setUploadedMedia((prev) =>
                        prev.filter((item) => item.objectKey !== media.objectKey)
                      )
                    }
                    className="mt-1 flex items-center gap-0.5 text-[10px] text-red-600 hover:underline"
                  >
                    <Trash2 className="h-3 w-3" /> Remove
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="mt-4 flex justify-end">
          <button
            type="submit"
            disabled={creating || uploading}
            className="rounded-sm bg-kart-orange px-5 py-2 text-xs font-bold text-white shadow-xs hover:bg-orange-600 disabled:opacity-60"
          >
            {creating ? "Publishing Product..." : "PUBLISH PRODUCT & SYNC SEARCH"}
          </button>
        </div>
      </form>

      {/* Existing SKUs Table */}
      <div className="rounded-sm border border-gray-200 bg-white p-4 shadow-xs">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-bold text-gray-900">
            My Storefront SKUs ({variants.length})
          </h3>
          <button
            type="button"
            onClick={() => void loadData()}
            className="flex items-center gap-1 rounded-sm border border-gray-200 px-2.5 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-50"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>

        {loading ? (
          <p className="py-6 text-center text-xs text-gray-500">Loading SKUs...</p>
        ) : variants.length === 0 ? (
          <p className="py-6 text-center text-xs text-gray-500">No SKUs found for this seller.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-gray-200 text-[11px] font-semibold uppercase text-gray-500">
                  <th className="py-2 pr-3">Product / SKU</th>
                  <th className="py-2 pr-3">MRP (₹)</th>
                  <th className="py-2 pr-3">Price (₹)</th>
                  <th className="py-2 pr-3">Stock</th>
                  <th className="py-2 pr-3">Active</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {variants.map((v) => {
                  const draft = drafts[v.variantId];
                  return (
                    <tr key={v.variantId} className="align-middle">
                      <td className="py-2.5 pr-3">
                        <div className="flex items-center gap-2.5">
                          <img
                            src={v.images[0] ?? "https://placehold.co/80x80/png?text=Kart"}
                            alt={v.title}
                            className="h-10 w-10 shrink-0 rounded-xs border border-gray-100 object-contain"
                          />
                          <div>
                            <p className="font-semibold text-gray-900">{v.title}</p>
                            <p className="text-[11px] text-gray-500">
                              <code>{v.sku}</code> • {v.categoryName} • Current:{" "}
                              {formatPaiseToInr(v.sellingPricePaise)}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="py-2.5 pr-3">
                        <input
                          type="number"
                          min={1}
                          value={draft?.mrpRupees ?? ""}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [v.variantId]: { ...prev[v.variantId]!, mrpRupees: e.target.value },
                            }))
                          }
                          className="w-24 rounded-sm border border-gray-300 px-2 py-1 text-xs"
                        />
                      </td>

                      <td className="py-2.5 pr-3">
                        <input
                          type="number"
                          min={1}
                          value={draft?.sellingRupees ?? ""}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [v.variantId]: {
                                ...prev[v.variantId]!,
                                sellingRupees: e.target.value,
                              },
                            }))
                          }
                          className="w-24 rounded-sm border border-gray-300 px-2 py-1 text-xs"
                        />
                      </td>

                      <td className="py-2.5 pr-3">
                        <input
                          type="number"
                          min={0}
                          value={draft?.availableQty ?? ""}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [v.variantId]: {
                                ...prev[v.variantId]!,
                                availableQty: e.target.value,
                              },
                            }))
                          }
                          className="w-20 rounded-sm border border-gray-300 px-2 py-1 text-xs"
                        />
                        {v.reservedQty > 0 && (
                          <span className="ml-1 text-[10px] text-amber-600">
                            ({v.reservedQty} res.)
                          </span>
                        )}
                      </td>

                      <td className="py-2.5 pr-3">
                        <input
                          type="checkbox"
                          checked={draft?.isActive ?? true}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [v.variantId]: {
                                ...prev[v.variantId]!,
                                isActive: e.target.checked,
                              },
                            }))
                          }
                          className="h-4 w-4 accent-kart-blue"
                        />
                      </td>

                      <td className="py-2.5 text-right">
                        <div className="inline-flex items-center gap-2">
                          <Link
                            href={`/p/${v.slug}`}
                            className="inline-flex items-center gap-1 rounded-sm border border-gray-200 px-2 py-1 text-[11px] font-semibold text-gray-700 hover:bg-gray-50"
                          >
                            PDP <ExternalLink className="h-3 w-3" />
                          </Link>
                          <button
                            type="button"
                            disabled={savingId === v.variantId}
                            onClick={() => void handleSaveVariant(v.variantId)}
                            className="inline-flex items-center gap-1 rounded-sm bg-kart-blue px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                          >
                            <Save className="h-3 w-3" />
                            {savingId === v.variantId ? "Saving..." : "Save"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </SellerShell>
  );
}
