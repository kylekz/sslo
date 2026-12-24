import { EventPicture } from "@/components/event-form";
import { useChange } from "@/hooks/use-change";
import { addressOf, englishAddressOf } from "@/lib/picture-address";
import { REFUSALS } from "@/lib/refusals";
import { type UploadedKind, uploadPicture } from "@/lib/uploads";
import { toast } from "sonner";

/** A picture that is kept as soon as it is picked, so that the form only has to hold its path. */
export function UploadedPicture({
  kind,
  path,
  isLocalized = false,
  onUpload,
  ...picture
}: {
  label: string;
  hint: string;
  className: string;
  kind: UploadedKind;
  path: string | null;
  /** Whether the game adds its language to the name of the file. */
  isLocalized?: boolean;
  onUpload: (path: string) => void;
}) {
  const upload = useChange({
    change: (file: File) => uploadPicture(kind, file),
    onSuccess: (saved) => {
      if (saved === null) toast.error(REFUSALS.unusable_picture);
      else onUpload(saved);
    },
  });
  return (
    <EventPicture
      {...picture}
      picture={path && (isLocalized ? englishAddressOf(path) : addressOf(path))}
      isPending={upload.isPending}
      onPick={(file) => upload.mutate(file)}
    />
  );
}
