"use client";

import type { ProductQuestion } from "@kart/shared";
import { HelpCircle, MessageSquarePlus } from "lucide-react";
import { useState } from "react";
import { useSelector } from "react-redux";
import { answerQuestionApi, askQuestionApi } from "@/lib/commerceClient";
import type { RootState } from "@/store/store";

export function ProductQuestionsSection({
  productId,
  initialQuestions,
}: {
  productId: string;
  initialQuestions: ProductQuestion[];
}) {
  const { user, accessToken } = useSelector((state: RootState) => state.auth);
  const [questions, setQuestions] = useState<ProductQuestion[]>(initialQuestions);
  const [showAsk, setShowAsk] = useState(false);
  const [questionText, setQuestionText] = useState("");
  const [answeringId, setAnsweringId] = useState<string | null>(null);
  const [answerText, setAnswerText] = useState("");
  const [error, setError] = useState<string | null>(null);

  const canAnswer = user?.role === "SELLER" || user?.role === "ADMIN";

  async function handleAsk(e: React.FormEvent) {
    e.preventDefault();
    if (!accessToken) {
      setError("Please login to post a question.");
      return;
    }
    setError(null);
    try {
      const created = await askQuestionApi(accessToken, productId, questionText);
      setQuestions((prev) => [
        {
          id: created.id,
          question: created.question,
          answer: created.answer ?? null,
          answeredByName: created.answeredByName ?? null,
          helpfulCount: 0,
          authorName: user?.name ?? user?.email ?? "Shopper",
          createdAt: created.createdAt ?? new Date().toISOString(),
          answeredAt: null,
        },
        ...prev,
      ]);
      setQuestionText("");
      setShowAsk(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit question");
    }
  }

  async function handleAnswer(e: React.FormEvent, qId: string) {
    e.preventDefault();
    if (!accessToken) return;
    setError(null);
    try {
      const updated = await answerQuestionApi(accessToken, qId, answerText);
      setQuestions((prev) =>
        prev.map((q) =>
          q.id === qId
            ? {
                ...q,
                answer: updated.answer,
                answeredByName: updated.answeredByName,
                answeredAt: updated.answeredAt,
              }
            : q
        )
      );
      setAnsweringId(null);
      setAnswerText("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit answer");
    }
  }

  return (
    <section className="rounded-sm border border-gray-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 px-5 py-3.5">
        <h2 className="flex items-center gap-2 text-lg font-bold text-gray-900">
          <HelpCircle className="h-5 w-5 text-kart-blue" />
          Questions &amp; Answers
        </h2>
        <button
          type="button"
          onClick={() => setShowAsk((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-sm border border-gray-300 px-3.5 py-1.5 text-xs font-bold text-gray-800 hover:bg-gray-50"
        >
          <MessageSquarePlus className="h-3.5 w-3.5" />
          {showAsk ? "Cancel" : "Ask a Question"}
        </button>
      </div>

      {showAsk && (
        <form
          onSubmit={(e) => void handleAsk(e)}
          className="space-y-2.5 border-b border-gray-100 bg-gray-50 p-4"
        >
          <input
            type="text"
            required
            minLength={6}
            value={questionText}
            onChange={(e) => setQuestionText(e.target.value)}
            placeholder="Ask about compatibility, warranty, or box contents..."
            className="w-full rounded-sm border border-gray-300 bg-white px-3 py-2 text-sm"
          />
          {error && <p className="text-xs text-red-600">{error}</p>}
          <button
            type="submit"
            className="rounded-sm bg-kart-blue px-4 py-1.5 text-xs font-bold uppercase text-white"
          >
            Submit Question
          </button>
        </form>
      )}

      {questions.length === 0 ? (
        <p className="p-5 text-xs text-gray-500">No customer questions yet. Ask one above!</p>
      ) : (
        <div className="divide-y divide-gray-100">
          {questions.map((q) => (
            <div key={q.id} className="space-y-1.5 p-4 text-sm">
              <p className="font-semibold text-gray-900">Q: {q.question}</p>
              {q.answer ? (
                <div className="space-y-0.5">
                  <p className="text-gray-700">A: {q.answer}</p>
                  <p className="text-[11px] font-medium text-gray-400">
                    {q.answeredByName ?? "Verified Seller"}
                  </p>
                </div>
              ) : (
                <div className="text-xs text-gray-400">
                  Awaiting seller answer
                  {canAnswer && answeringId !== q.id && (
                    <button
                      type="button"
                      onClick={() => {
                        setAnsweringId(q.id);
                        setAnswerText("");
                      }}
                      className="ml-3 font-semibold text-kart-blue hover:underline"
                    >
                      Answer Question
                    </button>
                  )}
                </div>
              )}

              {canAnswer && answeringId === q.id && (
                <form onSubmit={(e) => void handleAnswer(e, q.id)} className="mt-2 flex gap-2">
                  <input
                    required
                    value={answerText}
                    onChange={(e) => setAnswerText(e.target.value)}
                    placeholder="Write official answer..."
                    className="flex-1 rounded-sm border border-gray-300 px-2.5 py-1 text-xs"
                  />
                  <button
                    type="submit"
                    className="rounded-sm bg-kart-blue px-3 py-1 text-xs font-bold text-white"
                  >
                    Post
                  </button>
                </form>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
