import { toast } from "sonner";

export async function copy(text: string, copied: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(copied);
  } catch {
    toast.error("Copying was blocked. Select the text and copy it yourself.");
  }
}
