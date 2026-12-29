import type { Metadata, Viewport } from "next";
import { avatarLooks } from "@/lib/lionel/gameServer";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { LionelHeader } from "@/components/LionelHeader";
import { LionelApp } from "@/components/lionel/LionelApp";
import { orgEmails, orgPhotos } from "@/lib/lionel/identity";
import { currentViewer } from "@/lib/lionel/viewer";
import { dbConfigured } from "@/lib/db";
import { sync } from "@/lib/lionel/service";
import { GAMER_LOGO } from "@/components/lionel/gameArt";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "ליונל · משימות שצריך לנהל",
  description: "משימות, מעקבים ורשימות משותפות",
  // אפליקציה להתקנה (אנדרואיד: "הוספה למסך הבית"), עם האוואטר של ליונל כסמל
  manifest: "/lionel/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/lionel/icon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/lionel/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    shortcut: "/lionel/favicon.ico",
    apple: "/lionel/apple-touch-icon.png",
  },
  appleWebApp: { capable: true, title: "ליונל", statusBarStyle: "default" },
};

export const viewport: Viewport = { themeColor: "#3f0d45" };

export default async function LionelPage() {
  const viewer = await currentViewer();
  if (!viewer) redirect("/lionel/login");

  const header = (logo?: string) => (
    <LionelHeader
      title="ליונל"
      subtitle="משימות שצריך לנהל"
      logo={logo}
      viewer={{ email: viewer.email, name: viewer.name, image: viewer.image }}
    />
  );

  if (!dbConfigured) {
    return (
      <div className="min-h-screen">
        {header()}
        <p className="mx-auto mt-6 max-w-[820px] rounded-2xl border border-orange/35 bg-orange/10 px-4 py-3 text-[13px]">
          <strong className="font-bold text-orange">אין מסד נתונים מחובר.</strong>
        </p>
      </div>
    );
  }

  // הנתונים נטענים בשרת ומגיעים עם הדף: אין מסך "טוען"
  const [initial, photos] = await Promise.all([sync({ email: viewer.email, name: viewer.name }), orgPhotos(viewer.email, viewer.image)]);
  // האווטארים של מי שבגיימינג: רק של אנשים מהארגון שלי
  const looks = await orgEmails(viewer.email).then(avatarLooks).catch(() => ({}));
  // הסביבה האחרונה (עבודה / פרטי) נשמרת בעוגייה, כדי שהדף ייפתח בצבע הנכון בלי הבהוב
  // בלי ארגון יש רק פרטי
  const initialSpace = !initial.org || (await cookies()).get("lionel_space")?.value === "private" ? "private" : "work";

  return (
    <div className="min-h-screen">
      {/* במצב גיימינג: ליונל עם אוזניות */}
      {header(initial.game?.enabled ? GAMER_LOGO : undefined)}
      <LionelApp initial={initial} initialSpace={initialSpace} photos={photos} looks={looks} />
    </div>
  );
}
