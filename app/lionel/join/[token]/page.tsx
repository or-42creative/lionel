import { redirect } from "next/navigation";
import { JoinButton } from "@/components/lionel/OrgPanel";
import { inviteInfo, orgOf } from "@/lib/lionel/identity";
import { currentViewer } from "@/lib/lionel/viewer";
import { LIONEL_AVATAR } from "@/components/lionel/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "ליונל · הזמנה לארגון" };

export default async function JoinPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const viewer = await currentViewer();
  if (!viewer) redirect(`/lionel/login?next=${encodeURIComponent(`/lionel/join/${token}`)}`);
  const inv = await inviteInfo(token);
  const cur = await orgOf(viewer.email);
  return (
    <main className="mx-auto mt-20 max-w-sm px-4">
      <div className="card p-7 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={LIONEL_AVATAR} alt="" width={72} height={72} className="mx-auto mb-3 size-18 rounded-full" />
        {!inv ? (
          <p className="text-sm text-fg-muted">ההזמנה פגה או בוטלה. בקשו קישור חדש.</p>
        ) : cur?.id === inv.org_id ? (
          <>
            <p className="mb-5 text-sm">כבר בארגון {inv.org_name}.</p>
            <a href="/lionel" className="btn h-10 w-full justify-center">לליונל</a>
          </>
        ) : (
          <>
            <h1 className="mb-1 text-xl font-extrabold">הזמנה לארגון: {inv.org_name}</h1>
            <p className="mb-5 text-[13px] text-fg-muted">
              תוכלו לשתף רשימות ולהעביר משימות לאנשים בארגון. הרשימות הפרטיות שלכם נשארות רק שלכם.
            </p>
            {cur ? <p className="mb-4 text-[13px] text-coral">כבר יש לך ארגון ({cur.name}). צריך לעזוב אותו קודם, בדף הארגון.</p> : <JoinButton token={token} />}
          </>
        )}
      </div>
    </main>
  );
}
