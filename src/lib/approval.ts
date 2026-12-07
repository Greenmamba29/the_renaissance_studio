// Approval eligibility lives in the core engine; re-exported here so UI modules don't import hil directly.
export { canApprove, humanGated, needsNote as requiresNote } from "@/core/hil";
