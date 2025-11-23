import { NextResponse } from "next/server";
import { prisma } from "../../../lib/prisma";
import { createSessionSchema, validatePayload } from "../../../lib/schemas";

export async function POST(request: Request) {
    const body = await request.json();
    const validation = validatePayload(createSessionSchema, body);
    
    if (!validation.success) {
        return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const { userId, sessionId: providedSessionId } = validation.data;

    // Ensure user exists
    await prisma.user.upsert({
        where: { id: userId },
        update: {},
        create: {
            id: userId,
            email: `${userId}@example.com`
        }
    });

    // Create or update session
    const sessionId = providedSessionId || crypto.randomUUID();
    await prisma.session.upsert({
        where: { id: sessionId },
        update: { status: "recording" },
        create: { id: sessionId, userId, status: "recording" }
    });

    return NextResponse.json({ sessionId });
}

export async function GET() {
    const sessions = await prisma.session.findMany({
        orderBy: { createdAt: "desc" },
        select: {
            id: true,
            status: true,
            createdAt: true,
            summary: true
        }
    });
    return NextResponse.json({ sessions });
}

export async function DELETE(request: Request) {
    try {
        const { searchParams } = new URL(request.url);
        const sessionId = searchParams.get("id");

        if (!sessionId) {
            return NextResponse.json({ error: "Session ID required" }, { status: 400 });
        }

        // Delete associated segments first (cascade)
        await prisma.segment.deleteMany({
            where: { sessionId }
        });

        // Delete the session
        await prisma.session.delete({
            where: { id: sessionId }
        });

        return NextResponse.json({ success: true, message: "Session deleted" });
    } catch (error) {
        console.error("Error deleting session:", error);
        return NextResponse.json({ error: "Failed to delete session" }, { status: 500 });
    }
}