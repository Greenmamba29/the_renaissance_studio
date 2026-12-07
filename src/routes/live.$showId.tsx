import { createFileRoute } from "@tanstack/react-router";
import LiveRoom from "@/features/LiveRoom";
import { pageHead } from "@/lib/head";

export const Route = createFileRoute("/live/$showId")({
  head: () => pageHead("Live show", "A live wholesale show with the sourcing agent listening."),
  component: Page,
});

function Page() {
  const { showId } = Route.useParams();
  return <LiveRoom key={showId} showId={showId} />;
}
