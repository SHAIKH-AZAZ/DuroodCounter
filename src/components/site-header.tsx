import { Menu } from "lucide-react";
import Link from "next/link";

import type { Dictionary, Locale } from "@/i18n";

import { LanguageSwitcher } from "./language-switcher";
import { SessionAction } from "./session-action";

const navItems = [
  ["navHome", ""],
  ["navDurood", "/durood"],
  ["navLeaderboard", "/leaderboard"],
  ["navStatistics", "/statistics"],
  ["navDashboard", "/dashboard"],
] as const;

export function Brand({ locale }: { locale: Locale }) {
  return (
    <Link className="brand" href={`/${locale}`} aria-label="Global Durood home">
      <span className="brand-mark" aria-hidden="true">
        <span />
      </span>
      <span>
        <strong>Global Durood</strong>
        <small>صلّوا على النبي ﷺ</small>
      </span>
    </Link>
  );
}

function Navigation({
  locale,
  dict,
  mobile = false,
}: {
  locale: Locale;
  dict: Dictionary;
  mobile?: boolean;
}) {
  return (
    <nav aria-label={mobile ? "Mobile navigation" : "Primary navigation"}>
      {navItems.map(([label, path]) => (
        <Link href={`/${locale}${path}`} key={path}>
          {dict[label]}
        </Link>
      ))}
    </nav>
  );
}

export function SiteHeader({
  locale,
  dict,
}: {
  locale: Locale;
  dict: Dictionary;
}) {
  return (
    <header className="site-header">
      <div className="shell header-inner">
        <Brand locale={locale} />
        <div className="desktop-nav">
          <Navigation dict={dict} locale={locale} />
        </div>
        <div className="header-actions">
          <LanguageSwitcher dict={dict} locale={locale} />
          <SessionAction dict={dict} locale={locale} />
          <details className="mobile-menu">
            <summary aria-label={dict.openMenu}>
              <Menu aria-hidden="true" size={20} />
            </summary>
            <div className="mobile-menu-panel">
              <Navigation dict={dict} locale={locale} mobile />
              <SessionAction dict={dict} locale={locale} mobile />
            </div>
          </details>
        </div>
      </div>
    </header>
  );
}
