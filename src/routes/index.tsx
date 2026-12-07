import { Navigate, createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/head";

export const Route = createFileRoute("/")({
  head: () =>
    pageHead(
      "The live wholesale floor",
      "Sell on live video while an AI sourcing agent pulls factory-direct quotes.",
    ),
  component: () => <Navigate to="/floor" replace />,
});
