import {
  Activity,
  Archive,
  BookOpenCheck,
  Download,
  Goal,
  History,
  RadioTower,
  Scale,
  ShieldCheck,
  Users,
} from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { getDictionary, isLocale, type Locale } from "@/i18n";

const adminSections = [
  ["overview", "adminOverview", Activity],
  ["content", "adminContent", BookOpenCheck],
  ["users", "adminUsers", Users],
  ["goals", "adminGoals", Goal],
  ["seasons", "adminSeasons", Archive],
  ["devices", "adminDevices", RadioTower],
  ["adjustments", "adminAdjustments", Scale],
  ["audit", "adminAudit", History],
  ["exports", "adminExports", Download],
] as const;

export default async function AdminPage({
  params,
}: {
  params: Promise<{ locale: string; section?: string[] }>;
}) {
  const { locale: candidate, section: path } = await params;
  if (!isLocale(candidate)) notFound();
  const locale: Locale = candidate;
  const section = path?.[0] ?? "overview";
  const entry = adminSections.find(([name]) => name === section);
  if (!entry || (path?.length ?? 0) > 1) notFound();
  const [, label, Icon] = entry;
  const dict = getDictionary(locale);

  return (
    <>
      <section className="page-hero admin-hero">
        <div className="shell">
          <p className="eyebrow">{dict.adminEyebrow}</p>
          <h1 className="page-title">{dict.adminTitle}</h1>
          <p className="lede">{dict.adminBody}</p>
          <div className="protected-label">
            <ShieldCheck aria-hidden="true" size={16} />
            Protected role + TOTP step-up required
          </div>
        </div>
      </section>

      <section className="section-tight">
        <div className="shell admin-layout">
          <nav className="admin-nav" aria-label="Administration">
            {adminSections.map(([name, navLabel, NavIcon]) => (
              <Link
                aria-current={section === name ? "page" : undefined}
                href={`/${locale}/admin${name === "overview" ? "" : `/${name}`}`}
                key={name}
              >
                <NavIcon aria-hidden="true" size={16} />
                {dict[navLabel]}
              </Link>
            ))}
          </nav>

          <div className="admin-workspace">
            <div className="admin-toolbar">
              <div>
                <Icon aria-hidden="true" size={20} />
                <h2>{dict[label]}</h2>
              </div>
              <button className="button button-primary" disabled type="button">
                {section === "exports" ? dict.adminExports : "Create record"}
              </button>
            </div>

            {section === "overview" ? (
              <div className="admin-summary">
                {[
                  ["Review queue", "0"],
                  ["Open adjustments", "0"],
                  ["Outbox lag", "—"],
                  ["Active season", "—"],
                ].map(([name, value]) => (
                  <article className="surface" key={name}>
                    <span>{name}</span>
                    <strong className="utility">{value}</strong>
                  </article>
                ))}
              </div>
            ) : (
              <div className="empty-state admin-empty">
                <Icon aria-hidden="true" size={27} />
                <p>{dict.adminEmpty}</p>
              </div>
            )}

            <div className="admin-reason">
              <Scale aria-hidden="true" size={18} />
              <span>{dict.reasonRequired}</span>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
