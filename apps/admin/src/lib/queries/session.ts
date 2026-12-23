import { $fetchAdmin } from "@/lib/functions/session";
import { queryOptions } from "@tanstack/react-query";

/** The admin who is signed in, or null. */
export const adminQuery = queryOptions({
  queryKey: ["admin"],
  queryFn: ({ signal }) => $fetchAdmin({ signal }),
});
