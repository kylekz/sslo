import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { plural } from "@/lib/format";
import { contentQuery } from "@/lib/queries/content";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

/** The bar at the top and the space for a page's content. */
export function Page({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const { changes } = useSuspenseQuery(contentQuery).data;

  return (
    <>
      <header className="flex h-12 shrink-0 items-center gap-2 border-b px-4">
        <SidebarTrigger className="-ml-1" />
        <Separator
          orientation="vertical"
          className="mr-2 data-vertical:h-4 data-vertical:self-auto"
        />
        <h1 className="text-sm font-medium">{title}</h1>
        {changes.length > 0 && (
          <Button
            variant="outline"
            size="sm"
            className="ml-auto"
            nativeButton={false}
            render={<Link to="/publish" />}
          >
            {plural(changes.length, "change")} to publish
          </Button>
        )}
      </header>
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4 p-4">
        {(description !== undefined || actions !== undefined) && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-muted-foreground">{description}</p>
            {actions}
          </div>
        )}
        {children}
      </main>
    </>
  );
}
