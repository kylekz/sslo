import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

/** Runs a change to the game or its players, then loads everything again that may show it. */
export const useChange = <Result, Input = void>({
  change,
  onSuccess,
}: {
  change: (input: Input) => Promise<Result>;
  onSuccess: (result: Result) => void;
}) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSuccess: async (result) => {
      await Promise.all(
        ["content", "catalog", "players", "activity"].map((key) =>
          queryClient.invalidateQueries({ queryKey: [key] }),
        ),
      );
      onSuccess(result);
    },
    onError: (error) => {
      console.error(error);
      toast.error("That did not work. Nothing was changed.");
    },
  });
};
