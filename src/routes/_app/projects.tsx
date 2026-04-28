import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Plus, Pencil, Trash2, FolderKanban, Phone, User as UserIcon, Clock, Zap, CheckCircle2 } from "lucide-react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { PageHeader, GlassCard, PrimaryButton, EmptyState, StatCard } from "@/components/ui-kit";
import { DataTable } from "@/components/DataTable";
import { Modal, FormField, inputCls } from "@/components/Modal";
import { fmtCurrency, fmtDate } from "@/lib/format";

export const Route = createFileRoute("/_app/projects")({
  head: () => ({ meta: [{ title: "Projects — TRI CUBE" }] }),
  component: ProjectsPage,
});

const STATUSES = ["planned", "in_progress", "completed", "cancelled"] as const;

const emptyForm = {
  name: "",
  customer_name: "",
  customer_phone: "",
  description: "",
  staff_id: "",
  total_cost: "",
  staff_salary: "",
  status: "planned",
  start_date: "",
  end_date: "",
  notes: "",
  progress: "0",
};

const statusBadge = (s: string) => {
  const map: Record<string, string> = {
    planned: "bg-accent/15 text-foreground",
    in_progress: "bg-teal/20 text-teal",
    completed: "bg-emerald-500/15 text-emerald-600",
    cancelled: "bg-destructive/15 text-destructive",
  };
  return (
    <span className={`text-[10px] uppercase tracking-wider font-semibold px-2 py-1 rounded-md ${map[s] ?? "bg-secondary"}`}>
      {s.replace("_", " ")}
    </span>
  );
};

const StatusSelect = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="text-xs px-2 py-1 rounded-md border border-input bg-background hover:bg-secondary cursor-pointer"
    >
      {STATUSES.map((s) => (
        <option key={s} value={s}>{s.replace("_", " ")}</option>
      ))}
    </select>
  );
};

const ProgressBar = ({ value }: { value: number }) => {
  const v = Math.max(0, Math.min(100, value || 0));
  const tone = v >= 100 ? "bg-emerald-500" : v >= 50 ? "bg-teal" : "bg-gold";
  return (
    <div className="w-28">
      <div className="h-1.5 rounded-full bg-secondary overflow-hidden">
        <div className={`h-full ${tone} transition-all`} style={{ width: `${v}%` }} />
      </div>
      <div className="text-[10px] text-muted-foreground mt-1 tabular-nums">{v}%</div>
    </div>
  );
};

const ProgressEditor = ({ value, onCommit }: { value: number; onCommit: (v: number) => void }) => {
  const [v, setV] = useState<number>(value ?? 0);
  useEffect(() => { setV(value ?? 0); }, [value]);
  const commit = () => { if (v !== value) onCommit(v); };
  return (
    <div className="w-32">
      <input
        type="range" min={0} max={100} step={5}
        value={v}
        onChange={(e) => setV(Number(e.target.value))}
        onMouseUp={commit}
        onTouchEnd={commit}
        onKeyUp={commit}
        className="w-full accent-teal cursor-pointer"
      />
      <div className="text-[10px] text-muted-foreground tabular-nums">{v}%</div>
    </div>
  );
};

function ProjectsPage() {
  const { isAdmin, user } = useAuth();
  const [rows, setRows] = useState<any[]>([]);
  const [staff, setStaff] = useState<any[]>([]);
  const [updaters, setUpdaters] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [form, setForm] = useState<any>(emptyForm);

  // Quick Assign wizard
  const [quickOpen, setQuickOpen] = useState(false);
  const [quick, setQuick] = useState({ staff_id: "", name: "", customer_name: "", status: "planned" });
  const [quickErr, setQuickErr] = useState<string | null>(null);
  const [quickSaving, setQuickSaving] = useState(false);
  const [quickDone, setQuickDone] = useState(false);

  const quickSchema = z.object({
    staff_id: z.string().uuid({ message: "Pick a staff member" }),
    name: z.string().trim().min(1, "Project name required").max(120),
    customer_name: z.string().trim().min(1, "Customer name required").max(120),
    status: z.enum(STATUSES),
  });

  const openQuick = () => {
    setQuick({ staff_id: "", name: "", customer_name: "", status: "planned" });
    setQuickErr(null); setQuickDone(false); setQuickOpen(true);
  };

  const submitQuick = async (e: React.FormEvent) => {
    e.preventDefault();
    setQuickErr(null);
    const parsed = quickSchema.safeParse(quick);
    if (!parsed.success) { setQuickErr(parsed.error.issues[0].message); return; }
    setQuickSaving(true);
    const { error } = await supabase.from("project").insert({
      name: parsed.data.name,
      customer_name: parsed.data.customer_name,
      staff_id: parsed.data.staff_id,
      status: parsed.data.status,
      total_cost: 0,
      staff_salary: 0,
      progress: 0,
    });
    setQuickSaving(false);
    if (error) { setQuickErr(error.message); return; }
    setQuickDone(true);
    await load();
    setTimeout(() => setQuickOpen(false), 900);
  };


  const load = async () => {
    setLoading(true);
    const [{ data: projects }, { data: staffRows }] = await Promise.all([
      supabase.from("project").select("*").order("created_at", { ascending: false }),
      supabase.from("staff").select("id, name, role").order("name"),
    ]);
    setRows(projects ?? []);
    setStaff(staffRows ?? []);

    const updaterIds = Array.from(
      new Set((projects ?? []).map((p: any) => p.status_updated_by).filter(Boolean))
    ) as string[];
    if (updaterIds.length) {
      const { data: profs } = await supabase
        .from("profiles")
        .select("id, full_name")
        .in("id", updaterIds);
      const map: Record<string, string> = {};
      (profs ?? []).forEach((p: any) => { map[p.id] = p.full_name; });
      setUpdaters(map);
    } else {
      setUpdaters({});
    }
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const startAdd = () => { setEditing(null); setForm(emptyForm); setOpen(true); };
  const startEdit = (r: any) => {
    setEditing(r);
    setForm({
      name: r.name ?? "",
      customer_name: r.customer_name ?? "",
      customer_phone: r.customer_phone ?? "",
      description: r.description ?? "",
      staff_id: r.staff_id ?? "",
      total_cost: String(r.total_cost ?? ""),
      staff_salary: String(r.staff_salary ?? ""),
      status: r.status ?? "planned",
      start_date: r.start_date ?? "",
      end_date: r.end_date ?? "",
      notes: r.notes ?? "",
      progress: String(r.progress ?? 0),
    });
    setOpen(true);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      name: form.name,
      customer_name: form.customer_name,
      customer_phone: form.customer_phone || null,
      description: form.description || null,
      staff_id: form.staff_id || null,
      total_cost: Number(form.total_cost || 0),
      staff_salary: Number(form.staff_salary || 0),
      status: form.status,
      start_date: form.start_date || null,
      end_date: form.end_date || null,
      notes: form.notes || null,
      progress: Math.max(0, Math.min(100, Number(form.progress || 0))),
    };
    if (editing) await supabase.from("project").update(payload).eq("id", editing.id);
    else await supabase.from("project").insert(payload);
    setOpen(false); load();
  };

  const remove = async (id: string) => {
    if (!confirm("Delete this project?")) return;
    await supabase.from("project").delete().eq("id", id); load();
  };

  const updateStatus = async (id: string, status: string) => {
    const { error } = await supabase.from("project").update({ status }).eq("id", id);
    if (error) { alert(error.message); return; }
    load();
  };

  const updateProgress = async (id: string, progress: number) => {
    const { error } = await supabase.from("project").update({ progress }).eq("id", id);
    if (error) { alert(error.message); return; }
    load();
  };

  const totalRevenue = useMemo(() => rows.reduce((s, r) => s + Number(r.total_cost || 0), 0), [rows]);
  const totalSalary = useMemo(() => rows.reduce((s, r) => s + Number(r.staff_salary || 0), 0), [rows]);
  const profit = totalRevenue - totalSalary;
  const active = rows.filter((r) => r.status === "in_progress").length;

  const staffName = (id: string | null) => staff.find((s) => s.id === id)?.name ?? "—";
  const updaterName = (id: string | null) =>
    !id ? "—" : id === user?.id ? "You" : updaters[id] ?? "—";

  // ---------- Staff view (simple) ----------
  if (!isAdmin) {
    return (
      <div>
        <PageHeader title="My Projects" subtitle={`${rows.length} assigned`} />
        {loading ? (
          <GlassCard className="p-12 text-center text-sm text-muted-foreground">Loading…</GlassCard>
        ) : rows.length === 0 ? (
          <GlassCard className="p-12">
            <EmptyState title="No projects assigned" hint="Admin will assign projects to you." />
          </GlassCard>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {rows.map((r) => (
              <GlassCard key={r.id} className="p-5 space-y-3">
                <div className="flex items-start gap-3">
                  <span className="inline-flex items-center justify-center h-10 w-10 rounded-lg bg-gold/15 text-gold shrink-0">
                    <FolderKanban className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold truncate">{r.name}</div>
                    <div className="text-xs text-muted-foreground flex items-center gap-1.5 mt-1">
                      <UserIcon className="h-3 w-3" /> {r.customer_name}
                      {r.customer_phone && <><span>·</span><Phone className="h-3 w-3" />{r.customer_phone}</>}
                    </div>
                  </div>
                </div>

                {r.description && (
                  <div className="text-sm text-muted-foreground">{r.description}</div>
                )}

                <div className="flex items-center justify-between pt-2 border-t border-border">
                  <span className="text-xs text-muted-foreground">Status</span>
                  <StatusSelect value={r.status} onChange={(v) => updateStatus(r.id, v)} />
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs text-muted-foreground mb-1">
                    <span>Progress</span>
                    <span className="tabular-nums">{r.progress ?? 0}%</span>
                  </div>
                  <ProgressEditor value={r.progress ?? 0} onCommit={(v) => updateProgress(r.id, v)} />
                </div>
              </GlassCard>
            ))}
          </div>
        )}
      </div>
    );
  }

  // ---------- Admin view ----------
  return (
    <div>
      <PageHeader
        title="Projects"
        subtitle={`${rows.length} project${rows.length === 1 ? "" : "s"} on the books`}
        action={
          <div className="flex gap-2">
            <button
              onClick={openQuick}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-medium bg-teal/15 text-teal hover:bg-teal/25 transition"
            >
              <Zap className="h-4 w-4" /> Quick assign
            </button>
            <PrimaryButton onClick={startAdd}><Plus className="h-4 w-4" /> Add project</PrimaryButton>
          </div>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-5">
        <StatCard label="Total Revenue" value={fmtCurrency(totalRevenue)} hint={`${rows.length} projects`} tone="gold" />
        <StatCard label="Staff Payouts" value={fmtCurrency(totalSalary)} tone="navy" />
        <StatCard label="Net Profit" value={fmtCurrency(profit)} tone={profit >= 0 ? "teal" : "destructive"} />
        <StatCard label="In Progress" value={String(active)} tone="default" />
      </div>

      <GlassCard className="p-2 sm:p-4">
        {loading ? (
          <div className="py-12 text-center text-sm text-muted-foreground">Loading…</div>
        ) : (
          <DataTable
            rows={rows}
            rowKey={(r) => r.id}
            empty="No projects yet."
            columns={[
              {
                header: "Project",
                cell: (r) => (
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className="mt-0.5 inline-flex items-center justify-center h-8 w-8 rounded-lg bg-gold/15 text-gold shrink-0"><FolderKanban className="h-4 w-4" /></span>
                    <div className="min-w-0">
                      <div className="font-medium truncate">{r.name}</div>
                      {r.description && <div className="text-xs text-muted-foreground truncate max-w-xs">{r.description}</div>}
                    </div>
                  </div>
                ),
              },
              {
                header: "Customer",
                cell: (r) => (
                  <div>
                    <div className="font-medium text-sm flex items-center gap-1.5"><UserIcon className="h-3 w-3 text-muted-foreground" />{r.customer_name}</div>
                    {r.customer_phone && <div className="text-xs text-muted-foreground flex items-center gap-1.5 mt-0.5"><Phone className="h-3 w-3" />{r.customer_phone}</div>}
                  </div>
                ),
              },
              { header: "Assigned to", cell: (r) => <span className="text-sm">{staffName(r.staff_id)}</span> },
              {
                header: "Status",
                cell: (r) => (
                  <div className="flex flex-col gap-1">
                    {statusBadge(r.status)}
                    <StatusSelect value={r.status} onChange={(v) => updateStatus(r.id, v)} />
                  </div>
                ),
              },
              {
                header: "Progress",
                cell: (r) => <ProgressBar value={r.progress ?? 0} />,
              },
              {
                header: "Last update",
                cell: (r) => (
                  <div className="text-xs text-muted-foreground">
                    {r.status_updated_at ? (
                      <>
                        <div className="flex items-center gap-1"><Clock className="h-3 w-3" />{fmtDate(r.status_updated_at)}</div>
                        <div>by {updaterName(r.status_updated_by)}</div>
                      </>
                    ) : "—"}
                  </div>
                ),
              },
              {
                header: "Dates",
                cell: (r) => (
                  <div className="text-xs text-muted-foreground">
                    {r.start_date ? fmtDate(r.start_date) : "—"} → {r.end_date ? fmtDate(r.end_date) : "—"}
                  </div>
                ),
              },
              { header: "Total cost", align: "right", cell: (r) => <span className="font-display font-semibold tabular-nums">{fmtCurrency(r.total_cost)}</span> },
              { header: "Staff salary", align: "right", cell: (r) => <span className="tabular-nums text-muted-foreground">{fmtCurrency(r.staff_salary)}</span> },
              {
                header: "",
                align: "right",
                cell: (r) => (
                  <div className="inline-flex gap-1">
                    <button onClick={() => startEdit(r)} className="p-1.5 rounded-lg hover:bg-secondary"><Pencil className="h-3.5 w-3.5" /></button>
                    <button onClick={() => remove(r.id)} className="p-1.5 rounded-lg hover:bg-destructive/10 text-destructive"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                ),
              },
            ]}
          />
        )}
      </GlassCard>

      <Modal open={open} onClose={() => setOpen(false)} title={editing ? "Edit project" : "Add project"}>
        <form onSubmit={submit} className="space-y-4">
          <FormField label="Project name">
            <input className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          </FormField>

          <div className="grid grid-cols-2 gap-3">
            <FormField label="Customer name">
              <input className={inputCls} value={form.customer_name} onChange={(e) => setForm({ ...form, customer_name: e.target.value })} required />
            </FormField>
            <FormField label="Phone number">
              <input className={inputCls} value={form.customer_phone} onChange={(e) => setForm({ ...form, customer_phone: e.target.value })} placeholder="+91 ..." />
            </FormField>
          </div>

          <FormField label="Description / scope">
            <textarea className={inputCls} rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </FormField>

          <div className="grid grid-cols-2 gap-3">
            <FormField label="Assigned staff">
              <select className={inputCls} value={form.staff_id} onChange={(e) => setForm({ ...form, staff_id: e.target.value })}>
                <option value="">— Unassigned —</option>
                {staff.map((s) => <option key={s.id} value={s.id}>{s.name}{s.role ? ` (${s.role})` : ""}</option>)}
              </select>
            </FormField>
            <FormField label="Status">
              <select className={inputCls} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                {STATUSES.map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}
              </select>
            </FormField>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <FormField label="Total cost (charged to customer)">
              <input type="number" step="0.01" className={inputCls} value={form.total_cost} onChange={(e) => setForm({ ...form, total_cost: e.target.value })} required />
            </FormField>
            <FormField label="Salary to staff for this project">
              <input type="number" step="0.01" className={inputCls} value={form.staff_salary} onChange={(e) => setForm({ ...form, staff_salary: e.target.value })} />
            </FormField>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <FormField label="Start date">
              <input type="date" className={inputCls} value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} />
            </FormField>
            <FormField label="End date">
              <input type="date" className={inputCls} value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} />
            </FormField>
          </div>

          <FormField label={`Progress: ${form.progress || 0}%`}>
            <input
              type="range" min={0} max={100} step={5}
              value={form.progress}
              onChange={(e) => setForm({ ...form, progress: e.target.value })}
              className="w-full accent-teal cursor-pointer"
            />
          </FormField>

          <FormField label="Notes">
            <textarea className={inputCls} rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </FormField>

          <div className="flex justify-end pt-2">
            <PrimaryButton type="submit">{editing ? "Save" : "Add project"}</PrimaryButton>
          </div>
        </form>
      </Modal>

      <Modal open={quickOpen} onClose={() => !quickSaving && setQuickOpen(false)} title="Quick assign project">
        {quickDone ? (
          <div className="py-8 text-center space-y-2">
            <CheckCircle2 className="h-12 w-12 text-emerald-500 mx-auto" />
            <div className="font-medium">Project assigned!</div>
            <div className="text-sm text-muted-foreground">The staff member will see it in their login.</div>
          </div>
        ) : (
          <form onSubmit={submitQuick} className="space-y-4">
            <p className="text-xs text-muted-foreground">
              Quickly create &amp; assign in one step. You can fill costs and dates later.
            </p>

            <FormField label="Assign to staff">
              <select
                className={inputCls}
                value={quick.staff_id}
                onChange={(e) => setQuick({ ...quick, staff_id: e.target.value })}
                required
              >
                <option value="">— Select staff —</option>
                {staff.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}{s.role ? ` (${s.role})` : ""}</option>
                ))}
              </select>
            </FormField>

            <FormField label="Project name">
              <input
                className={inputCls}
                value={quick.name}
                maxLength={120}
                onChange={(e) => setQuick({ ...quick, name: e.target.value })}
                placeholder="e.g. Website redesign"
                required
              />
            </FormField>

            <FormField label="Customer name">
              <input
                className={inputCls}
                value={quick.customer_name}
                maxLength={120}
                onChange={(e) => setQuick({ ...quick, customer_name: e.target.value })}
                placeholder="e.g. Acme Corp"
                required
              />
            </FormField>

            <FormField label="Initial status">
              <div className="grid grid-cols-2 gap-2">
                {STATUSES.map((s) => (
                  <button
                    type="button"
                    key={s}
                    onClick={() => setQuick({ ...quick, status: s })}
                    className={`px-3 py-2 rounded-xl text-xs font-semibold uppercase tracking-wider border transition ${
                      quick.status === s
                        ? "bg-gradient-gold text-white border-transparent shadow-gold"
                        : "border-input bg-background hover:bg-secondary"
                    }`}
                  >
                    {s.replace("_", " ")}
                  </button>
                ))}
              </div>
            </FormField>

            {quickErr && (
              <div className="text-xs text-destructive bg-destructive/10 px-3 py-2 rounded-lg">{quickErr}</div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setQuickOpen(false)}
                disabled={quickSaving}
                className="px-4 py-2 rounded-xl text-sm font-medium hover:bg-secondary"
              >
                Cancel
              </button>
              <PrimaryButton type="submit" disabled={quickSaving}>
                {quickSaving ? "Assigning…" : "Assign project"}
              </PrimaryButton>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
