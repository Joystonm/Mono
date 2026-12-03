import Link from "next/link";
import { notFound } from "next/navigation";
import { ContactsTable } from "@/components/ContactsTable";
import { readCompany } from "@/lib/mono/repository";

export const dynamic = "force-dynamic";

export default async function CompanyContactsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const record = await readCompany(id);
  if (!record) notFound();

  const { company, contacts } = record;
  const pocs = contacts.filter((contact) => contact.pocRelevant).length;
  const verified = contacts.filter((contact) => contact.verification === "verified").length;

  return (
    <div className="stack">
      <div className="row wrap" style={{ gap: 8 }}>
        <Link className="btn btn-ghost btn-sm" href={`/companies/${company.id}`}>
          ← {company.name}
        </Link>
      </div>

      <div className="page-head">
        <div className="eyebrow">Contact directory</div>
        <h1 className="page-title">{company.name}</h1>
        <p className="page-sub">
          {contacts.length} contacts discovered · {verified} verified on public pages · {pocs}{" "}
          points of contact for the analysed role. Every address links back to the page it was found
          on.
        </p>
      </div>

      <ContactsTable contacts={contacts} csvHref={`/api/companies/${company.id}/export`} />
    </div>
  );
}
