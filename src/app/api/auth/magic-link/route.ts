import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { dbExecute } from "@/lib/db";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { email?: string; displayName?: string };
    const email = body.email?.trim().toLowerCase() ?? "";
    if (!email || !email.includes("@")) {
      return NextResponse.json(
        { error: "Please enter a valid email address." },
        { status: 400 }
      );
    }

    const token = crypto.randomBytes(24).toString("hex");
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 15 * 60 * 1000); // 15 minutes

    await dbExecute(
      `INSERT INTO magic_links (token, email, display_name, expires_at, used, created_at)
       VALUES ($1, $2, $3, $4, 0, $5)`,
      [
        token,
        email,
        body.displayName?.trim() || email.split("@")[0] || "Planeswalker",
        expiresAt.toISOString(),
        now.toISOString(),
      ]
    );

    const origin =
      process.env.NEXT_PUBLIC_APP_URL ||
      req.headers.get("origin") ||
      "http://localhost:3000";
    const verifyUrl = `${origin.replace(/\/$/, "")}/api/auth/magic-link/verify?token=${token}`;

    // If Resend is configured, dispatch real email
    let emailSent = false;
    if (process.env.RESEND_API_KEY) {
      try {
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: process.env.EMAIL_FROM || "EDH Deck Tracker <onboarding@resend.dev>",
            to: [email],
            subject: "Sign in to EDH Deck Tracker",
            html: `<p>Click the button below to sign in to your EDH Deck Tracker collection:</p><p><a href="${verifyUrl}">Sign In to EDH Deck Tracker</a></p><p>This link expires in 15 minutes.</p>`,
          }),
        });
        emailSent = res.ok;
      } catch {
        emailSent = false;
      }
    }

    return NextResponse.json({
      ok: true,
      emailSent,
      // When no email provider is configured, surface the instant magic link for zero-friction sign-in
      instantLink: emailSent ? undefined : `/api/auth/magic-link/verify?token=${token}`,
      message: emailSent
        ? `Magic link sent to ${email}. Check your inbox!`
        : `Magic link generated for ${email}. Click below to sign in instantly.`,
    });
  } catch (err) {
    console.error("POST /api/auth/magic-link error:", err);
    return NextResponse.json(
      { error: "Failed to generate magic link" },
      { status: 500 }
    );
  }
}
