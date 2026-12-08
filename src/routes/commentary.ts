import { Router } from "express";
import { desc, eq } from "drizzle-orm";
import { db } from "../db/db.js";
import { commentary } from "../db/schema.js";
import {
    createCommentarySchema,
    listCommentryQuerySchema,
} from "../validation/commentry.js";
import { matchIdParamSchema } from "../validation/matches.js";

export const commentaryRouter = Router({ mergeParams: true });

const MAX_LIMIT = 100;

commentaryRouter.get("/", async (req, res) => {
    const parsedParams = matchIdParamSchema.safeParse(req.params);

    if (!parsedParams.success) {
        return res.status(400).json({
            error: "Invalid match id",
            details: JSON.stringify(parsedParams.error),
        });
    }

    const parsedQuery = listCommentryQuerySchema.safeParse(req.query);

    if (!parsedQuery.success) {
        return res.status(400).json({
            error: "Invalid query parameters",
            details: JSON.stringify(parsedQuery.error),
        });
    }

    const limit = Math.min(parsedQuery.data.limit ?? MAX_LIMIT, MAX_LIMIT);

    try {
        const data = await db
            .select()
            .from(commentary)
            .where(eq(commentary.matchId, parsedParams.data.id))
            .orderBy(desc(commentary.createdAt))
            .limit(limit);

        return res.json({ data });
    } catch {
        return res
            .status(500)
            .json({ error: "Unable to retrieve commentary for this match." });
    }
});

commentaryRouter.post("/", async (req, res) => {
    const parsedParams = matchIdParamSchema.safeParse(req.params);

    if (!parsedParams.success) {
        return res.status(400).json({
            error: "Invalid match id",
            details: JSON.stringify(parsedParams.error),
        });
    }

    const parsedBody = createCommentarySchema.safeParse(req.body);

    if (!parsedBody.success) {
        return res.status(400).json({
            error: "Invalid commentary data",
            details: JSON.stringify(parsedBody.error),
        });
    }

    try {
        const [createdCommentary] = await db
            .insert(commentary)
            .values({
                matchId: parsedParams.data.id,
                minute: parsedBody.data.minutes,
                sequence: parsedBody.data.sequence,
                period: parsedBody.data.period,
                eventType: parsedBody.data.eventType,
                actor: parsedBody.data.actor,
                team: parsedBody.data.team,
                message: parsedBody.data.message,
                metadata: parsedBody.data.metadata,
                tags: parsedBody.data.tags,
            })
            .returning();

            if(res.app.locals.broadcastCommentary){
                res.app.locals.broadcastCommentary(createdCommentary?.matchId, createdCommentary)
            }

        return res.status(201).json({ commentary: createdCommentary });
    } catch(error: unknown) {
        return res
            .status(500)
            .json({ error: "Unable to create commentary for this match.", data: error });
    }
});