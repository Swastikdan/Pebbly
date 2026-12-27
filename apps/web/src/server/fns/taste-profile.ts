import { createServerFn } from "@tanstack/react-start";

import {
  getTasteProfileOperation,
  resetTasteProfileOperation,
  updateTasteProfileOperation,
} from "../services/taste-profile";
import { authedFn } from "./rpc";

export const getTasteProfile = createServerFn({ method: "POST" }).handler(() =>
  authedFn(getTasteProfileOperation.policy, {}, getTasteProfileOperation.run),
);

export const updateTasteProfile = createServerFn({ method: "POST" })
  .validator(updateTasteProfileOperation.schema)
  .handler(({ data }) =>
    authedFn(
      updateTasteProfileOperation.policy,
      data,
      updateTasteProfileOperation.run,
    ),
  );

export const resetTasteProfile = createServerFn({ method: "POST" }).handler(
  () =>
    authedFn(
      resetTasteProfileOperation.policy,
      {},
      resetTasteProfileOperation.run,
    ),
);
