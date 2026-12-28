import type { H3Event } from "h3";
import { beforeEach, expect, it, vi } from "vitest";

import { authenticateFluxDevice } from "./flux-device";
import { generateFluxToken } from "./flux-token";

const { lookup, write } = vi.hoisted(() => ({
  lookup: vi.fn(),
  write: vi.fn(),
}));
vi.mock("h3", () => ({
  getHeader: (event: { header: string }) => event.header,
}));
vi.mock("@/server/env", () => ({ getEnv: () => ({}) }));
vi.mock("@/server/db/client", () => ({
  getDb: () => ({
    select: () => ({
      from: () => ({
        innerJoin: () => ({ where: () => ({ limit: lookup }) }),
      }),
    }),
    update: () => ({ set: () => ({ where: write }) }),
  }),
}));

const event = { header: `Bearer ${generateFluxToken()}` } as unknown as H3Event;
const user = { id: "owner", isBanned: false };
beforeEach(() => vi.clearAllMocks());

it("coalesces activity writes while checking revocation and bans every time", async () => {
  lookup
    .mockResolvedValueOnce([
      { user, tokenId: "device", lastUsedAt: Date.now() },
    ])
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([
      { user: { ...user, isBanned: true }, lastUsedAt: null },
    ]);
  expect(await authenticateFluxDevice(event)).toBe(user);
  expect(await authenticateFluxDevice(event)).toBeNull();
  expect(await authenticateFluxDevice(event)).toBeNull();
  expect(lookup).toHaveBeenCalledTimes(3);
  expect(write).not.toHaveBeenCalled();
});

it.each([null, Date.now() - 61000])(
  "records first or stale activity (%s)",
  async (lastUsedAt) => {
    lookup.mockResolvedValueOnce([{ user, tokenId: "device", lastUsedAt }]);
    expect(await authenticateFluxDevice(event)).toBe(user);
    expect(write).toHaveBeenCalledTimes(1);
  },
);
