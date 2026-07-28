import { z } from "zod";

type JwtKey = { kid: string; publicKey: string; privateKey?: string };

function jwtKeys(value: string): JwtKey[] | null {
  try {
    const keys: unknown = JSON.parse(value);
    if (
      Array.isArray(keys) &&
      keys.length > 0 &&
      keys.every(
        (key) =>
          typeof key === "object" &&
          key !== null &&
          typeof key.kid === "string" &&
          key.kid.length > 0 &&
          typeof key.publicKey === "string" &&
          key.publicKey.length > 0 &&
          (!("privateKey" in key) ||
            (typeof key.privateKey === "string" &&
              key.privateKey.length > 0)),
      ) &&
      new Set(keys.map((key) => key.kid)).size === keys.length
    ) {
      return keys as JwtKey[];
    }
    return null;
  } catch {
    return null;
  }
}

const productionEnvSchema = z
  .object({
    APP_URL: z.url(),
    DATABASE_URL: z.string().min(1),
    DIRECT_DATABASE_URL: z.string().min(1),
    REDIS_URL: z.url(),
    AUTH_JWT_KEYS: z
      .string()
      .min(1)
      .refine(
        (value) => Boolean(jwtKeys(value)),
        "Expected a JSON array of ES256 key objects.",
      ),
    AUTH_JWT_ACTIVE_KID: z.string().min(1),
    AUTH_JWT_ISSUER: z.string().min(1),
    AUTH_JWT_AUDIENCE: z.string().min(1),
    AUTH_APP_URL: z.url(),
    AUTH_TRUSTED_ORIGINS: z.string().refine(
      (value) =>
        value
          .split(",")
          .filter(Boolean)
          .every((origin) => URL.canParse(origin.trim())),
      "Expected a comma-separated list of origins.",
    ),
    AUTH_TOTP_ENCRYPTION_KEY: z
      .string()
      .regex(/^[A-Za-z0-9_-]{43}$/, "Expected 32 base64url-encoded bytes."),
    COOKIE_SIGNING_SECRET: z.string().min(32),
    DEVICE_ENCRYPTION_KEY: z.string().min(32),
    CRON_SECRET: z.string().min(32),
    GOOGLE_CLIENT_ID: z.string().min(1),
    GOOGLE_CLIENT_SECRET: z.string().min(1),
    GOOGLE_REDIRECT_URI: z.url(),
    RESEND_API_KEY: z.string().min(1),
    EMAIL_FROM: z.string().min(3),
    R2_ACCOUNT_ID: z.string().min(1),
    R2_ACCESS_KEY_ID: z.string().min(1),
    R2_SECRET_ACCESS_KEY: z.string().min(1),
    R2_BUCKET: z.string().min(1),
    R2_PUBLIC_URL: z.url(),
    SENTRY_DSN: z.url(),
  })
  .superRefine((env, context) => {
    const keys = jwtKeys(env.AUTH_JWT_KEYS);
    if (!keys) return;
    if (
      !keys.some(
        ({ kid, privateKey }) =>
          kid === env.AUTH_JWT_ACTIVE_KID && Boolean(privateKey),
      )
    ) {
      context.addIssue({
        code: "custom",
        path: ["AUTH_JWT_ACTIVE_KID"],
        message: "Must identify a JWT key with a privateKey.",
      });
    }
  });

export function validateProductionEnv(
  source: Record<string, string | undefined> = process.env,
) {
  return productionEnvSchema.parse(source);
}
