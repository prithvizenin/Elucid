import { NextResponse } from "next/server";
import { analyse } from "@/lib/engine";
import { callAIWithFallback } from "@/lib/ai";
import { RULEBOOKS } from "@/lib/rulebooks";
import { AnalyseRequestSchema, FindingSchema, type AnalyseRequest, type WorkType } from "@/lib/validate";
import type { AnalyseResult, Finding } from "@/lib/types";

const WORK_TYPES: WorkType[] = ["video", "graphic", "web", "other"];

// In-memory rate limit: max 20 requests per 60s per IP.
const rateLimit = new Map<string, { count: number; reset: number }>();
function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = rateLimit.get(ip);
  if (!entry || now > entry.reset) {
    rateLimit.set(ip, { count: 1, reset: now + 60_000 });
    return true;
  }
  if (entry.count >= 20) return false;
  entry.count++;
  return true;
}

function validateGeminiFinding(
  workType: WorkType,
  message: string,
  f: unknown,
  seq: number,
): Finding | null {
  const raw = f as Record<string, unknown>;
  // Normalize case: Gemini may return capitalized enum values.
  if (typeof raw.category === "string") {
    raw.category = raw.category.toLowerCase();
  }
  if (typeof raw.status === "string") {
    raw.status = raw.status.toLowerCase();
  }
  if (typeof raw.priority === "string") {
    raw.priority = raw.priority.toLowerCase();
  }
  if (typeof raw.provenance === "string") {
    raw.provenance = raw.provenance.toLowerCase();
  }
  // Gemini doesn't supply an id; generate one.
  if (!raw.id) {
    raw.id = "req_" + ("00" + seq).slice(-3);
  }

  const parsed = FindingSchema.safeParse(raw);
  if (!parsed.success) return null;
  const { data } = parsed;

  if (data.decisionId === null) return null;

  const pack = RULEBOOKS[workType];
  if (!pack.decisions.some((d) => d.id === data.decisionId)) return null;

  if (data.status === "confirmed" || data.status === "unclear") {
    const quote = data.source_quote;
    const start = data.source_start ?? 0;
    const end = data.source_end ?? 0;

    // Re-compute offsets from the quote in the message (Gemini may be off by one).
    // The quote must appear exactly in the message.
    let resolvedStart = start;
    let resolvedEnd = end;
    if (typeof quote === "string" && quote.length > 0) {
      const idx = message.indexOf(quote);
      if (idx === -1) return null; // quote not found in message at all
      resolvedStart = idx;
      resolvedEnd = idx + quote.length;
    } else {
      return null; // confirmed/unclear must have a quote
    }

    // Validate the original offsets were close (within 2 chars) — if not, still accept
    // since we re-computed them, but log for review.
    const offsetDiff = Math.abs(resolvedStart - start) + Math.abs(resolvedEnd - end);
    const offsetWarning = offsetDiff > 2;

    return {
      ...data,
      source_start: resolvedStart,
      source_end: resolvedEnd,
      reason: offsetWarning
        ? data.reason + " (offsets adjusted to match message)"
        : data.reason,
    };
  }

  if (data.status === "missing") {
    if (data.source_quote !== null || data.source_start !== null || data.source_end !== null) return null;
    return data;
  }

  return null;
}

export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for") ?? "unknown";
  if (!checkRateLimit(ip)) {
    return NextResponse.json({ error: "Too many requests. Please retry later." }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = AnalyseRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request. workType must be video/graphic/web/other and message must be 1-5000 chars." },
      { status: 400 },
    );
  }

  const { workType, message } = parsed.data;

  try {
    // Deterministic engine is the reliable baseline.
    const deterministic = analyse(workType, message);

    let aiUsable = false;
    const aiErrors: string[] = [];

    try {
      const { result: ai, errors } = await callAIWithFallback({ workType, message });
      aiErrors.push(...errors);

      // Only merge Gemini findings when there are rulebook decisions to match against.
      if (RULEBOOKS[workType].decisions.length > 0) {
        const byId = new Map<string, Finding>();
        deterministic.findings.forEach((f) => { if (f.decisionId) byId.set(f.decisionId, f); });

        ai.findings.forEach((f, i) => {
          const v = validateGeminiFinding(workType, message, f, i + 1);
          if (v && v.decisionId) {
            byId.set(v.decisionId, v);
            aiUsable = true;
          }
        });

        // Rebuild findings in rulebook order.
        const merged: Finding[] = [];
        for (const d of RULEBOOKS[workType].decisions) {
          const g = byId.get(d.id);
          const det = deterministic.findings.find((f) => f.decisionId === d.id);
          merged.push(g ?? det ?? {
            id: "req_" + ("00" + (merged.length + 1)).slice(-3),
            category: (d.category as Finding["category"]),
            requirement: d.label,
            status: "missing",
            source_quote: null,
            source_start: null,
            source_end: null,
            reason: "Not mentioned in the client's message.",
            priority: d.priority,
            provenance: "client_wording",
            decisionId: d.id,
          });
        }
        deterministic.findings = merged;
      }

      // Add model conflicts as prompts to check.
      ai.conflicts.forEach((c) => {
        deterministic.conflicts.push({ title: c.title, detail: c.detail + " (model suggestion — verify)" });
      });
      aiUsable = true;
    } catch (err) {
      // AI backends unavailable — deterministic results stand.
      deterministic.conflicts.push({ title: "AI model error", detail: String((err as Error)?.message) });
    }

    const resolved = deterministic.findings.filter((f) => f.status === "confirmed").length;
    const total = workType === "other" ? deterministic.findings.length : (RULEBOOKS[workType].decisions.length || deterministic.findings.length);

    const rank: Record<string, number> = { high: 0, medium: 1, low: 2 };
    const open = deterministic.findings.filter((f) => f.status !== "confirmed").sort((a, b) => rank[a.priority] - rank[b.priority]);

    const decisionOf = (f: Finding) => RULEBOOKS[workType].decisions.find((d) => d.id === f.decisionId) ?? null;
    const questionFor = (f: Finding): string => {
      const d = decisionOf(f);
      return d ? d.question : `Can you clarify '${f.requirement}'?`;
    };

    if (!aiUsable) {
      const errDetail = aiErrors.length ? aiErrors.join("; ") : "Both AI backends unavailable";
      deterministic.conflicts.push({ title: "AI model error", detail: errDetail });
    }

    const result: AnalyseResult = {
      findings: deterministic.findings,
      score: { resolved, total },
      risks: open.map((f) => ({ findingId: f.id, label: f.requirement, priority: f.priority, reason: decisionOf(f)?.riskReason ?? f.reason, question: questionFor(f) })),
      questions: open.map((f) => ({ findingId: f.id, label: f.requirement, priority: f.priority, text: questionFor(f) })),
      conflicts: deterministic.conflicts,
    };

    return NextResponse.json({ ...result, workType }, { status: 200 });
  } catch (err) {
    return NextResponse.json({ error: "Analysis failed.", detail: String((err as Error)?.message) }, { status: 500 });
  }
}
