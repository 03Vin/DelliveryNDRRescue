import { ConversationState } from "./agent/conversation";

// Global store persisted across hot-reloads in dev
const globalForStore = globalThis as unknown as {
  __ndrConversations?: Map<string, ConversationState>;
};

export const conversationStore: Map<string, ConversationState> =
  globalForStore.__ndrConversations ?? new Map<string, ConversationState>();

if (process.env.NODE_ENV !== "production") {
  globalForStore.__ndrConversations = conversationStore;
}

export function getOpsMetrics() {
  const all = Array.from(conversationStore.values());
  const contacted = all.length;
  const resolved = all.filter((c) => c.status === "resolved").length;
  const rto = all.filter((c) => c.status === "rto").length;
  const escalated = all.filter((c) => c.status === "escalated").length;
  const optedOut = all.filter((c) => c.status === "opted_out").length;

  const rescuedPct =
    contacted > 0 ? Math.round((resolved / contacted) * 100) : 0;

  const resolvedTimes = all
    .filter((c) => c.status === "resolved" || c.status === "rto")
    .map(
      (c) =>
        (new Date(c.updatedAt).getTime() - new Date(c.createdAt).getTime()) /
        1000
    );

  const avgResolveSeconds =
    resolvedTimes.length > 0
      ? Math.round(
          resolvedTimes.reduce((a, b) => a + b, 0) / resolvedTimes.length
        )
      : 0;

  const totalCostInr = all.reduce((sum, c) => sum + c.estimatedCostInr, 0);
  const costPerRescuedInr =
    resolved > 0 ? Number((totalCostInr / resolved).toFixed(2)) : 0;

  return {
    contacted,
    resolved,
    rto,
    escalated,
    optedOut,
    rescuedPct,
    avgResolveSeconds,
    costPerRescuedInr,
  };
}
