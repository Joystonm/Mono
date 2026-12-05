import { ContactsTable } from "@/components/ContactsTable";
import { ImportButton } from "@/components/ImportButton";
import { listContacts } from "@/lib/mono/repository";
import { storeMode } from "@/lib/mono/mode";

export const dynamic = "force-dynamic";

export default async function ContactsPage() {
  const contacts = await listContacts();

  const companies = new Map<string, string>();
  for (const contact of contacts) {
    if (!companies.has(contact.companyId)) companies.set(contact.companyId, contact.companyName);
  }

  const companyOptions = [...companies].map(([id, name]) => ({ id, name }));

  const pocs = contacts.filter((contact) => contact.pocRelevant).length;
  const verified = contacts.filter((contact) => contact.verification === "verified").length;

  return (
    <div className="stack">
      <div className="page-head">
        <div className="eyebrow">Directory</div>
        <h1 className="page-title">Your contacts</h1>
        <p className="page-sub">
          Every contact your research has found across {companies.size} compan
          {companies.size === 1 ? "y" : "ies"} · {contacts.length} people and team inboxes ·{" "}
          {verified} verified on public pages · {pocs} points of contact.
        </p>
      </div>

      {contacts.length === 0 ? (
        <div className="card">
          <div className="empty">
            <div className="empty-title">No contacts yet</div>
            <div className="hint">
              Run a research scan and Mono&apos;s agents will build a contact directory here. The
              companies other accounts have researched are on file in the shared directory.
            </div>
          </div>
          {storeMode() === "supabase" ? (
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
