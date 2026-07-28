import {
  Award,
  BookOpen,
  CircleUserRound,
  Goal,
  LockKeyhole,
  Settings,
  ShieldCheck,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { AuthForm } from "@/components/auth-form";
import {
  DashboardView,
  LeaderboardView,
  LibraryView,
  StatisticsView,
} from "@/components/data-views";
import { GoalForm } from "@/components/goal-form";
import { ConsentSettings } from "@/components/privacy-consent";
import { RecoveryForm } from "@/components/recovery-form";
import {
  getDictionary,
  isLocale,
  type Dictionary,
  type Locale,
} from "@/i18n";

const sections = new Set([
  "durood",
  "leaderboard",
  "statistics",
  "login",
  "register",
  "forgot-password",
  "reset-password",
  "verify-email",
  "dashboard",
  "profile",
  "goals",
  "badges",
  "settings",
  "privacy",
  "terms",
]);

const memberLinks = [
  ["dashboard", "navDashboard"],
  ["profile", "profileTitle"],
  ["goals", "goalsTitle"],
  ["badges", "badgesTitle"],
  ["settings", "settingsTitle"],
] as const;

function PageHero({
  eyebrow,
  title,
  body,
}: {
  eyebrow: string;
  title: string;
  body: string;
}) {
  return (
    <section className="page-hero">
      <div className="shell">
        <p className="eyebrow">{eyebrow}</p>
        <h1 className="page-title">{title}</h1>
        <p className="lede">{body}</p>
      </div>
    </section>
  );
}

function MemberNav({
  section,
  locale,
  dict,
}: {
  section: string;
  locale: Locale;
  dict: Dictionary;
}) {
  return (
    <nav className="member-nav" aria-label="Member pages">
      {memberLinks.map(([path, label]) => (
        <Link
          aria-current={section === path ? "page" : undefined}
          href={`/${locale}/${path}`}
          key={path}
        >
          {dict[label]}
        </Link>
      ))}
    </nav>
  );
}

function MemberPage({
  section,
  locale,
  dict,
  children,
}: {
  section: string;
  locale: Locale;
  dict: Dictionary;
  children: ReactNode;
}) {
  return (
    <section className="section-tight">
      <div className="shell member-layout">
        <MemberNav dict={dict} locale={locale} section={section} />
        <div>{children}</div>
      </div>
    </section>
  );
}

function AuthPage({
  mode,
  locale,
  dict,
}: {
  mode: "login" | "register";
  locale: Locale;
  dict: Dictionary;
}) {
  const isLogin = mode === "login";
  return (
    <section className="auth-page">
      <div className="shell auth-grid">
        <div className="auth-intro">
          <p className="eyebrow">{dict.brandTagline}</p>
          <h1 className="page-title">
            {isLogin ? dict.authWelcome : dict.registerTitle}
          </h1>
          <p className="lede">{isLogin ? dict.loginBody : dict.registerBody}</p>
          <div className="auth-trust">
            <ShieldCheck aria-hidden="true" size={20} />
            <span>
              Passwords are protected with Argon2id. Browser sessions stay in
              secure HttpOnly cookies.
            </span>
          </div>
        </div>
        <AuthForm dict={dict} locale={locale} mode={mode} />
      </div>
    </section>
  );
}

function ProfileScreen({ dict }: { dict: Dictionary }) {
  return (
    <div className="settings-stack">
      <div className="surface form-panel">
        <div className="panel-heading">
          <h2>{dict.profileTitle}</h2>
          <CircleUserRound aria-hidden="true" size={22} />
        </div>
        <p className="panel-copy">{dict.profileBody}</p>
        <form className="settings-form">
          <fieldset disabled>
            <label>
              <span>{dict.displayName}</span>
              <input placeholder="Sign in to load your profile" />
            </label>
            <label className="check-row">
              <input type="checkbox" />
              <span>{dict.showLeaderboard}</span>
            </label>
            <label className="check-row">
              <input type="checkbox" />
              <span>{dict.showCountry}</span>
            </label>
            <button className="button button-primary" type="button">
              {dict.saveChanges}
            </button>
          </fieldset>
        </form>
        <p className="form-note">{dict.profileEmpty}</p>
      </div>
    </div>
  );
}

function BadgesScreen({ dict }: { dict: Dictionary }) {
  return (
    <div className="badge-panel surface">
      <div className="badge-preview" aria-hidden="true">
        {[100, 1000, 10000].map((value) => (
          <div key={value}>
            <Award size={28} />
            <span className="utility">{value.toLocaleString()}</span>
          </div>
        ))}
      </div>
      <div className="empty-state">
        <Award aria-hidden="true" size={26} />
        <p>{dict.noBadges}</p>
      </div>
    </div>
  );
}

function SettingsScreen({ dict }: { dict: Dictionary }) {
  return (
    <div className="settings-stack">
      <section className="surface form-panel">
        <div className="panel-heading">
          <h2>{dict.publicPresence}</h2>
          <Settings aria-hidden="true" size={21} />
        </div>
        <ConsentSettings dict={dict} />
      </section>
      <section className="surface form-panel">
        <div className="panel-heading">
          <h2>{dict.sessionSecurity}</h2>
          <LockKeyhole aria-hidden="true" size={21} />
        </div>
        <p className="panel-copy">
          Active sessions will appear here after you sign in.
        </p>
        <button className="button button-quiet" disabled type="button">
          {dict.revokeSessions}
        </button>
      </section>
      <section className="surface form-panel danger-panel">
        <div className="panel-heading">
          <h2>{dict.dangerZone}</h2>
        </div>
        <p className="panel-copy">
          Deletion removes profile and authentication data while preserving
          anonymized aggregate totals.
        </p>
        <button className="button button-danger" disabled type="button">
          {dict.deleteAccount}
        </button>
      </section>
    </div>
  );
}

function LegalPage({
  title,
  body,
  dict,
}: {
  title: string;
  body: string;
  dict: Dictionary;
}) {
  return (
    <>
      <PageHero body={dict.legalUpdated} eyebrow={dict.brand} title={title} />
      <section className="section-tight">
        <article className="shell legal-sheet surface">
          <p>{body}</p>
          <h2>Data and retention</h2>
          <p>{dict.legalRetention}</p>
          <h2>Your choices</h2>
          <p>
            Public leaderboard visibility and country display are separate,
            opt-in choices. You can use the public reader and contribute as a
            guest without creating an account.
          </p>
          <div className="legal-draft">
            <ShieldCheck aria-hidden="true" size={19} />
            <span>{dict.legalUpdated}</span>
          </div>
        </article>
      </section>
    </>
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; section: string }>;
}): Promise<Metadata> {
  const { locale, section } = await params;
  if (!isLocale(locale) || !sections.has(section)) return {};
  const dict = getDictionary(locale);
  const titles: Record<string, string> = {
    durood: dict.libraryTitle,
    leaderboard: dict.leaderboardTitle,
    statistics: dict.statisticsTitle,
    login: dict.login,
    register: dict.registerTitle,
    "verify-email": "Verify email",
    dashboard: dict.dashboardTitle,
    profile: dict.profileTitle,
    goals: dict.goalsTitle,
    badges: dict.badgesTitle,
    settings: dict.settingsTitle,
    privacy: dict.privacyTitle,
    terms: dict.termsTitle,
  };
  return { title: titles[section] ?? dict.brand };
}

export default async function SectionPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; section: string }>;
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const { locale: candidate, section } = await params;
  if (!isLocale(candidate) || !sections.has(section)) notFound();
  const locale: Locale = candidate;
  const dict = getDictionary(locale);

  if (section === "login" || section === "register") {
    return (
      <AuthPage
        dict={dict}
        locale={locale}
        mode={section === "login" ? "login" : "register"}
      />
    );
  }

  if (
    section === "forgot-password" ||
    section === "reset-password" ||
    section === "verify-email"
  ) {
    const query = await searchParams;
    const token = Array.isArray(query.token) ? query.token[0] : query.token;
    const title =
      section === "forgot-password"
        ? "Reset access"
        : section === "reset-password"
          ? "New password"
          : "Verify email";
    return (
      <>
        <PageHero
          body={
            section === "forgot-password"
              ? "Enter your email to receive a short-lived reset link."
              : section === "reset-password"
                ? "Choose a new password. Completing this will sign out every existing session."
                : "Confirm your address before using personal counting, goals, badges, and rankings."
          }
          eyebrow={dict.sessionSecurity}
          title={title}
        />
        <section className="section-tight">
          <div className="shell centered-form">
            {section !== "forgot-password" && !token ? (
              <div className="empty-state">
                <LockKeyhole aria-hidden="true" size={24} />
                <p>This link is missing its token. Request a new link.</p>
              </div>
            ) : (
              <RecoveryForm dict={dict} mode={section} token={token} />
            )}
          </div>
        </section>
      </>
    );
  }

  if (section === "durood") {
    return (
      <>
        <PageHero
          body={dict.libraryBody}
          eyebrow={dict.libraryEyebrow}
          title={dict.libraryTitle}
        />
        <section className="section-tight">
          <div className="shell">
            <LibraryView dict={dict} locale={locale} />
          </div>
        </section>
      </>
    );
  }

  if (section === "leaderboard") {
    return (
      <>
        <PageHero
          body={dict.leaderboardBody}
          eyebrow={dict.leaderboardEyebrow}
          title={dict.leaderboardTitle}
        />
        <section className="section-tight">
          <div className="shell">
            <LeaderboardView dict={dict} locale={locale} />
          </div>
        </section>
      </>
    );
  }

  if (section === "statistics") {
    return (
      <>
        <PageHero
          body={dict.statisticsBody}
          eyebrow={dict.statisticsEyebrow}
          title={dict.statisticsTitle}
        />
        <section className="section-tight">
          <div className="shell">
            <StatisticsView dict={dict} locale={locale} />
          </div>
        </section>
      </>
    );
  }

  if (section === "privacy") {
    return <LegalPage body={dict.privacyBody} dict={dict} title={dict.privacyTitle} />;
  }
  if (section === "terms") {
    return <LegalPage body={dict.termsBody} dict={dict} title={dict.termsTitle} />;
  }

  const memberMeta: Record<
    string,
    { eyebrow: string; title: string; body: string; icon: ReactNode }
  > = {
    dashboard: {
      eyebrow: dict.dashboardEyebrow,
      title: dict.dashboardTitle,
      body: dict.dashboardBody,
      icon: <BookOpen />,
    },
    profile: {
      eyebrow: dict.profileEyebrow,
      title: dict.profileTitle,
      body: dict.profileBody,
      icon: <CircleUserRound />,
    },
    goals: {
      eyebrow: dict.goalsEyebrow,
      title: dict.goalsTitle,
      body: dict.goalsBody,
      icon: <Goal />,
    },
    badges: {
      eyebrow: dict.badgesEyebrow,
      title: dict.badgesTitle,
      body: dict.badgesBody,
      icon: <Award />,
    },
    settings: {
      eyebrow: dict.settingsEyebrow,
      title: dict.settingsTitle,
      body: dict.settingsBody,
      icon: <Settings />,
    },
  };
  const meta = memberMeta[section];
  if (!meta) notFound();

  return (
    <>
      <PageHero body={meta.body} eyebrow={meta.eyebrow} title={meta.title} />
      <MemberPage dict={dict} locale={locale} section={section}>
        {section === "dashboard" && <DashboardView dict={dict} locale={locale} />}
        {section === "profile" && <ProfileScreen dict={dict} />}
        {section === "goals" && <GoalForm dict={dict} />}
        {section === "badges" && <BadgesScreen dict={dict} />}
        {section === "settings" && <SettingsScreen dict={dict} />}
      </MemberPage>
    </>
  );
}
