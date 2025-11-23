import { NextResponse } from "next/server";
import { prisma } from "../../../lib/prisma";
import { createSegmentSchema, validatePayload } from "../../../lib/schemas";

export async function POST(request: Request) {
    const body = await request.json();
    const validation = validatePayload(createSegmentSchema, body);
    
    if (!validation.success) {
        return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const { sessionId, content, startMs, endMs, speaker } = validation.data;
    
    await prisma.segment.create({
        data: {
            sessionId,
            content,
            startMs,
            endMs,
            speaker,
        }
    });

    return NextResponse.json({ ok: true });
}