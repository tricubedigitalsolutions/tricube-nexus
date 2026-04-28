import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Plus, Pencil, Trash2, Upload, User as UserIcon, KeyRound } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { PageHeader, GlassCard, PrimaryButton, EmptyState } from "@/components/ui-kit";
import { DataTable } from "@/components/DataTable";
import { Modal, FormField, inputCls } from "@/components/Modal";
import { fmtCurrency } from "@/lib/format";

export const Route = createFileRoute("/_app/staff")({
  head: () => ({ meta: [{ title: "Staff — TRI CUBE" }] }),
  component: StaffPage,
});

const emptyForm = { name: "", role: "", salary_type: "fixed", salary_amount: "", email: "", phone: "", photo_url: "", password: "", linked_user_id: "" };

function StaffPage() {
  const { isAdmin } = useAuth();
  const [rows, setRows] = useState<any[]>([]);
  const [profiles, setProfiles] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [form, setForm] = useState<any>(emptyForm);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // "Create login" mini modal for legacy staff with no user_id
  const [loginFor, setLoginFor] = useState<any | null>(null);
  const [loginPw, setLoginPw] = useState("");
  const [loginSaving, setLoginSaving] = useState(false);

  // Remove staff confirm modal
  const [removing, setRemoving] = useState<any | null>(null);
  const [alsoDeleteLogin, setAlsoDeleteLogin] = useState(false);
  const [removeSaving, setRemoveSaving] = useState(false);
  const [removeErr, setRemoveErr] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    const [{ data: staffRows }, { data: profileRows }] = await Promise.all([
      supabase.from("staff").select("*").order("created_at", { ascending: false }),
      supabase.from("profiles").select("id, full_name, email").order("created_at", { ascending: false }),
    ]);
    setRows(staffRows ?? []);
    setProfiles(profileRows ?? []);
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  if (!isAdmin) return (<div><PageHeader title="Restricted" /><GlassCard className="p-12"><EmptyState title="Admin access required" /></GlassCard></div>);

  const startAdd = () => { setEditing(null); setForm(emptyForm); setError(null); setOpen(true); };
  const startEdit = (r: any) => {
    setEditing(r);
    setForm({ name: r.name, role: r.role, salary_type: r.salary_type, salary_amount: String(r.salary_amount), email: r.email ?? "", phone: r.phone ?? "", photo_url: r.photo_url ?? "", password: "", linked_user_id: r.user_id ?? "" });
    setError(null);
    setOpen(true);
  };

  const availableProfiles = profiles.filter((p) =>
    !rows.some((r) => r.id !== editing?.id && r.user_id && r.user_id === p.id)
  );
  const selectedLinkedProfile = profiles.find((p) => p.id === form.linked_user_id);

  const handlePhotoUpload = async (file: File) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { alert("Photo must be under 5 MB."); return; }
    setUploading(true);
    const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
    const path = `${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage.from("staff-photos").upload(path, file, { cacheControl: "3600", upsert: false, contentType: file.type });
    if (error) { alert(`Upload failed: ${error.message}`); setUploading(false); return; }
    const { data } = supabase.storage.from("staff-photos").getPublicUrl(path);
    setForm((f: any) => ({ ...f, photo_url: data.publicUrl }));
    setUploading(false);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      let user_id: string | null = editing?.user_id ?? null;
      const trimmedEmail = String(form.email ?? "").trim().toLowerCase();

      if (form.linked_user_id) {
        user_id = form.linked_user_id;
      } else if (!editing) {
        // ADD mode: create the login account first via edge function
        if (!form.email.trim() || !form.password) {
          setError("Email and password are required to create the staff login.");
          setSaving(false);
          return;
        }
        const { data, error: fnErr } = await supabase.functions.invoke("create-staff-user", {
          body: { email: form.email.trim(), password: form.password, full_name: form.name },
        });
        if (fnErr || !data?.user_id) {
          setError(data?.error || fnErr?.message || "Could not create login account.");
          setSaving(false);
          return;
        }
        user_id = data.user_id;
      }

      const payload = {
        name: form.name,
        role: form.role,
        salary_type: form.salary_type,
        salary_amount: Number(form.salary_amount),
        email: selectedLinkedProfile?.email ?? (trimmedEmail ? trimmedEmail : null),
        phone: form.phone || null,
        photo_url: form.photo_url || null,
        user_id,
      };

      if (editing) {
        const { error: e2 } = await supabase.from("staff").update(payload).eq("id", editing.id);
        if (e2) throw e2;
      } else {
        const { error: e2 } = await supabase.from("staff").insert(payload);
        if (e2) throw e2;
      }
      setOpen(false);
      load();
    } catch (err: any) {
      setError(err.message ?? "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const startRemove = (r: any) => {
    setRemoving(r);
    setAlsoDeleteLogin(false);
    setRemoveErr(null);
  };

  const confirmRemove = async () => {
    if (!removing) return;
    setRemoveSaving(true);
    setRemoveErr(null);
    const { data, error } = await supabase.functions.invoke("delete-staff-user", {
      body: { staff_id: removing.id, delete_login: alsoDeleteLogin },
    });
    setRemoveSaving(false);
    if (error || data?.error) {
      setRemoveErr(data?.error || error?.message || "Failed to remove staff.");
      return;
    }
    setRemoving(null);
    load();
  };

  // Create a login for an existing staff that has no user_id yet
  const submitCreateLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginFor) return;
    if (!loginFor.email) { alert("This staff has no email — edit it first to add one."); return; }
    setLoginSaving(true);
    const { data, error: fnErr } = await supabase.functions.invoke("create-staff-user", {
      body: { email: loginFor.email, password: loginPw, full_name: loginFor.name },
    });
    if (fnErr || !data?.user_id) {
      alert(data?.error || fnErr?.message || "Could not create login.");
      setLoginSaving(false);
      return;
    }
    await supabase.from("staff").update({ user_id: data.user_id }).eq("id", loginFor.id);
    setLoginFor(null);
    setLoginPw("");
    setLoginSaving(false);
    load();
  };

  return (
    <div>
      <PageHeader title="Staff" subtitle={`${rows.length} team members`} action={<PrimaryButton onClick={startAdd}><Plus className="h-4 w-4" /> Add staff</PrimaryButton>} />
      <GlassCard className="p-2 sm:p-4">
        {loading ? <div className="py-12 text-center text-sm text-muted-foreground">Loading…</div> : (
          <DataTable
            rows={rows} rowKey={(r) => r.id} empty="No staff yet."
            columns={[
              { header: "Name", cell: (r) => (
                <div className="flex items-center gap-3 min-w-0">
                  {r.photo_url ? (
                    <img src={r.photo_url} alt={r.name} className="h-9 w-9 rounded-full object-cover ring-1 ring-border shrink-0" />
                  ) : (
                    <div className="h-9 w-9 rounded-full bg-gradient-navy text-white flex items-center justify-center text-xs font-semibold uppercase shrink-0">
                      {r.name?.[0] ?? "?"}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="font-medium truncate flex items-center gap-1.5">
                      {r.name}
                      {r.user_id && <span className="text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-600 font-semibold">Login linked</span>}
                    </div>
                    {r.email && <div className="text-xs text-muted-foreground truncate">{r.email}</div>}
                  </div>
                </div>
              ) },
              { header: "Role", cell: (r) => r.role },
              {
                header: "Linked login",
                cell: (r) => {
                  const linked = profiles.find((p) => p.id === r.user_id);
                  return (
                    <div className="text-sm">
                      {linked?.email ? (
                        <>
                          <div className="font-medium truncate max-w-[220px]">{linked.email}</div>
                          <div className="text-xs text-muted-foreground">Projects show in this login</div>
                        </>
                      ) : (
                        <span className="text-muted-foreground">Not linked</span>
                      )}
                    </div>
                  );
                },
              },
              { header: "Salary type", cell: (r) => <span className="text-xs px-2 py-1 rounded-md bg-secondary capitalize">{r.salary_type.replace("_", " ")}</span> },
              { header: "Amount", align: "right", cell: (r) => <span className="font-display font-semibold">{fmtCurrency(r.salary_amount)}</span> },
              { header: "", align: "right", cell: (r) => (
                <div className="inline-flex gap-1">
                  {!r.user_id && r.email && (
                    <button onClick={() => { setLoginFor(r); setLoginPw(""); }} className="p-1.5 rounded-lg hover:bg-secondary text-muted-foreground" title="Create login account">
                      <KeyRound className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <button onClick={() => startEdit(r)} className="p-1.5 rounded-lg hover:bg-secondary"><Pencil className="h-3.5 w-3.5" /></button>
                  <button onClick={() => startRemove(r)} className="p-1.5 rounded-lg hover:bg-destructive/10 text-destructive" title="Remove staff"><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
              )},
            ]}
          />
        )}
      </GlassCard>

      <Modal open={open} onClose={() => setOpen(false)} title={editing ? "Edit staff" : "Add staff"}>
        <form onSubmit={submit} className="space-y-4">
          <FormField label="Photo">
            <div className="flex items-center gap-4">
              {form.photo_url ? (
                <img src={form.photo_url} alt="Preview" className="h-16 w-16 rounded-full object-cover ring-1 ring-border" />
              ) : (
                <div className="h-16 w-16 rounded-full bg-secondary flex items-center justify-center text-muted-foreground">
                  <UserIcon className="h-6 w-6" />
                </div>
              )}
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) handlePhotoUpload(f); }} />
              <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading} className="inline-flex items-center gap-2 h-9 px-3 rounded-xl glass border border-border text-sm font-medium hover:bg-white/80 transition disabled:opacity-50">
                <Upload className="h-3.5 w-3.5" />
                {uploading ? "Uploading…" : form.photo_url ? "Change photo" : "Upload photo"}
              </button>
              {form.photo_url && !uploading && (
                <button type="button" onClick={() => setForm({ ...form, photo_url: "" })} className="text-xs text-destructive hover:underline">Remove</button>
              )}
            </div>
          </FormField>
          <FormField label="Full name"><input className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></FormField>
          <FormField label="Role / position"><input className={inputCls} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} required /></FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Salary type">
              <select className={inputCls} value={form.salary_type} onChange={(e) => setForm({ ...form, salary_type: e.target.value })}>
                <option value="fixed">Fixed</option>
                <option value="per_project">Per project</option>
              </select>
            </FormField>
            <FormField label="Amount"><input type="number" step="0.01" className={inputCls} value={form.salary_amount} onChange={(e) => setForm({ ...form, salary_amount: e.target.value })} required /></FormField>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Linked login">
              <select
                className={inputCls}
                value={form.linked_user_id}
                onChange={(e) => {
                  const nextId = e.target.value;
                  const nextProfile = profiles.find((p) => p.id === nextId);
                  setForm({ ...form, linked_user_id: nextId, email: nextProfile?.email ?? form.email });
                }}
              >
                <option value="">{editing ? "Keep current / create later" : "Create new login"}</option>
                {availableProfiles.map((p) => <option key={p.id} value={p.id}>{p.full_name} — {p.email}</option>)}
              </select>
            </FormField>
            <FormField label="Phone"><input className={inputCls} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></FormField>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <FormField label={form.linked_user_id ? "Linked login email" : editing ? "Email" : "Login email *"}>
              <input
                type="email"
                className={inputCls}
                value={selectedLinkedProfile?.email ?? form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                required={!editing && !form.linked_user_id}
                disabled={!!form.linked_user_id || (!!editing && !!editing.user_id)}
              />
            </FormField>
            <div className="text-xs rounded-lg bg-secondary/60 border border-border px-3 py-2.5 text-muted-foreground flex items-center">
              {form.linked_user_id ? "Assigned projects will appear in the selected login." : "If you create a new login, staff must sign in with this email."}
            </div>
          </div>

          {!editing && !form.linked_user_id && (
            <FormField label="Login password *">
              <input type="text" className={inputCls} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="At least 6 characters" required minLength={6} />
              <p className="text-xs text-muted-foreground mt-1">The staff member will use this email + password to log in and see their assigned projects. Share these with them after saving.</p>
            </FormField>
          )}

          {editing && !editing.user_id && (
            <div className="text-xs rounded-lg bg-amber-500/10 text-amber-700 p-2.5 border border-amber-500/20">
              This staff has no login account yet. Close this dialog and click the key icon in the row to create one.
            </div>
          )}

          {error && <div className="text-xs rounded-lg bg-destructive/10 text-destructive p-2.5 border border-destructive/20">{error}</div>}

          <div className="flex justify-end pt-2">
            <PrimaryButton type="submit" disabled={saving}>{saving ? "Saving…" : editing ? "Save" : "Add staff & create login"}</PrimaryButton>
          </div>
        </form>
      </Modal>

      <Modal open={!!loginFor} onClose={() => setLoginFor(null)} title={`Create login — ${loginFor?.name ?? ""}`}>
        <form onSubmit={submitCreateLogin} className="space-y-4">
          <p className="text-sm text-muted-foreground">Email: <span className="font-medium text-foreground">{loginFor?.email}</span></p>
          <FormField label="Password">
            <input type="text" className={inputCls} value={loginPw} onChange={(e) => setLoginPw(e.target.value)} placeholder="At least 6 characters" required minLength={6} />
          </FormField>
          <div className="flex justify-end">
            <PrimaryButton type="submit" disabled={loginSaving}>{loginSaving ? "Creating…" : "Create login"}</PrimaryButton>
          </div>
        </form>
      </Modal>

      <Modal open={!!removing} onClose={() => !removeSaving && setRemoving(null)} title="Remove staff">
        <div className="space-y-4">
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 rounded-full bg-destructive/15 text-destructive flex items-center justify-center shrink-0">
              <Trash2 className="h-5 w-5" />
            </div>
            <div className="text-sm">
              <p className="font-medium">Remove <span className="text-foreground">{removing?.name}</span>?</p>
              <p className="text-muted-foreground mt-1">
                Any projects assigned to them will become unassigned. Past payslips and expenses are kept.
              </p>
            </div>
          </div>

          {removing?.user_id && (
            <label className="flex items-start gap-2.5 p-3 rounded-xl border border-border bg-secondary/50 cursor-pointer">
              <input
                type="checkbox"
                checked={alsoDeleteLogin}
                onChange={(e) => setAlsoDeleteLogin(e.target.checked)}
                className="mt-0.5 accent-destructive"
                disabled={removeSaving}
              />
              <div className="text-sm">
                <div className="font-medium">Also delete their login account</div>
                <div className="text-xs text-muted-foreground">
                  They will no longer be able to sign in. Admin accounts will not be deleted.
                </div>
              </div>
            </label>
          )}

          {removeErr && (
            <div className="text-xs rounded-lg bg-destructive/10 text-destructive p-2.5 border border-destructive/20">{removeErr}</div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setRemoving(null)}
              disabled={removeSaving}
              className="px-4 py-2 rounded-xl text-sm font-medium hover:bg-secondary"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={confirmRemove}
              disabled={removeSaving}
              className="px-4 py-2 rounded-xl text-sm font-semibold bg-destructive text-destructive-foreground hover:bg-destructive/90 disabled:opacity-60"
            >
              {removeSaving ? "Removing…" : alsoDeleteLogin ? "Remove & delete login" : "Remove staff"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
