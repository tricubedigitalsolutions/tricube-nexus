import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Plus, Pencil, Trash2, ClipboardList, ExternalLink } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { PageHeader, GlassCard, PrimaryButton } from "@/components/ui-kit";
import { DataTable } from "@/components/DataTable";
import { Modal, FormField, inputCls } from "@/components/Modal";
import { fmtDate } from "@/lib/format";

export const Route = createFileRoute("/_app/event-forms")({
  head: () => ({ meta: [{ title: "Event Forms — TRI CUBE" }] }),
  component: EventFormsPage,
});

function EventFormsPage() {
  const { user, isAdmin } = useAuth();
  const [rows, setRows] = useState<any[]>([]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const today = () => new Date().toISOString().slice(0, 10);
  const empty = { event_name: "", event_date: today(), google_form_link: "", number_of_registrations: 0, notes: "" };
  const [form, setForm] = useState<any>(empty);

  const load = async () => {
    const { data } = await supabase.from("event_form").select("*").order("event_date", { ascending: false });
    setRows(data ?? []);
  };
  useEffect(() => { load(); }, []);

  const startAdd = () => { setEditing(null); setForm(empty); setOpen(true); };
  const startEdit = (r: any) => {
    setEditing(r);
    setForm({
      event_name: r.event_name,
      event_date: r.event_date,
      google_form_link: r.google_form_link,
      number_of_registrations: r.number_of_registrations,
      notes: r.notes ?? "",
    });
    setOpen(true);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      event_name: form.event_name,
      event_date: form.event_date,
      google_form_link: form.google_form_link,
      number_of_registrations: Number(form.number_of_registrations) || 0,
      notes: form.notes || null,
      created_by: user?.id ?? null,
    };
    if (editing) await supabase.from("event_form").update(payload).eq("id", editing.id);
    else await supabase.from("event_form").insert(payload);
    setOpen(false); load();
  };

  const remove = async (id: string) => {
    if (!confirm("Delete this event form?")) return;
    await supabase.from("event_form").delete().eq("id", id); load();
  };

  return (
    <div>
      <PageHeader
        title="Event Forms"
        subtitle={`${rows.length} form${rows.length === 1 ? "" : "s"}`}
        action={<PrimaryButton onClick={startAdd}><Plus className="h-4 w-4" /> Add form</PrimaryButton>}
      />
      <GlassCard className="p-2 sm:p-4">
        <DataTable
          rows={rows} rowKey={(r) => r.id} empty="No event forms yet."
          columns={[
            { header: "Event", cell: (r) => <div className="flex items-center gap-2"><ClipboardList className="h-3.5 w-3.5 text-gold" /><span className="font-medium">{r.event_name}</span></div> },
            { header: "Date", cell: (r) => fmtDate(r.event_date) },
            { header: "Google Form", cell: (r) => (
              <a href={r.google_form_link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-gold hover:underline text-sm">
                Open <ExternalLink className="h-3 w-3" />
              </a>
            )},
            { header: "Registrations", align: "right", cell: (r) => <span className="font-display font-semibold">{r.number_of_registrations}</span> },
            { header: "", align: "right", cell: (r) => (
              <div className="inline-flex gap-1">
                <button onClick={() => startEdit(r)} className="p-1.5 rounded-lg hover:bg-secondary"><Pencil className="h-3.5 w-3.5" /></button>
                {isAdmin && <button onClick={() => remove(r.id)} className="p-1.5 rounded-lg hover:bg-destructive/10 text-destructive"><Trash2 className="h-3.5 w-3.5" /></button>}
              </div>
            )},
          ]}
        />
      </GlassCard>

      <Modal open={open} onClose={() => setOpen(false)} title={editing ? "Edit event form" : "Add event form"}>
        <form onSubmit={submit} className="space-y-4">
          <FormField label="Event name"><input className={inputCls} value={form.event_name} onChange={(e) => setForm({ ...form, event_name: e.target.value })} required /></FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Event date"><input type="date" className={inputCls} value={form.event_date} onChange={(e) => setForm({ ...form, event_date: e.target.value })} required /></FormField>
            <FormField label="Number of registrations"><input type="number" min="0" className={inputCls} value={form.number_of_registrations} onChange={(e) => setForm({ ...form, number_of_registrations: e.target.value })} /></FormField>
          </div>
          <FormField label="Google Form link"><input type="url" placeholder="https://forms.gle/..." className={inputCls} value={form.google_form_link} onChange={(e) => setForm({ ...form, google_form_link: e.target.value })} required /></FormField>
          <FormField label="Notes"><textarea rows={3} className={`${inputCls} h-auto py-2`} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></FormField>
          <div className="flex justify-end pt-2"><PrimaryButton type="submit">{editing ? "Save" : "Add"}</PrimaryButton></div>
        </form>
      </Modal>
    </div>
  );
}
