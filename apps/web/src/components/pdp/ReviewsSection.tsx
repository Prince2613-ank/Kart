"use client";

import type { ProductReview } from "@kart/shared";
import { CheckCircle2, Star, ThumbsUp } from "lucide-react";
import { useState } from "react";
import { useSelector } from "react-redux";
import { markReviewHelpfulApi } from "@/lib/commerceClient";
import type { RootState } from "@/store/store";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4001";

interface ReviewsSectionProps {
  productId: string;
  ratingAvg: string;
  ratingCount: number;
  initialReviews: ProductReview[];
}

export function ReviewsSection({
  productId,
  ratingAvg,
  ratingCount,
  initialReviews,
}: ReviewsSectionProps) {
  const { user, accessToken } = useSelector((state: RootState) => state.auth);
  const [reviews, setReviews] = useState(initialReviews);
  const [showForm, setShowForm] = useState(false);
  const [rating, setRating] = useState(5);
  const [title, setTitle] = useState("");
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [votedIds, setVotedIds] = useState<string[]>([]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!accessToken) {
      setError("Please login to submit a review");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`${API_URL}/api/v1/products/${productId}/reviews`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ rating, title, comment }),
      });

      const body = (await res.json()) as {
        review?: { id: string; rating: number; title: string; comment: string; createdAt: string };
        error?: { message?: string };
      };
      if (!res.ok || !body.review) {
        throw new Error(body?.error?.message ?? "Failed to submit review");
      }

      setReviews((prev) => [
        {
          id: body.review!.id,
          rating: body.review!.rating,
          title: body.review!.title,
          comment: body.review!.comment,
          isVerifiedPurchase: false,
          helpfulCount: 0,
          authorName: user?.name ?? user?.email ?? "Kart Customer",
          createdAt: body.review!.createdAt,
        },
        ...prev,
      ]);
      setTitle("");
      setComment("");
      setShowForm(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit review");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleHelpful(reviewId: string) {
    if (!accessToken) {
      setError("Login to vote a review as helpful");
      return;
    }
    try {
      const res = await markReviewHelpfulApi(accessToken, reviewId);
      setReviews((prev) =>
        prev.map((r) => (r.id === reviewId ? { ...r, helpfulCount: res.helpfulCount } : r))
      );
      setVotedIds((prev) => [...prev, reviewId]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not record helpful vote");
    }
  }

  return (
    <section className="rounded-sm border border-gray-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 px-5 py-3.5">
        <div className="flex items-center gap-3">
          <h2 className="text-lg font-bold text-gray-900">Ratings &amp; Reviews</h2>
          <span className="inline-flex items-center gap-1 rounded-sm bg-kart-green px-2 py-0.5 text-xs font-bold text-white">
            {Number(ratingAvg).toFixed(1)}
            <Star className="h-3 w-3 fill-current" />
          </span>
          <span className="text-xs text-gray-500">{ratingCount.toLocaleString()} Ratings</span>
        </div>

        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="rounded-sm border border-gray-300 px-4 py-1.5 text-xs font-bold text-gray-800 shadow-sm hover:bg-gray-50"
        >
          {showForm ? "Cancel" : "Rate Product"}
        </button>
      </div>

      {error && !showForm && (
        <div className="border-b border-gray-100 bg-red-50 px-5 py-2 text-xs text-red-700">
          {error}
        </div>
      )}

      {showForm && (
        <form onSubmit={handleSubmit} className="space-y-3 border-b border-gray-100 bg-gray-50 p-5">
          <div className="flex items-center gap-2 text-sm">
            <span className="font-semibold text-gray-700">Rating:</span>
            {[1, 2, 3, 4, 5].map((num) => (
              <button
                key={num}
                type="button"
                onClick={() => setRating(num)}
                className={`rounded-sm px-2.5 py-1 text-xs font-bold ${
                  rating >= num ? "bg-kart-green text-white" : "bg-white text-gray-600"
                }`}
              >
                {num}★
              </button>
            ))}
          </div>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Review title (e.g. Worth every penny)"
            className="w-full rounded-sm border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-kart-blue"
          />
          <textarea
            required
            rows={3}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Share your experience with this product..."
            className="w-full rounded-sm border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-kart-blue"
          />
          {error && <p className="text-xs font-medium text-red-600">{error}</p>}
          <button
            type="submit"
            disabled={submitting}
            className="rounded-sm bg-kart-blue px-5 py-2 text-xs font-bold uppercase text-white disabled:opacity-60"
          >
            {submitting ? "Submitting..." : "Submit Review"}
          </button>
        </form>
      )}

      {reviews.length === 0 ? (
        <div className="p-6 text-sm text-gray-500">
          No written reviews yet. Be the first to review!
        </div>
      ) : (
        <div className="divide-y divide-gray-100">
          {reviews.map((rev) => (
            <div key={rev.id} className="space-y-1.5 p-5">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-0.5 rounded-sm bg-kart-green px-1.5 py-0.5 text-[11px] font-bold text-white">
                  {rev.rating}
                  <Star className="h-2.5 w-2.5 fill-current" />
                </span>
                <span className="text-sm font-bold text-gray-900">{rev.title}</span>
              </div>
              <p className="text-sm text-gray-700">{rev.comment}</p>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-gray-500">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-gray-600">{rev.authorName}</span>
                  {rev.isVerifiedPurchase && (
                    <span className="inline-flex items-center gap-1 text-gray-500">
                      <CheckCircle2 className="h-3.5 w-3.5 text-gray-400" />
                      Certified Buyer
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  disabled={votedIds.includes(rev.id)}
                  onClick={() => void handleHelpful(rev.id)}
                  className="inline-flex items-center gap-1.5 rounded-sm border border-gray-200 px-2.5 py-1 text-[11px] font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-60"
                >
                  <ThumbsUp className="h-3 w-3" />
                  Helpful ({rev.helpfulCount ?? 0})
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
