import { createSlice, type PayloadAction } from "@reduxjs/toolkit";

export interface CartState {
  totalItems: number;
}

const initialState: CartState = {
  totalItems: 0,
};

const cartSlice = createSlice({
  name: "cart",
  initialState,
  reducers: {
    setCartCount(state, action: PayloadAction<number>) {
      state.totalItems = Math.max(0, action.payload);
    },
  },
});

export const { setCartCount } = cartSlice.actions;
export default cartSlice.reducer;
