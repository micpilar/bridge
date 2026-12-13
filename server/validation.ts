import { z } from 'zod';

export const seatSchema = z.enum(['N', 'E', 'S', 'W']);
export const strainSchema = z.enum(['C', 'D', 'H', 'S', 'NT']);
export const suitSchema = z.enum(['C', 'D', 'H', 'S']);
export const scoringModeSchema = z.enum(['chicago', 'rubber', 'single']);
export const botLevelSchema = z.enum(['friendly', 'club', 'expert']);
export const visibilitySchema = z.enum(['public', 'private']);
export const seatKindSchema = z.enum(['human', 'bot', 'empty']);

export const cardSchema = z.object({
  suit: suitSchema,
  rank: z.number().int().min(2).max(14)
});

export const callSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('pass') }),
  z.object({ type: z.literal('double') }),
  z.object({ type: z.literal('redouble') }),
  z.object({
    type: z.literal('bid'),
    level: z.number().int().min(1).max(7),
    strain: strainSchema
  })
]);

export const roomCreateSchema = z.object({
  name: z.string().max(120),
  visibility: visibilitySchema,
  scoringMode: scoringModeSchema,
  botLevel: botLevelSchema,
  seats: z.object({
    N: seatKindSchema,
    E: seatKindSchema,
    S: seatKindSchema,
    W: seatKindSchema
  }),
  solo: z.boolean().optional()
});

export const roomJoinSchema = z.object({
  code: z.string().min(1).max(16),
  spectator: z.boolean().optional()
});

export const roomSeatSchema = z.object({ seat: seatSchema });

export const roomConfigureSchema = z.object({
  seat: seatSchema,
  kind: seatKindSchema,
  level: botLevelSchema.optional()
});

export const auctionCallSchema = z.object({ call: callSchema });

export const playCardSchema = z.object({
  card: cardSchema
});

export const playClaimSchema = z.object({
  tricks: z.number().int().min(0).max(13)
});

export const playClaimRespondSchema = z.object({
  accept: z.boolean()
});

export const playUndoRespondSchema = z.object({
  accept: z.boolean()
});

export const chatSendSchema = z.object({
  text: z.string().max(1000),
  emote: z.boolean().optional()
});

export const inviteSendSchema = z.object({
  playerId: z.string().min(1).max(128),
  code: z.string().min(1).max(16)
});
