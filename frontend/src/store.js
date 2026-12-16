import { configureStore, createSlice } from '@reduxjs/toolkit';

// Le JWT est conservé dans un cookie httpOnly : JavaScript ne peut pas le lire.
// Redux ne conserve que les informations publiques nécessaires à l'interface.
const authSlice = createSlice({
  name: 'auth',
  initialState: { user: null, token: null },
  reducers: {
    setCredentials(state, action) {
      state.user = action.payload.user;
      state.token = null;
    },
    clearCredentials(state) {
      state.user = null;
      state.token = null;
    },
    setUser(state, action) {
      state.user = action.payload;
      state.token = null;
    },
  },
});

export const { setCredentials, clearCredentials, setUser } = authSlice.actions;
export const store = configureStore({ reducer: { auth: authSlice.reducer } });
export const isAuthenticated = () => Boolean(store.getState().auth.user);
export const whoIsAuthenticated = () => isAuthenticated() ? store.getState().auth.user.fullName : 'Mon Compte';
