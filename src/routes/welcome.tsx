import { createFileRoute } from "@tanstack/react-router";
import Page from "@/features/Welcome";
import { pageHead } from "@/lib/head";

export const Route = createFileRoute("/welcome")({
  head: () => pageHead("Welcome", "Set up The Renaissance in three questions."),
  component: Page,
});
