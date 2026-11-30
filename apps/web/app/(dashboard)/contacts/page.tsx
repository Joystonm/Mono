import { ContactsTable } from "@/components/ContactsTable";
import { ImportButton } from "@/components/ImportButton";
import { listCompanies } from "@/lib/mono/repository";
import { isSupabaseConfigured } from "@/lib/supabase/mode";

export const dynamic = "force-dynamic";

export default async function ContactsPage() {
  const records = await listCompanies();

  const contacts = records.flatMap((record) =>
    record.contacts.map((contact) => ({
      ...contact,
      companyName: record.company.name,
      sample: record.sample,
    })),
  );

  const companyOptions = records.map((record) => ({
    id: record.company.id,
    name: record.company.name,
  }));

  const pocs = contacts.filter((contact) => contact.pocRelevant).length;
  const verified = contacts.filter((contact) => contact.verification === "verified").length;

  return (
    <div className="stack">
      <div className="page-head">
        <div className="eyebrow">Directory</div>
        <h1 className="page-title">All contacts</h1>
        <p className="page-sub">
          Every contact Mono has discovered across {records.length} saved compan
          {records.length === 1 ? "y" : "ies"} · {contacts.length} people and team inboxes ·{" "}
          {verified} verified on public pages · {pocs} points of contact.
        </p>
      </div>

      {contacts.length === 0 ? (
        <div className="card">
          <div className="empty">
            <div className="empty-title">No contacts yet</div>
            <div className="hint">
              Run a research scan and Mono&apos;s agents will build a contact directory here.
            </div>
          </div>
          {isSupabaseConfigured() ? (
            <div style={{ padding: "0 20px 20px" }}>
              <ImportButton />
            </div>
          ) : null}
        </div>
      ) : (
        <ContactsTable
          contacts={contacts}
          showCompany
          companyOptions={companyOptions}
          csvHref="/api/contacts?format=csv"
        />
      )}
    </div>
  );
}
