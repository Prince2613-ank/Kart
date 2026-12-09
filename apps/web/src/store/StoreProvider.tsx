"use client";

import { useEffect, useRef } from "react";
import { Provider } from "react-redux";
import { refreshSession } from "@/lib/authClient";
import { clearGuestCart, fetchCart, getGuestCart, mergeGuestCartApi } from "@/lib/cartClient";
import { fetchWishlistApi } from "@/lib/commerceClient";
import { markAuthHydrated, setSession } from "./slices/authSlice";
import { setCartCount } from "./slices/cartSlice";
import { setWishlistIds } from "./slices/wishlistSlice";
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
      .then(async (res) => {
        if (res) {
          store.dispatch(setSession(res));
          const guestItems = getGuestCart();
          const [cart, wishlist] = await Promise.all([
            guestItems.length > 0
              ? mergeGuestCartApi(res.accessToken, guestItems)
              : fetchCart(res.accessToken),
            fetchWishlistApi(res.accessToken).catch(() => ({ items: [], variantIds: [] })),
          ]);
          if (guestItems.length > 0) clearGuestCart();
          store.dispatch(setCartCount(cart.summary.itemCount));
          store.dispatch(setWishlistIds(wishlist.variantIds));
        } else {
          store.dispatch(markAuthHydrated());
          const guestItems = getGuestCart();
          store.dispatch(setCartCount(guestItems.reduce((s, i) => s + i.quantity, 0)));
        }
      })
      .catch(() => {
        store.dispatch(markAuthHydrated());
      });
  }, []);

  return <Provider store={storeRef.current}>{children}</Provider>;
}
