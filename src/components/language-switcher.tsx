"use client";

import { Languages } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import {
  localeNames,
  locales,
  type Dictionary,
  type Locale,
} from "@/i18n";

export function LanguageSwitcher({
  locale,
  dict,
}: {
  locale: Locale;
  dict: Dictionary;
}) {
  const pathname = usePathname();

  return (
    <details className="language-switcher">
      <summary aria-label={dict.language} title={dict.language}>
        <Languages aria-hidden="true" size={17} />
        <span>{localeNames[locale]}</span>
      </summary>
      <div className="language-menu">
        {locales.map((nextLocale) => {
          const href = pathname.replace(/^\/(en|ur|ar|hi)(?=\/|$)/, `/${nextLocale}`);
          return (
            <Link
              aria-current={nextLocale === locale ? "page" : undefined}
              href={href || `/${nextLocale}`}
              hrefLang={nextLocale}
              key={nextLocale}
              lang={nextLocale}
            >
              {localeNames[nextLocale]}
            </Link>
          );
        })}
      </div>
    </details>
  );
}
