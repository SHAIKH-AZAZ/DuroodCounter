import {
  encryptTotpSecret,
  hashPassword,
} from "../src/domain/auth/security";
import { PrismaPg } from "@prisma/adapter-pg";
import {
  ContentStatus,
  Locale,
  PeriodType,
  PrismaClient,
  Role,
  SeasonStatus,
} from "../src/generated/prisma/client";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL is required to seed.");
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString }),
});

const IDs = {
  durood: "10000000-0000-4000-8000-000000000001",
  season: "20000000-0000-4000-8000-000000000001",
  goal: "30000000-0000-4000-8000-000000000001",
  badges: [
    "40000000-0000-4000-8000-000000000001",
    "40000000-0000-4000-8000-000000000002",
    "40000000-0000-4000-8000-000000000003",
  ],
} as const;

async function seedAdmin() {
  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD;
  const totpSecret = process.env.SEED_ADMIN_TOTP_SECRET?.trim();
  if (!email && !password && !totpSecret) return null;
  if (!email || !password || !totpSecret) {
    throw new Error(
      "Set SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD, and SEED_ADMIN_TOTP_SECRET to seed an administrator.",
    );
  }
  const passwordHash = await hashPassword(password);
  const totpSecretEncrypted = encryptTotpSecret(totpSecret);
  return prisma.user.upsert({
    where: { email },
    create: {
      email,
      passwordHash,
      name: process.env.SEED_ADMIN_NAME?.trim() || "Administrator",
      country: process.env.SEED_ADMIN_COUNTRY?.trim() || "IN",
      language: Locale.EN,
      role: Role.SUPER_ADMIN,
      emailVerifiedAt: new Date(),
      totpSecretEncrypted,
      profile: {
        create: {
          displayName: process.env.SEED_ADMIN_NAME?.trim() || "Administrator",
        },
      },
    },
    update: {
      passwordHash,
      role: Role.SUPER_ADMIN,
      emailVerifiedAt: new Date(),
      totpSecretEncrypted,
    },
  });
}

async function main() {
  const admin = await seedAdmin();
  const approved = process.env.SEED_APPROVED_CONTENT === "true";
  const now = new Date();

  await prisma.durood.upsert({
    where: { id: IDs.durood },
    create: {
      id: IDs.durood,
      slug: "salawat-short",
      arabicText:
        "اللَّهُمَّ صَلِّ عَلَىٰ مُحَمَّدٍ وَعَلَىٰ آلِ مُحَمَّدٍ",
      transliteration:
        "Allahumma salli 'ala Muhammadin wa 'ala ali Muhammad.",
      status: approved ? ContentStatus.PUBLISHED : ContentStatus.DRAFT,
      publishedAt: approved ? now : null,
      createdById: admin?.id,
      reviewedById: approved ? admin?.id : null,
    },
    update: {
      arabicText:
        "اللَّهُمَّ صَلِّ عَلَىٰ مُحَمَّدٍ وَعَلَىٰ آلِ مُحَمَّدٍ",
      transliteration:
        "Allahumma salli 'ala Muhammadin wa 'ala ali Muhammad.",
      ...(approved
        ? {
            status: ContentStatus.PUBLISHED,
            publishedAt: now,
            reviewedById: admin?.id,
          }
        : {}),
    },
  });

  const translations = [
    {
      locale: Locale.EN,
      title: "Short Salawat",
      meaning:
        "O Allah, send blessings upon Muhammad and the family of Muhammad.",
      description: "Seeded as draft unless human review is explicitly acknowledged.",
    },
    {
      locale: Locale.UR,
      title: "مختصر درود",
      meaning: "اے اللہ! محمد ﷺ اور آلِ محمد پر رحمت نازل فرما۔",
      description: "اشاعت سے پہلے مستند عالم سے متن کی جانچ ضروری ہے۔",
    },
    {
      locale: Locale.AR,
      title: "الصلاة المختصرة",
      meaning: "اللهم أنزل صلواتك على محمد وعلى آل محمد.",
      description: "يجب مراجعة النص من مختص قبل النشر.",
    },
    {
      locale: Locale.HI,
      title: "संक्षिप्त दरूद",
      meaning:
        "ऐ अल्लाह, मुहम्मद और मुहम्मद के परिवार पर अपनी रहमत नाज़िल फ़रमा।",
      description: "प्रकाशन से पहले किसी योग्य विद्वान से समीक्षा आवश्यक है।",
    },
  ];
  for (const translation of translations) {
    await prisma.duroodTranslation.upsert({
      where: {
        duroodId_locale: {
          duroodId: IDs.durood,
          locale: translation.locale,
        },
      },
      create: { duroodId: IDs.durood, ...translation },
      update: translation,
    });
  }

  const badges = [
    {
      id: IDs.badges[0],
      key: "first-100",
      name: "First Hundred",
      description: "Recorded 100 lifetime recitations.",
      threshold: 100n,
      period: PeriodType.LIFETIME,
    },
    {
      id: IDs.badges[1],
      key: "daily-1000",
      name: "A Thousand Today",
      description: "Recorded 1,000 recitations in one India-time day.",
      threshold: 1_000n,
      period: PeriodType.DAY,
    },
    {
      id: IDs.badges[2],
      key: "lifetime-10000",
      name: "Ten Thousand",
      description: "Recorded 10,000 lifetime recitations.",
      threshold: 10_000n,
      period: PeriodType.LIFETIME,
    },
  ];
  for (const badge of badges) {
    await prisma.badge.upsert({
      where: { key: badge.key },
      create: badge,
      update: {
        name: badge.name,
        description: badge.description,
        threshold: badge.threshold,
        period: badge.period,
        active: true,
      },
    });
  }

  const seasonEnd = new Date(now);
  seasonEnd.setUTCDate(seasonEnd.getUTCDate() + 90);
  await prisma.competitionSeason.upsert({
    where: { id: IDs.season },
    create: {
      id: IDs.season,
      name: "Founding Season",
      status: SeasonStatus.ACTIVE,
      startsAt: now,
      endsAt: seasonEnd,
    },
    update: { name: "Founding Season" },
  });
  await prisma.globalGoal.upsert({
    where: { id: IDs.goal },
    create: {
      id: IDs.goal,
      title: "Founding Goal",
      target: 10_000_000n,
      startsAt: now,
      endsAt: seasonEnd,
      createdById: admin?.id,
    },
    update: { title: "Founding Goal" },
  });
  await prisma.jobOutbox.upsert({
    where: { uniqueKey: "seed:initial-redis-reconciliation" },
    create: {
      type: "RECONCILE_REDIS",
      payload: {},
      uniqueKey: "seed:initial-redis-reconciliation",
    },
    update: {},
  });

  console.log(
    approved
      ? "Seeded content as PUBLISHED because SEED_APPROVED_CONTENT=true acknowledged human review."
      : "Seeded religious content as DRAFT. Human review is required before publication.",
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
