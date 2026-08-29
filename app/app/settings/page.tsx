import type { Metadata } from "next";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/dal";
import { PageHeader, Section } from "@/components/ui/page";
import { Badge } from "@/components/ui/badge";
import { ProfileForm, AddressForm, PreferencesForm } from "@/components/domain/settings-forms";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const user = await requireUser();

  const [profile, address, prefs] = await Promise.all([
    db.profile.findUnique({
      where: { userId: user.id },
      select: {
        givenName: true, familyName: true, displayName: true,
        phone: true, dateOfBirth: true, nationality: true,
      },
    }),
    db.address.findFirst({
      where: { userId: user.id, kind: "RESIDENTIAL" },
      orderBy: { isPrimary: "desc" },
      select: { line1: true, line2: true, city: true, region: true, postalCode: true, country: true },
    }),
    db.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { locale: true, timezone: true, email: true },
    }),
  ]);

  const locked = user.kycStatus === "approved";

  return (
    <div className="flex flex-col gap-7">
      <PageHeader
        title="Settings"
        description="Your details, where you live, and how the portal presents itself to you."
      />

      <Section
        title="Profile"
        description="The name on the account, and how to reach you."
        actions={locked ? <Badge tone="positive">Verified</Badge> : undefined}
      >
        <div className="rounded-[10px] border border-line bg-surface shadow-e1 p-5">
          <ProfileForm
            locked={locked}
            values={{
              givenName: profile?.givenName ?? "",
              familyName: profile?.familyName ?? "",
              displayName: profile?.displayName ?? "",
              phone: profile?.phone ?? "",
              // Date only, formatted in UTC — a birthday must not shift by timezone.
              dateOfBirth: profile?.dateOfBirth ? profile.dateOfBirth.toISOString().slice(0, 10) : "",
              nationality: profile?.nationality ?? "",
            }}
          />
        </div>
      </Section>

      <Section title="Residential address" description="Held on your profile. Verification collects its own copy separately.">
        <div className="rounded-[10px] border border-line bg-surface shadow-e1 p-5">
          <AddressForm
            values={{
              line1: address?.line1 ?? "",
              line2: address?.line2 ?? "",
              city: address?.city ?? "",
              region: address?.region ?? "",
              postalCode: address?.postalCode ?? "",
              country: address?.country ?? "",
            }}
          />
        </div>
      </Section>

      <Section title="Preferences">
        <div className="rounded-[10px] border border-line bg-surface shadow-e1 p-5">
          <PreferencesForm locale={prefs.locale} timezone={prefs.timezone} />
        </div>
      </Section>

      {/* Email and password are security-critical, so they live with the rest of
          the security controls rather than being duplicated here. */}
      <Section title="Sign-in and security">
        <div className="rounded-[10px] border border-line bg-surface shadow-e1 p-5 flex items-start gap-3">
          <ShieldCheck className="size-5 text-accent shrink-0 mt-0.5" aria-hidden />
          <div className="flex-1 min-w-0">
            <p className="text-[13.5px] text-ink">
              Signed in as <span className="font-[family-name:var(--font-mono)]">{prefs.email}</span>
            </p>
            <p className="text-[12.5px] text-ink-3 mt-1 leading-relaxed">
              Active sessions, trusted devices, connected services and the full security log live on the
              security page. Changing an email or password is a security event, so it belongs there rather
              than beside your timezone.
            </p>
            <Link href="/app/security" className="inline-block mt-2 text-[13px] text-accent hover:underline underline-offset-4">
              Go to security
            </Link>
          </div>
        </div>
      </Section>
    </div>
  );
}
