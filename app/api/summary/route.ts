import { NextResponse } from "next/server";
import { prisma } from "../../../lib/prisma";
import { summarizeTranscript } from "../../../lib/gemini";
import { generateSummarySchema, validatePayload } from "../../../lib/schemas";

export async function POST(request: Request) {
    const body = await request.json();
    const validation = validatePayload(generateSummarySchema, body);
    
    if (!validation.success) {
        return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const { sessionId } = validation.data;

    const session = await prisma.session.findUnique({ where: { id: sessionId } });
    if (!session || !session.transcript) {
        return NextResponse.json({ error: "No transcript found" }, { status: 404 });
    }

    const summary = await summarizeTranscript(session.transcript);
    await prisma.session.update({ where: { id: session.id }, data: { summary } });

    return NextResponse.json({ summary });
}