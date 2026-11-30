import type { LandownerPropertySeed, LandownerUser, RegenProject, UserEntitlement } from "./types";

const API_BASE = "/rainforest/app/api";
// Shares the exact same localStorage keys as Canopy (/permaculture/app) alongside the shared HttpOnly cookie!
const TOKEN_KEY = "canopy:authToken";
const USER_KEY = "canopy:authUser";

function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function saveClientSession(token: string | null, user: LandownerUser | null) {
  try {
    if (token && user) {
      localStorage.setItem(TOKEN_KEY, token);
      localStorage.setItem(USER_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
      localStorage.removeItem("canopy_auth_token");
      localStorage.removeItem("canopy_auth_user");
    }
  } catch {
    /* ignore */
  }
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, {
    credentials: "include",
    ...init,
    headers: { ...headers, ...(init?.headers as Record<string, string> | undefined) },
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

export const api = {
  me: () =>
    req<{
      authenticated: boolean;
      token?: string;
      user: LandownerUser | null;
      entitlement?: UserEntitlement | null;
      property?: LandownerPropertySeed | null;
    }>("/auth/me"),
  login: async (email: string, password: string) => {
    const res = await req<{
      token: string;
      user: LandownerUser;
      entitlement?: UserEntitlement | null;
      property?: LandownerPropertySeed | null;
    }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    saveClientSession(res.token, res.user);
    return res;
  },
  register: async (name: string, email: string, password: string) => {
    const res = await req<{ token: string; user: LandownerUser }>("/auth/register", {
      method: "POST",
      body: JSON.stringify({ name, email, password }),
    });
    saveClientSession(res.token, res.user);
    return res;
  },
  logout: async () => {
    await req<{ ok: boolean }>("/auth/logout", { method: "POST" }).catch(() => {});
    saveClientSession(null, null);
  },
  forgot: (email: string) =>
    req<{ ok: boolean; message?: string }>("/auth/forgot", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),
  reset: async (token: string, password: string) => {
    const res = await req<{ token: string; user: LandownerUser }>("/auth/reset", {
      method: "POST",
      body: JSON.stringify({ token, password }),
    });
    saveClientSession(res.token, res.user);
    return res;
  },

  listProjects: () => req<{ projects: RegenProject[] }>("/projects"),
  saveProject: (project: RegenProject) =>
    req<{ ok: boolean; id: string; updatedAt: string }>(`/projects/${encodeURIComponent(project.id)}`, {
      method: "PUT",
      body: JSON.stringify(project),
    }),
  deleteProject: (id: string) => req<{ ok: boolean }>(`/projects/${encodeURIComponent(id)}`, { method: "DELETE" }),

  lookupLotDp: (query: string) =>
    req<{ ok: boolean; lotDp: string; center: [number, number]; polygon: Array<[number, number]> }>(
      `/spatial/lot?q=${encodeURIComponent(query)}`,
    ),
  lookupElevation: (lat: number, lng: number) =>
    req<{ elevationM: number }>(`/spatial/elevation?lat=${lat}&lng=${lng}`),
};
