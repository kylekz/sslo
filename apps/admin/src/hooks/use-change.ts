import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

/** Runs a change to the game or its players, then loads everything again that may show it. */
export const useChange = <Input, Result>({
  change,
  onSuccess,
}: {
  change: (input: Input) => Promise<Result>;
  onSuccess: (result: Result, input: Input) => void;
}) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSuccess: async (result, input) => {
      await Promise.all(
        ["content", "catalog", "players", "activity"].map((key) =>
          queryClient.invalidateQueries({ queryKey: [key] }),
        ),
      );
      onSuccess(result, input);
    },
    onError: (error) => {
      console.error(error);
      toast.error("That did not work. Nothing was changed.");
    },
  });
};
