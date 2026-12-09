import { createSlice, type PayloadAction } from "@reduxjs/toolkit";

interface WishlistState {
  variantIds: string[];
}

const initialState: WishlistState = {
  variantIds: [],
};

const wishlistSlice = createSlice({
  name: "wishlist",
  initialState,
  reducers: {
    setWishlistIds(state, action: PayloadAction<string[]>) {
      state.variantIds = action.payload;
    },
    clearWishlist(state) {
      state.variantIds = [];
    },
  },
});

export const { setWishlistIds, clearWishlist } = wishlistSlice.actions;
export default wishlistSlice.reducer;
