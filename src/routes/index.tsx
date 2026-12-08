import { createFileRoute, redirect } from "@tanstack/react-router";

// Redirect in beforeLoad, not with a <Navigate> component: a component redirect raced the
// layout's onboarding redirect (to /welcome) and froze the page on "/" for new visitors.
export const Route = createFileRoute("/")({
  beforeLoad: () => {
    throw redirect({ to: "/floor", replace: true });
  },
});
