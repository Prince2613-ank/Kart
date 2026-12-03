"use client";

import { useEffect, useRef } from "react";
import { Provider } from "react-redux";
import { refreshSession } from "@/lib/authClient";
import { markAuthHydrated, setSession } from "./slices/authSlice";
import { type AppStore, makeStore } from "./store";

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const storeRef = useRef<AppStore | null>(null);
  if (!storeRef.current) {
    storeRef.current = makeStore();
  }

  useEffect(() => {
    const store = storeRef.current;
    if (!store) return;

    void refreshSession()
      .then((res) => {
        if (res) {
          store.dispatch(setSession(res));
        } else {
          store.dispatch(markAuthHydrated());
        }
      })
      .catch(() => {
        store.dispatch(markAuthHydrated());
      });
  }, []);

  return <Provider store={storeRef.current}>{children}</Provider>;
}
