import type { AuthSessionResponse, AuthUser } from "@kart/shared";
import { createSlice, type PayloadAction } from "@reduxjs/toolkit";

export interface AuthState {
  user: AuthUser | null;
  accessToken: string | null;
  hydrated: boolean;
}

const initialState: AuthState = {
  user: null,
  accessToken: null,
  hydrated: false,
};

const authSlice = createSlice({
  name: "auth",
  initialState,
  reducers: {
    setSession(state, action: PayloadAction<AuthSessionResponse>) {
      state.user = action.payload.user;
      state.accessToken = action.payload.accessToken;
      state.hydrated = true;
    },
    clearSession(state) {
      state.user = null;
      state.accessToken = null;
      state.hydrated = true;
    },
    markAuthHydrated(state) {
      state.hydrated = true;
    },
  },
});

export const { setSession, clearSession, markAuthHydrated } = authSlice.actions;
export default authSlice.reducer;
