import { describe, expect, it } from "vitest";
import { demoEmails } from "../lib/demo/emails";
import { detectJob, companyKey } from "../lib/jobs/detect";
import { deriveStage, mergeDetection, needsFollowUp, pipelineStats } from "../lib/jobs/merge";
import { classifyIntent } from "../lib/classify";
import type { JobApplication, JobEvent } from "../lib/types";

const NOW = Date.parse("2026-12-11T12:00:00Z");
const emails = demoEmails(NOW);

describe("detectJob on demo fixtures", () => {
  for (const e of emails) {
    if (!e.expect) continue;
    it(`${e.subject}`, () => {
      const d = detectJob(e);
      expect(d.stage, d.reasons.join(" | ")).toBe(e.expect!.stage);
      expect(d.isJob).toBe(e.expect!.stage !== null);
      if (e.expect!.company) expect(d.company, d.reasons.join(" | ")).toBe(e.expect!.company);
      if (e.expect!.role) expect(d.role).toBe(e.expect!.role);
    });
  }

  it("extracts relative and absolute deadlines", () => {
    const oa = emails.find((e) => e.subject.startsWith("Next step: Online assessment"))!;
    const d = detectJob(oa);
    expect(d.deadline).not.toBeNull();
    const days = (Date.parse(d.deadline!) - Date.parse(oa.date)) / 86400e3;
    expect(days).toBeCloseTo(7, 0);

    const test = emails.find((e) => e.subject.includes("coding test"))!;
    expect(detectJob(test).deadline?.slice(5, 10)).toBe("12-14");
  });
});

describe("mergeDetection", () => {
  const apps: JobApplication[] = [];
  let n = 0;
  for (const e of [...emails].sort((a, b) => a.date.localeCompare(b.date))) {
    mergeDetection(apps, e, detectJob(e), { accountId: "demo", newId: () => `app-${n++}` });
  }
  const byKey = (c: string) => apps.find((a) => a.companyKey === companyKey(c))!;

  it("groups emails into one application per company", () => {
    const names = apps.map((a) => a.company);
    for (const c of ["Brightloop", "Fernway", "Ferrous Robotics", "Halcyon Games", "Kestrel AI", "Lumenary", "Mosaic Studio",
      "Northwind Labs", "Orbitpay", "Parcelwise", "Quanta Health", "Tidewater Systems", "Kitepost", "Riverbend Games"]) {
      expect(names).toContain(c);
    }
    expect(new Set(names).size).toBe(names.length); // one application per company
    expect(apps).toHaveLength(34);
    expect(byKey("Northwind Labs").events).toHaveLength(4);
  });

  it("derives the current stage", () => {
    expect(byKey("Northwind Labs").stage).toBe("offer");
    expect(byKey("Lumenary").stage).toBe("rejected");
    expect(byKey("Kestrel AI").stage).toBe("interview");
    expect(byKey("Brightloop").stage).toBe("assessment");
    expect(byKey("Orbitpay").stage).toBe("applied");
  });

  it("flags stale applications for follow-up", () => {
    expect(needsFollowUp(byKey("Halcyon Games"), NOW)).toBe(true);
    expect(needsFollowUp(byKey("Parcelwise"), NOW)).toBe(true);
    expect(needsFollowUp(byKey("Mosaic Studio"), NOW)).toBe(false);
    expect(needsFollowUp(byKey("Lumenary"), NOW)).toBe(false);
  });

  it("computes pipeline stats", () => {
    const s = pipelineStats(apps, NOW);
    expect(s.total).toBe(34);
    expect(s.offers).toBe(1);
  });

  it("does not duplicate events when the same email is merged twice", () => {
    const e = emails.find((x) => x.subject === "Thanks for applying to Kestrel AI")!;
    mergeDetection(apps, e, detectJob(e), { accountId: "demo", newId: () => "dup" });
    expect(apps).toHaveLength(34);
    expect(byKey("Kestrel AI").events).toHaveLength(3);
  });
});

describe("deriveStage", () => {
  const ev = (stage: JobEvent["stage"], date: string): JobEvent => ({
    messageId: date, threadId: "t", date, stage, subject: "", fromName: "", fromEmail: "", summary: "", deadline: null,
  });
  it("keeps the furthest stage reached", () => {
    expect(deriveStage([ev("interview", "2026-01-02"), ev("applied", "2026-01-03")])).toBe("interview");
  });
  it("a later rejection wins", () => {
    expect(deriveStage([ev("interview", "2026-01-02"), ev("rejected", "2026-01-05")])).toBe("rejected");
  });
});

describe("classifyIntent", () => {
  const get = (subject: string) => {
    const e = emails.find((x) => x.subject.startsWith(subject))!;
    return classifyIntent(e, detectJob(e)).intent;
  };
  it("labels inbox emails without an LLM", () => {
    expect(get("Your offer from Northwind")).toBe("job");
    expect(get("Your cart is waiting")).toBe("promotion");
    expect(get("Invitation: Capstone")).toBe("meeting");
    expect(get("Action required")).toBe("urgent");
    expect(get("Sunday lunch")).toBe("request");
    expect(get("Your order has shipped")).toBe("update");
    expect(get("TypeScript 6.1")).toBe("info");
  });
});
