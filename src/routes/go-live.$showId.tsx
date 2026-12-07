import { createFileRoute } from "@tanstack/react-router";
import GoLive from "@/features/GoLive";
import { pageHead } from "@/lib/head";

export const Route = createFileRoute("/go-live/$showId")({
  head: () =>
    pageHead(
      "Go Live",
      "Bring a Zoom call or OBS scene onto the floor and restream it to other platforms.",
    ),
  component: Page,
});

function Page() {
  const { showId } = Route.useParams();
  return <GoLive key={showId} showId={showId} />;
}
