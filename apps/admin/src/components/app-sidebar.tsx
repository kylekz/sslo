import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { $signOut } from "@/lib/functions/session";
import { contentQuery } from "@/lib/queries/content";
import {
  Calendar03Icon,
  CheckListIcon,
  Clock01Icon,
  CloudUploadIcon,
  FrameIcon,
  GiftIcon,
  Image01Icon,
  ImageCompositionIcon,
  Logout01Icon,
  MicIcon,
  MusicNote01Icon,
  MusicNote02Icon,
  News01Icon,
  PackageIcon,
  PartyIcon,
  ShoppingBag01Icon,
  UserAdd01Icon,
  UserCircleIcon,
  UserGroupIcon,
  UserMultipleIcon,
  VoiceIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Link, useLocation, useRouter } from "@tanstack/react-router";

const SECTIONS = [
  {
    title: "Collection",
    pages: [
      { to: "/themes", title: "Themes", icon: Image01Icon },
      { to: "/groups", title: "Groups", icon: UserGroupIcon },
      { to: "/artists", title: "Artists", icon: MicIcon },
      { to: "/songs", title: "Songs", icon: MusicNote02Icon },
      { to: "/edges", title: "Card edges", icon: FrameIcon },
      { to: "/wallpapers", title: "Wallpapers", icon: ImageCompositionIcon },
      { to: "/profiles", title: "Profile pictures", icon: UserCircleIcon },
      { to: "/artist-packs", title: "Artist packs", icon: VoiceIcon },
    ],
  },
  {
    title: "Game",
    pages: [
      { to: "/", title: "Schedule", icon: Calendar03Icon },
      { to: "/events", title: "Events", icon: PartyIcon },
      { to: "/news", title: "News", icon: News01Icon },
      { to: "/missions", title: "Daily missions", icon: CheckListIcon },
      { to: "/shop", title: "Shop", icon: ShoppingBag01Icon },
      { to: "/offers", title: "Offers", icon: PackageIcon },
      { to: "/rewards", title: "Song rewards", icon: MusicNote01Icon },
      { to: "/welcome", title: "Welcome gifts", icon: UserAdd01Icon },
      { to: "/publish", title: "Publish", icon: CloudUploadIcon },
    ],
  },
  {
    title: "Players",
    pages: [
      { to: "/players", title: "Players", icon: UserMultipleIcon },
      { to: "/gifts", title: "Gifts", icon: GiftIcon },
      { to: "/activity", title: "Activity", icon: Clock01Icon },
    ],
  },
] as const;

export function AppSidebar({ username }: { username: string }) {
  const { changes } = useSuspenseQuery(contentQuery).data;
  const { setOpenMobile } = useSidebar();
  const pathname = useLocation({ select: (location) => location.pathname });
  const router = useRouter();
  const queryClient = useQueryClient();
  const signOut = useMutation({
    mutationFn: () => $signOut(),
    onSuccess: async () => {
      queryClient.clear();
      await router.navigate({ to: "/sign-in" });
    },
  });

  return (
    <Sidebar>
      <SidebarHeader>
        <span className="px-2 py-1 text-sm font-medium">SSLO admin</span>
      </SidebarHeader>
      <SidebarContent>
        {SECTIONS.map((section) => (
          <SidebarGroup key={section.title}>
            <SidebarGroupLabel>{section.title}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {section.pages.map(({ to, title, icon }) => (
                  <SidebarMenuItem key={to}>
                    <SidebarMenuButton
                      isActive={to === "/" ? pathname === to : pathname.startsWith(to)}
                      onClick={() => setOpenMobile(false)}
                      render={<Link to={to} />}
                    >
                      <HugeiconsIcon icon={icon} strokeWidth={2} />
                      <span>{title}</span>
                    </SidebarMenuButton>
                    {to === "/publish" && changes.length > 0 && (
                      <SidebarMenuBadge>{changes.length}</SidebarMenuBadge>
                    )}
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarFooter>
        <span className="truncate px-2 text-xs text-muted-foreground">Signed in as {username}</span>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton disabled={signOut.isPending} onClick={() => signOut.mutate()}>
              <HugeiconsIcon icon={Logout01Icon} strokeWidth={2} />
              <span>Sign out</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
