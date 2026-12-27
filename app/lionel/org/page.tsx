import { redirect } from "next/navigation";
import { LionelHeader } from "@/components/LionelHeader";
import { OrgPanel } from "@/components/lionel/OrgPanel";
import { orgMembers } from "@/lib/lionel/identity";
import { currentViewer } from "@/lib/lionel/viewer";
import { q } from "@/lib/lionel/db";

export const dynamic = "force-dynamic";
export const metadata = { title: "ליונל · ארגון" };

/** הארגון שלי: יצירה, חברים, קישור הזמנה והצטרפות לפי דומיין */
export default async function OrgPage() {
  const viewer = await currentViewer();
  if (!viewer) redirect("/lionel/login?next=/lionel/org");
  const { org, members } = await orgMembers(viewer.email);
  const [d] = org ? await q<{ domain: string }>(`SELECT domain FROM lionel_org_domains WHERE org_id = $1 LIMIT 1`, [org.id]) : [];
  return (
    <div className="min-h-screen">
      <LionelHeader title="ליונל" subtitle="ארגון" viewer={{ email: viewer.email, name: viewer.name, image: viewer.image }} />
      <OrgPanel me={viewer.email} org={org} members={members} domain={d?.domain ?? null} />
    </div>
  );
}
