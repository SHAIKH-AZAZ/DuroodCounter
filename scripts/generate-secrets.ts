import { generateKeyPairSync, randomBytes } from "node:crypto";

const { privateKey, publicKey } = generateKeyPairSync("ec", {
  namedCurve: "P-256",
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
  publicKeyEncoding: { type: "spki", format: "pem" },
});

const secret = () => randomBytes(32).toString("base64url");
const totpSecret = () => {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  return [...randomBytes(32)]
    .map((value) => alphabet[value & 31])
    .join("");
};
const kid = `local-${Date.now()}-${randomBytes(4).toString("hex")}`;
const keys = JSON.stringify([{ kid, privateKey, publicKey }]);

console.log(`AUTH_JWT_KEYS='${keys}'`);
console.log(`AUTH_JWT_ACTIVE_KID=${kid}`);
console.log(`AUTH_TOTP_ENCRYPTION_KEY=${secret()}`);
console.log(`SEED_ADMIN_TOTP_SECRET=${totpSecret()}`);
console.log(`COOKIE_SIGNING_SECRET=${secret()}`);
console.log(`DEVICE_ENCRYPTION_KEY=${secret()}`);
console.log(`CRON_SECRET=${secret()}`);
