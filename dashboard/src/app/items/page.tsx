import { Suspense } from "react";
import { ScrapedItemsContent } from "./items-content";
import { Loading } from "@/components/ui/loading";

export default function ScrapedItemsPage() {
  return (
    <Suspense fallback={<Loading text="Loading scraped items..." />}>
      <ScrapedItemsContent />
    </Suspense>
  );
}
