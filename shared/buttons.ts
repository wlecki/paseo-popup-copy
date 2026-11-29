import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

/** Which popup buttons show. Every button is on by default. */
export const buttonSettings = defineSettings({
  id: "buttons",
  scope: "host",
  version: 1,
  schema: z.object({
    text: z.boolean().default(true),
    markdown: z.boolean().default(true),
    code: z.boolean().default(true),
    quoteCopy: z.boolean().default(true),
    addToChat: z.boolean().default(true),
  }),
});

export type Buttons = z.output<typeof buttonSettings.schema>;
export const allButtons: Buttons = buttonSettings.schema.parse({});
