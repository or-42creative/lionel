import { redirect } from "next/navigation";
import { sessionCaller } from "@/lib/lionel/auth";
import { checkAuthorize, consentToken, OAuthError } from "@/lib/lionel/oauth";
import { LIONEL_AVATAR } from "@/components/lionel/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "חיבור לליונל" };

/**
 * דף האישור של OAuth: Claude (או כלי אחר) מבקש גישה לליונל בשם מי שמחובר.
 * מי שלא מחובר עובר קודם להתחברות, וחוזר לכאן.
 */
export default async function ConnectPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const viewer = await sessionCaller();
  if (!viewer) {
    const back = `/lionel/connect?${new URLSearchParams(Object.entries(sp).filter((e): e is [string, string] => typeof e[1] === "string")).toString()}`;
    redirect(`/lionel/login?next=${encodeURIComponent(back)}`);
  }

  let checked: Awaited<ReturnType<typeof checkAuthorize>>;
  try {
    checked = await checkAuthorize(sp);
  } catch (err) {
    return (
      <main className="mx-auto mt-16 max-w-md px-4 text-center">
        <h1 className="mb-2 text-xl font-extrabold">החיבור לא הצליח</h1>
        <p className="text-sm text-fg-muted">{err instanceof OAuthError ? err.message : "משהו השתבש"}. פתחו שוב את החיבור מ-Claude.</p>
      </main>
    );
  }
  const { params, clientName } = checked;
  const consent = consentToken(viewer.email, params);
  const host = new URL(params.redirect_uri).host;

  return (
    <main className="mx-auto mt-16 max-w-md px-4">
      <div className="card p-6 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={LIONEL_AVATAR} alt="" width={72} height={72} className="mx-auto mb-3 size-18 rounded-full" />
        <h1 className="mb-1 text-xl font-extrabold">לחבר את {clientName || "Claude"} לליונל?</h1>
        <p className="mb-5 text-sm text-fg-muted">
          הוא יוכל לקרוא, להוסיף, לעדכן ולמחוק משימות ורשימות שלך ({viewer.email}), בעבודה ובפרטי. החיבור חוזר אל {host}.
        </p>
        <form method="post" action="/api/lionel/oauth/authorize" className="flex gap-2">
          {Object.entries(params).map(([k, v]) => (
            <input key={k} type="hidden" name={k} value={v} />
          ))}
          <input type="hidden" name="consent" value={consent} />
          <button name="decision" value="allow" className="btn btn-primary flex-1">
            אישור וחיבור
          </button>
          <button name="decision" value="deny" className="btn btn-ghost">
            ביטול
          </button>
        </form>
      </div>
    </main>
  );
}
