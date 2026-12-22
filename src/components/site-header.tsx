import Link from "next/link";
import { LogoutButton } from "./account/logout-button";
import { NavLink } from "./nav-link";
import { Icon } from "./ui/icons";

const ITEM = "inline-flex min-h-11 items-center px-2 sm:px-3";

/** On phones there is no room for "Log out", so it is on the profile page as well. */
export function SiteHeader({ signedIn }: { signedIn: boolean }) {
  return (
    <header className="bg-band text-on-band [--action:var(--marigold)]">
      <div className="flex min-h-14 items-center justify-between gap-2 px-3 sm:px-5">
        <Link href="/" className="inline-flex min-h-11 items-center gap-2 font-display text-xl whitespace-nowrap sm:text-2xl">
          <span className="hidden text-marigold sm:block">
            <Icon name="tiffin" className="size-6" />
          </span>
          Twiggy Genie
        </Link>
        <nav aria-label="Main" className="flex items-center text-sm font-semibold sm:text-base">
          {signedIn ? (
            <>
              <NavLink href="/orders" className={ITEM}>Orders</NavLink>
              <NavLink href="/profile" className={ITEM}>Profile</NavLink>
              <NavLink href="/connect" className={ITEM}>Connect</NavLink>
              <LogoutButton className={`${ITEM} hidden! sm:inline-flex!`} />
            </>
          ) : (
            <>
              <NavLink href="/login" className={ITEM}>Log in</NavLink>
              <NavLink href="/signup" className={ITEM}>Sign up</NavLink>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
