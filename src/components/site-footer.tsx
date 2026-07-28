import Link from "next/link";

import type { Dictionary, Locale } from "@/i18n";

import { Brand } from "./site-header";

export function SiteFooter({
  locale,
  dict,
}: {
  locale: Locale;
  dict: Dictionary;
}) {
  return (
    <footer className="site-footer">
      <div className="shell footer-grid">
        <div>
          <Brand locale={locale} />
          <p>{dict.footerLine}</p>
        </div>
        <nav aria-label="Footer navigation">
          <Link href={`/${locale}/durood`}>{dict.navDurood}</Link>
          <Link href={`/${locale}/leaderboard`}>{dict.navLeaderboard}</Link>
          <Link href={`/${locale}/privacy`}>{dict.privacy}</Link>
          <Link href={`/${locale}/terms`}>{dict.terms}</Link>
        </nav>
        <p className="footer-note">
          Global day boundaries use Asia/Kolkata.
          <br />
          © {new Date().getUTCFullYear()} Global Durood
        </p>
      </div>
    </footer>
  );
}
