import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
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
  Clock01Icon,
  CloudUploadIcon,
  GiftIcon,
  Image01Icon,
  Logout01Icon,
  MusicNote01Icon,
  ShoppingBag01Icon,
  UserMultipleIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Link, useLocation, useRouter } from "@tanstack/react-router";

const PAGES = [
  { to: "/", title: "Schedule", icon: Calendar03Icon },
  { to: "/themes", title: "Themes", icon: Image01Icon },
  { to: "/shop", title: "Shop", icon: ShoppingBag01Icon },
  { to: "/rewards", title: "Song rewards", icon: MusicNote01Icon },
  { to: "/publish", title: "Publish", icon: CloudUploadIcon },
  { to: "/players", title: "Players", icon: UserMultipleIcon },
  { to: "/gifts", title: "Gifts", icon: GiftIcon },
  { to: "/activity", title: "Activity", icon: Clock01Icon },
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
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {PAGES.map(({ to, title, icon }) => (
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
