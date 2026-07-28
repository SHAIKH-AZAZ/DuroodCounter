import { randomUUID } from "node:crypto";

import {
  exportJWK,
  importPKCS8,
  importSPKI,
  jwtVerify,
  SignJWT,
} from "jose";

import { ROLES, type Role } from "./types";

const ACCESS_TOKEN_SECONDS = 10 * 60;

type ConfiguredKey = {
  kid: string;
  publicKey: string;
  privateKey?: string;
};

type LoadedKey = {
  kid: string;
  publicKey: CryptoKey;
  privateKey?: CryptoKey;
};

export type AccessClaims = {
  sub: string;
  sid: string;
  jti: string;
  role: Role;
  verified: boolean;
  mfa: boolean;
  exp: number;
};

export class InvalidAccessTokenError extends Error {}

let cached:
  | { fingerprint: string; value: Promise<readonly LoadedKey[]> }
  | undefined;

function issuer() {
  return process.env.AUTH_JWT_ISSUER ?? "global-durood-network";
}

function audience() {
  return process.env.AUTH_JWT_AUDIENCE ?? "global-durood-api";
}

function normalizePem(value: string) {
  return value.replaceAll("\\n", "\n");
}

function configuredKeys(): ConfiguredKey[] {
  const raw = process.env.AUTH_JWT_KEYS;
  if (!raw) {
    throw new Error("AUTH_JWT_KEYS is required for authentication.");
  }

  const parsed: unknown = JSON.parse(raw);
  if (
    !Array.isArray(parsed) ||
    parsed.length === 0 ||
    parsed.some(
      (key) =>
        typeof key !== "object" ||
        key === null ||
        typeof key.kid !== "string" ||
        !key.kid ||
        typeof key.publicKey !== "string" ||
        ("privateKey" in key &&
          key.privateKey !== undefined &&
          typeof key.privateKey !== "string"),
    )
  ) {
    throw new Error(
      "AUTH_JWT_KEYS must be a JSON array of ES256 PEM key objects.",
    );
  }

  const keys = parsed as ConfiguredKey[];
  if (new Set(keys.map(({ kid }) => kid)).size !== keys.length) {
    throw new Error("AUTH_JWT_KEYS contains duplicate kid values.");
  }
  return keys;
}

async function loadedKeys() {
  const fingerprint = `${process.env.AUTH_JWT_KEYS ?? ""}\0${
    process.env.AUTH_JWT_ACTIVE_KID ?? ""
  }`;
  if (cached?.fingerprint === fingerprint) return cached.value;

  const value = Promise.all(
    configuredKeys().map(async ({ kid, publicKey, privateKey }) => ({
      kid,
      publicKey: await importSPKI(normalizePem(publicKey), "ES256"),
      privateKey: privateKey
        ? await importPKCS8(normalizePem(privateKey), "ES256")
        : undefined,
    })),
  );
  cached = { fingerprint, value };
  return value;
}

async function signingKey() {
  const keys = await loadedKeys();
  const activeKid = process.env.AUTH_JWT_ACTIVE_KID;
  const key = activeKid
    ? keys.find(({ kid }) => kid === activeKid)
    : keys.find(({ privateKey }) => privateKey);

  if (!key?.privateKey) {
    throw new Error(
      "AUTH_JWT_ACTIVE_KID must identify a key with a privateKey.",
    );
  }
  return key as LoadedKey & { privateKey: CryptoKey };
}

export async function signAccessToken(input: {
  sub: string;
  sid: string;
  role: Role;
  verified: boolean;
  mfa: boolean;
}) {
  const key = await signingKey();
  return new SignJWT({
    sid: input.sid,
    role: input.role,
    verified: input.verified,
    mfa: input.mfa,
  })
    .setProtectedHeader({ alg: "ES256", kid: key.kid, typ: "JWT" })
    .setSubject(input.sub)
    .setIssuer(issuer())
    .setAudience(audience())
    .setJti(randomUUID())
    .setIssuedAt()
    .setExpirationTime(`${ACCESS_TOKEN_SECONDS}s`)
    .sign(key.privateKey);
}

export async function verifyAccessToken(token: string): Promise<AccessClaims> {
  const keys = await loadedKeys();
  try {
    const { payload } = await jwtVerify(
      token,
      async ({ kid, alg }) => {
        if (alg !== "ES256" || !kid) throw new Error("Unsupported JWT key.");
        const key = keys.find((candidate) => candidate.kid === kid);
        if (!key) throw new Error("Unknown JWT key.");
        return key.publicKey;
      },
      {
        algorithms: ["ES256"],
        issuer: issuer(),
        audience: audience(),
        requiredClaims: ["sub", "sid", "jti", "iat", "exp"],
      },
    );

    if (
      typeof payload.sub !== "string" ||
      typeof payload.sid !== "string" ||
      typeof payload.jti !== "string" ||
      typeof payload.exp !== "number" ||
      !ROLES.includes(payload.role as Role) ||
      typeof payload.verified !== "boolean" ||
      typeof payload.mfa !== "boolean"
    ) {
      throw new Error("Invalid access token claims.");
    }

    return {
      sub: payload.sub,
      sid: payload.sid,
      jti: payload.jti,
      role: payload.role as Role,
      verified: payload.verified,
      mfa: payload.mfa,
      exp: payload.exp,
    };
  } catch {
    throw new InvalidAccessTokenError("The access token is invalid.");
  }
}

export async function publicJwks() {
  const keys = await loadedKeys();
  return {
    keys: await Promise.all(
      keys.map(async ({ kid, publicKey }) => ({
        ...(await exportJWK(publicKey)),
        kid,
        alg: "ES256",
        use: "sig",
      })),
    ),
  };
}
