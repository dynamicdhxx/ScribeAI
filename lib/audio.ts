import { spawn } from "child_process";

export async function convertWebmToWav(buffer: Buffer): Promise<Buffer> {
    return new Promise((resolve, reject) => {
        const ffmpeg = spawn("ffmpeg", [
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            "pipe:0",
            "-f",
            "wav",
            "-acodec",
            "pcm_s16le",
            "-ac",
            "1",
            "-ar",
            "16000",
            "pipe:1"
        ]);

        const chunks: Buffer[] = [];

        ffmpeg.stdout.on("data", (data) => chunks.push(data));
        ffmpeg.stderr.on("data", (data) => {
            console.error("ffmpeg:", data.toString());
        });

        ffmpeg.on("error", (error) => {
            reject(new Error(`Failed to start ffmpeg: ${error.message}`));
        });

        ffmpeg.on("close", (code) => {
            if (code === 0) {
                resolve(Buffer.concat(chunks));
            } else {
                reject(new Error(`ffmpeg exited with code ${code}`));
            }
        });

        ffmpeg.stdin.write(buffer);
        ffmpeg.stdin.end();
    });
}

