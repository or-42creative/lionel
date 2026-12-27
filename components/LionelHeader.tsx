import Image from "next/image";
import { ThemeToggle } from "./ThemeToggle";
import { UserMenu, type ViewerProps } from "./UserMenu";

/** הכותרת של ליונל */
export function LionelHeader({ title, subtitle, logo = "/icons/lionel.png", viewer }: { title: string; subtitle?: string; logo?: string; viewer: ViewerProps }) {
  return (
    <header className="on-plum sticky top-0 z-40 bg-plum">
      <div className="mx-auto flex h-16 max-w-[1200px] items-center gap-3 px-4 lg:px-6">
        <a href="/lionel" className="flex shrink-0 items-center gap-2.5" aria-label="ליונל">
          <Image src={logo} alt="" width={40} height={40} className="size-10 rounded-full bg-white object-cover ring-2 ring-white/70" priority />
        </a>
        <div className="min-w-0 leading-tight">
          <h1 className="truncate text-[15px] font-extrabold tracking-tight">{title}</h1>
          {subtitle ? <p className="truncate text-[10.5px] font-medium text-fg-faint">{subtitle}</p> : null}
        </div>
        <div className="ms-auto flex items-center gap-2">
          <ThemeToggle />
          <UserMenu viewer={viewer} />
        </div>
      </div>
    </header>
  );
}
