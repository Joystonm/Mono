import { NextResponse } from "next/server";
import { authorize } from "@/lib/auth/user";
import { listCompanies } from "@/lib/mono/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await authorize();
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: 401 });

  const records = await listCompanies();
  return NextResponse.json({
    count: records.length,
    companies: records.map((record) => ({
      id: record.company.id,
      name: record.company.name,
      domain: record.company.domain,
      website: record.company.website,
      industry: record.company.industry,
      employeeCount: record.company.employeeCount,
      headquarters: record.company.headquarters,
      description: record.company.description,
      jobTitle: record.company.jobProfile?.title,
      contactCount: record.contacts.length,
      pocCount: record.contacts.filter((contact) => contact.pocRelevant).length,
      verifiedCount: record.contacts.filter((contact) => contact.verification === "verified").length,
      updatedAt: record.company.updatedAt,
    })),
  });
}
