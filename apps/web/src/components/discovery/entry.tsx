import { Link } from "@tanstack/react-router";

import type { DiscoverySeed } from "@/domain/discovery";
import { Button } from "@/components/ui/button";
import { Sparkles } from "@/components/ui/hugeicons";
import { usePermissions } from "@/hooks/use-permissions";

declare module "@tanstack/react-router" {
  interface HistoryState {
    discoverSeeds?: DiscoverySeed[];
  }
}

export function DiscoverEntry({ seed }: { seed?: DiscoverySeed }) {
  const { isSignedIn, loading, hasFeature } = usePermissions();
  if (!isSignedIn || loading || !hasFeature("ai-recommendations")) return null;

  return (
    <Button
      variant={seed ? "outline" : "default"}
      size="lg"
      className="ph-no-capture"
      render={
        <Link
          to="/recommendations"
          state={seed ? { discoverSeeds: [seed] } : {}}
          preload={false}
        />
      }
    >
      <Sparkles aria-hidden="true" />
      {seed ? "Find something like this" : "Help me choose"}
    </Button>
  );
}
