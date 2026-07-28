import { expect, test, type Page } from "@playwright/test";

const consentKey = "gdn_analytics_consent";

async function keepAnalyticsOff(page: Page) {
  await page.addInitScript(
    (key) => localStorage.setItem(key, "denied"),
    consentKey,
  );
}

test("redirects the root to the English landing page", async ({ page }) => {
  await keepAnalyticsOff(page);
  await page.goto("/");

  await expect(page).toHaveURL(/\/en\/?$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: /One recitation,\s+joined by hearts everywhere\./,
    }),
  ).toBeVisible();
  await expect(
    page
      .getByRole("banner")
      .getByRole("link", { name: "Global Durood home" }),
  ).toBeVisible();
});

for (const locale of ["ur", "ar"] as const) {
  test(`${locale} sets the document to RTL`, async ({ page }) => {
    await keepAnalyticsOff(page);
    await page.goto(`/${locale}`);

    await expect(page.locator("html")).toHaveAttribute("lang", locale);
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  });
}

test("mobile navigation and skip link are keyboard accessible", async ({
  page,
}) => {
  await keepAnalyticsOff(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/en");

  const skipLink = page.getByRole("link", { name: "Skip to content" });
  await skipLink.focus();
  await expect(skipLink).toBeFocused();
  await expect(skipLink).toHaveAttribute("href", "#main-content");

  await expect(
    page.getByRole("navigation", { name: "Primary navigation" }),
  ).toBeHidden();
  await page.getByLabel("Open navigation").click();

  const mobileNavigation = page.getByRole("navigation", {
    name: "Mobile navigation",
  });
  await expect(mobileNavigation).toBeVisible();
  await expect(
    mobileNavigation.getByRole("link", { name: "Durood", exact: true }),
  ).toHaveAttribute("href", "/en/durood");
});

test("login and registration expose the required labelled fields", async ({
  page,
}) => {
  await keepAnalyticsOff(page);
  await page.goto("/en/login");

  const login = page.locator("form");
  await expect(login.getByLabel("Email")).toHaveAttribute("type", "email");
  await expect(login.getByLabel("Password")).toHaveAttribute(
    "autocomplete",
    "current-password",
  );
  await expect(
    login.getByLabel("Admin verification code (if required)"),
  ).toHaveAttribute("inputmode", "numeric");
  await expect(
    page.getByRole("link", { name: "Continue with Google" }),
  ).toBeVisible();
  await expect(
    login.getByRole("button", { name: "Log in" }),
  ).toBeEnabled();

  await page.goto("/en/register");

  const registration = page.locator("form");
  await expect(registration.getByLabel("Name")).toHaveJSProperty(
    "required",
    true,
  );
  await expect(registration.getByLabel("Email")).toHaveJSProperty(
    "required",
    true,
  );
  await expect(registration.getByLabel("Password")).toHaveAttribute(
    "minlength",
    "12",
  );
  await expect(registration.getByLabel("Country")).toHaveJSProperty(
    "required",
    true,
  );
  await expect(registration.getByLabel("Preferred language")).toBeDisabled();
  await expect(registration.getByLabel("City (optional)")).toBeVisible();
  await expect(registration.getByLabel("Phone (optional)")).toHaveAttribute(
    "type",
    "tel",
  );
});

test("analytics consent is opt-in and can be revoked", async ({
  context,
  page,
}) => {
  await page.goto("/en");

  const banner = page.getByRole("complementary", {
    name: "Optional, privacy-safe analytics",
  });
  await expect(banner).toBeVisible();
  await banner.getByRole("button", { name: "Allow analytics" }).click();
  await expect(banner).toBeHidden();
  await expect
    .poll(() => page.evaluate((key) => localStorage.getItem(key), consentKey))
    .toBe("granted");
  await expect
    .poll(async () => {
      const cookie = (await context.cookies()).find(
        ({ name }) => name === consentKey,
      );
      return cookie?.value;
    })
    .toBe("granted");

  await page.goto("/en/settings");
  await expect(page.getByText("Anonymous analytics allowed")).toBeVisible();
  await page
    .getByRole("button", { name: "Revoke analytics consent" })
    .click();

  await expect(page.getByText("No analytics allowed")).toBeVisible();
  await expect
    .poll(() => page.evaluate((key) => localStorage.getItem(key), consentKey))
    .toBe("denied");
});

test("reader preserves failed sequences and drains taps added in flight", async ({
  page,
}) => {
  await keepAnalyticsOff(page);

  const batches: Array<Record<string, unknown>> = [];
  let releaseSlowBatch = () => {};
  const slowBatch = new Promise<void>((resolve) => {
    releaseSlowBatch = resolve;
  });
  await page.route("**/api/v1/duroods/*", async (route) => {
    await route.fulfill({
      json: {
        durood: {
          id: "018f0f27-83ad-7e10-9b4b-7a5a39a80801",
          slug: "durood-ibrahim",
          status: "PUBLISHED",
          arabicText: "اللهم صل على محمد",
          translations: [
            {
              locale: "EN",
              title: "Durood Ibrahim",
              summary: "A reviewed recitation.",
              transliteration: "Allahumma salli ala Muhammad",
              meaning: "O Allah, send blessings upon Muhammad.",
            },
          ],
        },
      },
    });
  });
  await page.route("**/api/v1/counter-sessions", async (route) => {
    await route.fulfill({
      json: {
        counterSessionId: "counter-session-1",
        nextSequence: 1,
        csrfToken: "csrf-test-token",
      },
    });
  });
  await page.route("**/api/v1/recitations", async (route) => {
    batches.push(
      route.request().postDataJSON() as Record<string, unknown>,
    );
    if (batches.length === 1) {
      await route.fulfill({
        status: 503,
        json: { title: "Temporary failure", detail: "Please retry" },
      });
      return;
    }
    if (batches.length === 3) await slowBatch;
    const sequence = Number(batches.at(-1)?.sequence);
    const amount = Number(batches.at(-1)?.amount);
    await route.fulfill({
      json: {
        accepted: String(amount),
        duplicate: false,
        nextSequence: sequence + 1,
      },
    });
  });

  await page.goto("/en/durood/durood-ibrahim");

  const counter = page.getByRole("region", {
    name: "Your count in this sitting",
  });
  const countButton = counter.getByRole("button", { name: /Count one/ });
  await expect(countButton).toBeEnabled();

  await countButton.evaluate((button) => {
    for (let tap = 0; tap < 10; tap += 1) {
      (button as HTMLButtonElement).click();
    }
  });

  await expect(counter.locator(".count-number")).toHaveText("10");
  await expect.poll(() => batches.length).toBe(1);
  expect(batches[0]).toEqual({
    counterSessionId: "counter-session-1",
    sequence: 1,
    amount: 10,
    duroodId: "018f0f27-83ad-7e10-9b4b-7a5a39a80801",
  });

  await counter.getByRole("button", { name: "Retry sync" }).click();

  await expect.poll(() => batches.length).toBe(2);
  expect(batches[1]).toEqual(batches[0]);
  await expect(counter.getByText("All recitations synced")).toBeVisible();

  await countButton.evaluate((button) => {
    for (let tap = 0; tap < 10; tap += 1) {
      (button as HTMLButtonElement).click();
    }
  });
  await expect.poll(() => batches.length).toBe(3);

  await countButton.evaluate((button) => {
    for (let tap = 0; tap < 3; tap += 1) {
      (button as HTMLButtonElement).click();
    }
  });
  await page.waitForTimeout(2_200);
  releaseSlowBatch();

  await expect.poll(() => batches.length).toBe(4);
  expect(batches[3]).toMatchObject({ sequence: 3, amount: 3 });
  await expect(counter.getByText("All recitations synced")).toBeVisible();
});

test("leaderboard period controls request and display the chosen period", async ({
  page,
}) => {
  await keepAnalyticsOff(page);

  const requestedPeriods: string[] = [];
  await page.route("**/api/v1/leaderboard?period=*", async (route) => {
    const period = new URL(route.request().url()).searchParams.get("period");
    requestedPeriods.push(period ?? "");
    await route.fulfill({
      json: {
        items: [
          {
            id: `entry-${period}`,
            rank: "1",
            score: period === "week" ? "42" : "7",
            user: { displayName: "Amina", country: "IN" },
          },
        ],
      },
    });
  });

  await page.goto("/en/leaderboard");

  const periods = page.locator('[aria-label="Leaderboard period"]');
  const daily = periods.getByRole("button", { name: "Daily" });
  const weekly = periods.getByRole("button", { name: "Weekly" });
  await expect(daily).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => requestedPeriods.at(-1)).toBe("day");

  await weekly.click();

  await expect(weekly).toHaveAttribute("aria-pressed", "true");
  await expect(daily).toHaveAttribute("aria-pressed", "false");
  await expect.poll(() => requestedPeriods.at(-1)).toBe("week");
  await expect(
    page.getByRole("row", { name: /1 Amina IN 42/ }),
  ).toBeVisible();
});

test("admin renders its protected operational state", async ({ page }) => {
  await keepAnalyticsOff(page);
  await page.goto("/en/admin");

  await expect(
    page.getByRole("heading", { level: 1, name: "Operations" }),
  ).toBeVisible();
  await expect(
    page.getByText("Protected role + TOTP step-up required"),
  ).toBeVisible();

  const adminNavigation = page.getByRole("navigation", {
    name: "Administration",
  });
  await expect(
    adminNavigation.getByRole("link", { name: "Overview" }),
  ).toHaveAttribute("aria-current", "page");
  await expect(
    page.getByRole("button", { name: "Create record" }),
  ).toBeDisabled();
  await expect(page.getByText("Review queue")).toBeVisible();
  await expect(page.getByText("Outbox lag")).toBeVisible();
  await expect(
    page.getByText(
      "Every sensitive admin action requires a reason and creates an audit record.",
    ),
  ).toBeVisible();
});
