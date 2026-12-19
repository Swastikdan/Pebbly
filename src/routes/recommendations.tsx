import { createFileRoute, notFound } from "@tanstack/react-router";
import * as v from "valibot";

import { getUserRecommendationAccess } from "@/server/fns/recommendations";
import { unwrap } from "@/server/schema/common";

export const recommendationsSearchSchema = v.object({
  activeId: v.optional(v.string()),
});

export type RecommendationsSearch = v.InferOutput<
  typeof recommendationsSearchSchema
>;

export const Route = createFileRoute("/recommendations")({
  validateSearch: recommendationsSearchSchema,
  loader: async () => {
    const access = await unwrap(getUserRecommendationAccess()).catch(() => ({
      hasAccess: false as const,
      reason: "not_authenticated" as const,
    }));

    if (!access.hasAccess) {
      throw notFound();
    }

    const userId = "userId" in access ? access.userId : undefined;

    return {
      userId,
    };
  },
  head: () => ({
    meta: [
      { title: "Discover | Pebbly" },
      {
        name: "description",
        content: "Find movies and shows by mood, story or a title you love.",
      },
    ],
  }),
});
