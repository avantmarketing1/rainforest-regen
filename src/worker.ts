import { Hono } from "hono";
import { sendEmailViaSes } from "./ses";

export interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  SITE_URL?: string;
  BASE_PATH?: string;
  AWS_ACCESS_KEY_ID?: string;
  AWS_SECRET_ACCESS_KEY?: string;
  AWS_REGION?: string;
  MAIL_FROM_EMAIL?: string;
  MAIL_FROM_NAME?: string;
}

const BASE = "/rainforest/app";
export const SHARED_LANDOWNER_COOKIE = "ftf_landowner_session";
const SESSION_DAYS = 90;
const SESSION_MAX_AGE = SESSION_DAYS * 86400;

const app = new Hono<{ Bindings: Env }>();

// ── CRYPTO & AUTH HELPERS (100% compatible with Canopy /permaculture/app!) ───
function toHex(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function randomHex(bytes = 24): string {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return toHex(arr);
}

async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return toHex(digest);
}

/** Matches Canopy permaculture-app PBKDF2-SHA256 (100k iterations, UTF-8 hex salt, 256-bit key). */
async function hashPassword(password: string, salt: string): Promise<string> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: enc.encode(salt), iterations: 100_000, hash: "SHA-256" },
    keyMaterial,
    256,
  );
  return toHex(bits);
}

function constantTimeEqualHex(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  const enc = new TextEncoder();
  const ba = enc.encode(a);
  const bb = enc.encode(b);
  let diff = 0;
  for (let i = 0; i < ba.length; i++) diff |= ba[i] ^ bb[i];
  return diff === 0;
}

type AccessTier = "big_scrub_free" | "grandfathered_free" | "admin_override" | "active_sub" | "trial" | "expired";

interface UserEntitlement {
  allowed: boolean;
  tier: AccessTier;
  label: string;
  emailVerified: boolean;
  onboardingComplete: boolean;
  isBigScrubFree: boolean;
  distanceKm: number | null;
  trialDaysLeft: number | null;
  trialEndsAt: string | null;
  subscriptionStatus: string;
  currentPeriodEnd: string | null;
  canManageBilling: boolean;
}

interface LandownerPropertySeed {
  address: string;
  lat: number | null;
  lng: number | null;
  lotDp: string;
}

function extractCookie(cookieHeader: string | null | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return null;
}

function buildSharedCookie(token: string, isHttps: boolean): string {
  const attrs = [
    `${SHARED_LANDOWNER_COOKIE}=${encodeURIComponent(token)}`,
    "Path=/",
    `Max-Age=${SESSION_MAX_AGE}`,
    "HttpOnly",
    "SameSite=Lax",
  ];
  if (isHttps) attrs.push("Secure");
  return attrs.join("; ");
}

function buildClearCookie(isHttps: boolean): string {
  const attrs = [`${SHARED_LANDOWNER_COOKIE}=`, "Path=/", "Max-Age=0", "HttpOnly", "SameSite=Lax"];
  if (isHttps) attrs.push("Secure");
  return attrs.join("; ");
}

let schemaReady = false;
async function ensureSchema(db: D1Database) {
  if (schemaReady) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, password_hash TEXT NOT NULL, salt TEXT NOT NULL, created_at TEXT NOT NULL)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires_at TEXT NOT NULL, created_at TEXT NOT NULL)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS password_resets (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires_at TEXT NOT NULL, used_at TEXT, created_at TEXT NOT NULL)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS regen_projects (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, name TEXT NOT NULL, lot_dp TEXT NOT NULL DEFAULT '', lga TEXT NOT NULL DEFAULT 'Lismore City', address TEXT NOT NULL DEFAULT '', center_lat REAL NOT NULL DEFAULT -28.765, center_lng REAL NOT NULL DEFAULT 153.285, data_json TEXT NOT NULL, updated_at TEXT NOT NULL, created_at TEXT NOT NULL)`),
    db.prepare(
      `CREATE TABLE IF NOT EXISTS landowner_profiles (
        user_id TEXT PRIMARY KEY,
        first_name TEXT NOT NULL DEFAULT '',
        email_verified_at TEXT,
        onboarding_completed_at TEXT,
        address TEXT NOT NULL DEFAULT '',
        lat REAL,
        lng REAL,
        lot_dp TEXT NOT NULL DEFAULT '',
        boundary_rings_json TEXT NOT NULL DEFAULT '[]',
        mapped_creeks_json TEXT NOT NULL DEFAULT '[]',
        area_ha REAL NOT NULL DEFAULT 0,
        distance_big_scrub_km REAL,
        access_tier TEXT NOT NULL DEFAULT 'trial',
        trial_starts_at TEXT,
        trial_ends_at TEXT,
        stripe_customer_id TEXT NOT NULL DEFAULT '',
        stripe_subscription_id TEXT NOT NULL DEFAULT '',
        subscription_status TEXT NOT NULL DEFAULT 'none',
        current_period_end TEXT,
        admin_note TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      )`,
    ),
    db.prepare(
      `CREATE TABLE IF NOT EXISTS auth_rate_limits (
        bucket_key TEXT PRIMARY KEY,
        attempts INTEGER NOT NULL DEFAULT 0,
        reset_at INTEGER NOT NULL
      )`,
    ),
  ]);
  schemaReady = true;
}

function getClientIp(req: Request): string {
  return req.headers.get("CF-Connecting-IP") || req.headers.get("X-Forwarded-For")?.split(",")[0]?.trim() || "unknown";
}

async function checkPersistentRateLimit(
  db: D1Database,
  bucketKey: string,
  maxAttempts: number,
  windowMs: number,
): Promise<{ allowed: boolean; retryAfterSec: number }> {
  const now = Date.now();
  const row = await db
    .prepare("SELECT attempts, reset_at FROM auth_rate_limits WHERE bucket_key = ?")
    .bind(bucketKey)
    .first<{ attempts: number; reset_at: number }>();
  if (!row || row.reset_at <= now) {
    await db
      .prepare(
        `INSERT INTO auth_rate_limits (bucket_key, attempts, reset_at) VALUES (?, 1, ?)
         ON CONFLICT(bucket_key) DO UPDATE SET attempts = 1, reset_at = excluded.reset_at`,
      )
      .bind(bucketKey, now + windowMs)
      .run();
    return { allowed: true, retryAfterSec: 0 };
  }
  if (row.attempts >= maxAttempts) {
    return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((row.reset_at - now) / 1000)) };
  }
  await db.prepare("UPDATE auth_rate_limits SET attempts = attempts + 1 WHERE bucket_key = ?").bind(bucketKey).run();
  return { allowed: true, retryAfterSec: 0 };
}

function getSessionToken(req: Request): string | null {
  const cookieToken = extractCookie(req.headers.get("cookie"), SHARED_LANDOWNER_COOKIE);
  if (cookieToken) return cookieToken;
  const auth = req.headers.get("Authorization") || "";
  if (auth.startsWith("Bearer ")) {
    const t = auth.slice(7).trim();
    if (t) return t;
  }
  return null;
}

function getAllSessionTokens(req: Request): string[] {
  const tokens = new Set<string>();
  const cookieToken = extractCookie(req.headers.get("cookie"), SHARED_LANDOWNER_COOKIE);
  if (cookieToken) tokens.add(cookieToken);
  const auth = req.headers.get("Authorization") || "";
  if (auth.startsWith("Bearer ")) {
    const t = auth.slice(7).trim();
    if (t) tokens.add(t);
  }
  return Array.from(tokens);
}

async function requireUser(req: Request, db: D1Database): Promise<{ id: string; email: string; name: string; token: string } | null> {
  const token = getSessionToken(req);
  if (!token) return null;
  await ensureSchema(db);
  const tokenHash = await sha256Hex(token);
  const row = await db
    .prepare(
      `SELECT u.id, u.email, u.name, s.expires_at
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? LIMIT 1`,
    )
    .bind(tokenHash)
    .first<{ id: string; email: string; name: string; expires_at: string }>();
  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    await db.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(tokenHash).run();
    return null;
  }
  return { id: row.id, email: row.email, name: row.name, token };
}

async function createSession(db: D1Database, userId: string): Promise<string> {
  const token = randomHex(32);
  const tokenHash = await sha256Hex(token);
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_MAX_AGE * 1000);
  await db
    .prepare("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)")
    .bind(tokenHash, userId, expires.toISOString(), now.toISOString())
    .run();
  return token;
}

app.onError((err, c) => {
  const msg = err instanceof Error ? err.message : String(err);
  if (c.req.path.includes("/api/")) return c.json({ error: msg || "Server error" }, 500);
  return c.text(`Error: ${msg}`, 500);
});

app.use("*", async (c, next) => {
  await next();
  const url = new URL(c.req.url);
  c.header("X-Content-Type-Options", "nosniff");
  c.header("Referrer-Policy", "strict-origin-when-cross-origin");
  if (url.protocol === "https:") c.header("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
});

// ── HEALTH ───────────────────────────────────────────────────────────────────
app.get(`${BASE}/api/health`, (c) =>
  c.json({ ok: true, app: "fieldtoforest-rainforest", basePath: BASE, dbBound: Boolean(c.env.DB) }),
);

async function getUserEntitlementAndProperty(
  db: D1Database,
  userId: string,
  name = "",
): Promise<{ entitlement: UserEntitlement; property: LandownerPropertySeed | null }> {
  await ensureSchema(db);
  const p = await db
    .prepare(
      `SELECT user_id, first_name, email_verified_at, onboarding_completed_at, address, lat, lng, lot_dp,
              distance_big_scrub_km, access_tier, trial_ends_at, stripe_customer_id, subscription_status, current_period_end
       FROM landowner_profiles WHERE user_id = ? LIMIT 1`,
    )
    .bind(userId)
    .first<{
      user_id: string;
      first_name: string;
      email_verified_at: string | null;
      onboarding_completed_at: string | null;
      address: string;
      lat: number | null;
      lng: number | null;
      lot_dp: string;
      distance_big_scrub_km: number | null;
      access_tier: AccessTier;
      trial_ends_at: string | null;
      stripe_customer_id: string;
      subscription_status: string;
      current_period_end: string | null;
    }>();

  if (!p) {
    return {
      entitlement: {
        allowed: false,
        tier: "trial",
        label: "Complete Setup at fieldtoforestfarm.com.au",
        emailVerified: false,
        onboardingComplete: false,
        isBigScrubFree: false,
        distanceKm: null,
        trialDaysLeft: null,
        trialEndsAt: null,
        subscriptionStatus: "none",
        currentPeriodEnd: null,
        canManageBilling: false,
      },
      property: null,
    };
  }

  const property: LandownerPropertySeed | null =
    p.lat != null && p.lng != null
      ? { address: p.address || "", lat: p.lat, lng: p.lng, lotDp: p.lot_dp || "" }
      : null;

  const emailVerified = Boolean(p.email_verified_at);
  const onboardingComplete = Boolean(p.onboarding_completed_at);
  const distanceKm = typeof p.distance_big_scrub_km === "number" ? Number(p.distance_big_scrub_km.toFixed(1)) : null;
  const canManageBilling = Boolean(p.stripe_customer_id);

  if (p.access_tier === "big_scrub_free" || p.access_tier === "grandfathered_free" || p.access_tier === "admin_override") {
    return {
      entitlement: {
        allowed: emailVerified && onboardingComplete,
        tier: p.access_tier,
        label:
          p.access_tier === "big_scrub_free"
            ? "Northern Rivers NSW · Free Access"
            : p.access_tier === "grandfathered_free"
              ? "Founding Member · Free Access"
              : "Complimentary Access",
        emailVerified,
        onboardingComplete,
        isBigScrubFree: p.access_tier === "big_scrub_free",
        distanceKm,
        trialDaysLeft: null,
        trialEndsAt: null,
        subscriptionStatus: p.subscription_status || "none",
        currentPeriodEnd: p.current_period_end,
        canManageBilling,
      },
      property,
    };
  }

  if (p.access_tier === "active_sub" || p.subscription_status === "active" || p.subscription_status === "trialing_paid") {
    return {
      entitlement: {
        allowed: emailVerified && onboardingComplete,
        tier: "active_sub",
        label: "Active Subscription ($20/mo)",
        emailVerified,
        onboardingComplete,
        isBigScrubFree: false,
        distanceKm,
        trialDaysLeft: null,
        trialEndsAt: p.trial_ends_at,
        subscriptionStatus: p.subscription_status || "active",
        currentPeriodEnd: p.current_period_end,
        canManageBilling: true,
      },
      property,
    };
  }

  if (p.access_tier === "trial" && p.trial_ends_at) {
    const msLeft = new Date(p.trial_ends_at).getTime() - Date.now();
    if (msLeft > 0) {
      const daysLeft = Math.max(1, Math.ceil(msLeft / 86_400_000));
      return {
        entitlement: {
          allowed: emailVerified && onboardingComplete,
          tier: "trial",
          label: `Free Trial (${daysLeft}d left)`,
          emailVerified,
          onboardingComplete,
          isBigScrubFree: false,
          distanceKm,
          trialDaysLeft: daysLeft,
          trialEndsAt: p.trial_ends_at,
          subscriptionStatus: p.subscription_status || "trialing",
          currentPeriodEnd: p.current_period_end,
          canManageBilling,
        },
        property,
      };
    }
  }

  return {
    entitlement: {
      allowed: false,
      tier: "expired",
      label: "Trial Ended · Subscribe ($20/mo)",
      emailVerified,
      onboardingComplete,
      isBigScrubFree: false,
      distanceKm,
      trialDaysLeft: 0,
      trialEndsAt: p.trial_ends_at,
      subscriptionStatus: p.subscription_status || "none",
      currentPeriodEnd: p.current_period_end,
      canManageBilling,
    },
    property,
  };
}

// ── UNIFIED LANDOWNER AUTH ROUTES ────────────────────────────────────────────
app.get(`${BASE}/api/auth/me`, async (c) => {
  if (!c.env.DB) return c.json({ error: "Database not configured." }, 503);
  const user = await requireUser(c.req.raw, c.env.DB);
  if (!user) return c.json({ authenticated: false, user: null, entitlement: null, property: null }, 200);
  const { entitlement, property } = await getUserEntitlementAndProperty(c.env.DB, user.id, user.name);
  return c.json({
    authenticated: true,
    token: user.token,
    user: { id: user.id, email: user.email, name: user.name },
    entitlement,
    property,
  });
});

app.post(`${BASE}/api/auth/register`, async (c) => {
  return c.json(
    {
      error: "New accounts are created on fieldtoforestfarm.com.au/signup so we can verify your email and set up your property.",
      signupUrl: "/signup?next=/rainforest/app",
    },
    403,
  );
});

app.post(`${BASE}/api/auth/login`, async (c) => {
  if (!c.env.DB) return c.json({ error: "Database not configured." }, 503);
  await ensureSchema(c.env.DB);
  const body = (await c.req.json().catch(() => ({}))) as { email?: string; password?: string };
  const email = (body.email || "").trim().toLowerCase();
  const password = body.password || "";
  if (!email || !password) return c.json({ error: "Email and password are required." }, 400);

  const rl = await checkPersistentRateLimit(c.env.DB, `regen_login:${getClientIp(c.req.raw)}:${email}`, 10, 15 * 60_000);
  if (!rl.allowed) {
    c.header("Retry-After", String(rl.retryAfterSec));
    return c.json({ error: `Too many sign-in attempts. Please wait ${rl.retryAfterSec}s.` }, 429);
  }

  const user = await c.env.DB.prepare("SELECT id, email, name, password_hash, salt FROM users WHERE email = ? LIMIT 1")
    .bind(email)
    .first<{ id: string; email: string; name: string; password_hash: string; salt: string }>();
  if (!user) return c.json({ error: "Incorrect email or password." }, 401);

  const candidate = await hashPassword(password, user.salt);
  if (!constantTimeEqualHex(candidate, user.password_hash)) return c.json({ error: "Incorrect email or password." }, 401);

  const token = await createSession(c.env.DB, user.id);
  const { entitlement, property } = await getUserEntitlementAndProperty(c.env.DB, user.id, user.name);
  const isHttps = new URL(c.req.url).protocol === "https:";
  c.header("Set-Cookie", buildSharedCookie(token, isHttps));
  return c.json({ token, user: { id: user.id, email: user.email, name: user.name }, entitlement, property });
});

app.post(`${BASE}/api/auth/logout`, async (c) => {
  const tokens = getAllSessionTokens(c.req.raw);
  if (tokens.length > 0 && c.env.DB) {
    for (const token of tokens) {
      const tokenHash = await sha256Hex(token);
      await c.env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(tokenHash).run().catch(() => {});
    }
  }
  const isHttps = new URL(c.req.url).protocol === "https:";
  c.header("Set-Cookie", buildClearCookie(isHttps));
  return c.json({ ok: true });
});

app.post(`${BASE}/api/auth/forgot`, async (c) => {
  if (!c.env.DB) return c.json({ error: "Database not configured." }, 503);
  await ensureSchema(c.env.DB);
  const body = (await c.req.json().catch(() => ({}))) as { email?: string };
  const email = (body.email || "").trim().toLowerCase();
  if (!email || !email.includes("@")) return c.json({ error: "Please enter a valid email address." }, 400);
  const rl = await checkPersistentRateLimit(c.env.DB, `regen_forgot:${getClientIp(c.req.raw)}:${email}`, 5, 15 * 60_000);
  if (!rl.allowed) {
    c.header("Retry-After", String(rl.retryAfterSec));
    return c.json({ error: "Too many reset requests. Please wait a few minutes and try again." }, 429);
  }
  if (!c.env.AWS_ACCESS_KEY_ID || !c.env.AWS_SECRET_ACCESS_KEY) {
    return c.json({ error: "Password reset email is not configured on this Worker yet." }, 503);
  }

  const genericOk = {
    ok: true,
    message: "If an account exists for that email, a password reset link has been sent (valid for 60 minutes).",
  };
  const user = await c.env.DB.prepare("SELECT id, email, name FROM users WHERE email = ? LIMIT 1")
    .bind(email)
    .first<{ id: string; email: string; name: string }>();
  if (!user) return c.json(genericOk);

  const token = randomHex(24);
  const tokenHash = await sha256Hex(token);
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 60 * 60_000).toISOString();

  await c.env.DB.prepare("INSERT INTO password_resets (token_hash, user_id, expires_at, used_at, created_at) VALUES (?, ?, ?, NULL, ?)")
    .bind(tokenHash, user.id, expiresAt, now)
    .run();

  const origin = (c.env.SITE_URL || "https://fieldtoforestfarm.com.au").replace(/\/+$/, "");
  const resetUrl = `${origin}${BASE}?reset=${encodeURIComponent(token)}`;
  const fromEmail = c.env.MAIL_FROM_EMAIL || "hello@fieldtoforestfarm.com.au";
  const fromName = c.env.MAIL_FROM_NAME || "Field to Forest Farm";

  await sendEmailViaSes(
    {
      accessKeyId: c.env.AWS_ACCESS_KEY_ID,
      secretAccessKey: c.env.AWS_SECRET_ACCESS_KEY,
      region: c.env.AWS_REGION || "ap-southeast-2",
    },
    {
      fromEmail,
      fromName,
      toEmail: user.email,
      replyTo: fromEmail,
      subject: "Reset your Field to Forest Landowner Account password",
      text: `Hi ${user.name || "there"},\n\nClick below to reset your Field to Forest Landowner Account password (works for Canopy & Big Scrub Rainforest Regen):\n${resetUrl}\n\nExpires in 60 minutes.\n— Field to Forest Farm`,
      html: `<div style="font-family:Georgia,serif;max-width:560px;background:#fbf8f2;padding:28px;border-radius:16px;color:#22211d;"><h2 style="color:#1f3a2e;margin-top:0;">Reset your Field to Forest password</h2><p style="font-family:Arial,sans-serif;font-size:15px;">Hi ${user.name || "there"}, click below to choose a new password for your unified Field to Forest Landowner Account (Canopy &amp; Rainforest Regen):</p><p style="margin:22px 0;"><a href="${resetUrl}" style="display:inline-block;background:#1f3a2e;color:#fbf8f2;padding:12px 22px;border-radius:999px;text-decoration:none;font-family:Arial,sans-serif;font-weight:600;">Choose New Password →</a></p><p style="font-family:Arial,sans-serif;font-size:12px;color:#6e6a60;">Expires in 60 minutes. Link: ${resetUrl}</p></div>`,
    },
  );
  return c.json(genericOk);
});

app.post(`${BASE}/api/auth/reset`, async (c) => {
  if (!c.env.DB) return c.json({ error: "Database not configured." }, 503);
  await ensureSchema(c.env.DB);
  const body = (await c.req.json().catch(() => ({}))) as { token?: string; password?: string };
  const token = (body.token || "").trim();
  const password = body.password || "";
  if (!token || password.length < 6) return c.json({ error: "Valid reset link and 6+ char password required." }, 400);

  const tokenHash = await sha256Hex(token);
  const row = await c.env.DB.prepare("SELECT user_id, expires_at, used_at FROM password_resets WHERE token_hash = ? LIMIT 1")
    .bind(tokenHash)
    .first<{ user_id: string; expires_at: string; used_at: string | null }>();
  if (!row || row.used_at || new Date(row.expires_at).getTime() < Date.now()) {
    return c.json({ error: "This password reset link is invalid or has expired." }, 400);
  }

  const salt = randomHex(16);
  const hash = await hashPassword(password, salt);
  const now = new Date().toISOString();
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE users SET password_hash = ?, salt = ? WHERE id = ?").bind(hash, salt, row.user_id),
    c.env.DB.prepare("UPDATE password_resets SET used_at = ? WHERE token_hash = ?").bind(now, tokenHash),
    c.env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(row.user_id),
  ]);

  const user = await c.env.DB.prepare("SELECT id, email, name FROM users WHERE id = ? LIMIT 1")
    .bind(row.user_id)
    .first<{ id: string; email: string; name: string }>();
  if (!user) return c.json({ error: "Account not found." }, 404);

  const sessionToken = await createSession(c.env.DB, user.id);
  const isHttps = new URL(c.req.url).protocol === "https:";
  c.header("Set-Cookie", buildSharedCookie(sessionToken, isHttps));
  return c.json({ token: sessionToken, user });
});

// ── RAINFOREST REGEN PROJECTS CLOUD SYNC ─────────────────────────────────────
app.get(`${BASE}/api/projects`, async (c) => {
  if (!c.env.DB) return c.json({ error: "Database not configured." }, 503);
  const user = await requireUser(c.req.raw, c.env.DB);
  if (!user) return c.json({ error: "Sign in required." }, 401);

  const { results } = await c.env.DB.prepare(
    "SELECT id, name, lot_dp, lga, address, center_lat, center_lng, data_json, updated_at, created_at FROM regen_projects WHERE user_id = ? ORDER BY updated_at DESC",
  )
    .bind(user.id)
    .all<{
      id: string;
      name: string;
      lot_dp: string;
      lga: string;
      address: string;
      center_lat: number;
      center_lng: number;
      data_json: string;
      updated_at: string;
      created_at: string;
    }>();

  const projects = results.map((r) => {
    try {
      return JSON.parse(r.data_json);
    } catch {
      return {
        id: r.id,
        name: r.name,
        lotDp: r.lot_dp,
        lga: r.lga,
        address: r.address,
        ownerName: user.name,
        centerLat: r.center_lat,
        centerLng: r.center_lng,
        zones: [],
        notes: "",
        updatedAt: r.updated_at,
      };
    }
  });
  return c.json({ projects });
});

app.put(`${BASE}/api/projects/:id`, async (c) => {
  if (!c.env.DB) return c.json({ error: "Database not configured." }, 503);
  const user = await requireUser(c.req.raw, c.env.DB);
  if (!user) return c.json({ error: "Sign in required." }, 401);

  const id = c.req.param("id");
  const proj = (await c.req.json()) as {
    name?: string;
    lotDp?: string;
    lga?: string;
    address?: string;
    centerLat?: number;
    centerLng?: number;
    zones?: unknown[];
    notes?: string;
  };
  const now = new Date().toISOString();
  const fullJson = JSON.stringify({ ...proj, id, updatedAt: now });

  const existing = await c.env.DB.prepare("SELECT user_id FROM regen_projects WHERE id = ? LIMIT 1")
    .bind(id)
    .first<{ user_id: string }>();
  if (existing && existing.user_id !== user.id) {
    return c.json({ error: "Forbidden" }, 403);
  }

  await c.env.DB.prepare(
    `INSERT INTO regen_projects (id, user_id, name, lot_dp, lga, address, center_lat, center_lng, data_json, updated_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       lot_dp = excluded.lot_dp,
       lga = excluded.lga,
       address = excluded.address,
       center_lat = excluded.center_lat,
       center_lng = excluded.center_lng,
       data_json = excluded.data_json,
       updated_at = excluded.updated_at`,
  )
    .bind(
      id,
      user.id,
      String(proj.name || "Big Scrub Regen Plan").slice(0, 120),
      String(proj.lotDp || "").slice(0, 60),
      String(proj.lga || "Lismore City").slice(0, 80),
      String(proj.address || "").slice(0, 180),
      Number(proj.centerLat || -28.765),
      Number(proj.centerLng || 153.285),
      fullJson,
      now,
      now,
    )
    .run();

  return c.json({ ok: true, id, updatedAt: now });
});

app.delete(`${BASE}/api/projects/:id`, async (c) => {
  if (!c.env.DB) return c.json({ error: "Database not configured." }, 503);
  const user = await requireUser(c.req.raw, c.env.DB);
  if (!user) return c.json({ error: "Sign in required." }, 401);
  await c.env.DB.prepare("DELETE FROM regen_projects WHERE id = ? AND user_id = ?").bind(c.req.param("id"), user.id).run();
  return c.json({ ok: true });
});

// ── FREE NSW SPATIAL SERVICES LOT/DP & ELEVATION PROXY ───────────────────────
app.get(`${BASE}/api/spatial/lot`, async (c) => {
  const q = (c.req.query("q") || "").trim().toUpperCase();
  const m = q.match(/(?:LOT\s*)?(\d+)(?:\s*\/\s*(?:SEC\s*)?([A-Z0-9]+))?\s*(?:\/|\s+)?(DP|SP)\s*(\d+)/i);
  if (!m) {
    return c.json({ error: "Enter a NSW Lot/DP like 'Lot 12 DP 755684' or '12/DP755684'." }, 400);
  }
  const lot = m[1];
  const planType = m[3].toUpperCase();
  const planNum = m[4];
  const lotIdString = `${lot}//${planType}${planNum}`;

  const url =
    "https://maps.six.nsw.gov.au/arcgis/rest/services/public/NSW_Cadastre/MapServer/9/query?" +
    new URLSearchParams({
      where: `lotidstring='${lotIdString}' OR (lotnumber='${lot}' AND planlabel='${planType}${planNum}')`,
      outFields: "lotidstring,lotnumber,planlabel,cadid",
      outSR: "4326",
      f: "json",
    }).toString();

  const res = await fetch(url);
  if (!res.ok) return c.json({ error: "NSW Cadastre service temporarily unavailable." }, 502);
  const data = (await res.json()) as {
    features?: Array<{
      attributes?: { lotidstring?: string; lotnumber?: string; planlabel?: string };
      geometry?: { rings?: number[][][] };
    }>;
  };
  const feat = data.features?.[0];
  const rings = feat?.geometry?.rings?.[0];
  if (!rings || rings.length < 3) {
    return c.json({ error: `Parcel ${lot}/${planType}${planNum} not found in NSW Cadastre.` }, 404);
  }
  const coords = rings.map(([lng, lat]) => [lat, lng] as [number, number]);
  const avgLat = coords.reduce((a, p) => a + p[0], 0) / coords.length;
  const avgLng = coords.reduce((a, p) => a + p[1], 0) / coords.length;
  return c.json({
    ok: true,
    lotDp: `Lot ${lot} ${planType}${planNum}`,
    center: [Number(avgLat.toFixed(6)), Number(avgLng.toFixed(6))],
    polygon: coords,
  });
});

app.get(`${BASE}/api/spatial/elevation`, async (c) => {
  const lat = Number(c.req.query("lat"));
  const lng = Number(c.req.query("lng"));
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return c.json({ elevationM: 120 });
  try {
    const res = await fetch(`https://api.open-meteo.com/v1/elevation?latitude=${lat}&longitude=${lng}`);
    const data = (await res.json()) as { elevation?: number[] };
    const elev = Math.max(0, Math.round(data.elevation?.[0] ?? 120));
    return c.json({ elevationM: elev });
  } catch {
    return c.json({ elevationM: 120 });
  }
});

// Same-origin satellite tile proxy for crisp CORS-safe PDF map rendering (cached at Cloudflare edge)
app.get(`${BASE}/api/map-tile/:z/:x/:y`, async (c) => {
  const z = Number(c.req.param("z"));
  const x = Number(c.req.param("x"));
  const y = Number(c.req.param("y"));
  if (!Number.isInteger(z) || !Number.isInteger(x) || !Number.isInteger(y) || z < 1 || z > 19 || x < 0 || y < 0) {
    return c.text("Invalid tile coordinates", 400);
  }
  const upstream = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
  const resp = await fetch(upstream, {
    headers: { "User-Agent": "FieldToForestFarm-RegenPlanner/1.0" },
    cf: { cacheTtl: 86400, cacheEverything: true } as RequestInitCfProperties,
  });
  if (!resp.ok) return c.text("Tile unavailable", 502);
  return new Response(resp.body, {
    status: 200,
    headers: {
      "Content-Type": resp.headers.get("Content-Type") || "image/jpeg",
      "Cache-Control": "public, max-age=86400",
    },
  });
});

// ── STATIC SPA SERVING AT /rainforest/app* ───────────────────────────────────
app.get("/", (c) => c.redirect(`${BASE}/`, 302));

app.all("*", async (c) => {
  const url = new URL(c.req.url);
  let assetPath = url.pathname;
  if (assetPath === BASE || assetPath === `${BASE}/`) {
    assetPath = "/";
  } else if (assetPath.startsWith(`${BASE}/`)) {
    assetPath = assetPath.slice(BASE.length) || "/";
  }
  const assetUrl = new URL(assetPath + url.search, url.origin);
  let res = await c.env.ASSETS.fetch(new Request(assetUrl.toString(), c.req.raw));
  if (res.status === 404 && !assetPath.includes(".")) {
    res = await c.env.ASSETS.fetch(new Request(new URL("/", url.origin).toString(), c.req.raw));
  }
  return res;
});

export default app;
