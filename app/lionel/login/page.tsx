import { redirect } from "next/navigation";
import { currentViewer } from "@/lib/lionel/viewer";
import { googleConfigured, safeNext } from "@/lib/lionel/session";
import { LIONEL_AVATAR } from "@/components/lionel/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "ליונל · התחברות" };

const ERRORS: Record<string, string> = {
  state: "ההתחברות לא הושלמה. נסו שוב",
  google: "גוגל לא אישרה את ההתחברות. נסו שוב",
  disabled: "החשבון הזה חסום",
};

/** התחברות עם גוגל */
export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const next = safeNext(sp.next);
  if (await currentViewer()) redirect(next);
  return (
    <main className="mx-auto mt-20 max-w-sm px-4">
      <div className="card p-7 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={LIONEL_AVATAR} alt="" width={80} height={80} className="mx-auto mb-3 size-20 rounded-full" />
        <h1 className="text-2xl font-extrabold">ליונל</h1>
        <p className="mt-1 mb-6 text-sm text-fg-muted">משימות שצריך לנהל</p>
        {sp.error ? <p className="mb-4 rounded-xl bg-coral/10 px-3 py-2 text-[13px] text-coral">{ERRORS[sp.error] ?? ERRORS.google}</p> : null}
        {googleConfigured() ? (
          <a href={`/api/lionel/auth/google?next=${encodeURIComponent(next)}`} className="btn btn-primary h-11 w-full justify-center text-[14px]">
            התחברות עם Google
          </a>
        ) : (
          <p className="text-[13px] text-fg-muted">ההתחברות עוד לא מוגדרת.</p>
        )}
      </div>
    </main>
  );
}
